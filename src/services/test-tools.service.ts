import { randomInt } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { SERVICE_CODES, ServiceCode } from "@/lib/rules";
import { logger } from "@/lib/logger";
import { AppError, notFound } from "@/lib/errors";
import { createLeadSchema } from "@/lib/validation";
import { submitEnquiry, EnquiryResult } from "./lead.service";
import { requestSubscription, handlePaymentWebhook, signPayload, WebhookResult } from "./payment.service";

/**
 * Testing-panel operations. Each one calls the REAL business code (submitEnquiry, the
 * webhook handler, the retry services). Nothing here writes fake dashboard data.
 */

const FIRST = ["Asha", "Ravi", "Meena", "Arjun", "Lakshmi", "Vikram", "Priya", "Karthik", "Divya", "Suresh"];
const LAST = ["Kumar", "Nair", "Iyer", "Reddy", "Sharma", "Pillai", "Menon", "Gupta"];
const CITIES = ["Coimbatore", "Chennai", "Madurai", "Bengaluru", "Kochi", "Salem"];
const NEEDS = [
  "We need a complete solution for our small office and can start this month.",
  "Looking for a quotation with timelines for a residential project in the city.",
  "Require support for an existing setup and want a reliable provider to call back.",
  "Planning a new expansion and need advice plus a detailed service proposal.",
];

function randomMobile(): string {
  return `9${String(randomInt(100_000_000, 999_999_999))}`;
}

/** Builds a valid random enquiry. The mobile number is random, so duplicates are very unlikely. */
function randomEnquiry(serviceCode: ServiceCode) {
  const name = `${FIRST[randomInt(FIRST.length)]} ${LAST[randomInt(LAST.length)]}`;
  return createLeadSchema.parse({
    customerName: name,
    mobile: randomMobile(),
    city: CITIES[randomInt(CITIES.length)],
    serviceCode,
    description: NEEDS[randomInt(NEEDS.length)],
  });
}

export async function generateTestLead(serviceCode?: ServiceCode) {
  const code = serviceCode ?? SERVICE_CODES[randomInt(SERVICE_CODES.length)];
  const result = await submitEnquiry(randomEnquiry(code));
  return summariseEnquiry(result);
}

export function summariseEnquiry(r: EnquiryResult) {
  return {
    leadId: r.leadId,
    serviceCode: r.serviceCode,
    allocationStatus: r.allocation.status,
    providers: r.allocation.status === "ASSIGNED" ? r.allocation.providerCodes : [],
    pendingReason: r.allocation.status === "PENDING_ALLOCATION" ? r.allocation.reason : null,
    notifications: r.notifications,
  };
}

/** Fires `count` enquiries at the same moment. Services rotate so every rule is exercised. */
export async function generateBulkLeads(count: number) {
  if (![10, 20].includes(count)) throw new AppError(400, "VALIDATION_ERROR", "count must be 10 or 20");
  const started = Date.now();
  const settled = await Promise.allSettled(
    Array.from({ length: count }, (_, i) => submitEnquiry(randomEnquiry(SERVICE_CODES[i % SERVICE_CODES.length]))),
  );
  const summary = { requested: count, created: 0, assigned: 0, pending: 0, duplicates: 0, errors: 0, notificationsFailed: 0 };
  const errors: string[] = [];
  for (const s of settled) {
    if (s.status === "fulfilled") {
      summary.created++;
      if (s.value.allocation.status === "ASSIGNED") summary.assigned++;
      else summary.pending++;
      summary.notificationsFailed += s.value.notifications.failed;
    } else if (s.reason instanceof AppError && s.reason.code === "DUPLICATE_ENQUIRY") {
      summary.duplicates++;
    } else {
      summary.errors++;
      errors.push((s.reason as Error)?.message ?? "unknown error");
    }
  }
  logger.info("bulk_leads_generated", { ...summary });
  return { ...summary, durationMs: Date.now() - started, errorMessages: errors.slice(0, 5) };
}

export type PaymentSimulation = {
  outcome: "success" | "failed";
  duplicate?: boolean;
  invalidSignature?: boolean;
};

/** Runs the real subscription + webhook flow for one provider, with optional duplicate or bad-signature steps. */
export async function simulatePayment(providerCode: string, sim: PaymentSimulation) {
  const sub = await requestSubscription(providerCode);
  const eventId = `evt_sim_${Date.now()}_${randomInt(1_000_000)}`;
  const raw = JSON.stringify({
    eventId,
    type: sim.outcome === "success" ? "payment.succeeded" : "payment.failed",
    paymentReference: sub.paymentReference,
    occurredAt: new Date().toISOString(),
  });

  const steps: { step: string; status: "OK" | "REJECTED"; outcome?: WebhookResult["outcome"]; error?: string }[] = [];
  const run = async (label: string, body: string, signature: string) => {
    try {
      const r = await handlePaymentWebhook(body, signature);
      steps.push({ step: label, status: "OK", outcome: r.outcome });
    } catch (err) {
      steps.push({ step: label, status: "REJECTED", error: (err as AppError).code ?? (err as Error).message });
    }
  };

  if (sim.invalidSignature) {
    await run("Webhook with an invalid signature", raw, "0".repeat(64));
  } else {
    await run("Webhook delivery", raw, signPayload(raw));
    if (sim.duplicate) await run("Duplicate delivery of the same event", raw, signPayload(raw));
  }

  const payment = await prisma.payment.findUniqueOrThrow({
    where: { reference: sub.paymentReference },
    include: { subscription: true },
  });
  const provider = await prisma.provider.findUniqueOrThrow({ where: { code: providerCode } });
  return {
    paymentReference: sub.paymentReference,
    paymentStatus: payment.status,
    subscriptionStatus: payment.subscription.status,
    quota: { used: provider.quotaUsed, limit: provider.monthlyQuota, period: provider.quotaPeriod },
    steps,
  };
}

export async function updateProviderControls(
  providerCode: string,
  changes: { active?: boolean; emailDeliveryEnabled?: boolean },
) {
  const exists = await prisma.provider.findUnique({ where: { code: providerCode } });
  if (!exists) throw notFound(`Provider ${providerCode} not found`);
  const updated = await prisma.provider.update({ where: { code: providerCode }, data: changes });
  return { code: updated.code, active: updated.active, emailDeliveryEnabled: updated.emailDeliveryEnabled };
}

export async function listFailedNotifications() {
  const rows = await prisma.notification.findMany({
    where: { status: "FAILED" },
    include: { assignment: { include: { provider: true, lead: { include: { service: true } } } } },
    orderBy: { updatedAt: "desc" },
    take: 50,
  });
  return rows.map((n) => ({
    notificationId: n.id,
    providerCode: n.assignment.provider.code,
    leadId: n.assignment.leadId,
    serviceCode: n.assignment.lead.service.code,
    attempts: n.attempts,
    lastError: n.lastError,
  }));
}
