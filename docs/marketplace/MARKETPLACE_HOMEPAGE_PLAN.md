# Marketplace-as-homepage plan

**Status:** Design and implementation plan. Ready to execute.
**Requested by:** "create a plan to fix all this, let the website reflect | Marketplace - as the first page, with a search on top that searches the marketplace listings | China | Service Providers | the landing shall display what's on the screenshot, this shall open in conversation mode just like any other tool does fix that"

---

## 1. What the screenshot shows

A single public marketplace landing page with:

- **Top nav:** `iQ` logo, "Market", a global search input with placeholder "Search suppliers, products, services...", then `Explore`, `Categories`, `Suppliers`, `For businesses`, `Sign in`.
- **Hero:** headline "What do you need to source?", subline "Be specific for better matches.", a large free-form input box with placeholder "Describe what you need (e.g. office chairs, building materials, clinic supplies, printing...)".
- **Actions below the input:** `Upload document`, `Add photo`, `Paste list`, and a primary green `Start sourcing →` button.
- **Helper text:** "PDF, Excel, CSV, and clear photos · Preview suppliers before signing in."
- **Example chips:** "Get quotations for printing and branding", "Compare a construction BOQ", "Find office equipment suppliers", "Get quotations for medical supplies".

**This is the new first page of the site** (`/`). It is also `/marketplace`. The public marketing site (`MarketingSite`) moves from `/` to `/about` and `/features`, `/how-it-works`, `/industries` keep their existing paths.

---

## 2. Scope summary

| # | Work | Owner area | Notes |
| --- | --- | --- | --- |
| 2.1 | Route `/` to `MarketplaceHome` | `web/src/App.tsx` | Marketing site stays reachable at `/about` and per-page paths |
| 2.2 | Global marketplace search bar | `web/src/SearchBar.tsx`, API route | Searches verified suppliers, categories, products/services |
| 2.3 | Hero matches screenshot | `web/src/MarketplaceHome.tsx` | Replaces the existing tile-heavy first view |
| 2.4 | Conversation-mode sourcing | `web/src/SourcingConversation.tsx` | Replaces `SourcingFlow.tsx`; chat-like interaction |
| 2.5 | China lane on homepage | `MarketplaceHome` + API | Curated agent/sourcing card + cross-border teaser |
| 2.6 | Service Providers lane | `MarketplaceHome` + API | Verified supplier directory entry point |
| 2.7 | Industry matcher fix | `api/src/index.ts` | From `INDUSTRY_COVERAGE_AUDIT.md` — score-based matching |
| 2.8 | New industry packs | `api/src/industry-packs.ts` | movers, transport, courier, freight, healthcare, water, creative, security |

---

## 3. Routing changes

### 3.1 `web/src/App.tsx`

Current:
```ts
if (pathname === '/') return <MarketingSite />
if (mpMarketplace) return <MarketplaceHome />
```

New:
```ts
if (pathname === '/' || pathname === '/marketplace') return <MarketplaceHome />
// Keep marketing pages reachable
if (pathname === '/about') return <MarketingSite about />
if (marketingPagePath) return <MarketingPages pathname={pathname.replace(/\/+$/, '')} />
if (isBusinessPage) return <MarketingSite initialScreen={adminMfaLogin ? 'login' : undefined} />
```

- `/` and `/marketplace` render the same `MarketplaceHome` component.
- `/about` becomes the marketing home (the current `MarketingSite` hero).
- `/features`, `/how-it-works`, `/industries` and `/industries/:slug` keep their routes unchanged.
- `/business` remains the auth/login page.

### 3.2 Redirects

- `/market` already redirects to `/marketplace` — keep.
- Add server-side redirect rules in `deploy/nginx-iquote.conf` if bookmarks rely on `/` being marketing. Since this is a deliberate product change, no redirect is needed, but **existing `/about` links inside the footer must be updated**.

### 3.3 Reversal

Reversed by the team on 11 Dec 2026: `/` was made the marketing site and `/marketplace` kept as the public marketplace.

Reasoning: most visitors to `iquote.trendscore.co.ke` are businesses looking for quoting/invoicing software, not buyers looking for suppliers. Making the marketplace the front page put the wrong first impression first. `/about` keeps working as an alias of `/` so no links break, and `/marketplace` remains the supplier/sourcing entry point.

Files touched:
- `web/src/App.tsx` — swap `/` and `/marketplace` rendering.
- `web/index.html` — `/` no longer waits for `/api/auth/me` in the boot loader.
- `web/src/PublicNav.tsx` — brand link goes to `/`; active-state logic no longer treats `/` as `/marketplace`.
- `web/src/PublicFooter.tsx` — brand and legal links go to `/`.

---

## 4. Global marketplace search

### 4.1 Component: `web/src/MarketplaceSearch.tsx`

