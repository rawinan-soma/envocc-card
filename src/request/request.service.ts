import {
  Injectable,
  Logger,
  BadRequestException,
  ForbiddenException,
  HttpException,
  InternalServerErrorException,
} from '@nestjs/common';
import { OrgLevel, Prisma } from '@prisma/client';

import { PrismaService } from 'prisma/prisma.service';
import { StatusCreateDto } from './dto/status-create.dto';
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/library';
import { RevertStatusDto } from './dto/revert-status.dto';
import { RejectRequestDto } from './dto/reject-request.dto';
import { FilesService } from 'src/files/files.service';
import { assertUserInOrg } from 'src/organizations/user-org-scope';
import {
  addStatusEntry,
  latestStatusEntry,
  lockUser,
  previousStatusEntry,
} from './status-history';
import {
  adminUpdateRefusal,
  userUpdateRefusal,
  isRevert,
  CARD_CANCELLED,
  rejectRefusal,
  revertOutOfRefusal,
} from './request-statuses';
import { FIRST_CARD } from './request-types';
import { issueCard, latestCard } from 'src/members/cards';

const REVERT_TO_0_FILES = [
  'photo',
  'govcard',
  'expfile',
  'reqFile',
  'policeReport',
] as const;

interface AdminScopePolicy {
  levels: readonly OrgLevel[];
  refusal: string;
}

const REVERT_POLICY: AdminScopePolicy = {
  levels: [OrgLevel.DEPARTMENT, OrgLevel.MINISTRY],
  refusal: 'only DEPARTMENT or MINISTRY admins can revert',
};

const REJECT_POLICY: AdminScopePolicy = {
  levels: [OrgLevel.UNIT, OrgLevel.DEPARTMENT, OrgLevel.MINISTRY],
  refusal: 'only UNIT, DEPARTMENT or MINISTRY admins can reject a request',
};

// Status update, Revert and Reject request answer their own HTTP errors as
// they are and any database or unexpected error with a generic one.
const adminActionError = (err: unknown) => {
  if (err instanceof HttpException) {
    return err;
  }
  if (err instanceof PrismaClientKnownRequestError) {
    return new BadRequestException('bad request by user');
  }
  return new InternalServerErrorException('something went wrong');
};

@Injectable()
export class RequestService {
  private readonly logger = new Logger(RequestService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly filesService: FilesService,
  ) {}

  async getCurrentStatus(id: number) {
    try {
      return await latestStatusEntry(this.prisma, id);
    } catch (err: any) {
      this.logger.error(err);
      throw new InternalServerErrorException('something went wrong');
    }
  }

  updateStatus(updated: StatusCreateDto, adminId: number) {
    return this.moveStatus(updated, adminUpdateRefusal, adminId);
  }

  updateOwnStatus(updated: StatusCreateDto, userId: number) {
    if (updated.user !== userId) {
      throw new ForbiddenException('users can update only their own request');
    }
    return this.moveStatus(updated, userUpdateRefusal);
  }

  private async moveStatus(
    updated: StatusCreateDto,
    refusalOf: (from: number, to: number) => string | undefined,
    approver?: number,
  ) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await lockUser(tx, updated.user);
        const current = await latestStatusEntry(tx, updated.user);
        if (current?.request_status !== updated.current_status) {
          throw new BadRequestException(`user's status mismatched`);
        }

        const refusal = refusalOf(current.request_status, updated.next_status);
        if (refusal) {
          throw new BadRequestException(refusal);
        }

        if (updated.next_status === 15) {
          await issueCard(tx, updated.user);
        }

