import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { CreateLeadInput } from "@/lib/validation";
import { SERVICE_LABELS, ServiceCode } from "@/lib/rules";
import { duplicateEnquiry, notFound } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { allocateLead, AllocationOutcome } from "./distribution.service";
import { sendAssignmentNotifications } from "./notification.service";

/** Saves a validated enquiry. The unique index (customerMobile, serviceId) is the real duplicate guard. */
export async function createLead(input: CreateLeadInput) {
  const service = await prisma.service.findUnique({ where: { code: input.serviceCode } });
  if (!service) throw notFound(`${input.serviceCode} is not configured`);
  try {
    return await prisma.lead.create({
      data: {
        customerName: input.customerName,
        customerMobile: input.mobile,
        city: input.city,
        serviceId: service.id,
        description: input.description,
      },
      include: { service: true },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      logger.info("duplicate_enquiry_rejected", { service: input.serviceCode });
      throw duplicateEnquiry(SERVICE_LABELS[input.serviceCode as ServiceCode]);
    }
    throw err;
  }
}

export interface EnquiryResult {
  leadId: string;
  serviceCode: string;
  allocation: AllocationOutcome;
  notifications: { sent: number; failed: number };
}

/** Full customer flow: save the enquiry, allocate it, then notify providers (after commit). */
export async function submitEnquiry(input: CreateLeadInput): Promise<EnquiryResult> {
  const lead = await createLead(input);
  const allocation = await allocateLead(lead.id);
  const notifications =
    allocation.status === "ASSIGNED"
      ? await sendAssignmentNotifications(allocation.assignmentIds)
      : { sent: 0, failed: 0 };
  return { leadId: lead.id, serviceCode: input.serviceCode, allocation, notifications };
}

export interface LeadListFilters {
  page: number;
  pageSize: number;
  q?: string;
  serviceCode?: string;
  allocationStatus?: "ASSIGNED" | "PENDING_ALLOCATION";
}

export async function listLeads(f: LeadListFilters) {
  const where: Prisma.LeadWhereInput = {
    ...(f.serviceCode ? { service: { code: f.serviceCode } } : {}),
    ...(f.allocationStatus ? { allocationStatus: f.allocationStatus } : {}),
    ...(f.q
      ? {
          OR: [
            { customerName: { contains: f.q, mode: "insensitive" } },
            { customerMobile: { contains: f.q } },
          ],
        }
      : {}),
  };
  const [items, total] = await Promise.all([
    prisma.lead.findMany({
      where,
      include: { service: true, assignments: { include: { provider: true } } },
      orderBy: { createdAt: "desc" },
      skip: (f.page - 1) * f.pageSize,
      take: f.pageSize,
    }),
    prisma.lead.count({ where }),
  ]);
  return { items, total, page: f.page, pageSize: f.pageSize };
}
