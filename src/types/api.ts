// Shapes returned by the JSON API. Kept in one place so the UI and API stay in sync.
export type LeadBusinessStatus = "NEW" | "QUALIFIED" | "CONVERTED";
export type AllocationStatus = "ASSIGNED" | "PENDING_ALLOCATION";
export type NotificationStatus = "PENDING" | "SENT" | "FAILED";

export interface ProviderSummary {
  id: string;
  code: string;
  name: string;
  active: boolean;
  emailDeliveryEnabled: boolean;
  services: string[];
  monthlyQuota: number;
  quotaPeriod: string;
  used: number;
  remaining: number;
  percentUsed: number;
  totalReceived: number;
}

export interface DashboardData {
  stats: { totalLeads: number; allocatedLeads: number; pendingLeads: number; failedNotifications: number };
  providers: ProviderSummary[];
  pendingAllocations: {
    id: string;
    customerName: string;
    serviceCode: string;
    serviceName: string;
    city: string;
    createdAt: string;
    reason: string;
  }[];
  recentLeads: {
    id: string;
    customerName: string;
    customerMobile: string;
    city: string;
    serviceCode: string;
    serviceName: string;
    businessStatus: LeadBusinessStatus;
    allocationStatus: AllocationStatus;
    createdAt: string;
  }[];
}

export interface ProviderLeadsPage {
  total: number;
  page: number;
  pageSize: number;
  items: {
    assignmentId: string;
    receivedAt: string;
    notificationStatus: NotificationStatus;
    lead: {
      id: string;
      customerName: string;
      customerMobile: string;
      city: string;
      serviceCode: string;
      serviceName: string;
      description: string;
      businessStatus: LeadBusinessStatus;
      allocationStatus: AllocationStatus;
    };
  }[];
}

export const POLL_INTERVAL_MS = 5000;
