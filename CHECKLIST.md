# iQuote — delivery plan and auto-mark checklist

Living implementation plan for evolving the existing iQuote application. Keep the current React/Express/Prisma/PostgreSQL product as the source of truth; extend it in place and do not start a rewrite.

**Plan basis:** repository audits dated 18 November 2026 (`docs/audit/`), current `README.md`, existing `CHECKLIST.md`, and `progress.json`.
**Current tracker state (19 Nov 2026):** the prior tracker over-marked stages 11–15. Stage 11 still needs configured-sender evidence; Stage 12 has no recorded founder pilot evidence; Stage 13 marketplace software is not built; Stages 14–15 contain implemented modules but their original acceptance criteria are only partly met. The completion marks below are being corrected against source and the latest progress notes. Marketplace work is explicitly deferred until the other agreed non-marketplace work is complete and the founder later approves it.
**How completion is recorded:** finish every checkbox and the stage exit checks, then run `node scripts/mark-stage.mjs <stage> --verified "evidence summary"`. The marker requires the active stage and an evidence summary; it records completion but does not run tests. Never use it to predict or pre-mark work.

## Product direction and guardrails

- Core loop: register → configure business → add customer → create quote → download/share → customer approves or declines.
- Evolve toward a small-business commerce platform: quote → opportunity discovery → accepted work → delivery and financial records.
- Pilot a narrow marketplace only after current tenant security and quote reliability are proven. Validate real buyer demand and provider participation before investing in paid access or broad marketplace automation.
- Keep the modular monolith and reuse organisations, users, catalogue, quotation, document, and admin foundations where they fit.
- Do not treat simulated subscriptions as payment collection, a sent/share link as email delivery, a TypeScript build as behavioral proof, or source configuration as verified production state.
- No production migration, payment, or live customer-data operation is implied by this plan; those require explicit operational preparation and backups.

## What product completion means

For this plan, “complete” means the following release outcome, not that iQuote will never need new work:

- **Reliable core:** a business can register, verify email, configure its workspace, manage customers/catalogue, create accurate versioned quotes, send a PDF and review link, and see delivery and customer decisions.
- **Safe SaaS operations:** tenant boundaries and admin access are tested; database changes are versioned; deployment is health-gated; backups can be restored; production email and billing states are real and observable.
- **Validated marketplace:** a narrow customer RFQ-to-provider proposal flow has passed a demand/supply pilot, with private bids, moderation, and auditable selection. If the evidence says STOP, completion means the marketplace is deliberately not shipped and the product direction is revised.
- **Work lifecycle:** accepted quotes can become tracked jobs; costs and payment events reconcile with an audit trail; reports respect tenant and currency boundaries.
- **Commercial operations:** paid plans/credits are backed by a provider and evidence, team access is permissioned, and support, monitoring, retention, and recovery procedures are usable.

This is completion of the staged iQuote business platform described here. It does not include unlimited industry verticals, enterprise procurement, full accounting/ERP, or guaranteed marketplace liquidity across Kenya; those need separate scope and validation.

## Expected schedule (planning estimate, not a commitment)

**Estimate date:** 18 November 2026. The audit documents relative effort rather than calendar duration, so the ranges below are a first planning baseline, not a measured delivery forecast.

**Working assumption:** one experienced full-time product engineer, founder decisions and user access available each week, existing code and environments usable, and no major vendor/production access delays. Part-time engineering, new hiring, or slow customer recruitment will extend the calendar.

| Milestone | Included stages | Rough elapsed effort | Indicative timing from 18 Nov 2026 |
|---|---:|---:|---|
| Reliable, secure quotation product with verified email and release/recovery basics | 7–11 | 11–20 weeks | Feb–Apr 2027 |
| Evidence-based marketplace decision and narrow pilot | 12–13 | 7–14 weeks after core work; discovery can overlap earlier stages | Apr–Aug 2027 |
| Jobs, costs, payment records, commercial plans, team access, and operating controls | 14–15 | 14–24 additional weeks | Aug 2027–Feb 2028 |
| **Full staged completion target** | **7–15** | **about 32–58 weeks (8–14 months)** | **July 2027–January 2028** |

