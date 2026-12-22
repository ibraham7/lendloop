import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { internalMutation, internalQuery } from "./_generated/server";
import { automationKind } from "./schema";
import { todayUtc } from "./lib/access";

/** Which user each event is for. Owners hear about new/cancelled requests; borrowers about decisions. */
const RECIPIENT: Record<string, "owner" | "borrower"> = {
  "request.created": "owner",
  "request.cancelled": "owner",
  "request.approved": "borrower",
  "request.declined": "borrower",
  "loan.returned": "borrower",
  "listing.removed": "borrower",
};

/**
 * Builds the webhook body for one outbox row. Data minimization: only what the
 * notification needs (recipient first name + email, tool name, dates). No ids
 * of other users, no descriptions, no owner contact details for borrowers.
 */
export const payloadFor = internalQuery({
  args: { outboxId: v.id("outbox") },
  handler: async (ctx, { outboxId }) => {
    const row = await ctx.db.get(outboxId);
    if (!row || row.state !== "queued") return null;
    const loan = await ctx.db.get(row.loanId);
    if (!loan) return null;
    const who = RECIPIENT[row.event] ?? "borrower";
    const recipient = await ctx.db.get(who === "owner" ? loan.ownerId : loan.borrowerId);
    if (!recipient) return null;
    return {
      eventId: row._id as string,
      event: row.event,
      loanId: loan._id as string,
      recipient: { role: who, firstName: recipient.name, email: recipient.email ?? null },
      tool: { name: loan.toolName },
      startDate: loan.startDate,
      endDate: loan.endDate,
      status: loan.status,
    };
  },
});

export const markDelivery = internalMutation({
  args: { outboxId: v.id("outbox"), ok: v.boolean(), error: v.optional(v.string()), final: v.boolean() },
  handler: async (ctx, { outboxId, ok, error, final }) => {
    const row = await ctx.db.get(outboxId);
    if (!row) return 0;
    const attempts = row.attempts + 1;
    await ctx.db.patch(outboxId, {
      attempts,
      state: ok ? "delivered" : final ? "failed" : "queued",
      lastError: ok ? undefined : error?.slice(0, 300),
    });
    return attempts;
  },
});

export const giveUp = internalMutation({
  args: { outboxId: v.id("outbox"), error: v.string() },
  handler: async (ctx, { outboxId, error }) => {
    await ctx.db.patch(outboxId, { state: "failed", lastError: error.slice(0, 300) });
  },
});

const reminderKey =(loanId: Id<"loans">, day: string) => `overdue_reminder:${loanId}:${day}`;

/**
 * Approved, unreturned loans whose end date has passed and that have not had a
 * successful reminder today. Returning the idempotency key lets n8n echo it back.
 */
export const overdueLoans = internalQuery({
  args: {},
  handler: async (ctx) => {
    const today = todayUtc();
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_status_end", (q) => q.eq("status", "approved").lt("endDate", today))
      .collect();
    const rows = [];
    for (const loan of loans) {
      const key = reminderKey(loan._id, today);
      const done = await ctx.db.query("automationEvents").withIndex("by_key", (q) => q.eq("key", key)).unique();
      if (done?.status === "sent") continue;
      const borrower = await ctx.db.get(loan.borrowerId);
      if (!borrower) continue;
      rows.push({
        loanId: loan._id as string,
        reminderKey: key,
        borrower: { firstName: borrower.name, email: borrower.email ?? null },
        tool: { name: loan.toolName },
        endDate: loan.endDate,
        daysOverdue: Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${loan.endDate}T00:00:00Z`)) / 86_400_000),
      });
    }
    return rows;
  },
});

/**
 * Idempotent write-back from n8n. The same key always maps to one row: a retry
 * updates it (a later "sent" wins over "failed") instead of inserting a duplicate.
 */
export const recordEvent = internalMutation({
  args: {
    key: v.string(),
    loanId: v.string(),
    kind: automationKind,
    status: v.union(v.literal("sent"), v.literal("failed")),
    detail: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const loanId = ctx.db.normalizeId("loans", args.loanId);
    if (!loanId || !(await ctx.db.get(loanId))) return { ok: false as const, error: "unknown loan" };
    if (args.key.length > 200 || !args.key.startsWith(`${args.kind}:${loanId}:`)) {
      return { ok: false as const, error: "key does not match loan and kind" };
    }
    const detail = args.detail?.slice(0, 200);
    const existing = await ctx.db.query("automationEvents").withIndex("by_key", (q) => q.eq("key", args.key)).unique();
    if (existing) {
      if (existing.status !== "sent") {
        await ctx.db.patch(existing._id, { status: args.status, detail, at: Date.now() });
      }
      return { ok: true as const, duplicate: true };
    }
    await ctx.db.insert("automationEvents", {
      key: args.key,
      loanId,
      kind: args.kind,
      status: args.status,
      detail,
      at: Date.now(),
    });
    return { ok: true as const, duplicate: false };
  },
});
