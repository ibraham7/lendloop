import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

import { CATEGORIES, CONDITIONS } from "./lib/constants";

export { CATEGORIES, CONDITIONS };

export const category = v.union(...CATEGORIES.map((c) => v.literal(c)));
export const condition = v.union(...CONDITIONS.map((c) => v.literal(c)));

export const loanStatus = v.union(
  v.literal("pending"),
  v.literal("approved"),
  v.literal("declined"),
  v.literal("cancelled"),
  v.literal("returned"),
);

export const automationKind = v.union(
  v.literal("request_notification"),
  v.literal("overdue_reminder"),
);

export default defineSchema({
  users: defineTable({
    // Clerk subject ("user_..."), taken from the verified JWT, never from the client.
    tokenIdentifier: v.string(),
    name: v.string(),
    email: v.optional(v.string()),
    role: v.union(v.literal("admin"), v.literal("user")),
    trustedLender: v.boolean(),
  }).index("by_token", ["tokenIdentifier"]),

  tools: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    category,
    condition,
    description: v.string(),
  })
    .index("by_owner", ["ownerId"])
    .index("by_category", ["category"]),

  loans: defineTable({
    toolId: v.id("tools"),
    // Snapshot so loan history stays readable after a listing is removed.
    toolName: v.string(),
    ownerId: v.id("users"),
    borrowerId: v.id("users"),
    // Calendar dates as YYYY-MM-DD (inclusive), compared as strings.
    startDate: v.string(),
    endDate: v.string(),
    status: loanStatus,
    decidedAt: v.optional(v.number()),
    returnedAt: v.optional(v.number()),
  })
    .index("by_tool_status", ["toolId", "status"])
    .index("by_borrower", ["borrowerId"])
    .index("by_owner", ["ownerId"])
    .index("by_status_end", ["status", "endDate"]),

  // Transactional outbox for Convex -> n8n webhooks. One row per event; the
  // row id is the event id n8n uses for idempotency.
  outbox: defineTable({
    loanId: v.id("loans"),
    event: v.string(),
    attempts: v.number(),
    state: v.union(v.literal("queued"), v.literal("delivered"), v.literal("failed")),
    lastError: v.optional(v.string()),
  })
    .index("by_state", ["state"])
    .index("by_loan", ["loanId"]),

  // What the automations did, written back by n8n. `key` is the idempotency
  // key: a retry with the same key updates the row instead of adding one.
  automationEvents: defineTable({
    key: v.string(),
    loanId: v.id("loans"),
    kind: automationKind,
    status: v.union(v.literal("sent"), v.literal("failed")),
    detail: v.optional(v.string()),
    at: v.number(),
  })
    .index("by_key", ["key"])
    .index("by_loan", ["loanId"]),
});
