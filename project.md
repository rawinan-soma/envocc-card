# EnvOcc Card API — Project Summary

Backend REST API for the **EnvOcc Card** system (บัตรประจำตัวพนักงาน/ผู้ปฏิบัติงานด้านอาชีวเวชศาสตร์และเวชศาสตร์สิ่งแวดล้อม) — a Thai government workflow for applying for, approving, printing, and verifying an occupational/environmental-health credential card.

The system serves two distinct actor types (**users** = card applicants, **admins** = organization officers who review and approve), plus a small set of **public/common** endpoints used by the card-verification (QR) flow.

---

## 1. Tech stack

| Concern | Choice |
|---|---|
| Runtime / package manager | **Bun** 1.3.0 (pinned via `mise.toml`); Docker image `oven/bun:1.3.0`, dependencies installed from `bun.lock` |
| Framework | **NestJS 11** (Express platform) |
| Database | **PostgreSQL 17** via **Prisma 6** |
| Auth | Passport (`passport-local` + `passport-jwt`), JWT in **httpOnly cookies**, bcrypt hashing |
| Background jobs | **BullMQ** + Redis (`@nestjs/bullmq`) |
| Email | **Nodemailer** over Gmail SMTP |
| Uploads | Multer disk storage → `./assets`, served statically at `/app/assets` |
| Validation | `class-validator` / `class-transformer`, global `ValidationPipe({transform, whitelist})` |
| Docs | Swagger at `/apidoc` (title "EnvOcc Card API", v2.0) |
| Hardening | `helmet`, `@nestjs/throttler` (10 req / 60 s, configured but not applied, see §9), CORS enabled (permissive) |
| Deploy | Docker Compose (`database-docker` + `redis` + `api`), image `rawinan/envocc-card-api`; staging adds `cloudflared` and `pgadmin` (see §8) |

Global route prefix: **`envocc-card/api/v2`** (from `ENDPOINT_PREFIX`).

---

## 2. Repository layout

```
prisma/
  schema.prisma          # single source of truth for the DB
  migrations/            # Prisma migrations, applied with `prisma migrate deploy`
  seed.ts                # transactional upsert seeder (bun prisma/seed.ts)
  data/*.json            # seed fixtures: provinces, orgs, positions, statuses, request types, admins, seals, signers…
  prisma.service.ts      # PrismaClient wrapper (OnModuleInit/Destroy)
  prisma.module.ts       # @Global module exporting PrismaService
src/
  main.ts app.module.ts  # bootstrap + root wiring
  common/                # clock: today's date in Thailand
  shared/                # CommonAuthService (JWT/cookies), multer options, decorators
  admin-auth/ user-auth/ # two parallel Passport stacks (local + jwt access + jwt refresh)
  auth/                  # shared password-reset (token redemption)
  admins/ users/         # profile + listing services
  organizations/         # recursive org hierarchy
  positions/ experiences/
  members/               # the card itself (member_no, QR, validity dates); card rules in cards.ts
  request/               # workflow: request-statuses.ts, request-types.ts, status-history.ts
  files/ common-documents/ seals/ signatures/
  mail/ queue/           # nodemailer + BullMQ processors
test/                    # e2e and unit specs, run against a real PostgreSQL
bruno/                   # Bruno collection, one request per route
deploy/staging/          # staging Makefile and Compose overrides
docs/                    # API changes, ADRs, architecture diagram, agent docs
.claude/skills/          # verify (drive the running API), member-number (TLA+ model)
docker-compose.yaml Dockerfile mise.toml
```

Naming convention: controllers are split by audience — `admin-*.controller.ts`, `user-*.controller.ts`, `public-*.controller.ts`, `common-*.controller.ts` — all sharing one service per module.

---

## 3. Domain model (Prisma)

### Core entities

