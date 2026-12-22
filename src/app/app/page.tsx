"use client";

import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { useState } from "react";
import type { Id } from "@convex/_generated/dataModel";
import { api } from "@convex/_generated/api";
import { Badge, Button, Card, Empty, ErrorText, Field, inputClass, Loading, PageTitle } from "@/components/ui";
import {
  CATEGORIES,
  CATEGORY_ICON,
  CATEGORY_LABEL,
  CONDITION_LABEL,
  errorMessage,
  todayLocal,
  type Category,
} from "@/lib/labels";

export default function BrowsePage() {
  const [category, setCategory] = useState<Category | undefined>();
  const tools = useQuery(api.tools.list, { category });
  const [borrowing, setBorrowing] = useState<{ id: Id<"tools">; name: string } | null>(null);

  return (
    <>
      <PageTitle
        title="Browse tools"
        hint="Everything your neighbors are lending."
        action={
          <Link href="/app/listings?new=1">
            <Button>+ Lend a tool</Button>
          </Link>
        }
      />

      <div className="mb-5 flex flex-wrap gap-2">
        <Chip active={!category} onClick={() => setCategory(undefined)}>
          All
        </Chip>
        {CATEGORIES.map((c) => (
          <Chip key={c} active={category === c} onClick={() => setCategory(c)}>
            {CATEGORY_ICON[c]} {CATEGORY_LABEL[c]}
          </Chip>
        ))}
      </div>

      {tools === undefined ? (
        <Loading />
      ) : tools.length === 0 ? (
        <Empty>No tools in this category yet.</Empty>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tools.map((t) => (
            <li key={t._id}>
              <Card className="flex h-full flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium">
                      {CATEGORY_ICON[t.category]} {t.name}
                    </p>
                    <p className="text-xs text-stone-500">
                      {CATEGORY_LABEL[t.category]} · {CONDITION_LABEL[t.condition]}
                    </p>
                  </div>
                  {t.status === "available" ? <Badge tone="green">Available</Badge> : <Badge tone="amber">On loan</Badge>}
                </div>
                {t.description && <p className="line-clamp-3 text-sm text-stone-600">{t.description}</p>}
                <div className="mt-auto flex items-center justify-between pt-2 text-sm">
                  <span className="text-stone-500">
                    {t.isMine ? "Your listing" : `Lent by ${t.ownerName}`}
                    {t.ownerTrusted && !t.isMine && <span className="ml-1 text-emerald-600" title="Trusted Lender">★</span>}
                  </span>
                  {!t.isMine && (
                    <Button
                      variant="secondary"
                      disabled={t.status !== "available"}
                      onClick={() => setBorrowing({ id: t._id, name: t.name })}
                    >
                      Request
                    </Button>
                  )}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      {borrowing && <BorrowDialog tool={borrowing} onClose={() => setBorrowing(null)} />}
    </>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`rounded-full px-3 py-1 text-sm ring-1 ring-inset transition ${
        active ? "bg-emerald-600 text-white ring-emerald-600" : "bg-white text-stone-600 ring-stone-200 hover:bg-stone-100"
      }`}
    >
      {children}
    </button>
  );
}

function BorrowDialog({ tool, onClose }: { tool: { id: Id<"tools">; name: string }; onClose: () => void }) {
  const request = useMutation(api.loans.request);
  const today = todayLocal();
  const [startDate, setStart] = useState(today);
  const [endDate, setEnd] = useState(today);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await request({ toolId: tool.id, startDate, endDate });
      setDone(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/30 p-4" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-sm">
        <Card className="space-y-4 p-6">
          {done ? (
            <>
              <h2 className="text-lg font-semibold">Request sent ✓</h2>
              <p className="text-sm text-stone-600">
                The owner of <b>{tool.name}</b> will be notified. You can follow it under “My requests”.
              </p>
              <div className="flex justify-end gap-2">
                <Link href="/app/requests">
                  <Button variant="secondary">My requests</Button>
                </Link>
                <Button onClick={onClose}>Done</Button>
              </div>
            </>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              <h2 className="text-lg font-semibold">Borrow {tool.name}</h2>
              <div className="grid grid-cols-2 gap-3">
                <Field label="From">
                  <input type="date" required min={today} value={startDate} onChange={(e) => setStart(e.target.value)} className={inputClass} />
                </Field>
                <Field label="Until">
                  <input type="date" required min={startDate} value={endDate} onChange={(e) => setEnd(e.target.value)} className={inputClass} />
                </Field>
              </div>
              <ErrorText message={error} />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" onClick={onClose}>
                  Cancel
                </Button>
                <Button type="submit" disabled={busy}>
                  {busy ? "Sending…" : "Send request"}
                </Button>
              </div>
            </form>
          )}
        </Card>
      </div>
    </div>
  );
}
