# iQuote Web Content Audit
*Prepared: 2025 · Read-only investigation — no source files were modified.*

---

## 1. Executive Summary

Five-bullet verdict on the current state of iQuote's web-facing content:

1. **The marketplace is sold as a concept that doesn't exist yet — but it's fully built.** Every public surface (landing `site-market` section, `/market` page header, `/market` page hero, opportunity board, vendor callout) describes the marketplace as a "concept preview," "planned product direction," or "pilot access is planned." The backend has live RFQ, supplier invitation, proposal comparison, purchase orders, and procurement panels. This is the single most damaging content gap.

2. **The landing page targets two industries (studios and trades) while the product now serves 21.** The `hero-personas` row lists "Studios · Trades & Contracting · Consultants · Growing businesses." The onboarding `fallbackIndustryTypes` array contains 19 specialised industry types (bookshop, pharmacy, hardware, agrovets-adjacent, auto repair, salon, tailoring, printing, events, photography, etc.). None of these appear in any marketing copy.

3. **Trust signals are absent.** The testimonials section (`site-testimonials`) contains zero actual customer quotes — only three self-authored "early access points" presented as testimonial cards. There are no customer logos, stats, case studies, or named reviews.

4. **The M-Pesa and PWA stories are half-told.** The hero reassurance line mentions M-Pesa. The Africa section says mobile money integrations are "in progress." But M-Pesa customer payment collection is a live, plan-gated feature (Growth+). The app is installable as a PWA with full offline support — this is not mentioned anywhere on the marketing site.

5. **SEO metadata is thin.** `index.html` has a single `<meta name="description">` ("Create, share, and track business quotations with iQuote.") and no Open Graph, Twitter Card, or structured data tags. The page title is "iQuote — Simple business quotations" — no geographic or industry signals for search.

---

## 2. Landing Page Audit

### 2.1 Header / Navigation (MarketingSite.tsx lines 283–287)

| Element | Current text | Assessment |
|---|---|---|
| Nav: Market link | `Market <span class="market-nav-badge">Preview</span>` | The word "Preview" actively tells visitors the marketplace isn't real. Remove or replace with "Marketplace" |
| Nav links | "How it works · Features · Market Preview · Plans" | Missing: Marketplace, Pricing, Industries |
| CTA | "Start your trial ↗" | Adequate |

**Gap:** The nav badge "Preview" labels the live marketplace as not ready. File: `MarketingSite.tsx` line ~286.

---

### 2.2 Hero Section (`site-hero`, lines 291–357)

**Headline:** `Good work deserves a clear quote.`
**Lede:** "Create thoughtful quotes, share them in one link, and know exactly when a customer is ready to move forward."
**Reassurance:** "14-day free trial · no card needed · pay monthly by M-Pesa after"

**Assessment:**
- The headline is clean and memorable. The lede is functional but generic — it could describe any quoting tool. It says nothing about Africa, mobile money, or multi-industry depth.
- The floating badge shows `KSh 181,440` — good localisation signal — but that number belongs to a branding/studio scenario that excludes most of the 21 supported industries.
- The interactive quote document (North Studio, Brand identity & launch kit) positions iQuote purely as a creative agency tool. A bookshop owner, pharmacist, or hardware retailer will not recognise their business here.
- The persona chips (`hero-bottom`, line ~355) list: Studios · Trades & Contracting · Consultants · Growing businesses. This covers 4 of 21 industry types and excludes all the product-based businesses (retail, bookshop, pharmacy, hardware, restaurant) where the marketplace and product catalogues are most relevant.
- The M-Pesa mention is buried in reassurance microcopy; it isn't a feature claim.

**Suggested improved lede:**
> "Quote for any kind of work — from school booklists to building projects. Send a link, track approval, collect payment by M-Pesa."

---

### 2.3 Intro / "How it works" Section (`site-intro`, lines 362–387)

**Headline:** "From 'how much?' to 'let's do it.'"
**Stats:** 26+ African markets · 1 link · 14d free

**Assessment:**
- The stats are good but incomplete. There is no stat for industry types, marketplace size, or transaction volume that would indicate scale.
- The editorial desk photo (Unsplash `1664575262619`) shows a creative/editorial setting. It reinforces the studio-only positioning.
- The "Quote sent · Awaiting customer review" badge is a good live-signal touch.

**Gap:** The 21 industry types and marketplace are not referenced at all in this section.

---

### 2.4 Testimonials Section (`site-testimonials`, lines 388–400)

**Headline:** "Help shape iQuote."
**Content:** Three cards with self-authored points ("Opens on any phone," "Made for M-Pesa-first businesses," "Built with early customers") — these are `earlyAccessPoints`, not customer testimonials (defined at lines 42–46).

**Assessment:** This section heading says "BUILT WITH EARLY BUSINESSES" but no actual business voice or name is present. The cards are written from iQuote's own perspective, not a customer's. This directly undermines trust. A visitor scanning for social proof finds none.

