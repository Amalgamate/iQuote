# Implementation Plan — Marketplace-First Public Website

This plan is implemented via FEAT artifacts under
`.agents/tasks/marketplace-website/`. The features run sequentially:
FEAT-001 → FEAT-002 → FEAT-003 (each leaves the codebase buildable before the next starts).

---

## FEAT-001 — Backend: BookshopEnquiry schema + 3 public API endpoints

- [ ] 1. Add BookshopEnquiry model to `api/prisma/schema.prisma` (after the last model).
      Exact model as specified in the task (id, bookshopOrgId, reference @unique, parentName,
      phone, schoolName, grade, location, instructions?, attachmentUrl?, status DEFAULT "NEW",
      createdAt, updatedAt, @@index([bookshopOrgId, createdAt]), @@index([status, createdAt])).
      Files: `api/prisma/schema.prisma`
      Verify: `cd api && npx tsc --noEmit` — no errors (Prisma types regenerated in next step).

- [ ] 2. Create migration SQL file at
      `api/prisma/migrations/20261205050000_bookshop_enquiry/migration.sql`
      with the CREATE TABLE statement matching the new model.
      Then run `npx prisma migrate deploy && npx prisma generate` from the `api/` directory.
      Files: `api/prisma/migrations/20261205050000_bookshop_enquiry/migration.sql`
      Verify: `npx prisma generate` exits 0; `api/node_modules/.prisma/client/index.d.ts`
      contains `BookshopEnquiry`.

- [ ] 3. Add three public endpoints to `api/src/index.ts`, inserted immediately after the
      existing `app.get('/api/public/plans', ...)` block (around line 2365):

      **GET /api/public/marketplace/suppliers** — query params: category?, location?,
        page=1, limit=20. Filter: verificationStatus=VERIFIED, role in [SUPPLIER, BOTH].
        Return: { suppliers:[{orgId, displayName, businessType, country, logoUrl,
        description, serviceCategories, coverageAreas, verifiedAt}], total, page, pages }.
        NEVER return contactEmail or contactPhone.

      **GET /api/public/marketplace/suppliers/:orgId** — returns one verified supplier
        profile + their public ServiceItems (name, category, unit, defaultPrice, description,
        imageUrl, gradeLevel, publisher — NOT costPrice). 404 if not found or not verified.
        NEVER return contactEmail or contactPhone.

      **POST /api/public/bookshop-enquiry** — body validation for all required fields;
        verify bookshopOrgId is a verified SUPPLIER/BOTH; generate reference BQ-YYYYMMDD-XXXX;
        create BookshopEnquiry; create Notification type 'BOOKSHOP_ENQUIRY' for org owner;
        rate-limit: >10 enquiries from same phone in 24h → 429.
        Return: { reference, message }.

      All three use `publicRateLimit` middleware (already defined at ~line 103).
      Files: `api/src/index.ts`
      Verify: `cd api && npx tsc --noEmit && npx vitest run --reporter=dot` — all pass.

- [ ] 4. Add API tests for the three endpoints in
      `api/tests/marketplace-public-endpoints.test.ts`, following the pattern in
      `api/tests/marketplace-profile.test.ts` (supertest, vitest, TEST_DB guard, seed +
      teardown helpers). Cover: supplier list (empty, filtered by category), single supplier
      (found, not found, unverified), bookshop enquiry (success, missing fields, rate limit).
      Files: `api/tests/marketplace-public-endpoints.test.ts`
      Verify: `cd api && npx vitest run tests/marketplace-public-endpoints.test.ts --reporter=dot`

---

## FEAT-002 — Frontend: 5 new page components + Marketplace.css

