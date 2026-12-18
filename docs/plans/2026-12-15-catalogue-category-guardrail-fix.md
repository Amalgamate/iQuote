# Agent plan: finish the catalogue-category guardrail (uncommitted, 2026-12-15)

Context: four uncommitted files on `main` (api/src/industry-packs.ts, api/src/index.ts,
api/tests/industry-packs.test.ts, web/src/QuoteWorkspace.tsx) restrict catalogue categories to the
business's industry pack. Type-checks, web build and 32 unit tests pass. The items below close the gaps
found in the review. Work on `main` in C:/Amalgamate/Projects/Trends CORE Apps/iQuote.

## DONE (verified 2026-12-15)
- [x] Category list derivation (catalogueCategoriesForPack) + validation (checkCatalogueCategory)
- [x] POST/PUT /api/service-items, CSV import rows, GET /api/service-items categories, /api/business/me catalogueCategories
- [x] Item form = category dropdown in QuoteWorkspace.tsx; Save line to catalogue picks a real category
- [x] Unit tests for the rule (tests/industry-packs.test.ts, 34 pass)
- [x] Endpoint tests for the rule (tests/catalogue-categories.test.ts, 16 pass)
- [x] Native `<select>` replaced with searchable `CategoryPicker` listbox
- [x] Edit form handles refused/stale categories: flagged in the picker, hint shown, save blocked until a valid category is picked
- [x] No-business-type guidance shown in the form (Settings link + field hint)
- [x] CSV import uses canonical category spelling from checkCatalogueCategory

## TODO — commit/deploy (gated on user approval)
- [ ] 8. Commit (new commit, not amend). Then `deploy/deploy.sh` (exports GIT_COMMIT/BUILD_TIME) — full deploy since API changed; confirm `/api/version` commit and `prisma migrate deploy` (no schema change here -> no migration expected).
- [ ] 9. Prod untracked `/srv/iquote/check-org.mjs` (debugging leftover, read-only script) — delete only with user OK.
- [ ] 10. Append summary to .workbuddy-ai/memory/2026-12-15.md (create if missing) + MEMORY.md catalogue row (already states the rule; add the business-type-null decision).

## Out of scope / handoff
- Local API: after edit run `cd api && npx tsc --noEmit -p .`; UI check `cd web && npx vite` with preview proxy to LOCAL api (public API is 60 req/5 min).
- Existing pending items unrelated: tenant wildcard HTTPS, num_predict cap, mobile Phase 3, PWA "my requests" via OTP.
- **Noted bug (not fixed here):** on existing product edit, the "Add a variant" sub-form fields (`Variant name`, `Price`) are `required` and sit inside the same `<form>` as the main item save, so clicking **Save item** is blocked by HTML5 validation until those fields are filled. This existed before the category picker work and should be fixed separately (e.g. move variant add fields out of the main form or remove `required`).