- **`organizations`** — self-referencing hierarchy via `parentId`/`children`, tagged with `OrgLevel` enum: `MINISTRY → DEPARTMENT → REGION → PROVINCE → UNIT`. Each org points to exactly one `seals` row and one `signatures` row (these cascade down to children when an admin uploads a new one). Optional `province` FK.
- **`admins`** — an officer bound to one `organizationId` and a `position_lvs`. `positionId` is free text (the position's name), not a link to `positions`. Their org's *level* is what the frontend uses to decide UI permissions (returned on login/refresh as `level`). Holds `hashedRefreshToken`.
- **`users`** — the card applicant. Very wide table: Thai + English name parts with prefixes, `cid` (national ID, unique), birthday, blood group, two full addresses (registered + current: house/moo/alley/road/province/amphure/district/zip), contact numbers, `is_validate`, org + position + position level FKs. Composite `@@id([username, email, id])` with `id` also `@unique`.
- **`members`** — one row per card. A request for a new card adds a row and keeps the Old card's row. `member_no` (from the sequence `members_member_no_seq`; a new card keeps the user's number, except for Request Type 11), `start_date`/`end_date` (5 years minus 1 day), `qrcode`, `qrcode_pass`, short-lived `qrcode_token`, `is_active`, `num_print`, and the `signatureId` snapshot used on the card.
- **`requests`** — append-only workflow log: one row per status transition (`userId`, `request_status`, `request_type`, `approver`, `description`, `date_update`). "Current status" = most recent row by `date_update`, then `id`. A Revert to 0 is the only thing that deletes rows.
- **`request_statuses`** — the 17 workflow states, of which 14 are in use (see §4).
- **`request_types`** — why the user asks for a card, 1–11 (see §4).
- **`experiences`** — prior work history rows; `exp_years` is computed server-side from `exp_fdate`/`exp_ldate`, never trusted from the client.
- **`positions`** / **`position_lvs`** — job titles and civil-service levels. A position with a non-null `orgId` marks an **executive** (director) role; positions with `orgId = null` are the ordinary (non-executive) ones. IDs `201–207` are hard-coded as non-executive in `UserAuthService`.
- **`reset_tokens`** — password-reset tokens, nullable FK to either `users` or `admins`.

### File tables

`photos`, `envocc_card_files`, `gov_card_files`, `exp_files`, `request_files`, `police_report_files`, `documents` (general downloadable forms), `seals`, `signatures`. All follow the same `{filename, url, create_date}` shape; `FilesService` abstracts them behind a `FileModelMap` keyed by `'envcard' | 'expfile' | 'govcard' | 'photo' | 'policeReport' | 'reqFile'`. `adminId` is null on a file that the user uploaded.

### Dead schema

A large block of legacy models is commented out rather than deleted: `access_levels`, `ministries`, `departments`, `institutions`, `epositions`, and the old join tables (`adminOnOrg`, `userOnOrg`, `orgOnSeal`, `orgOnSignature`, `adminDep`, `adminInst`, `userDep`, `userInst`). The recursive `organizations` table replaced all of them (migration `20250915075329_recursive_table`). `experiences_files` survives in the schema but has no relations and is unused.

---

## 4. The card-request workflow

`request_statuses` drives the whole product. Statuses (from `prisma/data/request_statuses.json`):

| ID | Meaning |
|---|---|
| 0 | ตรวจสอบ Register (registration awaiting admin validation) |
| 1 | อัปโหลดเอกสารและรูปถ่าย (user sends documents and photo) |
| 2 | แก้ไขรูปถ่าย (เลิกใช้), retired |
| 3 | อัปโหลดเอกสาร (เลิกใช้), retired |
| 4 | ตรวจสอบเอกสารและรูปถ่าย (admin checks documents and photo) |
| 5 | Admin หน่วยงานแก้ไขเอกสาร (เลิกใช้), retired |
| 6 | User แก้ไขข้อมูล |
| 7 | เลือกวิธีลงนาม (choose signing method) |
| 8 | เลือกวันที่อนุมัติ (before the electronic print) |
| 9 | E.พิมพ์บัตร (electronic print) |
| 10 | M.พิมพ์บัตร (manual print) |
| 11 | เลือกวันที่อนุมัติ (after the manual print) |
| 12 | User อัปโหลดบัตรพนักงาน |
| 13 | Admin หน่วยงาน ตรวจสำเนาบัตร |
| 14 | User แก้ไขบัตรพนักงาน |
| **15** | **ยื่นขอมีบัตรสำเร็จ** (issued; the new card becomes valid here) |
| **16** | **บัตรถูกยกเลิก** (card cancelled, or a request for a new card rejected) |

