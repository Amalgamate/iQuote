# iQuote — Quote Lifecycle Fix Plan

Status: ready to execute
Date: 2026-12-17
Source: quote lifecycle audit (schema, `web/src/QuoteWorkspace.tsx`, `web/src/PublicQuote.tsx`, migration `20261127100000_quote_revision_publication`, `docs/audit/IQUOTE_REAUDIT_2026-11-30.md`, `api/tests/plan-enforcement.test.ts`, `api/tests/phase-5-features.test.ts`) plus external benchmarks (Stripe Quotes, Odoo, Xero, Zoho, Quotient, KRA eTIMS, Kenya Information and Communications Act).

## How to use this document

1. Work the phases in order. Each phase ends with a gate. Do not start the next phase until the gate passes.
2. One task = one branch = one pull request. Name branches `fix/QL-<id>-<slug>`.
3. Every task lists: the problem, the change, files to touch, and acceptance criteria. A task is done only when every acceptance criterion is demonstrated by an automated test or, where stated, a manual check recorded in the PR.
4. Tick the checkbox in this file in the same PR that completes the task.
5. Anything marked **VERIFY** was inferred from the client, schema or tests, not read in the server handlers (`api/src/index.ts` is 894 KB and was not read). Phase 0 resolves each one. If a VERIFY turns out to be already handled, mark the task "not needed", note the evidence, and move on.

## Progress log

Last updated: 2026-12-17. Nothing below is ticked as done because none of it has been run or tested yet (the assistant that prepared it could edit files but could not execute code or tests against this repo).

| Task | State | What exists | What is still needed |
|------|-------|-------------|----------------------|
| QL-0.1 | Prepared | `scripts/extract-quote-handlers.mjs` (writes `docs/audit/QUOTE_HANDLER_EXTRACT.md`) | Run it, then answer the eight questions in `docs/audit/QUOTE_LIFECYCLE_FACTS.md` from the extract |
| QL-0.2 | Blocked on QL-0.1 | nothing | Characterisation tests must assert real behaviour, which is unknown until QL-0.1 is answered |
| QL-0.3 | Prepared | `scripts/quote-lifecycle-baseline.sql` | Run against production-like data; save output in the PR |
| QL-1.1 data layer | Edited, unvalidated | `SUPERSEDED` added to `QuoteStatus` and `supersededAt`, `supersededByQuoteId` (+ `QuoteSupersededBy` self-relation) added to `Quote` in `api/prisma/schema.prisma`; migration SQL staged as `scripts/STAGED-20261217090000_*.sql` and `scripts/STAGED-20261217090100_*.sql`; backfill in `scripts/quote-superseded-backfill.sql` | Create the two migration folders and move the staged files in; run `npx prisma validate` and `npx prisma generate`; type-check the API for exhaustive `QuoteStatus` maps |
| QL-1.1 server and web | Not started | nothing | Needs QL-0.1 (send handler, public decision handler, status badge and list code) |
| QL-1.2, 1.3, 1.4 | Not started | nothing | Need QL-0.1 and QL-1.1 |

Do not run `scripts/quote-superseded-backfill.sql` until the server and web changes for QL-1.1 are deployed.

## Findings this plan fixes

| ID | Finding | Severity | Phase |
|----|---------|----------|-------|
| F1 | No superseded state: old versions stay Sent or Viewed after a revision is sent, which distorts dashboard and funnel numbers | High | 1 |
| F2 | "Revise" offered on APPROVED quotes with a job or invoice, with no guard or amendment path | High | 1 |
| F3 | Acceptance evidence is only `decidedAt` and `decisionComment` | High | 2 |
| F4 | No way to record an acceptance or decline on the customer's behalf (phone, WhatsApp, in person) | High | 2 |
| F5 | No quote event log (who sent, revised, decided, and when) | Medium | 2 |
| F6 | Editor totals ignore price-list discounts that the server applies | Medium | 3 |
| F7 | First autosave is a `POST` with no id; a slow network can create duplicate drafts | Medium | 3 |
| F8 | "Edit this quote" and "Revise" both shown on read-only quotes | Low | 3 |
| F9 | Revision change summary compares lines by position, not by line id; customer never sees what changed | Low | 3 |
| F10 | Revise button shown to all roles; API inventory says OWNER/ADMIN only | Medium | 1 |
| F11 | No delivery note document and no stock ledger (`stockQty` is a bare integer) | High | 4 |
| F12 | Invoices are not eTIMS-validated; no customer KRA PIN, item tax class or credit note | High | 5 |
| F13 | Approve or decline only: no "request changes", no optional lines, no decline reason | Medium | 6 |
| F14 | No test covers the full quote lifecycle; tests set status directly through Prisma | Medium | 0, all |

