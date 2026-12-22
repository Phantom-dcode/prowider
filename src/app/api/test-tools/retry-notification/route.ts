import { ok, withErrors } from "@/lib/http";
import { requireAdmin } from "@/lib/session";
import { retryFailedNotifications } from "@/services/notification.service";

export const POST = withErrors("POST /api/test-tools/retry-notification", async (req) => {
  await requireAdmin(req);
  return ok(await retryFailedNotifications());
});
