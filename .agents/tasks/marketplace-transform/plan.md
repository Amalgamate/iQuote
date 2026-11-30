# Implementation Plan — iQuote Marketplace-First Website Transformation

> **Produced:** 2026-11-30
> **Source files read:** App.tsx, MarketingSite.tsx, MarketingSite.css, QuoteWorkspace.tsx (structure), SuperadminDashboard.tsx (structure), PublicQuote.tsx, PublicJobProgress.tsx, RFQPanel.tsx, SupplierInbox.tsx, MarketplaceSetup.tsx, SuppliersPanel.tsx, DESIGN.md, web/index.html, api/src/index.ts (all public + marketplace endpoints), api/prisma/schema.prisma, .agents/reports/iquote-web-content-audit.md, .agents/tasks/iquote-2.0-master-plan.md

---

## Findings Summary (from code investigation)

### Routing model
`App.tsx` is not a React Router application. It has no `<BrowserRouter>`, no `<Routes>`, no `<Route>` components. Routing is entirely manual:

- `window.location.pathname` is inspected for `/quote/:token` and `/job-progress/:token` on initial render.
- If the path matches, the matching public component renders immediately (no session load).
- Otherwise the app loads the session. If no user: `<MarketingSite>`. If user is SUPERADMIN: `<SuperadminDashboard>`. Otherwise: `<QuoteWorkspace>`.
- `MarketingSite` additionally reads `window.location.pathname === '/market'` to decide whether to render the `MarketLanding` component.

The `/market` path is detected by string comparison inside `MarketingSite`, not via a router.

### What must change in App.tsx
To support the new routes (`/marketplace`, `/marketplace/suppliers/:id`, `/marketplace/bookshops/:id`, `/industry/bookshops`, `/business`) without React Router, `App.tsx` must extend its pathname matching, or a minimal routing helper must be introduced. **Decision made: introduce a thin path-matching helper inside `App.tsx` rather than adding React Router as a new dependency.** Rationale: React Router has a large surface area and the existing app works without it; a 20-line path matcher is safer and consistent with the existing pattern.

### Marketplace backend: what exists (authenticated only)
All `/api/marketplace/*` endpoints require auth (`requireAuth`). The marketplace is feature-complete on the backend for authenticated supplier/buyer flows: profiles, RFQs, invitations, proposals, purchase orders, disputes.

### Public endpoints that exist today
- `GET /api/public/industry-types` — returns active IndustryPack slugs and names. ✓ Used in MarketingSite signup.
- `GET /api/public/plans` — returns pricing. ✓
- `GET /api/public/quotes/:token` — quote viewer. ✓
- `POST /api/public/quotes/:token/decision` — quote decision. ✓

### Public endpoints that do NOT exist
The following are **missing** and must be created to serve the marketplace homepage:

| Endpoint | Purpose |
|---|---|
| `GET /api/public/marketplace/suppliers` | List verified supplier profiles for the public marketplace (paginated, filterable by industry/category). |
| `GET /api/public/marketplace/suppliers/:id` | Single public supplier profile with service items. |
| `GET /api/public/marketplace/featured` | Featured suppliers (uses existing `FeaturedListing` model). |
| `POST /api/public/marketplace/bookshop-enquiry` | Guest booklist submission. No auth required. |

### Schema: BookshopEnquiry does NOT exist
Confirmed: searching `schema.prisma` for `BookshopEnquiry` returns no match. The model must be added.

### Schema: WhatsApp field does NOT exist on MarketplaceProfile
`MarketplaceProfile` has `contactPhone String?` but no dedicated `whatsappNumber` field. **Decision: add `whatsappNumber String?` to `MarketplaceProfile` in the same migration as `BookshopEnquiry`.** Using a separate field rather than re-using `contactPhone` because they can legitimately differ and the WhatsApp button logic depends on it.

