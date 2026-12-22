// Verify the HMAC on the webhook from Convex before trusting anything in it.
const item = $input.first();
const headers = item.json.headers || {};
// Prefer the exact raw bytes; fall back to re-serialising the parsed JSON
// (Convex sends compact JSON.stringify output, so the two are identical).
let raw;
const bin = item.binary && item.binary.data;
if (bin && bin.data && bin.data.length > 0 && !String(bin.id || '').length) {
  raw = Buffer.from(bin.data, 'base64').toString('utf8');
} else {
  raw = JSON.stringify(item.json.body);
}
const problem = verifyBody(headers['x-lendloop-timestamp'], headers['x-lendloop-signature'], raw);
if (problem) {
  return [{ json: { valid: false, reason: problem } }];
}
return [{ json: { valid: true, payload: JSON.parse(raw) } }];
