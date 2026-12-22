# Architecture: distribution, concurrency and webhook security

This document explains the three parts of Prowider that carry the most risk: lead distribution, concurrency control and payment webhooks.

## 1. Layers

```
Route handlers (src/app/api)   thin: parse input, check admin session, map errors to JSON
        │
Services (src/services)        business rules and transactions
        │
Prisma + PostgreSQL            constraints are the final guard
```

Route handlers hold no business logic. Every rule lives in one place: `src/lib/rules.ts` for the distribution rules, and the services for everything else.

## 2. Distribution rules

`src/lib/rules.ts` is the single source of truth. Each service names its mandatory providers, a pool, and how many extra slots to fill from the pool. A module-load check fails fast if a rule does not produce exactly three providers.

| Service | Mandatory | Pool | Extra slots |
|---|---|---|---|
| Service 1 | P1 | P2, P3, P4 | 2 |
| Service 2 | P5 | P6, P7, P8 | 2 |
| Service 3 | P1, P4 | P2, P3, P5, P6, P7, P8 | 1 |

### Allocation for one lead

All of these steps run inside one database transaction (`src/services/distribution.service.ts`):

1. Lock the lead row (`SELECT … FOR UPDATE`). If it is already assigned, return the existing assignments. This makes retries idempotent.
2. Lock every candidate provider for the service, in ascending code order.
3. Roll monthly counters forward. A counter from an older period (`quotaPeriod` ≠ current month) starts again at zero.
4. Check mandatory providers. Each must be active and under quota. Reserve one unit for each. If any fails, raise `AllocationBlocked`.
5. Walk the pool starting at the persisted cursor. Skip ineligible providers, reserve one unit for each chosen provider, and stop when the extra slots are filled. If too few are found, raise `AllocationBlocked`.
6. Save the new cursor: one past the last index chosen, modulo the pool size.
7. Insert the assignments, each with a pending notification row, and mark the lead `ASSIGNED`.
8. Commit.

If step 4 or 5 raises `AllocationBlocked`, PostgreSQL rolls back every reservation made so far. The lead is then marked `PENDING_ALLOCATION` with the reason in a separate small update. A lead is never partly assigned.

### Why the rotation is fair

The cursor moves forward past each provider chosen, so the next lead starts from the next provider. Example for Service 1 with pool [P2, P3, P4]:

| Lead | Starts at | Chosen | Cursor after |
|---|---|---|---|
| 1 | P2 | P2, P3 | P4 |
| 2 | P4 | P4, P2 | P3 |
| 3 | P3 | P3, P4 | P2 |
| 4 | P2 | P2, P3 | P4 |

Over 10 leads the three pool providers receive 7, 7 and 6 assignments. The test suite asserts that the spread is never more than one. Because the cursor is stored in the `AllocationRotation` table, the sequence continues the same way after a restart.

## 3. Concurrency control

Several layers work together. None of them is enough alone.

| Layer | Protects against |
|---|---|
| `UNIQUE (customerMobile, serviceId)` | Duplicate enquiries, including simultaneous ones. The second insert fails with a unique violation, which becomes HTTP 409. |
| `UNIQUE (leadId, providerId)` | A provider receiving the same lead twice |
| `CHECK (quotaUsed BETWEEN 0 AND monthlyQuota)` | Quota overrun, even from a code bug |
| Row lock on the lead | Two requests allocating the same lead |
| Fixed-order row locks on providers | Deadlocks between allocations |
| Conditional `UPDATE … WHERE quotaUsed < monthlyQuota` | Two requests consuming the last unit of quota |
| Retry on `P2034`, `40001` and `40P01` (up to 5 attempts, with jitter) | Transient serialization conflicts and deadlocks |

Why locking all candidate providers in one fixed order matters: two transactions that each lock providers in different orders can wait on each other forever. If every transaction locks in the same order, one simply waits for the other to finish.

Tests cover this: 20 simultaneous Service 1 enquiries produce exactly 10 allocated and 10 pending leads, and the database is checked directly for the three-assignments rule and quota equality. A mixed run of 20 across all services checks that each provider's quota counter equals its number of assignments.

## 4. Subscriptions and payment webhooks

### Flow

1. `POST /api/subscribe` creates a `Subscription` and a `Payment`, both `PENDING`. Nothing is activated.
2. The gateway calls `POST /api/webhook/payment-success` with a signed event.
3. The service verifies the signature. Only then does it parse and store anything.
4. One transaction runs (`processPaymentEvent`):
   - Lock the `Payment` row.
   - Insert into `PaymentEvent` with `ON CONFLICT (eventId) DO NOTHING`. If nothing is inserted, the event is a duplicate and the transaction stops with `DUPLICATE_EVENT`.
   - For a success event on a payment that is not yet `SUCCESS`: mark the payment `SUCCESS`, activate the subscription, lock the provider, and set `quotaUsed = 0` for the current period.
   - For a failure event on a `PENDING` payment: mark it `FAILED`.
   - Write an audit log entry.
5. After a committed activation, pending leads are retried and their notifications sent. A failure here is logged and does not undo the payment.

### Signature

- Header `X-Webhook-Signature`: lowercase hex HMAC-SHA256 of the exact raw body, keyed with `WEBHOOK_SECRET`.
- The raw body is read with `req.text()`, not parsed JSON, so the signature covers the exact bytes sent.
- Comparison uses `crypto.timingSafeEqual`, which does not leak how many characters matched.
- Rejections return 401 and are written to the audit log.

### Idempotency and replay

| Situation | Result | Quota |
|---|---|---|
| Same `eventId` delivered again | `DUPLICATE_EVENT` | unchanged |
| New event for an already-paid payment | `ALREADY_SUCCEEDED` | not reset |
| Success after failure | `PAYMENT_SUCCEEDED` | reset once |
| Failure after success | `NO_CHANGE` | unchanged; a paid payment is final |

Every event is stored, so the payment history is complete.

## 5. Real-time updates

The dashboard polls `GET /api/dashboard` and each provider card polls its own lead list every 5 seconds. Polling was chosen over server-sent events because it works reliably on Vercel's serverless runtime. Updates appear only after a transaction commits, so the screen never shows an uncommitted allocation. The connection indicator reports a problem and retries if a request fails.

## 6. Known gaps

- No real email delivery. Notifications use a simulated adapter (`src/services/notification.service.ts`), and a real provider can be plugged in there.
- Refresh is polling-based, not push-based.
- Provider logins do not exist yet. All dashboards sit behind the single admin account.
- Login has no rate limiting. Add it before production.
- Sessions are database-backed and can be revoked. `SESSION_SECRET` is reserved and not yet used.