A reusable, focus-managed search bar used in the top nav and as the hero search.

Props:
```ts
type MarketplaceSearchProps = {
  variant: 'nav' | 'hero'
  placeholder?: string
  autoFocus?: boolean
  onResultSelect?: (result: SearchResult) => void
}

type SearchResult =
  | { type: 'supplier'; orgId: string; displayName: string; description?: string; categories: string[] }
  | { type: 'category'; slug: string; name: string }
  | { type: 'product'; supplierOrgId: string; name: string; category?: string; defaultPrice?: number }
```

Behaviours:
- Type-ahead after 2 characters, debounced 150 ms.
- Maximum 10 results, grouped by type: Suppliers · Categories · Products.
- Keyboard navigation (↑/↓/Enter/Esc).
- Mobile: full-screen overlay on focus.

### 4.2 API: `GET /api/public/marketplace/search`

New public endpoint, rate-limited.

```ts
app.get('/api/public/marketplace/search', publicRateLimit, async (req, res) => {
  const q = String(req.query?.q ?? '').trim().toLowerCase().slice(0, 80)
  if (!q || q.length < 2) return res.json({ suppliers: [], categories: [], products: [] })
  // ... query across verified pilot suppliers
})
```

Query strategy:
1. Suppliers: `MarketplaceProfile.verificationStatus = 'VERIFIED'` and `pilotCohort = true`, matching `displayName`, `description`, `serviceCategories` (JSON contains), `coverageAreas` (JSON contains), or `Organisation.businessType`.
2. Categories: `IndustryPack.active = true`, matching `name` or `matchKeywords`.
3. Products: `ServiceItem` where `organisationId` belongs to a verified supplier, `active = true`, matching `name`, `category`, `description`, or `sku`.

Limits: 4 suppliers, 3 categories, 3 products. Cap total at 10.

### 4.3 Search results page

If the user presses Enter without selecting a suggestion, route to `/marketplace/search?q=...` and render `MarketplaceSearchResults.tsx` with three tabs.

---

## 5. Homepage design — matching the screenshot

### 5.1 New `MarketplaceHome.tsx` structure

```tsx
<MarketplaceHome>
  <MarketplaceTopNav />
  <main className="marketplace-hero">
    <h1>What do you need to source?</h1>
    <p className="hero-subtitle">Be specific for better matches.</p>
    <SourcingHeroInput />
    <p className="hero-helpers">PDF, Excel, CSV, and clear photos · Preview suppliers before signing in.</p>
    <ExamplePrompts />
  </main>
  <MarketplaceLanes />
  <HowItWorks />
  <Footer />
</MarketplaceHome>
```

### 5.2 `SourcingHeroInput`

Reuses the same state and submit logic as `SourcingFlow.tsx`, but rendered as a single large input card:
- Textarea that grows up to 8 rows.
- Inline buttons: `Upload document`, `Add photo`, `Paste list`.
- Primary `Start sourcing →` button. Disabled until there is text, a file, or pasted content.
- On submit, route to `/marketplace/source?mode=conversation`.

### 5.3 Example prompts

Implemented as chips. Clicking one prefills the textarea. The list rotates by category:
- "Get quotations for printing and branding"
- "Compare a construction BOQ"
- "Find office equipment suppliers"
- "Get quotations for medical supplies"
- "Find transport for 2 tonnes from Mombasa"
- "Get China-sourced stationery with landed cost"

### 5.4 CSS

Use existing tokens from `web/src/ui-fixes.css` and `Marketplace.css`. New rules limited to:
- `.marketplace-hero` centering, max-width 720 px on desktop
- `.sourcing-hero-card` white card with shadow, rounded corners
- `.sourcing-hero-actions` flex row of secondary icon buttons + primary CTA
- `.example-prompts` horizontal scroll on mobile, wrap on desktop

---

## 6. Conversation-mode sourcing

### 6.1 The problem with the current `SourcingFlow.tsx`

It is a form-like sequence: input → preview table → supplier checkboxes → submit. The screenshot implies a single entry point, and the user explicitly asks that it "open in conversation mode just like any other tool does." iQuote already has a chat-style tool: the main quote AI assistant (`AssistantEngine` / `assistant-engine.ts`). Sourcing should use the same pattern.

### 6.2 New `web/src/SourcingConversation.tsx`

A full-page chat interface.

```tsx
type ChatMessage =
  | { id: string; role: 'user'; text: string; attachment?: { name: string; type: 'document' | 'image' } }
  | { id: string; role: 'agent'; text: string; structured?: SourcingPreview; actions?: SourcingAction[] }
```

Flow:
1. User enters the page with an initial prompt (from the hero) or starts empty.
2. Agent acknowledges, shows a live spinner, then posts the structured preview:
   - Title
   - Line items with quantities
   - Suggested category
   - Location
   - Matched suppliers (cards)
