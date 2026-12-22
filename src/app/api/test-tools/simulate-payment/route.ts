import { ok, withErrors } from "@/lib/http";
import { requireAdmin } from "@/lib/session";
import { simulatePayment } from "@/services/test-tools.service";
import { subscribeSchema } from "@/lib/validation";
import { z } from "zod";

const schema = z.object({
  outcome: z.enum(["success", "failed"]),
  duplicate: z.boolean().optional(),
  invalidSignature: z.boolean().optional(),
});

export const POST = withErrors("POST /api/test-tools/simulate-payment", async (req) => {
  await requireAdmin(req);
  const body = await req.json();
  const { providerCode } = subscribeSchema.parse({ providerCode: body?.providerCode });
  const sim = schema.parse(body);
  return ok(await simulatePayment(providerCode, sim));
});