**Gap:** No real testimonials. The section structure exists and the design supports them — it just needs actual customer quotes.

---

### 2.5 Features Section (`site-features`, lines 401–432)

Three cards:
1. "Quotes that feel considered" — polished documents with line items, tax, terms.
2. "One clear link to share" — secure customer view, no account needed.
3. "Know what happens next" — quote opened/approved/declined tracking.

**Assessment:**
- These three features are real and well-described.
- **Absent features that exist:** Jobs & milestones, M-Pesa customer payment collection, product catalogues / price lists, the marketplace (RFQ, supplier discovery, proposals, purchase orders), procurement panel, team roles, reports, invoice-to-payment workflow.
- The feature section sells iQuote as a quoting tool only. The workspace is a full job management and procurement platform.
- Each feature card links to `#plans` ("Explore the workspace ↗") — a missed opportunity for a live demo or more specific feature detail.

---

### 2.6 Africa / Currency Section (`site-africa`, lines 433–465)

**Headline:** "Quote in your local currency."
**Copy:** "Local currency support across 26 African markets… Mobile money integrations in progress."

**Assessment:**
- The 26-market currency support is real and well-presented with flag chips.
- **Critical inaccuracy:** "Mobile money integrations in progress" is false for Kenya. M-Pesa customer payment collection is a live, plan-gated feature visible in `InvoicesPanel.tsx` (line ~384 references `M-Pesa customer collection`). The marketing site says it's not done yet.
- The provider list ("MTN MoMo · Airtel Money · More networks") implies nothing works yet, when M-Pesa in Kenya does.
- `africa-availability-note` reads: "Currency support does not mean mobile payments are live in every market." — This is correct nuance but should not be the primary message for the Kenyan market where M-Pesa is live.

**Suggested corrected copy:**
> "Pay and collect by M-Pesa. iQuote supports mobile money collection for Kenyan businesses on the Growth plan. More networks are coming."

---

### 2.7 Market Section on Landing (`site-market`, lines 466–527)

**Kicker:** "A NEW WAY TO FIND WORK"
**Headline:** "Good work should find its way to you."
**Body:** "iQuote Market is our next product direction: customers post what they need, and relevant businesses can be invited to send a proposal."

**Explicit false statements (all in `MarketingSite.tsx`):**
- Line 502: "iQuote Market is our **next product direction**" — it is a current product.
- Line 516: `<div class="market-direction-chip">↗ PLANNED PRODUCT DIRECTION</div>` — the marketplace is built.
- Line 524: "Market is a concept preview. It is not available for customer or provider sign-up yet." — `MarketplaceSetup.tsx` has a full profile creation flow with `POST /api/marketplace/profile`.
- Line 512 (window bar): "iQuote Market **CONCEPT PREVIEW**" — rendered prominently in the demo window.

The demo window's footer explicitly says "Illustrative flow · not a live request" (line 512). This is the opposite of what should be communicated.

---

### 2.8 How It Works / Steps Section (`site-steps`, lines ~528–532)

Three steps: Verify email → Add your business → Explore a trial plan.

**Assessment:**
- Clear and low-friction. Good.
- Step 2 says "Choose a name, country, and contact number" but onboarding step 3 also includes business type selection — the most important step for industry-specific catalogs. This is omitted from the marketing steps.
- Step 3 says "Pick the plan you expect to use" — accurate.
- **Missing:** No mention that picking your business type pre-loads an industry catalogue (quote templates, service categories, item price lists). This is a compelling differentiator that is never explained.

---

### 2.9 Plans Section (`site-plans`, lines ~533–535)

| Plan | Price | Quotes | Users |
|---|---|---|---|
| Starter | KSh 800/mo | 30 quotes | 1 user |
| Growth | KSh 1,500/mo | 500 quotes | 2 users |
| Team | KSh 4,500/mo | 2,000 quotes | 5 users |

**Assessment:**
- Prices loaded live from `/api/public/plans` with fallback values — good resilience.
- The feature list for each plan is accurate but minimal. Starter omits: price lists, jobs (not in Starter). Growth omits the marketplace access. Team omits procurement panel.
- Growth is marked "GOOD PLACE TO START" — appropriate.
- **Missing:** The marketplace is not mentioned as a feature in any plan tier. Supplier inbox, RFQ posting, and proposal comparison exist in the product but are absent from pricing copy.
- Trial copy ("up to 7 quotes and 7 invoices") is dynamically pulled — good.

---

### 2.10 Final CTA & Footer

**CTA headline:** "Make your next quote your best one yet."
**Footer tagline:** "Thoughtful quoting for growing businesses."

**Assessment:** Both anchor on quoting only. The footer tagline could better reflect the broader platform: marketplace, jobs, payments, multi-industry.

