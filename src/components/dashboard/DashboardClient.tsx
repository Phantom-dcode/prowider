"use client";
import { useCallback, useEffect, useState } from "react";
import { RefreshCw, Search, X } from "lucide-react";
import { Card, Button, Input, Select, Alert, EmptyState, Skeleton } from "../ui";
import { AllocationBadge } from "../ui/badges";
import { RecentLeads } from "./RecentLeads";
import { ProviderCard } from "./ProviderCard";
import { apiFetch } from "@/lib/client-api";
import { DashboardData, POLL_INTERVAL_MS } from "@/types/api";

type Connection = "connecting" | "live" | "reconnecting";

export function DashboardClient() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connection, setConnection] = useState<Connection>("connecting");
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [service, setService] = useState("");
  const [providerId, setProviderId] = useState("");

  const load = useCallback(async () => {
    const res = await apiFetch<DashboardData>("/api/dashboard");
    if (res.ok) {
      setData(res.data);
      setError(null);
      setConnection("live");
      setUpdatedAt(new Date());
    } else {
      setError(res.message);
      setConnection("reconnecting");
    }
  }, []);

  // Poll the database-backed API. Stops only when the page is closed.
  useEffect(() => {
    load();
    const id = setInterval(load, POLL_INTERVAL_MS);
    return () => clearInterval(id);
  }, [load]);

  // Debounce the search box so typing does not fire a request per keystroke.
  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const clearFilters = () => {
    setSearch("");
    setQ("");
    setService("");
    setProviderId("");
  };
  const filtersActive = Boolean(q || service || providerId);
  const providers = data?.providers.filter((p) => !providerId || p.id === providerId) ?? [];

  const connectionLabel =
    connection === "live" ? "Live · refreshes every 5 seconds" : connection === "reconnecting" ? "Connection problem · retrying" : "Connecting…";
  const dot = connection === "live" ? "bg-success" : connection === "reconnecting" ? "bg-danger" : "bg-warning";

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Provider dashboard</h1>
          <p className="mt-1 text-sm text-muted">All eight providers, live from the database.</p>
        </div>
        <div className="flex items-center gap-3 text-xs text-muted" aria-live="polite">
          <span className={`inline-block h-2 w-2 rounded-full ${dot}`} aria-hidden />
          <span>{connectionLabel}</span>
          {updatedAt && <span>· updated {updatedAt.toLocaleTimeString("en-IN")}</span>}
          <Button variant="secondary" className="px-2.5 py-1 text-xs" onClick={load} aria-label="Refresh now">
            <RefreshCw size={12} aria-hidden /> Refresh
          </Button>
        </div>
      </header>

      {error && <Alert tone="error">Could not load dashboard data: {error}. Retrying automatically.</Alert>}

      {!data ? (
        <div className="grid gap-4 md:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Card key={i}>
              <Skeleton className="h-4 w-24" />
              <Skeleton className="mt-3 h-8 w-16" />
            </Card>
          ))}
        </div>
      ) : (
        <>
          <section aria-label="Overview" className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <StatCard label="Total leads" value={data.stats.totalLeads} />
            <StatCard label="Allocated" value={data.stats.allocatedLeads} />
            <StatCard label="Pending allocation" value={data.stats.pendingLeads} tone={data.stats.pendingLeads > 0 ? "warning" : undefined} />
            <StatCard label="Failed notifications" value={data.stats.failedNotifications} tone={data.stats.failedNotifications > 0 ? "danger" : undefined} />
          </section>

          <section aria-label="Filters" className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 md:flex-row md:items-center">
            <div className="relative flex-1">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
              <Input
                aria-label="Search by customer name or mobile number"
                placeholder="Search by name or mobile"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>
            <Select aria-label="Filter by service" value={service} onChange={(e) => setService(e.target.value)} className="md:w-44">
              <option value="">All services</option>
              <option value="SERVICE_1">Service 1</option>
              <option value="SERVICE_2">Service 2</option>
              <option value="SERVICE_3">Service 3</option>
            </Select>
            <Select aria-label="Filter by provider" value={providerId} onChange={(e) => setProviderId(e.target.value)} className="md:w-44">
              <option value="">All providers</option>
              {data.providers.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </Select>
            {filtersActive && (
              <Button variant="ghost" onClick={clearFilters} className="justify-center">
                <X size={14} aria-hidden /> Clear filters
              </Button>
            )}
          </section>

          <div className="grid gap-6 xl:grid-cols-3">
            <div className="space-y-6 xl:col-span-1">
              <RecentLeads
                leads={data.recentLeads.map((l) => ({
                  id: l.id,
                  customerName: l.customerName,
                  city: l.city,
                  serviceName: l.serviceName,
                  businessStatus: l.businessStatus,
                  createdAt: l.createdAt,
                }))}
              />
              <Card className="p-0">
                <div className="px-5 pb-3 pt-5">
                  <h2 className="text-base font-semibold">Pending allocations</h2>
                  <p className="text-xs text-muted">Leads waiting for a mandatory provider or quota to free up.</p>
                </div>
                {data.pendingAllocations.length === 0 ? (
                  <p className="px-5 pb-6 text-sm text-muted">Nothing pending. Every lead is allocated.</p>
                ) : (
                  <ul className="divide-y divide-border">
                    {data.pendingAllocations.map((p) => (
                      <li key={p.id} className="space-y-1 px-5 py-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-medium">{p.customerName}</span>
                          <AllocationBadge status="PENDING_ALLOCATION" />
                        </div>
                        <p className="text-xs text-muted">{p.serviceName} · {p.city}</p>
                        <p className="text-xs text-warning">{p.reason}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>

            <section id="provider-leads" className="xl:col-span-2" aria-label="Providers">
              {providers.length === 0 ? (
                <EmptyState title="No provider matches this filter" text="Clear the provider filter to see all eight providers." />
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  {providers.map((p) => (
                    <ProviderCard key={p.id} provider={p} q={q} service={service} />
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

function StatCard({ label, value, tone }: { label: string; value: number; tone?: "warning" | "danger" }) {
  const valueColour = tone === "danger" ? "text-danger" : tone === "warning" ? "text-warning" : "text-text";
  return (
    <Card>
      <p className="text-xs text-muted">{label}</p>
      <p className={`mt-2 text-2xl font-semibold ${valueColour}`}>{value}</p>
    </Card>
  );
}
