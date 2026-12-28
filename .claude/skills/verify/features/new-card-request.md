# Request for a new card

A user whose card is issued (Request Status 15) or cancelled (16) starts a request for a new card and gives a Request Type from 2 to 11. The request starts at status 1 and goes through the same steps as a first card. Until it reaches status 7, an admin can end it with a Reject request, which sends the user to 16.

## Sub-features

- `newcard-start` starts a request with `POST users/me/card?requestType=N`, which moves the user to 1 and deletes the earlier government card, police report and photo (type 2 keeps the photo).
- `newcard-type2-window` refuses type 2 earlier than 30 days before the card's end date with 403.
- `newcard-type11-org` refuses type 11 with 400 unless `user.orgId` names another organization.
- `newcard-org-fixed` refuses a change of organization through `PATCH users/me` with 403 once the request has started.
- `newcard-no-revert-0` refuses a Revert to 0 with 400.
- `reject-ok` ends the request at status 1, 4 or 6, moves the user to 16 and makes every card not valid.
- `reject-no-revert-15` refuses a Revert from 16 to 15 after a Reject request with 400.
- `reject-scope` refuses an admin whose organization does not hold the user with 403.

## How to get to it (user POV)

- The user sends `POST users/me/card?requestType=N` with an optional body `{"user":{...},"experiences":[...]}`.
- An admin rejects with `POST admins/users/<uid>/requests/reject` and body `{"current_status":N,"description":"..."}`.

## Driving it with api.sh

Preconditions:

- A user at Request Status 4 after [document-upload.md](./document-upload.md), logged in as `user`, with `<uid>` known. `verify.admin` (org 4, DEPARTMENT) is logged in as `admin`, and `verify.moph` (org 1) as `moph`.
- `J='Content-Type: application/json'`. "Update A → B" means `$S/api.sh admin POST admins/users/requests/update -H "$J" -d '{"user":<uid>,"current_status":A,"next_status":B,"description":""}'`, which returns HTTP 201.

- **Issue the first card.** Update 4 → 7. Run `$S/api.sh admin POST admins/members -H "$J" -d '{"userId":<uid>,"signature_method":8}'` (HTTP 201, status 8). Run `$S/api.sh admin PATCH admins/members/<uid>/activate -H "$J" -d '{"startDate":"<today, YYYY-MM-DD>"}'` (HTTP 200, status 9). Then update 9 → 12, 12 → 13 and 13 → 15. `$S/api.sh user GET users/me/envcard/qrcode` returns HTTP 200 with `"is_active":true`.
- **Type 2 too early.** Run `$S/api.sh user POST 'users/me/card?requestType=2' -H "$J" -d '{}'`. HTTP 403 with `a request of type 2 can be started only from <date>, 30 days before the card's end date`.
- **Type 11 without an organization.** Run the same call with `requestType=11`. HTTP 400 with `a change of organization needs an organization other than your current one`.
- **Start type 9.** Run `$S/api.sh user POST 'users/me/card?requestType=9' -H "$J" -d '{"user":{"position_lvId":3}}'`. HTTP 201 with an empty body. The latest request shows status `1` and type `9`, and `GET users/me/envcard/qrcode` now returns 404 `not found member`.
- **Organization fixed.** Run `$S/api.sh user PATCH users/me -H "$J" -d '{"orgId":1}'`. HTTP 403 with `the organization cannot be changed during a request for a new card`.
- **No Revert to 0.** Run `$S/api.sh admin POST admins/users/<uid>/requests/revert -H "$J" -d '{"current_status":1,"target_status":0}'`. HTTP 400 with `only a first-card request (Request Type 1) can be reverted to 0`.
- **Reject.** Run `$S/api.sh admin POST admins/users/<uid>/requests/reject -H "$J" -d '{"current_status":1,"description":"wrong organization"}'`. HTTP 201 with `"request_status":16,"request_type":9`. `db.sh 'select is_active from members where "userId"=<uid>'` shows `f` on every row.
- **No Revert to 15.** Run the revert with `"current_status":16,"target_status":15`. HTTP 400, starting with `only a card cancelled from 15 can be reverted to 15`.
- **Move to another organization.** Run `$S/api.sh user POST 'users/me/card?requestType=11' -H "$J" -d '{"user":{"orgId":1}}'`. HTTP 201. A reject by `admin` now returns 403 `user is outside your organization`, and the same call by `moph` returns 201.

## Gotchas

- `startDate` must be today or earlier, or the online card and QR routes return no card yet.
- Reject requests are open to UNIT, DEPARTMENT and MINISTRY admins, but Reverts only to DEPARTMENT and MINISTRY admins.
- After a new request starts, `POST users/me/files` needs the government card and the photo again. Without the photo it returns 400 `photo is required`.