Ranges are broad because Stage 12 depends on buyer/provider participation and Stage 14–15 needs product/accounting decisions and external provider setup. A STOP decision at Stage 12 can shorten the software scope substantially; a weak demand signal should not trigger marketplace build work just to meet a date. Production database reconciliation, sender-domain verification, payment-provider approval, and customer recruitment can add calendar waiting time even when engineering is ready.

### Near-term planning checkpoints

- **By 2 December 2026:** complete Stage 7 workflow verification or have a written defect list and revised estimate.
- **By 6 January 2027:** target completion of the critical security/migration/CI foundation in Stages 8–9, subject to migration rehearsal and environment access.
- **By 17 March 2027:** target a reliable core quotation and email milestone (Stages 7–11), if no critical production or deliverability blockers emerge.
- **By 30 June 2027:** target a documented marketplace GO/NARROW/STOP decision and, only if justified, a controlled pilot plan or first pilot release.
- **By 31 January 2028:** planning target for Stages 14–15 and full staged completion, conditional on marketplace evidence and billing/job-accounting decisions.

Reforecast after Stage 7 and again after Stage 9 using actual throughput, defects, and access delays. Do not mark completion to meet a date; the stage exit checks remain the acceptance criteria.

## Current implementation snapshot

The audits report a React/Vite/TypeScript web app, Express API, Prisma/PostgreSQL schema, self-registration and OTP foundations, business workspaces, customer and service catalogues, quote creation and public decisions, PDF generation, Resend integration points, super-admin dashboard, and simulated 14-day trials. Automated test coverage and live production behavior were not established by the audits. Review `progress.json` and the feature matrix before changing completion claims.

The workspace sidebar includes Overview, Quotes, Customers, Catalogue, Market, Proposals, Jobs, Finance, Reports, Team, and Settings. Jobs, Finance, Reports, and Team have working screens and APIs, although their broad acceptance criteria still need review. Market and Proposals have a public-site concept and inactive customer-sidebar entries, but no RFQ/proposal backend. They are deferred by the founder and must remain the last workstream; do not start them as part of the current implementation sequence.

## Current super-admin completion sequence (marketplace deferred)

This workstream corrects the earlier overclaim that Stages 11–15 were fully accepted. Implement and verify the following non-marketplace items in order. Do not start Marketplace/Proposals until the other listed work is complete and the founder later asks to begin it.

- [x] Reconcile the completion tracker against source: Stage 11 sender configuration is open; Stage 12 pilot evidence is absent; Stage 13 Marketplace backend is absent; Stages 14–15 are partial.
- [ ] Finish account/session support: user directory, session visibility, reasoned single/all session revocation, mandatory MFA enrollment, encrypted MFA secrets, and behavioral authorization/revocation verification. Directory/revocation and mandatory encrypted MFA code are present; behavioral acceptance remains open.
- [ ] Build platform operations visibility: API/database dependencies, Resend failures/bounces, webhook freshness and processing errors, service health, and support actions with audit coverage. Live Resend connectivity status, audited failed-webhook reprocessing, and failure details are implemented; provider credentials are absent locally, and behavioral verification/alerts remain open.
- [ ] Add platform-wide reporting by time and currency, separating quote value from invoiced amounts, collected payments, and receivables; do not sum unlike currencies. Grouped 7/30/90/365-day reports and invoice/payment reconciliation views are implemented; behavioral and accounting acceptance remains open.
- [ ] Resolve Stage 11's verified sender configuration and acceptance evidence when the required provider settings are available. The local API environment has no Resend key, sender address, or webhook secret.
- [ ] Complete Stage 14–15 acceptance gaps for job history/customer progress, financial reconciliation/refunds, data export/retention, and operational recovery. Job history, private attachments, selected-milestone public progress links, idempotent payment recording, reasoned invoice reconciliation, and owner/admin JSON export are implemented; refund rails/policy, retention policy, manual acceptance, and recovery evidence remain open.
- [ ] Decide billing provider and implement provider-backed subscription controls only after pricing, entitlement, reconciliation, and support rules are approved.
- [ ] Marketplace (last; explicitly deferred): only return to Stage 12 pilot evidence and Stage 13 software after all above items and a later founder instruction.

