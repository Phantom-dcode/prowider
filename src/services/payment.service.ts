import { createHmac, timingSafeEqual, randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { currentPeriod } from "@/lib/period";
import { SUBSCRIPTION_AMOUNT_PAISE } from "@/lib/rules";
import { PaymentEventInput, paymentEventSchema } from "@/lib/validation";
import { AppError, invalidSignature, notFound } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { retryPendingAllocations } from "./distribution.service";
import { sendAssignmentNotifications } from "./notification.service";

function webhookSecret(): string {
  const s = process.env.WEBHOOK_SECRET;
  if (!s || s.length < 16) throw new Error("WEBHOOK_SECRET must be set (at least 16 characters)");
  return s;
}

/** HMAC-SHA256 of the exact raw body, hex encoded. Shared secret never leaves the server. */
export function signPayload(rawBody: string): string {
  return createHmac("sha256", webhookSecret()).update(rawBody, "utf8").digest("hex");
}

export function verifySignature(rawBody: string, signature: string | null): boolean {
  if (!signature || !/^[0-9a-f]{64}$/i.test(signature)) return false;
  const expected = Buffer.from(signPayload(rawBody), "hex");
  const received = Buffer.from(signature, "hex");
  return expected.length === received.length && timingSafeEqual(expected, received);
}

/** Step 1 of the subscription flow: create a PENDING subscription and payment. Nothing is activated here. */
export async function requestSubscription(providerCode: string) {
  const provider = await prisma.provider.findUnique({ where: { code: providerCode } });
  if (!provider) throw notFound(`Provider ${providerCode} not found`);
  const reference = `PAY-${providerCode}-${randomBytes(6).toString("hex").toUpperCase()}`;
  const subscription = await prisma.subscription.create({
    data: {
      providerId: provider.id,
      status: "PENDING",
      payments: {
        create: { reference, providerId: provider.id, amountPaise: SUBSCRIPTION_AMOUNT_PAISE, status: "PENDING" },
      },
    },
    include: { payments: true },
  });
  logger.info("subscription_requested", { providerCode, reference });
  return {
    subscriptionId: subscription.id,
    paymentReference: reference,
    status: "PENDING" as const,
    amountPaise: SUBSCRIPTION_AMOUNT_PAISE,
    message: "Payment is pending. The subscription activates only after the payment gateway confirms payment.",
  };
}

export type WebhookOutcome =
  | "PAYMENT_SUCCEEDED" // first success: subscription activated, quota reset
  | "PAYMENT_FAILED" // payment marked failed
  | "DUPLICATE_EVENT" // eventId already processed: nothing changed
  | "ALREADY_SUCCEEDED" // a new event for a payment that is already successful: quota NOT reset again
  | "NO_CHANGE"; // event valid but the payment is already in a final state for this event type

export interface WebhookResult {
  outcome: WebhookOutcome;
  paymentReference: string;
  providerCode?: string;
  quotaReset?: boolean;
  followUp?: { pendingAssigned: number; notificationsSent: number };
}

/**
 * Handles one verified webhook event. Everything happens in ONE transaction:
 * the payment row is locked, the event is inserted (ON CONFLICT means duplicate),
 * and the payment, subscription and quota are updated only if the event is new.
 */
export async function processPaymentEvent(event: PaymentEventInput, rawPayload: unknown): Promise<WebhookResult> {
  const period = currentPeriod();
  const isSuccess = event.type === "payment.succeeded";

  const result = await prisma.$transaction(
    async (tx): Promise<WebhookResult> => {
      const rows = await tx.$queryRaw<{ id: string; status: string; providerId: string; subscriptionId: string; code: string }[]>`
        SELECT pay."id", pay."status"::text AS "status", pay."providerId", pay."subscriptionId", pr."code"
        FROM "Payment" pay JOIN "Provider" pr ON pr."id" = pay."providerId"
        WHERE pay."reference" = ${event.paymentReference} FOR UPDATE OF pay`;
      const payment = rows[0];
      if (!payment) throw notFound(`Payment reference ${event.paymentReference} not found`);

      // Idempotency: the unique eventId decides whether this event has been seen before.
      const inserted = await tx.$queryRaw<{ id: string }[]>`
        INSERT INTO "PaymentEvent" ("id", "eventId", "paymentId", "type", "payload", "receivedAt")
        VALUES (gen_random_uuid()::text, ${event.eventId}, ${payment.id}, ${event.type}, ${JSON.stringify(rawPayload)}::jsonb, NOW())
        ON CONFLICT ("eventId") DO NOTHING
        RETURNING "id"`;
      if (inserted.length === 0) {
        return { outcome: "DUPLICATE_EVENT", paymentReference: event.paymentReference, providerCode: payment.code };
      }

      if (isSuccess) {
        if (payment.status === "SUCCESS") {
          return { outcome: "ALREADY_SUCCEEDED", paymentReference: event.paymentReference, providerCode: payment.code };
        }
        await tx.payment.update({ where: { id: payment.id }, data: { status: "SUCCESS" } });
        await tx.subscription.update({
          where: { id: payment.subscriptionId },
          data: { status: "ACTIVE", activatedAt: new Date() },
        });
        // Reset the quota for the new subscription period. Assignment history is never deleted.
        await tx.$queryRaw`SELECT "id" FROM "Provider" WHERE "id" = ${payment.providerId} FOR UPDATE`;
        await tx.provider.update({
          where: { id: payment.providerId },
          data: { quotaPeriod: period, quotaUsed: 0 },
        });
        await tx.auditLog.create({
          data: { action: "subscription.activated", detail: { providerCode: payment.code, paymentReference: event.paymentReference, eventId: event.eventId } },
        });
        return {
          outcome: "PAYMENT_SUCCEEDED",
          paymentReference: event.paymentReference,
          providerCode: payment.code,
          quotaReset: true,
        };
      }

      // payment.failed: only a pending payment can be marked failed. A successful payment is final.
      if (payment.status === "PENDING") {
        await tx.payment.update({ where: { id: payment.id }, data: { status: "FAILED" } });
        await tx.auditLog.create({
          data: { action: "payment.failed", detail: { providerCode: payment.code, paymentReference: event.paymentReference, eventId: event.eventId } },
        });
        return { outcome: "PAYMENT_FAILED", paymentReference: event.paymentReference, providerCode: payment.code };
      }
      return { outcome: "NO_CHANGE", paymentReference: event.paymentReference, providerCode: payment.code };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 15_000 },
  );

  logger.info("payment_event_processed", { eventId: event.eventId, outcome: result.outcome });

  // After a successful, committed activation the provider has quota again:
  // try pending leads and notify. Failures here must not undo the payment.
  if (result.outcome === "PAYMENT_SUCCEEDED") {
    try {
      const retry = await retryPendingAllocations();
      const notif = await sendAssignmentNotifications(retry.assignmentIds);
      result.followUp = { pendingAssigned: retry.assigned, notificationsSent: notif.sent };
    } catch (err) {
      logger.error("post_payment_followup_failed", { message: (err as Error).message });
    }
  }
  return result;
}

/**
 * Entry point used by the HTTP webhook AND by the testing panel.
 * The signature is checked against the raw body before anything is parsed or stored.
 */
export async function handlePaymentWebhook(rawBody: string, signature: string | null): Promise<WebhookResult> {
  if (!verifySignature(rawBody, signature)) {
    await prisma.auditLog.create({
      data: { action: "webhook.signature_rejected", detail: { bodyLength: rawBody.length } },
    });
    logger.warn("webhook_signature_rejected", {});
    throw invalidSignature();
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    throw new AppError(400, "MALFORMED_PAYLOAD", "Webhook body is not valid JSON");
  }
  const event = paymentEventSchema.parse(parsed);
  return processPaymentEvent(event, parsed);
}
