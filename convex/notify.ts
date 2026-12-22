import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { signedHeaders } from "./lib/hmac";

const MAX_ATTEMPTS = 5;
const BASE_DELAY_MS = 5_000; // 5s, 10s, 20s, 40s

/**
 * Delivers one outbox row to the n8n "request notification" webhook, signed with
 * HMAC. Non-2xx and network errors are retried with exponential backoff; after
 * MAX_ATTEMPTS the row is marked "failed" and shows up in the admin view.
 */
export const deliver = internalAction({
  args: { outboxId: v.id("outbox") },
  handler: async (ctx, { outboxId }) => {
    const payload = await ctx.runQuery(internal.automation.payloadFor, { outboxId });
    if (!payload) return;

    const url = process.env.N8N_REQUEST_WEBHOOK_URL;
    const secret = process.env.LENDLOOP_WEBHOOK_SECRET;
    if (!url || !secret) {
      await ctx.runMutation(internal.automation.markDelivery, {
        outboxId,
        ok: false,
        final: true,
        error: "N8N_REQUEST_WEBHOOK_URL or LENDLOOP_WEBHOOK_SECRET is not set",
      });
      return;
    }

    const body = JSON.stringify({ ...payload, sentAt: new Date().toISOString() });
    let error: string | undefined;
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": payload.eventId,
          ...(await signedHeaders(secret, body)),
        },
        body,
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) error = `n8n responded ${res.status}`;
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }

    // Read attempts from the row itself so the count survives restarts.
    const attempts = await ctx.runMutation(internal.automation.markDelivery, {
      outboxId,
      ok: !error,
      error,
      final: false,
    });
    if (!error) return;

    if (attempts >= MAX_ATTEMPTS) {
      await ctx.runMutation(internal.automation.giveUp, { outboxId, error });
      console.error(`[notify] gave up on ${payload.event} for loan ${payload.loanId}: ${error}`);
      return;
    }
    await ctx.scheduler.runAfter(BASE_DELAY_MS * 2 ** (attempts - 1), internal.notify.deliver, { outboxId });
  },
});
