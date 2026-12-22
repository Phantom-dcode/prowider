<h1 align="center">Prowider</h1>

<p align="center">
  <strong>Lead generation, fair distribution, and provider operations in one production-ready SaaS platform.</strong>
</p>

<p align="center">
  <strong>Live Demo:</strong> <a href="https://prowider-rouge.vercel.app/">https://prowider-rouge.vercel.app/</a>
</p>

<p align="center">
  <a href="https://github.com/Phantom-dcode/prowider">https://github.com/Phantom-dcode/prowider</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-16.5.3-black?logo=nextdotjs&logoColor=white" alt="Next.js 16.5.3">
  <img src="https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white" alt="TypeScript 5">
  <img src="https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white" alt="PostgreSQL 16">
  <img src="https://img.shields.io/badge/Prisma-6.19.3-2D3748?logo=prisma&logoColor=white" alt="Prisma 6.19.3">
  <img src="https://img.shields.io/badge/Tailwind_CSS-4-38B2AC?logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4">
  <img src="https://img.shields.io/badge/Vitest-5.1.2-6E9F18?logo=vitest&logoColor=white" alt="Vitest 5.1.2">
  <img src="https://img.shields.io/badge/Vercel-Deployed-black?logo=vercel&logoColor=white" alt="Vercel">
</p>

---

## ✨ Overview

Prowider is a full-stack lead operations platform built with the Next.js App Router. Customers submit service enquiries through a public form, and each enquiry is stored in PostgreSQL and distributed to exactly three eligible providers.

The system combines database constraints, row locks, conditional quota updates, persistent round-robin rotation, signed payment webhooks, database-backed admin sessions, and a live provider dashboard.

> Prowider is designed to keep allocation deterministic, idempotent, and safe under concurrent requests.

---

## 🚀 Features

- Public enquiry intake with Zod validation and mobile-number normalization.
- Exactly three provider assignments per lead, based on fixed service rules.
- Persistent fair rotation across provider pools.
- Atomic monthly quota enforcement with rollback on allocation failure.
- Duplicate enquiry prevention through a database unique constraint.
- Pending allocation tracking with actionable reasons and retry support.
- Admin dashboard with PostgreSQL-backed totals, provider summaries, search, filters, pagination, and polling refresh.
- Database-backed admin authentication using bcrypt password hashes and HTTP-only session cookies.
- HMAC-SHA256 payment webhook verification, replay protection, event history, and audit logs.
- Notification failure recording and retry without creating duplicate assignments.
- Protected testing panel for bulk lead generation, provider controls, payment simulations, allocation retries, and notification retries.
- Responsive light and dark themes.

---

## 🎯 Exact Lead Distribution Rules

Each service is configured to produce exactly three provider assignments:

| Service | Mandatory providers | Rotating pool | Extra pool slots |
|---|---|---|---|
| `SERVICE_1` | `P1` | `P2`, `P3`, `P4` | 2 |
| `SERVICE_2` | `P5` | `P6`, `P7`, `P8` | 2 |
| `SERVICE_3` | `P1`, `P4` | `P2`, `P3`, `P5`, `P6`, `P7`, `P8` | 1 |

### Allocation guarantees

1. The lead row is locked so concurrent retries cannot allocate the same lead twice.
2. Candidate providers are locked in a fixed ascending provider-code order to avoid deadlocks.
3. A provider must be active and have remaining monthly quota.
4. The mandatory providers are reserved first.
5. Remaining slots are selected from the rotating pool, starting at the persisted cursor.
6. A conditional database update reserves quota atomically.
7. The transaction commits only when all required assignments and notification rows are written.
8. If allocation is blocked, the transaction rolls back and the lead becomes `PENDING_ALLOCATION` with a reason.

The cursor is stored in PostgreSQL, so fair rotation continues across restarts. Quota periods are calendar months in UTC. A provider's counter rolls forward when the stored period is older than the current period.

---

## 🧱 Tech Stack

| Area | Technology |
|---|---|
| Framework | Next.js 16 App Router, React 19 |
| Language | TypeScript 5 |
| Styling | Tailwind CSS 4, Lucide React |
| Database | PostgreSQL 16 |
| ORM and driver | Prisma 6.19.3, `@prisma/adapter-pg`, `pg` |
| Validation | Zod 3 |
| Authentication | bcryptjs, database-backed sessions, HTTP-only cookies |
| Testing | Vitest 5 against a real PostgreSQL test database |
| Deployment | Vercel |

---

## 🏗️ Architecture

```mermaid
flowchart LR
    C[Customer] --> F[Public enquiry form]
    A[Admin] --> D[Dashboard and testing panel]

    F --> R[Next.js route handlers]
    D --> R
    W[Signed payment webhook] --> R

    R --> S[Service layer]
    S --> P[Prisma Client]
    P --> DB[(PostgreSQL)]

    S --> L[Lead distribution]
    S --> H[Authentication]
    S --> M[Payment and webhook handling]
    S --> N[Notification handling]

    L --> DB
    H --> DB
    M --> DB
    N --> DB
```

Route handlers validate requests and map errors to API responses. Business rules live in the service layer, while PostgreSQL constraints and transactions provide the final safety boundary.