---

## Phase 0 — Verify and protect (do first, no behaviour change)

Goal: replace every VERIFY with a fact, and put a safety net under the lifecycle before changing it.

### [ ] QL-0.1 Read and record the server behaviour

Read these handlers in `api/src/index.ts` and write the answers into a new file `docs/audit/QUOTE_LIFECYCLE_FACTS.md` with file and line references:

1. `POST /api/quotes/:id/revisions`: what is copied; is `parentQuoteId` the previous version or the root; how `version` and `documentNumber` are assigned; role required; is a second open draft revision allowed; is it allowed on APPROVED, DECLINED and EXPIRED quotes.
2. `POST /api/quotes/:id/send`: what happens to the previous published version's `status`; how `publishedVersionId` is updated; whether it runs in a transaction.
3. Public decision handler: what it checks (status, expiry, latest version only); what it writes.
4. `PUT /api/quotes/:id`: confirm non-DRAFT quotes are rejected.
5. Convert-to-invoice and convert-to-job handlers: status requirement; what happens when the quote has a newer revision.
6. Quote creation: does the `X-IQuote-Offline-Draft` header make `POST /api/quotes` idempotent?
7. Do revisions count toward trial or plan quote limits?
8. Dashboard and report queries: which statuses they count, and whether they de-duplicate versions.

Acceptance: every VERIFY in this document is answered with evidence. Update the Findings table if any finding is already handled.

### [ ] QL-0.2 Lifecycle integration test (characterisation)

Create `api/tests/quote-lifecycle.test.ts` that drives the real HTTP routes (not Prisma) through:

1. create customer, create draft quote, send, public view (status becomes VIEWED), public approve;
2. create draft, send, revise, edit revision, send revision, open the original public link and assert it shows the revision;
3. approve, convert to invoice, assert one invoice and a second convert is rejected;
4. approve, convert to job, assert job snapshot;
5. expiry: sent quote past `validUntil` cannot be approved.

Write the tests to assert **current** behaviour, including known-wrong behaviour, with a `// KNOWN GAP QL-x.y` comment on any assertion the plan will change. Later tasks flip those assertions.

Acceptance: suite passes on `main` before any fix; added to CI.

### [ ] QL-0.3 Take a database backup and a data snapshot query

Before any migration in Phase 1 or 2, record row counts of quotes by status and the count of version chains with more than one sent version. Save the query and output in the PR. This is the baseline for the backfill check in QL-1.1.

**Gate 0:** facts file written, lifecycle test green in CI, baseline counts recorded.

---

## Phase 1 — Revision integrity (F1, F2, F10)

### [ ] QL-1.1 Add SUPERSEDED status and chain pointers

Problem: after a revision is sent, earlier versions stay SENT or VIEWED. Pending counts, pipeline value and conversion rate include them.

Change:

