import { ok, withErrors } from "@/lib/http";
import { requireAdmin } from "@/lib/session";
import { getProviderSummaryById } from "@/services/provider.service";

export const GET = withErrors("GET /api/providers/[id]", async (req, ctx) => {
  await requireAdmin(req);
  const { id } = await ctx.params;
  return ok(await getProviderSummaryById(id));
});
