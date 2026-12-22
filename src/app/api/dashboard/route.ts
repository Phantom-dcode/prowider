import { ok, withErrors } from "@/lib/http";
import { requireAdmin } from "@/lib/session";
import { getDashboard } from "@/services/provider.service";

export const dynamic = "force-dynamic";

export const GET = withErrors("GET /api/dashboard", async (req) => {
  await requireAdmin(req);
  return ok(await getDashboard());
});