### MarketingSite.tsx
- Is a 630-line monolithic component containing: landing page, `/market` page, login flow, 4-step signup flow, and two helper components (`MarketLanding`, `OnboardingAside`).
- Uses a local `screen` state machine (`'landing' | 'signup' | 'login' | 'market'`) to swap views.
- Current CSS theme: warm paper + market green (`#176b4b`), DM Sans / Manrope fonts.
- The existing `/market` route renders `MarketLanding` — a "concept preview" placeholder. This can be repurposed as the new marketplace homepage or replaced.
- The landing page (`screen === 'landing'`) is the current public entry point for unauthenticated visitors — it must be replaced/redirected.

### DESIGN.md vs MarketingSite.css
DESIGN.md describes an electric-blue (`#0052FF`) design system. `MarketingSite.css` overrides these tokens with a warm paper + market green (`#176b4b`) theme. The CSS file is the operative design; use it. The marketplace new pages must continue this green-and-white theme.

### Authenticated user behaviour: UNCHANGED
`App.tsx` logic: if `user` is set → show `QuoteWorkspace`. This check runs before any URL inspection (except `/quote/` and `/job-progress/`). **Adding marketplace routes must not break this.** Authenticated users navigating to `/marketplace` or `/industry/bookshops` from their workspace can be a future enhancement; for this transformation, they hit their workspace as today.

---

## 2a. Route Architecture

### Existing routes and their disposition

| Path | Mechanism | Disposition |
|---|---|---|
| `/` (unauthenticated) | `MarketingSite` renders `screen='landing'` (SaaS landing) | **Replace** with marketplace homepage redirect — unauthenticated visitors to `/` see the new `<MarketplaceHomepage>` component. |
| `/` (authenticated) | `QuoteWorkspace` renders | **Keep unchanged.** |
| `/market` | `MarketingSite` state machine, renders `MarketLanding` | **Repurpose** as a redirect to `/marketplace`. The old `MarketLanding` component is retired; `/market` becomes a client-side redirect. |
| `/quote/:token` | Directly rendered by `App.tsx` regex match | **Keep unchanged.** |
| `/job-progress/:token` | Directly rendered by `App.tsx` regex match | **Keep unchanged.** |
| Signup/login | Inside `MarketingSite` via `screen` state | **Keep unchanged.** Access via `/business` path or the "For businesses" / "Sign in" links in the new marketplace nav. |

### New routes to add

| Path | Component | Notes |
|---|---|---|
| `/marketplace` | `<MarketplaceHomepage>` | New public marketplace landing (search, categories, featured suppliers). The new default for `/` unauthenticated. |
| `/marketplace/suppliers/:id` | `<SupplierStorefront>` | Public supplier profile page. |
| `/industry/bookshops` | `<BookshopsLanding>` | Bookshop industry category page. |
| `/industry/bookshops/:supplierId` | `<SupplierStorefront>` with `industry="bookshops"` context | Bookshop-specific storefront view. |
| `/business` | `<MarketingSite>` with `screen='landing'` forced | The existing SaaS marketing / sign-up / login experience, now at `/business`. |

### Routing implementation

Extend the path-matching block in `App.tsx`. Pattern:

```tsx
const path = window.location.pathname
const marketplaceMatch   = path === '/marketplace' || path === '/marketplace/'
const supplierMatch      = path.match(/^\/marketplace\/suppliers\/([^/]+)\/?$/)
const bookshopsLanding   = path === '/industry/bookshops' || path === '/industry/bookshops/'
const bookshopSupplier   = path.match(/^\/industry\/bookshops\/([^/]+)\/?$/)
const marketOldRedirect  = path === '/market' || path === '/market/'
const businessPath       = path === '/business' || path === '/business/'
```

Unauthenticated `/` redirects client-side to `/marketplace`. Authenticated `/` unchanged (shows workspace).

### The `/` redirect

In `App.tsx`, when `!user` and no other path matches, before rendering `<MarketingSite>`, check if `path === '/'` and redirect:

```tsx
if (!user && path === '/') {
  window.history.replaceState(null, '', '/marketplace')
  // then fall through to render MarketplaceHomepage
}
```

The existing `screen` state in `MarketingSite` can remain for `/business`. MarketingSite becomes the "For businesses" experience only.

---

## 2b. New Pages and Components

### New files to create

