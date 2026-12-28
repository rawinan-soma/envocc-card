import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/library';
import { PrismaService } from 'prisma/prisma.service';
import { Prisma } from '@prisma/client';

// Every read of an admin returns the same fields.
const ADMIN_INCLUDE = {
  organization: true,
  position_lv: true,
} as const satisfies Prisma.adminsInclude;

@Injectable()
export class AdminsService {
  private readonly logger = new Logger(AdminsService.name);
  constructor(private readonly prisma: PrismaService) {}

  private async getChildIds(orgId: number): Promise<number[]> {
    const parent = await this.prisma.organizations.findUnique({
      where: { id: orgId },
      include: { children: true },
    });

    if (!parent) return [];

    let ids: number[] = [parent.id];
    for (const child of parent.children) {
      const childIds = await this.getChildIds(child.id);
      ids = ids.concat(childIds);
    }

    return ids;
  }

  async getAllAdmins(adminId: number, pageNumber: number) {
    try {
      const limit = 10;
      const offset = (pageNumber - 1) * limit;

      const orgId = (
        await this.prisma.admins.findUnique({
          where: { id: adminId },
        })
      )?.organizationId;

      if (!orgId) {
        throw new InternalServerErrorException();
      }

      const ids = await this.getChildIds(orgId);

      const admins = await this.prisma.admins.findMany({
        where: { organizationId: { in: ids } },
        include: ADMIN_INCLUDE,
        orderBy: { id: 'asc' },
      });

      const totalItems = admins.length;
      const totalPages = Math.ceil(totalItems / limit);
      return {
        data: admins.slice(offset, offset + limit),
        pageData: {
          totalItems: totalItems,
          totalPages: totalPages,
          currentPage: pageNumber,
          limit: limit,
        },
      };
    } catch (err) {
      this.logger.error(err);
      throw new InternalServerErrorException('something went wrong');
    }
  }

  getAdminByUsername(username: string) {
    return this.findAdmin({ username });
  }

  getAdminByEmail(email: string) {
    return this.findAdmin({ email });
  }

  getAdminById(id: number) {
    return this.findAdmin({ id });
  }

  private async findAdmin(where: Prisma.adminsWhereUniqueInput) {
    try {
      const admin = await this.prisma.admins.findUnique({
        where,
        include: ADMIN_INCLUDE,
      });

      if (!admin) {
        throw new NotFoundException('admin not found');
      }
      return admin;
    } catch (err) {
      this.logger.error(err);
      if (err instanceof PrismaClientKnownRequestError) {
        throw new BadRequestException('bad request by user');
      } else if (err instanceof NotFoundException) {
        throw err;
      } else {
        throw new InternalServerErrorException('something went wrong');
      }
    }
  }
}