3. User can edit any field inline in the chat, or type "add 50 more", "change delivery to Kampala", etc.
4. When the user confirms, the agent asks: "Shall I invite these suppliers?" with Yes/No and a supplier-by-supplier toggle.
5. On confirmation, send invitations and show the RFQ link.

### 6.3 Backend support

Two options, in order of preference:

**Option A — stateless turns (preferred for v1)**
Each message re-submits the full conversation text to `POST /api/public/marketplace/source-preview`, which is already stateless. The frontend appends user edits to the running transcript and re-runs preview. This reuses the existing deterministic extractor and candidate filter.

**Option B — session-based chat**
Introduce `SourcingConversation` table with `id`, `messages[]`, `preview` snapshot. Adds real-time feel but also complexity. Defer.

### 6.4 New route

`/marketplace/source?mode=conversation` renders `SourcingConversation`. The existing `/marketplace/source` path (form mode) is deprecated but kept for 30 days with a banner.

### 6.5 Fallback to form mode

If the user uploads a document or pastes a large list, the conversation still handles it, but the first agent message shows "I extracted X items — here is the structured preview." The deterministic extractor in `sourcing-extract.ts` stays the source of truth.

---

## 7. China lane on the homepage

### 7.1 Visual card in `MarketplaceLanes`

A distinct card below the hero:

> **Source from China**  
> Get quotes from vetted Chinese suppliers through accountable local agents. Landed cost included.
> [Explore China sourcing]

### 7.2 Entry point

`/marketplace/china` renders a scoped sourcing conversation pre-set to:
- `sourceInternationally: true`
- `originCountry: 'CN'`
- Allowed categories limited to the cross-border allowlist (books, stationery, hardware, electronics, uniforms, printing — see `CROSS_BORDER_SOURCING_PLAN.md` §6.5)

### 7.3 Data dependency

This lane is honest only when `CROSS_BORDER_SOURCING_PLAN.md` Phase 1 (origin fields) is implemented. Until then, the card can say "Coming soon" and collect interest, or route to a waitlist. The plan assumes Phase 1 is merged before launch.

---

## 8. Service Providers lane on the homepage

### 8.1 Visual card in `MarketplaceLanes`

> **Browse verified service providers**  
> Find cleaners, plumbers, electricians, printers, movers, and more. Compare proposals and award work.
> [View suppliers]

### 8.2 Entry point

`/marketplace/suppliers` renders a directory using the existing `GET /api/public/marketplace/suppliers` endpoint, with filters for category, location, and verification status.

### 8.3 Categories

Use `/api/public/industry-types` so the list is live. Display as a horizontal scrollable chip list under the lane header.

---

## 9. The marketplace lanes section

Below the hero, four cards in a responsive grid:

1. **Source anything** — hero input repeated as a compact card; click opens conversation.
2. **Browse service providers** — link to `/marketplace/suppliers`.
3. **Source from China** — link to `/marketplace/china` or waitlist.
4. **Compare quotes** — link to `/business` sign-in, with copy about RFQ → proposals → award.

On mobile these stack vertically.

---

## 10. Industry matcher and packs (tying in the earlier audit)

"Fix all this" includes the industry coverage gap. These are prerequisite for a usable marketplace search and supplier directory.

### 10.1 Matcher fix

In `api/src/index.ts:55-76`, replace substring-only first-wins with a scoring matcher:

- Exact slug or name match → 100
- Keyword equals typed value → 80
- Keyword contained in typed value → 60
- Typed value contained in keyword (min 4 chars) → 40
- Tie-break by longest matched keyword, then by `sortOrder`
- Return `null` when the best score is below a threshold, and let the setup form ask the user to pick from the top 3 partial matches

### 10.2 Add keywords to existing packs

Update `matchKeywords` for: `hospital`, `professional_services`, `cleaning`, `construction`, `industrial`, `agriculture`, `retail`.

### 10.3 New packs

Add to `api/src/industry-packs.ts` and run the seed script or create via superadmin:
- `movers` — Movers and Packers
- `transport` — Transport and Haulage
- `courier` — Courier and Last-Mile Delivery
- `freight` — Freight Forwarding and Clearing
- `healthcare` — Healthcare Providers
- `water` — Water Solutions
- `creative` — Creative and Design Studio
- `security` — Security Services

Full definitions are in `docs/marketplace/INDUSTRY_COVERAGE_AUDIT.md` §5.

---

## 11. API additions

| Route | Method | Purpose |
| --- | --- | --- |
| `/api/public/marketplace/search` | GET | Type-ahead search across suppliers, categories, products |
| `/api/public/marketplace/search-results` | GET | Full paginated search results page |
| `/api/public/marketplace/source-preview` | POST | Existing — reused by conversation mode |
| `/api/public/marketplace/suppliers` | GET | Existing — used by Service Providers lane |
| `/api/public/scopes` | GET | Existing — used by category chips |

