import { ok, withErrors } from "@/lib/http";
import { requireAdmin } from "@/lib/session";
import { listFailedNotifications } from "@/services/test-tools.service";

export const GET = withErrors("GET /api/test-tools/notifications", async (req) => {
  await requireAdmin(req);
  const items = await listFailedNotifications();
  return ok({ failedCount: items.length, items });
});