Do not mark an item complete because it compiles. Require the relevant migration state, behavior/authorization evidence, and recorded acceptance before checking it off.

## Dashboard screen acceptance criteria

Screen-level specs for each sidebar module. Active screens are implemented and need verification; upcoming screens need implementation per their stage gate. Add or revise these criteria before building each new screen.

### Active screens (Stages 7–11: verify and strengthen)

| Screen | Role | Acceptance criteria | Stage |
|---|---|---|---|
| **Overview** | Business owner | Shows stat cards (total quotes, approved value, pending, draft count, conversion rate); chart with range selector (7D/30D/90D/1Y) aggregating quote value by time bucket; upcoming quotes list sorted by valid-until; empty state when no quotes exist; all data scoped to current tenant only | 7, 10 |
| **Quotes** | Business owner | List view with status badges and totals; create/edit quote with line items, quantities, rates, tax, discount; draft persistence and autosave; quote numbering sequential per tenant; PDF download via @react-pdf/renderer; public share link generation; send-quote action distinct from share-link; status transitions (DRAFT→SENT→VIEWED→APPROVED/DECLINED) with timestamps | 7, 10, 11 |
| **Customers** | Business owner | Directory with search; add/edit customer (name, phone, email); customer quote history visible; archive without breaking quote references; duplicate detection; tenant-scoped — cannot see or mutate another tenant's customers | 7, 10 |
| **Catalogue** | Business owner | Service/product items with name, category, description, kind, rate; search and filter; items reusable across quotes; edit/delete preserves historical quote line snapshots; tenant-scoped | 7, 10 |
| **Settings** | Business owner | Business profile (name, logo, currency, tax rate); email sender config (platform vs custom domain, API key, domain verification records); user account details; trial status display; logo upload with safe MIME handling | 7, 8, 11 |
| **Public Quote** | Customer (logged-out) | Token-authenticated view; shows quote lines, totals, business branding; records view timestamp; approve/decline with optional comment; expiry enforcement; repeat-decision prevention or explicit re-open; mobile-responsive; PDF download | 7, 11 |
| **Superadmin** | Platform admin | Overview, quote and signup snapshots; searchable workspace list and detail; reasoned suspend/restore; mandatory encrypted TOTP MFA; searchable user/session support; delivery operations with live Resend status and audited failed-webhook reprocessing; currency-separated financial reports with invoice/payment reconciliation; searchable activity log for selected actions. Behavioral acceptance, alerting, and broader audit coverage remain open. No marketplace moderation until that workstream is approved. | Current admin workstream |

### Upcoming screens (gated by stage)

| Screen | Role | Acceptance criteria (draft — refine before building) | Gate |
|---|---|---|---|
| **Market** | Customer / Provider | Customer creates RFQ with scope, location, timing, budget; provider sees invited opportunities only; private invitations — no competing-bid visibility; matched by service category and coverage area; moderation and abuse reporting; converts selected proposal to ordinary quote workflow | Stage 12 GO/NARROW → Stage 13 |
| **Proposals** | Provider | Inbox of invited RFQs; submit proposal with line items, terms, timeline; withdraw or revise before deadline; buyer sees only proposals they received; selection converts to auditable quote; no view of competing proposals | Stage 13 |
| **Jobs** | Business owner | Convert accepted quote to job; preserve accepted quote snapshot; track status, milestones, due dates; attach materials/labor/supplier costs; customer-visible progress; role-based access within tenant | Stage 14 |
| **Finance** | Business owner / Admin | Invoices, deposits, partial payments, refunds as explicit financial events; reconciliation with payment provider; idempotent payment processing; currency-aware; immutable audit trail; cannot silently edit or double-count | Stages 14–15 |
| **Reports** | Business owner | Quote funnel (sent→viewed→approved); repeat customer analysis; revenue/receivables by currency; job profitability (estimated vs actual); tenant-scoped; export capability; no cross-currency aggregation without explicit conversion policy | Stages 14–15 |

Each active screen must pass its acceptance criteria before its stage is marked complete. Upcoming screen criteria are drafts — revise them at the start of their stage to reflect product decisions made by then.

## Stage 7 — Verify the delivered quotation workflow

