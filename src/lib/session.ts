import { cookies } from "next/headers";
import { SESSION_COOKIE, getAdminForToken } from "@/services/auth.service";
import { unauthorized } from "./errors";

/** Reads the session cookie from a Route Handler request. Returns null when not logged in. */
export function tokenFromRequest(req: Request): string | undefined {
  const cookieHeader = req.headers.get("cookie") ?? "";
  for (const part of cookieHeader.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === SESSION_COOKIE) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

/** Server-side authorization check for API routes. Throws 401 when not an admin. */
export async function requireAdmin(req: Request) {
  const admin = await getAdminForToken(tokenFromRequest(req));
  if (!admin) throw unauthorized();
  return admin;
}

/** Same check for Server Components (protected pages). */
export async function currentAdminFromCookies() {
  const store = await cookies();
  return getAdminForToken(store.get(SESSION_COOKIE)?.value);
}
