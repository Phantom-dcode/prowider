#!/usr/bin/env bash
# End-to-end HTTP checks against a running production server (http://localhost:3000).
# Resets the DEV database first so every run starts from fresh quotas.
set -u
cd "$(dirname "$0")/.."
BASE=http://localhost:3000
SECRET=$(grep '^WEBHOOK_SECRET=' .env | cut -d'"' -f2)
DB_NAME=prowider
export DATABASE_URL="postgresql://postgres:postgres@localhost:5432/${DB_NAME}?schema=public"
JAR=/tmp/prowider-jar.txt; rm -f $JAR
pass=0; fail=0
check(){ if [ "$1" = "$2" ]; then pass=$((pass+1)); echo "PASS  $3"; else fail=$((fail+1)); echo "FAIL  $3  (expected $2, got $1)"; fi; }
jget(){ python3 -c "import json,sys;d=json.load(open('$1'));print($2)" 2>/dev/null; }
sign(){ printf '%s' "$1" | openssl dgst -sha256 -hmac "$SECRET" -hex | awk '{print $NF}'; }
code(){ curl -s -o /tmp/prowider-r.json -w "%{http_code}" "$@"; }
dbq(){ echo "$1" | su postgres -c "psql -d $DB_NAME -tA"; }

echo "== Reset dev database to a clean seeded state =="
su postgres -c "psql -d $DB_NAME -qc 'TRUNCATE \"PaymentEvent\",\"Payment\",\"Subscription\",\"Notification\",\"LeadAssignment\",\"Lead\",\"AllocationRotation\",\"ProviderService\",\"Provider\",\"Service\",\"Session\",\"AdminUser\",\"AuditLog\" RESTART IDENTITY CASCADE;'"
npx tsx prisma/seed.ts >/dev/null 2>&1 && echo "seeded"

echo "== Pages =="
check "$(code $BASE/)" 200 "landing page renders"
check "$(code $BASE/request-service)" 200 "customer enquiry page renders"
check "$(code $BASE/login)" 200 "login page renders"
check "$(code $BASE/dashboard)" 307 "dashboard redirects anonymous visitors to login"
check "$(code $BASE/test-tools)" 307 "test tools redirects anonymous visitors to login"

echo "== Customer enquiries (public) =="
check "$(code -X POST $BASE/api/leads -H 'Content-Type: application/json' -d '{"customerName":"Ravi Menon","mobile":"+91 9123456780","city":"Chennai","serviceCode":"SERVICE_1","description":"Need support for a new office setup"}')" 201 "valid S1 enquiry accepted"
check "$(jget /tmp/prowider-r.json "d['data']['allocation']['status']")" ASSIGNED "S1 enquiry allocated"
check "$(code -X POST $BASE/api/leads -H 'Content-Type: application/json' -d '{"customerName":"Ravi Menon","mobile":"9123456780","city":"Chennai","serviceCode":"SERVICE_1","description":"Need support for a new office setup"}')" 409 "same mobile + same service rejected (409)"
check "$(code -X POST $BASE/api/leads -H 'Content-Type: application/json' -d '{"customerName":"Ravi Menon","mobile":"9123456780","city":"Chennai","serviceCode":"SERVICE_2","description":"Need support for a new office setup"}')" 201 "same mobile + different service accepted"
check "$(code -X POST $BASE/api/leads -H 'Content-Type: application/json' -d '{"customerName":"","mobile":"123","city":"","serviceCode":"X","description":"short"}')" 400 "invalid enquiry rejected (400)"
check "$(jget /tmp/prowider-r.json "'mobile' in d['error']['details']")" True "validation error names the mobile field"
check "$(code -X POST $BASE/api/leads -H 'Content-Type: application/json' -d '{bad json')" 400 "malformed JSON rejected (400)"

