# iQuote — Feature Matrix
*Status key: ✅ Working | ⚠️ Partial / Unverified | 🔶 Implemented but gated (feature flag / plan / credentials) | ❌ Not built | 📋 Designed only*

---

## Onboarding & Registration

| Feature | Status | Evidence | Source |
|---|---|---|---|
| Marketing landing page | ✅ Working | Multi-section React page with personas, pricing, FAQ | `web/src/MarketingSite.tsx` |
| Email OTP registration | ✅ Working | 4-step flow: name/email/pwd → OTP verify → business details → plan | `MarketingSite.tsx`, `POST /api/auth/register` |
| OTP rate limiting | ✅ Working | DB-backed, 5 attempts, 15-min lock | `LoginAttempt` model, `api/src/index.ts` |
| OTP delivery by email | 🔶 Credential-gated | Code works; shown on screen in dev (no RESEND_API_KEY set locally) | `README.md`, `progress.json` Stage 11 note |
| Business type selection | ✅ Working | 16+ types in `MarketingSite.tsx` dropdown including 10 new types | `MarketingSite.tsx` line ~522 |
| Industry pack seeding | ✅ Working | `ensureIndustryDefaults()` creates ServiceItems + QuoteTemplates on registration | `api/src/industry-packs.ts`, `api/src/index.ts` |
| 14-day trial activation | ✅ Working | Subscription row created with TRIALING status; trial gets Growth entitlements | `Subscription` model, `plans.ts` |
| Trial cap (7 quotes + 7 invoices) | ✅ Working | Monotonic counters; `reserveTrialSlot()` with row-level lock | `Subscription.trialQuotesUsed`, `plans.ts` TRIAL_LIMITS |
| Welcome email | 🔶 Credential-gated | Email template exists; not sent without RESEND_API_KEY | `email-templates.ts` |
| Subdomain assignment | ✅ Working | `Organisation.subdomain` set; Nginx wildcard config exists | `Organisation.subdomain`, `deploy/nginx-wildcard.conf` |
| Country / currency pre-fill | ✅ Working | Country → currency pre-filled (KES for Kenya) | `MarketingSite.tsx` africanMarkets array |
| African market support | ✅ Working | 26 countries + currencies in onboarding | `MarketingSite.tsx` |

---

## Business Workspace — Navigation

| Screen | Status | Notes |
|---|---|---|
| Overview / Dashboard | ✅ Working | Stat cards, chart with range selector (7D/30D/90D/1Y), upcoming quotes |
| Quotes | ✅ Working | Full CRUD, status badges, pagination, search |
| Customers | ✅ Working | CRUD, archive/restore, search |
| Catalogue | ✅ Working | CRUD with categories, kind (SERVICE/PRODUCT), search |
| Jobs | ✅ Working | Plan-gated (GROWTH+); job CRUD, milestones, costs, activity, attachments |
| Finance (Invoices) | ✅ Working | Plan-gated (GROWTH+); full invoice lifecycle, M-Pesa STK, receipts |
| Reports | ✅ Working | Plan-gated (GROWTH+); quote funnel, repeat customers, revenue, job profitability |
| Team | ✅ Working | Plan-gated (GROWTH+); invite/accept/revoke, role management |
| Settings | ✅ Working | Business profile, logo, email, payment, document design |
| Market | ❌ Not built | Sidebar entry exists per CHECKLIST.md; no backend |
| Proposals | ❌ Not built | Sidebar entry exists per CHECKLIST.md; no backend |

---

## Quote Workflow