The rules for each status are in `src/request/request-statuses.ts`, and the rules for each type are in `src/request/request-types.ts`. `CONTEXT.md` defines the terms, and `docs/adr/` records the decisions behind them.

### Request Types

| Type | Reason | Rules of its own |
|---|---|---|
| 1 | First card | Comes only from registering. The only type that can be Reverted to 0. |
| 2 | Card expired | Starts from 30 days before the end date. Started from 15, it leaves the Old card valid until its end date. Keeps the photo. |
| 3 | Card lost | Needs a police report. |
| 4–10 | Destroyed, name, title, level or position changed | None. |
| 11 | Organization changed | Needs a new `user.orgId`. The card gets a new Member Number at status 7. |

A user starts a request of types 2–11 with `POST users/me/card`, at status 15 or 16 only. Any of these types may move the user to another organization when it starts. After that, the organization is fixed until the card is issued.

### Who writes each status

Every write goes through `addStatusEntry` (`src/request/status-history.ts`), which locks the user's row first, so two writers for one user wait for each other.

| Code | Moves the user to |
|---|---|
| `UserAuthService` (register) | 0 |
| `UsersService.validateUser` (admin approves the user) | 1, and sets `is_validate` |
| `UsersService.createNewCardRequest` | 1, from 15 or 16. Deletes the earlier government card and police report, and the photo unless the type is 2. |
| `FilesService.uploadDocuments` | 4. A user may send documents only at 1 or 6, an admin at any status. |
| `MembersService.transactionCreateMember` | The status in `signature_method` (8 for an electronic signature, 10 or 11 for a manual one), only from 7. Creates the `members` row for a first card. |
| `MembersService.transactionUpdateStartDate` | 9 from 8, or 12 from 11. Sets `start_date`, and `end_date = start_date + 5 years − 1 day`. |
| `RequestService.updateStatus` | The `next_status` an admin sends. It refuses a stale `current_status`, a retired status, 16 from anything but 15, and a move back to 0, 1, 6, 7 or 15. Moving to 15 makes the card valid. |
| `RequestService.updateOwnStatus` | 13, from 12, for the signed-in user only. The entry has no approver. |
| `RequestService.revertStatus` | 0, 1, 6, 7 or 15. DEPARTMENT and MINISTRY admins only. |
| `RequestService.rejectRequest` | 16, from 1, 4 or 6, for types 2–11. UNIT, DEPARTMENT and MINISTRY admins only. Every card of the user stops being valid. |

The admin user list groups statuses as `ongoing` (0–14), `activated` (15) and `suspended` (16).

---

## 5. Authentication & authorization

Two **completely parallel** Passport stacks, distinguished only by cookie name and strategy name:

| | Admin | User |
|---|---|---|
| Local strategy | `admin-local` | `user-local` |
| Access strategy | `jwt-access-admin` | `jwt-access-user` |
| Refresh strategy | `jwt-refresh-admin` | `jwt-refresh-user` |
| Access cookie | `Authentication_Admin` | `Authentication_User` |
| Refresh cookie | `Refresh_Admin` | `Refresh_User` |