---

## 3. Onboarding Flow Audit

### Step 1 — Account (lines ~544–547)
**Heading:** "Let's get your workspace started."
**Copy:** "Create your sign-in. We'll verify your email before setting up your business."

- Clear and low-friction. ✓
- **Gap:** No value proposition at this step. A visitor who isn't yet convinced doesn't get a final reason here. A one-line reminder ("You'll get 14 days free, no card needed") would reduce drop-off.
- Terms note: "By continuing, you agree to iQuote's terms and privacy policy." — no link to either document. This may have legal/compliance implications.

### Step 2 — Email verification (lines ~548–553)
**Heading:** "Check your inbox."

- Clear. Code input is appropriately styled.
- Resend button is present but the UX of clicking it (which submits a fake form event) is fragile; functionally it works.
- **Gap:** No explanation of why verification is needed (trust signal for the user, not just the app).

### Step 3 — Business details (lines ~554–559)
**Heading:** "Tell us about your business."
**Copy:** "Choose what you do. We'll start your workspace with relevant service categories and quote templates. You can change everything later."

- Good — explicitly mentions that business type pre-loads templates. ✓
- The business type dropdown uses `fallbackIndustryTypes` (19 options) but loads from `/api/public/industry-types`. The fallback contains "Handyman / home repair," "Plumbing," "Electrical," "Bookshop / Stationery," "Pharmacy / Chemist," etc. — this breadth is never communicated on the marketing site before signup.
- **Gap:** The dropdown has no explanatory text per option. When a bookshop owner selects "Bookshop / Stationery," they don't know they'll get a school booklist template pre-loaded. A tooltip or sub-label per category would significantly increase perceived value.
- Country defaults to Kenya — appropriate. ✓

### Step 4 — Plan selection (lines ~560–562)
**Heading:** "Choose your workspace shape."
**Copy:** "No card needed. Your 14-day trial includes Growth features and up to {trialLimits.quotes} quotes and {trialLimits.invoices} invoices."

- Plan comparison is functional but feature strings are dense (e.g., "Up to 500 new quotes a month · Branded quotes shared by one link · Customer approval and tracking · Invoices and payment records · Up to 2 users").
- **Gap:** Marketplace / supplier features are absent from all plan descriptions.
- The "14-day trial" pill on each plan is good reassurance. ✓

### Step 5 — Completion (lines ~563–565)
**Heading:** "Welcome to {businessName}."
**Copy:** "Your 14-day free trial is active, with Growth features included."

- Clean and positive.
- **Gap:** No "what happens next" guidance. The user clicks "Open your workspace ↗" and lands cold in the workspace with no hint of what to do first (create a quote? set up price list? build a team?). An onboarding checklist or welcome tour is absent.
- The aside panel (`OnboardingAside`, lines ~634–639) throughout signup shows: "A clear quote turns good work into a confident yes." This is fine for quoting but doesn't reflect the marketplace or industry depth the user is about to discover.

---

## 4. /market Page Audit

### Current state (MarketLanding component, lines 552–632)

**What it says:**
- Header: `<span class="market-preview-label">Concept preview</span>` — prominent in the nav bar.
- Hero kicker: "IQUOTE MARKET · PRODUCT PREVIEW"
- Hero body: "Market is **being designed** to help customers describe a real need..."
- Hero note: "Market is **not open** for customer requests or vendor applications yet."
- Opportunity board kicker: "A SAMPLE MARKET FEED" / "SAMPLE DATA ONLY · No live buyer requests"
- Vendor callout: "PILOT ACCESS IS PLANNED" / "Vendor applications are **not open yet**."
- Footer: "iQuote Market · Concept preview"

**What is actually true:**
- `MarketplaceSetup.tsx` implements a full marketplace profile setup (`POST /api/marketplace/profile`, `PUT /api/marketplace/profile`) with role selection (BUYER / SUPPLIER / BOTH), service categories, coverage areas, contact details, verification status.
- `RFQPanel.tsx` implements full RFQ creation, management, supplier matching, and invitation.
- `SupplierInbox.tsx` implements the full supplier-side: invitation response, proposal submission, credit packs, payment.
- `ProposalComparison.tsx` and `PurchaseOrdersPanel.tsx` are built and in the workspace.
- `ProcurementPanel.tsx` implements a full procurement requisition and approval workflow.

**Every claim on the /market page is false.** The marketplace is live and accessible to signed-in users. The /market page actively prevents potential suppliers and buyers from signing up by telling them it's not available.

### What the /market page should say:

