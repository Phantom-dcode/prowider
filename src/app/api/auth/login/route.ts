import { cookies } from "next/headers";
import { ok, withErrors } from "@/lib/http";
import { loginSchema } from "@/lib/validation";
import { login, SESSION_COOKIE } from "@/services/auth.service";

export const POST = withErrors("POST /api/auth/login", async (req) => {
  const { email, password } = loginSchema.parse(await req.json());
  const session = await login(email, password);
  const store = await cookies();
  store.set(SESSION_COOKIE, session.token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: session.expiresAt,
  });
  return ok({ admin: session.admin });
});
