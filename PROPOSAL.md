# iQuote — Platform Proposal

**Prepared:** 5 December 2026
**Version:** 1.0
**Status:** Internal — founder and NCBA discussion draft
**Repository state:** `main` @ `8260837`, production live at `https://iquote.trendscore.co.ke`

---

## 1. Executive summary

iQuote is a self-serve business operations platform for Kenyan SMEs, built around a single core loop: **quote → approve → deliver → invoice → get paid → know your profit.** It is a working product in production today, not a prototype — roughly 21,000 lines of API code, 55 web modules, 90 database models, 333 API routes, 77 reviewed migrations, and 466 passing automated tests.

The platform has two commercial faces:

1. **A quotation and operations workspace** that a business signs up for and uses daily (the product that exists and is sold).
2. **A marketplace and procurement layer** that connects buyers to suppliers, with booklist and scope enquiries flowing into a shared inbox (built, behind feature flags, awaiting pilot evidence).

This document does three things: it states precisely what is built and verified, it states what is not built or not yet proven, and it sets out the next commercial step — **NCBA Open Banking V2 as a settlement layer**, which changes iQuote from a system that records money to a system that moves it.

---

## 2. The problem

A Kenyan printing, branding, signage or fabrication business runs on WhatsApp, a notebook, and a spreadsheet. Specifically:

- **Quotes are written by hand** and sent as images. No version history, no audit trail, no way to prove what the customer approved.
- **Approval is verbal.** Disputes over scope are settled by scrolling back through WhatsApp.
- **Invoicing and payment are disconnected.** Money arrives by M-Pesa with no reference to an invoice, and reconciliation happens at month-end by memory.
- **Nobody knows their real margin.** Job costs — materials, labour, transport, subcontractors — live nowhere, so the owner cannot tell a profitable job from a loss-making one until it is too late.
- **Getting paid is slow.** A customer must leave the conversation, find the bank details, and pay. Every extra step costs days.

The consequence is predictable: slow cash collection, lost margin, and businesses that cannot grow because they cannot see their own numbers.

---

## 3. The product

### 3.1 The core loop

| Step | What happens | Built |
|---|---|---|
| **1. Register** | Four-step signup with email OTP verification, business setup, 14-day trial | Yes |
| **2. Configure** | Logo, currency, tax rate, document templates, payment details | Yes |
| **3. Quote** | Line items, quantities, rates, tax, discount; sequential numbering per tenant; versioned drafts | Yes |
| **4. Share** | Public token link plus branded PDF; delivery tracked | Yes |
| **5. Approve** | Customer approves or declines in a logged-out browser; decision timestamped | Yes |
| **6. Deliver** | Accepted quote becomes a tracked project with milestones and costs | Yes |
| **7. Invoice** | Invoice, delivery note and receipt generated from the same design system | Yes |
| **8. Get paid** | M-Pesa STK prompt against the invoice, confirmed and reconciled | Yes |
| **9. Understand** | Profit and loss by job, by currency, quote funnel, receivables | Yes |

### 3.2 Workspace modules (live in production)

Navigation groups as they ship today:

- **Workspace** — Overview, Inbox, Contacts, Catalogue & pricing, Procurement\*, Restocking\*
- **Sales** — Quotes, Invoices, Receipts, Delivery notes
- **Find work** — Marketplace\*
- **Deliver work** — Projects (jobs, milestones, costs, attachments, customer progress links)
- **Finance** — Books (profit & loss), Charts (chart of accounts), Expenses
- **Insights** — Reports
- **Account** — Settings

\* Behind feature flags / plan entitlements.

### 3.3 The operations desk

The single most differentiated piece of the product. Every incoming commercial conversation lands in **one inbox**, regardless of channel:

- WhatsApp messages (per-workspace linked session)
- Quote-based enquiries
- Bookshop enquiries (booklist requests)
- Scope enquiries (industry-specific request forms — printing, signage, branding, fabrication)

Each channel is a **projection**, not a parallel data store: the source record remains the truth, and the inbox is a consistent view over it. This matters commercially — a business owner does not want four apps, and a supplier does not want four reply windows.

