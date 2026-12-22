// Idempotent write-back: one key per Convex event id, so a retried webhook or
// a re-run of this workflow updates the same record instead of adding one.
const m = $input.first().json;
const body = JSON.stringify({
  key: `request_notification:${m.loanId}:${m.eventId}`,
  loanId: m.loanId,
  kind: 'request_notification',
  status: m.status,
  detail: m.detail,
});
return [{ json: { body, ...signBody(body) } }];
