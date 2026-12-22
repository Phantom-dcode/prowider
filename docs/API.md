# Prowider API reference

Base URL: `APP_URL` (for example `http://localhost:3000`).

## Conventions

**Success** responses use this envelope, with the HTTP status code set by the endpoint:

```json
{ "ok": true, "data": { } }
```

**Errors** use this envelope. `details` appears only for validation errors, where it maps each field to its messages:

```json
{ "ok": false, "error": { "code": "VALIDATION_ERROR", "message": "Request validation failed", "details": { "mobile": ["Enter a valid 10-digit mobile number"] } } }
```

| Status | Code | Meaning |
|---|---|---|
| 400 | `VALIDATION_ERROR`, `INVALID_JSON`, `MALFORMED_PAYLOAD` | Input failed validation |
| 401 | `UNAUTHORIZED` | No valid admin session |
| 401 | `INVALID_SIGNATURE` | Webhook signature missing or wrong |
| 404 | `NOT_FOUND` | Unknown provider, lead, or payment reference |
| 405 | `METHOD_NOT_ALLOWED` | Wrong HTTP method (webhook accepts POST only) |
| 409 | `DUPLICATE_ENQUIRY` | Same mobile already enquired about this service |
| 500 | `INTERNAL_ERROR` | Unexpected error. Details are logged, not returned |

**Authentication.** Admin endpoints need the `prowider_session` cookie, set by `POST /api/auth/login` as HTTP-only, `SameSite=Lax`, and `Secure` in production. Each protected route checks the session on the server, so hiding a button in the UI is not what protects it.

**Service codes:** `SERVICE_1`, `SERVICE_2`, `SERVICE_3`. **Provider codes:** `P1` … `P8`.

---

## Public endpoints

### POST /api/leads
Submit a customer enquiry. Saves the lead, allocates it to three providers, then sends provider notifications.

- **Auth:** none
- **Body**
  | Field | Type | Rules |
  |---|---|---|
  | `customerName` | string | 2–80 characters, letters, spaces, `.`, `'`, `-` |
  | `mobile` | string | 10-digit Indian mobile starting 6–9. `+91`, `91`, or `0` prefix and spaces or dashes are accepted and normalised |
  | `city` | string | 2–60 characters |
  | `serviceCode` | string | `SERVICE_1`, `SERVICE_2`, or `SERVICE_3` |
  | `description` | string | 10–1000 characters |

- **Request**
  ```bash
  curl -X POST http://localhost:3000/api/leads -H 'Content-Type: application/json' -d '{
    "customerName": "Ravi Menon", "mobile": "+91 9123456780", "city": "Chennai",
    "serviceCode": "SERVICE_1", "description": "Need support for a new office setup"}'
  ```
- **Response 201**
  ```json
  { "ok": true, "data": {
      "leadId": "cmxyhqvov0000zl7dlt6ef9b6",
      "serviceCode": "SERVICE_1",
      "allocation": { "status": "ASSIGNED", "providerCodes": ["P1", "P2", "P3"], "assignmentIds": ["…", "…", "…"] },
      "notifications": { "sent": 3, "failed": 0 } } }
  ```
  If allocation cannot be completed, `allocation.status` is `PENDING_ALLOCATION` with a `reason` and no assignments. The lead is still saved. Status is 201 in both cases.
- **Errors:** 400 validation, 409 `DUPLICATE_ENQUIRY`.

### POST /api/subscribe
Creates a **PENDING** subscription and payment request. This never activates anything. Activation happens only through the verified webhook.

- **Auth:** none (creates pending records only)
- **Body:** `{ "providerCode": "P1" }`
- **Response 201**
  ```json
  { "ok": true, "data": { "subscriptionId": "…", "paymentReference": "PAY-P1-3F9A…", "status": "PENDING", "amountPaise": 99900, "message": "Payment is pending…" } }
  ```
- **Errors:** 400 invalid code, 404 unknown provider.

### POST /api/webhook/payment-success
Payment gateway callback. Handles both success and failure events, chosen by `type`.

- **Auth:** HMAC signature in header `X-Webhook-Signature`: lowercase hex HMAC-SHA256 of the **exact raw body** using `WEBHOOK_SECRET`.
- **Body**
  ```json
  { "eventId": "evt_0001_unique", "type": "payment.succeeded", "paymentReference": "PAY-P1-3F9A…", "occurredAt": "2026-12-22T09:00:00Z" }
  ```
  `type` is `payment.succeeded` or `payment.failed`. `eventId` must be unique per gateway event (8–100 characters).
- **Signing example**
  ```bash
  BODY='{"eventId":"evt_0001_unique","type":"payment.succeeded","paymentReference":"PAY-P1-3F9A"}'
  SIG=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "$WEBHOOK_SECRET" -hex | awk '{print $NF}')
  curl -X POST http://localhost:3000/api/webhook/payment-success -H 'Content-Type: application/json' -H "X-Webhook-Signature: $SIG" --data-binary "$BODY"
  ```