| Section | Current | Should be |
|---|---|---|
| Header badge | "Concept preview" | Remove, or replace with "Live now" |
| Hero kicker | "PRODUCT PREVIEW" | "JOIN THE MARKETPLACE" |
| Hero body | "Market is being designed…" | "Post a request or offer your services — iQuote Market connects buyers and suppliers across Africa." |
| Hero note | "Not open for applications yet" | "Sign up for iQuote to access Market as a buyer or supplier." |
| Opportunity board | "SAMPLE DATA ONLY" | Show live open RFQs (or a curated subset) |
| Vendor callout | "Pilot access is planned" | "Create your supplier profile today" with link to signup |
| Footer | "Concept preview" | "iQuote Market" |

---

## 5. Public Pages Audit

### 5.1 PublicQuote.tsx

**What a customer sees when they click a quote link:**

- Top bar: iQuote brand mark (iQ wordmark) + status badge + PDF download + Print.
- Left rail: Total amount, document number, decision panel ("Review this quotation"), approve/decline buttons, comment textarea, contact note.
- Right: Full `QuoteDocument` component (the branded quote itself).
- Below: `PublicProjectDetails` (project milestones + invoice), `QuoteChatter` (messaging).

**Assessment:**
- The experience is functional and professional. ✓
- The iQuote brand is present but minimal — the top bar only shows "iQ / iQuote." There is no tagline, no "powered by iQuote" badge on the quote document itself, no link back to iQuote for the customer to explore the platform if they want to use it themselves.
- **Conversion opportunity missed:** A customer approving a quote may themselves run a business. There is no prompt ("Does your business send quotes? Try iQuote free →"). This is a low-friction referral touch that could drive signups.
- The decision panel heading is "Review this quotation" — appropriate. The approve button is "Approve quotation" — clear. ✓
- For a declined quote, the message is "You declined this quotation. The business has been notified." — adequate but cold. No next-step guidance for the customer.
- Quote status badge uses CSS classes (`status-sent`, `status-approved`, etc.) — these are well-structured. ✓
- Version update notice ("This is version {N}, replacing...") — good for revised quotes. ✓
- **Gap:** No "share to WhatsApp" or similar action for the customer to forward the quote. Many Kenyan SME decisions are made in WhatsApp groups.
- **Gap:** The page title in the browser is "iQuote — Simple business quotations" (from `index.html`) regardless of which quote is being viewed. Dynamic title per quote would improve trust.
- Error state ("This quote link is unavailable") is minimal but functional.

### 5.2 PublicJobProgress.tsx

**What a customer sees at the job progress link:**

- Top bar: iQuote brand mark + organisation name (or "Your service provider").
- Body: `PublicProjectDetails` (milestones, invoice).
- Optionally: `QuoteChatter` for messaging if `conversationAvailable`.

**Assessment:**
- Functional but very sparse as a branded experience.
- The top bar shows "Your service provider" as fallback if `organisation.name` is null — this is a placeholder string a customer could see in production. It should read something more professional: e.g., "Track your project" with the iQuote mark.
- No progress percentage, no visual timeline beyond milestone checkmarks, no estimated completion date at the top level.
- The page shares CSS with `public-quote-page` — it inherits the quote page's styles without having been individually optimised for a progress-tracking experience.
- **Gap:** No customer-facing onboarding: "What is this page? How do I use it?" First-time customers following a job progress link may be confused.

### 5.3 PublicProjectDetails.tsx

**Component shared by both public pages.**

- Shows project title, status badge, milestones with completion status and dates. ✓
- Invoice section shows subtotal, tax, total, amount paid, balance due, line items table. ✓
- Empty milestone message: "The team will post customer-visible milestones here as work is scheduled." — honest and adequate. ✓
- Invoice pending message: "The business will share the customer invoice in this same link when it is ready." — good. ✓
- Uses `en-KE` locale for date formatting — good. ✓
- **Gap:** No payment action for the customer when a balance is due. The invoice shows balance_due but there's no "Pay now" button or M-Pesa prompt visible to the customer. This is a significant conversion gap for businesses that have M-Pesa collection enabled.

---

## 6. Marketplace Positioning Gaps

This is the highest-impact gap in the entire web content audit.

### 6.1 Landing page section (`site-market`)
- **Line 502:** "iQuote Market is our **next product direction**" — wrong. It's live.
- **Line 516:** Chip reads "PLANNED PRODUCT DIRECTION" — wrong.
- **Line 524:** "Market is a concept preview. It is not available for customer or provider sign-up yet." — wrong. `MarketplaceSetup.tsx` has a working profile form.
- **Line 512:** Demo window bar labels content "CONCEPT PREVIEW" with disabled "Preview opportunity" button.

### 6.2 Navigation badge
- Line ~286 in the `site-nav`: `Market <span class="market-nav-badge">Preview</span>` — the word "Preview" is prominently badged in green on every page load.

### 6.3 /market page — all major sections
- Hero: "being designed," "not open yet."
- Opportunity board: "SAMPLE DATA ONLY."
- Vendor callout: "PILOT ACCESS IS PLANNED," "not open yet."
- Footer: "Concept preview."

