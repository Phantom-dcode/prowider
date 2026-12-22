import { ok, withErrors, intParam } from "@/lib/http";
import { createLeadSchema } from "@/lib/validation";
import { requireAdmin } from "@/lib/session";
import { submitEnquiry, listLeads } from "@/services/lead.service";
import { ServiceCode } from "@/lib/rules";

// Public: customers submit enquiries here (no login required).
export const POST = withErrors("POST /api/leads", async (req) => {
  const body = await req.json();
  const input = createLeadSchema.parse({
    customerName: body?.customerName,
    mobile: body?.mobile,
    city: body?.city,
    serviceCode: body?.serviceCode,
    description: body?.description,
  });
  const result = await submitEnquiry(input);
  return ok(result, 201);
});

// Admin only: paginated lead list with search, service and allocation-status filters.
export const GET = withErrors("GET /api/leads", async (req) => {
  await requireAdmin(req);
  const url = new URL(req.url);
  const status = url.searchParams.get("allocationStatus");
  const data = await listLeads({
    page: intParam(url, "page", 1, 1, 10_000),
    pageSize: intParam(url, "pageSize", 10, 1, 50),
    q: url.searchParams.get("q")?.trim() || undefined,
    serviceCode: (url.searchParams.get("service") as ServiceCode | null) || undefined,
    allocationStatus: status === "ASSIGNED" || status === "PENDING_ALLOCATION" ? status : undefined,
  });
  return ok(data);
});
