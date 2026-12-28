# Public card page

A visitor scans the QR code on a card and, without logging in, checks that the card is in effect. To see the holder's data, the national ID number included, the visitor enters the holder's QR password. That gives a signed token for this holder, which opens the card page for 5 minutes.

## Sub-features

- `qr-check` answers whether a card is in effect, with no data about the holder.
- `qr-password` gives a token for the correct QR password, and 401 for a wrong one.
- `card-token` returns the card only with its own holder's valid token, and 401 otherwise.
- `internal-fields` keeps `password`, `hashedRefreshToken`, `qrcode_pass` and `qrcode_token` out of every response.

## How to get to it (user POV)

- The holder sets the QR password with `PATCH users/me/members/qrcode`.
- The visitor calls `GET common/qrcode?qrcode_number=<qrcode>`, `POST common/qrcode/validate`, then `GET common/members/<uid>?token=<token>`.

## Driving it with api.sh

Preconditions:

- A user with an issued card, after "Issue the first card" in [new-card-request.md](./new-card-request.md), logged in as `user`, with `<uid>` known.
- `J='Content-Type: application/json'`. Read `<qrcode>` from `GET users/me/envcard/qrcode`.

- **Set the password.** Run `$S/api.sh user PATCH users/me/members/qrcode -H "$J" -d '{"password":"qr-secret"}'`. HTTP 200.
- **QR check.** Run `$S/api.sh anon GET 'common/qrcode?qrcode_number=<qrcode>'`. HTTP 200 with `member_no`, and no `qrcode_pass` or `qrcode_token`.
- **Wrong password.** Run `$S/api.sh anon POST common/qrcode/validate -H "$J" -d '{"qrcode":"<qrcode>","password":"bad"}'`. HTTP 401 with `qrcode or password incorrect`.
- **Correct password.** Run the same call with `qr-secret`. HTTP 201 with `token` and `user_id`.
- **No token.** Run `$S/api.sh anon GET common/members/<uid>`. HTTP 401 with `qr code token invalid or expired`. A wrong token gives the same.
- **With the token.** Run `$S/api.sh anon GET 'common/members/<uid>?token=<token>'`. HTTP 200 with the same body as `$S/api.sh user GET users/me/envcard/qrcode`.
- **After 5 minutes.** Repeat the last call. HTTP 401. The token's `exp` claim is 300 seconds after its `iat`.

## Gotchas

- The routes take no login. Use the actor `anon`, so that no session cookie is sent.
- A card with a `startDate` in the future is not in effect, and the card page returns 404 `not found member` even with a valid token.
