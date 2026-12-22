import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/lib/prisma";
import { createLeadSchema } from "@/lib/validation";
import { submitEnquiry } from "@/services/lead.service";
import { retryFailedNotifications } from "@/services/notification.service";
import { resetDatabase, enquiry, setProviderState, randomMobile } from "./helpers/db";

beforeEach(async () => resetDatabase());

describe("notification failure and recovery", () => {
  it("a failed provider email does not lose the lead or undo the assignments", async () => {
    await setProviderState("P1", { emailDeliveryEnabled: false });
    const result = await submitEnquiry(createLeadSchema.parse(enquiry({ mobile: randomMobile(1), serviceCode: "SERVICE_1" })));

    expect(result.allocation.status).toBe("ASSIGNED");
    expect(result.notifications.failed).toBe(1);
    expect(await prisma.lead.count()).toBe(1);
    expect(await prisma.leadAssignment.count({ where: { leadId: result.leadId } })).toBe(3);

    const failed = await prisma.notification.findFirstOrThrow({
      where: { status: "FAILED" },
      include: { assignment: { include: { provider: true } } },
    });
    expect(failed.assignment.provider.code).toBe("P1");
    expect(failed.lastError).toMatch(/Simulated delivery failure/);
    expect(failed.attempts).toBe(1);
  });

  it("retry sends the failed notification without creating any new assignment", async () => {
    await setProviderState("P1", { emailDeliveryEnabled: false });
    const result = await submitEnquiry(createLeadSchema.parse(enquiry({ mobile: randomMobile(2), serviceCode: "SERVICE_1" })));

    await setProviderState("P1", { emailDeliveryEnabled: true });
    const retry = await retryFailedNotifications();
    expect(retry.sent).toBe(1);
    expect(retry.failed).toBe(0);

    expect(await prisma.leadAssignment.count({ where: { leadId: result.leadId } })).toBe(3);
    expect(await prisma.notification.count({ where: { status: "FAILED" } })).toBe(0);
    expect(await prisma.notification.count({ where: { status: "SENT" } })).toBe(3);
  });

  it("does not resend notifications that were already sent", async () => {
    await submitEnquiry(createLeadSchema.parse(enquiry({ mobile: randomMobile(3), serviceCode: "SERVICE_2" })));
    const retry = await retryFailedNotifications();
    expect(retry.attempted).toBe(0);
  });
});