| Feature | Status | Evidence |
|---|---|---|
| Create draft quote | ✅ Working | Line items, customer, currency, valid-until, notes, terms |
| Sequential document numbering | ✅ Working | Race-safe per org/year via `QuoteSequence` with `SELECT...FOR UPDATE` |
| Quote math (subtotal/tax/total) | ✅ Working | `roundMoney()`, tax-before-discount, deterministic rounding |
| Catalogue item insertion | ✅ Working | Items selectable from ServiceItem catalogue in editor |
| Quote template | ✅ Working | Pre-fill from QuoteTemplate with editable line items |
| Draft persistence / autosave | ✅ Working | PUT immediately on change |
| Public share link | ✅ Working | Token generated; unauthenticated access via `/quote/:token` |
| Send quote by email | 🔶 Credential-gated | API and UI complete; requires RESEND_API_KEY in env |
| Delivery status tracking | ✅ Working | PENDING → SENT → DELIVERED/BOUNCED; resend button |
| PDF download (browser) | ✅ Working | `@react-pdf/renderer`, QuotePdf.tsx, PDFDownloadLink |
| PDF download (server) | 🔶 Flag-gated | `SERVER_PDF_ENABLED=1` required; server renders via `pdf-service.tsx` |
| PDF email attachment | 🔶 Flag-gated | `EMAIL_PDF_ATTACH_ENABLED=1` + `SERVER_PDF_ENABLED=1` required |
| Print | ✅ Working | `window.print()` triggered from public quote page |
| Public quote view (customer) | ✅ Working | Token auth, VIEWED status recorded, mobile-responsive |
| Quote expiry enforcement | ✅ Working | SENT/VIEWED → EXPIRED after `validUntil`; enforced at decision time |
| Customer approve/decline | ✅ Working | Decision with optional comment; 409 on already-decided quotes |
| Repeat decision prevention | ✅ Working | Only SENT/VIEWED status allows decision |
| Quote revisions | ✅ Working | Creates new Quote row (parent/child linked), immutable after sending |
| Token revoke | ✅ Working | `POST /api/quotes/:id/revoke-link` |
| Quote conversation (chatter) | ✅ Working | Thread visible to both sides; notifications generated |
| Decision email notification to owner | 🔶 Credential-gated | Email template and send code exist |
| Document design customization | 🔶 Flag-gated | `DOCUMENT_DESIGN_ENABLED=1`; 5 templates, brand colour, logo, layout options |
| Design snapshot frozen at send | ✅ Working | `Quote.designSnapshot` stored at send/share time |
| QR code on documents | ✅ Working | Generated via `qrcode` package |

---

## Customer Experience (Public)

| Feature | Status | Evidence |
|---|---|---|
| View quote without account | ✅ Working | Public token route `/api/public/quotes/:token` |
| Approve / decline | ✅ Working | `POST /api/public/quotes/:token/decision` |
| Download PDF | ✅ Working | Public PDF endpoint (uses designSnapshot) |
| Conversation / messages | ✅ Working | Public message posting; polling every 30s |
| Payment request (M-Pesa STK) | 🔶 Credential-gated | Sent via invoice STK; customer authorizes on phone |
| View job progress | ✅ Working | Public job progress page via `/job-progress/:token` |
| View invoice | ✅ Working | Linked from public quote page via `PublicProjectDetails.tsx` |
| Receipt download | ✅ Working | PDF receipt after payment |
| Account creation by customer | ❌ Not built | Customers are referenced by email only; no customer portal login |

---

## Invoicing & Finance

| Feature | Status | Evidence |
|---|---|---|
| Create invoice (standalone or from job/quote) | ✅ Working | `POST /api/invoices` or `POST /api/jobs/:id/invoice-draft` |
| Invoice status lifecycle | ✅ Working | DRAFT → SENT → PARTIALLY_PAID → PAID/OVERDUE/CANCELLED |
| Record manual payment | ✅ Working | Method, amount, date, reference |
| PDF invoice download | ✅ Working | Server-rendered (flag-gated) or browser fallback |
| Email invoice | 🔶 Credential-gated | InvoiceDelivery tracking exists |
| M-Pesa STK Push (customer pays invoice) | 🔶 Credential-gated | NCBA integration built; requires merchant activation |
| Deposits | ⚠️ Partial | Schema fields exist; `depositRequired`/`depositPaid`; UI partial |
| Payment refunds | ✅ Working | Append-only ledger; reduces balance |
| Payment reallocation | ✅ Working | Move payment between invoices (same customer, same currency) |
| Receipt PDF + email | ✅ Working | `ReceiptDelivery` model; `ReceiptPdf.tsx` |
| Invoice reconciliation (manual) | ✅ Working | `InvoiceReconciliation` model; balance correction |
| Invoice/payment audit trail | ✅ Working | `PaymentAllocation` ledger; immutable events |
| Revenue reports | ✅ Working | By currency, invoice vs. collected |

---

## Jobs

