# iQuote — Platform Proposal

**Prepared:** 5 December 2026
**Version:** 1.0
**Status:** Internal — founder and NCBA discussion draft
**Repository state:** `main` @ `8260837`, production live at `https://iquote.trendscore.co.ke`

---

## 1. Executive summary

iQuote is a self-serve business operations platform for Kenyan SMEs, built around a single core loop: **quote → approve → deliver → invoice → get paid → know your profit.** It is a working product in production today, not a prototype — roughly 21,000 lines of API code, 55 web modules, 90 database models, 337 API routes, 77 reviewed migrations, and 502 passing automated tests.

Three things make it hard to copy, and none of them is the quoting engine:

1. **One inbox for every channel.** WhatsApp, quote links, booklist requests and industry request forms all arrive in the same place. A business owner does not want four apps.
2. **AI that is not allowed to invent a price.** Self-hosted inference drafts quotes, replies and scope responses — but every price is checked against the catalogue or the customer's own words before it can be sent.
3. **The offline-to-online bridge.** QR codes on shop signs and noticeboards turn a physical surface into a live enquiry in the inbox, with a drafted quote attached.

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

#### Where delivery and project management actually stand

This is worth stating precisely, because "projects" and "delivery management" are easy to conflate and the gap between them is the next substantial piece of work.

**What exists — project management, internal-facing.**

| Capability | Model | State |
|---|---|---|
| Job per accepted quote | `Job` with `acceptedQuoteSnapshot` frozen at acceptance | Production |
| Status lifecycle | `PLANNED → IN_PROGRESS → COMPLETED`, plus `ON_HOLD` / `CANCELLED` | Production |
| Milestones | `JobMilestone` — title, due date, completion, `customerVisible` flag | Production |
| Cost tracking | `JobCost` — category, amount, currency, incurred by, date | Production |
| Activity log | `JobActivity` — actor, action, JSON detail | Production |
| Attachments | `JobAttachment` — stored on the `iquote_uploads` volume, served behind auth | Production |
| Customer progress link | Tokenised public page (`/job-progress/{token}`), hash-stored, opt-in per job | Production |
| Profit by job | Costs against quoted value, per currency | Production |

**What exists — delivery, but only for procurement.**

Purchase orders carry a delivery leg: `POST /api/purchase-orders/:id/deliveries` records delivery notes and a tracking reference, gated on the PO being acknowledged. That is a *supplier-to-us* delivery trail.

**What does not exist — delivery to the customer.**

There is no delivery entity. A "delivery note" today is a document template rendered from an invoice, not a record with its own identity, lines, quantities, driver, or proof of delivery. Specifically missing:

- No partial delivery — a job of 500 printed programmes cannot be recorded as 300 delivered, 200 outstanding.
- No delivery line items — nothing links a delivered quantity back to a quote line.
- No proof of delivery — no signature, no photo, no recipient name, no timestamp.
- No driver or vehicle assignment, no route, no dispatch scheduling.
- No delivery status visible to the customer on the progress link.
- No stock movement — delivery does not decrement `ServiceItem.stockQty`.

That is the gap. "Delivery management" as a product is a separate build, not a configuration change.

**What exists for the Play Store.**

The web app is already a PWA — manifest, service worker, offline queue for quote drafting. That is what makes a store listing cheap later: a Trusted Web Activity wrapper can ship the existing build to Play with no rewrite. What is *not* in place is everything the store itself demands: a privacy policy URL, a data-deletion route, store screenshots and listing copy, a signing key, and a review of whether the offline queue behaves correctly when the app is backgrounded by Android rather than sitting in a browser tab.

#### How the marketplace actually works — RFQ to award

The marketplace is the most complete non-billing module in the platform, and it is worth describing precisely because the last step — choosing between quotations — was the weakest part and has just been rebuilt.

**The full cycle, as it ships:**

