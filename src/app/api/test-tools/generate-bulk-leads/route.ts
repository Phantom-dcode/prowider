import { ok, withErrors } from "@/lib/http";
import { requireAdmin } from "@/lib/session";
import { generateBulkLeads } from "@/services/test-tools.service";

export const POST = withErrors("POST /api/test-tools/generate-bulk-leads", async (req) => {
  await requireAdmin(req);
  const body = await req.json().catch(() => ({}));
  return ok(await generateBulkLeads(Number(body?.count)));
});
