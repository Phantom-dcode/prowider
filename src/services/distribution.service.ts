import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ALLOCATION_RULES, ServiceCode } from "@/lib/rules";
import { currentPeriod } from "@/lib/period";
import { logger } from "@/lib/logger";
import { notFound } from "@/lib/errors";

/**
 * Lead distribution.
 *
 * For each lead we run ONE database transaction that either:
 *   (a) reserves exactly three provider slots and writes all three assignments, or
 *   (b) changes nothing (any failure rolls the whole transaction back).
 *
 * Concurrency strategy
 *   1. The lead row is locked (SELECT ... FOR UPDATE) so the same lead cannot be
 *      allocated twice by two requests.
 *   2. All candidate providers for the service are locked in a FIXED order (by code).
 *      Locking in one global order means two transactions can never wait on each
 *      other in a cycle, so deadlocks cannot happen between allocations.
 *      Allocations for the same service therefore run one after another, which is
 *      what keeps the rotation cursor and quotas consistent.
 *   3. Quota is reserved with a conditional UPDATE (... WHERE quotaUsed < monthlyQuota).
 *      PostgreSQL re-checks that condition under the row lock, so even if the code
 *      above had a bug, the database refuses to exceed the quota.
 *   4. Serialization/deadlock errors from PostgreSQL are retried automatically.
 */

export class AllocationBlocked extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AllocationBlocked";
  }
}

export type AllocationOutcome =
  | { status: "ASSIGNED"; providerCodes: string[]; assignmentIds: string[] }
  | { status: "PENDING_ALLOCATION"; reason: string };

interface LockedProvider {
  id: string;
  code: string;
  active: boolean;
  quotaPeriod: string;
  quotaUsed: number;
  monthlyQuota: number;
}

const MAX_TX_ATTEMPTS = 5;

function isRetryableTxError(err: unknown): boolean {
  if (err instanceof Prisma.PrismaClientKnownRequestError) return err.code === "P2034";
  // PostgreSQL 40001 = serialization_failure, 40P01 = deadlock_detected
  const code = (err as { code?: string; meta?: { code?: string } })?.code ?? (err as { meta?: { code?: string } })?.meta?.code;
  return code === "40001" || code === "40P01";
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

/** Allocates one lead. Safe to call repeatedly: an already-assigned lead is returned unchanged. */
export async function allocateLead(leadId: string): Promise<AllocationOutcome> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await attemptAllocation(leadId);
    } catch (err) {
      if (isRetryableTxError(err) && attempt < MAX_TX_ATTEMPTS) {
        logger.warn("allocation_retry", { leadId, attempt });
        await sleep(20 + Math.random() * 80 * attempt);
        continue;
      }
      if (err instanceof AllocationBlocked) {
        // Rule could not be satisfied. The rolled-back transaction left no assignments,
        // so we record the reason on the lead in a separate, small transaction.
        await prisma.lead.updateMany({
          where: { id: leadId, allocationStatus: "PENDING_ALLOCATION" },
          data: { pendingReason: err.message },
        });
        logger.info("lead_pending_allocation", { leadId, reason: err.message });
        return { status: "PENDING_ALLOCATION", reason: err.message };
      }
      throw err;
    }
  }
}

