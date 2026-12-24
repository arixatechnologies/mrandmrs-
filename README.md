# Arixa Salon Operations

Multi-tenant salon billing and management ERP for Arixa Technologies — *From Ideas to Impact.*

## Start locally

1. Install packages: `npm install`.
2. With PostgreSQL installed, run `npm run db:local` for this project's private development cluster on `127.0.0.1:5433`. Generated credentials are kept in ignored local files. The system database service is not changed.
3. Start: `npm run dev`; sign in at `http://localhost:3000/login` with the development owner below.
4. `npm run dev` / `npm start` automatically start the matching project-local cluster after a reboot. You can also run `npm run db:local:start` manually. Stop it without deleting data using `npm run db:local:stop`.
5. For another database, configure `.env` using `.env.example`. For a new empty database run `npm run db:generate`, `npm run db:deploy` and provision an owner. Review existing migration history first; never reset real data.

Run `npm test`, `npm run build` and `npm run lint` before merging. Without database configuration the app runs as an explicitly labeled browser-local preview. Configure `NEXTAUTH_URL` to the exact app origin, restart, and use `/login` for database mode. See [DATABASE.md](DATABASE.md) for setup and verification limits.

For the end-to-end smoke test, keep the app running at `NEXTAUTH_URL` and run `npm run test:smoke` in another terminal. It requires Node 22+ and Chrome/Edge (or set `SMOKE_BROWSER_PATH`). It uses a private browser profile and temporary QA tenants in this project's local PostgreSQL database, then removes only its own QA records. It checks real UI creation, checkout drafts/payments/stock/prepaid, appointments, reports/exports, configuration, navigation and responsive routes. For production-mode testing, run `npm run build` then `npm start` before the smoke command. Provider delivery/purchases and hosted deployment are not covered.

For the pinned Prisma 6 PostgreSQL adapter, also run `node --env-file=.env --import tsx scripts/verify-transaction-retry.ts`. It forces a real Serializable commit conflict in two disposable tenants and checks exactly-once commits plus clean connection shutdown. The compatibility cleanup in `lib/postgres-adapter.ts` must be reverified before a Prisma upgrade. `node --env-file=.env --import tsx scripts/verify-local-database.ts --ui --legacy-appointment` checks editing/reloading an unpriced historical booking without inventing a price. To prove non-QA data stays unchanged, run `node --env-file=.env --import tsx scripts/workspace-fingerprint.ts` before testing, then pass its digest as the final argument afterward; this prints only counts/digests, not customer records. These scripts refuse non-local databases.

## Checkout client profiles

In any checkout, **Add Client** selects an existing client or saves/selects a new client directly, without opening their profile. A separate **Client info** button beside the selected name opens the full profile; **Done** or **Back to checkout** closes it without changing the cart. The profile includes personal details, saved notification choices, client notes, creation date, bill/PDF activity, reward-point history, and membership/prepaid/package/gift-card purchases. Sales, last visit and visit counts use the same recorded bills as the client list; Completed counts completed bills, Cancelled/No Show count linked appointments, and Feedback counts saved feedback entries. Purchase counters count quantities on fully paid bills, while their tabs also show unpaid purchases with payment status. Missing information is not filled with sample data.

Owners can edit details or confirm **Delete client**. Deletion archives the profile and disables notifications, removes it from active pickers/marketing, clears it from the current checkout if selected, and retains past bills, appointments, balances and the reserved client ID. Re-importing the same phone restores that ID without silently restoring consent. Existing invoice-linked mobile numbers cannot be changed through the checkout profile, to avoid disconnecting billing/wallet history. Checkout-only staff can view/select clients but cannot edit/delete existing clients or access owner-only report data; server restrictions remain unchanged.

New manually added clients get a creation timestamp; imports/exports support optional `createdAt` (ISO date or UTC timestamp). Older clients without a saved creation date show **Not recorded**, not an invented first-visit date. No database migration or rewrite of existing customer/payment data is needed.

Local verification: `node --env-file=.env --import tsx scripts/verify-local-database.ts --ui --client-profile` checks disposable QA clients, all seven checkout variants, tabs, responsive layouts, editing, deletion/history preservation and a client-bound payment. No real clients are edited or contacted.

## WhatsApp invoice PDF delivery

Every new checkout and outstanding-balance payment requires a selected, saved client with a valid mobile number. Attempting to pay without one opens client selection instead. The browser store, server snapshot validation and relational checkout API enforce the requirement too. Unassigned drafts may still be saved; unchanged historical invoices remain readable without rewriting their customer or payment history.

