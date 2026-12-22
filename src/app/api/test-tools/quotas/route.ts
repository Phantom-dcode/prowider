import { ok, withErrors } from "@/lib/http";
import { requireAdmin } from "@/lib/session";
import { getProviderSummaries } from "@/services/provider.service";

export const GET = withErrors("GET /api/test-tools/quotas", async (req) => {
  await requireAdmin(req);
  return ok(await getProviderSummaries());
});