        const { entry } = await addStatusEntry(tx, {
          userId: updated.user,
          status: updated.next_status,
          approver,
          description: updated.description,
        });
        return entry;
      });
    } catch (err: unknown) {
      this.logger.error(err);
      throw adminActionError(err);
    }
  }

  async getAllLatestStatuses() {
    try {
      const statuses = await this.prisma.requests.groupBy({
        by: ['userId'],
        _max: {
          request_status: true,
        },
        orderBy: { userId: 'asc' },
      });

      return statuses;
    } catch (err: any) {
      this.logger.error(err);
      throw new InternalServerErrorException('something went wrong');
    }
  }

  async revertStatus(userId: number, revert: RevertStatusDto, adminId: number) {
    try {
      const { entry, filesToDelete } = await this.prisma.$transaction(
        async (tx) => {
          await lockUser(tx, userId);
          await this.checkAdminScope(tx, adminId, userId, REVERT_POLICY);

          const current = await latestStatusEntry(tx, userId);

          if (current?.request_status !== revert.current_status) {
            throw new BadRequestException(`user's status mismatched`);
          }

          if (!isRevert(current.request_status, revert.target_status)) {
            throw new BadRequestException(
              `cannot revert from ${current.request_status} to ${revert.target_status}`,
            );
          }

          // A card holder never goes back to unapproved: see
          // docs/adr/0003-a-request-for-a-new-card-cannot-be-ended-early.md
          if (
            revert.target_status === 0 &&
            current.request_type !== FIRST_CARD
          ) {
            throw new BadRequestException(
              'only a first-card request (Request Type 1) can be reverted to 0',
            );
          }

          const previous = await previousStatusEntry(tx, userId);
          const reachedAnotherWay = revertOutOfRefusal(
            current.request_status,
            previous?.request_status,
          );
          if (reachedAnotherWay) {
            throw new BadRequestException(reachedAnotherWay);
          }

          const filesToDelete: string[] = [];

          const target = revert.target_status;

          // A clean restart: see docs/adr/0001-revert-to-0-deletes-status-history.md
          if (target === 0) {
            await tx.users.update({
              where: { id: userId },
              data: { is_validate: false },
            });
            await tx.requests.deleteMany({ where: { userId: userId } });
            filesToDelete.push(
              ...(await this.filesService.txDeleteFilesForUser(
                REVERT_TO_0_FILES,
                userId,
                tx,
              )),
            );
          }

          if (target === 1 || target === 6) {
            filesToDelete.push(
              ...(await this.filesService.txDeleteFilesForUser(
                revert.delete_files ?? [],
                userId,
                tx,
              )),
            );
          }

          if (target === 1 || target === 6 || target === 7) {
            const card = await latestCard(tx, userId);
            if (card) {
              await tx.members.update({
                where: { member_id: card.member_id },
                data: { start_date: null, end_date: null },
              });
            }
          }

          if (target === 15) {
            await issueCard(tx, userId);
          }

          const { entry } = await addStatusEntry(tx, {
            userId: userId,
            status: revert.target_status,
            approver: adminId,
            description: revert.description,
          });

          return { entry, filesToDelete };
        },
      );

      await this.filesService.deleteFilesFromDisk(filesToDelete);
      return entry;
    } catch (err: unknown) {
      this.logger.error(err);
      throw adminActionError(err);
    }
  }

  // A Reject request (see CONTEXT.md and
  // docs/adr/0004-a-request-for-a-new-card-can-be-rejected-back-to-16.md):
  // the user goes to 16 and starts again. No files change. Every card of the
  // user stops being valid, including an Old card a type 2 request kept.
  async rejectRequest(
    userId: number,
    reject: RejectRequestDto,
    adminId: number,
  ) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await lockUser(tx, userId);
        await this.checkAdminScope(tx, adminId, userId, REJECT_POLICY);

        const current = await latestStatusEntry(tx, userId);
        if (current?.request_status !== reject.current_status) {
          throw new BadRequestException(`user's status mismatched`);
        }

        const refusal = rejectRefusal(
          current.request_status,
          current.request_type,
        );
        if (refusal) {
          throw new BadRequestException(refusal);
        }

        await tx.members.updateMany({
          where: { userId },
          data: { is_active: false },
        });

        const { entry } = await addStatusEntry(tx, {
          userId,
          status: CARD_CANCELLED,
          requestType: current.request_type,
          approver: adminId,
          description: reject.description,
          from: current.request_status,
        });
        return entry;
      });
    } catch (err: unknown) {
      this.logger.error(err);
      throw adminActionError(err);
    }
  }

  // The admin's organization must be at one of the policy's levels and hold
  // the user, directly or below it.
  private async checkAdminScope(
    tx: Prisma.TransactionClient,
    adminId: number,
    userId: number,
    { levels, refusal }: AdminScopePolicy,
  ) {
    const admin = await tx.admins.findUnique({
      where: { id: adminId },
      select: { organization: { select: { id: true, level: true } } },
    });

    if (!admin || !levels.includes(admin.organization.level)) {
      throw new ForbiddenException(refusal);
    }

    await assertUserInOrg(tx, admin.organization.id, userId);
  }

  // async transactionDeleteRequest(tx: Prisma.TransactionClient, id: number) {
  //   const request = await tx.requests.findFirst({
  //     where: { user: id },
  //     orderBy: { date_update: 'desc' },
  //   });
  //   const isInitiate = request?.request_status === 0;

  //   if (!request || !isInitiate) {
  //     throw new BadRequestException('bad request by user');
  //   }

  //   await tx.requests.delete({ where: { req_id: request.req_id } });
  // }
}