async function attemptAllocation(leadId: string): Promise<AllocationOutcome> {
  return prisma.$transaction(
    async (tx) => {
      // 1. Lock the lead. Makes allocation idempotent under concurrent retries.
      const leads = await tx.$queryRaw<{ id: string; allocationStatus: string; serviceCode: string }[]>`
        SELECT l."id", l."allocationStatus"::text AS "allocationStatus", s."code" AS "serviceCode"
        FROM "Lead" l JOIN "Service" s ON s."id" = l."serviceId"
        WHERE l."id" = ${leadId} FOR UPDATE OF l`;
      const lead = leads[0];
      if (!lead) throw notFound("Lead not found");

      if (lead.allocationStatus === "ASSIGNED") {
        const existing = await tx.leadAssignment.findMany({
          where: { leadId },
          include: { provider: true },
          orderBy: { createdAt: "asc" },
        });
        return { status: "ASSIGNED", providerCodes: existing.map((a) => a.provider.code), assignmentIds: existing.map((a) => a.id) };
      }

      const serviceCode = lead.serviceCode as ServiceCode;
      const rule = ALLOCATION_RULES[serviceCode];
      if (!rule) throw new Error(`No allocation rule for ${serviceCode}`);
      const period = currentPeriod();
      const serviceId = await serviceIdFor(tx, serviceCode);

      // 2. Lock every candidate provider in a fixed order (see header comment).
      const candidateCodes = [...new Set([...rule.mandatory, ...rule.pool])].sort();
      const providers = await tx.$queryRaw<LockedProvider[]>`
        SELECT "id", "code", "active", "quotaPeriod", "quotaUsed", "monthlyQuota"
        FROM "Provider"
        WHERE "code" = ANY(${candidateCodes}::text[])
        ORDER BY "code"
        FOR UPDATE`;
      const byCode = new Map(providers.map((p) => [p.code, p]));

      // Lazy monthly rollover: a counter from an earlier period starts again at zero.
      for (const p of providers) {
        if (p.quotaPeriod !== period) {
          await tx.$executeRaw`UPDATE "Provider" SET "quotaPeriod" = ${period}, "quotaUsed" = 0, "updatedAt" = NOW() WHERE "id" = ${p.id}`;
          p.quotaPeriod = period;
          p.quotaUsed = 0;
        }
      }

      const blockReason = (p: LockedProvider): string | null => {
        if (!p.active) return "is inactive";
        if (p.quotaUsed >= p.monthlyQuota) return `has reached its monthly quota (${p.quotaUsed}/${p.monthlyQuota})`;
        return null;
      };

      // 3a. Mandatory providers: all-or-nothing. A blocked mandatory provider means PENDING.
      const selected: LockedProvider[] = [];
      for (const code of rule.mandatory) {
        const p = byCode.get(code);
        if (!p) throw new AllocationBlocked(`Mandatory provider ${code} is not configured`);
        const reason = blockReason(p);
        if (reason) throw new AllocationBlocked(`Mandatory provider ${code} ${reason}`);
        await reserveQuota(tx, p, period);
        selected.push(p);
      }

      // 3b. Remaining slots: rotate through the pool from the persisted cursor.
      await tx.$executeRaw`
        INSERT INTO "AllocationRotation" ("serviceId", "cursor", "updatedAt")
        VALUES (${serviceId}, 0, NOW())
        ON CONFLICT ("serviceId") DO NOTHING`;
      const rotation = await tx.$queryRaw<{ cursor: number }[]>`
        SELECT "cursor" FROM "AllocationRotation" WHERE "serviceId" = ${serviceId} FOR UPDATE`;
      const poolLen = rule.pool.length;
      const start = (rotation[0]?.cursor ?? 0) % poolLen;

      const chosenPool: LockedProvider[] = [];
      let lastIndex = -1;
      for (let step = 0; step < poolLen && chosenPool.length < rule.extraSlots; step++) {
        const index = (start + step) % poolLen;
        const p = byCode.get(rule.pool[index]);
        if (!p || blockReason(p)) continue;
        const reserved = await tryReserveQuota(tx, p, period);
        if (!reserved) continue;
        chosenPool.push(p);
        lastIndex = index;
      }
      if (chosenPool.length < rule.extraSlots) {
        throw new AllocationBlocked(
          `Only ${chosenPool.length} of ${rule.extraSlots} additional providers are eligible (pool: ${rule.pool.join(", ")})`,
        );
      }
      selected.push(...chosenPool);

      // 4. Persist the rotation cursor so fairness survives restarts.
      await tx.$executeRaw`
        UPDATE "AllocationRotation" SET "cursor" = ${(lastIndex + 1) % poolLen}, "updatedAt" = NOW()
        WHERE "serviceId" = ${serviceId}`;

      // 5. Write the three assignments, each with its own pending notification.
      const assignmentIds: string[] = [];
      for (const p of selected) {
        const a = await tx.leadAssignment.create({
          data: { leadId, providerId: p.id, notification: { create: { status: "PENDING" } } },
        });
        assignmentIds.push(a.id);
      }

      await tx.lead.update({
        where: { id: leadId },
        data: { allocationStatus: "ASSIGNED", allocatedAt: new Date(), pendingReason: null },
      });

      logger.info("lead_allocated", { leadId, service: serviceCode, providers: selected.map((p) => p.code) });
      return { status: "ASSIGNED", providerCodes: selected.map((p) => p.code), assignmentIds };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 15_000, maxWait: 15_000 },
  );
}

async function serviceIdFor(tx: Prisma.TransactionClient, code: ServiceCode): Promise<string> {
  const s = await tx.service.findUnique({ where: { code }, select: { id: true } });
  if (!s) throw notFound(`Service ${code} is not configured`);
  return s.id;
}

/** Conditional, atomic increment. Returns false when the provider has no quota left. */
async function tryReserveQuota(tx: Prisma.TransactionClient, p: LockedProvider, period: string): Promise<boolean> {
  const updated = await tx.$executeRaw`
    UPDATE "Provider"
    SET "quotaUsed" = "quotaUsed" + 1, "updatedAt" = NOW()
    WHERE "id" = ${p.id} AND "active" = TRUE AND "quotaPeriod" = ${period} AND "quotaUsed" < "monthlyQuota"`;
  if (updated !== 1) return false;
  p.quotaUsed += 1;
  return true;
}

async function reserveQuota(tx: Prisma.TransactionClient, p: LockedProvider, period: string): Promise<void> {
  const ok = await tryReserveQuota(tx, p, period);
  if (!ok) throw new AllocationBlocked(`Mandatory provider ${p.code} could not reserve quota`);
}

/** Pending allocations, oldest first. Used by the admin retry action after a problem is fixed. */
export async function retryPendingAllocations(): Promise<{
  attempted: number;
  assigned: number;
  stillPending: number;
  assignmentIds: string[];
}> {
  const pending = await prisma.lead.findMany({
    where: { allocationStatus: "PENDING_ALLOCATION" },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  let assigned = 0;
  const assignmentIds: string[] = [];
  for (const { id } of pending) {
    const outcome = await allocateLead(id);
    if (outcome.status === "ASSIGNED") {
      assigned++;
      assignmentIds.push(...outcome.assignmentIds);
    }
  }
  return { attempted: pending.length, assigned, stillPending: pending.length - assigned, assignmentIds };
}