| Stage | What happens | Where |
|---|---|---|
| 1. Request | Buyer drafts an RFQ — title, category, location, budget (optionally hidden), deadline, line items | `RFQ` + `RFQLineItem` |
| 2. Publish | `DRAFT → OPEN`; requires a title, a category and at least one line item | `POST /rfqs/:id/publish` |
| 3. Match | Verified suppliers in the same category and coverage area are ranked; a dedicated supplier pool scores +50, a featured listing adds its priority | `GET /rfqs/:id/matches` |
| 4. Invite | Up to 10 suppliers per RFQ, by email and/or WhatsApp (both opt-in gated) | `POST /rfqs/:id/invite` |
| 5. Accept / decline | Supplier accepts and may then quote | `RFQInvitation` |
| 6. Quote | Supplier prices each line, adds notes and a timeline; every submission is versioned | `MarketplaceProposal` + `ProposalRevision` |
| 7. Close | `OPEN → CLOSED`; no further proposals accepted | `POST /rfqs/:id/close` |
| 8. **Compare** | **Every proposal is scored 0–100 on a weighted rubric and ranked** | `POST /rfqs/:id/compare` |
| 9. Award | Buyer selects one or more proposals; all others are rejected, supplier contact details are revealed for the first time | `POST /rfqs/:id/award` |
| 10. Purchase order | POs are generated from the awarded proposals, with the platform fee attached | `POST /rfqs/:id/purchase-orders` |

**Matching, stage 3, is deterministic.** It is an exact category match plus a coverage-area match, filtered to `VERIFIED` profiles in the pilot cohort, with the supplier pool and featured listings acting as tie-breakers. It does **not** use the language model. That is deliberate: a supplier wrongly excluded never sees the request at all, and there is no way for them to complain about it. The AI's role in sourcing is upstream — turning a messy buyer request into structured line items (`marketplace-sourcing-ai.ts`), not deciding who is eligible.

**Comparison, stage 8, was the gap.** Until now the buyer saw an unranked table of totals and had to hold five quotations in their head. There was no score, no ranking, and no recommendation — the "best man is chosen" step was entirely manual.

It is now a computed ranking, and the design rule is the same one that governs AI drafting: **the model never decides who wins.**

- The score is arithmetic. Each proposal is scored 0–100 on price (45%), delivery speed (20%), completeness of offer (15%), responsiveness (10%) and willingness to negotiate (10%). Weights are normalised, so the buyer can re-weight the rubric without changing the scale.
- Scores are **relative to the field**: the best offer on a criterion scores 100, the worst 0. A criterion where every supplier is identical scores 100 for all of them rather than distorting the result.
- A **missing value is excluded, not scored as zero.** A supplier who did not state delivery is not treated as the slowest possible — silence lowers confidence instead of inventing a fact.
- **Compliance is separate from score.** A proposal that fails a hard limit the buyer set, or that prices only part of the list, is flagged and can never be recommended. It stays visible, because a partial offer is sometimes deliberate.
- The model then receives the finished ranking and writes two or three sentences of plain-English explanation. Its output is **checked against the computed facts**: any sentence quoting a money figure or score that is not in the data is discarded, and so is any summary that names a different winner than the arithmetic chose. When the model is unavailable, a deterministic narrative is used and the scores are identical.
- Nothing is awarded automatically. Stage 9 remains a human action, and contact details are still only revealed at award.

The engine lives in `api/src/proposal-scoring.ts` (pure functions, no database) with narration in `api/src/proposal-ai.ts`. It is covered by 29 tests, including the cases that matter: a cheapest-but-incomplete proposal must not win, a missing value must not score zero, a hallucinated price must be rejected, and a summary naming the wrong supplier must be thrown away.

### 3.3 The operations desk

The single most differentiated piece of the product. Every incoming commercial conversation lands in **one inbox**, regardless of channel:

- WhatsApp messages (per-workspace linked session)
- Quote-based enquiries
- Bookshop enquiries (booklist requests)
- Scope enquiries (industry-specific request forms — printing, signage, branding, fabrication)