1. Prisma: add `SUPERSEDED` to `QuoteStatus`. Add to `Quote`: `supersededAt DateTime?` and `supersededByQuoteId String?` (relation to `Quote`, `onDelete: SetNull`). Index `[organisationId, status]` if not present.
2. Migration (`api/prisma/migrations/<timestamp>_quote_superseded`): add the enum value and columns. In the same migration, backfill: within each version chain, every version older than the chain's published version whose status is SENT or VIEWED becomes SUPERSEDED with `supersededAt = now()` and `supersededByQuoteId` set to the published version. Do not touch APPROVED or DECLINED rows. Use the chain definition recorded in QL-0.1.
3. Send handler: inside the same transaction that moves `publishedVersionId` to the new version, mark the previously published version SUPERSEDED (only if it is SENT or VIEWED).
4. Public page: a quote link always resolves to the published version. Keep that. If someone reaches a superseded row by id, show "This quote has been replaced by a newer version" with a link to the latest.
5. Quote table and quote picker: show SUPERSEDED as a muted "Replaced by vN" badge. Hide superseded rows from the default list with a "Show older versions" toggle.

Files: `api/prisma/schema.prisma`, new migration, send handler in `api/src/index.ts`, `web/src/QuoteWorkspace.tsx` (status badge, list filter), `web/src/PublicQuote.tsx`.

Acceptance:

- After sending v2, v1 is SUPERSEDED in the same transaction; a forced failure of the transaction leaves v1 unchanged.
- Backfill result matches the QL-0.3 baseline: number of rows moved equals the number of stale versions counted.
- Lifecycle test (QL-0.2 scenario 2) flips its KNOWN GAP assertion: v1 is SUPERSEDED.
- Old public links still resolve to the latest published version.

### [ ] QL-1.2 Fix dashboard and report counting

Change: every count and sum of quotes (pending, pipeline value, conversion rate, "awaiting reply") excludes SUPERSEDED rows and counts one row per version chain. Conversion rate = chains with an APPROVED version ÷ chains that had at least one version sent.

Files: dashboard and report queries (located in QL-0.1), `web/src/QuoteWorkspace.tsx` dashboard computations.

Acceptance: a test creates one quote, sends v1, revises and sends v2, approves v2, and asserts: pending 0, one approved, conversion 100% (not 50%), pipeline value counts v2 once.

### [ ] QL-1.3 Guard revising approved or converted quotes

Problem: Revise is offered on APPROVED quotes even when a job or invoice exists.

Change:

1. Server: `POST /api/quotes/:id/revisions` returns `409` with a clear code `QUOTE_HAS_DOWNSTREAM` when the quote is APPROVED and has a linked invoice or job. Revising DECLINED, EXPIRED, SENT and VIEWED stays allowed.
2. Server: only one open (DRAFT) revision per chain. A second request returns the existing draft instead of creating another.
3. UI: for an approved quote with a job or invoice, replace "Revise" with a disabled control and the text "Approved and in progress. Create a change order from the job instead." (the change-order flow itself is out of scope here; the message is the interim behaviour).
4. UI: for APPROVED quotes with no job or invoice, show a confirmation: "Revising withdraws the customer's approval. The customer will need to approve the new version."

Acceptance: tests for each case; a double click on Revise creates exactly one draft.

### [ ] QL-1.4 Align Revise permission with the API

Change: apply the role rule from QL-0.1 in both places. If members may revise, relax the API. If not, hide Revise for members. Whichever is chosen, UI and API must agree and a test must cover a MEMBER user.

**Gate 1:** all QL-1.x tests green; dashboard numbers verified against the backfilled data in a staging copy.

---

## Phase 2 — Acceptance evidence and audit trail (F3, F4, F5)

### [ ] QL-2.1 Quote event log

Change: add model `QuoteEvent` with `id`, `organisationId`, `quoteId`, `chainRootId`, `type`, `actorType` (`USER`, `CUSTOMER`, `SYSTEM`), `actorUserId?`, `actorLabel?`, `ip?`, `userAgent?`, `data Json?`, `createdAt`. Index `[organisationId, quoteId, createdAt]` and `[chainRootId, createdAt]`.

Event types: `CREATED`, `SENT`, `VIEWED`, `REVISION_CREATED`, `REVISION_SENT`, `SUPERSEDED`, `APPROVED`, `DECLINED`, `EXPIRED`, `ACCEPTANCE_REVERSED`, `CONVERTED_TO_INVOICE`, `CONVERTED_TO_JOB`, `LINK_REVOKED`.

