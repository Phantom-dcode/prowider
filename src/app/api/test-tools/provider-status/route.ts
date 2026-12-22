import { ok, withErrors } from "@/lib/http";
import { requireAdmin } from "@/lib/session";
import { z } from "zod";
import { updateProviderControls } from "@/services/test-tools.service";
import { subscribeSchema } from "@/lib/validation";

const schema = z.object({
  active: z.boolean().optional(),
  emailDeliveryEnabled: z.boolean().optional(),
});

export const POST = withErrors("POST /api/test-tools/provider-status", async (req) => {
  await requireAdmin(req);
  const body = await req.json();
  const { providerCode } = subscribeSchema.parse({ providerCode: body?.providerCode });
  return ok(await updateProviderControls(providerCode, schema.parse(body)));
});