Each channel is a **projection**, not a parallel data store: the source record remains the truth, and the inbox is a consistent view over it. This matters commercially — a business owner does not want four apps, and a supplier does not want four reply windows.

### 3.4 AI assistance

A shared, self-hosted inference gateway serves drafting assistance across the platform. It is not a chatbot bolted onto the side — it is wired into the four places where a Kenyan SME actually loses time:

| Surface | What the model does | Where the answer goes |
|---|---|---|
| **Bookshop AI drafting** | A booklist pasted or photographed becomes a priced draft quote | `BookshopEnquiry.aiDraft`, editable before sending |
| **Scope AI** | An industry request form (printing, signage, branding, fabrication) becomes a structured draft response | `ScopeEnquiry` draft reply |
| **Workspace assistant** | Answers operational questions from live workspace data | In-app chat, entitlement-gated |
| **WhatsApp assistant** | Suggests a reply to an inbound customer message | A **draft** in the inbox, never sent automatically |

**The architecture.** One self-hosted Ollama instance (`qwen2.5:1.5b-instruct`) sits behind a shared gateway that serves every app in the group — iQuote, Metrics, Maku, Merrytales, RetailPOS, Guardian Exams, Platform Console. Each app holds its own bearer key, so one app cannot exhaust another's capacity and usage is attributable. The gateway is reachable only over the private Docker network; port 11435 is blocked in `DOCKER-USER` because Docker's DNAT publishes ports ahead of `ufw` and `INPUT` rules would not protect it.

This is deliberately **not** a per-seat OpenAI bill. Inference runs on hardware already owned, measured at **4.8–6.8 tokens/second, settling near 5 tokens/second sustained** on 1 CPU core — see the measurements below. That is slow enough that the product had to be designed around it — drafts are generated in the background and shown when ready, never behind a spinner the user is waiting on. The tighter constraint is prompt evaluation, not generation: a long booklist can cost 15–20 seconds before the model writes anything.

**Hard constraint, by design:** every AI-drafted price passes through `validateProposal` — the catalogue price or a number the customer wrote, and nothing else. The model is never allowed to invent a price. Where the model cannot produce structured output, a deterministic fallback answers from live database facts instead.

This constraint is the whole reason the feature is safe to ship. A small model will confidently hallucinate a price when asked to; the guardrail means the worst case is a *wrong item*, never a wrong price. Two further defences: the WhatsApp assistant only ever writes a `DRAFT` message a human must send, and `ollama-client.ts` salvages JSON from prose answers rather than trusting the model to emit clean structure.

**Cost control.** AI drafting is metered per plan — 100 drafts/month included, then credit packs. `AiDraftLog` is the meter, and `requireAiDraftEntitlement` is the gate.

#### The model, measured — not estimated

Everything above was written from assumed figures. It was then measured on the production host, and one of the assumptions turned out to be wrong in a way that matters.

**What is actually running.**

| Item | Value | Where it is set |
|---|---|---|
| Model | `qwen2.5:1.5b-instruct`, Q4_K_M | `ollama/ollama:0.40.18-rocm` image, `OLLAMA_MODEL` |
| On-disk size | 986 MB | — |
| Loaded in memory | **1.2 GB** | `ollama ps` |
| Context window | **4,096 tokens** | `OLLAMA_CONTEXT_LENGTH` |
| Hardware | 2 vCPU Intel Xeon Sapphire Rapids @ 2.6 GHz, no GPU | host |
| Ollama CPU budget | **1.0 core** (`cpus: 1.0`), 2.2 GB RAM limit | `docker-compose.ai.yml` |
| Concurrency | `OLLAMA_NUM_PARALLEL=1`, one model resident | same |
| Gateway limits | queue 24 global / 4 per app, 120 s timeout | `GATEWAY_MAX_QUEUE*` |

**Measured throughput, five independent runs:**