Write the event inside the same transaction as the change it records. Expose `GET /api/quotes/:id/events` (tenant-scoped). Show it as a timeline in the quote detail view.

Acceptance: each lifecycle step in the QL-0.2 tests produces exactly one event; events are tenant-isolated (add a case to `tenant-isolation.test.ts`).

### [ ] QL-2.2 Capture acceptance evidence

Change: add to `Quote`: `acceptedByName String?`, `acceptedByContact String?`, `acceptedIp String?`, `acceptedUserAgent String?`, `acceptedVersion Int?`, `acceptedTotal Decimal?`, `acceptedContentHash String?`, `acceptedVia` enum (`CUSTOMER_LINK`, `ON_BEHALF`), `acceptedByUserId String?`.

Public approve endpoint requires `name` (min 2 characters), records IP and user agent from the request, and stores `acceptedVersion`, `acceptedTotal` and a SHA-256 of the canonical quote content (lines, quantities, prices, tax, total, validity, terms). Public page adds a required name field and a line of text stating what the person is agreeing to, including version and total.

Acceptance: approving without a name is rejected; the stored hash equals a hash recomputed from the row; the event from QL-2.1 carries the same evidence.

### [ ] QL-2.3 Record acceptance or decline on behalf of the customer

Change: new authenticated endpoints `POST /api/quotes/:id/mark-accepted` and `POST /api/quotes/:id/mark-declined`, allowed for roles per QL-1.4, valid only on the **published** version in SENT or VIEWED. Body: `via` (`PHONE`, `WHATSAPP`, `EMAIL`, `IN_PERSON`), `note` (required), optional `attachmentId` (screenshot or email). Sets `acceptedVia = ON_BEHALF`, `acceptedByUserId`, and writes the event with the note.

Add `POST /api/quotes/:id/reverse-decision` (within 24 hours, or until a job or invoice exists), writing an `ACCEPTANCE_REVERSED` event and returning the quote to SENT.

UI: add "Mark accepted" and "Mark declined" actions to the quote row menu and the read-only quote header, each opening a dialog that requires the channel and note.

Acceptance: converting to an invoice works after mark-accepted; reversal is blocked once an invoice exists; every action is in the event log.

**Gate 2:** a full audit trail can be reconstructed for any approved quote from `QuoteEvent` alone.

---

## Phase 3 — Editor correctness (F6, F7, F8, F9)

### [ ] QL-3.1 One source of truth for totals

Problem: the editor sums its own lines; the server applies price-list discounts (a test shows a unit price of 100 becoming 85).

Change: after every successful save, replace the editor's `lines` and totals with the server response (including `unitPrice`, `baseUnitPrice`, tax and total). The revision banner and send modal use the server totals. Remove the client-side total from the send modal unless the quote is unsaved.

Acceptance: with a price list that discounts, the editor total, PDF total and public page total are identical (test with Playwright or component test plus API test). Add a unit test that a printed lines' sum equals the subtotal after rounding (shared `roundMoney`).

### [ ] QL-3.2 Idempotent first save

Change: server treats `X-IQuote-Offline-Draft` as an idempotency key on `POST /api/quotes` (unique per organisation, stored on the quote, returns the existing quote on repeat). Client serialises saves: while a create is in flight, further autosaves queue and are sent as `PUT` once the id returns; never send a second `POST` for the same editor session.

Acceptance: test sends two concurrent `POST`s with the same key and gets one quote and one document number; manual check with network throttled to "Slow 3G" creates exactly one draft.

### [ ] QL-3.3 Single clear action on read-only quotes

Change: on a non-draft quote show one primary action. DRAFT: "Edit". SENT, VIEWED, DECLINED, EXPIRED: "Revise (creates version N+1)". APPROVED: governed by QL-1.3. Remove the duplicate "Edit this quote" button.

Acceptance: no read-only quote shows two edit-type buttons; copy states what will happen.

### [ ] QL-3.4 Line-id change summary and customer change note

Change: compute the revision summary by matching lines on a stable `lineKey` carried from the previous version (add `Line.lineKey` copied on fork), so a reorder is not a change. Add an optional "What changed" note (max 500 characters) the business can write when sending a revision; show it in the customer banner. Optionally pre-fill it from the computed summary.

