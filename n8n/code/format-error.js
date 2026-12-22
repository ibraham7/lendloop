// Error workflow: every failed LendLoop run ends up here, so nothing fails silently.
// Swap the mock alert for Slack/email in production.
const e = $input.first().json;
const alert = {
  workflow: e.workflow && e.workflow.name,
  failedNode: e.execution && e.execution.lastNodeExecuted,
  error: e.execution && e.execution.error && e.execution.error.message,
  executionUrl: e.execution && e.execution.url,
  at: new Date().toISOString(),
};
console.error('[LendLoop automation failure]', JSON.stringify(alert));
return [{ json: alert }];
