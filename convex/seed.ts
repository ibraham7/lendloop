import { internalMutation } from "./_generated/server";
import { todayUtc } from "./lib/access";

const daysFromToday = (n: number) => todayUtc(Date.now() + n * 86_400_000);

/**
 * Demo data for local review, including one overdue loan so the reminder
 * workflow has something to do. Internal: run it from the CLI only.
 *   npx convex run seed:demo
 */
export const demo = internalMutation({
  args: {},
  handler: async (ctx) => {
    const existing = await ctx.db
      .query("users")
      .withIndex("by_token", (q) => q.eq("tokenIdentifier", "seed|maya"))
      .unique();
    if (existing) return "already seeded";

    const maya = await ctx.db.insert("users", {
      tokenIdentifier: "seed|maya",
      name: "Maya",
      email: "maya@example.com",
      role: "user",
      trustedLender: true,
    });
    const sam = await ctx.db.insert("users", {
      tokenIdentifier: "seed|sam",
      name: "Sam",
      email: "sam@example.com",
      role: "user",
      trustedLender: false,
    });

    const tools = [
      { name: "Hedge trimmer", category: "garden", condition: "good", description: "Electric, 50 cm blade." },
      { name: "Stand mixer", category: "kitchen", condition: "new", description: "With dough hook and whisk." },
      { name: "Pressure washer", category: "cleaning", condition: "fair", description: "Great for patios." },
      { name: "Circular saw", category: "power_tools", condition: "good", description: "Blade guard, spare blade." },
      { name: "Socket set", category: "hand_tools", condition: "worn", description: "Metric, 40 pieces." },
    ] as const;
    const ids = [];
    for (const t of tools) ids.push(await ctx.db.insert("tools", { ownerId: maya, ...t }));

    // Sam borrowed the circular saw and is three days late.
    await ctx.db.insert("loans", {
      toolId: ids[3],
      toolName: "Circular saw",
      ownerId: maya,
      borrowerId: sam,
      startDate: daysFromToday(-8),
      endDate: daysFromToday(-3),
      status: "approved",
      decidedAt: Date.now() - 9 * 86_400_000,
    });
    return "seeded";
  },
});
