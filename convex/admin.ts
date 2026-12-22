import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { notFound, requireAdmin } from "./lib/access";

/** Admin: people who list tools, to grant the "Trusted Lender" badge. */
export const lenders = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const users = await ctx.db.query("users").collect();
    const rows = [];
    for (const u of users) {
      const listings = await ctx.db.query("tools").withIndex("by_owner", (q) => q.eq("ownerId", u._id)).collect();
      rows.push({
        _id: u._id,
        name: u.name,
        email: u.email ?? "",
        role: u.role,
        trustedLender: u.trustedLender,
        listings: listings.length,
      });
    }
    return rows.sort((a, b) => b.listings - a.listings);
  },
});

export const setTrustedLender = mutation({
  args: { userId: v.id("users"), trusted: v.boolean() },
  handler: async (ctx, { userId, trusted }) => {
    await requireAdmin(ctx);
    const user = await ctx.db.get(userId);
    if (!user) notFound("User");
    await ctx.db.patch(userId, { trustedLender: trusted });
  },
});

/** Admin: webhook deliveries that gave up, so failures are never silent. */
export const failedDeliveries = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const rows = await ctx.db.query("outbox").withIndex("by_state", (q) => q.eq("state", "failed")).order("desc").take(50);
    return rows.map((r) => ({
      _id: r._id,
      event: r.event,
      attempts: r.attempts,
      lastError: r.lastError ?? "",
      at: r._creationTime,
    }));
  },
});