- [x] Run the documented local setup from a clean checkout and confirm web, API, database connection, and health endpoint.
- [x] Walk through registration, verification, business setup, customer creation, quote creation, draft persistence, and quote numbering.
- [x] Verify subtotal, tax, total, currency formatting, and rounding for representative quantities, rates, and boundary values.
- [x] Open a public quote in a logged-out browser; verify view timestamp, approve, decline, optional comment, expiry, and repeat-decision behavior.
- [x] Compare HTML preview, downloaded PDF, and print output for short and long quotes, page breaks, logo, and mobile customer view.
- [x] Verify service catalogue, templates, settings, logo upload, and super-admin dashboard paths without assuming that source presence proves the user flow.
- [x] Record reproducible defects and environment assumptions in the stage notes before beginning feature expansion.

**Exit checks:** the existing core loop works end to end in a clean local environment; quote math and document output have reviewed acceptance evidence; defects are recorded. Fix blocking defects before marking complete.

## Stage 8 — Close critical security and tenant-isolation gaps

- [x] Replace reflected credentialed CORS with explicit trusted-origin configuration, including a documented policy for tenant subdomains.
- [x] Protect cookie-authenticated writes with a deliberate CSRF strategy and reject untrusted origins; cover sibling-subdomain and unrelated-origin cases.
- [x] Remove the known JWT fallback; fail startup in production if the configured signing secret is absent or weak. Document secret rotation.
- [x] Reject SVG uploads or sanitize/rasterize them; serve permitted user media safely and verify MIME/content handling and size limits.
- [x] Review schema-level tenant constraints needed for quote/customer/owner consistency; implement only after the Stage 9 migration baseline is established.
- [x] Review every tenant route and super-admin route for identity derived from the authenticated session, scoped queries, and deliberate elevated access.
- [x] Replace raw bearer JWTs stored in Session rows with hashed opaque session tokens; plan expiry, revocation, and safe migration/rotation of existing sessions.
- [x] Require stronger authentication for super-admins (MFA or equivalent), and test privileged-session revocation.
- [x] Move login/OTP throttles to shared storage; add budgets for public quote endpoints, request-size limits, and correct proxy trust settings.
- [x] Disable email-template preview in production or require authorized access.
- [x] Add negative tests proving one tenant cannot read, mutate, infer, or attach another tenant's customers, quotes, services, templates, or uploads.
- [x] Add focused tests for authentication/session revocation, OTP expiry/attempt limits, quote decisions, role boundaries, and upload rejection.

**Exit checks:** high-risk security findings are fixed or explicitly risk-accepted; automated negative tenant tests pass; production startup cannot use a known secret; upload policy is safe and documented.

## Stage 9 — Establish safe database, CI, deploy, and recovery practices

- [x] Before baselining, take a verified backup of the target database and inspect/reconcile its schema against the checked-in Prisma schema; document drift and environment assumptions without exposing customer data or secrets.
- [x] Choose and document the initial Prisma migration baseline/reconciliation procedure for the existing database; rehearse it against a non-production copy first.
- [x] Create reviewed Prisma migration history; stop using `prisma db push` as the production schema-deployment mechanism.
- [x] Define migration rollout and recovery steps, including pre-deploy backup, compatibility window, and response to a failed migration.
- [x] Implement the reviewed composite tenant-consistency constraints and any nullable legacy customer cleanup through migrations; add rollback/recovery notes.
- [x] Add CI for API/web type checks, lint, automated tests, and production builds; protect secrets from untrusted pull-request jobs.
- [x] Correct the deployment health-check path and make deployment fail when the application does not become healthy.
- [x] Verify TLS termination, redirects, tenant wildcard certificate state, and security headers at the actual public edge.
- [x] Write backup and restore procedures covering PostgreSQL and uploaded media together; define retention and recovery objectives.
- [x] Perform and record a restore rehearsal in a non-production environment.
- [x] Add an operational release checklist and a way to identify the deployed commit/build.

**Exit checks:** schema changes are versioned and reviewable; CI gates a release; deployment health is enforced; a database-plus-upload restore has been rehearsed.

## Stage 10 — Make the existing customer and quotation workflow scale safely