| Test | Prompt tokens | Output tokens | Decode rate |
|---|---|---|---|
| Short greeting | 37 | 10 | **6.8 tok/s** |
| Three-item list | 42 | 14 | 6.0 tok/s |
| Two-sentence customer reply | 52 | 29 | 6.1 tok/s |
| Count to 40 (sustained) | 45 | 111 | 5.4 tok/s |
| Four sentences | 37 | 80 | **4.8 tok/s** |

So the honest range is **4.8–6.8 tokens/second, settling at about 5 tokens/second sustained** as generation length grows. The original claim of 5.5–6.4 came from short generations; a long draft runs at the bottom of that range.

**The number that matters is prompt evaluation, not generation.** Prefill costs 7–10 ms *per token* — far more than emitting one:

| Prompt tokens | Prompt eval time | Effective |
|---|---|---|
| 37 (cached) | 0.12 s | cache hit |
| 42 | 1.01 s | 41 ms/token |
| 52 | 1.11 s | 21 ms/token |
| 67 | 2.45 s | 37 ms/token |
| 2,000 (projected) | 15–21 s | — |

A 2,000-token booklist therefore costs 15–20 seconds *before the model writes a single word*, against 4,096 tokens of total context. **This, not token generation, is the real constraint on the product.** The practical consequences:

- A booklist over roughly **2,500 tokens (about 100–150 line items) cannot be quoted in one pass** — prompt plus answer would exceed the 4,096-token window. Long booklists need chunking, a larger context, or both.
- The 120-second gateway timeout becomes binding once prompt evaluation is counted: a draft beyond roughly **500 output tokens will time out**. The compose comment already anticipates this ("120s covers a 500-token draft at ~5.5 tok/s").
- **Nothing in the code caps generation length.** There is no `num_predict` and no `max_tokens` anywhere in `api/src` — the only guard is the gateway timeout. One runaway generation occupies the single worker for two full minutes. A per-call `num_predict` is a one-line fix and should land before AI drafting is exposed to more workspaces.

**What it costs to run.** The model sits on hardware already paid for, so there is no marginal inference bill — but the hardware is not free:

| Path | Monthly cost | Throughput | Notes |
|---|---|---|---|
| **Today** — existing 2 vCPU host, shared | **~$0 marginal** | ~5 tok/s, 1 concurrent | Ollama capped at 1 core; ~50% of host CPU under load |
| Add 2 vCPU to this host | ~$12–24 | ~10 tok/s | Doubles prefill and decode; a VPS resize |
| Add 4 vCPU / 16 GB dedicated | ~$24–48 | ~20 tok/s | Comfortable for the whole app group at current volume |
| GPU host (RTX 4000 Ada / L4 class) | ~$150–400 | 60–120 tok/s | 15–20× faster; justified only by real volume |
| Managed API (GPT-4o-mini class) | ~$2–6 per 1,000 drafts | 50+ tok/s | Fast, but a per-draft bill and customer data leaves the host |

At 5 tokens/second and roughly 500 tokens per draft, **one draft occupies the AI worker for about 100 seconds**. With a single worker slot that is **~30 drafts per hour, platform-wide, across all seven apps** — enough for early adoption, not for a busy day.

The economic argument for staying self-hosted is simple: 1,000 drafts a month at ~500 tokens each is about 500,000 tokens, which a managed API would price at a few dollars. On owned hardware the marginal cost is zero and stays zero. What is being traded is speed and context length, not money — and both are cheap to buy back.

**Three cheap upgrades, in order.**

1. **Raise the CPU cap and the context window.** `cpus: 1.0` → `2.0` on the Ollama container and `OLLAMA_CONTEXT_LENGTH: 4096` → `8192`, on a host with the cores to spare. Roughly doubles throughput and doubles the booklist ceiling. No code change.
2. **Cap generation per call** — `num_predict` of about 600 on the booklist path — so one bad request cannot hold the only worker for two minutes.
3. **Pin the prompt template.** With prompt caching already active, a fixed system prompt prefix turns repeated 2-second prefill into a cache hit. This is the highest-leverage change per line of code on the list.

