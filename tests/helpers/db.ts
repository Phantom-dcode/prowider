import { prisma } from "@/lib/prisma";
import { seedCore } from "../../prisma/seed-core";
import { currentPeriod } from "@/lib/period";

/** Empties every table and reseeds services, providers and rotation rows. */
export async function resetDatabase(admin?: { email: string; password: string }) {
  if (!process.env.DATABASE_URL?.includes("prowider_test")) {
    throw new Error("Tests must run against the prowider_test database");
  }
  await prisma.$executeRawUnsafe(`
    TRUNCATE "PaymentEvent","Payment","Subscription","Notification","LeadAssignment","Lead",
             "AllocationRotation","ProviderService","Provider","Service","Session","AdminUser","AuditLog"
    RESTART IDENTITY CASCADE`);
  await seedCore(prisma, admin);
}

export async function provider(code: string) {
  return prisma.provider.findUniqueOrThrow({ where: { code } });
}

/** Sets a provider's usage in the current period (test setup only). */
export async function setProviderState(code: string, data: { active?: boolean; quotaUsed?: number; emailDeliveryEnabled?: boolean }) {
  await prisma.provider.update({
    where: { code },
    data: { ...data, quotaPeriod: currentPeriod() },
  });
}

export async function assignmentProviderCodes(leadId: string) {
  const rows = await prisma.leadAssignment.findMany({ where: { leadId }, include: { provider: true }, orderBy: { createdAt: "asc" } });
  return rows.map((r) => r.provider.code);
}

export function randomMobile(seed: number): string {
  // Deterministic, unique, valid Indian mobile numbers starting with 9.
  return `9${String(100000000 + seed).padStart(9, "0").slice(-9)}`;
}

export function enquiry(over: Partial<{ customerName: string; mobile: string; city: string; serviceCode: "SERVICE_1" | "SERVICE_2" | "SERVICE_3"; description: string }> = {}) {
  return {
    customerName: "Test Customer",
    mobile: "9999999999",
    city: "Coimbatore",
    serviceCode: "SERVICE_1" as const,
    description: "A detailed requirement for testing purposes",
    ...over,
  };
}
