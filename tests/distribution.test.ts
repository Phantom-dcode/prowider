import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/lib/prisma";
import { createLeadSchema } from "@/lib/validation";
import { submitEnquiry, createLead } from "@/services/lead.service";
import { allocateLead, retryPendingAllocations } from "@/services/distribution.service";
import { resetDatabase, enquiry, provider, setProviderState, assignmentProviderCodes, randomMobile } from "./helpers/db";
import { currentPeriod } from "@/lib/period";
import { ServiceCode } from "@/lib/rules";

beforeEach(async () => resetDatabase());

/** Creates a lead directly (no notifications) and allocates it. Returns the lead id and outcome. */
async function lead(serviceCode: ServiceCode, seed: number) {
  const l = await createLead(createLeadSchema.parse(enquiry({ mobile: randomMobile(seed), serviceCode })));
  const outcome = await allocateLead(l.id);
  return { id: l.id, outcome };
}

describe("fixed provider rules", () => {
  it("Service 1: P1 is always included, plus two of P2/P3/P4", async () => {
    const r = await lead("SERVICE_1", 1);
    expect(r.outcome.status).toBe("ASSIGNED");
    const codes = await assignmentProviderCodes(r.id);
    expect(codes).toHaveLength(3);
    expect(codes).toContain("P1");
    expect(codes.filter((c) => ["P2", "P3", "P4"].includes(c))).toHaveLength(2);
  });

  it("Service 2: P5 is always included, plus two of P6/P7/P8", async () => {
    const r = await lead("SERVICE_2", 2);
    const codes = await assignmentProviderCodes(r.id);
    expect(codes).toHaveLength(3);
    expect(codes).toContain("P5");
    expect(codes.filter((c) => ["P6", "P7", "P8"].includes(c))).toHaveLength(2);
  });

  it("Service 3: P1 and P4 are always included, plus one of P2/P3/P5/P6/P7/P8", async () => {
    const r = await lead("SERVICE_3", 3);
    const codes = await assignmentProviderCodes(r.id);
    expect(codes).toHaveLength(3);
    expect(codes).toEqual(expect.arrayContaining(["P1", "P4"]));
    expect(codes.filter((c) => ["P2", "P3", "P5", "P6", "P7", "P8"].includes(c))).toHaveLength(1);
  });

  it("never assigns the same provider twice to one lead", async () => {
    const r = await lead("SERVICE_3", 4);
    const codes = await assignmentProviderCodes(r.id);
    expect(new Set(codes).size).toBe(codes.length);
  });
});

describe("fair persistent rotation", () => {
  it("spreads the non-mandatory slots evenly across the pool", async () => {
    // 10 Service 1 leads = 20 pool slots across P2, P3, P4. P1 reaches its quota of 10 exactly.
    const counts: Record<string, number> = { P2: 0, P3: 0, P4: 0 };
    for (let i = 0; i < 10; i++) {
      const r = await lead("SERVICE_1", 100 + i);
      for (const c of await assignmentProviderCodes(r.id)) if (c in counts) counts[c]++;
    }
    const values = Object.values(counts);
    expect(values.reduce((a, b) => a + b, 0)).toBe(20);
    expect(Math.max(...values) - Math.min(...values)).toBeLessThanOrEqual(1);
  });

  it("stores the rotation cursor in PostgreSQL, so the next pick continues where it stopped", async () => {
    const first = await lead("SERVICE_1", 200);
    expect(await assignmentProviderCodes(first.id)).toEqual(["P1", "P2", "P3"]);

    const rotation = await prisma.allocationRotation.findFirstOrThrow({ where: { service: { code: "SERVICE_1" } } });
    expect(rotation.cursor).toBe(2); // persisted, not kept in memory

    // A brand-new database client (as after a restart) must see the same state and continue the rotation.
    const { PrismaClient } = await import("@prisma/client");
    const { PrismaPg } = await import("@prisma/adapter-pg");
    const fresh = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });
    try {
      const persisted = await fresh.allocationRotation.findFirstOrThrow({ where: { service: { code: "SERVICE_1" } } });
      expect(persisted.cursor).toBe(2);
    } finally {
      await fresh.$disconnect();
    }

    const second = await lead("SERVICE_1", 201);
    expect(await assignmentProviderCodes(second.id)).toEqual(["P1", "P4", "P2"]);
  });
});