**The known operational failure.** The gateway forwards to Ollama's `/api/chat`, and a native `/api/generate` call sent through it returns an empty body with `done_reason: "load"` rather than a completion. iQuote is unaffected — `ollama-client.ts` already uses `/api/chat` — but any future caller that reaches for `/api/generate` will appear to succeed and return nothing. Worth normalising in the gateway before a second consumer is written against it.

### 3.5 WhatsApp integration

WhatsApp is not a notification channel in iQuote. It is **the primary customer channel**, and the product treats it as a first-class inbox rather than an afterthought.

**How a workspace connects.** A business owner opens Settings, scans a QR code with WhatsApp → *Linked devices*, and their number is linked. Each workspace gets its own independent session; there is no shared number and no per-message fee to Meta. The pairing code expires after 55 seconds and is cleared the moment the phone accepts the scan, so the panel never shows a code that can no longer be used.

**What the inbox then does:**

- **Inbound messages** land in the unified inbox alongside quote, bookshop and scope enquiries — one reply window, not four apps.
- **Outbound replies** go back on the same thread, with delivery status.
- **Live arrival** — the bell, toast and chime all fire from the same SSE event, so a message arriving at 09:00:05 is visible at 09:00:05 rather than on the next poll.
- **AI draft suggestions** — when the assistant is enabled for that workspace, an inbound message gets a suggested reply written into the thread as `iQuote AI · suggested reply` with `DRAFT` status. A human sends it. The assistant never speaks for the business on its own.
- **Enquiry replies** are normalised to a valid WhatsApp JID first — a form phone like `0712 345 678` is not a JID, and sending to it fails silently without the normalisation step.
- **Session restore** — linked sessions reconnect on API restart, so a deploy does not silently disconnect every workspace.

**The honest risk.** The link is built on Baileys, an unofficial WhatsApp Web client. WhatsApp can ban a number for using it. This is accepted risk, recorded in §7.8, and the mitigation is architectural rather than technical: the inbox is channel-agnostic, so a workspace that loses WhatsApp keeps quote, bookshop and scope enquiries. It is the one place in this platform where a third party can unilaterally break a customer's workflow, and it is documented as such rather than hidden.

### 3.6 QR codes — the offline-to-online bridge

Kenyan SMEs win work in the physical world: a shop counter, a noticeboard, a delivery van, a business card. iQuote turns those surfaces into entry points. There are **three distinct QR codes**, and only two of them are marketing surfaces:

**1. Catalogue QR** — the shop sign that sells for you.
`GET /api/marketplace/profile/catalogue-qr` returns a URL and an 800px SVG, rendered at error-correction level **H** so it survives being printed small, dirty, or partly scuffed. Scanning opens the supplier's public catalogue page, tagged `utm_source=shop-qr` so the owner can see which scans turned into enquiries.

**2. Booklist request QR** — the noticeboard that fills your inbox.
`GET /api/marketplace/profile/booklist-enquiry-qr` returns a code pointing at the supplier's public request form. A school posts it, a parent scans it, submits a booklist — and the enquiry arrives in the supplier's unified inbox with an AI-drafted quote already attached. This is the whole marketplace thesis in one physical artefact: the customer never installs anything, and the supplier never types the request out.

Both marketing QRs are gated on a **verified** supplier profile, which is what stops the codes becoming a spam vector. Both carry the brand green (`#0F765D`) rather than default black.

**3. WhatsApp pairing QR** — plumbing, not marketing.
The code in Settings that links a device. It expires in 55 seconds, is cleared on successful pairing, and is only shown to users who can manage the connection. It is listed here only so the three are not confused: two are printed and scanned by customers, one is scanned once by the owner.

**A fourth surface worth noting.** Quote and invoice PDFs carry a QR code pointing at the document's public URL, coloured with the tenant's own brand colour, toggled per document template. A printed invoice becomes scannable — the customer lands on the live document, not a static image of it. The code is part of the PDF cache key, so changing the brand colour cannot serve a stale PDF with the wrong-coloured code.

