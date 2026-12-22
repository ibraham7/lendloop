"use client";

import type { FunctionReturnType } from "convex/server";
import type { ReactNode } from "react";
import type { api } from "@convex/_generated/api";
import { Badge, Card } from "@/components/ui";
import { formatRange, timeAgo } from "@/lib/labels";

export type Loan = FunctionReturnType<typeof api.loans.myRequests>[number];

const STATUS: Record<Loan["status"], { label: string; tone: "green" | "amber" | "red" | "stone" | "blue" }> = {
  pending: { label: "Pending", tone: "amber" },
  approved: { label: "On loan", tone: "green" },
  declined: { label: "Declined", tone: "red" },
  cancelled: { label: "Cancelled", tone: "stone" },
  returned: { label: "Returned", tone: "blue" },
};

const EVENT_LABEL: Record<string, string> = {
  "request.created": "Request notification",
  "request.approved": "Approval notification",
  "request.declined": "Decline notification",
  "request.cancelled": "Cancellation notification",
  "loan.returned": "Return notification",
  "listing.removed": "Listing-removed notification",
};

export function LoanCard({ loan, who, actions }: { loan: Loan; who: ReactNode; actions?: ReactNode }) {
  const s = STATUS[loan.status];
  return (
    <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-medium">{loan.toolName}</p>
          <Badge tone={s.tone}>{s.label}</Badge>
          {loan.overdue && <Badge tone="red">Overdue</Badge>}
        </div>
        <p className="text-sm text-stone-500">
          {formatRange(loan.startDate, loan.endDate)} · {who}
        </p>
        <Activity loan={loan} />
      </div>
      {actions && <div className="flex shrink-0 gap-2">{actions}</div>}
    </Card>
  );
}

/** Bonus: recent automation activity for this loan, written back by n8n. */
function Activity({ loan }: { loan: Loan }) {
  const lines: string[] = [];
  for (const a of loan.activity) {
    const what = a.kind === "overdue_reminder" ? "Reminder" : "Notification";
    lines.push(a.status === "sent" ? `${what} sent ${timeAgo(a.at)}` : `${what} failed ${timeAgo(a.at)}`);
  }
  const failed = loan.deliveries.filter((d) => d.state === "failed");
  for (const d of failed) lines.push(`${EVENT_LABEL[d.event] ?? d.event} could not be delivered`);
  if (lines.length === 0) return null;
  return (
    <ul className="space-y-0.5 text-xs text-stone-400">
      {lines.slice(0, 3).map((l, i) => (
        <li key={i}>⚡ {l}</li>
      ))}
    </ul>
  );
}