Acceptance: reordering lines reports zero changes; added, removed and changed lines are counted correctly; the note appears on the public page.

**Gate 3:** editor, PDF and public totals match in every test; no duplicate drafts under throttling.

---

## Phase 4 — Order, delivery and stock (F11)

Design decisions to confirm before coding (write the answers at the top of the PR): which packs need goods delivery (bookshop, hardware, pharmacy, retail); whether services use job milestones instead of delivery notes (recommended: yes, keep both).

### [ ] QL-4.1 Stock ledger

Change: add model `StockMovement` (`id`, `organisationId`, `serviceItemId`, `variantId?`, `quantity` signed Decimal, `type` (`OPENING`, `PURCHASE_RECEIPT`, `SALE_DELIVERY`, `ADJUSTMENT`, `RETURN`), `refType`, `refId`, `note?`, `createdByUserId`, `createdAt`). `stockQty` becomes a derived or cached value updated only by writing movements in a transaction. Add endpoints to record an adjustment and list movements. Backfill an `OPENING` movement equal to the current `stockQty` for every tracked item.

Acceptance: stock can never change except through a movement; a concurrency test (two parallel deliveries of the last unit) results in one success and one clear "insufficient stock" error when negative stock is disallowed.

### [ ] QL-4.2 Delivery note

Change: add models `DeliveryNote` (number sequence per organisation, `quoteId?`, `invoiceId?`, `jobId?`, `customerId`, `status` `DRAFT`, `DISPATCHED`, `DELIVERED`, `CANCELLED`, `deliveredAt`, `receivedByName`, `signatureOrNote`) and `DeliveryNoteLine` (`quoteLineId`, `quantity`). Support **partial deliveries**: the sum of delivered quantities per quote line may not exceed the ordered quantity. Creating a dispatched note writes `SALE_DELIVERY` stock movements; cancelling reverses them.

UI: replace the "Delivery notes" placeholder with a list, a "Create delivery note" action on approved quotes and jobs, a printable and PDF delivery note, and "Delivered" confirmation capturing the receiver's name. Show delivery progress (ordered, delivered, remaining) on the quote detail.

Acceptance: over-delivery is rejected; two partial notes sum correctly; cancelling restores stock; a delivery note PDF renders with business branding.

### [ ] QL-4.3 Invoice policy

Change: organisation setting `invoicePolicy`: `ON_ORDER` (default, current behaviour) or `ON_DELIVERY`. With `ON_DELIVERY`, an invoice (or invoice draft) is created from delivered quantities only. Remove the one-invoice-per-quote constraint in favour of a quote-to-invoices relation, with a check that invoiced quantity per line never exceeds ordered quantity. Keep the unique guard against double-invoicing the same quantities.

Acceptance: delivering part of an order and invoicing on delivery produces an invoice for only that part; a second delivery produces a second invoice; ordered totals reconcile.

**Gate 4:** a bookshop walkthrough works end to end: booklist enquiry, quote, approval, partial delivery, stock reduced, invoice, payment.

---

## Phase 5 — Kenya tax compliance (F12)

This phase starts with a decision, not code.

### [ ] QL-5.0 Decide the eTIMS position (product owner, one page)

Choose and record in `docs/decisions/etims.md`:

- **Option A:** integrate with eTIMS through a KRA-certified route (OSCU or VSCU), so iQuote invoices are valid tax invoices.
- **Option B:** iQuote issues commercial documents only, and the product states this on every invoice screen and PDF, with a guided hand-off to eTIMS.

Check current KRA requirements and certification steps directly with KRA before choosing; the sources used for this plan were trade press and vendor guides.

### [ ] QL-5.1 Data fields (needed for either option)

Change: `Customer.kraPin String?` (validated format `A/P` + 9 digits + letter), `ServiceItem.taxCategory` and `ServiceItem.hsCode?`, and a credit-note model (`CreditNote` with lines, linked to an invoice, number sequence, reason). Show buyer PIN on quote, invoice and PDFs when present. Refunds link to a credit note.