### 3.4 AI assistance

A shared, self-hosted inference gateway serves drafting assistance across the platform:

- **Bookshop AI drafting** — a booklist pasted or photographed becomes a priced draft quote.
- **Scope AI** — an industry request form becomes a structured draft response.
- **Workspace assistant** — answers operational questions from live workspace data.

**Hard constraint, by design:** every AI-drafted price passes through `validateProposal` — the catalogue price or a number the customer wrote, and nothing else. The model is never allowed to invent a price. Where the model cannot produce structured output, a deterministic fallback answers from live database facts instead.

### 3.5 Documents

One design system controls preview, download and email attachment for **quotes, invoices and receipts** — five templates, tenant-selectable colour, logo sizing, layout and wording. Documents are frozen at send time: a quote sent in November looks the same in March, which is what makes it evidence.

### 3.6 Platform operations

- **Super-admin console** — workspace list and detail, reasoned suspend/restore, mandatory encrypted TOTP MFA, session management, delivery operations, currency-separated financial reporting, auditable activity log.
- **Live notifications** over server-sent events — bell, toast and chime react to the same event, so a customer message arriving at 09:00:05 is visible at 09:00:05.
- **PWA with offline queue** — quotes drafted offline replay when connectivity returns.
- **Data import/export** — CSV import with validation, full workspace JSON export.

---

## 4. Technical foundation

### 4.1 Stack

| Layer | Choice |
|---|---|
| Web | React 19 + TypeScript + Vite; custom CSS design system, no component framework |
| API | Node 20 + Express 4 + TypeScript (modular monolith) |
| Data | PostgreSQL 16 via Prisma 5; 90 models, 77 versioned migrations |
| Documents | `@react-pdf/renderer` — server-side rendering with a worker fallback |
| Messaging | Baileys (WhatsApp), Resend (email), SSE (in-app) |
| AI | Self-hosted Ollama (`qwen2.5:1.5b-instruct`) behind a shared gateway with per-app bearer keys |
| Delivery | Docker Compose — `iquote-db`, `iquote-api`, `iquote-web` on a single host behind Nginx + Certbot |

### 4.2 Scale of the codebase

| Measure | Count |
|---|---|
| API routes | 333 |
| Prisma models | 90 |
| Migrations (reviewed, versioned) | 77 |
| API test files / test cases | 40 / 466 passing |
| Web modules | 55 |
| API source lines | ~21,000 |

### 4.3 Multi-tenancy and security posture

- **Tenant isolation** is enforced by deriving organisation identity from the authenticated session — never from a request body — with negative tests proving one tenant cannot read, mutate or infer another's customers, quotes, services, templates or uploads.
- **Sessions** are opaque, hashed tokens in `httpOnly` cookies; bearer JWTs in the database were removed.
- **CSRF** protection via origin validation on all non-safe methods; webhook routes are exempt only where a provider signature or shared secret is verified.
- **Secrets** are encrypted at rest with AES-GCM and random IVs (tenant email keys, NCBA credentials, MFA secrets). Production refuses to start without a 32+ character signing secret.
- **Rate limiting** is database-backed (shared across instances), covering login, OTP and public endpoints.
- **Uploads** are MIME- and content-validated; SVG is rejected.

### 4.4 Delivery and operations

- **Migrations** run before new code serves traffic; `prisma db push` is prohibited in production.
- **Deploys are health-gated** and refuse a dirty or unpushed server checkout.
- **Backups** cover PostgreSQL and uploaded media together, with checksums, retention tiers and a rehearsed restore.
- **CI** runs type checks, lint, the full test suite and production builds against a PostgreSQL service container.

---

## 5. What is verified, and what is not

Stated plainly, because a proposal that overstates readiness is worth nothing.

### Verified