| Feature | Status | Evidence |
|---|---|---|
| Convert approved quote to job | ✅ Working | `POST /api/jobs` with quoteId; snapshot stored |
| Job status lifecycle | ✅ Working | PLANNED → IN_PROGRESS → COMPLETED / ON_HOLD / CANCELLED |
| Milestones (with due dates) | ✅ Working | CRUD + customer visibility flag |
| Cost tracking | ✅ Working | 5 categories; multi-currency; actor + timestamp |
| Job activity history | ✅ Working | Immutable `JobActivity` rows on status changes / cost adds |
| Private file attachments | ✅ Working | Authenticated download; stored in `uploads/` |
| Public customer progress page | ✅ Working | Token-gated `/job-progress/:token` |
| Job profitability report | ✅ Working | Estimated vs. actual costs; multi-currency safe |
| Team member assignment | ✅ Working | `ownerId` on job; role checks via `requireAuth` |

---

## Team Management

| Feature | Status | Evidence |
|---|---|---|
| Invite team member by email | ✅ Working | `POST /api/team/invitations`; email sent (credential-gated) |
| Accept invitation | ✅ Working | Token-based acceptance; user registered or linked |
| Revoke invitation | ✅ Working | `POST /api/team/invitations/:id/revoke` |
| Team roles (OWNER / ADMIN / MEMBER) | ✅ Working | `requireTeamRole` middleware enforced |
| Change member role | ✅ Working | OWNER only |
| Remove member | ✅ Working | OWNER only |

---

## Subscription / Billing

| Feature | Status | Evidence |
|---|---|---|
| 3-tier plan (Starter / Growth / Team) | ✅ Working | `plans.ts`; prices set (800 / 1,500 / 4,500 KES/mo) |
| Plan entitlements enforced | ⚠️ Partial | Quote/email limits enforced; Jobs/Reports/M-Pesa not yet blocked on Starter (noted in PLANS.md) |
| Trial expiry sweep | ✅ Working | Background task every 15 min; atomic status flip |
| Trial cap emails | 🔶 Credential-gated | Email templates exist; require RESEND_API_KEY |
| M-Pesa STK subscription payment | 🔶 Credential-gated | NCBA integration built; requires merchant activation |
| Workspace lock on expiry (BillingGate) | ✅ Working | 402 response triggers BillingGate.tsx |
| Workspace suspension by admin | ✅ Working | BILLING or POLICY suspension codes |
| Plan price management (superadmin) | ✅ Working | `PUT /api/superadmin/billing/prices` |

---

## Document Design

| Feature | Status | Evidence |
|---|---|---|
| 5 PDF templates | 🔶 Flag-gated | modern, classic, minimal, compact, bold; plan-gated by tier |
| Brand colour | ✅ Working | With contrast warning |
| Logo scale slider | ✅ Working | 50–150% |
| Layout controls | 🔶 Flag-gated | Header/table/total/spacing/typeface per template |
| Show/hide fields | 🔶 Flag-gated | Tax, unit, total-in-words, KRA PIN, payment box, QR, terms, acceptance |
| Custom footer/titles/terms | 🔶 Flag-gated | Text limits defined |
| PDF preview in settings | 🔶 Flag-gated | Calls server-side render endpoint |
| Design snapshot frozen at send | ✅ Working | Stored in Quote/Invoice/Payment.designSnapshot |

---

## Industry Packs & Catalogue

| Pack | Status | Items |
|---|---|---|
| Handyman | ✅ Seeded | 5 services, 2 templates |
| Plumbing | ✅ Seeded | 5 services, 2 templates |
| Electrical | ✅ Seeded | 5 services, 2 templates |
| Cleaning | ✅ Seeded | 5 services, 2 templates |
| Construction | ✅ Seeded | 5 services, 2 templates |
| Retail | ✅ Seeded | 4 services, 1 template |
| Bookshop / Stationery | ✅ Seeded | 55+ products (textbooks Gr 1-8, stationery, school supplies, reference), 2 templates |
| Hardware Store | ✅ Seeded | 14 products, 1 template |
| Pharmacy / Chemist | ✅ Seeded | 12 products, 1 template |
| Restaurant / Catering | ✅ Seeded | 11 items, 2 templates |
| Auto Repair / Garage | ✅ Seeded | 12 items, 1 template |
| Salon / Barbershop | ✅ Seeded | 11 items, 1 template |
| Tailoring / Fashion | ✅ Seeded | 10 items, 1 template |
| Printing Services | ✅ Seeded | 10 items, 1 template |
| Event Planning | ✅ Seeded | 10 items, 1 template |
| Photography | ✅ Seeded | 10 items, 1 template |
| General (fallback) | ✅ Seeded | 4 services, 2 templates |