Acceptance: PIN validation tests; credit note reduces invoice balance and is included in reports.

### [ ] QL-5.2 If Option A: eTIMS integration

Scope as a separate plan after QL-5.0: device registration, item and stock sync, invoice submission, storing control-unit number, QR code and receipt signature on the invoice, retry queue for failures, and a rule that an invoice cannot be marked issued until validated. If Option B, implement the disclaimer text and add it to the invoice template tests.

**Gate 5:** decision recorded; PIN, tax category and credit notes in place.

---

## Phase 6 — Customer decision quality (F13)

### [ ] QL-6.1 Decline reason

Change: decline requires a reason from a short list plus optional text (`PRICE`, `TIMING`, `CHOSE_OTHER`, `NO_LONGER_NEEDED`, `OTHER`). Store it and show it in reports.

### [ ] QL-6.2 Request changes

Change: add `CHANGES_REQUESTED` to `QuoteStatus`. The public page gets a third action "Request changes" with a required message. It creates a chatter message, an event, a notification to the owner, and sets status CHANGES_REQUESTED. Revising (QL-1.x) moves it back through SENT on send. Quotes in CHANGES_REQUESTED count as pending in dashboards.

### [ ] QL-6.3 Optional lines and partial acceptance

Change: `QuoteLine.isOptional Boolean` and `QuoteLine.quantityEditable Boolean`. On the public page the customer can untick optional lines and adjust quantity within limits set by the business; totals update live and the approval records exactly which lines and quantities were accepted (extend the QL-2.2 hash to cover the accepted selection). Converting to invoice or job uses the accepted selection.

Acceptance: a customer accepting 8 of 10 optional book lines produces an order of 8 lines; the stored selection hash verifies; the business sees the selection before converting.

**Gate 6:** bookshop booklist scenario passes end to end with a partial acceptance.

---

## Cross-cutting rules

- **Migrations:** every migration is additive, reversible where possible, and tested against a copy of production data. Enum additions go in their own migration.
- **Tenant isolation:** every new table carries `organisationId` and every new route is added to `tenant-isolation.test.ts`.
- **Transactions:** a status change and its event are always written together.
- **Backwards compatibility:** existing public quote links must keep working. Assert this in the lifecycle test.
- **Plan limits:** decide in QL-0.1 whether revisions count against quote quotas, and write a test for the chosen rule.
- **Reliability:** the 30 Nov re-audit flagged async handlers without error handling. Every handler touched in this plan must be wrapped so a failure returns a proper error response and never an unhandled rejection.
- **Docs:** update `README.md` status table, `docs/audit/IQUOTE_FEATURE_MATRIX.md` and the API inventory in the same PR as each phase gate.

## Definition of done for the whole plan

1. Every finding F1 to F14 is closed or has a recorded "not needed" with evidence.
2. `api/tests/quote-lifecycle.test.ts` covers create, send, view, approve, decline, expire, revise, supersede, mark-on-behalf, convert to invoice and job, delivery and partial invoicing, and passes in CI.
3. Dashboard and report numbers match a manual count on a staging copy of real data.
4. A full audit trail exists for any approved quote.
5. eTIMS position is decided and reflected in the product.
6. The bookshop booklist scenario works from enquiry to payment with partial acceptance and partial delivery.

## Suggested order and sizing

| Phase | Rough size | Depends on |
|-------|-----------|------------|
| 0 Verify and protect | 2 to 3 days | none |
| 1 Revision integrity | 3 to 4 days | 0 |
| 2 Acceptance and audit | 4 to 5 days | 1 |
| 3 Editor correctness | 3 to 4 days | 0 (can run parallel to 1 and 2) |
| 4 Order, delivery, stock | 8 to 12 days | 2 |
| 5 Compliance | decision 1 day; build size set by QL-5.0 | none for decision |
| 6 Decision quality | 5 to 7 days | 2 |

Estimates assume one developer familiar with the codebase and exclude review and staging time.