| File | Purpose |
|---|---|
| `web/src/MarketplaceHomepage.tsx` | Public marketplace landing: search hero, industry grid, featured suppliers, how-it-works strip. ~300 lines. |
| `web/src/MarketplaceHomepage.css` | Styles for marketplace homepage. ~400 lines. |
| `web/src/SupplierStorefront.tsx` | Public supplier profile + contact actions + booklist form trigger. ~250 lines. |
| `web/src/SupplierStorefront.css` | Supplier storefront styles. ~250 lines. |
| `web/src/BookshopsLanding.tsx` | Industry category page for bookshops — browse, search, booklist CTA. ~200 lines. |
| `web/src/BooklistEnquiryForm.tsx` | Guest booklist submission form (modal/inline). ~180 lines. |
| `web/src/MarketplaceNav.tsx` | Shared top navigation for all public marketplace pages (Marketplace · Categories · Suppliers · How it works · For businesses · Sign in). ~80 lines. |
| `web/src/MarketplaceNav.css` | Nav styles. ~100 lines. |

### Modified existing files

| File | Changes |
|---|---|
| `web/src/App.tsx` | Extend path-matching block; add imports for new components; add `/` → `/marketplace` redirect for unauthenticated users. |
| `web/src/MarketingSite.tsx` | Add `businessPath` routing so `/business` forces `screen='landing'`; retire `MarketLanding` component (or redirect it); update nav links. |
| `web/index.html` | Update title and meta description for marketplace-first positioning. |

---

## 2c. Existing Components and Patterns to Reuse

### CSS classes and design tokens (from MarketingSite.css)
All new files must import the same design tokens. Key reusable patterns:

| Pattern | CSS classes |
|---|---|
| Brand mark | `.site-brand`, `.site-brand-mark`, `.site-brand-word`, `.site-brand-q`, `.site-brand-dot` |
| Navigation | `.site-header`, `.site-nav`, `.site-header-actions`, `.site-login`, `.site-cta`, `.site-cta-small` |
| Kicker + heading combo | `.site-kicker`, `.kicker-rule` |
| Feature/info cards | `.feature-card`, `.feature-grid`, `.testimonial-card` |
| CTA buttons | `.site-cta`, `.site-cta-light`, `.site-plan-link` |
| Floating badges | `.floating-badge`, `.badge-top`, `.badge-bottom`, `.radar-ping-dot`, `.radar-ping-ring` |
| Footer | `.site-footer` |
| Form controls | `.onboarding-form`, `.onboarding-error`, `.onboarding-notice` |
| Colour tokens | `--blue-primary: #176b4b`, `--blue-ink`, `--blue-muted`, `--blue-canvas`, `--blue-line`, `--blue-pill` |

### Existing TSX components
- `ChatbotWidget` — reuse on the marketplace homepage.
- `OnboardingAside` (from MarketingSite) — keep for signup sidebar.
- `apiRequest` from `./api` — the standard fetch wrapper; use for all new API calls.

### Existing API calls to reuse
- `GET /api/public/industry-types` — feeds the "Industries" grid on the homepage.
- `GET /api/public/plans` — no change needed.

---

## 2d. Backend API Availability

### Data needed → API status

| Data | Existing endpoint? | Action needed |
|---|---|---|
| Industry/category list | `GET /api/public/industry-types` ✓ | None. Already returns slug + name. |
| Verified supplier profiles (public list) | ❌ None | Add `GET /api/public/marketplace/suppliers`. See spec below. |
| Single supplier public profile | ❌ None | Add `GET /api/public/marketplace/suppliers/:id`. |
| Featured suppliers | ❌ None | Add `GET /api/public/marketplace/featured`. Uses `FeaturedListing` model — which exists. |
| Guest booklist submission | ❌ None | Add `POST /api/public/marketplace/bookshop-enquiry`. Requires new `BookshopEnquiry` model. |

### Endpoint specifications

