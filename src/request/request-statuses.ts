import { isNewCardRequest } from './request-types';

// Every Request Status (see the table under Request Status in CONTEXT.md) and
// the moves into it that are not ordinary forward steps.
interface RequestStatusRule {
  retired?: true;
  userSendsDocuments?: true;
  userEditsPersonalData?: true;
  // An admin may end a request of types 2–11 here with a Reject request.
  adminRejects?: true;
  revertFrom?: readonly [number, number];
}

export const REQUEST_STATUSES: Readonly<Record<number, RequestStatusRule>> = {
  0: { userEditsPersonalData: true, revertFrom: [1, 6] },
  1: {
    userSendsDocuments: true,
    userEditsPersonalData: true,
    adminRejects: true,
    revertFrom: [2, 14],
  },
  2: { retired: true },
  3: { retired: true },
  4: { adminRejects: true },
  5: { retired: true },
  6: {
    userSendsDocuments: true,
    userEditsPersonalData: true,
    adminRejects: true,
    revertFrom: [7, 14],
  },
  7: { revertFrom: [8, 14] },
  8: {},
  9: {},
  10: {},
  11: {},
  12: {},
  13: {},
  14: {},
  15: { revertFrom: [16, 16] },
  16: {},
};

export const CARD_CANCELLED = 16;

export const SIGNING_METHOD_STATUSES: readonly number[] = [8, 10, 11];

export const USER_SENDS_DOCUMENTS_STATUSES = Object.entries(
  REQUEST_STATUSES,
).flatMap(([status, rule]) =>
  rule.userSendsDocuments ? [Number(status)] : [],
);

export const ADMIN_REJECTS_STATUSES = Object.entries(REQUEST_STATUSES).flatMap(
  ([status, rule]) => (rule.adminRejects ? [Number(status)] : []),
);

export const canReplacePhoto = (status: number) =>
  USER_SENDS_DOCUMENTS_STATUSES.includes(status);

export const canEditPersonalData = (status: number) =>
  REQUEST_STATUSES[status]?.userEditsPersonalData === true;

export const isRevert = (from: number, target: number) => {
  const range = REQUEST_STATUSES[target]?.revertFrom;
  return range !== undefined && from >= range[0] && from <= range[1];
};

export const adminUpdateRefusal = (from: number, to: number) => {
  const rule = REQUEST_STATUSES[to];
  if (!rule || rule.retired) {
    return `request status ${to} is not in use`;
  }
  if (to === from) {
    return `user's already in this status`;
  }
  // Only a card can be cancelled here; ending a request early is a Reject
  // request, with its own checks.
  if (to === CARD_CANCELLED && from !== 15) {
    return 'only a card at 15 can be moved to 16 here: to end a request early use POST admins/users/:userId/requests/reject';
  }
  if (rule.revertFrom && to < from) {
    return `moving back to ${to} is a revert: use POST admins/users/:userId/requests/revert`;
  }
  return undefined;
};

// Why a Reject request (see CONTEXT.md) is refused, or undefined when allowed.
export const rejectRefusal = (status: number, requestType: number) => {
  if (!ADMIN_REJECTS_STATUSES.includes(status)) {
    const allowed = ADMIN_REJECTS_STATUSES;
    return `a request can be rejected only at request status ${allowed.slice(0, -1).join(', ')} or ${allowed.at(-1)}`;
  }
  if (!isNewCardRequest(requestType)) {
    return 'only a request for a new card (Request Types 2–11) can be rejected';
  }
  return undefined;
};