- [x] Define stable pagination, filtering, sorting, and search contracts for customer and quote lists.
- [x] Implement tenant-scoped server-side pagination/search and matching UI states; add indexes based on query patterns.
- [x] Add customer archive/history while preserving quote references; define duplicate detection and recovery behavior.
- [x] Decide sent-quote immutability and revision semantics; preserve the exact version the customer reviewed or approved.
- [x] Add quote duplication and revision actions that do not silently alter a previously sent document.
- [x] Define decimal precision, rounding, tax-before/after-discount policy, and currency behavior; use deterministic decimal arithmetic end to end.
- [x] Add line/document discounts only after calculation policy is approved and represented in tests and stored quote snapshots.
- [x] Add typed API request validation and consistent client-safe error responses.
- [x] Separate quote content templates from visual document templates; implement template editing only with versioned compatibility rules.
- [x] Research and validate target vertical requirements before adding specialized starter packs (initial candidates: printing, branding, signage, fabrication).
- [x] Add regression coverage for pagination boundaries, tenant filters, concurrent quote numbering, totals, revisions, and document snapshots.

**Exit checks:** growing workspaces do not require loading all records; quote revisions preserve customer-visible history; financial rules are deterministic and tested; templates and list behaviors are documented.

## Stage 11 — Deliver quotes by email and make delivery observable

- [ ] Configure a verified platform Resend sender in the target environment and verify OTP/welcome delivery using a controlled test account. Local API configuration currently has no Resend key, sender address, or webhook secret.
- [x] Design an explicit Send Quote flow with recipient confirmation, message preview, public review link, and generated PDF attachment.
- [x] Keep the current share-link action distinct from email sending and make status labels describe what actually happened.
- [x] Add persisted delivery attempts/results, provider message IDs, timestamps, safe error summaries, and a tenant-visible delivery status.
- [x] Add idempotent retry/resend behavior and prevent duplicate or ambiguous send outcomes.
- [ ] Verify platform-versus-tenant sender selection, tenant key encryption/decryption, sender/domain verification, and failure behavior without exposing credentials.
- [ ] Verify Resend webhook signatures and replay protection; process delivered, bounced, complained, and provider-domain events. Signature verification and delivered/bounced updates exist; complained/provider-domain handling and live acceptance remain open.
- [ ] Move provider calls to a retryable queue/worker when measured latency/reliability warrants it; define dead-letter and alert handling. No workload measurements or queue/worker evidence are recorded.
- [x] Add token revoke/replace behavior for superseded or compromised quote links.
- [ ] Consider a request-changes decision state and customer notification only after its business semantics are defined.
- [ ] Verify PDF attachments and rendering for long quotes, supported logos, currencies, and common mail clients.

**Exit checks:** a business can send an immutable quote version with a PDF and link; delivery state and retry behavior are visible; provider failures are diagnosable; verified sender behavior is demonstrated in the intended environment. The source includes the send and webhook paths, but `progress.json` records no configured Resend sender; keep the operational sender item open until demonstrated.

## Stage 12 — Validate marketplace demand and set a go/no-go gate (DEFERRED)

**Status:** The progress notes say only the validation framework is ready; no founder-run pilot evidence or GO/NARROW decision is recorded. No work on this stage is authorized in the current non-marketplace sequence.

- [ ] Conduct buyer/provider interviews and document the first opportunity category, geography, and supply constraints.
- [ ] Test manual concierge matching before building marketplace software; record genuine RFQs, qualified provider responses, buyer selections, and repeat intent.
- [ ] Define success and stop thresholds with the founder before the pilot (for example: completed RFQs, qualified response rate, selection rate, response time, repeat intent, and provider willingness to pay).
- [ ] Document customer, provider, and platform-admin journeys plus privacy rules for private invitations and bids.
- [ ] Validate how existing iQuote owner accounts and business workspaces can serve a small invite-only pilot; do not require paid subscriptions or team memberships to test demand.
- [ ] Record a written GO, NARROW, or STOP decision against the pre-agreed thresholds.
- [ ] If the decision is STOP, leave Stage 13 unstarted and revise the product direction based on evidence. If NARROW, record the reduced category/geography and repeat criteria.

**Exit checks:** a manual concierge pilot has produced recorded evidence against founder-approved thresholds, and a clear GO/NARROW/STOP decision is documented. Stage 13 implementation may begin only after GO or a specific NARROW decision.