- Core loop end to end: register → verify → configure → quote → share → approve → PDF.
- 466 automated tests passing, including tenant-isolation, authorization, upload rejection and quote-math suites.
- Both type checks clean; production web build succeeds.
- Production live with three healthy containers; `/health` reports database connectivity; live notification stream reachable and correctly authenticated.
- Quote math deterministic: decimal precision, tax-before-discount policy, round-half-up with epsilon, `Decimal(14,2)` storage.

### Open — engineering

| Item | State |
|---|---|
| Verified production email sender | Code complete; no production Resend sender configured, so deliverability is unproven |
| Marketplace pilot evidence | Framework ready; no founder-run pilot, no GO/NARROW/STOP decision |
| Refund rails and policy | External refunds recorded; no provider-backed refund flow |
| Monitoring and alerting | Structured JSON logs exist; no alerting thresholds or tracing |
| Retention and deletion policy | Workspace export exists; policy and access reviews open |
| File sizes | `api/src/index.ts` (14,533 lines) and `QuoteWorkspace.tsx` (2,834 lines) need domain splitting |

### Open — commercial

- Plan prices are operator-configurable and **not yet finally set**.
- NCBA merchant activation for customer invoice collection is pending on the bank side.
- Team membership and invitations are built; broader commercial packaging is not.

---

## 6. Commercial model

| Tier | Positioning | Entitlements |
|---|---|---|
| **Starter** | Solo operator quoting daily | Quotes, customers, catalogue, three document templates |
| **Growth** | Small team with jobs and costs | Adds projects, expenses, profit & loss, booklist and scope requests, two premium templates |
| **Team** | Multi-user business | Adds team seats, all templates, marketplace and procurement modules, higher AI drafting allowance |

Billing is **M-Pesa STK Push per period** — a customer-authorised payment, not an automatic recurring charge. Workspace locks on expiry except the billing screen. This is a deliberate choice for the Kenyan market, where card penetration is low and M-Pesa is the default.

Add-ons: AI drafting allowance (100 drafts/month included, then credit packs), featured marketplace listings, lead credits.

---

## 7. The NCBA opportunity — settlement layer

### 7.1 What has been offered

NCBA has issued UAT credentials for **Open Banking V2** (guide v3.1, 98 test cases, callback-enabled Postman collection). The capabilities span payment services (EFT, RTGS, PesaLink, NCBA transfers, M-Pesa, Airtel Money, M-Shwari, LOOP, international), bills and utilities (Lipa na M-Pesa, KPLC, Nairobi Water, airtime, float), statutory payments (KRA, SHIF, eCitizen), validation (Hakikisha, PesaLink account and phone) and account information (mini-statement, statement, transaction status, Transaction Checker).

### 7.2 Why this matters more than another payment button

iQuote today records money. Open Banking V2 lets iQuote **move** money, with a settlement trail. Three consequences:

1. **Supplier payouts become a product.** The platform already models suppliers, expenses and job costs with no way to pay anyone. Bank-to-wallet and PesaLink close that loop.
2. **Reconciliation becomes automatic.** Statement and mini-statement ingestion replaces month-end guesswork.
3. **The marketplace gains settlement.** A buyer selecting a supplier proposal can pay through the platform rather than around it — which is the only way marketplace fees become collectable.

### 7.3 The settlement model: one platform Paybill in, instant payouts out

**Decision taken 5 December 2026: the hybrid model.** One collection point operated by iQuote, with disbursement on the merchant's behalf.

**Why not one till per merchant.** Each till is a bank process, and each merchant needs their own STK credentials. Onboarding a customer becomes a bank ticket — which is precisely the friction this integration exists to remove.

**Why a Paybill and not a till for the platform.** A till has no account field: every payment looks identical, and an incoming M-Pesa payment cannot be attributed to an invoice without a human reading timestamps. A Paybill carries a free-form account number per transaction, which is what makes automatic reconciliation possible. The platform therefore runs **one Paybill**, with a structured reference per payment:

```
IQ-{workspaceCode}-{invoiceNo}      e.g.  IQ-2K4X-1042
```

Under 20 characters, uppercase, no spaces. One string identifies the workspace and the invoice, so a payment is attributable the moment it arrives.