### 6.4 Plans section
- None of the three plan cards mention marketplace features (RFQ posting, supplier invitations, proposal comparison, purchase orders). A supplier evaluating plans has no way to know the marketplace is part of the product.

### 6.5 Features section
- Three feature cards (polished quotes, link sharing, tracking) make no reference to the marketplace. A buyer who needs to source suppliers doesn't see iQuote as a solution from this section.

### 6.6 Completely absent marketplace copy
The following marketplace capabilities have no public-facing description anywhere on the marketing or /market site:
- **RFQ posting** — buyers can post structured requests with line items, budget, and deadline.
- **Supplier discovery** — the platform matches and invites suppliers by service category and coverage area.
- **Proposal submission and comparison** — suppliers submit proposals; buyers compare them side by side.
- **Purchase orders** — awarded proposals convert to POs, with dispute management.
- **Procurement workflow** — multi-level approval, budget tracking, requisition management (useful for schools, government, NGOs).
- **Verification status** — suppliers can be verified, adding trust.
- **Pilot cohort** — `pilotCohort` field in `MarketplaceProfile` suggests there's an early-access programme not communicated publicly.

---

## 7. Industry Targeting Gaps

### 7.1 Current targeting
The site targets: Studios · Trades & Contracting · Consultants · Growing businesses (from `hero-personas` row, line ~355).

The features section example quote is a brand identity project (North Studio, KSh 181,440) — a creative agency scenario.

### 7.2 Supported industries (from fallbackIndustryTypes, lines 69–78)
The product actually serves:
- Handyman / home repair
- Plumbing, Electrical, Cleaning
- Construction & contracting
- Consulting & professional services
- Creative studio ← only one marketed
- Retail & product sales
- **Bookshop / Stationery** ← strong story, absent from marketing
- Hardware Store
- **Pharmacy / Chemist** ← absent
- Restaurant / Catering
- Auto Repair / Garage
- Salon / Barbershop
- Tailoring / Fashion
- Printing Services
- Event Planning
- Photography
- General service business

