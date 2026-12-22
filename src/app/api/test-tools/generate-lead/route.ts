import { ok, withErrors } from "@/lib/http";
import { requireAdmin } from "@/lib/session";
import { generateTestLead } from "@/services/test-tools.service";
import { ServiceCode, SERVICE_CODES } from "@/lib/rules";

export const POST = withErrors("POST /api/test-tools/generate-lead", async (req) => {
  await requireAdmin(req);
  const body = await req.json().catch(() => ({}));
  const service = SERVICE_CODES.includes(body?.serviceCode) ? (body.serviceCode as ServiceCode) : undefined;
  return ok(await generateTestLead(service), 201);
});