Enable **Automatic WhatsApp PDF bills** in the client’s Notifications section, or select **Automatically send paid PDF bills via WhatsApp** once in checkout after the customer agrees. This dedicated permission is saved on the client; later visits and outstanding-balance settlements automatically use it without another checkbox click. Unchecking it during payment or in the client record stops future bills; cancelling the dialog does not change permission. Appointment/marketing consent never substitutes for invoice permission, and existing customers are not silently opted in.

A receipt is created only when an invoice first becomes fully paid, including settlement of a previously partial invoice. The backend also checks saved client permission for payment paths without an explicit receipt flag. The paid invoice and its unique receipt/outbox record commit together; WhatsApp network calls happen after the save, not inside the financial transaction. Queued sends recheck permission before contacting Meta. Withdrawal cancels unsent pending/blocked/failed bills in the same save, so later re-enabling permission does not replay them; already submitted messages cannot be recalled. Existing paid invoices are not backfilled or automatically messaged.

Every newly fully paid invoice opens the reference-style bill preview after its database save succeeds. The pale-blue/navy design shows the saved business details, customer name and full phone number, real invoice number/date, Service/Staff/Qty/Amount columns, financial adjustments, actual payment method/time and Paid badge. Older masked receipt documents display the full number frozen on that receipt, never a subsequently edited client phone; downloading does not rewrite the stored document. Download buttons return an actual PDF attachment, not a CSV. The owner/staff endpoint `/api/invoices/pdf?transactionId=...` requires checkout authorization and remains available without WhatsApp permission; previews/downloads never grant consent or queue messages. Partial invoices cannot be downloaded as paid bills.

**Share** uses the native PDF-file share sheet where supported. Otherwise it opens the specific customer's WhatsApp chat with the existing private bill link when available, or downloads the PDF for manual attachment. Manual sharing still requires the operator to choose WhatsApp/confirm Send; it is never described as confirmed delivery. Automatic WhatsApp sending remains the separate consent-controlled outbox workflow above. The screen controls are not printed into the PDF.

**Copy customer link** gives a signed, customer-specific, 30-day bearer link that does not require app login. Owner preview/download uses the same frozen receipt document as the customer link when present. Protect these links like private customer documents, redact `/api/invoice-receipts/download/*` URLs from hosted access/analytics logs, and never put them in public campaign content. PDFs expose invoice billing fields and assigned staff display names, not internal cashier notes, staff IDs or unrelated customer records. The PDF embeds the original OFL-licensed Roboto regular, bold and bold-italic fonts extracted from the supplied HTML, including `₹`; other-script support is not claimed. Set `INVOICE_HEADER_WORKSPACE_BUSINESS_ID` to the exact AniQ workspace database ID to use the supplied `public/invoice-header.png` in both the preview and PDF. This non-secret setting is configured locally; set the appropriate ID separately on hosting. The image already includes the business logo/contact details, so they are not repeated. Other workspaces retain their own saved name/contact details and validated embedded PNG/JPEG logo. Branding does not modify saved customer or financial records. Older frozen receipts without new optional fields remain downloadable without invented staff/payment details, and long bills paginate.

Before live sending:

1. Apply migrations with `npm run db:deploy`, regenerate the client with `npm run db:generate`, and restart the app. The additive `InvoiceReceipt` table is separate from browser-editable workspace data.
2. Configure the server-only variables listed in `.env.example`: `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_WORKSPACE_BUSINESS_ID`, `WHATSAPP_API_VERSION`, `WHATSAPP_INVOICE_TEMPLATE`, `WHATSAPP_INVOICE_LANGUAGE`, and `INVOICE_PUBLIC_URL`. The business binding must be the exact workspace database ID; one account must not silently send for other tenants. Use a deployed public HTTPS origin and a strong `AUTH_SECRET` (at least 32 UTF-8 bytes), not localhost links or a temporary Meta test token.
3. Have Meta approve a **Utility** template with these four positional body parameters, in this order: customer name, business name, invoice number, full download URL. Example: `Hi {{1}}, your paid invoice from {{2}} ({{3}}) is ready. Download your PDF: {{4}}`. The template name/language must match the server configuration. Customer permission is required; this is not WhatsApp marketing consent.
4. Enable **Settings → Automated messages → Client → WhatsApp → Digital Invoice / Receipt**. Record each customer’s permission once in their client record or during checkout. Their paid bills then send automatically to that saved number. Walk-in sales without a valid customer number cannot receive WhatsApp bills. Ten-digit Indian mobile numbers are normalized to country code 91; international numbers should include their country code.
5. Configure Meta's `messages` webhook at `https://YOUR_DOMAIN/api/whatsapp/webhook`, with `WHATSAPP_WEBHOOK_VERIFY_TOKEN` and `WHATSAPP_APP_SECRET`. Status updates require a valid Meta signature and the configured sending account. API acceptance is shown as **Submitted**, not **Delivered**; only verified status callbacks can mark Delivered/Read. Early/out-of-order callbacks are reconciled by the exact send attempt.
6. Schedule `node --import tsx scripts/process-invoice-deliveries.ts` in a trusted hosted worker/cron environment with the same server variables. It processes a bounded batch of 10 pending/unblocked receipts per run, recovering queued work after a restart. `npm run receipts:process` is the local `.env` equivalent. Unknown/time-out sends are never automatically replayed; check WhatsApp Manager before resolving them. Explicit provider rejections can be retried from receipt status after correcting the cause.

