import Link from "next/link";
import { Card } from "../ui";
import { LeadStatusBadge } from "../ui/badges";

export interface RecentLeadItem {
  id: string;
  customerName: string;
  city: string;
  serviceName: string;
  businessStatus: "NEW" | "QUALIFIED" | "CONVERTED";
  createdAt: string;
}

/** Recent Leads, following the reference design: name first, muted detail below, status pill on the right. */
export function RecentLeads({ leads }: { leads: RecentLeadItem[] }) {
  return (
    <Card className="p-0">
      <div className="flex items-center justify-between px-5 pb-3 pt-5">
        <h2 className="text-base font-semibold">Recent Leads</h2>
        <Link href="#provider-leads" className="text-sm font-medium text-primary hover:underline">
          View All →
        </Link>
      </div>
      {leads.length === 0 ? (
        <p className="px-5 pb-6 text-sm text-muted">No leads yet. Submitted enquiries appear here.</p>
      ) : (
        <ul className="divide-y divide-border">
          {leads.map((lead) => (
            <li key={lead.id} className="flex items-center justify-between gap-4 px-5 py-4">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-text">{lead.customerName}</p>
                <p className="truncate text-xs text-muted">
                  {lead.city} · {lead.serviceName} · {new Date(lead.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })}
                </p>
              </div>
              <LeadStatusBadge status={lead.businessStatus} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
