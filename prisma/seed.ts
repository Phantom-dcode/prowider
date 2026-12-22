/**
 * Seeds services, providers, provider-service mapping, rotation rows and the admin account.
 * Safe to rerun: nothing is duplicated.   Usage: npm run db:seed
 * Admin credentials come from ADMIN_EMAIL / ADMIN_PASSWORD (never hard-coded).
 */
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { seedCore } from "./seed-core";

async function main() {
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });
  try {
    const admin =
      process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD
        ? { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD }
        : undefined;
    if (!admin) console.warn("ADMIN_EMAIL / ADMIN_PASSWORD not set: no admin account created.");
    const counts = await seedCore(prisma, admin);
    console.log("Seed complete:", counts);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