Local verification: `npm run test:invoice-receipts` runs unit and isolated PostgreSQL/API/PDF tests. `node --env-file=.env --import tsx scripts/verify-local-database.ts --ui --invoice-receipt` checks the payment/consent/settlement screen and actual browser PDF download. These tests only create disposable QA businesses; Meta responses are simulated and no customers are contacted. A real Meta delivery test still requires provider setup and an explicitly approved test recipient. Platform-wide multi-tenant WhatsApp onboarding and billing/recharges are separate features, not implemented by this receipt integration.

## Request reliability checks

With the local app running, `npm run test:reliability` reproduces business/session deletion between authentication and the next query, a real Prisma transaction-start timeout, four waves of concurrent revisioned saves/reads, and requests during QA-tenant cleanup. Only exact UUID-labelled QA records are created/deleted; the script refuses remote databases/origins. `node --env-file=.env --import tsx scripts/verify-local-database.ts --ui --busy-retry` separately simulates two HTTP 503 responses in a private browser profile and checks unsynced-data retention, deliberate Retry sync, exactly-once save and reload recovery. No production fault-injection endpoint is added.

Confirmed transaction-start/pool exhaustion returns `503 DATABASE_BUSY`, `Retry-After: 1` and `Cache-Control: no-store`. Session/business cleanup races return non-cacheable authentication failures, not blanket suppression of missing-record errors. Startup and unknown/expired transaction errors are never automatically replayed; only positively rolled-back serialization conflicts use the existing bounded retry. Serializable workspace, public-booking and staff-access transactions wait up to 5 seconds for a connection, with the execution timeout and pool size unchanged. These localhost correctness checks do not replace staging capacity/load tests.

## Shared interface styling

`app/design-system.css` is the final, screen-only presentation policy, loaded after legacy page styles and utilities. Workspace typography uses Segoe UI: page headings 22px/600, sections 18px, cards/charts 16px, body/labels/actions 14px and helper text 13px. Standard actions are 40px and modal text fields 44px; mobile entry fields use 16px to avoid browser zoom. Dense staff/tax reports retain 12px cells, calendar tracks retain their geometry, and login, customer booking themes and printed documents keep their specialized layouts. Edit these shared tokens before introducing new page-specific typography overrides.

With the local app running, use `node --env-file=.env --import tsx scripts/verify-local-database.ts --ui --design-system` for a 68-route review at 1280/768/390/320px, form cancellation/focus checks, POS tabs and compact report text. The test asserts the workspace snapshot is unchanged. `--ui --booking-feedback` separately verifies that the internal booking form displays closed-date validation without saving an invalid appointment. Both commands use disposable QA tenants, never real business records. These checks do not certify third-party message delivery or hosted production behavior.

## Dependency security

Prisma CLI, Client and PostgreSQL adapter are pinned together at 6.19.3. Targeted npm overrides select patched `cross-spawn` 7.1.2 for process spawning, `deepmerge-ts` 8.0.0 and `effect` 3.22.1 under Prisma config, and `minimatch` 11.0.12 under the TypeScript ESLint parser. Prisma 6's default dependency versions do not resolve all of these advisories; do not remove the overrides until an upstream upgrade supplies patched versions. The v8 merge override changes Map merging, so configuration loading and ordinary/circular object merging are covered by `npm run test:dependencies`.

Use `npm ci`, `npm run db:generate`, `npm run test:dependencies`, `npm audit`, `npm test`, `npm run lint` and `npm run build` when verifying an installation. These updates do not require a database migration. A clean audit describes known advisories at scan time, not a guarantee against all vulnerabilities.

## Included foundation

- Responsive business workspace and POS interaction flow.
- Loyalty overview after Reports: recorded customer point balances/history, search, filters and CSV exports. Automatic point earning/redemption is not configured.
- Tenant/business/location data model with server-side scope checking.
- Customer API and serializable, idempotent checkout service.
- Invoice snapshot, stock movement and audit-log foundations.

## UI styling

Tailwind CSS v4 is compiled by the installed Turbopack loader. `app/styles.css` is the single stylesheet entry: theme/base, reference component styles, shared responsive repairs, then utilities. Add utility classes in components or shared `@apply` rules in `app/workspace-layout.css`; avoid new unlayered global styles that override utilities. The existing Segoe UI, violet/green palette and page-specific reference layouts are retained.