#### `GET /api/public/marketplace/suppliers`
- Auth: none. Rate-limited (use existing `publicRateLimit` middleware).
- Query params: `?category=bookshop&location=nairobi&search=keyword&page=1&limit=20`
- Returns: `{ suppliers: PublicSupplierSummary[], total: number, page: number, hasMore: boolean }`
- Data source: `MarketplaceProfile` where `verificationStatus = 'VERIFIED'` OR `pilotCohort = true`. Join to `Organisation` for name, logoUrl, country.
- Excludes: contactEmail, contactPhone, whatsappNumber (shown only on the individual profile page, not the listing — reduces scraping risk).
- Fields returned per supplier: `id, organisationId, displayName, description, serviceCategories, coverageAreas, verificationStatus, verifiedAt, logoUrl`.

#### `GET /api/public/marketplace/suppliers/:id`
- Auth: none. Rate-limited.
- Returns: single supplier including `contactPhone, whatsappNumber, website, serviceCategories, coverageAreas, verificationStatus`.
- Also returns a subset of `ServiceItem` records for that org: items where `active = true`, limited to 50 items, fields: `name, category, kind, description, unit, defaultPrice, imageUrl, gradeLevel`.
- **Does NOT return** `costPrice`, `supplierName`, `supplierSku` (internal fields).

#### `GET /api/public/marketplace/featured`
- Auth: none. Rate-limited.
- Returns: orgs with active `FeaturedListing` records (endDate > now, active = true), ordered by priority asc.
- Joined to their `MarketplaceProfile` for display info.
- Returns up to 6 featured suppliers.

#### `POST /api/public/marketplace/bookshop-enquiry`
- Auth: none. Rate-limited (10 submissions per IP per hour — tighter than the default public limit).
- Body: `{ bookshopOrgId, parentName, phone, schoolName, grade, location, instructions?, attachmentUrl? }`
- Validates: `bookshopOrgId` must correspond to an org with a `MarketplaceProfile` where `serviceCategories` includes `'bookshop'` or `'Bookshop / Stationery'`.
- Creates a `BookshopEnquiry` row.
- Generates a reference: `BKL-` + 8 uppercase hex chars.
- Triggers an in-app `Notification` to all OWNER/ADMIN users of `bookshopOrgId` (uses existing `Notification` model and the notification creation pattern already in `index.ts`).
- Returns: `{ reference, createdAt, message: "Your enquiry has been submitted." }`

---

## 2e. The Booklist Enquiry Flow

### Form fields
1. Parent / guardian name (required)
2. Mobile number (required) — with note "We'll confirm receipt via WhatsApp or SMS"
3. School name (required)
4. Class / grade (required) — text input, not a dropdown, because grades vary by school and country
5. Location / area (required) — freetext, helps bookshop plan delivery
6. Booklist attachment (optional) — JPEG/PNG/PDF/DOCX, max 5MB. Stored to `/app/uploads/booklist-enquiries/`.
7. Additional instructions (optional) — textarea

### Where data is stored
New `BookshopEnquiry` model (Prisma):

```prisma
model BookshopEnquiry {
  id            String   @id @default(cuid())
  bookshopOrgId String
  parentName    String
  phone         String
  schoolName    String
  grade         String
  location      String
  instructions  String?
  attachmentUrl String?
  status        String   @default("NEW")
  reference     String   @unique
  createdAt     DateTime @default(now())

  @@index([bookshopOrgId, createdAt])
  @@index([status])
}
```

No relation to `Organisation` (FK-free for guest submissions). The `bookshopOrgId` is a string reference, not a declared foreign key, so it can survive an org deletion without cascading.

### File upload
The existing `multer` instance in `index.ts` already handles file uploads (used for logo uploads, invoice attachments, document drafts). The new booklist endpoint should use the same multer instance with an `uploads/booklist-enquiries/` destination.

**Ambiguity flag A1:** Whether the attachment upload endpoint should be separate (upload file first, get a URL, then submit the form with the URL) or combined (multipart form post). The existing pattern for document uploads in the workspace is a separate upload endpoint. For guest forms, a combined multipart post is simpler and avoids a second round-trip. **Recommendation: combined multipart post.** If the product owner disagrees, a two-step approach can be substituted without changing the form model.

