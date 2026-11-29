# iQuote — Comprehensive Audit Report
*Read-only discovery conducted from the repository at `c:\Amalgamate\Projects\Trends CORE Apps\iQuote`.*
*Evidence-based: every finding cites the actual file or symbol observed.*

---

## 1. Executive Summary

iQuote is a functioning SaaS quotation platform for African small businesses, deployed at `https://iquote.trendscore.co.ke`. The core quote-to-approval workflow is **fully working**: a business registers, configures its workspace, adds customers, creates quotes, shares public review links, and tracks approvals. The extended financial stack — invoices, payments, jobs, teams, reports, and billing — is **implemented and deployed**, though some features are credential-gated (email requires RESEND_API_KEY; M-Pesa customer payments require NCBA merchant activation).

The most recent expansion (migration `20261128000000`) added 15 product metadata fields to `ServiceItem`, a new `Supplier` model, and 10 new industry packs (bookshop, hardware, pharmacy, restaurant, auto repair, salon, tailoring, printing, events, photography). This brings the total to 16+ business type packs. These additions are **in the schema and API** but not yet surfaced in the frontend catalogue UI.

The marketplace (multi-supplier RFQ/proposal) is **explicitly deferred** by the founder. The schema is designed (`docs/marketplace/STAGE13_SCHEMA_DESIGN.md`) but not built. Demand validation (Stage 12) has not been conducted.

An AI quote drafting module (`api/src/ai-quote.ts`) is **fully designed** with an Anthropic tool schema and a strict price-source validator, but no live endpoint connects it to an AI provider.

**Key health metrics:**
- 35 Prisma migrations in version control
- 16 test files, 100+ tests (vitest)
- Production deployment healthy at `185.127.16.124`; SSL valid until Feb 2027
- Single Express monolith, ~6,955 lines in `api/src/index.ts`
- TypeScript builds pass for both API and web

---

## 2. Product History and Original Vision

### Original Purpose
iQuote was conceived as "simple self-serve quotation software for small businesses" (`README.md`). The stated core loop is: register → configure business → add customer → create quote → download/share → customer approves or declines.

### Evolution
The `CHECKLIST.md` and `progress.json` reveal a 15-stage delivery plan dating from November 2026. The product evolved from a basic quotation tool (Stages 1–6) through a full SaaS platform:

- **Stages 1–6:** Core quotation workflow (pre-audit, marked complete)
- **Stage 7:** End-to-end verification of quotation workflow ✅
- **Stage 8:** Security hardening (CORS, CSRF, session tokens, tenant isolation) ✅
- **Stage 9:** Database migrations, CI, deployment, backup ✅
- **Stage 10:** Pagination, immutability, decimal precision ✅
- **Stage 11:** Email delivery via Resend (code complete; credentials pending)
- **Stages 12–13:** Marketplace (explicitly deferred by founder)
- **Stage 14:** Jobs, invoices, payments ✅ (partial acceptance)
- **Stage 15:** Teams, MFA, reports ✅ (partial acceptance)
- **Stage 16:** NCBA billing, PWA, notifications, quote chatter (deployed Nov 2026)

### Intended Target Customers
Small businesses across Africa, primarily Kenya (KES default currency). The marketing site lists 26 African countries. Specific verticals targeted: trades (plumbing, electrical, handyman), creative services, construction, retail, and the 10 new packs added in the latest expansion.

### Business Model
Three subscription tiers billed monthly via NCBA M-Pesa STK Push:
- **Starter:** KES 800/month — 30 quotes, 1 user
- **Growth:** KES 1,500/month — 500 quotes, 2 users, jobs, M-Pesa collection, reports
- **Team:** KES 4,500/month — 2,000 quotes, 5 users, custom email domain

Trialing workspaces get Growth entitlements for 14 days with a cap of 7 quotes + 7 invoices.

Future model being explored: buyer accounts, supplier subscriptions, premium visibility, transaction revenue, enterprise procurement (not yet built).

### Marketplace Vision
The founder committed to validating marketplace demand before building software. Stage 12 framework (`docs/marketplace/STAGE12_VALIDATION.md`) documents interview templates, pilot procedures, and GO/NARROW/STOP thresholds. No pilot has been conducted. Stage 13 schema design (`docs/marketplace/STAGE13_SCHEMA_DESIGN.md`) defines `RFQ`, `RFQInvitation`, `MarketplaceProposal`, `MarketplaceProfile`, and `MarketplaceAudit` models — all as design artifacts only.

### Vision vs. Current Reality
| Vision Element | Current State |
|---|---|
| Core quotation SaaS | ✅ Fully working |
| Multi-currency African markets | ✅ Working |
| Jobs / delivery tracking | ✅ Working (Growth plan) |
| Financial records / invoices | ✅ Working (Growth plan) |
| Team collaboration | ✅ Working (Growth plan) |
| M-Pesa subscription billing | 🔶 Code complete; NCBA activation pending |
| Email delivery | 🔶 Code complete; Resend credentials pending |
| Marketplace / supplier discovery | ❌ Not built; explicitly deferred |
| AI quote drafting | 📋 Designed; no live endpoint |
| WhatsApp integration | ❌ Not built |
| Multi-industry verticals | ✅ 16+ packs; frontend metadata display incomplete |

