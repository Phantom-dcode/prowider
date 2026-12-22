import { ok, fail, handleError } from "@/lib/http";
import { handlePaymentWebhook } from "@/services/payment.service";

export const dynamic = "force-dynamic";

// Payment gateway callback. Reads the RAW body (needed for the HMAC) and checks
// the X-Webhook-Signature header before anything else happens.
export async function POST(req: Request) {
  try {
    const rawBody = await req.text();
    const signature = req.headers.get("x-webhook-signature");
    const result = await handlePaymentWebhook(rawBody, signature);
    // 200 for every verified event, including duplicates, so the gateway stops retrying.
    return ok(result);
  } catch (err) {
    return handleError(err, "POST /api/webhook/payment-success");
  }
}

export async function GET() {
  return fail(405, "METHOD_NOT_ALLOWED", "Use POST for payment webhooks");
}
