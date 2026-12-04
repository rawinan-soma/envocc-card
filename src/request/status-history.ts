import { Prisma } from '@prisma/client';
import { FIRST_CARD } from './request-types';

export interface NewStatusEntry {
  userId: number;
  status: number;
  requestType?: number;
  approver?: number;
  description?: string;
  // The Request Status being left: null for a user's first entry. Looked up
  // from the Status History when left out.
  from?: number | null;
}

// Serializes every writer of a user's card request (Status History, uploaded
// files) by holding the user's row until the transaction ends. Call it first:
// before any read the write depends on, and before touching other tables, so
// two transactions on one user always queue in the same order. NO KEY so rows
// that only reference the user (foreign keys) can still be inserted meanwhile.
// Resolves to no rows when the user does not exist.
export const lockUser = (tx: Prisma.TransactionClient, userId: number) =>
  tx.$queryRaw<
    unknown[]
  >`SELECT 1 FROM users WHERE id = ${userId} FOR NO KEY UPDATE`;

// Entries written in one transaction share a date_update; id breaks the tie.
const NEWEST_FIRST: Prisma.requestsOrderByWithRelationInput[] = [
  { date_update: 'desc' },
  { id: 'desc' },
];

// The user's Request Status is whatever their most recent entry says.
export const latestStatusEntry = (
  db: Prisma.TransactionClient,
  userId: number,
) =>
  db.requests.findFirst({
    where: { userId },
    orderBy: NEWEST_FIRST,
  });

// The entry before the user's most recent one, or null when there is none.
export const previousStatusEntry = async (
  db: Prisma.TransactionClient,
  userId: number,
) => {
  const [, previous] = await db.requests.findMany({
    where: { userId },
    orderBy: NEWEST_FIRST,
    take: 2,
  });
  return previous ?? null;
};

// The one place a new Request Status is written to a user's Status History.
// It takes the user lock itself, so pass a transaction client or the lock ends
// with that statement. A caller that already holds the lock pays nothing.
export const addStatusEntry = async (
  db: Prisma.TransactionClient,
  { userId, status, requestType, approver, description, from }: NewStatusEntry,
) => {
  await lockUser(db, userId);
  if (from === undefined || requestType === undefined) {
    const current = await latestStatusEntry(db, userId);
    if (from === undefined) {
      from = current?.request_status ?? null;
    }
    requestType ??= current?.request_type ?? FIRST_CARD;
  }

  const entry = await db.requests.create({
    data: {
      userId,
      request_status: status,
      request_type: requestType,
      approver,
      description,
    },
  });

  return { entry, from };
};