---

## 3. Current Technical Architecture

### A. Technology Stack

| Layer | Technology | Version |
|---|---|---|
| Frontend framework | React | 19.3.1 |
| Frontend build tool | Vite | 8.3.6 |
| Frontend language | TypeScript | ~7.0.2 |
| Frontend linter | oxlint | 1.90.0 |
| Backend framework | Express | 4.21.2 |
| Backend language | TypeScript | 5.7.2 (ES modules) |
| Runtime | Node.js | 20 (Alpine Docker) |
| Database | PostgreSQL | 16 (production), 18.1 (local) |
| ORM | Prisma | 5.22.0 |
| Auth | bcryptjs (passwords), otplib (TOTP), opaque session tokens (SHA-256 hashed) | bcrypt 3.0.0, otplib 13.6.0 |
| PDF generation (browser) | @react-pdf/renderer | 4.9.x |
| PDF generation (server) | @react-pdf/renderer | 4.9.2 (flag-gated) |
| Email provider | Resend | Direct REST via fetch |
| Payments | NCBA M-Pesa STK Push | Custom client in `ncba-client.ts`, `customer-mpesa.ts` |
| AI integration | Anthropic (designed, not wired) | Tool schema in `ai-quote.ts` |
| OCR | None | — |
| WhatsApp | None | Env vars noted in `.env.prod.example` |
| File storage | Local filesystem (`/app/uploads` volume) | image-size 2.1.0 for validation |
| Background jobs | In-process `setInterval` (trial sweep) | No dedicated queue/worker |
| Testing | Vitest | 5.1.1 |
| HTTP testing | Supertest | 7.3.2 |
| QR codes | qrcode | 1.5.4 |
| Logging | Structured JSON (logger.ts) | Custom |
| Container orchestration | Docker Compose | — |
| Reverse proxy | Nginx | Host + container |
| SSL | Certbot (Let's Encrypt) | Wildcard pending |
| PWA | Service worker + Web App Manifest | In `web/public/` |

### B. Repository Structure

```
iQuote/
├── .agents/
│   ├── tasks/
│   │   ├── plan.md                  # Industry pack expansion plan
│   │   └── review.json              # Workflow verdict
│   └── reports/                     # (created by this audit)
├── .github/
│   └── workflows/ci.yml             # CI: tsc + vitest + build
├── .workbuddy-ai/
│   └── memory/MEMORY.md             # Deployment notes and history
├── api/                             # Express backend
│   ├── prisma/
│   │   ├── schema.prisma            # Database schema (35 models)
│   │   └── migrations/              # 35 versioned migrations
│   ├── src/
│   │   ├── index.ts                 # All routes (~6,955 lines)
│   │   ├── industry-packs.ts        # 16+ industry pack definitions
│   │   ├── ai-quote.ts              # AI quote tool schema + validator
│   │   ├── document-design.ts       # PDF template settings
│   │   ├── document-pdf.tsx         # Server-side PDF document blocks
│   │   ├── pdf-service.tsx          # PDF rendering service
│   │   ├── pdf-worker.ts            # PDF worker thread
│   │   ├── pdf-worker-client.ts     # Worker client
│   │   ├── pdf-email-attachment.ts  # Attach PDF to email
│   │   ├── email-templates.ts       # HTML email templates
│   │   ├── feature-flags.ts         # Document design / PDF flags
│   │   ├── ncba-client.ts           # NCBA STK subscription billing
│   │   ├── customer-mpesa.ts        # NCBA STK invoice collection
│   │   ├── plans.ts                 # Plan entitlements and limits
│   │   └── logger.ts                # Structured JSON logger
│   └── tests/                       # 16 test files
├── web/                             # React frontend
│   ├── src/
│   │   ├── App.tsx                  # Root router (70 lines; clean)
│   │   ├── MarketingSite.tsx        # Landing page + onboarding (large)
│   │   ├── QuoteWorkspace.tsx       # Main workspace (large monolith)
│   │   ├── SuperadminDashboard.tsx  # Admin interface
│   │   ├── PublicQuote.tsx          # Unauthenticated quote view
│   │   ├── PublicJobProgress.tsx    # Unauthenticated job progress
│   │   ├── BillingGate.tsx          # Subscription payment screen
│   │   ├── JobsPanel.tsx            # Jobs management
│   │   ├── InvoicesPanel.tsx        # Invoice management
│   │   ├── ReportsPanel.tsx         # Tenant reports
│   │   ├── TeamPanel.tsx            # Team management
│   │   ├── DocumentDesignSettings.tsx # Document design
│   │   ├── NotificationCenter.tsx   # In-app notifications
│   │   ├── QuoteChatter.tsx         # Quote/job conversation
│   │   ├── ChatbotWidget.tsx        # FAQ chatbot (local only, no AI)
│   │   ├── LogoUpload.tsx           # Logo drag-and-drop upload
│   │   ├── PwaControls.tsx          # PWA install/offline
│   │   ├── ProductUpdates.tsx       # Product announcements
│   │   ├── PublicProjectDetails.tsx # Shared project/invoice display
│   │   ├── QuoteDocument.tsx        # Quote document renderer
│   │   ├── QuotePdf.tsx             # PDF download link wrapper
│   │   ├── ReceiptPdf.tsx           # Receipt PDF download
│   │   ├── pdf/                     # Shared PDF themes and blocks
│   │   └── api.ts                   # Fetch wrapper + formatMoney
│   └── public/                      # PWA manifest, icons, SW
├── docs/
│   ├── DOCUMENT_DESIGN_PLAN.md
│   ├── HANDOFF-PHASES-2-3.md
│   ├── PLANS.md
│   ├── audit/                       # Previous audit documents
│   └── marketplace/                 # Marketplace design (not built)
├── deploy/
│   ├── deploy.sh                    # Deployment automation
│   ├── provision-ssl.sh             # Certbot SSL
│   ├── nginx-iquote.conf            # Host Nginx config
│   └── nginx-wildcard.conf          # Wildcard subdomain config
├── scripts/                         # CLI scripts (promote-superadmin, etc.)
├── CHECKLIST.md                     # Staged delivery plan
├── DESIGN.md                        # Design system (colours, typography)
├── README.md                        # Local dev setup
├── progress.json                    # Stage completion tracker
└── docker-compose.yml / .prod.yml   # Container definitions
```

### C. Deployment Architecture
Production: single Docker Compose stack on `185.127.16.124` with three containers — `iquote-db` (PostgreSQL 16), `iquote-api` (Node 20), `iquote-web` (Nginx serving Vite build, proxying `/api` and `/uploads` to API). Host Nginx reverse-proxies `iquote.trendscore.co.ke` to port 5180. HTTPS with Certbot. Wildcard `*.trendscore.co.ke` SSL pending manual DNS TXT record.

---

## 4. Database and Relationship Overview

*Full model reference in `iquote-database-architecture.md`.*

### Model Count: 35 models (35 Prisma models in schema)

**Core tenant models:** User, Organisation, Session, SignupVerification, Subscription, BillingPayment, PlatformPlanPrice, PlatformNcbaConfig

**Catalogue:** ServiceItem, QuoteTemplate

**Quote workflow:** Quote, QuoteLine, QuoteSequence, QuoteDelivery, QuoteMessage, WebhookEvent

**Jobs and finance:** Job, JobMilestone, JobCost, JobActivity, JobAttachment, Invoice, Payment, InvoicePaymentAttempt, PaymentRefund, PaymentAllocation, InvoiceReconciliation, InvoiceDelivery, ReceiptDelivery

**Team and operations:** TeamInvitation, Notification, LoginAttempt, SuperadminAuditEvent

**Settings:** TenantEmailSettings, TenantPaymentSettings

**Catalogue expansion:** Supplier (schema + migration; no API/UI yet)

### Multi-Organisation Architecture
One user is linked to one organisation at a time via `User.organisationId`. The model could support multi-org membership if the foreign key constraint were removed and an invitation accepted by an existing user were handled differently. Currently, users do not switch between organisations — there is one workspace per user.

**Tenant isolation mechanism:** Every authenticated route calls `getOrganisationId(user.id)` which queries `User.organisationId`. All data queries add `where: { organisationId }`. Superadmin routes bypass this with explicit elevated access. 27+ negative isolation tests pass (Stage 8).

---

## 5. Existing Functionality

### Fully Working
- Self-registration with OTP email verification (code shown on screen in dev without Resend key)
- 14-day trial with Growth entitlements; trial cap (7 quotes + 7 invoices)
- Business profile setup (name, logo, currency, type, tax rate, payment instructions, terms, KRA PIN)
- Customer CRUD with archive/restore and soft-delete
- Service/product catalogue with CRUD; industry pack seeding on registration
- Quote creation with line items, tax, discount, notes, terms
- Sequential document numbering (race-safe per org/year)
- Deterministic decimal arithmetic (tax-before-discount, `roundMoney`)
- Quote versioning and revisions (immutable after sending)
- Public quote review (unauthenticated); approve/decline/comment
- Quote conversation thread (business ↔ customer)
- PDF download (browser-side, `@react-pdf/renderer`)
- Dashboard with stat cards and time-range chart
- Jobs: create from approved quote, milestones, costs, activity log, attachments, public progress page
- Invoices: full lifecycle, manual payment recording, refunds, receipts, payment reallocation
- M-Pesa STK Push for invoice payment (code complete; NCBA activation pending)
- Subscription billing via M-Pesa (code complete; NCBA activation pending)
- Reports: quote funnel, repeat customers, revenue by currency, job profitability
- Team management: invite/accept/revoke, role management (OWNER/ADMIN/MEMBER)
- Superadmin dashboard: workspace management, user management, session revocation, audit log, ops monitoring
- TOTP MFA for superadmin accounts
- PWA support: installable, offline page, service worker
- In-app notifications (30-second polling)
- Quote chatter (quote and job conversation threads)
- Document design settings (flag-gated): 5 templates, brand colour, logo scale, layout options
- Server-side PDF rendering (flag-gated): quotes, invoices, receipts
- Structured JSON logging
- 35 versioned Prisma migrations; CI pipeline

### Credential-Gated (Code Complete; Operational Setup Required)
- Email delivery (RESEND_API_KEY + sender address needed)
- M-Pesa subscription billing (NCBA merchant activation needed)
- M-Pesa invoice collection (same)
- Document design flag (`DOCUMENT_DESIGN_ENABLED=1`)
- Server PDF flag (`SERVER_PDF_ENABLED=1`)
- PDF email attachment flag (`EMAIL_PDF_ATTACH_ENABLED=1`)

### Partially Implemented
- Deposit-first invoice workflows (schema fields exist; full UI partial)
- Plan entitlement enforcement: monthly quote limit and daily email cap enforced; Jobs/Reports/M-Pesa not yet blocked on Starter (noted in `docs/PLANS.md`)
- Wildcard subdomain SSL (HTTP only; pending DNS TXT record)
- Supplier model (schema + migration; no API endpoints or frontend)
- ServiceItem product metadata fields (in schema/API; not surfaced in frontend catalogue UI)

### Designed but Not Built
- AI quote drafting endpoint (tool definition and validator in `ai-quote.ts`; no live endpoint)
- Marketplace/RFQ (schema designed in `docs/marketplace/STAGE13_SCHEMA_DESIGN.md`; explicitly deferred)

### Not Started
- WhatsApp integration
- OCR / document processing
- Excel/CSV quote input
- Customer portal accounts
- Purchase orders
- Price lists / wholesale tiers
- Admin-configurable industry packs and categories
- Missing industry packs: agrovets, office supplies, lab/medical equipment, industrial

---

## 6. Existing User Journeys

### A. Business Onboarding

1. Land on `iquote.trendscore.co.ke` (marketing site with persona strips, feature cards, pricing)
2. Click "Start your free trial" → 4-step onboarding modal:
   - **Step 1:** Name, email, password → `POST /api/auth/verification/send` (OTP sent)
   - **Step 2:** Enter 6-digit OTP → `POST /api/auth/verification/verify`
   - **Step 3:** Business name, type (16+ choices), country (26 African countries), phone
   - **Step 4:** Plan display (Starter / Growth / Team prices) → `POST /api/auth/register`
3. API creates: User, Organisation, Subscription (TRIALING), seeds ServiceItems + QuoteTemplates from industry pack
4. User lands on workspace dashboard (Growth features available during trial)

**What is collected:** Name, email, passwordHash, businessType, businessName, country, phone, currency (from country), quotePrefix (default "QT"), defaultTaxRate (default 16% for Kenya)

**What happens after:** Trial expires in 14 days or after 7 quotes + 7 invoices created; workspace locks; BillingGate screen shown; owner pays via M-Pesa to unlock

### B. Quote Creation and Delivery

1. Navigate to Quotes → "New Quote"
2. Select or create customer (combobox with quick-create)
3. Add line items from catalogue or manually; set tax rate, quantity, unit price
4. Preview quote document (live QuoteDocument.tsx render)
5. Set valid-until date, notes, terms
6. Save draft (PUT immediately on change)
7. Click "Send" → modal with recipient email, message → `POST /api/quotes/:id/send`
8. API sends email via Resend with PDF attachment (flag-gated); creates QuoteDelivery row
9. Status: DRAFT → SENT; delivery status tracked (PENDING → SENT → DELIVERED/BOUNCED)
10. Quote list shows delivery status badge

### C. Customer Quote Review

1. Customer receives email with link (or shares the link manually)
2. Opens `/quote/:token` — no account required
3. QuotePdf download link, print button available
4. Decision panel: "Review this quotation" → Approve / Decline with optional comment
5. `POST /api/public/quotes/:token/decision` → Quote status transitions
6. Notification sent to business owner (email + in-app)
7. Customer can send/receive messages via QuoteChatter

### D. Invoice and Payment

1. Create invoice from job or standalone (`POST /api/invoices` or `POST /api/jobs/:id/invoice-draft`)
2. Edit line items, due date, notes
3. Send invoice email → `POST /api/invoices/:id/send`
4. Customer receives M-Pesa STK prompt (if configured) → authorizes payment on phone
5. NCBA confirms via webhook or status query → `InvoicePaymentAttempt` updated
6. Payment recorded → invoice status updates to PARTIALLY_PAID / PAID
7. Receipt PDF generated and emailed to customer

### E. Super Admin Operations

1. Login at `/admin` (or any URL) → SUPERADMIN user → redirected to SuperadminDashboard
2. MFA TOTP required after first login
3. Dashboard shows: total businesses, quotes, users, revenue breakdown
4. Workspace management: search, view detail, suspend (BILLING/POLICY), restore, archive, delete
5. User management: search, view sessions, revoke sessions
6. Operations: Resend health, failed webhooks (reprocess), delivery incidents
7. Reports: 7/30/90/365-day revenue; invoice vs. collected by currency
8. Billing: set plan prices, configure NCBA credentials

---

## 7. Industry and Catalogue Readiness

The `api/src/industry-packs.ts` file defines 16 packs (excluding `generalPack` fallback):

| Pack | Business Type Match | Product/Service Count |
|---|---|---|
| handyman | "handyman", "home repair" | 5 |
| plumbing | "plumb" | 5 |
| electrical | "electric" | 5 |
| cleaning | "clean" | 5 |
| construction | "construction", "contract" | 5 |
| retail | "retail", "product" | 4 |
| **bookshop** | "book", "stationery", "bookshop" | **55+** (Grade 1–8 textbooks across 4 publishers + stationery + supplies) |
| hardware | "hardware", "ironmonger" | 14 |
| pharmacy | "pharm", "chemist", "drug" | 12 |
| restaurant | "restaurant", "cater", "food", "cafe" | 11 |
| auto_repair | "auto", "garage", "mechanic", "car repair" | 12 |
| salon | "salon", "barber", "beauty" | 11 |
| tailoring | "tailor", "fashion", "sew" | 10 |
| printing | "print" | 10 |
| events | "event", "wedding" | 10 |
| photography | "photo" | 10 |

The bookshop pack is the most detailed, with grade-level and publisher metadata on each textbook (Oxford, KLB, Longhorn, Spotlight), which demonstrates the new schema fields working end-to-end.

**Architecture note:** Pack matching is code (switch logic in `getIndustryPack()`). Business types are hardcoded in both `MarketingSite.tsx` and `QuoteWorkspace.tsx` dropdown options. Adding a new vertical requires editing three TypeScript files and redeploying — it is not admin-configurable.

The `defaultPrice` field is now populated on bookshop/hardware/pharmacy/restaurant/auto_repair/salon/tailoring/printing/events/photography items (not on the original handyman/plumbing/electrical/cleaning/construction/retail packs, which set no default prices and require the business to set them manually).

---

## 8. AI and Document Processing Readiness

### Existing AI Work
`api/src/ai-quote.ts` contains:
- Full Anthropic Messages API tool definition (`PROPOSE_QUOTE_TOOL`) with strict input schema
- `validateProposal()` function enforcing price-source rules (prices only from catalogue or user-stated text; never invented by the model)
- `priceAppearsInText()` to verify user-stated prices against the message text
- Helper functions for cleaning and sanitizing AI output

This is production-quality code for the validation layer. It handles the most dangerous failure mode of AI quoting — price hallucination — by design.

### What Is Missing
- No API endpoint in `index.ts` calling an AI provider
- No `ANTHROPIC_API_KEY` or `OPENAI_API_KEY` in `.env.prod.example`
- No file upload pipeline for images/PDFs/Excel to extract text
- No OCR library or service
- The `ChatbotWidget.tsx` on the marketing site uses a local FAQ database (no AI calls)

### Snap to Quote Readiness
The core validation logic is ready. What's needed:
1. A `POST /api/quotes/ai-draft` endpoint in `index.ts`
2. An Anthropic/OpenAI API key in the environment
3. A simple UI text input + draft review screen in `QuoteWorkspace.tsx`
4. For photo/document input: an OCR integration step before the AI tool call

---

## 9. Marketplace Readiness

### What Exists
1. **Stage 12 validation framework** (`docs/marketplace/STAGE12_VALIDATION.md`): interview templates for buyers and providers, concierge pilot procedure, success thresholds, GO/NARROW/STOP decision template
2. **Stage 13 schema design** (`docs/marketplace/STAGE13_SCHEMA_DESIGN.md`): complete Prisma model definitions for `MarketplaceProfile`, `RFQ`, `RFQInvitation`, `MarketplaceProposal`, `MarketplaceAudit`
3. **Integration points** (`docs/marketplace/INTEGRATION_POINTS.md`): how marketplace proposals convert to ordinary Quotes
4. **Marketplace UI mockup** (`docs/marketplace/marketplace-mockup.html`): 5 screen mockups
5. **Existing infrastructure** reusable: Organisation, User, Quote, Job, PDF, email delivery

### What Is Missing
- Stage 12 demand validation has not been conducted (no pilot evidence in repository)
- No marketplace models in `api/prisma/schema.prisma`
- No marketplace API endpoints
- No marketplace frontend screens

### Capability Assessment (15 items from brief)

| # | Capability | Status | Evidence |
|---|---|---|---|
| 1 | Customer requesting a quote from a business | ✅ Working | Public quote page; customer can message via QuoteChatter |
| 2 | Supplier creating a quote for a customer | ✅ Working | Full quote creation workflow |
| 3 | Buyer submitting RFQ to multiple suppliers | ❌ Not built | Requires marketplace (Stage 13) |
| 4 | Multiple suppliers responding to one RFQ | ❌ Not built | Requires marketplace (Stage 13) |
| 5 | Buyer comparing multiple quotations | ❌ Not built | Requires marketplace |
| 6 | Supplier receiving marketplace leads | ❌ Not built | Requires marketplace |
| 7 | Public/private RFQ system | ❌ Not built | Schema designed; not implemented |
| 8 | Supplier discovery | ❌ Not built | Supplier model is tenant-scoped contact book only |
| 9 | Supplier invitations | ❌ Not built | Schema designed (`RFQInvitation`) |
| 10 | Supplier product catalogues | ⚠️ Partial | Each tenant has its own ServiceItem catalogue; no cross-tenant browsing |
| 11 | Product matching | ❌ Not built | No matching algorithm |
| 12 | Negotiation and revised quotations | ✅ Working | Quote revisions + QuoteChatter; not marketplace-specific |
| 13 | Partial quotations | ❌ Not built | No partial award model |
| 14 | Multiple supplier awards | ❌ Not built | Requires marketplace |
| 15 | Purchase orders / consolidated baskets / fulfilment | ❌ Not built | Jobs approximate work orders; formal PO not modelled |

**Can the existing engine support multi-supplier procurement without replacement?** No. The existing engine is single-tenant-seller (one business quotes one customer). Multi-supplier procurement requires a new participant model (MarketplaceProfile), a new request model (RFQ), and new privacy enforcement at the query level to prevent competing providers seeing each other's proposals. The designed Stage 13 schema builds on top of the existing models without replacing them, which is the correct architecture.

---

## 10. Security and Technical Health

### Strengths
- Opaque session tokens (SHA-256-hashed, not JWTs stored raw) since Stage 8
- DB-backed login rate limiting (5 attempts → 15 min lock); works across multiple instances
- Origin header CSRF validation; Referer fallback; production rejects missing Origin
- SVG uploads rejected; magic bytes validated; MIME type allowlist (jpeg, png, webp, gif)
- Tenant isolation negative tests (27+): one tenant cannot read/mutate another's data
- Production startup fails if JWT_SECRET < 32 chars
- Tenant Resend API keys and NCBA credentials encrypted at rest (AES-256-GCM)
- CORS: explicit trusted origins from `TRUSTED_ORIGINS` env
- TOTP MFA enforced for superadmin; cannot be disabled
- SuperadminAuditEvent tracks all administrative actions
- Superadmin email preview requires superadmin role; returns 404 in production
- Request size limit 10MB; `trust proxy = 1` in production
- Security headers (X-Content-Type-Options, X-Frame-Options, X-XSS-Protection, HSTS, Referrer-Policy) on Nginx

### Open Items
- **Email delivery:** RESEND_API_KEY not configured locally; production sender not demonstrated (`progress.json` Stage 11 note)
- **NCBA merchant activation:** Required before billing and invoice collection can be tested live
- **Plan entitlement enforcement:** Jobs/Reports/M-Pesa not gated on Starter plan (noted in `docs/PLANS.md`)
- **Wildcard SSL:** `*.trendscore.co.ke` only on HTTP; needs DNS TXT record
- **Supplier API:** Supplier model exists with no API endpoints — not a security risk, but incomplete
- **Reports performance:** `GET /api/reports` loads all records without pagination — could be slow for large tenants
- **In-memory public rate limiter:** Resets on restart; multiple instances would have independent limits (acceptable for single-instance current deployment)
- **MFA behavioral acceptance:** CHECKLIST.md marks MFA as requiring behavioral security acceptance still open
- **Refund rails:** No automatic refund mechanism; external refunds recorded manually

### TypeScript Build
Both `api` and `web` TypeScript builds confirmed passing per `progress.json` and HANDOFF notes. Web uses `tsc -b && vite build`; API uses `tsc`.

### Test Coverage
16 test files in `api/tests/` covering:
- Tenant isolation (27+ negative tests)
- AI quote validation
- Document design API
- Feature flags
- Payment idempotency / billing
- Trial limits and usage counters
- Resend webhook events
- PDF email attachment
- Plans logic

No end-to-end tests covering the full user journey (browser-level). No web app unit tests.

---

## 11. Expansion Opportunities

*Full readiness matrix in `iquote-expansion-readiness.md`.*

### Highest-ROI Near-Term Opportunities

**1. Expose product catalogue metadata in frontend** (1 week)
Migration 20261128000000 added 15 fields to ServiceItem. The API returns them all. The frontend `ServiceItem` type in `QuoteWorkspace.tsx` does not display SKU, ISBN, publisher, gradeLevel, subcategory, or imageUrl. This is pure frontend work.

**2. AI quote drafting** (1–2 weeks)
`ai-quote.ts` is production-quality. Connect a `POST /api/quotes/ai-draft` endpoint to Claude/GPT, add a text input in the workspace. The validator already prevents price hallucination.

**3. Add missing industry packs** (2–3 days per pack)
Agrovets, office supplies, lab/medical equipment, industrial, and institutional procurement packs would each require only additions to `industry-packs.ts` and the two frontend dropdowns. No schema changes needed.

**4. Admin-configurable business types and categories** (2–3 weeks)
Move hardcoded dropdown options and pack data from TypeScript files into the database. Add superadmin CRUD. This makes the platform configurable without redeploy.

**5. Price lists / wholesale tiers** (1–2 weeks)
Add a `PriceList` model. Expose tier selection on quote creation. No breaking changes to existing quotes.

**6. PDF/Excel/image input for quotes** (2–4 weeks)
Build on `ai-quote.ts`. Add a document upload endpoint and an OCR integration step. High value for Kenyan SMEs handling paper-based shopping lists.

---

## 12. Architectural Recommendations

### 1. Split `api/src/index.ts` into route modules
At 6,955 lines, `index.ts` is the entire API. This creates merge conflicts, makes code review difficult, and slows TypeScript compilation. Extract route groups (auth, quotes, jobs, invoices, etc.) into separate Express Router files. The middleware (`requireAuth`, `requireTeamRole`, `requireSuperadmin`) should move to a shared `middleware.ts`.

### 2. Enforce all plan entitlements consistently
`docs/PLANS.md` explicitly notes that Jobs, Reports, and M-Pesa customer payment are listed as Growth features in the marketing copy but not gated in the API. Starter users currently get these features. Add `featureAllowed(entitlements, 'jobs')`, `featureAllowed(entitlements, 'reports')`, `featureAllowed(entitlements, 'customerMpesa')` checks to the relevant POST routes before launch.

### 3. Add a supplier API before the frontend needs it
The `Supplier` model and migration exist. The API has no endpoints. Any catalogue expansion that references suppliers (the `ServiceItem.supplierName`/`supplierSku` fields already exist) will need a proper supplier management screen. Add CRUD endpoints and a minimal supplier panel alongside the next catalogue update.

### 4. Paginate the reports endpoint
`GET /api/reports` does four `findMany` calls without any `take`/`skip`. For a workspace with 2,000+ quotes this will be slow. Add date-range filtering (e.g., `?range=90d`) matching the existing superadmin reports pattern.

### 5. Make industry packs admin-configurable
Currently adding a vertical requires a code change. For the ambition of "many different industries," move packs to the database. The `ServiceItem` schema is already flexible. A `IndustryPack` and `PackItem` model in the database, manageable via superadmin, would eliminate deploy-per-vertical.

### 6. Add customer deduplication constraint
`Customer` has no unique constraint on `(organisationId, email)`. Two customers with the same email can coexist in one workspace. The UI mentions duplicate detection but it is client-side only. A database-level constraint (at minimum an advisory one) would prevent silent duplicates.

### 7. Plan the AI endpoint carefully
`ai-quote.ts` has a sound design. When wiring the live endpoint, store the raw AI response alongside the validated draft (for debugging), implement cost controls (input character limit `MAX_INPUT_CHARS = 2000` is defined), and add an API key rotation plan. Never pass the raw AI output directly to quote creation without going through `validateProposal()`.

---

## 13. Implementation Dependencies

The following dependency ordering applies to future work:

1. **Credential setup** (Resend + NCBA) is prerequisite to: behavioral email acceptance, billing acceptance, Stage 11 exit check
2. **Plan entitlement enforcement** should precede public promotion of the pricing page (Starter users currently get Growth features)
3. **AI endpoint** depends on: an AI provider API key, decision on model (Claude vs. GPT), cost monitoring
4. **Snap to Quote / OCR** depends on: AI endpoint working, OCR provider selection, test data from real Kenyan invoices/shopping lists
5. **Admin-configurable industry packs** should precede adding more than a handful of additional verticals (otherwise the vertical list becomes unmanageable via code)
6. **Marketplace** depends on: Stage 12 demand validation producing a GO decision; all current non-marketplace acceptance gaps closed first

---

## 14. Questions and Unknowns

The following cannot be determined from the repository alone:

| Question | Why It Matters |
|---|---|
| Has any real customer used iQuote in production? | Determines whether trial limits, billing flow, and email delivery have been battle-tested |
| Is the NCBA merchant account activated? | Blocks billing and invoice M-Pesa collection |
| Is the Resend account configured with a verified sender? | Blocks all email delivery (OTP, quotes, invoices, receipts) |
| What is the current `prisma migrate status` on production? | `progress.json` says `prisma db push` was used instead of migrations on production — schema may have drifted from migration history |
| Are the `DOCUMENT_DESIGN_ENABLED`, `SERVER_PDF_ENABLED`, `EMAIL_PDF_ATTACH_ENABLED` flags set in production? | Determines whether server-side PDF and design features are live |
| What performance has the production DB seen? | Reports and quote list load all records; unknown at what tenant size these become slow |
| Has Stage 12 demand validation been initiated? | Determines timeline for marketplace decision |
| What is the production `DATABASE_URL` schema state vs. the Prisma migration history? | The MEMORY.md note says `prisma migrate deploy` fails on this DB (schema created with `db push`); migration reconciliation needed |

---

## Terminal Summary

### What iQuote Currently Is
A deployed, working SaaS quotation platform for African small businesses, primarily targeting Kenya. The core loop (register → configure → add customer → create quote → share → customer approves) works end-to-end. The extended platform (jobs, invoices, payments, teams, reports, billing) is implemented and deployed but partially credential-gated. The industry catalogue has 16 business type packs with detailed product data for the most recent 10 verticals.

### What Is Working
- Full registration, OTP verification, business setup, trial activation
- Quote CRUD, versioning, PDF download, public review and approval
- Quote conversation threads
- Jobs, milestones, costs, activity history, public progress page
- Invoices, payments, receipts, refunds, reconciliation
- M-Pesa subscription billing (code complete; activation pending)
- M-Pesa invoice collection (code complete; activation pending)
- Reports (quote funnel, repeat customers, revenue, profitability)
- Team management (invite/accept/revoke, roles)
- Superadmin dashboard (workspace, user, session, audit, ops, billing management)
- TOTP MFA for superadmin
- 16 industry packs seeded on registration
- 35 versioned Prisma migrations; CI pipeline; Docker production deployment

### What Is Partial / Credential-Gated
- Email delivery (needs RESEND_API_KEY and verified sender)
- Billing via M-Pesa (needs NCBA merchant activation)
- Document design and server-side PDF (feature-flagged; flags default off)
- Plan entitlement enforcement incomplete (Jobs/Reports/M-Pesa not gated on Starter)
- Wildcard subdomain SSL (HTTP only)
- Supplier model in schema; no API or UI

### What Is Missing
- AI quote drafting (tool designed; no live endpoint)
- Marketplace/RFQ (designed; explicitly deferred)
- Product metadata visible in frontend catalogue UI (fields in schema/API; not displayed)
- WhatsApp integration
- OCR / document processing
- Purchase orders, price lists, customer portal accounts
- Admin-configurable industry packs and categories

### Top 5 Architectural Findings
1. **Single-file API:** All 6,955 lines of business logic in `index.ts` — merge conflicts and test isolation are increasingly painful at this scale
2. **Plan enforcement gap:** Starter users get Growth features (Jobs, Reports, M-Pesa) despite the marketing copy promising them only on Growth — creates a commercial inconsistency that needs fixing before the pricing page is promoted
3. **Migration/push discrepancy:** Production schema was created with `prisma db push`, not migrations; `progress.json` MEMORY.md warns `prisma migrate deploy` fails on this DB — the schema may not match migration history exactly
4. **AI module ready, not wired:** `ai-quote.ts` is production-quality but has no active endpoint; this is the fastest high-value feature addition available
5. **Industry packs are code, not data:** Every new vertical requires a code change and redeploy; this will not scale beyond ~20 verticals

### Top 5 Risks
1. **Resend + NCBA activation blocking commercial launch:** Both are code-complete but require external provider setup. Until done, iQuote cannot send emails or charge customers — these are blocking risks for revenue
2. **Production schema drift:** If the production DB was set up with `db push` and drifted from migration history, any future `prisma migrate deploy` will fail. Reconciliation needed before any schema migration reaches production
3. **Plan enforcement incomplete:** Promoting the pricing page while Starter users get Growth features will create upgrade-resistance and billing disputes when enforcement is eventually added
4. **Reports scalability:** `GET /api/reports` and several superadmin stats endpoints load all rows without pagination. A large-workspace tenant could cause DB timeout in production
5. **No customer portal accounts:** Customers cannot log in, track their own orders, or view invoice history. All customer access is via public tokens. This limits retention and repeat engagement

### Recommended Starting Point for Next Phase
Before any expansion work:
1. **Configure Resend** (sender verification, RESEND_API_KEY in production) — unblocks email and all behavioral testing
2. **Confirm production schema state** — run `prisma migrate status` on production; reconcile if needed
3. **Enforce plan entitlements** — gate Jobs/Reports/M-Pesa on Starter in the API before promoting the pricing page
4. **Expose product metadata in frontend** — the new ServiceItem fields (SKU, ISBN, publisher, gradeLevel) are in the schema; a week of frontend work makes the bookshop expansion visible to users
5. **Wire AI quote drafting** — the validator is ready; one endpoint + a text input makes "describe your quote" work

### Report Locations
| Report | Path |
|---|---|
| This report (main audit) | `.agents/reports/iquote-current-state-audit.md` |
| Database architecture | `.agents/reports/iquote-database-architecture.md` |
| API inventory | `.agents/reports/iquote-api-inventory.md` |
| Feature matrix | `.agents/reports/iquote-feature-matrix.md` |
| Expansion readiness | `.agents/reports/iquote-expansion-readiness.md` |
