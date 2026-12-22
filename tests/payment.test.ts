import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/lib/prisma";
import { requestSubscription, handlePaymentWebhook, signPayload } from "@/services/payment.service";
import { resetDatabase, provider, setProviderState } from "./helpers/db";

beforeEach(async () => resetDatabase());

function body(event: Record<string, unknown>) {
  return JSON.stringify(event);
}

async function subscribeP1() {
  return requestSubscription("P1");
}

describe("subscription request", () => {
  it("creates a PENDING payment and does not activate anything", async () => {
    const sub = await subscribeP1();
    expect(sub.status).toBe("PENDING");
    const payment = await prisma.payment.findUniqueOrThrow({ where: { reference: sub.paymentReference }, include: { subscription: true } });
    expect(payment.status).toBe("PENDING");
    expect(payment.subscription.status).toBe("PENDING");
    expect(payment.subscription.activatedAt).toBeNull();
  });
});

describe("payment webhook", () => {
  it("successful verified payment activates the subscription and resets quota to zero used", async () => {
    const sub = await subscribeP1();
    await setProviderState("P1", { quotaUsed: 7 });
    const raw = body({ eventId: "evt_success_0001", type: "payment.succeeded", paymentReference: sub.paymentReference });
    const result = await handlePaymentWebhook(raw, signPayload(raw));

    expect(result.outcome).toBe("PAYMENT_SUCCEEDED");
    expect(result.quotaReset).toBe(true);
    const p = await provider("P1");
    expect(p.quotaUsed).toBe(0);
    const payment = await prisma.payment.findUniqueOrThrow({ where: { reference: sub.paymentReference }, include: { subscription: true } });
    expect(payment.status).toBe("SUCCESS");
    expect(payment.subscription.status).toBe("ACTIVE");
    expect(payment.subscription.activatedAt).not.toBeNull();
    expect(await prisma.paymentEvent.count({ where: { eventId: "evt_success_0001" } })).toBe(1);
  });

  it("a duplicate delivery of the same event does not reset quota a second time", async () => {
    const sub = await subscribeP1();
    const raw = body({ eventId: "evt_dup_0001", type: "payment.succeeded", paymentReference: sub.paymentReference });
    await handlePaymentWebhook(raw, signPayload(raw));

    await setProviderState("P1", { quotaUsed: 4 }); // usage after renewal
    const second = await handlePaymentWebhook(raw, signPayload(raw));

    expect(second.outcome).toBe("DUPLICATE_EVENT");
    expect((await provider("P1")).quotaUsed).toBe(4);
    expect(await prisma.paymentEvent.count({ where: { eventId: "evt_dup_0001" } })).toBe(1);
  });

  it("a new event for an already-successful payment does not reset quota again", async () => {
    const sub = await subscribeP1();
    const first = body({ eventId: "evt_first_0001", type: "payment.succeeded", paymentReference: sub.paymentReference });
    await handlePaymentWebhook(first, signPayload(first));
    await setProviderState("P1", { quotaUsed: 6 });

    const again = body({ eventId: "evt_other_0002", type: "payment.succeeded", paymentReference: sub.paymentReference });
    const result = await handlePaymentWebhook(again, signPayload(again));
    expect(result.outcome).toBe("ALREADY_SUCCEEDED");
    expect((await provider("P1")).quotaUsed).toBe(6);
  });

  it("a failed payment is recorded but does not activate the subscription or change quota", async () => {
    const sub = await subscribeP1();
    await setProviderState("P1", { quotaUsed: 3 });
    const raw = body({ eventId: "evt_failed_0001", type: "payment.failed", paymentReference: sub.paymentReference });
    const result = await handlePaymentWebhook(raw, signPayload(raw));

    expect(result.outcome).toBe("PAYMENT_FAILED");
    const payment = await prisma.payment.findUniqueOrThrow({ where: { reference: sub.paymentReference }, include: { subscription: true } });
    expect(payment.status).toBe("FAILED");
    expect(payment.subscription.status).toBe("PENDING");
    expect((await provider("P1")).quotaUsed).toBe(3);
  });

  it("rejects an invalid signature and records the attempt in the audit log", async () => {
    const sub = await subscribeP1();
    const raw = body({ eventId: "evt_badsig_0001", type: "payment.succeeded", paymentReference: sub.paymentReference });
    await expect(handlePaymentWebhook(raw, "0".repeat(64))).rejects.toMatchObject({ status: 401, code: "INVALID_SIGNATURE" });
    await expect(handlePaymentWebhook(raw, null)).rejects.toMatchObject({ status: 401 });
    expect((await prisma.payment.findUniqueOrThrow({ where: { reference: sub.paymentReference } })).status).toBe("PENDING");
    expect(await prisma.auditLog.count({ where: { action: "webhook.signature_rejected" } })).toBe(2);
  });

  it("rejects a tampered body even when the old signature is supplied", async () => {
    const sub = await subscribeP1();
    const original = body({ eventId: "evt_tamper_0001", type: "payment.failed", paymentReference: sub.paymentReference });
    const signature = signPayload(original);
    const tampered = body({ eventId: "evt_tamper_0001", type: "payment.succeeded", paymentReference: sub.paymentReference });
    await expect(handlePaymentWebhook(tampered, signature)).rejects.toMatchObject({ code: "INVALID_SIGNATURE" });
    expect((await prisma.payment.findUniqueOrThrow({ where: { reference: sub.paymentReference } })).status).toBe("PENDING");
  });

  it("rejects a valid-signature event for an unknown payment reference", async () => {
    const raw = body({ eventId: "evt_unknown_01", type: "payment.succeeded", paymentReference: "PAY-NOPE-000000" });
    await expect(handlePaymentWebhook(raw, signPayload(raw))).rejects.toMatchObject({ status: 404 });
  });

  it("rejects a signed but malformed payload", async () => {
    const raw = body({ eventId: "x", type: "payment.succeeded" });
    await expect(handlePaymentWebhook(raw, signPayload(raw))).rejects.toThrow();
  });
});
