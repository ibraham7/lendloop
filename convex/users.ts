import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { currentUser, notFound } from "./lib/access";

/**
 * Creates or refreshes the caller's user row from their verified Clerk token.
 * Role and trust are never taken from the client: new users are plain "user".
 */
export const store = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    const name = (identity.givenName ?? identity.name ?? identity.nickname ?? "Neighbor").slice(0, 60);
    const email = identity.email;

    const existing = await currentUser(ctx);
    if (existing) {
      if (existing.name !== name || existing.email !== email) {
        await ctx.db.patch(existing._id, { name, email });
      }
      return existing._id;
    }
    return await ctx.db.insert("users", {
      tokenIdentifier: identity.tokenIdentifier,
      name,
      email,
      role: "user",
      trustedLender: false,
    });
  },
});

/** The caller's own profile (role decides which views the UI offers; Convex still enforces). */
export const me = query({
  args: {},
  handler: async (ctx) => {
    const user = await currentUser(ctx);
    if (!user) return null;
    return { _id: user._id, name: user.name, role: user.role, trustedLender: user.trustedLender };
  },
});

/**
 * Grant or revoke admin. Internal on purpose: no client can call it. Run it from
 * the Convex dashboard or CLI:
 *   npx convex run users:setRole '{"email":"you@example.com","role":"admin"}'
 */
export const setRole = internalMutation({
  args: { email: v.string(), role: v.union(v.literal("admin"), v.literal("user")) },
  handler: async (ctx, { email, role }) => {
    const users = await ctx.db.query("users").collect();
    const user = users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
    if (!user) notFound("User (sign in once first)");
    await ctx.db.patch(user._id, { role });
    return { userId: user._id, role };
  },
});
