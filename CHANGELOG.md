# Changelog

Changes to the EnvOcc Card API, newest first. `docs/api-changes.md` has the full request and response details.

## Unreleased

### 2026-12-04 · [#71](https://github.com/rawinan-soma/envocc-card/pull/71): pick the organization when starting a request for a new card, and reject a request sent to the wrong one

Closes #60, #61, #62, #63, #64, and #65. Decision record: `docs/adr/0004-a-request-for-a-new-card-can-be-rejected-back-to-16.md`.

**Added**

- `POST admins/users/:userId/requests/reject` ends a request for a new card (Request Types 2–11) at Request Status 1, 4, or 6 and moves the user to 16. Admins of a UNIT, DEPARTMENT, or MINISTRY organization can call it for users in their organization or one below it. A Reject request sets every card of the user not valid, including an Old card that a type 2 request kept from 15. It restores no deleted files. The next request keeps the Member Number of the user's latest issued card.

**Changed**

- A type 11 request (change of organization) starts from 15 as well as 16. The old organization no longer has to cancel the card first.
- `POST users/me/card?requestType=11` answers 400 unless `user.orgId` names an organization other than the user's current one. Before, it answered 403 at 15. **Breaking.**
- `user.orgId` in `POST users/me/card` moves the user to that organization for every Request Type.
- During a request of types 2–11, `PATCH users/me` at status 1 or 6 answers 403 to an `orgId` that differs from the current organization and saves nothing. Other details stay editable. **Breaking.**
- `POST admins/users/requests/update` moves a user to 16 only from 15. From any other status it answers 400 and names the Reject request route. **Breaking.**
- `POST admins/users/:userId/requests/revert` refuses 16 → 15 with 400 when the user reached 16 by a Reject request. It still works after a card cancel from 15. **Breaking.**

**Fixed**

- After a Reject request, the type 2 start window comes from the latest card that has an end date. Before, the empty card row that the rejected request left behind let a type 2 request start at any time.
