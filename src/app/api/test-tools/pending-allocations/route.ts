import { ok, withErrors } from "@/lib/http";
import { requireAdmin } from "@/lib/session";
import { getDashboard } from "@/services/provider.service";

export const GET = withErrors("GET /api/test-tools/pending-allocations", async (req) => {
  await requireAdmin(req);
  const d = await getDashboard();
  return ok({ count: d.stats.pendingLeads, items: d.pendingAllocations });
});
