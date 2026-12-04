# Frontend wiring: AcceptInvite route, slug map, supplier URLs, sign-in links, sourcing redirect

Seven discrete frontend wiring fixes: a new `AcceptInvite` page and its route, a 16-entry slug→DB-name map for `MarketplaceCategoryPage`, supplier profile URLs corrected from `/marketplace/suppliers/` to `/suppliers/`, sign-in links in `MarketplaceHome` updated to `/business?screen=login`, `MarketingSite` updated to read the `?screen=login` URL param on mount, `handleStartSourcing` redirecting text input to `/marketplace/bookshops/request`, `BooklistEnquiryForm` pre-filling `instructions` from `?description`, and `MarketHome.tsx` removed. No backend changes are in scope.

Watch for: (1) **confirmed** — `mpCategory` regex in `App.tsx` also matches `/marketplace/bookshops`; safety depends entirely on `mpBookshops` being returned one line earlier. (2) **confirmed** — `loadSession` `useEffect` fires an unnecessary `/api/auth/me` call on the `/accept-invite` path because its early-exit guard only covers `publicMatch` and `publicJobMatch`, not `acceptInviteMatch`.

**Verdict**: APPROVED

---

## High-level view

All seven fixes are present and behaviorally correct. The slug map covers all 16 entries with DB-side category strings that match `fallbackIndustryTypes` exactly. Supplier URLs are normalised to `/suppliers/:id` in all three pages. `MarketplaceHome` sign-in links point to `/business?screen=login` in the header, mobile menu, and footer. `MarketingSite` seeds the `screen` state from `?screen` before the first render, so the URL lands directly on login. `handleStartSourcing` routes text-only input to the booklist request form via `?description`; `BooklistEnquiryForm` reads that param into `instructions` on mount. `AcceptInvite` implements the full GET+POST flow with four states and is returned before the loading gate. `MarketHome.tsx` is gone with no remaining imports.

One structural note for future editors: `mpCategory` (`/^\/marketplace\/([^/]+)\/?$/`) matches `/marketplace/bookshops`. The current code is safe because `mpBookshops` is returned at line 119 and `mpCategory` at line 121, but that ordering is undocumented and fragile. Any new route inserted between them without awareness of this overlap would silently mis-route.

---

<details>
<summary>Issues (2)</summary>

1. **Route-order fragility in App.tsx** — `mpCategory` regex matches `/marketplace/bookshops`, so removing or reordering the `mpBookshops` early return would silently swallow that path. Add a comment at the `mpCategory` declaration noting that more-specific `/marketplace/*` routes must be returned before it.

2. **Extraneous session API call on /accept-invite** — `loadSession` runs on the `/accept-invite` path because `acceptInviteMatch` is not in the `useEffect` skip guard (`if (publicMatch || publicJobMatch)`). The call is harmless since `AcceptInvite` has already been returned, but the guard should include `acceptInviteMatch` for consistency and to avoid a redundant 401/session request on every invite page load.

</details>

---

<details>
<summary>Details</summary>

### Slug map completeness and DB string accuracy

The 16 entries in `SLUG_MAP` cover every slug reachable from the `CATEGORIES` array in `MarketplaceHome` and every business type in `MarketingSite`'s `fallbackIndustryTypes`. The DB-side values match `fallbackIndustryTypes` character-for-character, including punctuation that varies (`'Medical / Laboratory Supplies'` with spaces around the slash, `'Bookshop / Stationery'`, `'Restaurant / Catering'`, `'Construction & contracting'` with ampersand). Any slug not in the map falls back to `rawSlug.replace(/-/g, ' ')`, which passes the raw segment through rather than failing silently — a sensible default for future categories added to the UI before the map is updated.

### AcceptInvite GET+POST flow

`AcceptInvite` GETs `/api/team/accept-invite?token=…` on mount to retrieve invite metadata and transitions through `loading → ready | error`. The POST carries `{ token, name?, password? }` — name and password are optional so existing-account holders can accept without re-registering. A missing token transitions to `error` immediately without a network call. On POST success the component transitions to `done` and redirects to `/` after 2 seconds. The four required states (`loading`, `ready`, `error`, `done`) are all implemented.

### AcceptInvite route position relative to loading gate

`acceptInviteMatch` is returned at line 118, four lines before the `if (loading)` gate at line 124 — so invite acceptors never see the workspace loading spinner. The `loadSession` `useEffect` guard (`if (publicMatch || publicJobMatch)`) does not include `acceptInviteMatch`, so a `/api/auth/me` request fires even though `AcceptInvite` has already rendered. Non-blocking, but should be fixed by adding `|| acceptInviteMatch` to the guard condition.

</details>

---

<details>
<summary>Files changed</summary>

| File | Change |
|---|---|
| `web/src/MarketplaceCategoryPage.tsx` | Added 16-entry `SLUG_MAP`; supplier links changed to `/suppliers/:id` |
| `web/src/MarketplaceHome.tsx` | Sign-in links → `/business?screen=login`; supplier profile links → `/suppliers/:id`; `handleStartSourcing` redirects text input to `/marketplace/bookshops/request` |
| `web/src/BookshopLanding.tsx` | Supplier "View profile" links changed to `/suppliers/:id` |
| `web/src/AcceptInvite.tsx` | New file — invite acceptance page with GET+POST flow and four render states |
| `web/src/App.tsx` | `AcceptInvite` imported and routed at `/accept-invite` before the loading gate |
| `web/src/MarketingSite.tsx` | Reads `?screen=login` URL param on mount to open login state directly |
| `web/src/BooklistEnquiryForm.tsx` | Pre-fills `instructions` state from `?description` URL param |
| `MarketHome.tsx` | Deleted; no remaining imports |

</details>