## Stage 13 — Build a narrow iQuote Market pilot (DEFERRED; no implementation work)

**Status:** Current source has no marketplace models or RFQ/proposal APIs. The design docs and mockup are planning artifacts only. Do not start this stage until the founder later directs marketplace work after the other agreed items.

- [ ] Confirm the approved pilot category, geography, user cohort, and scope from a future Stage 12 decision; do not silently broaden it.
- [ ] Define marketplace organization profile, service categories, coverage areas, capacity, verification, and moderation requirements for that cohort.
- [ ] Specify RFQ fields, attachments, deadlines, eligibility, invitation visibility, proposal submission, withdrawal, and revision rules.
- [ ] Design matching as explainable eligibility filters first; document ranking signals, fairness checks, and manual override.
- [ ] Add tenant-scoped RFQ, invitation, and marketplace proposal schema with audit history through versioned migrations.
- [ ] Reuse quote/document infrastructure only where marketplace proposals have compatible terms and lifecycle; keep proposal and ordinary quote semantics explicit.
- [ ] Implement customer RFQ creation and status tracking with clear privacy and consent.
- [ ] Implement provider onboarding/profile completion and invitation inbox for the pilot cohort; keep team membership and billing out unless the pilot requires them.
- [ ] Implement private invitations and proposal submission; ensure providers cannot view competing bids.
- [ ] Allow buyer selection/decline and convert only the selected proposal into an auditable ordinary quote/workflow. Defer job conversion to Stage 14.
- [ ] Add abuse reporting, moderation, provider verification controls, rate limits, retention rules, and marketplace audit views.
- [ ] Pilot with the approved small cohort; measure the Stage 12 thresholds, repeat use, support burden, and provider willingness to pay.
- [ ] Decide to continue, narrow, or stop based on evidence before adding premium access or credits.

**Exit checks:** the controlled software pilot preserves tenant privacy and bid confidentiality, and measured results meet the pre-agreed continuation threshold or produce an explicit stop/narrow decision.

## Stage 14 — Connect accepted work to delivery and financial records

- [x] Define the quote-to-job conversion point and preserve accepted quote/version/terms as an immutable snapshot.
- [ ] Model jobs, ownership, status history, milestones, due dates, attachments, and customer-visible progress. Same-workspace job-owner assignment with role checks, generic status-transition guards, job activity history, authenticated private attachments, and revocable public progress links exist; founder acceptance of reopen/transition policy and behavioral acceptance remain open.
- [ ] Validate one initial vertical's real production stages before making a generalized workflow engine.
- [ ] Add materials, labor, supplier, transport, and other cost records with actor, timestamp, currency, and audit trail. All five categories have controlled UI choices, actor/timestamp/currency are stored, and cross-currency amounts are shown separately. Profitability reports now split each job by currency and suppress incomparable margins; behavioral acceptance remains open.
- [ ] Define invoices, deposits, partial payments, allocations, receipts, refunds, and balances as explicit financial events. Payment allocations now have an append-only reversal/allocation ledger, can be reassigned between eligible same-customer/same-currency invoices with a reason, and are included in export. Receipts have stable numbers and downloadable PDFs; externally completed refunds are recorded and reduce balances; reconciliation uses ledger allocations. Deposit semantics, customer receipt delivery, migration deployment, and behavioral acceptance remain open.
- [ ] Select and integrate payment rails only after provider, reconciliation, refunds, and failure handling are designed. Customer-to-business NCBA M-Pesa STK Push is now implemented for owner-configured Till/Paybill accounts; merchant activation and live provider acceptance remain open.
- [ ] Store each business's NCBA Till/Paybill and STK credentials encrypted; allow owners to configure them and send invoice-linked prompts to their customers. Encrypted credential storage and setup UI exist; confirm production encryption configuration and activated merchant credentials.
- [ ] Confirm STK payment through NCBA status queries or authenticated, hash-verified payment notifications; add each successful payment once and update invoice balances. Query and callback paths plus idempotent ledger updates exist; hash mapping follows the documented CreditAccount field; validate callback field mapping and successful/failed live cases with NCBA.
- [ ] Ensure payments cannot be silently edited or double-counted; add idempotency and reconciliation workflows. Stable idempotency keys, invoice row locking, a database guard against concurrent unresolved prompts, unknown-result handling, auditable allocation reversals, and reasoned invoice reconciliation are implemented; provider settlement reconciliation and behavioral acceptance remain open.
- [x] Add estimated-versus-actual cost and margin reports with currency-aware aggregation.
- [ ] Add role authorization, tenant constraints, retention, export, and recovery tests for job and financial data. Owner/admin JSON export includes sanitized invoice payment attempts, allocations, refunds, receipts, and reconciliation events without merchant credential ciphertext; retention policy and recovery/authorization acceptance remain open.