**The critical constraint.** Open Banking V2 pays **out of an NCBA debit account** — it is a disbursement product, not a collection product. The hybrid therefore has two distinct legs, and the collection leg is still ordinary STK/M-Pesa collection:

| Leg | Mechanism | Direction |
|---|---|---|
| **Collection** | One platform Paybill, `AccountNo` = structured reference | Money in |
| **Settlement** | Paybill settles to the NCBA debit account | Internal |
| **Disbursement** | Bank-to-wallet / PesaLink from that debit account | Money out |

#### Two money flows, deliberately kept separate

The three legs above describe **merchant money**. iQuote also collects **its own revenue**, and that flow is not a leg of the same pipeline — it is a parallel, independent one. The two are kept apart on purpose.

| | **Flow A — platform revenue** | **Flow B — merchant collection** |
|---|---|---|
| **Whose money** | iQuote's | The merchant's customer's |
| **Payer** | Workspace owner, or a supplier buying a plan / lead pack | The merchant's own customer, against an invoice |
| **Merchant identity** | iQuote's, from `PlatformNcbaConfig` | The merchant's own till or paybill, from `TenantPaymentSettings` |
| **Ledger** | `BillingPayment`, `SupplierBillingPayment` | `InvoicePaymentAttempt` → `Invoice.amountPaid` / `balanceDue` |
| **Disbursement** | **None** — settles to iQuote's bank account by ordinary NCBA sweep | Required — this is what Open Banking V2 is for |
| **Depends on NCBA approval** | **No** | **Yes** |

**Why they stay separate.** Flow A has no payee to disburse to: the money belongs to iQuote on arrival and the only counterparty is the bank's own settlement cycle. Routing it through the disbursement pipeline would add a failure mode — a payout instruction, a name-validation call, a callback to reconcile — with no possible benefit. It would also blur the regulatory line, because Flow A is plainly revenue while Flow B is iQuote handling third-party funds.

The practical consequence is a useful one: **Flow A is already live and is not blocked on NCBA.** Subscription and supplier billing work today against the existing NCBA collections gateway. Whatever NCBA decides about Open Banking affects Flow B only, so the revenue side does not wait on the agency question in 7.7.

**One consequence worth stating.** Flow A must keep its own merchant identity and its own callback handling. It must never be pointed at the Flow B paybill, because a single shortcode serving both flows would make every incoming payment ambiguous between "revenue" and "merchant money held in trust".

**What the hybrid requires, which must be agreed with NCBA in writing:**

1. **Agency position.** Customer money lands in iQuote's account before reaching the merchant. iQuote is therefore holding third-party funds and must be either an approved agent or operate against a pre-funded float. This is the single largest open question and it is a regulatory one, not a technical one.
2. **Same-account settlement.** If the Paybill settles into the same NCBA account that disburses, settlement is an intra-bank transfer. If it settles elsewhere, there is a funding gap that must be modelled.
3. **Merchant-visible branding.** Customers will see the M-Pesa prompt's merchant name. If that name is iQuote's rather than the merchant's, a meaningful share of merchants will refuse the product. A sub-merchant or aggregator arrangement resolves this and is a commercial requirement, not a nicety.
4. **A merchant ledger.** Balances, an instruction record, **dual approval**, a **daily limit** and a kill switch. None of this exists in the codebase today.
5. **The KES 250,000 per-transaction cap** on bank-to-wallet forces chunking, or a PesaLink/RTGS fallback above it.

**Recommendation:** build **iQuote's own payout leg first** — paying suppliers, refunding customers, reimbursing staff from the single debit account. It is the same code the merchant flow will use, it is usable immediately, and it proves the treasury mechanics before a single merchant is onboarded.

**Existing code impact.** `api/src/index.ts` currently treats TILL as the default merchant type and hard-codes `880100` for till merchants at line 2530, while the STK call at line 12802 derives the paybill from settings. Under the Paybill model the default inverts: `merchantType = 'PAYBILL'`, `AccountNo` = the structured reference, and the `880100` hard-code is removed — which also eliminates the drift risk where the two paths disagree and silently drop payments.

