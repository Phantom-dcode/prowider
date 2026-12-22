import { ok, withErrors } from "@/lib/http";
import { requireAdmin } from "@/lib/session";

export const GET = withErrors("GET /api/auth/me", async (req) => {
  const admin = await requireAdmin(req);
  return ok({ admin });
});