- `CommonAuthService` (in `shared/`) mints both tokens from `ACCESS_TOKEN_SECRET` / `REFRESH_TOKEN_SECRET` with `*_EXP` seconds, and builds the cookie options (`httpOnly`, `sameSite: lax`, **`secure: false`**).
- Token payload is minimal: `{ id }`. The JWT access strategy re-reads the row from Postgres on every request, so `request.user` carries `{ id, username, role, level? }`.
- Refresh tokens are bcrypt-hashed into `hashedRefreshToken` on the `admins`/`users` row and compared on refresh; logout nulls them out.
- **There is no role guard.** `shared/roles.guard.ts` and `roles.decorator.ts` exist but the guard is entirely commented out. Authorization is effectively "which cookie/guard does this controller require", plus data scoping by organization subtree.
- Two guards check the admin's organization on top of the login: `MinistryAdminGuard` (MINISTRY level) and `MophAdminGuard` (MINISTRY level and code `15000`), both in `src/admin-auth/ministry-admin.guard.ts`.
- `@ValidatedUser()` puts the user guard and `ValidatedUserGuard` on the card-request routes. An unapproved user can log in, but these routes answer 403 `user not validated`. All three guards read the database on every request, so a change applies without a new login.
- Data scoping: the admin and user lists use `getChildIds(orgId)`, which recursively walks `organizations.children` (duplicated in both `UsersService` and `AdminsService`). Routes on one user (request form, experience form, files, Revert, Reject request) use `assertUserInOrg` (`src/organizations/user-org-scope.ts`), which walks up from the user's organization and answers 403 when it never reaches the admin's. The status update, card, approval and delete routes do not check the organization.

### Password reset

Three-part flow shared by both actor types:
1. `POST users/auth/request-password-reset` or `POST admins/auth/request-password-reset` — invalidates prior unused tokens, creates a 32-byte hex token (**admin: 5 min TTL, user: 1 hour TTL** — inconsistent, and the email body says 5 minutes), enqueues an email job.
2. BullMQ `email` queue → `EmailProcessor` → `MailService.sendResetPasswordEmailActual` sends a Thai-language HTML email linking to `${FRONTEND_URL}/resetpassword?token=…`.
3. `POST auth/reset-password { token, newPass }` — validates not-used/not-expired, bcrypt-hashes, updates whichever of `userId`/`adminId` is set, marks the token used.

---

## 6. Modules & endpoints

All paths below are relative to `envocc-card/api/v2`.

### `AdminAuthModule` — `admins/auth`
`POST register` (unguarded), `POST login`, `POST refresh`, `POST logout`, `POST request-password-reset`.
Login/refresh return `{ id, role, level }` where `level` is the admin's **org level** — the frontend's permission signal.

### `UserAuthModule` — `users/auth`
`POST login`, `POST refresh`, `POST logout`, `POST register`, `POST request-password-reset`.
`register` accepts `{ user, experiences[] }`; if `experiences` is empty it routes to `createExecutiveUser`, which rejects position IDs 201–207 ("non-executive user required experiences").

### `AuthModule` — `auth`
`POST reset-password`.

### `AdminsModule` — `admins` (JWT admin)
`GET admins/admins?pages&id|username|email` (exactly one filter allowed), `GET admins/me`.

