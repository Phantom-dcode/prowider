"use client";
import { useCallback, useEffect, useState } from "react";
import { Alert, Button, Card, EmptyState, Select } from "../ui";
import { ActiveBadge, AllocationBadge, NotificationBadge } from "../ui/badges";
import { apiFetch, ApiResult } from "@/lib/client-api";
import { ProviderSummary } from "@/types/api";

interface LogEntry {
  id: number;
  title: string;
  ok: boolean;
  summary: string;
  detail: unknown;
  at: string;
}

interface PendingItem {
  id: string;
  customerName: string;
  serviceName: string;
  city: string;
  reason: string;
}
interface FailedNotification {
  notificationId: string;
  providerCode: string;
  serviceCode: string;
  attempts: number;
  lastError: string | null;
}

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Step = { step: string; status?: string; outcome?: string; error?: string };

const PROVIDER_CODES = ["P1", "P2", "P3", "P4", "P5", "P6", "P7", "P8"];

export function TestToolsClient() {
  const [log, setLog] = useState<LogEntry[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [providers, setProviders] = useState<ProviderSummary[]>([]);
  const [pending, setPending] = useState<PendingItem[]>([]);
  const [failed, setFailed] = useState<FailedNotification[]>([]);
  const [paymentProvider, setPaymentProvider] = useState("P1");
  const [nextId, setNextId] = useState(1);

  const record = useCallback((title: string, ok: boolean, summary: string, detail: unknown) => {
    setNextId((n) => n + 1);
    setLog((prev) => [{ id: Date.now() + Math.random(), title, ok, summary, detail, at: new Date().toLocaleTimeString("en-IN") }, ...prev].slice(0, 30));
  }, []);

  const refreshState = useCallback(async () => {
    const [q, p, n] = await Promise.all([
      apiFetch<ProviderSummary[]>("/api/test-tools/quotas"),
      apiFetch<{ count: number; items: PendingItem[] }>("/api/test-tools/pending-allocations"),
      apiFetch<{ failedCount: number; items: FailedNotification[] }>("/api/test-tools/notifications"),
    ]);
    if (q.ok) setProviders(q.data);
    if (p.ok) setPending(p.data.items);
    if (n.ok) setFailed(n.data.items);
  }, []);

  useEffect(() => {
    refreshState();
  }, [refreshState]);

  /** Runs one operation, records the real API response, and refreshes the state panels. */
  async function run(key: string, title: string, call: () => Promise<ApiResult<Json>>, describe: (d: Json) => string) {
    setBusy(key);
    const res = await call();
    setBusy(null);
    if (res.ok) record(title, true, describe(res.data), res.data);
    else record(title, false, `${res.message} (${res.code})`, res.details ?? null);
    await refreshState();
  }

  const post = (url: string, body: unknown = {}) => apiFetch<Json>(url, { method: "POST", body: JSON.stringify(body) });

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Test tools</h1>
        <p className="mt-1 text-sm text-muted">
          Each button calls the real backend. Results are the actual API responses, and quotas and queues are read from PostgreSQL.
        </p>
      </header>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card className="space-y-4">
            <h2 className="text-base font-semibold">A · Lead testing</h2>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" disabled={!!busy} onClick={() => run("lead1", "Generate one test lead", () => post("/api/test-tools/generate-lead"), (d: Json) => `Lead ${d.allocationStatus === "ASSIGNED" ? "assigned to " + d.providers.join(", ") : "pending: " + d.pendingReason}`)}>
                {busy === "lead1" ? "Working…" : "Generate 1 lead"}
              </Button>
              <Button variant="secondary" disabled={!!busy} onClick={() => run("bulk10", "10 simultaneous leads", () => post("/api/test-tools/generate-bulk-leads", { count: 10 }), (d: Json) => `${d.created} created · ${d.assigned} assigned · ${d.pending} pending · ${d.errors} errors · ${d.durationMs} ms`)}>
                {busy === "bulk10" ? "Working…" : "Generate 10 simultaneous"}
              </Button>
              <Button variant="secondary" disabled={!!busy} onClick={() => run("bulk20", "20 simultaneous leads", () => post("/api/test-tools/generate-bulk-leads", { count: 20 }), (d: Json) => `${d.created} created · ${d.assigned} assigned · ${d.pending} pending · ${d.errors} errors · ${d.durationMs} ms`)}>
                {busy === "bulk20" ? "Working…" : "Generate 20 simultaneous"}
              </Button>
            </div>
          </Card>

          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold">B · Payment and webhook testing</h2>
              <label className="flex items-center gap-2 text-sm">
                <span className="text-muted">Provider</span>
                <Select aria-label="Provider for payment test" value={paymentProvider} onChange={(e) => setPaymentProvider(e.target.value)} className="w-28">
                  {PROVIDER_CODES.map((c) => <option key={c} value={c}>{c}</option>)}
                </Select>
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" disabled={!!busy} onClick={() => run("paySuccess", "Simulate successful payment", () => post("/api/test-tools/simulate-payment", { providerCode: paymentProvider, outcome: "success" }), (d: Json) => `Payment ${d.paymentStatus}, subscription ${d.subscriptionStatus}, quota ${d.quota.used}/${d.quota.limit}`)}>Successful payment</Button>
              <Button variant="secondary" disabled={!!busy} onClick={() => run("payFail", "Simulate failed payment", () => post("/api/test-tools/simulate-payment", { providerCode: paymentProvider, outcome: "failed" }), (d: Json) => `Payment ${d.paymentStatus}, subscription ${d.subscriptionStatus}`)}>Failed payment</Button>
              <Button variant="secondary" disabled={!!busy} onClick={() => run("payDup", "Duplicate webhook event", () => post("/api/test-tools/simulate-payment", { providerCode: paymentProvider, outcome: "success", duplicate: true }), (d: Json) => d.steps.map((s: Step) => `${s.step}: ${s.outcome ?? s.error}`).join(" · "))}>Duplicate webhook</Button>
              <Button variant="secondary" disabled={!!busy} onClick={() => run("paySig", "Invalid webhook signature", () => post("/api/test-tools/simulate-payment", { providerCode: paymentProvider, outcome: "success", invalidSignature: true }), (d: Json) => d.steps.map((s: Step) => `${s.step}: ${s.status} (${s.error ?? s.outcome})`).join(" · "))}>Invalid signature</Button>
            </div>
            <p className="text-xs text-muted">Payments are created as PENDING. Only a verified success webhook activates the subscription and resets the quota.</p>
          </Card>

          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold">C · Provider quotas and controls</h2>
              <Button variant="ghost" className="px-2 py-1 text-xs" onClick={refreshState}>Refresh</Button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="text-xs text-muted">
                  <tr className="border-b border-border">
                    <th className="py-2 pr-3 font-medium">Provider</th>
                    <th className="py-2 pr-3 font-medium">Services</th>
                    <th className="py-2 pr-3 font-medium">Used / quota</th>
                    <th className="py-2 pr-3 font-medium">Remaining</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 font-medium">Controls</th>
                  </tr>
                </thead>
                <tbody>
                  {providers.map((p) => (
                    <tr key={p.id} className="border-b border-border last:border-0">
                      <td className="py-2 pr-3 font-medium">{p.code}</td>
                      <td className="py-2 pr-3 text-muted">{p.services.map((s) => s.replace("SERVICE_", "S")).join(", ")}</td>
                      <td className="py-2 pr-3">{p.used} / {p.monthlyQuota}</td>
                      <td className="py-2 pr-3">{p.remaining}</td>
                      <td className="py-2 pr-3"><ActiveBadge active={p.active} /></td>
                      <td className="py-2">
                        <div className="flex flex-wrap gap-1.5">
                          <Button variant="secondary" className="px-2 py-1 text-xs" disabled={!!busy} onClick={() => run(`act-${p.code}`, `${p.active ? "Deactivate" : "Activate"} ${p.code}`, () => post("/api/test-tools/provider-status", { providerCode: p.code, active: !p.active }), () => `${p.code} is now ${p.active ? "inactive" : "active"}`)}>
                            {p.active ? "Deactivate" : "Activate"}
                          </Button>
                          <Button variant="secondary" className="px-2 py-1 text-xs" disabled={!!busy} onClick={() => run(`mail-${p.code}`, `Email delivery ${p.emailDeliveryEnabled ? "off" : "on"} for ${p.code}`, () => post("/api/test-tools/provider-status", { providerCode: p.code, emailDeliveryEnabled: !p.emailDeliveryEnabled }), () => `${p.code} email delivery ${p.emailDeliveryEnabled ? "disabled (notifications will fail)" : "enabled"}`)}>
                            {p.emailDeliveryEnabled ? "Simulate email outage" : "Restore email"}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">D · Pending allocations</h2>
              <Button variant="secondary" className="px-2.5 py-1 text-xs" disabled={!!busy} onClick={() => run("retryAlloc", "Retry pending allocations", () => post("/api/test-tools/retry-allocation"), (d: Json) => `${d.attempted} attempted · ${d.assigned} assigned · ${d.stillPending} still pending`)}>
                Retry
              </Button>
            </div>
            {pending.length === 0 ? (
              <EmptyState title="No pending allocations" text="Every lead has its three providers." />
            ) : (
              <ul className="divide-y divide-border">
                {pending.map((p) => (
                  <li key={p.id} className="space-y-1 py-2 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium">{p.customerName}</span>
                      <AllocationBadge status="PENDING_ALLOCATION" />
                    </div>
                    <p className="text-xs text-muted">{p.serviceName} · {p.city}</p>
                    <p className="text-xs text-warning">{p.reason}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">E · Failed notifications</h2>
              <Button variant="secondary" className="px-2.5 py-1 text-xs" disabled={!!busy} onClick={() => run("retryNotif", "Retry failed notifications", () => post("/api/test-tools/retry-notification"), (d: Json) => `${d.attempted} attempted · ${d.sent} sent · ${d.failed} still failing`)}>
                Retry
              </Button>
            </div>
            {failed.length === 0 ? (
              <EmptyState title="No failed notifications" text="Failed provider emails appear here and can be retried." />
            ) : (
              <ul className="divide-y divide-border">
                {failed.map((f) => (
                  <li key={f.notificationId} className="space-y-1 py-2 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{f.providerCode} · {f.serviceCode.replace("SERVICE_", "Service ")}</span>
                      <NotificationBadge status="FAILED" />
                    </div>
                    <p className="text-xs text-danger">{f.lastError}</p>
                    <p className="text-[11px] text-muted">Attempts: {f.attempts}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="space-y-3">
            <h2 className="text-base font-semibold">Operation results</h2>
            {log.length === 0 ? (
              <p className="text-sm text-muted">Run an operation to see its result here.</p>
            ) : (
              <>
                <p className="text-xs text-muted">
                  {log.filter((l) => l.ok).length} succeeded · {log.filter((l) => !l.ok).length} failed · {nextId - 1} run this session
                </p>
                <ol className="max-h-[480px] space-y-2 overflow-y-auto pr-1">
                  {log.map((entry) => (
                    <li key={entry.id}>
                      <Alert tone={entry.ok ? "success" : "error"}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium">{entry.title}</span>
                          <span className="text-[11px] opacity-80">{entry.at}</span>
                        </div>
                        <p className="mt-1 text-xs">{entry.summary}</p>
                        {entry.detail !== null && entry.detail !== undefined && (
                          <details className="mt-1">
                            <summary className="cursor-pointer text-[11px] opacity-80">Raw response</summary>
                            <pre className="mt-1 max-h-40 overflow-auto rounded bg-black/5 p-2 text-[11px] dark:bg-white/5">{JSON.stringify(entry.detail, null, 2)}</pre>
                          </details>
                        )}
                      </Alert>
                    </li>
                  ))}
                </ol>
              </>
            )}
          </Card>
        </div>
      </div>
      {busy && <Alert tone="info">Running {busy}…</Alert>}
    </div>
  );
}
