"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "@convex/_generated/api";
import { LoanCard } from "@/components/LoanCard";
import { Button, Empty, ErrorText, Loading, PageTitle } from "@/components/ui";
import { errorMessage } from "@/lib/labels";

export default function MyRequestsPage() {
  const loans = useQuery(api.loans.myRequests);
  const cancel = useMutation(api.loans.cancel);
  const [error, setError] = useState<string | null>(null);

  return (
    <>
      <PageTitle title="My requests" hint="Tools you asked to borrow." />
      <ErrorText message={error} />
      {loans === undefined ? (
        <Loading />
      ) : loans.length === 0 ? (
        <Empty>No requests yet. Find something to borrow under Browse.</Empty>
      ) : (
        <ul className="space-y-3">
          {loans.map((l) => (
            <li key={l._id}>
              <LoanCard
                loan={l}
                who={
                  <>
                    from {l.ownerName}
                    {l.ownerTrusted && <span className="ml-1 text-emerald-600" title="Trusted Lender">★</span>}
                  </>
                }
                actions={
                  l.status === "pending" && (
                    <Button
                      variant="ghost"
                      onClick={() => cancel({ loanId: l._id }).catch((e) => setError(errorMessage(e)))}
                    >
                      Cancel request
                    </Button>
                  )
                }
              />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