### `UsersModule`
Admin side (`AdminUserController`, JWT admin): `GET admins/users?page&status&search_term&request_type`, `GET admins/users/all?page&search_term&request_type` (every user of every organization, MINISTRY admins only), `GET admins/users/:userId/requests/form`, `GET admins/users/:userId/requests/exp`, `DELETE admins/users/:id`, `PATCH admins/users/validate/:id`.
User side (`UsersController`, per-route guards): `GET users/me`, `PATCH users/me`, `GET users/me/requests/form` (fully-flattened print payload incl. org hierarchy names th/en and the signer's position), `GET users/me/requests/exp`, and `GET|POST|PATCH|DELETE users/me/experiences[/:expId]`. The routes that change data answer 403 unless the user's status is 0, 1 or 6.
Card requests (`UserCardRequestController`, approved users only): `POST users/me/card?requestType`.

### `MembersModule`
Admin: `GET admins/members/:userId` (the latest card, valid or not), `POST admins/members`, `PATCH admins/members/:userId/deactivate`, `PATCH admins/members/:userId/activate`.
User: `PATCH users/me/members/qrcode` (set QR password), `GET users/me/envcard/qrcode` (the card in effect today).
Common (**unguarded**): `GET common/qrcode?qrcode_number`, `POST common/qrcode/validate`, `GET common/qrcode/verify?token`, `GET common/members/:userId?token`.

**QR verification flow:** the printed card carries an 8-digit `qrcode`; the holder sets a `qrcode_pass`. `validateQrCode` compares the password, mints a random `qrcode_token`, and enqueues a BullMQ `cleanup` job (`delete-qr-token`, 5-minute delay) that nulls the token. `verifyToken` exchanges the token for `user_id`, and `getMemberByToken` (the public card page) returns the card only with the token of that holder. `getMemberByQrcode` returns only a card in effect today (valid, and `start_date` ≤ today ≤ `end_date`), and only while the user's latest request status is **15**, or while a type 2 request that left the Old card valid is running.

### `RequestModule`
Admin: `POST admins/users/requests/update`, `POST admins/users/:userId/requests/revert`, `POST admins/users/:userId/requests/reject`.
User (approved only): `GET users/me/requests/latest`, `POST users/me/requests` (the user's own request, 12 → 13 only; the entry has no approver).

### `OrganizationsModule`
Admin: `POST admins/organizations` (creates a `UNIT` under the caller's org, inheriting its seal/signature/province, and auto-creates a director position `ผู้อำนวยการ<name>`), `GET admins/organizations?ministry=` (required; `true` lists every organization, `false` lists the caller's own and its direct children), `PATCH admins/organizations/:orgId`.
Public: `GET public/organizations?q`, `GET public/organizations/:id` (flattens the ancestor chain into `unit/province/region/department/ministry` id+name pairs).

### `PositionsModule` — `GET public/positions?orgId`
No `orgId` → all non-executive positions. With `orgId` → an array of every executive position of that organization.

### `FilesModule`
User (approved only): `POST users/me/envcard` (.pdf), `POST users/me/photo` (.jpg/.png), `PUT users/me/photo`, `POST users/me/files` (Document upload: govCard PDF, optional experienceForm PDF, photo and policeReport PDF; the photo is required for a request for a new card and the police report for a lost card, unless already stored; only at request status 1 or 6; moves the user to 4), `GET users/me/files/:file`. Admin: `POST admins/users/:userId/files` (the same Document upload on the user's behalf: requestFile/govCard/experienceForm/policeReport, only govCard required, and policeReport for a lost card, no status gate), `GET|DELETE admins/users/:userId/files/:file`, `GET admins/files/envcard?userId` (MOPH admins only). The admin routes for one user work only within the admin's organization and below.

### `SealsModule` / `SignaturesModule` (JWT admin)
`POST admins/seals` (.png), `GET admins/seals`; `POST admins/signatures` (.png + signer name/position), `GET admins/signatures`. Both use a transaction that creates the new asset then re-points the admin's org **and its direct children** at it.

### `CommonDocumentsModule`
Admin: `POST admins/documents` (.pdf, with `doc_type` as a number and a unique `doc_name`), `DELETE admins/documents/:docId` (unlinks the file from disk too). Public: `GET public/documents?docId`.

### `QueueModule` / `MailModule`
Two Bull queues: `cleanup` (QR-token expiry) and `email` (password-reset delivery). Circular dependency between the two modules resolved with `forwardRef`. Redis connection is configured **globally in `app.module.ts` as a literal `{ host: 'redis', port: 6379 }`**, ignoring the validated `REDIS_HOST`/`REDIS_PORT` env vars.

---

## 7. File uploads

`shared/file-multer-options.ts::getMulterOptions(extensions, maxBytes)` returns a Multer config with an extension whitelist (one list, or one per form field), size cap, disk storage in `process.cwd()/assets`, and filenames `${fieldname}-${Date.now()}-${rand}${ext}`. All current call sites use a 10 MB cap. Multer does not create `assets/`, so the directory must exist. Files replaced or deleted inside a transaction are removed from disk only after it commits.

`ServeStaticModule` exposes `join(__dirname, '..', '..', 'assets')` at `/app/assets`; the compose file bind-mounts `./assets` into the container so uploads survive restarts.

---

## 8. Configuration & operations

Required env (validated by Joi at boot — the app refuses to start without them): `SERVER_URL`, `ENDPOINT_PREFIX`, `ACCESS_TOKEN_SECRET`, `ACCESS_TOKEN_EXP`, `REFRESH_TOKEN_SECRET`, `REFRESH_TOKEN_EXP`, `REDIS_HOST`, `REDIS_PORT`; `SERVER_PORT` optional (default 3000).
Read but **not** validated: `DATABASE_URL`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`, `FRONTEND_URL`.

Git ignores `docker.env` and `.env`. Keep secrets out of the repository.

### Commands

```bash
bun install
bun run start:dev        # watch mode
bun run start:prod       # bun run dist/src/main.js
bun run seed             # bun run prisma/seed.ts
bun run lint             # eslint --fix
bun run test             # jest, unit specs in src/
bun run test:e2e         # jest, specs in test/; starts a temporary PostgreSQL in Docker

docker compose up -d database-docker redis    # only the services the API needs
docker compose up -d                          # with the api, from the image on Docker Hub
mise run serve                                # start the api service and expose :3333 with ngrok
```

`docker-compose.yaml` needs an external network, created once with `docker network create shared-web-network`. The `api` service has no `build` section, so `--build` (in the mise `build` task) builds nothing. Tag your own image `rawinan/envocc-card-api:stagging`, or set `API_TAG`.

The compose `api` service runs `prisma generate → nest build → prisma migrate deploy → seed → start:prod` on every boot, so the seeder must stay idempotent (it is — everything is `upsert` inside one `$transaction`, with FK pre-validation that skips and warns on dangling references).

### Staging

`deploy/staging/Makefile` runs from a laptop and works on the server over SSH. `make -C deploy/staging deploy HOST=<ssh host>` builds the tip of `main` (never the working tree), pushes the image tagged with its commit, copies the compose files and seed data, restarts what changed and checks that the API answers. `rollback TAG=<sha>` runs an image pushed earlier. `reset` deletes the staging database, after asking.

`deploy/staging/compose.staging.yml` changes the base file for the server. Nothing is published beyond loopback, a Cloudflare tunnel (`cloudflared`) is the only way in, and `pgadmin` has its own host name behind Cloudflare Access.

---

## 9. State of the code / things to know

- **Pagination is done in memory.** `getAllUsers`, `getAllAdmins`, and `getAllOrganization` fetch every matching row, then `.slice(offset, offset + limit)`. Fine at current scale, a problem later.
- **`getAllUsers` hand-unrolls the org hierarchy 5 levels deep** in the Prisma `select`, then flattens with `pickLevelForRequestForm`. The same recursion trick appears in `getUserRequestForm`, `MembersService.getMember`, and `OrganizationService.getOrganizationById`, each with slightly different depth and shape.
- **Duplicated helpers:** `getChildIds` (users + admins services) and `pickLevelForRequestForm` (users + members, where nothing calls it).
- **`ExperiecesModule` (sic) is never imported** by `AppModule` or `UsersModule`; `ExperiencesService` is listed directly in `UsersModule`'s providers instead, which is why the experience endpoints still work.
- **`ExperiencesService.getAllExperience` returns exceptions instead of throwing them**, so `GET users/me/experiences` answers 200 with an error-shaped body when the user has no experiences. The other experience routes throw.
- **`CleanupService` is unused.** It injects a queue named `cleanUp`, which no module registers. `MembersService` adds the QR cleanup job itself.
- **Throttling is registered but never applied** — `ThrottlerModule.forRoot` is imported with no `APP_GUARD` provider, so no rate limiting is actually in effect.
- **`ClassSerializerInterceptor` is global**, but no entity classes use `@Exclude`; `PrismaService` leaves out the internal columns in `INTERNAL_COLUMNS` (passwords, refresh token hashes, QR password and token), so a query returns them only when it selects them by name.
- `AdminSealController.getSealByIdHandler` / `AdminSignatureController.getSignatureByIdHandler` take `@Query()` without a key, so they receive the whole query object where a number is expected and answer 500.
- `console.log` calls remain alongside the Nest `Logger` in `members.service.ts`.
- `admins.role` and `users.role` are plain strings defaulting to `'admin'`/`'user'`; combined with the disabled roles guard, they are informational only.
- The specs in `test/` cover the card workflow, uploads, authentication and admin scoping. They build the database from `schema.prisma` with `prisma db push`, not from the migrations. `src/` holds only the scaffolded `AppController` spec.
- ADR 0002 (telemetry) is not on `main`. It is on the `telemetry` branch with the rest of that work.
