import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/lib/prisma";
import { createLeadSchema, normalizeMobile } from "@/lib/validation";
import { submitEnquiry, createLead } from "@/services/lead.service";
import { resetDatabase, enquiry } from "./helpers/db";
import { AppError } from "@/lib/errors";

beforeEach(async () => resetDatabase());

describe("input validation", () => {
  it("normalises common mobile formats to 10 digits", () => {
    expect(normalizeMobile("9999999999")).toBe("9999999999");
    expect(normalizeMobile("+91 99999 99999")).toBe("9999999999");
    expect(normalizeMobile("099999-99999")).toBe("9999999999");
  });

  it("rejects invalid mobile numbers", () => {
    expect(normalizeMobile("12345")).toBeNull();
    expect(normalizeMobile("5999999999")).toBeNull(); // Indian mobiles start with 6-9
    expect(normalizeMobile("abcdefghij")).toBeNull();
  });

  it("rejects an invalid enquiry with field errors", () => {
    const parsed = createLeadSchema.safeParse({ customerName: "", mobile: "123", city: "", serviceCode: "SERVICE_9", description: "short" });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const fields = Object.keys(parsed.error.flatten().fieldErrors);
      expect(fields).toEqual(expect.arrayContaining(["customerName", "mobile", "city", "serviceCode", "description"]));
    }
  });
});

describe("enquiry creation and duplicate rule", () => {
  it("saves a valid enquiry and allocates it to exactly three providers", async () => {
    const input = createLeadSchema.parse({ ...enquiry({ mobile: "+91 98765 43210" }), customerName: "Asha Kumar" });
    const result = await submitEnquiry(input);
    const lead = await prisma.lead.findUniqueOrThrow({ where: { id: result.leadId } });
    expect(lead.customerMobile).toBe("9876543210");
    expect(result.allocation.status).toBe("ASSIGNED");
    const count = await prisma.leadAssignment.count({ where: { leadId: lead.id } });
    expect(count).toBe(3);
  });

  it("rejects a second enquiry from the same mobile for the same service (database constraint)", async () => {
    await submitEnquiry(createLeadSchema.parse(enquiry({ mobile: "9999999999", serviceCode: "SERVICE_1" })));
    await expect(createLead(createLeadSchema.parse(enquiry({ mobile: "9999999999", serviceCode: "SERVICE_1" }))))
      .rejects.toMatchObject({ status: 409, code: "DUPLICATE_ENQUIRY" });
    expect(await prisma.lead.count({ where: { customerMobile: "9999999999" } })).toBe(1);
  });

  it("allows the same mobile for different services", async () => {
    await submitEnquiry(createLeadSchema.parse(enquiry({ mobile: "9999999999", serviceCode: "SERVICE_1" })));
    await submitEnquiry(createLeadSchema.parse(enquiry({ mobile: "9999999999", serviceCode: "SERVICE_2" })));
    expect(await prisma.lead.count({ where: { customerMobile: "9999999999" } })).toBe(2);
  });

  it("enforces the duplicate rule under simultaneous submissions", async () => {
    const attempts = await Promise.allSettled(
      Array.from({ length: 6 }, () => createLead(createLeadSchema.parse(enquiry({ mobile: "9888888888", serviceCode: "SERVICE_3" })))),
    );
    const fulfilled = attempts.filter((a) => a.status === "fulfilled").length;
    const rejected = attempts.filter((a): a is PromiseRejectedResult => a.status === "rejected");
    expect(fulfilled).toBe(1);
    expect(rejected.every((r) => r.reason instanceof AppError && r.reason.status === 409)).toBe(true);
    expect(await prisma.lead.count({ where: { customerMobile: "9888888888" } })).toBe(1);
  });
});
