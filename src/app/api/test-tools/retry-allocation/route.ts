import { ok, withErrors } from "@/lib/http";
import { requireAdmin } from "@/lib/session";
import { retryPendingAllocations } from "@/services/distribution.service";
import { sendAssignmentNotifications } from "@/services/notification.service";

export const POST = withErrors("POST /api/test-tools/retry-allocation", async (req) => {
  await requireAdmin(req);
  const result = await retryPendingAllocations();
  const notif = await sendAssignmentNotifications(result.assignmentIds);
  return ok({
    attempted: result.attempted,
    assigned: result.assigned,
    stillPending: result.stillPending,
    notificationsSent: notif.sent,
    notificationsFailed: notif.failed,
  });
});