- [ ] 5. Create `web/src/Marketplace.css` with marketplace-specific styles using brand colours
      from MarketingSite.css (--blue-primary #176b4b, --blue-canvas #fbfcfa, etc.).
      Required classes: `.mp-nav`, `.mp-nav-search`, `.mp-hero`, `.mp-search-box`,
      `.mp-search-tags`, `.mp-section`, `.mp-section-title`, `.category-grid`,
      `.category-card`, `.category-icon`, `.supplier-grid`, `.supplier-card`,
      `.verified-badge`, `.profile-layout`, `.product-list`, `.enquiry-form`,
      `.enquiry-confirmation`. Mobile-first, breakpoints at 640px and 1024px.
      Do NOT duplicate any rule already defined in MarketingSite.css — import that file first.
      Files: `web/src/Marketplace.css`
      Verify: `cd web && npx tsc --noEmit` — no CSS import errors.

- [ ] 6. Create `web/src/MarketplaceHome.tsx` — public marketplace homepage.
      Sections: Nav (logo + search + links), Hero (search box + category tag pills),
      Industry categories (fetch /api/public/industry-types; fallback 8 static),
      Featured suppliers (fetch /api/public/marketplace/suppliers?limit=6; show 3 cards
      marked [Example] if API returns none), How it works (3 steps), CTA, Footer.
      No react-router. Navigation via `window.location.href` assignments only.
      Files: `web/src/MarketplaceHome.tsx`
      Verify: `cd web && npx tsc --noEmit` — no errors.

- [ ] 7. Create `web/src/MarketplaceCategoryPage.tsx` — route `/marketplace/:category`.
      Read category from `window.location.pathname.split('/')[2]`. Fetch
      `/api/public/marketplace/suppliers?category=[category]`. Show supplier cards,
      breadcrumb back to /marketplace, empty state ("No verified suppliers in this
      category yet"). Loading spinner while fetching.
      Files: `web/src/MarketplaceCategoryPage.tsx`
      Verify: `cd web && npx tsc --noEmit` — no errors.

- [ ] 8. Create `web/src/BookshopLanding.tsx` — route `/marketplace/bookshops`.
      Fetch suppliers with category "Bookshop / Stationery". Hero section, supplier
      listing cards, 4-step explainer ("How booklist requests work"), CTA linking to
      /marketplace/bookshops/request.
      Files: `web/src/BookshopLanding.tsx`
      Verify: `cd web && npx tsc --noEmit` — no errors.

- [ ] 9. Create `web/src/BooklistEnquiryForm.tsx` — route `/marketplace/bookshops/request`.
      Read `?shop=[orgId]` from `window.location.search`. Fields: parent name, mobile,
      school name, grade (select with standard grades), location, bookshop (select fetched
      from /api/public/marketplace/suppliers?category=bookshop), instructions (textarea).
      Submit to POST /api/public/bookshop-enquiry. Show spinner during submit; show
      confirmation panel with reference number and WhatsApp button on success.
      Files: `web/src/BooklistEnquiryForm.tsx`
      Verify: `cd web && npx tsc --noEmit` — no errors.

- [ ] 10. Create `web/src/SupplierPublicProfile.tsx` — route `/suppliers/:orgId`.
       Read orgId from `window.location.pathname.match(/^\/suppliers\/([^/]+)/)`.
       Fetch GET /api/public/marketplace/suppliers/:orgId. Show: logo, displayName,
       description, serviceCategories as chips, coverageAreas, service items grouped by
       category. Action buttons: WhatsApp (if phone on file — NOTE: phone is NOT returned
       by the public endpoint; show WhatsApp only if organisation.phone is part of a
       separate public field, otherwise omit), booklist button (if category includes
       "Bookshop / Stationery" → link to /marketplace/bookshops/request?shop=[orgId]),
       get-quote button (links to / which is MarketplaceHome). 404 state shown when API
       returns 404.
       Files: `web/src/SupplierPublicProfile.tsx`
       Verify: `cd web && npx tsc --noEmit` — no errors.

---

## FEAT-003 — App.tsx routing + Git commits

- [ ] 11. Update `web/src/App.tsx`: add imports for the 5 new components at the top.
       Add pathname-matching logic inside the `if (!user)` block (and before it for
       routes that must be public even when authenticated), following the existing
       regex/string pattern. Order matters — most specific first:

       ```
       const mpBooklistRequest = pathname === '/marketplace/bookshops/request'
       const mpBookshops       = pathname === '/marketplace/bookshops'
       const mpMarketplace     = pathname === '/marketplace'
       const mpCategory        = /^\/marketplace\/([^/]+)\/?$/.test(pathname)
       const supplierProfile   = /^\/suppliers\/([^/]+)\/?$/.test(pathname)
       ```

       Render these BEFORE the user/loading checks:
       - mpBooklistRequest → <BooklistEnquiryForm />
       - mpBookshops → <BookshopLanding />
       - supplierProfile → <SupplierPublicProfile />

       Render these inside the `if (!user)` block (unauthenticated only):
       - mpCategory → <MarketplaceCategoryPage />
       - mpMarketplace → <MarketplaceHome />
       - pathname === '/' → <MarketplaceHome /> (replaces MarketingSite for unauthed)
       - pathname === '/business' → <MarketingSite />
       - pathname === '/market' → kept by existing MarketingSite /market screen logic

       Add `window.location.replace('/marketplace')` redirect for `/market` before the
       public route checks (so it fires before component rendering).

       ALL existing routes (/quote/:token, /job-progress/:token, login, signup, MFA) are
       unchanged. Authenticated users hitting / still reach QuoteWorkspace.
       Files: `web/src/App.tsx`
       Verify: `cd web && npx tsc --noEmit` — no errors.

- [ ] 12. Stage and commit enrichment fixes already in working tree, then commit the
       full marketplace transformation.

       Commit 1 (enrichment fixes):
       ```
       git -C "c:\Amalgamate\Projects\Trends CORE Apps\iQuote" add web/index.html web/public/manifest.webmanifest web/public/offline.html web/src/MarketingSite.tsx web/src/Workspace.css web/src/main.tsx
       git -C "c:\Amalgamate\Projects\Trends CORE Apps\iQuote" add -A -- "*.css" "*.md" "*.json" 2>$null; $true
       git -C "c:\Amalgamate\Projects\Trends CORE Apps\iQuote" commit -m "feat: web content enrichment — marketplace live copy, M-Pesa, SEO, PWA, offline brand fixes"
       ```

       Commit 2 (marketplace):
       ```
       git -C "c:\Amalgamate\Projects\Trends CORE Apps\iQuote" add -A
       git -C "c:\Amalgamate\Projects\Trends CORE Apps\iQuote" commit -m "feat: marketplace-first website — public marketplace, bookshop pilot, supplier profiles, booklist enquiry"
       ```
       Files: none (git operations only)
       Verify: `git -C "c:\Amalgamate\Projects\Trends CORE Apps\iQuote" log --oneline -3` shows two new commits.