echo "== Authentication =="
check "$(code $BASE/api/dashboard)" 401 "dashboard API refuses anonymous access"
check "$(code -X POST $BASE/api/test-tools/generate-lead)" 401 "test tool refuses anonymous access"
check "$(code -X POST $BASE/api/auth/login -H 'Content-Type: application/json' -d '{"email":"admin@prowider.local","password":"wrong-password-here"}')" 401 "wrong password rejected"
check "$(code -c $JAR -X POST $BASE/api/auth/login -H 'Content-Type: application/json' -d '{"email":"admin@prowider.local","password":"ChangeMe-Admin-2026"}')" 200 "correct login accepted"
check "$(grep -c 'prowider_session' $JAR)" 1 "session cookie issued"
check "$(grep -c '#HttpOnly_' $JAR)" 1 "session cookie is HttpOnly"
check "$(code -b $JAR $BASE/api/auth/me)" 200 "authenticated /api/auth/me works with cookie"
check "$(code -b $JAR $BASE/dashboard)" 200 "dashboard page loads when logged in"

echo "== Dashboard data (from PostgreSQL) =="
check "$(code -b $JAR $BASE/api/dashboard)" 200 "dashboard API returns data"
check "$(jget /tmp/prowider-r.json "len(d['data']['providers'])")" 8 "all eight providers returned"
check "$(jget /tmp/prowider-r.json "d['data']['stats']['totalLeads']")" "$(dbq 'SELECT COUNT(*) FROM "Lead"')" "API lead count equals the database count"
PID=$(jget /tmp/prowider-r.json "[p['id'] for p in d['data']['providers'] if p['code']=='P1'][0]")
check "$(code -b $JAR "$BASE/api/providers/$PID/leads?service=SERVICE_1&q=9123")" 200 "provider leads filter by service and search"
check "$(jget /tmp/prowider-r.json "d['data']['total']")" 1 "provider P1 lead list shows the S1 lead"

echo "== Notification failure and recovery (deterministic: fresh quotas, every provider's email down) =="
for c in P1 P2 P3 P4 P5 P6 P7 P8; do
  code -b $JAR -X POST $BASE/api/test-tools/provider-status -H 'Content-Type: application/json' -d "{\"providerCode\":\"$c\",\"emailDeliveryEnabled\":false}" >/dev/null
done
check "$(code -b $JAR -X POST $BASE/api/test-tools/generate-bulk-leads -H 'Content-Type: application/json' -d '{"count":10}')" 200 "10 simultaneous leads while every email is down"
ASSIGNED=$(jget /tmp/prowider-r.json "d['data']['assigned']")
FAILED=$(jget /tmp/prowider-r.json "d['data']['notificationsFailed']")
check "$([ "$ASSIGNED" -ge 1 ] && echo yes)" yes "at least one lead was allocated despite email outage"
check "$FAILED" "$((ASSIGNED*3))" "every assigned lead has 3 failed notifications (leads not lost)"
check "$(dbq "SELECT COUNT(*) FROM \"Notification\" WHERE status = 'FAILED'")" "$((ASSIGNED*3))" "failed notifications stored in database"
for c in P1 P2 P3 P4 P5 P6 P7 P8; do
  code -b $JAR -X POST $BASE/api/test-tools/provider-status -H 'Content-Type: application/json' -d "{\"providerCode\":\"$c\",\"emailDeliveryEnabled\":true}" >/dev/null
done
ASSIGN_BEFORE=$(dbq 'SELECT COUNT(*) FROM "LeadAssignment"')
check "$(code -b $JAR -X POST $BASE/api/test-tools/retry-notification)" 200 "retry failed notifications"
check "$(jget /tmp/prowider-r.json "d['data']['failed']")" 0 "retry delivers every failed notification"
check "$(dbq 'SELECT COUNT(*) FROM "LeadAssignment"')" "$ASSIGN_BEFORE" "retry creates no duplicate assignments"

