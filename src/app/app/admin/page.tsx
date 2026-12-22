"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "@convex/_generated/api";
import { LoanCard } from "@/components/LoanCard";
import { Badge, Button, Card, Empty, ErrorText, Loading, PageTitle } from "@/components/ui";
import { CATEGORY_ICON, errorMessage, timeAgo } from "@/lib/labels";

export default function AdminPage() {
  const me = useQuery(api.users.me);
  if (me === undefined) return <Loading />;
  // The UI hides this page from non-admins; every query below is also rejected by Convex.
  if (me?.role !== "admin") return <Empty>Admins only.</Empty>;
  return <Admin />;
}

function Admin() {
  const [tab, setTab] = useState<"loans" | "listings" | "lenders" | "automation">("loans");
  const [error, setError] = useState<string | null>(null);
  const tabs = [
    ["loans", "All loans"],
    ["listings", "Listings"],
    ["lenders", "Lenders"],
    ["automation", "Automation"],
  ] as const;

  return (
    <>
      <PageTitle title="Admin" hint="Moderate listings, review loans and trust lenders." />
      <div className="mb-5 flex gap-2">
        {tabs.map(([id, label]) => (
          <Button key={id} variant={tab === id ? "primary" : "secondary"} onClick={() => setTab(id)}>
            {label}
          </Button>
        ))}
      </div>
      <ErrorText message={error} />
      {tab === "loans" && <AllLoans />}
      {tab === "listings" && <Listings onError={setError} />}
      {tab === "lenders" && <Lenders onError={setError} />}
      {tab === "automation" && <Automation />}
    </>
  );
}

function AllLoans() {
  const loans = useQuery(api.loans.all);
  if (loans === undefined) return <Loading />;
  if (loans.length === 0) return <Empty>No loans yet.</Empty>;
  return (
    <ul className="space-y-3">
      {loans.map((l) => (
        <li key={l._id}>
          <LoanCard loan={l} who={`${l.borrowerName} from ${l.ownerName}`} />
        </li>
      ))}
    </ul>
  );
}

function Listings({ onError }: { onError: (m: string | null) => void }) {
  const tools = useQuery(api.tools.list, {});
  const remove = useMutation(api.tools.remove);
  if (tools === undefined) return <Loading />;
  if (tools.length === 0) return <Empty>No listings.</Empty>;
  return (
    <ul className="space-y-2">
      {tools.map((t) => (
        <li key={t._id}>
          <Card className="flex items-center justify-between gap-3 py-3">
            <span className="min-w-0 truncate">
              {CATEGORY_ICON[t.category]} <b>{t.name}</b>
              <span className="text-sm text-stone-500"> · {t.ownerName}</span>
            </span>
            <Button
              variant="danger"
              onClick={() => {
                if (!confirm(`Remove “${t.name}”? Its open requests and loans will be cancelled.`)) return;
                onError(null);
                remove({ toolId: t._id }).catch((e) => onError(errorMessage(e)));
              }}
            >
              Remove
            </Button>
          </Card>
        </li>
      ))}
    </ul>
  );
}

function Lenders({ onError }: { onError: (m: string | null) => void }) {
  const users = useQuery(api.admin.lenders);
  const setTrusted = useMutation(api.admin.setTrustedLender);
  if (users === undefined) return <Loading />;
  return (
    <ul className="space-y-2">
      {users.map((u) => (
        <li key={u._id}>
          <Card className="flex items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="font-medium">
                {u.name} {u.role === "admin" && <Badge tone="blue">Admin</Badge>}{" "}
                {u.trustedLender && <Badge tone="green">★ Trusted Lender</Badge>}
              </p>
              <p className="truncate text-sm text-stone-500">
                {u.email} · {u.listings} listing{u.listings === 1 ? "" : "s"}
              </p>
            </div>
            <Button
              variant="secondary"
              onClick={() => setTrusted({ userId: u._id, trusted: !u.trustedLender }).catch((e) => onError(errorMessage(e)))}
            >
              {u.trustedLender ? "Remove trust" : "Mark trusted"}
            </Button>
          </Card>
        </li>
      ))}
    </ul>
  );
}

function Automation() {
  const failed = useQuery(api.admin.failedDeliveries);
  if (failed === undefined) return <Loading />;
  if (failed.length === 0) return <Empty>No failed deliveries. Every webhook reached n8n. ✓</Empty>;
  return (
    <ul className="space-y-2">
      {failed.map((f) => (
        <li key={f._id}>
          <Card className="py-3">
            <p className="font-medium">
              {f.event} <Badge tone="red">failed after {f.attempts} attempts</Badge>
            </p>
            <p className="text-sm text-stone-500">
              {f.lastError} · {timeAgo(f.at)}
            </p>
          </Card>
        </li>
      ))}
    </ul>
  );
}