**Exit checks:** an accepted quote can be delivered as tracked work; costs and payment events reconcile to an auditable history; reports respect currencies and access scope.

## Stage 15 — Expand commercial controls, integrations, reporting, and operations

- [ ] Finalize plan prices and entitlements; 14-day trial, monthly payments, and immediate workspace lock after expiry are selected. Actual prices remain operator-configurable and unset pending founder approval.
- [x] Select NCBA M-Pesa STK Push as the initial subscription rail; merchant activation, fees, settlement timings, and support ownership remain to be confirmed with NCBA.
- [ ] Add immutable billing records and provider transaction references through versioned migrations. STK payment attempts and references are implemented; webhook event history remains open.
- [ ] Implement checkout and signed, replay-protected webhooks; STK checkout and authenticated transaction-status queries are implemented. NCBA notification webhook, callback signature verification, dynamic QR, and lifecycle acceptance remain open.
- [ ] Reconcile provider events against local subscription state, expose failures for support review, and enforce entitlements server-side. Subscription expiry lock, owner billing screen, idempotent pending-payment handling, and NCBA query-based activation are implemented; production settlement reconciliation and bank acceptance remain open.
- [ ] Add premium opportunity credits only if later marketplace evidence supports them; marketplace work remains deferred.
- [x] Preserve explicit development/simulated mode that cannot be mistaken for paid status.
- [x] Design team membership and invitations for multi-user organisations; define role permissions and workspace switching before implementation.
- [x] Add invite expiry/revocation, acceptance flow, and authorization tests before enabling team access.
- [ ] Strengthen Baileys-only WhatsApp delivery with retry visibility, connection health alerts, delivery reconciliation, and an operator recovery runbook.
- [x] Replace cross-currency platform totals with grouped currency reporting or an explicit, sourced conversion policy.
- [x] Add tenant reports for quote funnel, repeat customers, revenue/receivables, and job profitability where underlying data is reliable.
- [ ] Add structured logs, error monitoring, alert thresholds, privacy-conscious tracing, support runbooks, and operational release reporting. Structured JSON logging exists; monitoring and alerts do not.
- [ ] Measure query plans, load behavior, PDF generation, and queue throughput before scaling infrastructure.
- [ ] Define retention, deletion/export, incident response, access reviews, and recurring restore exercises. Workspace JSON export exists; retention/deletion policy, access reviews, and recurring restore evidence remain open.
- [ ] Reassess shared services, storage, rate limiting, and tenant architecture against observed usage before splitting services.

**Exit checks:** any paid features are supported by observed demand and provider evidence; billing is auditable; reporting is currency-aware; integrations and operating capacity are observable and tested.

**NCBA subscription billing status:** iQuote has super-admin-managed monthly KES plan prices, NCBA STK initiation and status query, a locked-workspace payment screen, one pending payment per workspace, auditable price changes, and server-side activation only after a successful NCBA query. Production use still requires approved prices, merchant activation, a migrated production database, and controlled live payment acceptance.

**Customer invoice collection status:** businesses can configure their own NCBA Till/Paybill STK credentials, send an invoice-linked customer STK prompt, and apply confirmed payments idempotently to the invoice ledger. Notification callbacks are authenticated and hash-verified; status queries are the fallback. Production use requires each business's NCBA activation, platform encryption configuration, the callback URL registered with NCBA where notifications are enabled, and controlled live acceptance. This flow is separate from platform subscription collection. Marketplace remains deferred.

## Stage 16 — Document design, consistent branded documents, and automatic PDF attachments