---

## AI & Document Processing

| Feature | Status | Evidence |
|---|---|---|
| AI quote drafting (tool definition) | 📋 Designed only | `ai-quote.ts` has full Anthropic tool schema + validator; no live endpoint |
| Snap to Quote | ❌ Not built | No image upload → product extraction pipeline |
| OCR integration | ❌ Not built | No OCR library or service configured |
| AI provider integration | ❌ Not built | No ANTHROPIC_API_KEY or OPENAI_API_KEY in `.env.prod.example` |
| Chatbot widget | ⚠️ Partial | `ChatbotWidget.tsx` on marketing site uses local FAQ database, not live AI |

---

## Super Admin

| Feature | Status | Evidence |
|---|---|---|
| Platform statistics | ✅ Working | Orgs, users, quotes, revenue overview |
| Workspace list + detail | ✅ Working | Search, pagination, recent activity |
| Workspace lifecycle (suspend/archive/delete) | ✅ Working | With reason and audit log |
| Session management | ✅ Working | View, revoke single/all sessions per user |
| TOTP MFA enforcement | ✅ Working | Required for superadmin login; cannot be disabled |
| Audit log | ✅ Working | `SuperadminAuditEvent`; paginated search |
| Operations dashboard | ✅ Working | DB health, Resend status, webhook processing |
| Revenue reports | ✅ Working | By currency; invoice vs. collected |
| Plan price management | ✅ Working | Set Starter/Growth/Team prices |
| NCBA platform config | ✅ Working | Set/update encrypted NCBA credentials |
| Webhook reprocessing | ✅ Working | Retry failed Resend webhook events |
| Product update publishing | ✅ Working | Broadcast to all users' notification feeds |
| Business type management | ❌ Not built | Types are hardcoded in frontend dropdowns |
| Category management | ❌ Not built | Categories are free-text in ServiceItem |
| Industry pack management | ❌ Not built | Packs hardcoded in `industry-packs.ts` |
| User promotion script | ✅ Working | `scripts/promote-superadmin.mjs` |

---

## Infrastructure & Operations

| Feature | Status | Evidence |
|---|---|---|
| Docker Compose (dev) | ✅ Working | `docker-compose.yml` |
| Docker Compose (production) | ✅ Working | `docker-compose.prod.yml` |
| CI pipeline | ✅ Working | `.github/workflows/ci.yml`; tsc + vitest + build |
| Prisma migration history | ✅ Working | 35 versioned migrations |
| Deploy script | ✅ Working | `deploy/deploy.sh` |
| SSL / HTTPS | ✅ Working | Certbot for iquote.trendscore.co.ke |
| Wildcard subdomain SSL | ⚠️ Pending | Needs manual DNS TXT; HTTP only currently |
| Backup script | ✅ Working | `deploy/backup-restore.sh`; pg_dump + uploads volume |
| Structured logging | ✅ Working | `logger.ts` JSON structured logs |
| PWA support | ✅ Working | Service worker, manifest, offline page |
| Health endpoint | ✅ Working | DB connectivity check at `/health` |
| Version endpoint | ✅ Working | Commit hash at `/api/version` |
| WhatsApp integration | ❌ Not built | Env vars noted; no implementation |

---

## Marketplace / RFQ (Deferred)

| Feature | Status | Evidence |
|---|---|---|
| RFQ / marketplace backend | ❌ Not built | Explicitly deferred per CHECKLIST.md Stage 13 |
| Supplier discovery | ❌ Not built | — |
| Multi-supplier quote request | ❌ Not built | — |
| Proposal inbox | ❌ Not built | — |
| Stage 12 demand validation | 📋 Framework only | `docs/marketplace/STAGE12_VALIDATION.md` has interview templates; no pilot evidence recorded |
| Stage 13 schema design | 📋 Designed only | `docs/marketplace/STAGE13_SCHEMA_DESIGN.md`; RFQ/Invitation/Proposal models designed but not in schema.prisma |
