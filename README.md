# LendLoop

**Borrow what you need. Lend what you don't.**

A neighborhood tool-lending board. Neighbors list tools, request to borrow them for a date range, and the lender approves, declines and marks them returned. n8n handles notifications and daily overdue reminders.

**Stack:** Next.js 16 (App Router) · TypeScript · Clerk · Convex · n8n 3.7 (Docker) · Tailwind CSS 4

---

## Contents

- [What it does](#what-it-does)
- [Architecture](#architecture)
- [Local setup](#local-setup)
- [Environment variables](#environment-variables)
- [Roles and access control](#roles-and-access-control)
- [n8n integration](#n8n-integration)
- [Security and data minimization](#security-and-data-minimization)
- [How I tested it](#how-i-tested-it)
- [What I would change for production](#what-i-would-change-for-production)

## What it does

**Public page (`/`)**
- Shows the LendLoop name and tagline, plus a "Sign in to lend or borrow" button (Clerk).
- Lists the tools available right now. The list comes from `tools.publicList`, which returns **only `name` and `category`**: no ids, owners, descriptions or dates.

**Signed-in app (`/app`)**

| View | What you can do |
|---|---|
| Browse | See every tool and whether it is available, filter by category, and request one for a date range. |
| My listings | Add, edit and delete your own tools: name, category, condition, short description. |
| My requests | Follow your requests and cancel pending ones. |
| Incoming requests | Approve or decline requests for your tools, and mark loans returned. |
| Admin | See all loans, remove any listing, mark lenders as "Trusted Lender", and see webhook deliveries that failed. |

Each loan also shows its recent automation activity, for example "⚡ Reminder sent 2 days ago" (the bonus item).

## Architecture

```
 Browser (Next.js, Clerk session)
   │  useQuery / useMutation + Clerk JWT
   ▼
 Convex ── checks identity and role in every function ──▶ tables: users, tools, loans,
   │                                                        outbox, automationEvents
   │  request created or status changed:
   │  same transaction ─▶ outbox row ─▶ scheduled action
   │
   │  POST signed (HMAC) ───────────────────────────▶  n8n · Request notification
   │                                                     verify → build message → notify
   │  ◀────────── POST /automation/events (signed) ────  → idempotent write-back
   │
   │  ◀────────── POST /automation/overdue-loans ──────  n8n · Overdue reminders (daily 08:00 UTC)
   │  signed response ─────────────────────────────────▶  verify → remind each borrower
   │  ◀────────── POST /automation/events (signed) ────  → idempotent write-back
   │
   │                                                     n8n · Error handler
   │                                                     (errorWorkflow of both above)
```

```
convex/
  schema.ts         tables and indexes
  lib/access.ts     requireUser / requireAdmin, validation helpers
  lib/hmac.ts       sign/verify (Web Crypto, constant-time compare, 5-minute replay window)
  users.ts          store the Clerk user; setRole is internal (CLI/dashboard only)
  tools.ts          public list, browse, my listings, create/update/remove
  loans.ts          request, cancel, approve/decline, mark returned; enqueue to outbox
  admin.ts          trusted lenders, failed deliveries
  notify.ts         delivers outbox rows to n8n, with retries and backoff
  automation.ts     internal: payloads, overdue list, idempotent write-back
  http.ts           signed HTTP endpoints for n8n
  seed.ts           demo data with one overdue loan (internal)
src/app/            public page and /app views
n8n/code/*.js       Code-node logic, readable and reviewable
n8n/build.mjs       assembles n8n/workflows/*.json from n8n/code
n8n/workflows/      exported workflows (no secrets)
docker-compose.yml  local n8n
```

## Local setup

Requirements: Node 20+, Docker, a free [Clerk](https://clerk.com) application.

```bash
npm install
```

**1. Convex.** Without a Convex account this runs a local backend. With one, run `npx convex login` first.

```bash
npx convex dev          # keep it running; writes NEXT_PUBLIC_CONVEX_URL to .env.local
```

**2. Clerk.**
- Create an application.
- In **Integrations → Convex**, activate the integration (or create a JWT template named `convex`).
- In **Sessions → Customize session token**, add the claims Convex reads for the user's first name and email (Clerk's default session token carries neither, so notifications would have no recipient):

```json
{
  "aud": "convex",
  "given_name": "{{user.first_name}}",
  "email": "{{user.primary_email_address}}"
}
```

- Copy the keys into `.env.local` (see `.env.local.example`).
- Tell Convex who issues the tokens:

```bash
npx convex env set CLERK_JWT_ISSUER_DOMAIN https://<your-app>.clerk.accounts.dev
```

**3. Shared secret, and n8n.**

```bash
cp .env.n8n.example .env          # fill in N8N_ENCRYPTION_KEY and LENDLOOP_WEBHOOK_SECRET
npx convex env set LENDLOOP_WEBHOOK_SECRET <same value as in .env>
npx convex env set N8N_REQUEST_WEBHOOK_URL http://localhost:5678/webhook/lendloop-request

docker compose up -d
docker compose exec n8n n8n import:workflow --separate --input=/workflows
docker compose exec n8n n8n publish:workflow --id=lendloopErrors01
docker compose exec n8n n8n publish:workflow --id=lendloopRequest1
docker compose exec n8n n8n publish:workflow --id=lendloopOverdue1
docker compose restart n8n
```

Open http://localhost:5678 to see the workflows and their executions. On Git Bash for Windows, prefix the `docker compose exec` lines with `MSYS_NO_PATHCONV=1`.

**4. Run the app.**

```bash
npm run dev                                   # http://localhost:3000
npx convex run seed:demo                      # optional demo data, including an overdue loan
npx convex run users:setRole '{"email":"you@example.com","role":"admin"}'   # after you sign in once
```

To run the reminder job now instead of at 08:00 UTC, open "LendLoop · Overdue reminders" in n8n and click **Execute workflow**. It has a manual trigger next to the schedule.

## Environment variables

| Where | Variable | Purpose |
|---|---|---|
| `.env.local` (Next.js) | `NEXT_PUBLIC_CONVEX_URL` | Convex client URL (written by `npx convex dev`) |
| | `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | Clerk |
| Convex deployment | `CLERK_JWT_ISSUER_DOMAIN` | Clerk Frontend API URL; Convex verifies JWTs against it |
| | `LENDLOOP_WEBHOOK_SECRET` | HMAC secret shared with n8n |
| | `N8N_REQUEST_WEBHOOK_URL` | n8n production webhook URL |
| `.env` (n8n, via compose) | `N8N_ENCRYPTION_KEY` | Encrypts n8n's stored credentials |
| | `LENDLOOP_WEBHOOK_SECRET` | Same HMAC secret |
| | `CONVEX_SITE_URL` | Convex HTTP actions URL (`https://<deployment>.convex.site`) |

All `.env*` files are git-ignored except the two `*.example` files. The exported workflow JSON reads secrets at run time through `$env` and contains no secret values.

## Roles and access control

Roles live in the Convex `users` table, and **every rule is enforced inside Convex functions**. The UI only hides what a user can't do.

- **Identity.** It comes from the verified Clerk JWT (`ctx.auth.getUserIdentity()`), never from arguments. `users.store` creates every user with `role: "user"`.
- **Granting admin.** `users:setRole` is an `internalMutation`, so no client can call it. Only someone with deployment access (CLI or dashboard) can make an admin.
- **user:**
  - can create, edit and delete only their own listings (`tool.ownerId === me._id`);
  - can approve, decline and mark returned only on loans for their own tools;
  - can cancel only their own pending requests;
  - can't borrow their own tool.
- **admin:**
  - can remove any listing; its open requests and loans are cancelled and each borrower is notified;
  - can see all loans;
  - can toggle "Trusted Lender";
  - can see failed webhook deliveries.
- **Business rules, also server-side:**
  - dates must be valid, the start can't be in the past, and a loan lasts at most 30 days;
  - one pending request per tool per borrower;
  - a tool can't be approved for a second loan while one is active;
  - text fields are trimmed and limited in length.

Errors are `ConvexError({ code, message })` with `UNAUTHENTICATED`, `FORBIDDEN`, `INVALID` or `NOT_FOUND`, and the UI shows the message.

## n8n integration

| Workflow | Trigger | Steps |
|---|---|---|
| **Request notification** | Webhook `POST /webhook/lendloop-request` | Verify HMAC → (invalid: 401) → build message → notify (mock) → signed idempotent write-back → 200 |
| **Overdue reminders** | Daily at 08:00 UTC, or manual | Sign request → `POST /automation/overdue-loans` → verify the response signature → one item per loan → remind (mock) → signed write-back per reminder |
| **Error handler** | Error Trigger | Formats workflow, node, error and execution URL → alert (mock). Set as `errorWorkflow` on both workflows. |

**Signing.** Both directions use the same scheme:

```
X-LendLoop-Timestamp: <unix seconds>
X-LendLoop-Signature: sha256=hex(HMAC_SHA256(secret, `${timestamp}.${rawBody}`))
```

The receiver recomputes the signature over the exact body, compares in constant time, and rejects timestamps more than 5 minutes off, which blocks replays. Convex also **signs its overdue-loans response**, so n8n doesn't trust a spoofed list.

**Reliability.**

- **Transactional outbox.** A request or status change and its outbox row commit in the same Convex transaction. A scheduled action then delivers the row. If the mutation fails, nothing is sent; if delivery fails, the row stays.
- **Retries, Convex → n8n.** Up to 5 attempts with exponential backoff (5, 10, 20, 40 s). After that the row is marked `failed`, appears under **Admin → Automation**, and is logged. It never fails silently. A missing configuration is also recorded as a failure.
- **Retries, n8n → Convex.** HTTP Request nodes retry 3 times. Any unhandled error makes the webhook return 500, so Convex retries, and it triggers the Error handler workflow.
- **Idempotency.** Each write-back carries a key, and `automationEvents.by_key` maps one key to one row. A retry updates that row instead of inserting a new one, and a later `sent` wins over `failed`.
  - Request notification key: `request_notification:<loanId>:<eventId>`, where the event id is the outbox row id. Convex also sends it as an `Idempotency-Key` header.
  - Overdue reminder key: `overdue_reminder:<loanId>:<UTC day>`, so at most one reminder per loan per day. The overdue list leaves out loans that were already reminded today, so a second run the same day sends nothing.
  - Convex checks that the key matches the loan and kind, so n8n can't write an event onto a different loan.
- **Notifications.** They go to a logged mock channel, as the brief allows. The message lands in the n8n execution data. To send real email, swap the "Send … (mock)" Code node for an Email/SMTP node with an n8n credential, and keep the `status` field.

## Security and data minimization

- **The public page gets the minimum.** Tool name and category only: no owner, no description, no ids. Owner names, emails and loan dates are never sent to signed-out visitors.
- **Inside the app, other people show up by first name only.** Emails are visible only to admins, in the lender list.
- **Webhook payloads carry only what the message needs:** event, loan id, the recipient's first name and email, tool name and dates. The borrower never receives the owner's contact details, and the other party's identity isn't in the payload at all.
- **The overdue endpoint returns only what a reminder needs:** loan id, borrower first name and email, tool name, end date, days overdue, idempotency key.
- **Rejected requests get a generic `401 unauthorized`.** The reason (stale timestamp, bad signature) is only logged server-side. Bodies over 16 KB are refused. Responses carry `Cache-Control: no-store`.
- **Secrets** live only in env vars: the Convex deployment, `.env.local`, and n8n's `.env`/compose. They never appear in code or in the exported workflows, and n8n's own credential store is encrypted with `N8N_ENCRYPTION_KEY`.
- **Least privilege between the two systems.** The n8n-facing HTTP endpoints call internal functions only. They can read the overdue list and write automation events, and nothing else.

## How I tested it

All of this was run against a local Convex backend and n8n 3.7.4 in Docker:

- **Access control.** Using `npx convex run … --identity` with two test users:
  - Bob editing Alice's listing → `FORBIDDEN`
  - a signed-out caller using the browse query → `UNAUTHENTICATED`
  - Alice borrowing her own tool → `INVALID`
  - Bob approving his own request → `FORBIDDEN`
  - Bob calling the admin loan list → `FORBIDDEN`
- **End to end.** A real request made Convex call the n8n webhook on the first attempt. n8n verified it and wrote back. The loan then showed "Notification sent".
- **Overdue job.** With seed data, the workflow fetched and verified the signed list, reminded Sam about the circular saw, and wrote back "sent". A second run found nothing to send.
- **Attacks.** Each of these got `401`:
  - a forged signature to n8n
  - an unsigned call to Convex
  - a correctly signed request replayed 10 minutes later
  - a body changed after signing
- **Idempotency.** Replaying the same signed write-back twice returned `{"duplicate": true}` and kept a single row.
- **Failure path.** A signed webhook with an unknown event made the workflow fail and return 500, and the Error handler workflow ran.
- **Build.** `tsc`, `eslint` and `next build` pass.

## What I would change for production

1. **Hosting.** Deploy Convex to a production deployment and Next.js to Vercel, and put n8n on n8n Cloud or a managed host behind HTTPS. The webhook URL and Convex site URL would then be `https://` only.
2. **Secrets.** Store them in a secret manager, and rotate the HMAC secret with a key id (`X-LendLoop-Key-Id`), so two keys are valid during a rotation.
3. **Real notifications.** Use email (Resend or SES) with templates, plus user notification preferences and an unsubscribe option, which matters for reminder emails.
4. **Replay protection.** Store the event ids n8n has seen, so a replay inside the 5-minute window is also rejected, not just made harmless by idempotency.
5. **Observability.**
   - Send the Error handler to Slack or PagerDuty.
   - Add Sentry to Next.js.
   - Export Convex logs.
   - Add a scheduled Convex job that re-queues outbox rows stuck in `queued`.
   - Add a dashboard of delivery success rates.
6. **Data.**
   - Paginate the browse and admin lists.
   - Let users choose a time zone for due dates (it is UTC now).
   - Add an audit log of admin actions.
   - Retention rules for old loans and automation events.
7. **Abuse limits.** Rate-limit requests per user with `@convex-dev/rate-limiter`, and add a report-listing flow.
8. **Tests in CI.** Add Convex function tests with `convex-test` for every access rule and edge case, Playwright for the main flows, and a check that `n8n/build.mjs` output matches the committed JSON.

## Tools used

I used an AI coding assistant (Claude) during development, mainly for scaffolding and review. All the code was reviewed and tested end to end as described in "How I tested it".