echo "== Payment webhook security and idempotency =="
SUB=$(curl -s -X POST $BASE/api/subscribe -H 'Content-Type: application/json' -d '{"providerCode":"P2"}')
REF=$(echo "$SUB" | python3 -c "import json,sys;print(json.load(sys.stdin)['data']['paymentReference'])")
EVT="evt_e2e_$(date +%s%N)"
BODY="{\"eventId\":\"$EVT\",\"type\":\"payment.succeeded\",\"paymentReference\":\"$REF\"}"
printf '%s' "$BODY" > /tmp/prowider-hook.json
check "$(code -X POST $BASE/api/webhook/payment-success -H 'Content-Type: application/json' -H 'X-Webhook-Signature: 0000000000000000000000000000000000000000000000000000000000000000' --data-binary @/tmp/prowider-hook.json)" 401 "webhook with invalid signature rejected (401)"
check "$(code -X POST $BASE/api/webhook/payment-success -H 'Content-Type: application/json' --data-binary @/tmp/prowider-hook.json)" 401 "webhook without signature rejected (401)"
check "$(code -X POST $BASE/api/webhook/payment-success -H 'Content-Type: application/json' -H "X-Webhook-Signature: $(sign "$BODY")" --data-binary @/tmp/prowider-hook.json)" 200 "validly signed success webhook accepted"
check "$(jget /tmp/prowider-r.json "d['data']['outcome']")" PAYMENT_SUCCEEDED "webhook outcome is PAYMENT_SUCCEEDED"
check "$(code -X POST $BASE/api/webhook/payment-success -H 'Content-Type: application/json' -H "X-Webhook-Signature: $(sign "$BODY")" --data-binary @/tmp/prowider-hook.json)" 200 "duplicate webhook returns 200 (safe for gateway retries)"
check "$(jget /tmp/prowider-r.json "d['data']['outcome']")" DUPLICATE_EVENT "duplicate webhook is recognised and ignored"
check "$(code $BASE/api/webhook/payment-success)" 405 "webhook rejects GET"

echo "== Testing panel (authorised) =="
check "$(code -b $JAR -X POST $BASE/api/test-tools/generate-lead)" 201 "generate one test lead"
check "$(code -b $JAR -X POST $BASE/api/test-tools/generate-bulk-leads -H 'Content-Type: application/json' -d '{"count":10}')" 200 "generate 10 simultaneous leads"
check "$(jget /tmp/prowider-r.json "d['data']['created']+d['data']['duplicates']+d['data']['errors']")" 10 "10 simultaneous requests all accounted for"
check "$(code -b $JAR -X POST $BASE/api/test-tools/generate-bulk-leads -H 'Content-Type: application/json' -d '{"count":20}')" 200 "generate 20 simultaneous leads"
check "$(jget /tmp/prowider-r.json "d['data']['errors']")" 0 "20 simultaneous leads produce no server errors"
check "$(jget /tmp/prowider-r.json "d['data']['created']+d['data']['duplicates']")" 20 "all 20 simultaneous requests handled"
check "$(code -b $JAR -X POST $BASE/api/test-tools/simulate-payment -H 'Content-Type: application/json' -d '{"providerCode":"P5","outcome":"success","duplicate":true}')" 200 "simulated payment with duplicate delivery"
check "$(jget /tmp/prowider-r.json "d['data']['steps'][1]['outcome']")" DUPLICATE_EVENT "simulated duplicate is rejected as duplicate"
check "$(code -b $JAR -X POST $BASE/api/test-tools/simulate-payment -H 'Content-Type: application/json' -d '{"providerCode":"P6","outcome":"success","invalidSignature":true}')" 200 "simulated invalid-signature run returns steps"
check "$(jget /tmp/prowider-r.json "d['data']['steps'][0]['status']")" REJECTED "simulated invalid signature is rejected"
check "$(code -b $JAR -X POST $BASE/api/test-tools/simulate-payment -H 'Content-Type: application/json' -d '{"providerCode":"P7","outcome":"failed"}')" 200 "simulated failed payment"
check "$(jget /tmp/prowider-r.json "d['data']['paymentStatus']")" FAILED "failed simulation leaves payment FAILED"
check "$(jget /tmp/prowider-r.json "d['data']['subscriptionStatus']")" PENDING "failed simulation does not activate subscription"
check "$(code -b $JAR $BASE/api/test-tools/quotas)" 200 "quota view works"
check "$(code -b $JAR $BASE/api/test-tools/pending-allocations)" 200 "pending allocations view works"
check "$(code -b $JAR -X POST $BASE/api/test-tools/retry-allocation)" 200 "retry allocations works"
check "$(code -b $JAR -X POST $BASE/api/auth/logout)" 200 "logout works"
check "$(code -b $JAR $BASE/api/dashboard)" 401 "session is invalid after logout"

echo "== Summary: $pass passed, $fail failed =="
