// Data minimisation: keep only what the message needs.
const p = $input.first().json.payload;
const name = p.tool.name;
const dates = p.startDate === p.endDate ? p.startDate : `${p.startDate} to ${p.endDate}`;
const TEXT = {
  'request.created': `Someone asked to borrow your ${name} (${dates}). Open LendLoop to approve or decline.`,
  'request.cancelled': `A request for your ${name} (${dates}) was cancelled.`,
  'request.approved': `Good news: your request to borrow ${name} (${dates}) was approved.`,
  'request.declined': `Your request to borrow ${name} (${dates}) was declined this time.`,
  'loan.returned': `Thanks for returning ${name}. The loan is closed.`,
  'listing.removed': `${name} is no longer listed, so your request (${dates}) was cancelled.`,
};
const text = TEXT[p.event];
if (!text) throw new Error(`Unknown event ${p.event}`);
return [{
  json: {
    eventId: p.eventId,
    loanId: p.loanId,
    to: p.recipient.email,
    firstName: p.recipient.firstName,
    subject: `LendLoop: ${name}`,
    text: `Hi ${p.recipient.firstName}, ${text}`,
  },
}];
