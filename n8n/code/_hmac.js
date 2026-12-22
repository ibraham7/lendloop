// Shared HMAC helpers (inlined into each Code node by n8n/build.mjs).
// signature = "sha256=" + hex(HMAC_SHA256(secret, `${timestamp}.${rawBody}`))
const crypto = require('crypto');
const SECRET = $env.LENDLOOP_WEBHOOK_SECRET;
if (!SECRET) throw new Error('LENDLOOP_WEBHOOK_SECRET is not set in the n8n environment');
const MAX_SKEW_SECONDS = 300;

function signBody(body) {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signature = 'sha256=' + crypto.createHmac('sha256', SECRET).update(`${timestamp}.${body}`).digest('hex');
  return { timestamp, signature };
}

function verifyBody(timestamp, signature, body) {
  if (!timestamp || !signature) return 'missing signature headers';
  const ts = Number(timestamp);
  if (!Number.isInteger(ts) || Math.abs(Date.now() / 1000 - ts) > MAX_SKEW_SECONDS) return 'stale or bad timestamp';
  const expected = Buffer.from('sha256=' + crypto.createHmac('sha256', SECRET).update(`${timestamp}.${body}`).digest('hex'));
  const given = Buffer.from(String(signature));
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return 'bad signature';
  return null;
}
