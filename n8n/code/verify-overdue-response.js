// Convex signs its response too: verify it, then emit one item per overdue loan.
const res = $input.first().json;
const headers = res.headers || {};
// HTTP Request (full response, text format) puts the exact response text in `data`.
const raw = res.data;
if (typeof raw !== 'string') throw new Error('Expected the raw response text in `data`');
const problem = verifyBody(headers['x-lendloop-timestamp'], headers['x-lendloop-signature'], raw);
if (problem) throw new Error(`Overdue list rejected: ${problem}`);
const { loans } = JSON.parse(raw);
return loans.map((loan) => ({
  json: {
    loanId: loan.loanId,
    reminderKey: loan.reminderKey,
    to: loan.borrower.email,
    firstName: loan.borrower.firstName,
    subject: `LendLoop: please return ${loan.tool.name}`,
    text: `Hi ${loan.borrower.firstName}, ${loan.tool.name} was due back on ${loan.endDate} (${loan.daysOverdue} day${loan.daysOverdue === 1 ? '' : 's'} ago). Please return it or contact the lender.`,
  },
}));
