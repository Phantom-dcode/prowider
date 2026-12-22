-- Prowider initial schema (PostgreSQL). Names follow Prisma's conventions so the
-- Prisma client maps onto these tables without any extra configuration.

-- Enums
CREATE TYPE "LeadBusinessStatus" AS ENUM ('NEW', 'QUALIFIED', 'CONVERTED');
CREATE TYPE "AllocationStatus" AS ENUM ('ASSIGNED', 'PENDING_ALLOCATION');
CREATE TYPE "NotificationStatus" AS ENUM ('PENDING', 'SENT', 'FAILED');
CREATE TYPE "SubscriptionStatus" AS ENUM ('PENDING', 'ACTIVE');
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'SUCCESS', 'FAILED');

-- Admin authentication
CREATE TABLE "AdminUser" (
    "id"           TEXT PRIMARY KEY,
    "email"        TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "AdminUser_email_key" ON "AdminUser"("email");

CREATE TABLE "Session" (
    "id"          TEXT PRIMARY KEY,
    "tokenHash"   TEXT NOT NULL,
    "adminUserId" TEXT NOT NULL,
    "expiresAt"   TIMESTAMP(3) NOT NULL,
    "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Session_adminUserId_fkey" FOREIGN KEY ("adminUserId") REFERENCES "AdminUser"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "Session_tokenHash_key" ON "Session"("tokenHash");
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

-- Catalogue
CREATE TABLE "Service" (
    "id"        TEXT PRIMARY KEY,
    "code"      TEXT NOT NULL,
    "name"      TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "Service_code_key" ON "Service"("code");

CREATE TABLE "Provider" (
    "id"                   TEXT PRIMARY KEY,
    "code"                 TEXT NOT NULL,
    "name"                 TEXT NOT NULL,
    "contactEmail"         TEXT NOT NULL,
    "active"               BOOLEAN NOT NULL DEFAULT TRUE,
    "emailDeliveryEnabled" BOOLEAN NOT NULL DEFAULT TRUE,
    "monthlyQuota"         INTEGER NOT NULL DEFAULT 10,
    "quotaPeriod"          TEXT NOT NULL,
    "quotaUsed"            INTEGER NOT NULL DEFAULT 0,
    "createdAt"            TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"            TIMESTAMP(3) NOT NULL,
    -- DB-level quota guard: a provider can never be over its limit, even if app code has a bug.
    CONSTRAINT "Provider_quotaUsed_range_check" CHECK ("quotaUsed" >= 0 AND "quotaUsed" <= "monthlyQuota")
);
CREATE UNIQUE INDEX "Provider_code_key" ON "Provider"("code");

CREATE TABLE "ProviderService" (
    "providerId" TEXT NOT NULL,
    "serviceId"  TEXT NOT NULL,
    CONSTRAINT "ProviderService_pkey" PRIMARY KEY ("providerId", "serviceId"),
    CONSTRAINT "ProviderService_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "Provider"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ProviderService_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "AllocationRotation" (
    "serviceId" TEXT PRIMARY KEY,
    "cursor"    INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AllocationRotation_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Leads
CREATE TABLE "Lead" (
    "id"               TEXT PRIMARY KEY,
    "customerName"     TEXT NOT NULL,
    "customerMobile"   TEXT NOT NULL,
    "city"             TEXT NOT NULL,
    "serviceId"        TEXT NOT NULL,
    "description"      TEXT NOT NULL,
    "businessStatus"   "LeadBusinessStatus" NOT NULL DEFAULT 'NEW',
    "allocationStatus" "AllocationStatus" NOT NULL DEFAULT 'PENDING_ALLOCATION',
    "pendingReason"    TEXT,
    "allocatedAt"      TIMESTAMP(3),
    "createdAt"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"        TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Lead_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
-- Duplicate-enquiry rule: one enquiry per mobile per service, enforced by PostgreSQL.
CREATE UNIQUE INDEX "Lead_customerMobile_serviceId_key" ON "Lead"("customerMobile", "serviceId");
CREATE INDEX "Lead_createdAt_idx" ON "Lead"("createdAt");
CREATE INDEX "Lead_allocationStatus_idx" ON "Lead"("allocationStatus");

CREATE TABLE "LeadAssignment" (
    "id"         TEXT PRIMARY KEY,
    "leadId"     TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LeadAssignment_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "LeadAssignment_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "Provider"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
-- A provider can never receive the same lead twice.
CREATE UNIQUE INDEX "LeadAssignment_leadId_providerId_key" ON "LeadAssignment"("leadId", "providerId");
CREATE INDEX "LeadAssignment_providerId_createdAt_idx" ON "LeadAssignment"("providerId", "createdAt");

CREATE TABLE "Notification" (
    "id"           TEXT PRIMARY KEY,
    "assignmentId" TEXT NOT NULL,
    "status"       "NotificationStatus" NOT NULL DEFAULT 'PENDING',
    "attempts"     INTEGER NOT NULL DEFAULT 0,
    "lastError"    TEXT,
    "sentAt"       TIMESTAMP(3),
    "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"    TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Notification_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "LeadAssignment"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
-- One notification row per assignment: retries update it, they never create a second one.
CREATE UNIQUE INDEX "Notification_assignmentId_key" ON "Notification"("assignmentId");
CREATE INDEX "Notification_status_idx" ON "Notification"("status");

-- Subscriptions and payments
CREATE TABLE "Subscription" (
    "id"          TEXT PRIMARY KEY,
    "providerId"  TEXT NOT NULL,
    "status"      "SubscriptionStatus" NOT NULL DEFAULT 'PENDING',
    "activatedAt" TIMESTAMP(3),
    "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Subscription_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "Provider"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "Subscription_providerId_status_idx" ON "Subscription"("providerId", "status");

CREATE TABLE "Payment" (
    "id"             TEXT PRIMARY KEY,
    "reference"      TEXT NOT NULL,
    "providerId"     TEXT NOT NULL,
    "subscriptionId" TEXT NOT NULL,
    "amountPaise"    INTEGER NOT NULL,
    "status"         "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"      TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Payment_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "Provider"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Payment_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "Subscription"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "Payment_reference_key" ON "Payment"("reference");
CREATE INDEX "Payment_status_idx" ON "Payment"("status");

-- Every verified gateway event. eventId is unique, so a replayed event cannot be processed twice.
CREATE TABLE "PaymentEvent" (
    "id"         TEXT PRIMARY KEY,
    "eventId"    TEXT NOT NULL,
    "paymentId"  TEXT NOT NULL,
    "type"       TEXT NOT NULL,
    "payload"    JSONB NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PaymentEvent_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "PaymentEvent_eventId_key" ON "PaymentEvent"("eventId");
CREATE INDEX "PaymentEvent_paymentId_idx" ON "PaymentEvent"("paymentId");

-- Security and operations log
CREATE TABLE "AuditLog" (
    "id"        TEXT PRIMARY KEY,
    "action"    TEXT NOT NULL,
    "detail"    JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");