This change applies to **Flow B only**. Flow A (`api/src/ncba-client.ts`, `POST /api/billing/stk`, the supplier billing routes) is a separate client against the collections gateway and is left as it is.

### 7.4 Rail selection

| Rail | Speed | Cap | Use in iQuote |
|---|---|---|---|
| **Bank-to-wallet (M-Pesa/Airtel)** | Real-time | KES 250,000 | **Primary payout rail** — supplier and refund payments to phones |
| PesaLink | Immediate, 24/7 | 999,999 | Payouts to supplier bank accounts |
| IFT (NCBA→NCBA) | Real-time, 24/7 | none | Merchant accounts held at NCBA |
| EFT | T+1 | 999,999 | Batch payout runs |
| RTGS | ~3h, 15:00 cut-off | none | Large payments; needs purpose codes and settlement awareness |
| Lipa na M-Pesa | — | — | Collection to a paybill, not a payout — this is the **collection** leg |
| IMT routes | — | — | **Out of scope** — iQuote has no remittance customers |

### 7.5 What must change in the existing code

| Finding | Severity | Action |
|---|---|---|
| Existing NCBA client targets the **legacy collections gateway** (`c2bapis.ncbagroup.com`) with Basic→Bearer auth and no `Ocp-Apim-Subscription-Key`. It will not authenticate against Open Banking UAT. | Blocker | New client module; do not adapt the old one |
| The existing webhook expects XML/M-Pesa-shaped JSON and returns 400 on mismatch. V2 callbacks are JSON and must be acknowledged with 200 **before** processing. | Blocker | New callback endpoint, acknowledge-then-process |
| Webhook hard-codes shortcode `880100` while the STK call derives the paybill from settings — the two can drift and silently drop payments. | High | Invert to Paybill default; one source for the shortcode |
| `resultCode 115` means *already processed*, not success. Current client treats anything but `0` as failure. Validation errors arrive with HTTP 200; business rejections with HTTP 500. | High | Typed error mapping across families A/B/C/V/ENQ/Q and E1–E8 |
| PesaLink requires the same value in `TransactionID` **and** `channelReference`. | Medium | Reuse the existing idempotency key as the single reference |
| Callback authenticity per guide §9.8 is *match FT + client reference against a payment we sent, then confirm on Transaction Checker* — not a signature check. | High | Implement the guide's model, not a hash check |
| "Validate before you pay" (R8) means every payout form needs a validation step that stores `validationId` and the returned beneficiary name. | Medium | UI and API change |

### 7.6 Delivery plan

| Phase | Scope | Outcome |
|---|---|---|
| **1 — Plumbing** | Token manager with expiry refresh, subscription-key header, typed error mapper, JSON callback endpoint (200-then-process, idempotent on FT), sandbox harness | Ready to run UAT the day the IP is whitelisted |
| **2 — One rail** | PesaLink or bank-to-wallet, end to end: validate → pay → store FT → callback → Transaction Checker polling | "Pay supplier" shipped, with dual approval and limits |
| **3 — Reconciliation** | Statement ingestion, daily reconciliation, variance reporting | Month-end becomes automatic |
| **4 — Merchant settlement** | Merchant ledger, balances, per-merchant limits, chunking above 250k | Hybrid model commercially viable |

### 7.7 Requests to NCBA

Full email draft: `docs/NCBA-OPENBANKING-EMAIL.md`.

1. **Whitelist `185.127.16.124`** for UAT (and production when ready).
2. **Register the callback URL** `https://iquote.trendscore.co.ke/api/webhooks/ncba/openbanking`.
3. **Confirm the live base URL** — the guide says `openbankingtest.api.ncbagroup.com`; the Postman collection says `openbanking-test.mau.ncbagroup.com`.
4. **Confirm approval for disbursement on behalf of third parties** — name it explicitly. This decides the hybrid model's legality.
5. **Confirm the platform Paybill settles into the disbursement account**, and whether a sub-merchant or aggregator arrangement is available so the prompt shows the merchant's trading name.
6. **Confirm the bank-to-wallet minimum**, and whether the KES 250,000 limit is per transaction or per day.
7. **Confirm which PesaLink field is checked for duplicates** (`TransactionID` or `channelReference`), and the timeout-then-resend rule (R4).
8. **Request the PesaLink participant code list, RTGS purpose codes, and current UAT test data** (supplied at onboarding).
9. **Confirm the subscription-key rotation policy.**
10. **Rotate the UAT credentials** shared over email once testing completes.