For detailed concurrency, allocation, and webhook behavior, see:

- [Architecture notes](docs/ARCHITECTURE.md)
- [API reference](docs/API.md)

---

## 📁 Project Structure

```text
prowider/
├── prisma/
│   ├── schema.prisma
│   ├── seed.ts
│   ├── seed-core.ts
│   └── migrations/0001_init/migration.sql
├── scripts/
│   ├── migrate.ts
│   └── e2e.sh
├── src/
│   ├── app/
│   │   ├── api/
│   │   ├── dashboard/
│   │   ├── login/
│   │   ├── request-service/
│   │   └── test-tools/
│   ├── components/
│   ├── lib/
│   ├── services/
│   └── types/
├── tests/
├── docs/
├── package.json
└── vitest.config.mts
```

---

## ⚙️ Local Setup

### Requirements

- Node.js 20 or newer
- PostgreSQL 14 or newer
- npm

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

```bash
cp .env.example .env
```

Set the values described in the environment table below. For local development, `DATABASE_URL` and `DIRECT_URL` can point to the same PostgreSQL database.

### 3. Create the database

Create a development database, for example `prowider`, and a separate test database named `prowider_test`.

```sql
CREATE DATABASE prowider;
CREATE DATABASE prowider_test;
```

### 4. Apply migrations and seed data

```bash
npm run db:migrate
npm run db:seed
```

The bundled migration runner applies SQL migrations in order. The seed creates the three services, eight providers, provider-service mappings, allocation rotation rows, and the initial admin account.

### 5. Start the development server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

The public enquiry form is available at `/request-service`. The admin dashboard is available at `/dashboard` after logging in at `/login`.

---

## 🔐 Environment Variables

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection used by the application |
| `DIRECT_URL` | Yes | Direct PostgreSQL connection required by the Prisma schema |
| `WEBHOOK_SECRET` | Yes | HMAC-SHA256 key for payment webhook verification |
| `SESSION_SECRET` | Reserved | Currently not used by the database-backed session implementation |
| `APP_URL` | Yes | Public application base URL |
| `ADMIN_EMAIL` | Seed only | Initial admin email created by the seed script |
| `ADMIN_PASSWORD` | Seed only | Initial admin password created by the seed script |

Generate independent webhook and session secrets with:

```bash
openssl rand -hex 32
```

Never commit `.env`. The repository ignores environment files and commits only `.env.example`.

---

## 🧪 Testing

The test suite runs against a real PostgreSQL database. It is intentionally separate from the development database.

```bash
DATABASE_URL="postgresql://YOUR_ROLE@localhost:5432/prowider_test?schema=public" npm run db:migrate
npm test
```

Replace `YOUR_ROLE` with your local PostgreSQL role. The current `vitest.config.mts` also uses `prowider_test` with the role `logeshkumar`; update that test database URL if your local role differs.

To reset only a test database:

```bash
DATABASE_URL="postgresql://YOUR_ROLE@localhost:5432/prowider_test?schema=public" npm run db:reset:test
```

The reset command refuses to run unless the database name ends in `_test`.

### Available checks

| Command | Purpose |
|---|---|
| `npm test` | Run the full Vitest suite |
| `npm run build` | Generate Prisma Client, compile Next.js, and run TypeScript checking |
| `npm run lint` | Run ESLint |
| `npm run db:generate` | Generate Prisma Client |
| `npm run db:migrate` | Apply SQL migrations |
| `npm run db:seed` | Seed the database |

The suite covers lead validation, duplicate enquiries, concurrent allocation, quota handling, rotation, payment events, webhook signatures, notification retries, and authentication.

---

## ☁️ Deployment

Prowider is configured for Vercel with PostgreSQL.

1. Create a PostgreSQL database and copy its pooled and direct connection strings.
2. Push the repository to GitHub.
3. Import the repository into Vercel with the Next.js preset.
4. Set `DATABASE_URL`, `DIRECT_URL`, `WEBHOOK_SECRET`, `APP_URL`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` in the Vercel Production environment.
5. Use `npm run build` as the build command. It runs `prisma generate` before `next build`.
6. Apply the SQL migration and seed the database from a machine that can reach PostgreSQL.
7. Deploy and verify `/login`, `/request-service`, and `/dashboard`.

The dashboard uses polling every five seconds, which works on Vercel's serverless runtime without additional real-time infrastructure.

---

## 🔎 Implementation Notes

- Notification delivery is simulated in `src/services/notification.service.ts`; no real email provider is connected.
- Provider dashboards are protected by the single admin session. There are no separate provider accounts.
- Login is not rate-limited.
- `SESSION_SECRET` is reserved for future signed-session support.
- The dashboard refreshes by polling rather than push notifications.
- Quota periods are calendar months in UTC.

---

## 👤 Author

Created and maintained by [Phantom-dcode](https://github.com/Phantom-dcode).

Repository: [https://github.com/Phantom-dcode/prowider](https://github.com/Phantom-dcode/prowider)

Live demo: [https://prowider-rouge.vercel.app/](https://prowider-rouge.vercel.app/)
