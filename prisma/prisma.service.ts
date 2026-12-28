import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';

// Columns that only the API itself reads. No query returns them unless it
// selects them by name, so a row can be sent as a response.
export const INTERNAL_COLUMNS = {
  admins: { password: true, hashedRefreshToken: true },
  users: { password: true, hashedRefreshToken: true },
  members: { qrcode_pass: true, qrcode_token: true },
} as const satisfies Prisma.GlobalOmitConfig;

@Injectable()
export class PrismaService
  extends PrismaClient<{ omit: typeof INTERNAL_COLUMNS }>
  implements OnModuleInit, OnModuleDestroy
{
  constructor() {
    super({ omit: INTERNAL_COLUMNS });
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}

// A transaction client, or the service itself. Its types leave out the
// INTERNAL_COLUMNS; Prisma's own TransactionClient type does not.
export type Db = Omit<
  PrismaService,
  | '$connect'
  | '$disconnect'
  | '$on'
  | '$transaction'
  | '$extends'
  | 'onModuleInit'
  | 'onModuleDestroy'
>;
