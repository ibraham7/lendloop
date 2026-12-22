"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import type { Id } from "@convex/_generated/dataModel";
import { api } from "@convex/_generated/api";
import { LoanCard } from "@/components/LoanCard";
import { Button, Empty, ErrorText, Loading, PageTitle } from "@/components/ui";
import { errorMessage } from "@/lib/labels";

export default function IncomingPage() {
  const loans = useQuery(api.loans.incoming);
  const decide = useMutation(api.loans.decide);
  const markReturned = useMutation(api.loans.markReturned);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<Id<"loans"> | null>(null);

  async function run(id: Id<"loans">, fn: () => Promise<unknown>) {
    setBusy(id);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  const open = loans?.filter((l) => l.status === "pending" || l.status === "approved") ?? [];
  const past = loans?.filter((l) => l.status !== "pending" && l.status !== "approved") ?? [];

  return (
    <>
      <PageTitle title="Incoming requests" hint="Neighbors asking to borrow your tools." />
      <ErrorText message={error} />
      {loans === undefined ? (
        <Loading />
      ) : loans.length === 0 ? (
        <Empty>No one has asked to borrow your tools yet.</Empty>
      ) : (
        <div className="space-y-8">
          <ul className="space-y-3">
            {open.length === 0 && <Empty>Nothing waiting on you.</Empty>}
            {open.map((l) => (
              <li key={l._id}>
                <LoanCard
                  loan={l}
                  who={`requested by ${l.borrowerName}`}
                  actions={
                    l.status === "pending" ? (
                      <>
                        <Button variant="secondary" disabled={busy === l._id} onClick={() => run(l._id, () => decide({ loanId: l._id, approve: false }))}>
                          Decline
                        </Button>
                        <Button disabled={busy === l._id} onClick={() => run(l._id, () => decide({ loanId: l._id, approve: true }))}>
                          Approve
                        </Button>
                      </>
                    ) : (
                      <Button variant="secondary" disabled={busy === l._id} onClick={() => run(l._id, () => markReturned({ loanId: l._id }))}>
                        Mark returned
                      </Button>
                    )
                  }
                />
              </li>
            ))}
          </ul>
          {past.length > 0 && (
            <section>
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-stone-400">History</h2>
              <ul className="space-y-3">
                {past.map((l) => (
                  <li key={l._id}>
                    <LoanCard loan={l} who={`requested by ${l.borrowerName}`} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </>
  );
}