### 7.3 The Wapendwa Bookshop use case
The school booklist → quote flow (parent receives a quote link for their child's booklist, approves it, pays via M-Pesa) is one of the most culturally resonant and unique use cases for the Kenyan market. It differentiates iQuote from generic quoting tools because it covers product-based businesses with structured catalogues.

**This story is entirely absent from the marketing site.** The word "bookshop" appears nowhere in any marketing copy. The "school booklist" scenario does not appear. The asset files include only `persona-studio.jpg` and `persona-trades.jpg` — there is no bookshop or retail persona image.

### 7.4 Pharmacy / chemist use case
A pharmacy issuing a quote for a medical supply order is a high-volume, high-trust use case. Pharmacies frequently supply to schools, clinics, and government facilities — connecting this to the procurement panel would be compelling. Absent entirely.

### 7.5 Agrovets
The audit brief notes agrovets as a supported type but this slug does not appear in the `fallbackIndustryTypes` array in the current code (it may exist as a live API-sourced type). If present, it represents a large segment of Kenyan rural commerce that is entirely unaddressed in the marketing.

---

## 8. Trust and Social Proof Gaps

### 8.1 What exists
- `earlyAccessPoints` array: three self-authored "trust" points formatted as testimonial cards. These are product features described in first person from iQuote's view — not customer voices.
- Unsplash faces (Amina, David, Siti) are referenced as face constants but are not used in any visible testimonial with a quote.
- Section header says "BUILT WITH EARLY BUSINESSES" — implies real customers, but no customer is named.

### 8.2 What is missing
- **No real customer testimonials.** Not a single named customer, business, or location.
- **No case studies.** The Wapendwa Bookshop scenario (or equivalent) as a 2-paragraph story would be highly credible.
- **No stats.** No "X quotes sent," "X businesses," "X countries." The intro section stat block shows "26+ African markets" and "14d free" — these are product features, not social proof.
- **No customer logos.** Even 3–4 small business logos would materially increase conversion for a sceptical SME owner.
- **No press or partner mentions.** If iQuote has been mentioned in any blog, tech publication, or accelerator, this is absent.
- **No "as seen in" or accreditation.** Kenya ICT Board, Safaricom partnership (if any), etc.
- **No star rating or review count.** Even a "rated X/5 by our early users" claim (if true and documented) would help.

### 8.3 Trust gap severity
For a Kenyan SME deciding whether to give a software tool their customers' data and their business workflows, the absence of any real social proof is a significant conversion blocker. The site looks professional but entirely self-referential.

---

## 9. Mobile and PWA Gaps

### 9.1 PWA configuration (web/public/manifest.webmanifest)
The manifest is correctly configured:
- `display: "standalone"` — will install as an app.
- `theme_color: "#176b4b"` — green, matches the brand.
- Maskable icons provided. ✓
- Description: "Create, share, and track business quotations." — functional.

The service worker (`sw.js`) exists in `/web/public/`.

### 9.2 Offline page (web/public/offline.html)
- Styled with the old blue (`#0052ff`) CTA button, not the current green brand. This is an inconsistency visible to users who go offline.
- The brand mark shows "Q." not "iQ" — different from the current marketing site brand mark.
- The copy is good: "Quote drafts can be queued on this device and will sync after reconnection." ✓
- Background colour (`#f4f8fd`) uses the old blue-canvas token, not the current warm `#fbfcfa`.

### 9.3 Marketing site — PWA not mentioned anywhere
- No "Install the app" prompt, banner, or section.
- No "Works offline" callout.
- No "Add to your home screen" instruction.
- The workspace settings panel mentions Google Play with "Coming soon" badge (`QuoteWorkspace.tsx` line ~1776). This is an internal feature but reinforces that the PWA installation path is underpromoted.
- The `PwaControls.tsx` file exists but is used inside the workspace, not on the marketing site.

### 9.4 M-Pesa coverage
- Marketing hero reassurance: "pay monthly by M-Pesa after" — refers to paying for the iQuote subscription, not to collecting payments from customers.
- Africa section: "Mobile money integrations in progress" — actively misleads about Kenya.
- **Actual state:** M-Pesa customer payment collection is live for Growth+ plans (confirmed by error message in `InvoicesPanel.tsx` line ~384: "M-Pesa customer collection is not available on your current plan" — plan-gated, not "in progress").
- No marketing copy describes the customer-facing M-Pesa experience: a customer receives a quote, approves it, and can be prompted to pay via M-Pesa from the same workflow.

---

## 10. Prioritised Enrichment Recommendations

### Quick Wins — Copy changes only, no new components (S effort)

---

**QW-1. Remove all "concept preview" and "coming soon" language from the marketplace.**
- **What to change:** 
  - `MarketingSite.tsx` line ~286: Nav badge "Preview" → remove or replace with "Live".
  - `MarketingSite.tsx` line ~502: "is our next product direction" → "connects buyers and suppliers across Africa."
  - `MarketingSite.tsx` line ~516: Chip "PLANNED PRODUCT DIRECTION" → "JOIN THE MARKETPLACE"
  - `MarketingSite.tsx` line ~524: "Market is a concept preview. It is not available…" → "Sign up to post a request or list your services as a supplier."
  - `MarketingSite.tsx` line ~512: Window bar "CONCEPT PREVIEW" → remove; change disabled button to active, linking to signup.
  - `/market` page (MarketLanding component): Header badge "Concept preview" → remove. Hero "being designed" → "is live." Hero note "not open yet" → "Sign up to join." Vendor callout "PILOT ACCESS IS PLANNED" → "Create your supplier profile." Footer "Concept preview" → remove.
- **Why:** Every one of these strings actively prevents buyers and suppliers from signing up for a feature that is fully built. This is revenue blocked by copy.
- **Estimated effort:** S (< 1 day)
- **Expected impact:** HIGH — conversion, activation. Unlocks the entire marketplace funnel.

---

**QW-2. Fix the M-Pesa mobile money copy in the Africa section.**
- **What to change:** `MarketingSite.tsx` Africa section (~lines 433–465). Replace "Mobile money integrations in progress" with: "M-Pesa collection is live for Kenyan businesses. Send customers a payment link directly from their invoice. More networks coming across Africa." Remove "Currency support does not mean mobile payments are live in every market" as the primary caveat (keep as small print below).
- **Why:** Telling Kenyan visitors that M-Pesa isn't ready when it is undermines the product's strongest local differentiator.
- **Effort:** S
- **Impact:** HIGH — conversion for Kenyan market, trust.

---

**QW-3. Add the bookshop/school booklist use case to the hero personas row.**
- **What to change:** `hero-personas` row in `MarketingSite.tsx` (~line 355). Add a chip for "Bookshops & Schools" or "Retail & Supply." Update the interactive quote document from the brand identity scenario to either rotate scenarios or add a bookshop example (school booklist, supplier quote).
- **Why:** The Wapendwa Bookshop scenario (parent receives booklist quote, approves, pays via M-Pesa) is the most distinctive use case for the Kenyan market and is completely absent.
- **Effort:** S
- **Impact:** HIGH — industry targeting, conversion for retail/education segment.

---

**QW-4. Update the SEO meta tags in index.html.**
- **What to change:** `web/index.html`. Replace `<meta name="description" content="Create, share, and track business quotations with iQuote.">` with a richer description. Add Open Graph tags. Add Twitter Card tags.
- **Suggested description:** "iQuote is a business quoting and marketplace platform for African SMEs. Create professional quotes, collect M-Pesa payments, and find work through the iQuote marketplace. Supports 26+ African markets."
- **Add:** `<meta property="og:title">`, `<meta property="og:description">`, `<meta property="og:image">`, `<meta property="og:url">`, `<meta name="twitter:card">`.
- **Why:** A single-line description with no geographic or industry signals means the site is essentially invisible to anyone searching for "quoting software Kenya" or "SME marketplace Africa."
- **Effort:** S
- **Impact:** MEDIUM-HIGH — SEO, social sharing.

---

**QW-5. Fix the terms & privacy policy links on signup step 1.**
- **What to change:** `MarketingSite.tsx` signup step 1 (~line 546). "By continuing, you agree to iQuote's terms and privacy policy." — both should be linked documents. Currently no href.
- **Why:** Unlinked policy mentions are both a legal risk and a trust signal failure.
- **Effort:** S
- **Impact:** MEDIUM — trust, compliance.

---

**QW-6. Add industry depth to the business type selector tooltip/sub-label.**
- **What to change:** `MarketingSite.tsx` signup step 3, the `<select>` for business type. Add a small explanatory line below the select: "Your business type pre-loads a price list, service catalogue, and quote templates specific to your industry."
- **Why:** Users don't know the selector does anything special. Communicating the catalogue benefit at this moment increases perceived product value and reduces churn before the first quote.
- **Effort:** S
- **Impact:** MEDIUM — activation, onboarding clarity.

---

**QW-7. Fix the offline page brand colours.**
- **What to change:** `web/public/offline.html`. Change button colour from `#0052ff` to `#176b4b`. Change background `#f4f8fd` to `#fbfcfa`. Change brand mark from "Q." to "iQ".
- **Why:** Brand inconsistency on a page that users do see (network drops, mobile installs).
- **Effort:** S
- **Impact:** LOW — polish, brand consistency.

---

**QW-8. Update the manifest description.**
- **What to change:** `web/public/manifest.webmanifest`. Current description: "Create, share, and track business quotations." Suggested: "Quote, invoice, collect payments, and find work — Africa's business workspace."
- **Why:** The manifest description appears in the Chrome install prompt and in some Android launchers. It currently undersells the platform.
- **Effort:** S
- **Impact:** LOW — PWA install conversion.

---

### Medium Effort — New sections or updated components (M effort)

---

**ME-1. Add a real testimonials section with actual customer quotes.**
- **What to change:** Replace the three `earlyAccessPoints` cards in `site-testimonials` with real customer quotes. At minimum 2–3 named testimonials with business type, location, and a quote about the specific benefit (quote approval speed, M-Pesa payment, marketplace opportunity).
- **Suggested structure:** Name, business type, city, quote text (1–2 sentences), optional photo.
- **Example placeholder copy (replace with real):**
  - "Before iQuote, I was sending PDFs on WhatsApp and waiting days for approval. Now I know in minutes." — *James M., Electrical contractor, Nairobi*
  - "My customers get a clean quote link, approve it, and I collect by M-Pesa the same day." — *Fatuma A., Bookshop owner, Mombasa*
- **Why:** The section structure and design already exists. The cards just need real content. No new component required.
- **Effort:** M (requires customer interviews/collection)
- **Impact:** HIGH — trust, conversion.

---

**ME-2. Add a marketplace feature card to the features section.**
- **What to change:** `site-features` section. Add a 4th feature card: "Find work through iQuote Market." Copy: "Buyers post requests. Suppliers get private invitations. The winning proposal flows straight into your workspace as a quote." Asset: either an existing marketplace screenshot or a new CSS illustration.
- **Why:** The marketplace is entirely absent from the feature grid. A buyer scanning features has no reason to sign up for procurement use.
- **Effort:** M (needs a new asset or CSS illustration)
- **Impact:** HIGH — marketplace activation.

---

**ME-3. Add a PWA install prompt or section.**
- **What to change:** Add a small banner or section on the landing page (between features and plans, or in the footer area): "Works on any phone. Install iQuote to your home screen for offline access." Include a screenshot of the install prompt or the app icon. Link to instructions.
- **Why:** The PWA is fully configured (`manifest.webmanifest`, service worker, maskable icons) but zero customers know it exists from the marketing site.
- **Effort:** M
- **Impact:** MEDIUM — activation (mobile users especially in Kenya use home screen installs over app stores).

---

**ME-4. Reposition the /market page as a live marketplace.**
- **What to change:** Beyond the copy changes in QW-1, the /market page needs structural updates:
  - Replace "SAMPLE DATA ONLY" opportunity board with live open RFQs (fetched from `/api/public/rfqs` or a new public endpoint).
  - Replace "Vendor applications not open yet" callout with a "Create your supplier profile" CTA linking to signup with a `?role=supplier` hint.
  - Replace the footer "Concept preview" with "Live marketplace."
  - Add a "Post a request" CTA for buyers.
- **Why:** Even with copy changes, showing sample-only data signals fake. Live RFQs (even a curated subset) would demonstrate real activity.
- **Effort:** M (requires a public RFQ listing API endpoint if not already present)
- **Impact:** HIGH — supplier and buyer acquisition.

---

**ME-5. Add an industry showcase section to the landing page.**
- **What to change:** New section between features and Africa (or between Africa and market), showing 4–6 industry use cases: Bookshop (school booklists), Hardware Store (construction supply quotes), Pharmacy (medical supply orders), Creative Studio (design projects), Plumbing (service quotes), Events (venue and catering proposals).
- **Each card:** Industry icon/image, 1-sentence use case, "See how it works →" linking to signup.
- **Why:** The current site targets only 2–3 industries visually. The product serves 21. Showing breadth dramatically expands the addressable audience and reduces the "this isn't for me" bounce.
- **Effort:** M (new section, needs 6 small assets or CSS icons)
- **Impact:** HIGH — industry targeting, SEO (industry-specific landing pages possible).

---

**ME-6. Add an "after signup" welcome checklist or onboarding card.**
- **What to change:** `MarketingSite.tsx` step 5 (completion screen). Add a 3-step "getting started" list: (1) Create your first quote, (2) Set up your price list, (3) Invite your team. Each item is a one-line CTA.
- **Why:** Users who complete signup land in the workspace cold. A warm handoff reduces first-day churn.
- **Effort:** M (or S if done as static copy on the completion screen before the workspace opens)
- **Impact:** HIGH — activation, D1 retention.

---

**ME-7. Add a referral prompt to the PublicQuote page.**
- **What to change:** `PublicQuote.tsx`. At the bottom of the page (after the conversation section), add: "Does your business send quotes? iQuote is free to try for 14 days. [Start your free trial →]"
- **Why:** Every quote link reaches a decision-maker who might themselves be a business owner. This is free, targeted acquisition at the moment of highest engagement.
- **Effort:** M (small addition to `PublicQuote.tsx` and CSS)
- **Impact:** MEDIUM-HIGH — acquisition.

---

**ME-8. Add an M-Pesa payment action to the public invoice view.**
- **What to change:** `PublicProjectDetails.tsx`. When `invoice.balanceDue > 0` and the business has M-Pesa collection enabled, show a "Pay KSh X by M-Pesa →" button. This would require a public payment API endpoint.
- **Why:** Currently the invoice shows the amount due but gives the customer no way to pay from their link. This is the entire promise of M-Pesa integration: zero-friction payment from the customer's link.
- **Effort:** M (requires API work plus UI)
- **Impact:** HIGH — payment conversion, M-Pesa story completeness.

---

### Larger Work — New pages or flows (L effort)

---

**LW-1. Industry-specific landing pages.**
- Create `/for/bookshops`, `/for/hardware`, `/for/pharmacy`, `/for/contractors` etc. Each page tells the specific use case story, shows a relevant quote document example, and has a targeted CTA.
- **Why:** SEO ("quoting software for bookshops Kenya"), targeted conversion per industry, referral-able URLs for specific partner channels.
- **Effort:** L
- **Impact:** HIGH — SEO, targeted conversion.

---

**LW-2. Marketplace supplier sign-up flow.**
- A dedicated "Become a supplier on iQuote Market" page and flow that takes a business from landing → signup → marketplace profile setup in one coherent journey. Currently, supplier profile setup is buried in the workspace settings.
- **Why:** The `/market` page's vendor journey describes 4 steps but none of them link to a real signup action. A supplier who wants to join has no clear path.
- **Effort:** L
- **Impact:** HIGH — supplier acquisition, marketplace liquidity.

---

**LW-3. Public Wapendwa Bookshop case study page.**
- A dedicated case study page (or landing section) for the school booklist scenario: "How Wapendwa Bookshop sends 200 quotes in 3 days at the start of every term." Covers: the problem, the iQuote solution, the M-Pesa payment experience, the result.
- **Why:** This is iQuote's most distinctive, emotionally resonant, and culturally specific use case. It's a story no other quoting tool can tell. It converts both bookshop owners and parents who receive quote links.
- **Effort:** L (requires case study creation, design, possible customer approval)
- **Impact:** HIGH — trust, SEO, differentiation, PR.

---

**LW-4. Add structured data / JSON-LD to key pages.**
- `index.html` and `/market`: Add `Organization`, `SoftwareApplication`, `Product`, and `FAQPage` schema markup.
- **Why:** Structured data enables rich results in Google search (star ratings, app panels, FAQ dropdowns). Currently there is zero structured data.
- **Effort:** L (requires schema design)
- **Impact:** MEDIUM — SEO, search visibility.

---

*End of audit. Total issues identified: 8 quick wins, 8 medium efforts, 4 larger efforts. The single highest-ROI action is QW-1 (remove "concept preview" language from the marketplace) — it unblocks an entire product line from a copy change that takes less than a day.*