Dashboard charts read the same recorded invoices, clients and appointments as the rest of the workspace. Empty data keeps the chart frame visible without invented activity. Chart aggregation tests run with `npm test`.

The sidebar arrow switches to a 72px icon rail matching the supplied reference. Each icon has a hover/focus name; Checkout opens a flyout so its items remain reachable while collapsed.

See [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) for the candid module-by-module state, [ARCHITECTURE.md](ARCHITECTURE.md) for boundaries, and [BILLING_RULES.md](BILLING_RULES.md) for financial behaviour.

## Advanced WhatsApp marketing

Campaigns → **Advanced Marketing** now supports service-specific follow-ups (for example 15 days after a haircut), repeated return-visit reminders, inactive-client win-back and automatic announcements when an active discount is added/changed. Audiences include active, inactive, churn-risk, all non-lead clients and active paid membership holders. Timing is based on paid service transactions/completed appointments, not product purchases or a manually entered last-visit label. Segments follow Client Segmentation settings. A future relevant booking suppresses reminders.

Automation and each new rule are **off by default**. Existing clients are never silently opted in. In Clients → Notifications, record the customer's explicit **Marketing → WhatsApp** permission; bill/appointment permissions do not count. The existing WhatsApp inactive switch also prevents marketing. New discounts only create events after enabled automation/offer settings have been saved; existing historical discounts are not broadcast on activation. Updating an offer's content can create a new announcement, subject to cooldown and daily message limits.

Live setup (deployment/operator actions):

1. Run `npm run db:deploy` and `npm run db:generate`, then restart the app. The additive marketing migrations preserve existing workspace records.
2. Connect the WhatsApp Cloud API using the existing `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_API_VERSION`, `WHATSAPP_WORKSPACE_BUSINESS_ID` and public HTTPS `INVOICE_PUBLIC_URL` settings. Add `WHATSAPP_BUSINESS_ACCOUNT_ID` for Meta template verification. This deployment supports one explicitly bound business/account, not arbitrary per-tenant credentials. Never put tokens in client-side settings or source control.
3. Get Meta approval for a **MARKETING** template and its exact language. Supported layout: plain-text body, four positional parameters, no header/media/URL buttons; optional static quick replies. Example body: `Hi {{1}}, {{2}}: {{3}} Book your visit: {{4}}. Reply STOP to opt out.` Values are customer name, business name, actual reminder/offer details and public booking URL. Local template drafts are not Meta approval. Meta may reject specific wording; submit your final wording in WhatsApp Manager.
4. Configure and subscribe the existing signed `/api/whatsapp/webhook` endpoint with `WHATSAPP_APP_SECRET` and `WHATSAPP_WEBHOOK_VERIFY_TOKEN`. Incoming STOP/unsubscribe requests create a durable suppression and cancel unsent marketing. Delivery/read/failed callbacks update real delivery state. Suppressions are intentionally not cleared by simply toggling client permission back on.
5. Save rules/offer settings and enable automation. Start a supervised worker using `npm run marketing:watch` (checks every minute), or run `npm run marketing:process` from a server scheduler. Alternatively POST `/api/marketing/run` every minute with `Authorization: Bearer <MARKETING_CRON_SECRET>`; use a random server-only secret of at least 32 bytes. **Do not use both scheduling methods unnecessarily.** The worker must be kept running/restarted by your deployment platform; installing the code alone does not schedule messages.
6. Test an explicitly opted-in test customer with an approved template before enabling real audiences. Meta charges/account limits apply. The configurable daily limit is a message count, not a rupee budget. Send windows use India time (default 10:00–19:00); cooldown defaults to seven days. Uncertain submissions are not automatically retried. ACCEPTED means submitted, not delivered. Review verified status/WhatsApp Manager before requeueing failures.

`npm run test:marketing` runs pure rule tests and guarded local PostgreSQL/API/worker/webhook tests using disposable QA tenants and simulated Meta responses. No real messages are sent. Existing general WhatsApp/SMS campaign composers and legacy Service Reminder/Greetings remain draft workflows; this new dedicated automation worker does not silently activate them. SMS delivery is not included.

Follow the [WhatsApp Business Messaging Policy](https://whatsappbusiness.com/policy/) for consent, opt-outs and approved business-initiated messages. Live provider approval, deployment scheduling and real-device delivery require your account setup.

## Important

The example seed account is development-only: `owner@aniq.demo` / `ChangeMe123!`. Do not use it in production. Razorpay, WhatsApp, SMS, R2 and email are intentionally unconfigured until real credentials and provider approval are supplied.

# mrandmrs-
