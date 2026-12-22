import { ok, withErrors, intParam } from "@/lib/http";
import { requireAdmin } from "@/lib/session";
import { getProviderLeads } from "@/services/provider.service";

export const GET = withErrors("GET /api/providers/[id]/leads", async (req, ctx) => {
  await requireAdmin(req);
  const { id } = await ctx.params;
  const url = new URL(req.url);
  const data = await getProviderLeads(id, {
    page: intParam(url, "page", 1, 1, 10_000),
    pageSize: intParam(url, "pageSize", 5, 1, 50),
    q: url.searchParams.get("q")?.trim() || undefined,
    serviceCode: url.searchParams.get("service") || undefined,
  });
  return ok(data);
});