### 3.7 Documents

One design system controls preview, download and email attachment for **quotes, invoices and receipts** — five templates, tenant-selectable colour, logo sizing, layout and wording. Documents are frozen at send time: a quote sent in November looks the same in March, which is what makes it evidence.

### 3.8 Document intake and OCR

Booklists arrive as a photo of a page, a Word export, a spreadsheet, or a PDF from a school. The intake pipeline turns any of them into text the AI can quote from. It is built in two tiers, and **only the second tier is unconfigured**.

**Tier 1 — local extraction, works today with no cloud account.**

| Input | Method | Cost |
|---|---|---|
| PDF with a text layer | `pdfjs` — reads the embedded text | none |
| XLSX | `xlsx`, sheet by sheet, cells joined with `\|` | none |
| CSV | read directly, BOM stripped | none |

This covers the common case: a booklist exported from Word or Excel, or a supplier's quote as a PDF. No credentials, no network call, no per-page charge.

**Tier 2 — AWS Textract, built but switched off.**

`api/src/ocr-service.ts` is complete. It handles the two cases local extraction cannot:

- **Photos** (JPEG/PNG) via synchronous `DetectDocumentText`. WebP is converted to PNG with `sharp` first, because Textract does not accept WebP.
- **Scanned PDFs** via asynchronous `StartDocumentTextDetection` — upload to S3, poll for up to 120 seconds, page through results with `NextToken`, then delete the object in a `finally` block. The S3 object is always removed, including on failure.

**It has never run in production.** `.env.prod` contains no `AWS_*` keys. The pipeline is honest about this rather than degrading quietly: a photo returns `OCR_UNAVAILABLE` with the message *"Reading text from a photo is not switched on yet. Type or paste the list instead — it is just as fast"*, and a scanned PDF returns `SCANNED_PDF` with a similar prompt. A user is never shown an empty quote that looks like it worked.

The UI already knows the state — `GET` workspace settings reports `attachmentReadable: ocrConfigured()` — so the upload control can be hidden or explained rather than letting a user fail into it.

**What is needed to switch it on.** Nothing in code. Four environment variables on the production host, plus the AWS resources behind them:

1. **S3 bucket** in `AWS_REGION` — transient scratch space for scanned PDFs. Objects are deleted after each job, so lifecycle expiry is a backstop, not a requirement.
2. **IAM user or role** limited to `textract:DetectDocumentText`, `textract:StartDocumentTextDetection`, `textract:GetDocumentTextDetection`, and `s3:PutObject` / `s3:DeleteObject` on that one bucket. No other AWS service is used anywhere in the platform.
3. The four values into `/srv/iquote/.env.prod`:

```
AWS_REGION=ap-south-1
AWS_ACCESS_KEY_ID=…
AWS_SECRET_ACCESS_KEY=…
AWS_TEXTRACT_BUCKET=iquote-textract
```

`docker-compose.prod.yml` already passes all four into the API container (lines 86–89), so no compose change is required. Because they are environment-only changes, the container must be recreated — `docker compose --env-file .env.prod up -d api` — a rebuild is not needed.

**Cost note.** Textract bills per page (roughly $1.50 per 1,000 pages for text detection). At the volumes this product targets — a few hundred booklists a month — the cost is negligible. It is worth setting an AWS budget alarm anyway, since the endpoint is reachable by any signed-in user and a loop would be expensive.

**Why it is deliberately not a launch blocker.** Local extraction covers the majority of real booklists. Turning Textract on improves the photo case; leaving it off costs a "please type it instead" prompt, not a broken product. That is the right trade until there is evidence that photos are the dominant input.

