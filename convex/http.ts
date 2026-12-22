import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import { httpAction } from "./_generated/server";
import { signedHeaders, SIGNATURE_HEADER, TIMESTAMP_HEADER, verify } from "./lib/hmac";

const http = httpRouter();

const MAX_BODY_BYTES = 16_384;

function json(status: number, data: unknown, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...extra },
  });
}

/**
 * Every automation endpoint requires a valid HMAC signature over
 * `${timestamp}.${rawBody}`. Failures return a generic 401 (the reason is only
 * logged server-side).
 */
async function authenticate(request: Request): Promise<{ body: string } | Response> {
  const secret = process.env.LENDLOOP_WEBHOOK_SECRET;
  if (!secret) return json(503, { error: "automation not configured" });
  const body = await request.text();
  if (body.length > MAX_BODY_BYTES) return json(413, { error: "payload too large" });
  const result = await verify(
    secret,
    request.headers.get(TIMESTAMP_HEADER),
    request.headers.get(SIGNATURE_HEADER),
    body,
  );
  if (!result.ok) {
    console.warn(`[http] rejected ${new URL(request.url).pathname}: ${result.reason}`);
    return json(401, { error: "unauthorized" });
  }
  return { body };
}

/** n8n "Overdue reminders" reads this daily. The response is signed too. */
http.route({
  path: "/automation/overdue-loans",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const auth = await authenticate(request);
    if (auth instanceof Response) return auth;
    const loans = await ctx.runQuery(internal.automation.overdueLoans, {});
    const body = JSON.stringify({ generatedAt: new Date().toISOString(), loans });
    const headers = await signedHeaders(process.env.LENDLOOP_WEBHOOK_SECRET!, body);
    return new Response(body, {
      status: 200,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers },
    });
  }),
});

/** n8n writes back what it did (reminder sent / notification sent / failed). Idempotent by `key`. */
http.route({
  path: "/automation/events",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const auth = await authenticate(request);
    if (auth instanceof Response) return auth;

    let data: Record<string, unknown>;
    try {
      data = JSON.parse(auth.body);
    } catch {
      return json(400, { error: "invalid JSON" });
    }
    const { key, loanId, kind, status, detail } = data;
    if (
      typeof key !== "string" ||
      typeof loanId !== "string" ||
      (kind !== "overdue_reminder" && kind !== "request_notification") ||
      (status !== "sent" && status !== "failed") ||
      (detail !== undefined && typeof detail !== "string")
    ) {
      return json(400, { error: "expected { key, loanId, kind, status, detail? }" });
    }

    const result = await ctx.runMutation(internal.automation.recordEvent, {
      key,
      loanId,
      kind,
      status,
      detail: detail as string | undefined,
    });
    return result.ok ? json(200, result) : json(422, result);
  }),
});

export default http;
