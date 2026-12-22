import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";

/**
 * Provider notifications.
 *
 * NOTE: there is no real email provider configured for this build. Delivery goes through
 * a SIMULATED adapter that logs the message and returns a fake message id. It fails when
 * the provider's `emailDeliveryEnabled` switch is off, which the testing panel uses to
 * demonstrate failure and retry. Results are stored in the database, and nothing is
 * described to the user as a real email.
 */
export interface NotificationMessage {
  to: string;
  subject: string;
  body: string;
  deliveryEnabled: boolean;
}

export interface NotificationAdapter {
  readonly name: string;
  send(message: NotificationMessage): Promise<{ messageId: string }>;
}

export const simulatedEmailAdapter: NotificationAdapter = {
  name: "simulated-email",
  async send(message) {
    if (!message.deliveryEnabled) {
      throw new Error(`Simulated delivery failure: mailbox for ${message.to} is unavailable`);
    }
    const messageId = `sim-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    logger.info("simulated_email_sent", { to: message.to, subject: message.subject, messageId });
    return { messageId };
  },
};

let adapter: NotificationAdapter = simulatedEmailAdapter;
export function setNotificationAdapter(a: NotificationAdapter) {
  adapter = a;
}

/** Sends one notification. Failures are recorded on the row and never thrown to the caller. */
async function deliver(assignmentId: string): Promise<"SENT" | "FAILED" | "SKIPPED"> {
  const notification = await prisma.notification.findUnique({
    where: { assignmentId },
    include: {
      assignment: { include: { provider: true, lead: { include: { service: true } } } },
    },
  });
  if (!notification) return "SKIPPED";
  if (notification.status === "SENT") return "SKIPPED";

  const { provider, lead } = notification.assignment;
  await prisma.notification.update({
    where: { id: notification.id },
    data: { attempts: { increment: 1 } },
  });

  try {
    const result = await adapter.send({
      to: provider.contactEmail,
      subject: `New ${lead.service.name} lead in ${lead.city}`,
      body: `Customer: ${lead.customerName}\nMobile: ${lead.customerMobile}\nRequirement: ${lead.description}`,
      deliveryEnabled: provider.emailDeliveryEnabled,
    });
    await prisma.notification.update({
      where: { id: notification.id },
      data: { status: "SENT", sentAt: new Date(), lastError: null },
    });
    logger.info("notification_sent", { assignmentId, messageId: result.messageId });
    return "SENT";
  } catch (err) {
    const message = (err as Error).message;
    await prisma.notification.update({
      where: { id: notification.id },
      data: { status: "FAILED", lastError: message },
    });
    logger.warn("notification_failed", { assignmentId, error: message });
    return "FAILED";
  }
}

export async function sendAssignmentNotifications(assignmentIds: string[]) {
  let sent = 0;
  let failed = 0;
  for (const id of assignmentIds) {
    const r = await deliver(id);
    if (r === "SENT") sent++;
    if (r === "FAILED") failed++;
  }
  return { sent, failed };
}

/** Retries every failed or unsent notification. Never creates assignments. */
export async function retryFailedNotifications() {
  const rows = await prisma.notification.findMany({
    where: { status: { in: ["FAILED", "PENDING"] } },
    select: { assignmentId: true },
    orderBy: { createdAt: "asc" },
  });
  const { sent, failed } = await sendAssignmentNotifications(rows.map((r) => r.assignmentId));
  return { attempted: rows.length, sent, failed };
}
