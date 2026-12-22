// Assembles the importable n8n workflow JSON from the readable scripts in ./code.
// Run: node n8n/build.mjs   (writes n8n/workflows/*.json)
// No secrets are written: Code nodes read $env.LENDLOOP_WEBHOOK_SECRET at run time.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const read = (f) => readFileSync(join(here, "code", f), "utf8");
const HMAC = read("_hmac.js");
const withHmac = (f) => `${HMAC}\n${read(f)}`;

const ERROR_WORKFLOW_ID = "lendloopErrors01";
const RETRY = { retryOnFail: true, maxTries: 3, waitBetweenTries: 3000 };

let x = 0;
const pos = () => [(x++) * 240, 0];

function code(name, file, { hmac = false, mode = "runOnceForAllItems" } = {}) {
  return {
    name,
    type: "n8n-nodes-base.code",
    typeVersion: 2,
    position: pos(),
    parameters: { mode, jsCode: hmac ? withHmac(file) : read(file) },
  };
}

function signedPost(name, path) {
  return {
    name,
    type: "n8n-nodes-base.httpRequest",
    typeVersion: 4.2,
    position: pos(),
    ...RETRY,
    parameters: {
      method: "POST",
      url: `={{ $env.CONVEX_SITE_URL }}${path}`,
      sendHeaders: true,
      headerParameters: {
        parameters: [
          { name: "X-LendLoop-Timestamp", value: "={{ $json.timestamp }}" },
          { name: "X-LendLoop-Signature", value: "={{ $json.signature }}" },
        ],
      },
      sendBody: true,
      contentType: "raw",
      rawContentType: "application/json",
      body: "={{ $json.body }}",
      options: {
        timeout: 10000,
        response: { response: { fullResponse: true, responseFormat: "text" } },
      },
    },
  };
}

function chain(nodes) {
  const connections = {};
  for (let i = 0; i < nodes.length - 1; i++) {
    connections[nodes[i].name] = { main: [[{ node: nodes[i + 1].name, type: "main", index: 0 }]] };
  }
  return connections;
}

function workflow(id, name, nodes, connections, { errorWorkflow = true } = {}) {
  return {
    id,
    name,
    active: false,
    nodes,
    connections,
    settings: {
      executionOrder: "v1",
      saveDataErrorExecution: "all",
      saveDataSuccessExecution: "all",
      ...(errorWorkflow ? { errorWorkflow: ERROR_WORKFLOW_ID } : {}),
    },
    pinData: {},
    tags: [],
  };
}

// 1) Request notification: Convex -> signed webhook -> verify -> notify -> signed write-back.
x = 0;
const webhook = {
  name: "Webhook from Convex",
  type: "n8n-nodes-base.webhook",
  typeVersion: 2,
  position: pos(),
  webhookId: "lendloop-request",
  parameters: {
    httpMethod: "POST",
    path: "lendloop-request",
    responseMode: "responseNode",
    options: { rawBody: true },
  },
};
const verify = code("Verify signature", "verify-request.js", { hmac: true });
const isValid = {
  name: "Signature valid?",
  type: "n8n-nodes-base.if",
  typeVersion: 2,
  position: pos(),
  parameters: {
    conditions: {
      options: { caseSensitive: true, typeValidation: "strict" },
      combinator: "and",
      conditions: [
        { leftValue: "={{ $json.valid }}", rightValue: true, operator: { type: "boolean", operation: "true", singleValue: true } },
      ],
    },
  },
};
const reject = {
  name: "Reject 401",
  type: "n8n-nodes-base.respondToWebhook",
  typeVersion: 1.1,
  position: [x * 240, 200],
  parameters: { respondWith: "json", responseBody: '={"error":"unauthorized"}', options: { responseCode: 401 } },
};
const message = code("Build message", "build-request-message.js");
const send = code("Send notification (mock)", "send-mock.js");
const signBack = code("Sign write-back", "sign-request-writeback.js", { hmac: true });
const writeBack = signedPost("Write back to Convex", "/automation/events");
const ok = {
  name: "Respond 200",
  type: "n8n-nodes-base.respondToWebhook",
  typeVersion: 1.1,
  position: pos(),
  parameters: { respondWith: "json", responseBody: '={"ok":true}', options: { responseCode: 200 } },
};
const requestNodes = [webhook, verify, isValid, message, send, signBack, writeBack, ok, reject];
const requestConnections = {
  ...chain([webhook, verify, isValid]),
  [isValid.name]: {
    main: [[{ node: message.name, type: "main", index: 0 }], [{ node: reject.name, type: "main", index: 0 }]],
  },
  ...chain([message, send, signBack, writeBack, ok]),
};

// 2) Overdue reminders: daily -> signed fetch -> verify response -> remind -> signed write-back.
x = 0;
const schedule = {
  name: "Every day 08:00 UTC",
  type: "n8n-nodes-base.scheduleTrigger",
  typeVersion: 1.2,
  position: pos(),
  parameters: { rule: { interval: [{ field: "days", daysInterval: 1, triggerAtHour: 8 }] } },
};
const signFetch = code("Sign request", "sign-overdue-fetch.js", { hmac: true });
const fetchOverdue = signedPost("Fetch overdue loans", "/automation/overdue-loans");
const verifyList = code("Verify response, one item per loan", "verify-overdue-response.js", { hmac: true });
const remind = code("Send reminder (mock)", "send-mock.js");
const signReminder = code("Sign write-back", "sign-overdue-writeback.js", { hmac: true });
const writeReminder = signedPost("Write back to Convex", "/automation/events");
const overdueNodes = [schedule, signFetch, fetchOverdue, verifyList, remind, signReminder, writeReminder];
// Lets a reviewer run the job now (editor "Execute workflow", or `n8n execute`).
const runNow = {
  name: "Run now (manual)",
  type: "n8n-nodes-base.manualTrigger",
  typeVersion: 1,
  position: [0, 200],
  parameters: {},
};
const overdueConnections = {
  ...chain(overdueNodes),
  [runNow.name]: { main: [[{ node: signFetch.name, type: "main", index: 0 }]] },
};

// 3) Error workflow: catches failures from the two above.
x = 0;
const errorTrigger = { name: "On workflow error", type: "n8n-nodes-base.errorTrigger", typeVersion: 1, position: pos(), parameters: {} };
const alert = code("Alert (mock)", "format-error.js");

const out = {
  "request-notification.json": workflow("lendloopRequest1", "LendLoop · Request notification", requestNodes, requestConnections),
  "overdue-reminders.json": workflow("lendloopOverdue1", "LendLoop · Overdue reminders", [...overdueNodes, runNow], overdueConnections),
  "error-handler.json": workflow("lendloopErrors01", "LendLoop · Error handler", [errorTrigger, alert], chain([errorTrigger, alert]), {
    errorWorkflow: false,
  }),
};
for (const [file, wf] of Object.entries(out)) {
  writeFileSync(join(here, "workflows", file), JSON.stringify(wf, null, 2) + "\n");
  console.log(`wrote n8n/workflows/${file}`);
}
