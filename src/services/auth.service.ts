import { randomBytes, createHash } from "node:crypto";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { unauthorized } from "@/lib/errors";
import { logger } from "@/lib/logger";

export const SESSION_COOKIE = "prowider_session";
const SESSION_HOURS = 8;

// Hash used to keep login timing similar whether or not the email exists.
const DUMMY_HASH = "$2a$10$CwTycUXWue0Thq9StjUM0uJ8lb8mYyS6zB1Vd6A8hTQpU6Q4fYx2W";

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function login(email: string, password: string) {
  const admin = await prisma.adminUser.findUnique({ where: { email } });
  const valid = await bcrypt.compare(password, admin?.passwordHash ?? DUMMY_HASH);
  if (!admin || !valid) {
    logger.warn("login_failed", { email });
    throw unauthorized("Invalid email or password");
  }
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_HOURS * 60 * 60 * 1000);
  await prisma.session.create({ data: { tokenHash: hashToken(token), adminUserId: admin.id, expiresAt } });
  logger.info("login_succeeded", { adminId: admin.id });
  return { token, expiresAt, admin: { id: admin.id, email: admin.email } };
}

export async function logout(token: string | undefined) {
  if (!token) return;
  await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
}

/** Returns the admin for a valid, unexpired session token, otherwise null. */
export async function getAdminForToken(token: string | undefined) {
  if (!token) return null;
  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { adminUser: true },
  });
  if (!session) return null;
  if (session.expiresAt.getTime() < Date.now()) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
    return null;
  }
  return { id: session.adminUser.id, email: session.adminUser.email };
}

export async function createAdminAccount(email: string, password: string) {
  const passwordHash = await bcrypt.hash(password, 12);
  return prisma.adminUser.upsert({
    where: { email },
    update: { passwordHash },
    create: { email, passwordHash },
  });
}