### 7.8 Risks

| Risk | Impact | Mitigation |
|---|---|---|
| iQuote treated as holding customer deposits | Regulatory | Written agency arrangement with NCBA; funds settled same day |
| Payout bug moves real money irreversibly | Severe | Dual approval, daily caps, per-beneficiary allowlist, kill switch — before the first merchant |
| 98 UAT cases underestimated | Schedule | Budget explicitly; treat the execution record as a deliverable |
| Baileys is an unofficial WhatsApp library | Product | Accepted risk; numbers can be banned. Inbox supports other channels |
| Single-host deployment | Availability | Backups and restore rehearsed; vertical scaling available |

---

## 8. Roadmap

| Horizon | Work | Commercial meaning |
|---|---|---|
| **Now → Jan 2027** | Verified email sender; monitoring and alerting; refund policy; domain split of the API and quote workspace | Platform is supportable at scale |
| **Q1 2027** | NCBA Open Banking: plumbing, then PesaLink/bank-to-wallet payout leg | "Pay supplier" and "refund" ship |
| **Q2 2027** | Reconciliation and statement ingestion; merchant settlement ledger | Marketplace fees become collectable |
| **Q2–Q3 2027** | Marketplace pilot against pre-agreed thresholds; GO/NARROW/STOP decision | Demand evidence before further build |
| **Q3 2027 →** | Industry packs, eTIMS, inventory | Vertical depth after validation |

Sequencing rule: **no marketplace build work before pilot evidence**, and **no merchant settlement before the payout leg is proven on ourselves**.

---

## 9. Summary of what is built

| Area | Status |
|---|---|
| Quotation, versioning, public approval | Production |
| Branded PDF documents (quotes, invoices, receipts) | Production |
| Contacts, catalogue, price lists | Production |
| Projects, milestones, costs, customer progress links | Production |
| Invoices, payments, allocations, refunds, reconciliation events | Production |
| Expenses, profit & loss, chart of accounts | Production |
| Reports (funnel, receivables, job profitability, currency-aware) | Production |
| Team, roles, invitations | Production |
| Unified inbox (WhatsApp, quote, bookshop, scope) | Production |
| AI drafting with price-safety guardrails | Production |
| Marketplace, procurement, restocking | Built, feature-flagged, awaiting pilot |
| NCBA M-Pesa collection — merchant invoices (Flow B) | Production, pending merchant activation |
| NCBA M-Pesa collection — platform subscriptions and supplier billing (Flow A) | Production, pending merchant activation |
| NCBA Open Banking V2 (payouts, reconciliation) | **Not started** — UAT credentials received |
| Monitoring, alerting, tracing | Not built |
| Retention, deletion, access review policy | Not built |

---

## Appendix A — Settlement flows

### A.1 The hybrid settlement model

This appendix covers **Flow B (merchant collection)** only. Flow A (platform revenue) is a separate, simpler flow with no disbursement leg — see 7.3.

```
  COLLECTION                SETTLEMENT              DISBURSEMENT
  ──────────                ──────────              ────────────

  Customer ──M-Pesa──►  iQuote Paybill ──internal──►  NCBA debit account
                        AccountNo:                    9115310018
                        IQ-{ws}-{invoice}
                                                            │
                                    ┌───────────────────────┴──────────────────┐
                                    ▼                                          ▼
                            Bank-to-wallet                              PesaLink
                            M-Pesa / Airtel                             bank accounts
                            real time, max 250k                         immediate, max 999,999
                                    │                                          │
                                    ▼                                          ▼
                            Merchant wallet /                         Merchant bank
                            supplier phone                            account
```

