import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'crypto';
import { PrismaService } from 'prisma/prisma.service';
import { TEMPLATE_DB } from './db-global-setup';

const serverUrl = () => {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error('TEST_DATABASE_URL not set: run via test:e2e');
  return url;
};

const onServer = async (sql: string) => {
  const admin = new PrismaClient({ datasourceUrl: `${serverUrl()}/postgres` });
  try {
    await admin.$executeRawUnsafe(sql);
  } finally {
    await admin.$disconnect();
  }
};

export type TestDb = {
  // Reads every column, for a spec's own setup and checks.
  prisma: PrismaClient;
  // The app's own client.
  appPrisma: PrismaService;
  // Empties every table, leaving the schema in place.
  reset: () => Promise<void>;
  drop: () => Promise<void>;
};

// A fresh database for one spec file, cloned from the migrated template.
export const createTestDb = async (): Promise<TestDb> => {
  const name = `test_${randomUUID().replace(/-/g, '')}`;
  await onServer(`CREATE DATABASE "${name}" TEMPLATE "${TEMPLATE_DB}"`);
  const prisma = new PrismaClient({ datasourceUrl: `${serverUrl()}/${name}` });

  // PrismaService reads it each time it connects. Jest gives every spec file
  // its own process.env.
  process.env.DATABASE_URL = `${serverUrl()}/${name}`;
  const appPrisma = new PrismaService();

  const tables = (
    await prisma.$queryRawUnsafe<{ tablename: string }[]>(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`,
    )
  ).map((t) => `"${t.tablename}"`);

  return {
    prisma,
    appPrisma,
    reset: async () => {
      await prisma.$executeRawUnsafe(
        `TRUNCATE ${tables.join(', ')} RESTART IDENTITY CASCADE`,
      );
    },
    drop: async () => {
      await prisma.$disconnect();
      await appPrisma.$disconnect();
      await onServer(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    },
  };
};
