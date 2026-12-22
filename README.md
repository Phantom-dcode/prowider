# Prowider – Lead Generation & Automatic Distribution System

Customers submit service enquiries through a public form. Each enquiry is saved in PostgreSQL and automatically assigned to exactly three eligible service providers according to fixed business rules, fair rotation and monthly quotas. Providers see their leads on a dashboard that updates automatically. Payments are confirmed through a signed webhook.

- API reference: [docs/API.md](docs/API.md)
- How the distribution, concurrency and webhooks work: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

## Features

- Public enquiry form at `/request-service`, with validation and duplicate prevention in PostgreSQL.
- Automatic distribution to three providers per lead, with mandatory providers, persistent fair rotation and quota enforcement.
- Leads that cannot be fully allocated are kept as `PENDING_ALLOCATION` with a reason, and can be retried.
- Provider dashboard at `/dashboard` with search, service and provider filters, pagination and auto-refresh.
- Subscription and signed payment webhook (HMAC-SHA256), idempotent, with full event history.
- Notification failures are recorded and retried without creating duplicate assignments.
- Protected testing panel at `/test-tools`: 1, 10 and 20 simultaneous leads, payment simulations, provider controls, retries.
- Light and dark themes, light by default.

## Technology stack

| Area | Choice |
|---|---|
| Framework | Next.js 15 (App Router, Route Handlers), React 19, TypeScript |
| Styling | Tailwind CSS v4, Lucide icons, theme tokens in `src/app/globals.css` |
| Database | PostgreSQL 16 (Neon for production), Prisma 6 with the `pg` driver adapter |
| Validation | Zod |
| Auth | Admin accounts, bcryptjs password hashes, database-backed sessions in HTTP-only cookies |
| Tests | Vitest against a real PostgreSQL test database |

## Project structure

```
prisma/
  schema.prisma          data model (constraints and indexes)
  seed.ts, seed-core.ts  idempotent seed: services, providers, rotation rows, admin
  migrations/0001_init   SQL migration
src/
  app/                   pages (/, /request-service, /login, /dashboard, /test-tools) and api/ routes
  components/            theme, layout, ui primitives, forms, dashboard, testing
  lib/                   prisma client, rules, validation, errors, http helpers, session, logger
  services/              distribution, lead, notification, payment, provider, auth, test-tools
  types/api.ts           shared API response types
scripts/
  migrate.ts             applies SQL migrations (and resets test databases)
  e2e.sh                 end-to-end HTTP checks against a running server
tests/                   Vitest suites and helpers
docs/                    API reference and architecture notes
```

## Requirements

- Node.js 20 or newer (tested on Node 22)
- PostgreSQL 14 or newer. Tested on PostgreSQL 16.

## Local installation

```bash
npm install

# 1. Create the databases (psql, as a superuser)
#    CREATE DATABASE prowider;
#    CREATE DATABASE prowider_test;

# 2. Environment: copy the example and set local values
cp .env.example .env
#   DATABASE_URL=postgresql://postgres:postgres@localhost:5432/prowider?schema=public
#   DIRECT_URL=  (same value locally)
#   WEBHOOK_SECRET=<32+ random characters>
#   SESSION_SECRET=<32+ random characters>
#   APP_URL=http://localhost:3000
#   ADMIN_EMAIL=admin@prowider.local
#   ADMIN_PASSWORD=<12+ characters>

# 3. Database: migrations, then seed
npm run db:migrate
npm run db:seed

# 4. Run
npm run dev            # http://localhost:3000
```

Log in at `/login` with `ADMIN_EMAIL` and `ADMIN_PASSWORD`. The public enquiry form at `/request-service` needs no login.

### Generating secrets

```bash
openssl rand -hex 32   # use one value for WEBHOOK_SECRET, another for SESSION_SECRET
```

## Environment variables

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection used by the app |
| `DIRECT_URL` | Non-pooled connection for migrations (Neon). Same as `DATABASE_URL` locally |
| `WEBHOOK_SECRET` | HMAC key for payment webhooks. Never sent to the browser |
| `SESSION_SECRET` | Reserved for signed-session support. Not yet used by the current session scheme |
| `APP_URL` | Public base URL of the app |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Read by `npm run db:seed` to create the admin account. Not used at runtime |

