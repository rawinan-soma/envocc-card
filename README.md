# EnvOcc Card API

Backend REST API for the EnvOcc Card system, where health workers apply for the occupational and environmental health credential card, and the admins of their organization review, approve, print and verify it. The frontend is a separate project.

The API is a [NestJS 11](https://nestjs.com) application that runs on [Bun](https://bun.sh). It stores data in PostgreSQL 17 through Prisma 6, and runs background jobs on Redis with BullMQ.

## Documentation

| Document | What it covers |
|---|---|
| [CONTEXT.md](CONTEXT.md) | The domain terms: Request Status, Request Type, Revert, Reject request, Member Number and the others. Start here. |
| [project.md](project.md) | How the code is organized: modules, endpoints, workflow, authentication, operations and known limits. |
| [docs/api-changes.md](docs/api-changes.md) | API changes for the frontend, with example requests and every error. |
| [CHANGELOG.md](CHANGELOG.md) | What changed in each merged pull request, in Thai and English. |
| [docs/handover/](docs/handover/README.md) | Handover guide for the next maintainer, in Thai: the workflow, operations, access and open work. |
| [docs/adr/](docs/adr/) | Decisions about the card workflow, and why they were made. |
| [docs/envocc-card.html](docs/envocc-card.html) | Architecture diagram. Open it in a browser. Its source is `docs/envocc-card.architecture.json`. |
| [bruno/](bruno/) | A [Bruno](https://www.usebruno.com) collection with a request for every route. |

A running API also serves Swagger at `/apidoc`, outside the global prefix.

## Requirements

- Bun 1.3.0, the version that `mise.toml` pins
- Docker with Compose, for PostgreSQL, Redis and the e2e tests

## Configuration

`docker-compose.yaml` reads `docker.env`. An API that runs outside Docker reads `.env`. Git ignores both files. Never commit them.

| Variable | Required | Use |
|---|---|---|
| `DATABASE_URL` | yes | PostgreSQL connection string. Prisma reads it. |
| `SERVER_URL` | yes | URL of this API. |
| `ENDPOINT_PREFIX` | yes | Global route prefix, `envocc-card/api/v2`. |
| `ACCESS_TOKEN_SECRET`, `REFRESH_TOKEN_SECRET` | yes | JWT signing secrets. |
| `ACCESS_TOKEN_EXP`, `REFRESH_TOKEN_EXP` | yes | Token lifetimes, in seconds. |
| `REDIS_HOST`, `REDIS_PORT` | yes | Checked at startup but not used. The code always connects to `redis:6379`. |
| `SERVER_PORT` | no | Listening port. The default is 3000. |
| `SMTP_USER`, `SMTP_PASS` | for email | Gmail account that sends password reset emails. |
| `MAIL_FROM` | no | Sender address. The default is `SMTP_USER`. |
| `FRONTEND_URL` | for email | Base URL of the link in the reset email. The default is `http://localhost:3000`. |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | with Compose | Used by the PostgreSQL container. |

The API does not start when a variable that the Joi schema in `src/app.module.ts` requires is missing. The schema does not check `DATABASE_URL` or the email variables.

## Run it with Docker Compose

```bash
docker network create shared-web-network   # once
docker build -t rawinan/envocc-card-api:stagging .
docker compose up -d
```

The `api` service has no `build` section, so Compose runs whichever image has the tag `rawinan/envocc-card-api:${API_TAG:-stagging}`. Without the `docker build` step, it uses the image from Docker Hub instead of your working tree.

At each start, the container generates the Prisma client, builds the app, applies the migrations and runs the seed. The API then answers at `http://localhost:3333/envocc-card/api/v2/`.

## Run it on your machine

1. Start the database and Redis with `docker compose up -d database-docker redis`. PostgreSQL listens on port 5440.
2. Make the host name `redis` resolve to `127.0.0.1`, for example in `/etc/hosts`. The code does not read `REDIS_HOST`.
3. Create `.env`, with `DATABASE_URL` pointing to `localhost:5440`.
4. Install, prepare the database and start the API:

   ```bash
   bun install
   mkdir -p assets              # uploads go here
   bunx prisma generate
   bunx prisma migrate deploy
   bun run seed
   bun run start:dev
   ```

The API then answers at `http://localhost:3000/envocc-card/api/v2/`.

## Test and lint

```bash
bun run test        # unit specs in src/
bun run test:e2e    # specs in test/, against a real PostgreSQL
bun run lint        # eslint, and it fixes what it can
bun run format      # prettier
```

`test:e2e` starts a temporary PostgreSQL container and removes it afterwards. To use a server that is already running, set `TEST_DATABASE_URL` to its URL without a database name.

To try a change in the running app, use the scripts in [.claude/skills/verify](.claude/skills/verify/SKILL.md). They start a separate stack with its own data.

## Deploy to staging

Run the staging Makefile from the repository root:

```bash
make -C deploy/staging env HOST=<ssh host> FILE=docker.env     # once
make -C deploy/staging deploy HOST=<ssh host>
make -C deploy/staging rollback HOST=<ssh host> TAG=<sha>
```

`deploy` builds and pushes the tip of `main`, never the working tree. For the other targets, run `make -C deploy/staging help`. On staging, `docker.env` also needs `TUNNEL_TOKEN`, `PGADMIN_EMAIL` and `PGADMIN_PASSWORD`. `PUBLIC_URL` is optional, and `make check` uses it to test the Cloudflare tunnel.