No new DB migrations are required for the homepage/search work. The industry matcher fix is a code change. The new packs are data rows (superadmin or seed). The China lane depends on `CROSS_BORDER_SOURCING_PLAN.md` schema work.

---

## 12. Frontend file changes

### 12.1 New files
- `web/src/MarketplaceSearch.tsx` — global search bar
- `web/src/MarketplaceSearchResults.tsx` — full results page
- `web/src/SourcingConversation.tsx` — chat-mode sourcing
- `web/src/MarketplaceTopNav.tsx` — nav bar from the screenshot
- `web/src/MarketplaceLanes.tsx` — four-card lane section

### 12.2 Modified files
- `web/src/App.tsx` — route `/` to `MarketplaceHome`
- `web/src/MarketplaceHome.tsx` — rewrite hero to match screenshot
- `web/src/MarketingSite.tsx` — add `/about` mode, update footer links
- `web/src/Marketplace.css` — new styles for hero, lanes, conversation
- `web/src/ui-fixes.css` — minor token additions if needed

### 12.3 Deprecated but kept
- `web/src/SourcingFlow.tsx` — keep for 30 days, redirect `/marketplace/source` without `?mode=conversation` to the new component with a one-time banner.

---

## 13. Tests

### 13.1 API tests

`api/tests/marketplace-search.test.ts`:
1. Search with fewer than 2 characters returns empty result
2. Supplier search matches display name
3. Supplier search matches service category
4. Category search matches industry pack name
5. Product search matches `ServiceItem.name`
6. Results are capped at 10 total
7. Non-pilot or unverified suppliers are excluded
8. SQL injection attempts are safely handled

### 13.2 Frontend tests

`web/src/MarketplaceHome.test.tsx`:
1. `/` renders MarketplaceHome, not MarketingSite
2. Hero search input is present and accepts text
3. Clicking an example prompt prefills the input
4. Upload document button opens file picker
5. "Start sourcing" is disabled until input has content
6. Navigation links render: Explore, Categories, Suppliers, For businesses, Sign in
7. China lane card renders
8. Service Providers lane card renders

`web/src/SourcingConversation.test.tsx`:
1. Initial user message is shown
2. Agent message with structured preview renders
3. User can edit a line item and re-submit
4. Supplier toggle selects/deselects
5. Confirm invite calls the API
6. Document upload works within the chat

### 13.3 Matcher tests

From `INDUSTRY_COVERAGE_AUDIT.md` §8: 14 tests covering the new score-based matcher, collision cases, and no-match behaviour.

---

## 14. Rollout plan

### Phase 1 — Foundation (can ship independently)
1. Fix industry matcher (`api/src/index.ts`)
2. Add new industry packs + keywords
3. Add tests for matcher and packs

### Phase 2 — Homepage redesign
1. Route `/` to `MarketplaceHome`
2. Build `MarketplaceTopNav`, `MarketplaceSearch`, hero input, `MarketplaceLanes`
3. Rewrite `MarketplaceHome.tsx` to match screenshot
4. Update `MarketingSite` for `/about`
5. Add search endpoint and results page
6. Add frontend tests

### Phase 3 — Conversation sourcing
1. Build `SourcingConversation.tsx`
2. Route `/marketplace/source?mode=conversation`
3. Deprecate form-mode `SourcingFlow.tsx`
4. Add conversation tests

### Phase 4 — China lane (depends on cross-border schema)
1. Implement `CROSS_BORDER_SOURCING_PLAN.md` Phase 1 (origin fields)
2. Build `/marketplace/china`
3. Enable the China card (remove "Coming soon")

---

## 15. Dependencies between this plan and earlier plans

| Earlier plan | Dependency |
| --- | --- |
| `CROSS_BORDER_SOURCING_PLAN.md` | China lane cannot be functional until origin fields exist. It can be a waitlist until then. |
| `INDUSTRY_COVERAGE_AUDIT.md` | Service Providers search and supplier directory need the matcher fix and new packs. |
| `PROPOSAL.md` §3.2 (RFQ cycle) | Conversation sourcing uses the existing RFQ → invite → proposal flow. |

---

## 16. Open questions

1. Should `/about` keep the current marketing copy exactly, or should it be shortened because the marketplace now sells the product on `/`?
2. Should the China lane be visible before cross-border schema work is done? Options: waitlist card, "Coming soon" card, or hidden until ready.
3. Should the global search include **requests** (public RFQs)? Not in v1 — privacy risk and little content.
4. Should signed-in users see a personalised hero ("Welcome back, Acme Supplies") or the same public page? Keep public for simplicity in v1; personalise the top-right nav.
5. Analytics: track hero search submits, example prompt clicks, China lane clicks, conversation completion. Add before launch.