- **Response 200** `data.outcome` is one of:
  | Outcome | Meaning |
  |---|---|
  | `PAYMENT_SUCCEEDED` | First success. Subscription active, quota reset to 0 used (10 remaining), pending leads retried |
  | `PAYMENT_FAILED` | Payment marked failed. Subscription stays pending, quota unchanged |
  | `DUPLICATE_EVENT` | This `eventId` was already processed. Nothing changed |
  | `ALREADY_SUCCEEDED` | New event for an already-paid payment. Quota is **not** reset again |
  | `NO_CHANGE` | Event valid, but the payment is already final for this event type |
- **Errors:** 401 `INVALID_SIGNATURE` (also logged to the audit log), 400 malformed body, 404 unknown reference, 405 for GET.

---

## Admin endpoints (session cookie required)

### POST /api/auth/login
- **Body:** `{ "email": "admin@example.com", "password": "…" }`
- **Response 200:** `{ "ok": true, "data": { "admin": { "id": "…", "email": "…" } } }` and sets the `prowider_session` cookie.
- **Errors:** 401 `UNAUTHORIZED` (same message for wrong password and unknown email).

### POST /api/auth/logout
Deletes the session on the server and clears the cookie. **Response 200** `{ "loggedOut": true }`.

### GET /api/auth/me
**Response 200:** `{ "ok": true, "data": { "admin": { "id", "email" } } }`.

### GET /api/dashboard
Overview for the dashboard. Every value comes from PostgreSQL.
- **Response 200**
  ```json
  { "ok": true, "data": {
      "stats": { "totalLeads": 43, "allocatedLeads": 24, "pendingLeads": 19, "failedNotifications": 0 },
      "providers": [ { "id": "…", "code": "P1", "name": "Provider 1", "active": true, "emailDeliveryEnabled": true,
                       "services": ["SERVICE_1", "SERVICE_3"], "monthlyQuota": 10, "quotaPeriod": "2026-12",
                       "used": 10, "remaining": 0, "percentUsed": 100, "totalReceived": 14 } ],
      "pendingAllocations": [ { "id": "…", "customerName": "…", "serviceCode": "SERVICE_1", "serviceName": "Service 1", "city": "…", "createdAt": "…", "reason": "Mandatory provider P1 has reached its monthly quota (10/10)" } ],
      "recentLeads": [ { "id": "…", "customerName": "…", "customerMobile": "…", "city": "…", "serviceCode": "…", "serviceName": "…", "businessStatus": "NEW", "allocationStatus": "ASSIGNED", "createdAt": "…" } ] } }
  ```

### GET /api/providers
All eight providers with quota figures (same shape as `providers[]` above).

### GET /api/providers/{id}
One provider summary. `{id}` is the provider's database id. **Errors:** 404.

### GET /api/providers/{id}/leads
Leads assigned to one provider, newest first.
- **Query:** `page` (default 1), `pageSize` (default 5, max 50), `q` (matches customer name or mobile), `service` (`SERVICE_1` … `SERVICE_3`)
- **Response 200:** `{ "ok": true, "data": { "total": 1, "page": 1, "pageSize": 5, "items": [ { "assignmentId", "receivedAt", "notificationStatus", "lead": { "id", "customerName", "customerMobile", "city", "serviceCode", "serviceName", "description", "businessStatus", "allocationStatus" } } ] } }`

### GET /api/leads
All leads, paginated.
- **Query:** `page`, `pageSize` (max 50), `q`, `service`, `allocationStatus` (`ASSIGNED` or `PENDING_ALLOCATION`)

---

## Testing-panel endpoints (admin session required)

| Method and path | Body | What it does |
|---|---|---|
| `POST /api/test-tools/generate-lead` | optional `{ "serviceCode" }` | Creates one random lead through the real intake flow |
| `POST /api/test-tools/generate-bulk-leads` | `{ "count": 10 \| 20 }` | Fires that many enquiries at the same moment; returns `created`, `assigned`, `pending`, `duplicates`, `errors`, `errorMessages`, `notificationsFailed`, `durationMs` |
| `POST /api/test-tools/simulate-payment` | `{ "providerCode", "outcome": "success" \| "failed", "duplicate"?: bool, "invalidSignature"?: bool }` | Runs the real subscribe and webhook path, returns each step's outcome and the resulting quota |
| `POST /api/test-tools/provider-status` | `{ "providerCode", "active"?: bool, "emailDeliveryEnabled"?: bool }` | Activates or deactivates a provider, or simulates an email outage |
| `GET /api/test-tools/quotas` | | All providers with usage and remaining quota |
| `GET /api/test-tools/pending-allocations` | | Pending leads with reasons |
| `POST /api/test-tools/retry-allocation` | | Retries every pending lead; returns `attempted`, `assigned`, `stillPending`, `notificationsSent`, `notificationsFailed` |
| `GET /api/test-tools/notifications` | | Failed notifications with the last error |
| `POST /api/test-tools/retry-notification` | | Re-sends every failed or pending notification. Creates no assignments |

Example:
```bash
curl -c jar.txt -X POST http://localhost:3000/api/auth/login -H 'Content-Type: application/json' -d '{"email":"admin@prowider.local","password":"…"}'
curl -b jar.txt -X POST http://localhost:3000/api/test-tools/generate-bulk-leads -H 'Content-Type: application/json' -d '{"count":20}'
```
