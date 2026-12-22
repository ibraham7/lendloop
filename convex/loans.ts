import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import {
  assertDate,
  forbidden,
  invalid,
  notFound,
  requireAdmin,
  requireUser,
  todayUtc,
} from "./lib/access";

export const MAX_LOAN_DAYS = 30;

export type LoanEvent =
  | "request.created"
  | "request.approved"
  | "request.declined"
  | "request.cancelled"
  | "loan.returned"
  | "listing.removed";

/**
 * Transactional outbox: the row is written in the same transaction as the state
 * change, then an action delivers it to n8n (with retries). If the mutation
 * fails, no notification is sent; if delivery fails, the row stays visible.
 */
export async function enqueue(ctx: MutationCtx, loanId: Id<"loans">, event: LoanEvent) {
  const outboxId = await ctx.db.insert("outbox", { loanId, event, attempts: 0, state: "queued" });
  await ctx.scheduler.runAfter(0, internal.notify.deliver, { outboxId });
}

/** Used when a listing is removed: open requests are cancelled, not orphaned. */
export async function cancelOpenRequests(ctx: MutationCtx, toolId: Id<"tools">) {
  for (const status of ["pending", "approved"] as const) {
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", status))
      .collect();
    for (const loan of loans) {
      await ctx.db.patch(loan._id, { status: "cancelled", decidedAt: Date.now() });
      await enqueue(ctx, loan._id, "listing.removed");
    }
  }
}

function daysBetween(a: string, b: string) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

export const request = mutation({
  args: { toolId: v.id("tools"), startDate: v.string(), endDate: v.string() },
  handler: async (ctx, { toolId, startDate, endDate }) => {
    const me = await requireUser(ctx);
    const tool = await ctx.db.get(toolId);
    if (!tool) notFound("Tool");
    if (tool.ownerId === me._id) invalid("You can't borrow your own tool.");

    assertDate(startDate, "Start date");
    assertDate(endDate, "End date");
    if (startDate < todayUtc()) invalid("Start date can't be in the past.");
    if (endDate < startDate) invalid("End date must be on or after the start date.");
    if (daysBetween(startDate, endDate) + 1 > MAX_LOAN_DAYS) invalid(`Loans are limited to ${MAX_LOAN_DAYS} days.`);

    const mine = await ctx.db.query("loans").withIndex("by_borrower", (q) => q.eq("borrowerId", me._id)).collect();
    if (mine.some((l) => l.toolId === toolId && l.status === "pending")) {
      invalid("You already have a pending request for this tool.");
    }

    const loanId = await ctx.db.insert("loans", {
      toolId,
      toolName: tool.name,
      ownerId: tool.ownerId,
      borrowerId: me._id,
      startDate,
      endDate,
      status: "pending",
    });
    await enqueue(ctx, loanId, "request.created");
    return loanId;
  },
});

/** Borrower withdraws their own pending request. */
export const cancel = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const me = await requireUser(ctx);
    const loan = await ctx.db.get(loanId);
    if (!loan) notFound("Request");
    if (loan.borrowerId !== me._id) forbidden("You can only cancel your own requests.");
    if (loan.status !== "pending") invalid("Only pending requests can be cancelled.");
    await ctx.db.patch(loanId, { status: "cancelled", decidedAt: Date.now() });
    await enqueue(ctx, loanId, "request.cancelled");
  },
});

/** Owner approves or declines a request on their own tool. */
export const decide = mutation({
  args: { loanId: v.id("loans"), approve: v.boolean() },
  handler: async (ctx, { loanId, approve }) => {
    const me = await requireUser(ctx);
    const loan = await ctx.db.get(loanId);
    if (!loan) notFound("Request");
    if (loan.ownerId !== me._id) forbidden("You can only decide on requests for your own tools.");
    if (loan.status !== "pending") invalid("This request was already handled.");

    if (approve) {
      if (loan.endDate < todayUtc()) invalid("This request's dates have passed.");
      const onLoan = await ctx.db
        .query("loans")
        .withIndex("by_tool_status", (q) => q.eq("toolId", loan.toolId).eq("status", "approved"))
        .first();
      if (onLoan) invalid("This tool is already on loan. Mark it returned before approving another request.");
    }

    await ctx.db.patch(loanId, { status: approve ? "approved" : "declined", decidedAt: Date.now() });
    await enqueue(ctx, loanId, approve ? "request.approved" : "request.declined");
  },
});

/** The lender confirms the tool came back (admins may too, for support cases). */
export const markReturned = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const me = await requireUser(ctx);
    const loan = await ctx.db.get(loanId);
    if (!loan) notFound("Loan");
    if (loan.ownerId !== me._id && me.role !== "admin") forbidden("Only the lender can mark a loan returned.");
    if (loan.status !== "approved") invalid("Only active loans can be marked returned.");
    await ctx.db.patch(loanId, { status: "returned", returnedAt: Date.now() });
    await enqueue(ctx, loanId, "loan.returned");
  },
});

/** Shapes a loan for the UI: other party's first name only, plus automation activity. */
async function present(ctx: QueryCtx, loan: Doc<"loans">, viewer: "borrower" | "owner" | "admin") {
  const [owner, borrower] = await Promise.all([ctx.db.get(loan.ownerId), ctx.db.get(loan.borrowerId)]);
  const events = await ctx.db
    .query("automationEvents")
    .withIndex("by_loan", (q) => q.eq("loanId", loan._id))
    .order("desc")
    .take(5);
  const outbox = await ctx.db
    .query("outbox")
    .withIndex("by_loan", (q) => q.eq("loanId", loan._id))
    .order("desc")
    .take(5);
  return {
    _id: loan._id,
    _creationTime: loan._creationTime,
    toolName: loan.toolName,
    startDate: loan.startDate,
    endDate: loan.endDate,
    status: loan.status,
    overdue: loan.status === "approved" && loan.endDate < todayUtc(),
    returnedAt: loan.returnedAt,
    ownerName: viewer === "owner" ? "You" : (owner?.name ?? "Neighbor"),
    ownerTrusted: owner?.trustedLender ?? false,
    borrowerName: viewer === "borrower" ? "You" : (borrower?.name ?? "Neighbor"),
    activity: events.map((e) => ({ kind: e.kind, status: e.status, at: e.at })),
    deliveries: outbox.map((o) => ({ event: o.event, state: o.state, attempts: o.attempts })),
  };
}

export const myRequests = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireUser(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", me._id))
      .order("desc")
      .collect();
    return Promise.all(loans.map((l) => present(ctx, l, "borrower")));
  },
});

export const incoming = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireUser(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_owner", (q) => q.eq("ownerId", me._id))
      .order("desc")
      .collect();
    return Promise.all(loans.map((l) => present(ctx, l, "owner")));
  },
});

/** Admin: every loan. */
export const all = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const loans = await ctx.db.query("loans").order("desc").take(500);
    return Promise.all(loans.map((l) => present(ctx, l, "admin")));
  },
});