One Paybill in, one debit account held, many payouts out. Onboarding a merchant means adding a beneficiary — no bank ticket, no per-merchant credentials.

### A.2 Payout lifecycle

Every payout passes through five stages. Stages 1–3 are not settlement.

| Stage | Source | Tells us | Final? |
|---|---|---|---|
| 1. Validate | Hakikisha / PesaLink validation | The recipient exists; returns the beneficiary name | No |
| 2. Submit | `POST /MobileB2WPayment/mobileb2wpayment` | A unique reference was sent | No |
| 3. Accepted | Synchronous response | Accepted and posted; returns the **FT reference** | **No** |
| 4. Resolve | Callback, or Transaction Checker poll | Processing status | No, until final |
| 5. Confirm | Transaction Checker `isSuccessful` | The authoritative outcome | **Yes** |

**Rules that must not be broken:**

- **Code 115 is not success.** A repeated reference returns HTTP 200 with `resultCode 115` and the original FT. Reconcile on the returned FT; never record a second payment.
- **Never resend with a new reference after a timeout** (R4). Query `/TransactionStatusQuery/transactionstatusquery` with the client reference first; if found, take the FT from `CoreReference`; if not found, resend with the **same** reference.
- **Never trust the callback alone.** Per guide §9.8, a callback is only accepted if its FT and client reference match a payment we sent, and the result is then confirmed on the Transaction Checker. Acknowledge with HTTP 200 immediately, process afterwards.
- **Status reads come in batches.** A Transaction Checker 404 means "not yet known", not "failed".
- **Poll cadence:** from 30 seconds after submission, every 30 seconds, up to 10 minutes for real-time rails. RTGS and EFT follow settlement windows instead.

### A.3 Daily reconciliation

```
  NCBA statement ──┐
                   ├──►  Match on FT reference  ──►  Matched   ──►  close record
  iQuote ledger ───┘            + amount                  │
                                                          ▼
                                                      Variance ──► investigate
                                                                   with NCBA
```

The statement is the authority. When the ledger and the bank disagree, the ledger is corrected — never the reverse, and never by automatically resending a payment.

### A.4 Rail selection

| Rail | Speed | Ceiling | Use |
|---|---|---|---|
| **Bank-to-wallet** | Real time | KES 250,000 | Primary payout — phones |
| **PesaLink** | Immediate, 24/7 | KES 999,999 | Payouts to bank accounts |
| **NCBA internal (IFT)** | Real time, 24/7 | none | Merchants banking with NCBA |
| **EFT** | T+1 | KES 999,999 | Scheduled batch runs |
| **RTGS** | ~3h, 15:00 cut-off | none | Large payments; purpose code required |
| Lipa na M-Pesa | — | — | Collection leg only |
| IMT routes | — | — | Out of scope |

---

## Appendix B — Repository map

```
api/src/            Express API, 14,533-line index.ts plus 28 domain modules
api/prisma/         schema.prisma (90 models), 77 migrations
web/src/            55 React modules
deploy/             deploy.sh, nginx configs, SSL provisioning, backup/restore
docs/               product plans and audits
docs/audit/         codebase, database, security, UI and feature-matrix audits
CHECKLIST.md        stage-by-stage delivery plan with acceptance criteria
progress.json       machine-readable stage tracker
```

## Appendix C — Source documents

- `CHECKLIST.md` — stages 0–16 with exit criteria and verification evidence
- `docs/audit/IQUOTE_SECURITY_AUDIT.md` — security findings and remediation state
- `docs/audit/IQUOTE_FEATURE_MATRIX.md` — feature-by-feature status
- `docs/DOCUMENT_DESIGN_PLAN.md` — document design system phases
- NCBA Open Banking V2 Client UAT Guide v3.1 (5 December 2026)
- NCBA Open Banking V2 Callback-Enabled Postman Collection (UAT v3)
- `docs/NCBA-OPENBANKING-EMAIL.md` — email to NCBA covering whitelisting, callback registration and the Paybill model
