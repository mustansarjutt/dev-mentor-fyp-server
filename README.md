# Dev Mentor Server

Backend for the Dev Mentorship platform (FYP), built as a [NestJS monorepo](https://docs.nestjs.com/cli/monorepo).

## Project structure

```
apps/
  api/                    # Main HTTP API application (default project)
    src/
      config/             # App-level config namespace (port, CORS, NODE_ENV)
      app.module.ts
      main.ts
    test/                 # e2e tests
  admin-api/              # Admin HTTP API
    src/
      admin/              # Admin authentication, seeding, password and avatar routes
      config/             # Admin-specific environment configuration
      tags/               # Tag management (CRUD, search and pagination)
      app.module.ts       # Root configuration, Prisma, Redis and feature modules
      main.ts
    test/                 # Route tests with mocked Prisma, Redis and Cloudinary
    tsconfig.app.json
libs/
  common/                 # Shared utilities (@app/common), e.g. validateEnv()
  prisma/                 # PrismaModule/PrismaService + generated client (@app/prisma)
  redis/                  # RedisModule/RedisService (@app/redis)
  cloudinary/             # CloudinaryModule/CloudinaryService (@app/cloudinary)
  ai/                     # Provider-agnostic LLM layer (@app/ai), Gemini adapter
prisma/
  schema.prisma           # Database schema (client is generated into libs/prisma)
  migrations/
```

Libraries are imported through path aliases, never relative paths:

```ts
import { PrismaService, User } from '@app/prisma';
import { RedisService } from '@app/redis';
import { CloudinaryModule, CloudinaryService } from '@app/cloudinary';
```

## Setup

```bash
cp .env.example .env        # then fill in the values
docker compose up -d        # Postgres (localhost:5431) + Redis (localhost:6379)
npm install                 # also runs `prisma generate` (postinstall)
npm run prisma:migrate      # apply migrations to the dev database
npm run start:dev
```

## Scripts

| Script                             | Description                                     |
| ---------------------------------- | ----------------------------------------------- |
| `start:dev`                        | Run the `api` app in watch mode                 |
| `build` / `start:prod`             | Build to `dist/apps/api` and run it             |
| `typecheck`                        | Type-check the whole monorepo (`tsc --noEmit`)  |
| `lint` / `format`                  | ESLint (with fix) / Prettier over apps and libs |
| `test` / `test:cov` / `test:e2e`   | Unit tests, coverage, e2e tests                 |
| `prisma:generate`                  | Regenerate the Prisma client                    |
| `prisma:migrate` / `prisma:deploy` | Create+apply migrations (dev) / apply (prod)    |
| `prisma:studio`                    | Open Prisma Studio                              |

## Admin API

The admin app is registered as `admin-api` in `nest-cli.json` and inherits the root
TypeScript options and shared library aliases. It uses the existing dependencies,
ESLint, Prettier, and unit-test configuration.

```bash
npm run start:admin:dev    # Start in watch mode (default port 3001)
npm run build:admin        # Build to dist/apps/admin-api
npm run start:admin:prod   # Run the compiled admin app
npm run typecheck:admin    # Type-check the admin app and its imports
```

Set `ADMIN_PORT` in the root `.env` to change the port. The main API remains the
default Nest project and continues to use `PORT`. `start:admin:debug` uses inspector
port 9230 so both apps can be debugged at once.

The admin app uses its own `Admin` table, JWT secret, and `admin_access_token`
HttpOnly cookie. Configure `ADMIN_JWT_SECRET` (at least 32 characters),
`ADMIN_JWT_SECRET_EXPIRES_IN` (seconds; defaults to 900), and
`ADMIN_CORS_ORIGINS` in `.env`. Database, Redis and Cloudinary settings use the
existing shared libraries. Apply the migrations with `npm run prisma:deploy` and
regenerate the client with `npm run prisma:generate` before starting the app.

| Method | Route | Input / behavior |
| --- | --- | --- |
| POST | `/admin/seed` | `X-Seed-Key` header; creates the admin from environment values |
| POST | `/admin/login` | JSON `{ email, password }`; sets the access-token cookie |
| POST | `/admin/logout` | Blacklists the current access token in Redis, then clears the cookie |
| PATCH | `/admin/change-password` | JSON `{ currentPassword, newPassword }` |
| PUT | `/admin/avatar` | Multipart `avatar` file; JPEG, PNG or WebP, up to 5 MiB |
| DELETE | `/admin/avatar` | Clears avatar fields and deletes the Cloudinary image |

Only seed and login are public; all other routes require the admin cookie. Login
returns `{ message, admin }`, with the access token in `Set-Cookie`, following the
main API's pattern. There is no refresh token. Browser clients must include
credentials. Password hashes and Cloudinary public IDs are omitted from responses.
Each login gets a unique token ID. Logout revokes that login until its JWT expiry;
other login sessions remain valid. All protected requests check the Redis blacklist.

To enable seeding, set `ADMIN_SEED_KEY` (at least 32 characters),
`ADMIN_SEED_FIRST_NAME`, `ADMIN_SEED_LAST_NAME`, `ADMIN_SEED_EMAIL`, and
`ADMIN_SEED_PASSWORD`. Passwords require at least eight characters with uppercase,
lowercase, a number and a symbol, and must fit within bcrypt's 72-byte limit.
Seeding accepts no profile fields from the request body and creates no avatar.
Repeating a seed for the same email returns 409 without overwriting the account.
After seeding, remove the seed key and credentials and restart the app to disable
the route. An unset or empty key disables it with 403.

Run the admin route tests with `npm run test:e2e:admin -- --runInBand` and config
tests with `npm test -- --runInBand apps/admin-api/src`. These tests mock external
services and do not seed or modify a real database.

### Tag management

All tag routes require the `admin_access_token` cookie.

| Method | Route | Input / behavior |
| --- | --- | --- |
| POST | `/tag` | JSON `{ name }`; returns 201 with `{ message, tag } |
| GET | `/tag` | Optional `page`, `limit`, `search`; returns `{ tags, pagination }` |
| GET | `/tag/:id` | Returns `{ tag }` |
| PATCH | `/tag/:id` | JSON `{ name }`; renames the tag and regenerates its slug; returns `{ message, tag }` |
| DELETE | `/tag/:id` | Deletes an unused tag; returns `{ message }` |

Tag IDs must be UUID v4 values. Names are trimmed, lowercased and have consecutive
whitespace collapsed, matching tags created by the snippet API. The normalized
name must contain 1–40 characters. Slugs are generated by replacing spaces with
hyphens; punctuation is preserved so `c`, `c++` and `c#` remain distinct. Only
`name` is accepted in create/update bodies; clients cannot override the slug or ID.

Lists are sorted by name and ID, with case-insensitive search across names and
slugs. Pagination defaults to `page=1&limit=20`; page must be 1–1,000,000 and limit
1–100. `pagination` contains `page`, `limit`, `total` and `totalPages`. A blank
search returns all tags within the requested page; an empty result has zero total
pages. Search accepts up to 40 characters.

Missing tags return 404. A duplicate name or slug returns 409, including concurrent
writes. Deleting a tag attached to any snippet returns 409 and preserves the tag
and its links. Renaming a tag keeps existing snippet links through the tag ID.

## AI review

Posting a snippet (or submitting a draft) sets it to `PENDING_AI` and queues an AI
review on a BullMQ queue in Redis. The request returns immediately; a worker in the
same process calls the configured model and stores the result in `AiReview` and
`AiReviewComment`.

| Outcome | Snippet status | AI review |
| --- | --- | --- |
| Valid code | `AWAITING_MENTOR` (mentor queue) | `COMPLETED` with verdict, score, comments and up to 3 AI tags |
| Not code, wrong language or malicious | `REJECTED` | `COMPLETED` with `rejectionReason` |
| Provider keeps failing | `AWAITING_MENTOR` | `FAILED` (mentors can still review) |

- Editing `code`, `language` or `description` while `PENDING_AI` or `AWAITING_MENTOR`
  starts a new review. Title-only and tag-only edits do not. Each new review bumps
  `CodeSnippet.revision`; results for an older revision are discarded.
- A rejected snippet can be edited and resubmitted with `POST /code-snippet/:id/submit`.
- `POST /code-snippet/:id/ai-review/retry` restarts a `FAILED` review before a mentor
  claims the snippet.
- `GET /code-snippet/:id/ai-review/events` is a Server-Sent Events stream for the
  author (`new EventSource(url, { withCredentials: true })`). It sends `status`
  events `{ snippetId, revision, aiStatus, snippetStatus }` plus a `ping` every 15 s,
  and closes once the snippet leaves `PENDING_AI` (or after 3 minutes). Fetch
  `GET /code-snippet/:id` afterwards for the full review.
- Each user can request `AI_REVIEW_DAILY_LIMIT_PER_USER` reviews per day (429 after
  that). The queue rate limit, retries with backoff and a 5-minute sweeper that
  re-queues stuck reviews are configured through the `AI_REVIEW_*` variables.

To switch providers, add an adapter in `libs/ai/src/providers`, register it in
`ai.provider.ts`, and set `AI_PROVIDER` and `AI_MODEL`. The Gemini free tier may use
submitted content to improve Google's products; use a paid tier for production.

## Configuration

Configuration uses `@nestjs/config` [namespaces](https://docs.nestjs.com/techniques/configuration#configuration-namespaces):

- The app calls `ConfigModule.forRoot()` once, which loads `.env`.
- Each library owns its env vars: it declares a validation class and a `registerAs()` namespace
  (`databaseConfig`, `redisConfig`, `cloudinaryConfig`) and registers it with
  `ConfigModule.forFeature()`. Missing or invalid variables fail at startup with a clear message.
- Inject typed config instead of reading raw keys:

  ```ts
  constructor(
    @Inject(redisConfig.KEY) config: ConfigType<typeof redisConfig>,
  ) {}
  ```

See `.env.example` for all variables.

### Module scope

- `PrismaModule` and `RedisModule` are global, imported once in `AppModule`.
- `CloudinaryModule` is **not** global. Import it in the feature modules that upload files; its
  `CLOUDINARY_*` variables are only required once a module imports it.

## Adding apps and libraries

```bash
npx nest g app <name>       # e.g. a background worker
npx nest g lib <name>       # accept the default "@app" prefix
```

The CLI updates `nest-cli.json` and `tsconfig.json` paths. Also add the new lib to the
`moduleNameMapper` in `package.json` (unit tests) and `apps/api/test/jest-e2e.json` (e2e).

## Notes

- `@nestjs/config` v12 is ESM-only. The test scripts run Jest with `--experimental-vm-modules`
  so it can `require()` it. Use `npm test`, not bare `npx jest`.
- The Prisma client is generated into `libs/prisma/src/generated` (git-ignored) with
  extensionless imports so webpack and Jest resolve it without extra config.
