import type { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { PROVIDER_SEED, SERVICE_CODES, SERVICE_LABELS, MONTHLY_QUOTA } from "../src/lib/rules";
import { currentPeriod } from "../src/lib/period";

/** Idempotent seeding. Upserts keyed by unique codes, so repeated runs never duplicate rows. */
export async function seedCore(prisma: PrismaClient, admin?: { email: string; password: string }) {
  const services = new Map<string, string>();
  for (const code of SERVICE_CODES) {
    const s = await prisma.service.upsert({
      where: { code },
      update: { name: SERVICE_LABELS[code] },
      create: { code, name: SERVICE_LABELS[code] },
    });
    services.set(code, s.id);
    await prisma.allocationRotation.upsert({
      where: { serviceId: s.id },
      update: {},
      create: { serviceId: s.id, cursor: 0 },
    });
  }

  for (const p of PROVIDER_SEED) {
    const provider = await prisma.provider.upsert({
      where: { code: p.code },
      update: { name: p.name },
      create: {
        code: p.code,
        name: p.name,
        contactEmail: `${p.code.toLowerCase()}@providers.prowider.local`,
        active: true,
        monthlyQuota: MONTHLY_QUOTA,
        quotaPeriod: currentPeriod(),
        quotaUsed: 0,
      },
    });
    for (const code of p.services) {
      await prisma.providerService.upsert({
        where: { providerId_serviceId: { providerId: provider.id, serviceId: services.get(code)! } },
        update: {},
        create: { providerId: provider.id, serviceId: services.get(code)! },
      });
    }
  }

  if (admin) {
    if (admin.password.length < 12) throw new Error("ADMIN_PASSWORD must be at least 12 characters");
    const passwordHash = await bcrypt.hash(admin.password, 12);
    await prisma.adminUser.upsert({
      where: { email: admin.email.toLowerCase() },
      update: { passwordHash },
      create: { email: admin.email.toLowerCase(), passwordHash },
    });
  }
  return {
    services: await prisma.service.count(),
    providers: await prisma.provider.count(),
    providerServices: await prisma.providerService.count(),
  };
}
