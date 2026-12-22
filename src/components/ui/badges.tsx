import { ReactNode } from "react";

/** Compact rounded pill. Colours come from theme tokens defined in globals.css. */
function Pill({ bg, text, children }: { bg: string; text: string; children: ReactNode }) {
  return (
    <span
      className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap"
      style={{ backgroundColor: `var(${bg})`, color: `var(${text})` }}
    >
      {children}
    </span>
  );
}

// Business lead status (exact colours from the design brief)
const BUSINESS = {
  QUALIFIED: { label: "Qualified", bg: "--status-qualified-bg", text: "--status-qualified-text" },
  NEW: { label: "New", bg: "--status-new-bg", text: "--status-new-text" },
  CONVERTED: { label: "Converted", bg: "--status-converted-bg", text: "--status-converted-text" },
} as const;

export function LeadStatusBadge({ status }: { status: keyof typeof BUSINESS }) {
  const s = BUSINESS[status] ?? BUSINESS.NEW;
  return <Pill bg={s.bg} text={s.text}>{s.label}</Pill>;
}

// Technical allocation states (distinct from business statuses)
export function AllocationBadge({ status }: { status: "ASSIGNED" | "PENDING_ALLOCATION" }) {
  return status === "ASSIGNED" ? (
    <Pill bg="--tech-assigned-bg" text="--tech-assigned-text">Assigned</Pill>
  ) : (
    <Pill bg="--tech-pending-bg" text="--tech-pending-text">Pending Allocation</Pill>
  );
}

export function NotificationBadge({ status }: { status: "PENDING" | "SENT" | "FAILED" }) {
  if (status === "SENT") return <Pill bg="--tech-sent-bg" text="--tech-sent-text">Notified</Pill>;
  if (status === "FAILED") return <Pill bg="--tech-failed-bg" text="--tech-failed-text">Notification Failed</Pill>;
  return <Pill bg="--tech-sent-bg" text="--tech-sent-text">Notification Pending</Pill>;
}

export function ActiveBadge({ active }: { active: boolean }) {
  return active ? (
    <Pill bg="--tech-assigned-bg" text="--tech-assigned-text">Active</Pill>
  ) : (
    <Pill bg="--tech-failed-bg" text="--tech-failed-text">Inactive</Pill>
  );
}
