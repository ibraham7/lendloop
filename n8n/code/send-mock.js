// Mock notification channel: the message is recorded in this execution's data
// (visible in n8n's Executions list). Swap this node for Email/Slack/Discord;
// keep `status` so the write-back still reports what happened.
return $input.all().map((item) => {
  const m = item.json;
  if (!m.to) {
    return { json: { ...m, status: 'failed', detail: 'recipient has no email' } };
  }
  console.log(`[LendLoop notify] to=${m.to} subject="${m.subject}"`);
  return { json: { ...m, status: 'sent', detail: 'mock channel' } };
});
