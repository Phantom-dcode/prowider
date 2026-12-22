import { ok, withErrors } from "@/lib/http";
import { subscribeSchema } from "@/lib/validation";
import { requestSubscription } from "@/services/payment.service";

// Creates a PENDING subscription and payment only. Activation happens exclusively via the verified webhook.
export const POST = withErrors("POST /api/subscribe", async (req) => {
  const body = await req.json();
  const { providerCode } = subscribeSchema.parse(body);
  return ok(await requestSubscription(providerCode), 201);
});
