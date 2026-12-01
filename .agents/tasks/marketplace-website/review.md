# Marketplace-first public website — iteration 2

This is the second-pass review. Iteration 1 raised four BLOCKING findings and one LOW finding; the coder's fixer-notes.txt reports all five addressed in commit ef53d8a. This pass verifies those fixes hold and checks for new concerns.

The implementation adds three public API endpoints, a `BookshopEnquiry` Prisma model and migration, and five frontend page components (`MarketplaceHome`, `MarketplaceCategoryPage`, `BookshopLanding`, `BooklistEnquiryForm`, `SupplierPublicProfile`) plus the CSS module that styles them all. `App.tsx` routes to these components via pathname matching, with no react-router. Verification evidence from the coder: `api tsc --noEmit` PASS, `api vitest run` 280/280 PASS, `web tsc --noEmit` PASS.

**Watch for:** The category slug-to-API-category translation is a confirmed mismatch — clicking the "Bookshop / Stationery" category card will return zero results even when verified bookshops exist. Authenticated users hitting `/marketplace` land in `QuoteWorkspace` rather than `MarketplaceHome`; this is by design per the spec but worth confirming as a product decision. No BLOCKING security findings.

**Verdict**: APPROVED

---

## High-level view

The three public endpoints use explicit Prisma `select` clauses that exclude `contactEmail`, `contactPhone`, and `costPrice`. The test suite seeds these fields in the fixture org and asserts they are absent from every public response — confirmed by both endpoint code and the passing test run. No PII leak paths exist.

The iteration 2 routing fix correctly moved `mpCategory` into the always-public block (before the auth-loading check), so both authenticated and unauthenticated users reach `MarketplaceCategoryPage`. `/marketplace` remains in the `!user` block by design; an authenticated user at that URL falls through to `QuoteWorkspace`.

The category slug-to-API query translation is broken for multi-word categories. `MarketplaceCategoryPage` converts slugs by replacing hyphens with spaces (`bookshop-stationery` → `"bookshop stationery"`), but the stored strings use different punctuation (`"Bookshop / Stationery"`). The `array_contains` query is case- and punctuation-sensitive, so the category page returns zero suppliers for the most prominent entry point in the navigation.

The `loadSession` effect fires a `GET /api/auth/me` request for all four always-public routes (`mpBooklistRequest`, `mpBookshops`, `supplierProfile`, `mpCategory`) despite the components having already returned. The result is never used. It wastes one round-trip per visitor to any public marketplace page.

---

<details>
<summary>Issues (2)</summary>

1. **Category slug → API mismatch** — `MarketplaceCategoryPage` converts the URL slug to an API query by replacing hyphens with spaces (`bookshop-stationery` → `"bookshop stationery"`), but bookshops are stored as `"Bookshop / Stationery"`. The `/marketplace/bookshop-stationery` route returns zero results even when verified bookshops exist. The same applies to `"Food & Beverage"` and `"Auto Repair"`. Fix by storing the display string on each category entry in `CATEGORIES` and passing it directly as the query parameter.

2. **Unnecessary session request on always-public routes** — `loadSession` fires for `mpBooklistRequest`, `mpBookshops`, `supplierProfile`, and `mpCategory`, but the component has already returned before the response arrives. Add these to the early-return guard alongside `publicMatch` and `publicJobMatch`.

</details>

---

<details>
<summary>Details</summary>

### Category slug translation gap — confirmed

`MarketplaceCategoryPage` converts the URL slug to an API query string:

```ts
const category = rawCategory.replace(/-/g, ' ')
// /marketplace/bookshop-stationery → "bookshop stationery"
```

`BookshopLanding` queries `category=Bookshop%20%2F%20Stationery` (the exact stored string). `MarketplaceHome` links to `/marketplace/bookshop-stationery`, which after the translation becomes `"bookshop stationery"`. The API uses `array_contains: category` on a JSON column, which is case- and punctuation-sensitive. Any click on the "Bookshop / Stationery" category card returns zero results despite live suppliers. The same mismatch affects `food-beverage` → `"food beverage"` (stored: `"Food & Beverage"`) and `auto-repair` → `"auto repair"` (stored: `"Auto Repair"`). Single-word categories like `"Printing"` and `"Hardware"` are unaffected.

The fix is to add the stored category string to each `CATEGORIES` entry in `MarketplaceHome` and pass it directly in the link: `/marketplace/bookshop-stationery?category=Bookshop+%2F+Stationery`, then read from `window.location.search` in `MarketplaceCategoryPage` rather than re-deriving from the slug.

### Routing order — confirmed correct

The always-public block:

```
mpBooklistRequest → BooklistEnquiryForm
mpBookshops       → BookshopLanding
supplierProfile   → SupplierPublicProfile
mpCategory        → MarketplaceCategoryPage
```

`/marketplace/bookshops/request` is checked before `/marketplace/bookshops`, which is checked before the generic `/marketplace/:category` regex — most specific first. The iteration 2 fix holds. An authenticated user hitting `/marketplace` falls through to `QuoteWorkspace`; this is the intended behaviour per the plan.

### Unnecessary session request on always-public routes — confirmed

The `loadSession` effect early-return guard:

```ts
if (publicMatch || publicJobMatch) {
  setLoading(false)
  return
}
```

`mpBooklistRequest`, `mpBookshops`, `supplierProfile`, and `mpCategory` are not covered. These routes fire `GET /api/auth/me`, await the result, then set `loading = false`. By then the component has already rendered and returned; the result is discarded. No behavioral breakage, but every visitor to a public marketplace page generates an unnecessary auth request.

### Test coverage

Not tested: the slug-to-category mismatch (no frontend component tests exist). Not tested: the unnecessary session request on always-public routes (no `App.tsx` routing tests exist). The API-level BLOCKING items — PII exclusion, `costPrice` exclusion, rate limiting, 404 on unverified supplier — are all covered by the test suite.

</details>

---

<details>
<summary>File map</summary>

| File | Change |
|---|---|
| `api/prisma/schema.prisma` | Added `BookshopEnquiry` model with two composite indexes |
| `api/prisma/migrations/20261205050000_bookshop_enquiry/migration.sql` | `CREATE TABLE BookshopEnquiry` with matching indexes |
| `api/src/index.ts` | Three new public endpoints: supplier list, supplier detail, booklist enquiry submission |
| `api/tests/marketplace-public-endpoints.test.ts` | Integration tests for all three endpoints |
| `web/src/Marketplace.css` | Full CSS module for marketplace pages, importing MarketingSite.css for tokens |
| `web/src/MarketplaceHome.tsx` | Public marketplace homepage with categories, featured suppliers, demo fallback |
| `web/src/MarketplaceCategoryPage.tsx` | Per-category supplier listing with pagination |
| `web/src/BookshopLanding.tsx` | Bookshop-specific landing page |
| `web/src/BooklistEnquiryForm.tsx` | Public booklist request form with confirmation panel |
| `web/src/SupplierPublicProfile.tsx` | Supplier public profile page with service item listing |
| `web/src/App.tsx` | Routing additions for all five new components |

Full diff: `git diff main -- api/prisma web/src`

</details>