`.env` is ignored by Git. Only `.env.example` (with empty secrets) is committed.

## Database

### Migrations

`npm run db:migrate` applies the SQL files in `prisma/migrations/` in order. Each file runs once, inside a transaction, and is recorded in `_app_migrations`.

Note: the build environment used for this project could not download Prisma's native migration engine. The migration is therefore plain SQL, and the runner applies it directly. On a normal machine you can use `npx prisma migrate deploy`, which reads the same folder.

### Seeding

`npm run db:seed` creates three services, eight providers (P1–P8, each with a quota of 10 and active by default), the provider-to-service mapping, one rotation row per service, and the admin account. It uses upserts, so running it again changes nothing.

### Resetting a test database

```bash
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/prowider_test npm run db:reset:test
```

The reset refuses to run on any database whose name does not end in `_test`.

## Development commands

| Command | Action |
|---|---|
| `npm run dev` | Development server |
| `npm run db:migrate` | Apply pending migrations |
| `npm run db:seed` | Seed (safe to repeat) |
| `npm run db:reset:test` | Empty the test database (name must end in `_test`) |
| `npm test` | Run the Vitest suite against `prowider_test` |
| `npx tsc --noEmit` | Type-check |
| `npm run lint` | ESLint |

## Testing

```bash
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/prowider_test npm run db:migrate
npm test
```

The Vitest configuration sets the test database URL explicitly, so tests never touch the development database. The suite has 42 tests across five files:

- `lead.test.ts`: validation, mobile normalisation, duplicate rule, simultaneous duplicates
- `distribution.test.ts`: the three service rules, persistent rotation across a fresh client, inactive providers, quota exhaustion with rollback, retry, quota ceiling, 20 simultaneous enquiries with database checks
- `payment.test.ts`: pending subscription, success, duplicate events, failure, invalid and tampered signatures, unknown reference, malformed payload
- `notification.test.ts`: failure without losing the lead, retry without new assignments
- `auth.test.ts`: hashing, wrong credentials, token storage, logout, expiry, access checks

HTTP-level checks run against a live production server:

```bash
npm run build && npm start &      # in another terminal
bash scripts/e2e.sh                 # resets the DEV database first, then runs 57 checks
```

## Production build

```bash
npm run build
npm start
```

## Deployment

Target: Vercel for the app and Neon for PostgreSQL. These steps need your accounts.

1. **Create the database.** In Neon, create a project and copy two connection strings: the pooled one for `DATABASE_URL` and the direct one for `DIRECT_URL`.
2. **Push the code** to GitHub.
3. **Import the repository in Vercel.** Framework preset: Next.js. Build command: `npm run build`.
4. **Set environment variables** in Vercel (Production): `DATABASE_URL`, `DIRECT_URL`, `WEBHOOK_SECRET`, `SESSION_SECRET`, `APP_URL` (the Vercel URL), `ADMIN_EMAIL`, `ADMIN_PASSWORD`.
5. **Initialise the database once** from your machine, pointing at Neon:
   ```bash
   DATABASE_URL="<neon direct url>" DIRECT_URL="<neon direct url>" npx prisma migrate deploy
   DATABASE_URL="<neon direct url>" ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run db:seed
   ```
   Use `npm run db:migrate` instead if you prefer the bundled runner.
6. **Deploy**, then check `/login`, submit an enquiry, and open `/dashboard`.

Real-time updates use polling, which works on Vercel's serverless runtime without extra configuration.

## Demo login

After seeding locally: email `admin@prowider.local`, password as set in `ADMIN_PASSWORD`. Change it before any shared deployment.

## Known limitations

- Notifications are simulated. No real email is sent.
- Dashboards refresh by polling every 5 seconds, not by push.
- There are no provider logins. All dashboards use the single admin account.
- Login is not rate-limited.
- `SESSION_SECRET` is reserved and not yet used.
- The UI was checked by compiling and by server-rendered HTML, not in a real browser.
- Quota periods are calendar months in UTC.
