import { describe, it, expect, beforeEach } from "vitest";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { login, logout, getAdminForToken, createAdminAccount } from "@/services/auth.service";
import { requireAdmin } from "@/lib/session";
import { resetDatabase } from "./helpers/db";
import { AppError } from "@/lib/errors";

const EMAIL = "admin@prowider.test";
const PASSWORD = "Correct-Horse-Battery-1";

beforeEach(async () => {
  await resetDatabase({ email: EMAIL, password: PASSWORD });
});

describe("admin authentication", () => {
  it("stores the password as a bcrypt hash, never in plain text", async () => {
    const admin = await prisma.adminUser.findUniqueOrThrow({ where: { email: EMAIL } });
    expect(admin.passwordHash).not.toBe(PASSWORD);
    expect(await bcrypt.compare(PASSWORD, admin.passwordHash)).toBe(true);
  });

  it("rejects a wrong password and an unknown email with the same error", async () => {
    await expect(login(EMAIL, "wrong-password-value")).rejects.toMatchObject({ status: 401 });
    await expect(login("nobody@example.com", PASSWORD)).rejects.toMatchObject({ status: 401 });
  });

  it("issues a session token that is stored only as a hash", async () => {
    const { token } = await login(EMAIL, PASSWORD);
    const session = await prisma.session.findFirstOrThrow();
    expect(session.tokenHash).not.toBe(token);
    expect((await getAdminForToken(token))?.email).toBe(EMAIL);
  });

  it("logout invalidates the session", async () => {
    const { token } = await login(EMAIL, PASSWORD);
    await logout(token);
    expect(await getAdminForToken(token)).toBeNull();
  });

  it("expired sessions are rejected", async () => {
    const { token } = await login(EMAIL, PASSWORD);
    await prisma.session.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await getAdminForToken(token)).toBeNull();
  });

  it("protected checks reject requests without a valid session cookie", async () => {
    const anonymous = new Request("http://localhost/api/test-tools/quotas");
    await expect(requireAdmin(anonymous)).rejects.toBeInstanceOf(AppError);
    await expect(requireAdmin(anonymous)).rejects.toMatchObject({ status: 401 });
  });

  it("accepts a request carrying a valid session cookie", async () => {
    const { token } = await login(EMAIL, PASSWORD);
    const req = new Request("http://localhost/api/test-tools/quotas", { headers: { cookie: `prowider_session=${token}` } });
    expect((await requireAdmin(req)).email).toBe(EMAIL);
  });

  it("createAdminAccount stores a hashed password", async () => {
    const a = await createAdminAccount("second@prowider.test", "Another-Strong-Pass-2");
    expect(a.passwordHash).not.toContain("Another-Strong-Pass-2");
  });
});
