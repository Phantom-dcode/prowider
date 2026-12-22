import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { currentPeriod } from "@/lib/period";
import { notFound } from "@/lib/errors";

/** Quota used in the current period. A counter from an older period means zero used. */
export function effectiveQuota(p: { quotaPeriod: string; quotaUsed: number; monthlyQuota: number }, now = new Date()) {
  const used = p.quotaPeriod === currentPeriod(now) ? p.quotaUsed : 0;
  const remaining = Math.max(p.monthlyQuota - used, 0);
  const percentUsed = p.monthlyQuota === 0 ? 0 : Math.round((used / p.monthlyQuota) * 100);
  return { used, remaining, percentUsed };
}

export async function getProviderSummaries() {
  const providers = await prisma.provider.findMany({
    orderBy: { code: "asc" },
    include: {
      services: { include: { service: true } },
      _count: { select: { assignments: true } },
    },
  });
  return providers.map((p) => ({
    id: p.id,
    code: p.code,
    name: p.name,
    active: p.active,
    emailDeliveryEnabled: p.emailDeliveryEnabled,
    services: p.services.map((s) => s.service.code),
    monthlyQuota: p.monthlyQuota,
    quotaPeriod: p.quotaPeriod,
    ...effectiveQuota(p),
    totalReceived: p._count.assignments,
  }));
}

export async function getProviderByCode(code: string) {
  const p = await prisma.provider.findUnique({ where: { code } });
  if (!p) throw notFound(`Provider ${code} not found`);
  return p;
}

export interface ProviderLeadFilters {
  page: number;
  pageSize: number;
  q?: string;
  serviceCode?: string;
}

/** Leads assigned to one provider, newest first, with search and service filters. */
export async function getProviderLeads(providerId: string, f: ProviderLeadFilters) {
  const leadWhere: Prisma.LeadWhereInput = {
    ...(f.serviceCode ? { service: { code: f.serviceCode } } : {}),
    ...(f.q
      ? {
          OR: [
            { customerName: { contains: f.q, mode: "insensitive" } },
            { customerMobile: { contains: f.q } },
          ],
        }
      : {}),
  };
  const where: Prisma.LeadAssignmentWhereInput = { providerId, lead: leadWhere };
  const [rows, total] = await Promise.all([
    prisma.leadAssignment.findMany({
      where,
      include: { lead: { include: { service: true } }, notification: true },
      orderBy: { createdAt: "desc" },
      skip: (f.page - 1) * f.pageSize,
      take: f.pageSize,
    }),
    prisma.leadAssignment.count({ where }),
  ]);
  return {
    total,
    page: f.page,
    pageSize: f.pageSize,
    items: rows.map((a) => ({
      assignmentId: a.id,
      receivedAt: a.createdAt,
      notificationStatus: a.notification?.status ?? "PENDING",
      lead: {
        id: a.lead.id,
        customerName: a.lead.customerName,
        customerMobile: a.lead.customerMobile,
        city: a.lead.city,
        serviceCode: a.lead.service.code,
        serviceName: a.lead.service.name,
        description: a.lead.description,
        businessStatus: a.lead.businessStatus,
        allocationStatus: a.lead.allocationStatus,
      },
    })),
  };
}

/** Everything the admin dashboard needs in one call. All numbers come from PostgreSQL. */
export async function getDashboard() {
  const [providers, leadTotals, pendingLeads, recent, failedNotifications] = await Promise.all([
    getProviderSummaries(),
    prisma.lead.groupBy({ by: ["allocationStatus"], _count: { _all: true } }),
    prisma.lead.findMany({
      where: { allocationStatus: "PENDING_ALLOCATION" },
      include: { service: true },
      orderBy: { createdAt: "asc" },
      take: 20,
    }),
    prisma.lead.findMany({
      include: { service: true },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
    prisma.notification.count({ where: { status: "FAILED" } }),
  ]);
  const count = (status: string) => leadTotals.find((g) => g.allocationStatus === status)?._count._all ?? 0;
  return {
    stats: {
      totalLeads: count("ASSIGNED") + count("PENDING_ALLOCATION"),
      allocatedLeads: count("ASSIGNED"),
      pendingLeads: count("PENDING_ALLOCATION"),
      failedNotifications,
    },
    providers,
    pendingAllocations: pendingLeads.map((l) => ({
      id: l.id,
      customerName: l.customerName,
      serviceCode: l.service.code,
      serviceName: l.service.name,
      city: l.city,
      createdAt: l.createdAt,
      reason: l.pendingReason ?? "Waiting for allocation",
    })),
    recentLeads: recent.map((l) => ({
      id: l.id,
      customerName: l.customerName,
      customerMobile: l.customerMobile,
      city: l.city,
      serviceCode: l.service.code,
      serviceName: l.service.name,
      businessStatus: l.businessStatus,
      allocationStatus: l.allocationStatus,
      createdAt: l.createdAt,
    })),
  };
}

export async function getProviderSummaryById(id: string) {
  const all = await getProviderSummaries();
  const found = all.find((p) => p.id === id);
  if (!found) throw notFound("Provider not found");
  return found;
}
