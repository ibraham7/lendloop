"use client";

import { useMutation, useQuery } from "convex/react";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import type { Doc } from "@convex/_generated/dataModel";
import { api } from "@convex/_generated/api";
import { Badge, Button, Card, Empty, ErrorText, Field, inputClass, Loading, PageTitle } from "@/components/ui";
import {
  CATEGORIES,
  CATEGORY_ICON,
  CATEGORY_LABEL,
  CONDITIONS,
  CONDITION_LABEL,
  errorMessage,
  type Category,
  type Condition,
} from "@/lib/labels";

export default function ListingsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Listings />
    </Suspense>
  );
}

function Listings() {
  const tools = useQuery(api.tools.mine);
  const remove = useMutation(api.tools.remove);
  const params = useSearchParams();
  const [editing, setEditing] = useState<Doc<"tools"> | "new" | null>(params.get("new") ? "new" : null);
  const [error, setError] = useState<string | null>(null);

  async function onDelete(t: Doc<"tools">) {
    if (!confirm(`Delete “${t.name}”? Open requests for it will be cancelled.`)) return;
    setError(null);
    try {
      await remove({ toolId: t._id });
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <>
      <PageTitle
        title="My listings"
        hint="Tools you lend to the neighborhood."
        action={editing === null && <Button onClick={() => setEditing("new")}>+ Lend a tool</Button>}
      />
      {editing !== null && (
        <ToolForm tool={editing === "new" ? undefined : editing} onDone={() => setEditing(null)} />
      )}
      <ErrorText message={error} />
      {tools === undefined ? (
        <Loading />
      ) : tools.length === 0 ? (
        editing === null && <Empty>You haven&apos;t listed anything yet.</Empty>
      ) : (
        <ul className="mt-4 space-y-3">
          {tools.map((t) => (
            <li key={t._id}>
              <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="font-medium">
                      {CATEGORY_ICON[t.category]} {t.name}
                    </p>
                    {t.status === "available" ? <Badge tone="green">Available</Badge> : <Badge tone="amber">On loan</Badge>}
                  </div>
                  <p className="text-sm text-stone-500">
                    {CATEGORY_LABEL[t.category]} · {CONDITION_LABEL[t.condition]}
                    {t.description && ` · ${t.description}`}
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button variant="secondary" onClick={() => setEditing(t)}>
                    Edit
                  </Button>
                  <Button variant="danger" onClick={() => onDelete(t)}>
                    Delete
                  </Button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function ToolForm({ tool, onDone }: { tool?: Doc<"tools">; onDone: () => void }) {
  const create = useMutation(api.tools.create);
  const update = useMutation(api.tools.update);
  const [name, setName] = useState(tool?.name ?? "");
  const [category, setCategory] = useState<Category>(tool?.category ?? "power_tools");
  const [condition, setCondition] = useState<Condition>(tool?.condition ?? "good");
  const [description, setDescription] = useState(tool?.description ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const fields = { name, category, condition, description };
      if (tool) await update({ toolId: tool._id, ...fields });
      else await create(fields);
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="mb-6 p-5">
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <h2 className="text-lg font-semibold sm:col-span-2">{tool ? "Edit listing" : "Lend a tool"}</h2>
        <Field label="Name">
          <input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Cordless drill" className={inputClass} />
        </Field>
        <Field label="Category">
          <select value={category} onChange={(e) => setCategory(e.target.value as Category)} className={inputClass}>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABEL[c]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Condition">
          <select value={condition} onChange={(e) => setCondition(e.target.value as Condition)} className={inputClass}>
            {CONDITIONS.map((c) => (
              <option key={c} value={c}>
                {CONDITION_LABEL[c]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Short description">
          <input maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Two batteries, bits included" className={inputClass} />
        </Field>
        <div className="flex items-center justify-between gap-3 sm:col-span-2">
          <ErrorText message={error} />
          <div className="ml-auto flex gap-2">
            <Button type="button" variant="ghost" onClick={onDone}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Saving…" : tool ? "Save" : "List tool"}
            </Button>
          </div>
        </div>
      </form>
    </Card>
  );
}