### Confirmation experience
1. On successful `POST`, the form is replaced by a confirmation card showing:
   - Reference number (e.g., `BKL-A3F9B2C1`)
   - Bookshop name
   - "We've sent your booklist request to [Bookshop]. They'll follow up on [phone number]."
   - WhatsApp contact button (links to `https://wa.me/[whatsappNumber]?text=Hi, I submitted booklist enquiry BKL-A3F9B2C1`)
2. No email sent to the parent (no email collected; SMS/WhatsApp follow-up is the bookshop's responsibility).

### How the bookshop is notified
- **In-app notification** (existing `Notification` model): type `BOOKLIST_ENQUIRY`, title `New booklist enquiry`, body includes parent name, school, grade, reference. Targeted to all OWNER and ADMIN users of `bookshopOrgId`.
- **No email to bookshop in this phase** — the in-app notification system is built and working. Email to the bookshop is a future enhancement (requires the bookshop's TenantEmailSettings to be configured).

**Ambiguity flag A2:** The request says "Notify the relevant bookshop through the available system." The available system is in-app notifications. No WhatsApp API or email is confirmed to be wired. The plan uses the in-app notification system only. If the product owner wants email notification to the bookshop, it requires confirming that bookshop accounts have `TenantEmailSettings` configured — this is an operational question, not a code question.

### What the bookshop sees in their workspace
`BookshopEnquiry` rows must be surfaced in `QuoteWorkspace`. **Decision: a new `BooklistInbox` panel** added to the workspace navigation, visible to orgs with `serviceCategories` containing `bookshop`. It lists enquiries ordered by `createdAt desc`, shows status (NEW / IN_PROGRESS / QUOTED / CLOSED), and allows the bookshop to update status.

**Ambiguity flag A3:** The master plan (iquote-2.0-master-plan.md) makes no reference to a `BooklistInbox` panel. The requirement says "Preserve the enquiry for quotation management." The simplest approach consistent with the existing workspace is a dedicated panel. If the product owner prefers to surface these as leads in the existing customer/quote flow instead, that is a valid alternative but requires more backend work (auto-creating a Customer and Draft Quote).

---

## 2f. Ambiguities and Decisions Required

The following items need product-owner resolution before or during coding. They are flagged **[PO-REQUIRED]** where they block work, **[PO-ADVISORY]** where the plan has made a reasonable assumption that can be overridden.

| ID | Topic | Assumption made | Blocking? |
|---|---|---|---|
| **A1** | Booklist attachment upload: combined multipart POST vs. two-step (upload then submit) | Combined multipart POST | No — advisory |
| **A2** | Bookshop notification channel: in-app only vs. in-app + email | In-app notification only | No — advisory |
| **A3** | BookshopEnquiry display in workspace: new `BooklistInbox` panel vs. auto-create quote/customer | New dedicated panel | No — advisory |
| **A4** | Supplier public profile visibility rules: show all verified profiles, or only those with an active `SupplierSubscription`? | Show all VERIFIED + pilotCohort profiles | **PO-ADVISORY** — if supplier subscription gating is desired, the query changes |
| **A5** | Service item prices on public storefront: show `defaultPrice` to public guests, or hide prices and require enquiry? | Show prices only where `defaultPrice > 0`. Hide zero-price items or show "Price on enquiry". | **PO-ADVISORY** |
| **A6** | Product / category images: `ServiceItem.imageUrl` is nullable and likely empty for most items in existing data. What placeholder images should be used? | Category-level placeholder SVG/icon, no fake product photos | No |
| **A7** | "Popular marketplace searches" on the homepage: should these be static curated terms or computed from actual search log data? No search log table exists in schema. | Static curated terms (bookshops, stationery, textbooks, construction supplies, printing) until a search log is added | No |
| **A8** | Search functionality on the marketplace homepage: deep search (hitting the backend for supplier/product matches) vs. shallow search (filter-by-category redirect)? | Deep search endpoint `GET /api/public/marketplace/search?q=` with simple ILIKE on `MarketplaceProfile.displayName` and `serviceCategories` | **PO-ADVISORY** — a full-text search index is desirable long-term |
| **A9** | For the `/business` route: should the existing SaaS landing page copy (quoting-focused, Africa stats, plans) be preserved as-is, or updated to also mention the marketplace? | Preserved as-is in this phase, with the nav updated to link to `/marketplace` | No |
| **A10** | Guest enquiry: should submitting a booklist prompt the user to create an account? | Offer account creation as a soft suggestion after confirmation, not before | No |
| **A11** | `MarketplaceProfile.whatsappNumber` field: should this be added in the same migration or deferred? | Added in the same migration as `BookshopEnquiry` | No — advisory |
| **A12** | Should the marketplace homepage show real live supplier data from day one, or use a deliberately sparse but honest empty state? | Show real data with an empty state if no verified suppliers exist in the queried category. No fake data. | No |

---

## 2g. Implementation Order (Phased)

Dependencies are noted per item.

### Phase A — Backend: schema migration and new public endpoints
*Must be completed before any frontend work that calls the new APIs.*

- [ ] **A1.** Add `BookshopEnquiry` model and `whatsappNumber` field to `MarketplaceProfile` in a new Prisma migration.
  Files: `api/prisma/schema.prisma`, new migration file.
  Verify: `cd api && npx prisma migrate dev --name marketplace_public_layer` succeeds; `npx vitest run` passes.

- [ ] **A2.** Add `GET /api/public/marketplace/suppliers` endpoint (paginated, filterable).
  Files: `api/src/index.ts`.
  Verify: `curl http://localhost:4000/api/public/marketplace/suppliers` returns `{ suppliers: [], total: 0, hasMore: false }` on a local dev database; no auth cookie needed.

- [ ] **A3.** Add `GET /api/public/marketplace/suppliers/:id` endpoint.
  Files: `api/src/index.ts`.
  Verify: Requesting an invalid ID returns 404; valid ID returns supplier profile with serviceItems array.

- [ ] **A4.** Add `GET /api/public/marketplace/featured` endpoint.
  Files: `api/src/index.ts`.
  Verify: Returns empty array when no featured listings exist; returns correct data when seeded.

- [ ] **A5.** Add `GET /api/public/marketplace/search` endpoint (simple ILIKE search on displayName and serviceCategories JSON).
  Files: `api/src/index.ts`.
  Verify: Search for `?q=bookshop` returns any verified profiles with "bookshop" in serviceCategories.

- [ ] **A6.** Add `POST /api/public/marketplace/bookshop-enquiry` endpoint (multipart, creates BookshopEnquiry, fires Notification).
  Files: `api/src/index.ts`.
  Verify: POST with valid body returns `{ reference: "BKL-XXXXXXXX" }`; row appears in `BookshopEnquiry` table; a Notification row is created for the bookshop org's owner.

### Phase B — Backend: workspace BooklistInbox panel API
*Can be built in parallel with Phase A, but the frontend panel (Phase D) depends on it.*

- [ ] **B1.** Add `GET /api/booklist-enquiries` (authenticated; returns enquiries for caller's org; ordered by createdAt desc; paginated).
  Files: `api/src/index.ts`.
  Verify: Returns 403 for unauthenticated; returns enquiries for the correct org only.

- [ ] **B2.** Add `PATCH /api/booklist-enquiries/:id/status` (authenticated; allows bookshop to update status to IN_PROGRESS / QUOTED / CLOSED).
  Files: `api/src/index.ts`.
  Verify: Status updated; other org's enquiries inaccessible (tenant isolation).

- [ ] **B3.** Add `GET /api/marketplace/profile/whatsapp` and `PUT /api/marketplace/profile/whatsapp` (authenticated; lets a bookshop set their WhatsApp number in their existing marketplace profile).
  **Alternative:** Extend the existing `PUT /api/marketplace/profile` to include `whatsappNumber` in the body. This is simpler. **Choose the extension approach.**
  Files: `api/src/index.ts` (extend existing PUT endpoint).
  Verify: PUT with `{ whatsappNumber: "+254700000000" }` saves the value; GET profile returns it.

### Phase C — Frontend: routing and navigation
*Must be done before the new page components can be rendered.*

- [ ] **C1.** Extend path-matching in `App.tsx` to handle `/marketplace`, `/marketplace/suppliers/:id`, `/industry/bookshops`, `/industry/bookshops/:id`, `/business`, `/market` (redirect).
  Add imports for `MarketplaceHomepage`, `SupplierStorefront`, `BookshopsLanding`.
  Files: `web/src/App.tsx`.
  Verify: `npm run build` succeeds (tsc + vite); navigating to `/marketplace` in the dev server renders a placeholder div (not the workspace or marketing site).

- [ ] **C2.** Implement `MarketplaceNav.tsx` — the shared top navigation bar for all public marketplace pages.
  Links: Marketplace (`/marketplace`), Categories (dropdown or `/marketplace?tab=categories`), Suppliers (`/marketplace?tab=suppliers`), How it works (`/marketplace#how`), For businesses (`/business`), Sign in (triggers navigation to `/business` with login screen).
  Files: `web/src/MarketplaceNav.tsx`, `web/src/MarketplaceNav.css`.
  Verify: Component renders without errors; "Sign in" link navigates to `/business` (which renders MarketingSite in login mode).

### Phase D — Frontend: Marketplace Homepage
*Depends on C1, C2. Benefits from A2, A4 being done but can render with empty states.*

- [ ] **D1.** Implement `MarketplaceHomepage.tsx` with:
  1. Search hero (search input + submit, queries `GET /api/public/marketplace/search`).
  2. Industry grid (loads from `GET /api/public/industry-types`, renders ~11 category tiles).
  3. Featured suppliers strip (loads from `GET /api/public/marketplace/featured`).
  4. How it works strip (3 steps: Browse → Contact → Quote).
  5. Buyer + supplier entry point CTAs.
  6. Empty states for every section (honest, no fake data).
  Files: `web/src/MarketplaceHomepage.tsx`, `web/src/MarketplaceHomepage.css`.
  Verify: `npm run build` succeeds; page loads at `/marketplace` without errors; industry grid renders from `GET /api/public/industry-types`; all three sections show empty states gracefully when API returns no data.

- [ ] **D2.** Implement `BookshopsLanding.tsx` — the bookshop industry category page.
  Shows bookshop-filtered suppliers list (calls `GET /api/public/marketplace/suppliers?category=bookshop`), intro copy about school booklists, prominent "Submit a booklist" CTA.
  Files: `web/src/BookshopsLanding.tsx`.
  Verify: Page renders at `/industry/bookshops`; shows supplier list (empty state if none); links to individual supplier storefronts.

### Phase E — Frontend: Supplier Storefront and Booklist Form
*Depends on C1, A3, A6. Booklist form also depends on A6.*

- [ ] **E1.** Implement `SupplierStorefront.tsx`:
  - Loads supplier data from `GET /api/public/marketplace/suppliers/:id`.
  - Shows: business name, logo, description, verification badge, location/areas, categories, service items (product catalogue), WhatsApp button, "Submit booklist" button (bookshop industry only), general enquiry note.
  - WhatsApp button opens `https://wa.me/[number]?text=Hi, I found you on iQuote Marketplace`.
  - "Submit booklist" button opens the `BooklistEnquiryForm` modal.
  Files: `web/src/SupplierStorefront.tsx`, `web/src/SupplierStorefront.css`.
  Verify: Page renders at `/marketplace/suppliers/:id`; WhatsApp button has correct href; 404 state shown for invalid ID.

- [ ] **E2.** Implement `BooklistEnquiryForm.tsx` modal:
  - Fields per section 2e.
  - File upload input (JPEG/PNG/PDF/DOCX, max 5MB).
  - Submits to `POST /api/public/marketplace/bookshop-enquiry` as multipart/form-data.
  - Shows confirmation card with reference number and WhatsApp follow-up button on success.
  - Shows inline validation errors.
  Files: `web/src/BooklistEnquiryForm.tsx`.
  Verify: Form submits; confirmation card appears with a reference starting `BKL-`; file upload is optional and form submits without one.

### Phase F — Frontend: Workspace BooklistInbox
*Depends on B1, B2. Can be built after Phases A–E.*

- [ ] **F1.** Add `BooklistInbox` panel to `QuoteWorkspace.tsx` — a new navigation item and panel component visible when the authenticated org's `marketplaceProfile.serviceCategories` includes a bookshop category.
  Lists `BookshopEnquiry` rows with status badges, parent name, school, grade, reference, timestamp.
  Allows status updates (NEW → IN_PROGRESS → QUOTED / CLOSED).
  Files: `web/src/QuoteWorkspace.tsx` (add nav item + panel routing), new `web/src/BooklistInbox.tsx`.
  Verify: Panel visible for a bookshop org; not visible for a non-bookshop org; status update changes the badge.

### Phase G — Cleanup and polish
*Depends on all previous phases.*

- [ ] **G1.** Update `web/index.html` meta tags for marketplace-first SEO.
  - Page title: already updated (index.html reads "iQuote — Quote, Invoice & Marketplace for African Businesses" — this is good).
  - Confirm og:url, og:image, og:description are correct.
  Files: `web/index.html`.
  Verify: `npm run build` succeeds; meta tags present in built HTML.

- [ ] **G2.** Update `MarketingSite.tsx`:
  - Change nav from current `{Home, How it works, Features, Market Preview, Plans}` to `{Marketplace link, How it works, Features, Plans}` on the `/business` page.
  - Remove the "Preview" badge from the market nav link.
  - Add `screen` override when `window.location.pathname === '/business'` forces `screen='landing'`.
  - Add `/market` → `/marketplace` client-side redirect.
  Files: `web/src/MarketingSite.tsx`.
  Verify: `/business` renders the existing SaaS landing page; `/market` redirects to `/marketplace`.

- [ ] **G3.** MarketplaceSetup in workspace: extend the existing `PUT /api/marketplace/profile` form in `MarketplaceSetup.tsx` to include the `whatsappNumber` field (enabled in Phase B3).
  Files: `web/src/MarketplaceSetup.tsx`.
  Verify: Saving a WhatsApp number persists and is returned by `GET /api/marketplace/profile`.

---

## Critical Constraints Checklist

- ✅ `/quote/:token` and `/job-progress/:token` routes: untouched — their regex matches in `App.tsx` run before all new path checks.
- ✅ `QuoteWorkspace.tsx` core: not modified except adding a `BooklistInbox` nav item (additive only).
- ✅ `SuperadminDashboard.tsx`: not modified.
- ✅ Authenticated `/`: still renders workspace — the `if (!user)` branch is where all new routing lives.
- ✅ Login and signup flows remain in `MarketingSite`; accessible via `/business`.
- ✅ No fake data: all public marketplace pages use real API data with honest empty states.
- ✅ No duplicate design system: new CSS files import and extend the existing CSS token set (`--blue-primary`, etc.) from `MarketingSite.css`.
- ✅ File uploads: use existing `/app/uploads` volume via existing multer instance.
- ✅ Private financial data: `costPrice`, `supplierSku`, internal fields are excluded from all public endpoints.
- ✅ `prisma db push` not used: all schema changes go through `prisma migrate dev`.

---

## Prisma Model Additions (Phase A1)

```prisma
// Add to api/prisma/schema.prisma

model BookshopEnquiry {
  id            String   @id @default(cuid())
  bookshopOrgId String
  parentName    String
  phone         String
  schoolName    String
  grade         String
  location      String
  instructions  String?
  attachmentUrl String?
  status        String   @default("NEW")
  reference     String   @unique
  createdAt     DateTime @default(now())

  @@index([bookshopOrgId, createdAt])
  @@index([status])
}
```

Add to `MarketplaceProfile` model:
```prisma
  whatsappNumber     String?
```

---

## Build and Test Commands

```bash
# API: run after each backend change
cd api && npm run test                   # vitest run — all API unit tests
cd api && npx prisma migrate dev         # apply schema changes locally

# Web: run after each frontend change
cd web && npm run build                  # tsc -b && vite build (must succeed)

# Dev servers (background)
cd api && npm run dev                    # tsx watch
cd web && npm run dev                    # vite
```

No E2E test suite exists in this project. Verification is build success + manual smoke test of each new route.
