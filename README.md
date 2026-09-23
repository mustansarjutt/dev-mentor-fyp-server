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
libs/
  common/                 # Shared utilities (@app/common), e.g. validateEnv()
  prisma/                 # PrismaModule/PrismaService + generated client (@app/prisma)
  redis/                  # RedisModule/RedisService (@app/redis)
  cloudinary/             # CloudinaryModule/CloudinaryService (@app/cloudinary)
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
