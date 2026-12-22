import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { category, condition } from "./schema";
import { cleanText, forbidden, notFound, requireUser } from "./lib/access";
import { cancelOpenRequests } from "./loans";

/** "on_loan" while an approved loan has not been returned. */
async function availability(ctx: QueryCtx, toolId: Id<"tools">) {
  const active = await ctx.db
    .query("loans")
    .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", "approved"))
    .first();
  return active ? ("on_loan" as const) : ("available" as const);
}

/**
 * Public, unauthenticated: name and category only. No ids, owners, descriptions
 * or dates leave the server for signed-out visitors.
 */
export const publicList = query({
  args: {},
  handler: async (ctx) => {
    const tools = await ctx.db.query("tools").order("desc").take(200);
    const rows = [];
    for (const t of tools) {
      if ((await availability(ctx, t._id)) === "available") {
        rows.push({ name: t.name, category: t.category });
      }
    }
    return rows;
  },
});

/** Signed-in browse view: every tool with availability, optionally by category. */
export const list = query({
  args: { category: v.optional(category) },
  handler: async (ctx, args) => {
    const me = await requireUser(ctx);
    const tools = args.category
      ? await ctx.db.query("tools").withIndex("by_category", (q) => q.eq("category", args.category!)).collect()
      : await ctx.db.query("tools").order("desc").collect();

    return Promise.all(
      tools.map(async (t) => {
        const owner = await ctx.db.get(t.ownerId);
        return {
          _id: t._id,
          name: t.name,
          category: t.category,
          condition: t.condition,
          description: t.description,
          status: await availability(ctx, t._id),
          isMine: t.ownerId === me._id,
          // First name and the trust badge only; owner email is never exposed.
          ownerName: owner?.name ?? "Neighbor",
          ownerTrusted: owner?.trustedLender ?? false,
        };
      }),
    );
  },
});

export const mine = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireUser(ctx);
    const tools = await ctx.db.query("tools").withIndex("by_owner", (q) => q.eq("ownerId", me._id)).collect();
    return Promise.all(tools.map(async (t) => ({ ...t, status: await availability(ctx, t._id) })));
  },
});

const toolFields = {
  name: v.string(),
  category,
  condition,
  description: v.string(),
};

function cleanTool(args: { name: string; description: string }) {
  return {
    name: cleanText(args.name, "Name", 80, 2),
    description: cleanText(args.description, "Description", 500, 0),
  };
}

export const create = mutation({
  args: toolFields,
  handler: async (ctx, args) => {
    const me = await requireUser(ctx);
    return await ctx.db.insert("tools", {
      ownerId: me._id,
      category: args.category,
      condition: args.condition,
      ...cleanTool(args),
    });
  },
});

export const update = mutation({
  args: { toolId: v.id("tools"), ...toolFields },
  handler: async (ctx, { toolId, ...args }) => {
    const me = await requireUser(ctx);
    const tool = await ctx.db.get(toolId);
    if (!tool) notFound("Tool");
    if (tool.ownerId !== me._id) forbidden("You can only edit your own listings.");
    await ctx.db.patch(toolId, { category: args.category, condition: args.condition, ...cleanTool(args) });
  },
});

/** Owners delete their own listing; admins can remove any listing (moderation). */
export const remove = mutation({
  args: { toolId: v.id("tools") },
  handler: async (ctx, { toolId }) => {
    const me = await requireUser(ctx);
    const tool = await ctx.db.get(toolId);
    if (!tool) notFound("Tool");
    const isOwner = tool.ownerId === me._id;
    if (!isOwner && me.role !== "admin") forbidden("You can only delete your own listings.");

    const onLoan = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", "approved"))
      .first();
    if (onLoan && isOwner && me.role !== "admin") {
      forbidden(`This tool is on loan until ${onLoan.endDate}. Mark it returned first.`);
    }
    await cancelOpenRequests(ctx, toolId);
    await ctx.db.delete(toolId);
  },
});