### 3.9 Platform operations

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
| API test files / test cases | 42 / 502 passing |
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
- 502 automated tests passing, including tenant-isolation, authorization, upload rejection and quote-math suites.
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
| Baileys is an unofficial WhatsApp library | Product | Accepted risk; numbers can be banned. Inbox is channel-agnostic, so a lost WhatsApp session does not lose quote, bookshop or scope enquiries. WhatsApp Business API is the upgrade path if bans become frequent |
| QR codes point at a page that requires a verified profile | Product | Gating is deliberate — it stops the codes becoming a spam vector. Cost is that an unverified supplier cannot print one |
| Single-host deployment | Availability | Backups and restore rehearsed; vertical scaling available |

---

## 8. Roadmap

| Horizon | Work | Commercial meaning |
|---|---|---|
| **Now → Jan 2027** | Verified email sender; monitoring and alerting; refund policy; domain split of the API and quote workspace | Platform is supportable at scale |
| **Now (cheap)** | Switch on AWS Textract — four env vars, no code | Photos and scanned booklists work |
| **Now (cheap)** | AI capacity: raise Ollama to 2 cores and 8k context, cap `num_predict` per call | Drafts twice as fast; booklists twice as long |
| **Q1 2027** | NCBA Open Banking: plumbing, then PesaLink/bank-to-wallet payout leg | "Pay supplier" and "refund" ship |
| **Q2 2027** | Reconciliation and statement ingestion; merchant settlement ledger | Marketplace fees become collectable |
| **Q2–Q3 2027** | Marketplace pilot against pre-agreed thresholds; GO/NARROW/STOP decision | Demand evidence before further build |
| **Q3 2027** | **Delivery management** — delivery entity, partial delivery, proof of delivery, dispatch, customer-visible status | Closes the gap between "job tracked" and "goods handed over" |
| **Q3 2027** | **Play Store release** — TWA wrapper, privacy policy, data-deletion route, store listing | Distribution beyond the browser |
| **Q3 2027 →** | Industry packs, eTIMS, inventory | Vertical depth after validation |

Sequencing rule: **no marketplace build work before pilot evidence**, and **no merchant settlement before the payout leg is proven on ourselves**.

Two further sequencing notes:

- **Textract is the cheapest win on this list.** Four environment variables against built, tested code. It should not wait for a quarter boundary.
- **AI capacity is the second cheapest.** Two compose values and a `num_predict` cap. The current 1-core, 4k-context setup is the tightest constraint in the product and the least expensive to lift.
- **Delivery management before the Play Store.** Shipping an app that cannot record a partial delivery puts the weakest part of the product in front of the widest audience. The store is distribution; delivery is the product.

---

## 9. Summary of what is built

| Area | Status |
|---|---|
| Quotation, versioning, public approval | Production |
| Branded PDF documents (quotes, invoices, receipts) | Production |
| Contacts, catalogue, price lists | Production |
| Projects, milestones, costs, customer progress links | Production |
| Marketplace RFQ cycle — draft, match, invite, quote, close, award, purchase order | Production (behind pilot flags) |
| Marketplace proposal ranking — weighted scoring, compliance checks, AI-explained ranking | Built — read-only, awards nothing |
| Document intake — PDF text layer, XLSX, CSV | Production |
| Document intake — AWS Textract (photos, scanned PDFs) | **Built, not configured** — no AWS credentials |
| Invoices, payments, allocations, refunds, reconciliation events | Production |
| Expenses, profit & loss, chart of accounts | Production |
| Reports (funnel, receivables, job profitability, currency-aware) | Production |
| Team, roles, invitations | Production |
| Unified inbox (WhatsApp, quote, bookshop, scope) | Production |
| WhatsApp linked-device sessions, live message arrival, session restore | Production |
| WhatsApp AI reply drafts (human sends) | Production, per-workspace toggle |
| AI drafting with price-safety guardrails | Production |
| AI throughput and context headroom | **Thin** — 1 CPU core, 4,096-token context, ~5 tok/s sustained |
| Catalogue QR + booklist request QR (verified suppliers) | Production |
| QR code on quote/invoice PDFs | Production, per-template toggle |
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
