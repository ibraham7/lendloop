// Sign the (empty) request body for the overdue-loans endpoint.
const body = '{}';
return [{ json: { body, ...signBody(body) } }];