describe("eligibility and quotas", () => {
  it("excludes inactive providers from new leads", async () => {
    await setProviderState("P2", { active: false });
    const r = await lead("SERVICE_1", 300);
    const codes = await assignmentProviderCodes(r.id);
    expect(codes).not.toContain("P2");
    expect(codes).toEqual(expect.arrayContaining(["P1", "P3", "P4"]));
  });

  it("marks the lead PENDING with a reason when a mandatory provider has exhausted its quota, without partial assignment", async () => {
    await setProviderState("P1", { quotaUsed: 10 });
    const r = await lead("SERVICE_1", 400);
    expect(r.outcome.status).toBe("PENDING_ALLOCATION");
    const l = await prisma.lead.findUniqueOrThrow({ where: { id: r.id } });
    expect(l.allocationStatus).toBe("PENDING_ALLOCATION");
    expect(l.pendingReason).toMatch(/Mandatory provider P1 has reached its monthly quota/);
    expect(await prisma.leadAssignment.count({ where: { leadId: r.id } })).toBe(0);
    // Nothing else was reserved by the failed attempt (the transaction rolled back).
    expect((await provider("P2")).quotaUsed).toBe(0);
    expect((await provider("P3")).quotaUsed).toBe(0);
  });

  it("marks the lead PENDING when a mandatory provider is inactive", async () => {
    await setProviderState("P5", { active: false });
    const r = await lead("SERVICE_2", 500);
    expect(r.outcome.status).toBe("PENDING_ALLOCATION");
    expect((await prisma.lead.findUniqueOrThrow({ where: { id: r.id } })).pendingReason).toMatch(/P5 is inactive/);
  });

  it("marks the lead PENDING when too few additional providers have quota left", async () => {
    await setProviderState("P2", { quotaUsed: 10 });
    await setProviderState("P3", { quotaUsed: 10 });
    await setProviderState("P4", { quotaUsed: 10 });
    const r = await lead("SERVICE_1", 600);
    expect(r.outcome.status).toBe("PENDING_ALLOCATION");
    expect((await prisma.lead.findUniqueOrThrow({ where: { id: r.id } })).pendingReason).toMatch(/Only 0 of 2 additional providers/);
    expect(await prisma.leadAssignment.count({ where: { leadId: r.id } })).toBe(0);
  });

  it("retries pending leads after the problem is fixed, creating assignments exactly once", async () => {
    await setProviderState("P1", { quotaUsed: 10 });
    const r = await lead("SERVICE_1", 700);
    expect(r.outcome.status).toBe("PENDING_ALLOCATION");

    await setProviderState("P1", { quotaUsed: 0 });
    const result = await retryPendingAllocations();
    expect(result.assigned).toBe(1);
    expect(await prisma.leadAssignment.count({ where: { leadId: r.id } })).toBe(3);

    // Retrying again must not add assignments.
    await retryPendingAllocations();
    expect(await prisma.leadAssignment.count({ where: { leadId: r.id } })).toBe(3);
  });

  it("never lets a provider's quota exceed 10, even when more leads arrive than the quota allows", async () => {
    for (let i = 0; i < 15; i++) await lead("SERVICE_2", 800 + i); // P5 is mandatory for all of these
    const p5 = await provider("P5");
    expect(p5.quotaUsed).toBe(10);
    expect(await prisma.leadAssignment.count({ where: { providerId: p5.id } })).toBe(10);
  });

  it("database rejects a quota value above the limit even if application code is bypassed", async () => {
    await expect(
      prisma.$executeRawUnsafe(`UPDATE "Provider" SET "quotaUsed" = 11 WHERE "code" = 'P6'`),
    ).rejects.toThrow(/Provider_quotaUsed_range_check|check constraint/i);
  });
});

describe("simultaneous requests", () => {
  it("20 simultaneous Service 1 enquiries: exactly 10 allocated (P1 quota), 10 pending, no corrupt records", async () => {
    const inputs = Array.from({ length: 20 }, (_, i) =>
      createLeadSchema.parse(enquiry({ mobile: randomMobile(900 + i), serviceCode: "SERVICE_1" })),
    );
    const results = await Promise.all(inputs.map((i) => submitEnquiry(i)));

    const assigned = results.filter((r) => r.allocation.status === "ASSIGNED");
    const pending = results.filter((r) => r.allocation.status === "PENDING_ALLOCATION");
    expect(assigned).toHaveLength(10);
    expect(pending).toHaveLength(10);

    const p1 = await provider("P1");
    expect(p1.quotaUsed).toBe(10);
    expect(await prisma.leadAssignment.count({ where: { providerId: p1.id } })).toBe(10);
    expect(await prisma.leadAssignment.count()).toBe(30);
  });

  it("20 mixed simultaneous enquiries across all services leave the database internally consistent", async () => {
    const services: ServiceCode[] = ["SERVICE_1", "SERVICE_2", "SERVICE_3"];
    const inputs = Array.from({ length: 20 }, (_, i) =>
      createLeadSchema.parse(enquiry({ mobile: randomMobile(1000 + i), serviceCode: services[i % 3] })),
    );
    await Promise.all(inputs.map((i) => submitEnquiry(i)));

    const leads = await prisma.lead.findMany({ include: { assignments: { include: { provider: true } } } });
    expect(leads).toHaveLength(20);

    for (const l of leads) {
      const codes = l.assignments.map((a) => a.provider.code);
      if (l.allocationStatus === "ASSIGNED") {
        expect(codes).toHaveLength(3);
        expect(new Set(codes).size).toBe(3);
      } else {
        expect(codes).toHaveLength(0);
        expect(l.pendingReason).toBeTruthy();
      }
    }

    const providers = await prisma.provider.findMany({ include: { _count: { select: { assignments: true } } } });
    for (const p of providers) {
      expect(p.quotaPeriod).toBe(currentPeriod());
      expect(p.quotaUsed).toBeLessThanOrEqual(10);
      // Quota counter must equal the number of assignments in this period (nothing lost or double-counted).
      expect(p.quotaUsed).toBe(p._count.assignments);
    }

    const assignedLeads = leads.filter((l) => l.allocationStatus === "ASSIGNED").length;
    expect(await prisma.leadAssignment.count()).toBe(assignedLeads * 3);
  });
});
