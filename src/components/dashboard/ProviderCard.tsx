"use client";
import { useCallback, useEffect, useState } from "react";
import { Card, Alert, EmptyState, Pagination, Skeleton } from "../ui";
import { ActiveBadge, LeadStatusBadge, NotificationBadge } from "../ui/badges";
import { apiFetch } from "@/lib/client-api";
import { POLL_INTERVAL_MS, ProviderLeadsPage, ProviderSummary } from "@/types/api";

const PAGE_SIZE = 5;

interface Props {
  provider: ProviderSummary;
  q: string;
  service: string;
}

/** One card per provider: quota figures from the summary, and a paginated, filtered lead list loaded from the API. */
export function ProviderCard({ provider, q, service }: Props) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ProviderLeadsPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => setPage(1), [q, service]);

  const load = useCallback(async () => {
    const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
    if (q) params.set("q", q);
    if (service) params.set("service", service);
    const res = await apiFetch<ProviderLeadsPage>(`/api/providers/${provider.id}/leads?${params}`);
    if (res.ok) {
      setData(res.data);
      setError(null);
    } else {
      setError(res.message);
    }
    setLoading(false);
  }, [provider.id, page, q, service]);

  useEffect(() => {
    setLoading(true);
    load();
    const id = setInterval(load, POLL_INTERVAL_MS);
    return () => clearInterval(id);
  }, [load]);

  const barColour = provider.percentUsed >= 100 ? "bg-danger" : provider.percentUsed >= 70 ? "bg-warning" : "bg-primary";

  return (
    <Card className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wide text-muted">{provider.code}</p>
          <h3 className="text-base font-semibold">{provider.name}</h3>
          <p className="mt-1 text-xs text-muted">Services: {provider.services.map((s) => s.replace("SERVICE_", "Service ")).join(", ")}</p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <ActiveBadge active={provider.active} />
          <span className="text-[11px] text-muted">Quota period {provider.quotaPeriod}</span>
        </div>
      </header>

      <dl className="grid grid-cols-3 gap-3 text-center">
        <div className="rounded-lg bg-soft p-3">
          <dt className="text-[11px] text-muted">Monthly quota</dt>
          <dd className="text-lg font-semibold">{provider.monthlyQuota}</dd>
        </div>
        <div className="rounded-lg bg-soft p-3">
          <dt className="text-[11px] text-muted">Used this period</dt>
          <dd className="text-lg font-semibold">{provider.used}</dd>
        </div>
        <div className="rounded-lg bg-soft p-3">
          <dt className="text-[11px] text-muted">Remaining</dt>
          <dd className="text-lg font-semibold">{provider.remaining}</dd>
        </div>
      </dl>
      <div>
        <div className="mb-1 flex justify-between text-[11px] text-muted">
          <span>Quota used</span>
          <span>{provider.percentUsed}% · {provider.totalReceived} received in total</span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-soft" role="progressbar" aria-valuenow={provider.percentUsed} aria-valuemin={0} aria-valuemax={100}>
          <div className={`h-full ${barColour}`} style={{ width: `${Math.min(provider.percentUsed, 100)}%` }} />
        </div>
      </div>

      <div>
        <h4 className="mb-2 text-sm font-medium">Received leads</h4>
        {error && <Alert tone="error">{error}</Alert>}
        {loading && !data && (
          <div className="space-y-2">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        )}
        {data && data.items.length === 0 && (
          <EmptyState title="No leads for this filter" text="Leads assigned to this provider appear here automatically." />
        )}
        {data && data.items.length > 0 && (
          <>
            <ul className="divide-y divide-border rounded-lg border border-border">
              {data.items.map((row) => (
                <li key={row.assignmentId} className="space-y-1.5 px-3 py-3 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium">{row.lead.customerName}</span>
                    <LeadStatusBadge status={row.lead.businessStatus} />
                  </div>
                  <p className="text-xs text-muted">
                    {row.lead.customerMobile} · {row.lead.city} · {row.lead.serviceName}
                  </p>
                  <p className="line-clamp-2 text-xs text-text/80">{row.lead.description}</p>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
                    <span>Received {new Date(row.receivedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</span>
                    <NotificationBadge status={row.notificationStatus} />
                  </div>
                </li>
              ))}
            </ul>
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />
          </>
        )}
      </div>
    </Card>
  );
}