Full plan, architecture, risks and phase checklists: `docs/DOCUMENT_DESIGN_PLAN.md`. Added 27 Nov 2026 as **not started**. `progress.json` has not been changed; add this stage there before using `scripts/mark-stage.mjs` for it.

- [x] Phase 0: confirm builds and tests pass, tag a rollback point, back up the production database, decide the open decisions, create feature flags (`DOCUMENT_DESIGN_ENABLED`, `SERVER_PDF_ENABLED`, `EMAIL_PDF_ATTACH_ENABLED`), and visually check the new five-template renderer.
- [x] Phase 1: additive migration and validated `documentDesign` settings (template, colour, layout, wording, logo size), design snapshots on quotes, invoices and receipts, settings API for owners and admins, tenant-isolation tests. Migration `20261127140000_document_design` plus `rollback.sql`, rehearsed on a copy of production data; settings API with reset and identity fields; backfill script; 22 API tests. Note for the release: production also needs `20261127100000` and `20261127130000`, so run `prisma migrate deploy`.
- [ ] Phase 2: server-side PDF rendering from shared blocks for quotes, invoices and receipts, with cache, timeout and safe fallback; render endpoints; numbers verified against the database; render time and memory measured. Implemented locally: shared server renderer, worker with fallback, render endpoints for quotes, invoices, receipts and public links, five golden files, and a reproducible profile script. The only memory figures so far come from a local Node v26.7.0 run (about 20 MB RSS for one line, 64 MB for 100), so the phased measurement on the deployment runtime is still open; see `docs/HANDOFF-PHASES-2-3.md`.
- [ ] Phase 3: Settings screen for documents and branding with template gallery, colour, logo upload and size, options, and a real-PDF preview for each document type. Implemented locally in `web/src/DocumentDesignSettings.tsx` with server-PDF previews and unsaved-change guards; desktop and phone visual review is still pending, so the box stays unchecked until that review is recorded. Phase 4 (server PDF downloads wired for quotes, invoices and receipts, with the browser renderer kept as the flag-off fallback) is also implemented locally.
- [ ] Phase 4: every Download PDF action uses the server renderer; old browser renderer removed only after rollout.
- [ ] Phase 5: quote, invoice and receipt emails attach the PDF automatically from the frozen snapshot; failures fall back to the link-only email and are recorded; deliverability tested.
- [ ] Phase 6: load test, monitoring and alerts, staged rollout (own workspace, pilot, everyone), user notice, flag clean-up.

**Exit checks:** one design controls the preview, download and emailed attachment for all three documents; documents sent earlier never change; a PDF failure never blocks sending; no cross-tenant access; build and tests pass.

## Automatic progress workflow

1. Work on one stage at a time, in order. A later stage may be researched, but do not mark it complete while dependencies are open.
2. For every checkbox, require a code/config artifact and the relevant passing automated check or recorded manual acceptance evidence. A file existing is not sufficient.
3. Before marking, review the stage exit checks and inspect the diff/status for accidental or unrelated changes.
4. Run `node scripts/mark-stage.mjs <stage> --verified "evidence summary"` only after the stage is fully verified. The script requires the requested stage to equal `progress.json.currentStage`, requires an evidence summary, then marks that stage's checkboxes, appends the evidence to `notes`, and advances `currentStage` to the next stage. This is an evidence-attested marker, not automatic test discovery.
5. If any check fails, leave boxes open, record the failure and next action in `progress.json.notes`, and report the blocker. Do not claim completion.
6. `progress.json.currentStage` always means the next active stage; `completedStages` lists stages already marked complete. After a successful mark, confirm both tracker files changed, then summarize evidence and the next stage.

## Deferred until validated

- [ ] Market pricing, premium opportunity credits, and paid provider access (after Stage 13 pilot evidence).
- [ ] Advanced procurement/enterprise workflows (after marketplace repeatability).
- [ ] Broad industry packs (after customer discovery for each vertical).
- [ ] eTIMS, inventory, and accounting integrations (after legal/accounting/provider requirements are established). Customer M-Pesa collection is implemented; live provider activation and acceptance remain open as recorded in Stage 14.
- [ ] Separate services or a platform rewrite (no current audit evidence justifies either).
