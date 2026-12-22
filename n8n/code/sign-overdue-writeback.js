// One signed write-back per reminder. The key (loan + UTC day) makes it idempotent.
return $input.all().map((item) => {
  const m = item.json;
  const body = JSON.stringify({
    key: m.reminderKey,
    loanId: m.loanId,
    kind: 'overdue_reminder',
    status: m.status,
    detail: m.detail,
  });
  return { json: { body, ...signBody(body) } };
});
