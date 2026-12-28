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
  // The status update reaches it only from this status. Any other move here
  // is a Reject request, with its own checks.
  updateOnlyFrom?: number;
  // The one status the user may move their own request to from here with the
  // status update.
  userMovesTo?: number;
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
  12: { userMovesTo: 13 },
  13: {},
  14: {},
  15: { revertFrom: [16, 16] },
  16: { updateOnlyFrom: 15 },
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

const orList = (items: readonly number[]) =>
  `${items.slice(0, -1).join(', ')} or ${items.at(-1)}`;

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
  if (rule.updateOnlyFrom !== undefined && from !== rule.updateOnlyFrom) {
    return `moving to ${to} is allowed only from ${rule.updateOnlyFrom}: a request for a new card at request status ${orList(ADMIN_REJECTS_STATUSES)} can be ended with POST admins/users/:userId/requests/reject`;
  }
  if (rule.revertFrom && to < from) {
    return `moving back to ${to} is a revert: use POST admins/users/:userId/requests/revert`;
  }
  return undefined;
};

export const userUpdateRefusal = (from: number, to: number) =>
  REQUEST_STATUSES[from]?.userMovesTo === to
    ? undefined
    : `a user cannot move their request from ${from} to ${to}`;

// Why a Revert out of `from` is refused, given the status before it, or
// undefined when allowed. A status the update reaches from only one status
// (16 from 15) was reached another way, by a Reject request, when the entry
// before it is anything else; its Old card is gone: see
// docs/adr/0004-a-request-for-a-new-card-can-be-rejected-back-to-16.md
export const revertOutOfRefusal = (
  from: number,
  previous: number | undefined,
) => {
  const reachedBy = REQUEST_STATUSES[from]?.updateOnlyFrom;
  if (reachedBy === undefined || previous === reachedBy) {
    return undefined;
  }
  return `only a card cancelled from ${reachedBy} can be reverted to ${reachedBy}: this user reached ${from} another way, such as a Reject request, so they start a new request instead`;
};

// Why a Reject request (see CONTEXT.md) is refused, or undefined when allowed.
export const rejectRefusal = (status: number, requestType: number) => {
  if (!ADMIN_REJECTS_STATUSES.includes(status)) {
    return `a request can be rejected only at request status ${orList(ADMIN_REJECTS_STATUSES)}`;
  }
  if (!isNewCardRequest(requestType)) {
    return 'only a request for a new card (Request Types 2–11) can be rejected';
  }
  return undefined;
};
