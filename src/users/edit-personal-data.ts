import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'prisma/prisma.service';
import { canEditPersonalData } from 'src/request/request-statuses';
import { isNewCardRequest } from 'src/request/request-types';
import { latestStatusEntry, lockUser } from 'src/request/status-history';
import { UserUpdateInternalDto } from './dto/user-update.dto';

// orgId is the organization the edit sends, if any. During a request for a
// new card the organization is fixed (it changes only when the request
// starts), so any other orgId is refused before it is looked up.
export const editPersonalData = <T>(
  prisma: PrismaService,
  userId: number,
  write: (tx: Prisma.TransactionClient) => Promise<T>,
  orgId?: number | null,
) =>
  prisma.$transaction(async (tx) => {
    if ((await lockUser(tx, userId)).length === 0) {
      throw new NotFoundException('user not found');
    }
    const current = await latestStatusEntry(tx, userId);
    if (!current || !canEditPersonalData(current.request_status)) {
      throw new ForbiddenException(
        'personal data can be edited only at request status 0, 1 or 6',
      );
    }
    if (
      orgId !== undefined &&
      isNewCardRequest(current.request_type) &&
      (await movesOrganization(tx, userId, orgId))
    ) {
      throw new ForbiddenException(
        'the organization cannot be changed during a request for a new card',
      );
    }
    return write(tx);
  });

// Whether saving orgId would put the user in another organization. null
// counts as a move: it would leave the user with none.
export const movesOrganization = async (
  tx: Prisma.TransactionClient,
  userId: number,
  orgId: number | null,
) => {
  const { organizationId } = await tx.users.findUniqueOrThrow({
    where: { id: userId },
    select: { organizationId: true },
  });
  return orgId !== organizationId;
};

export const toUserUpdate = async (
  tx: Prisma.TransactionClient,
  { orgId, ...rest }: UserUpdateInternalDto = {},
): Promise<Prisma.usersUncheckedUpdateInput> => {
  if (
    orgId !== undefined &&
    (orgId === null ||
      !(await tx.organizations.findUnique({ where: { id: orgId } })))
  ) {
    throw new BadRequestException('organization not found');
  }
  return { ...rest, organizationId: orgId };
};
