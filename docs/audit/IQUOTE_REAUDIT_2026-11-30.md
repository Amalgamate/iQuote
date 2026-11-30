# iQuote re-audit, 30 Nov 2026

Scope: read-only review of a mirror of the repo (api ~11.7k-line index.ts with 275 routes, 74 Prisma models, 61 migrations, web, tests, deploy, CI).
Method: mechanical sweeps plus targeted reads. This is NOT a line-by-line review. Items marked (verify) are leads to confirm by running the code. Nothing was run: I cannot run npm/prisma/git on your machine.

## Critical / high

1. **Async errors are not handled (verified by reading).** Express 4.21 with 269 async route handlers; 218 of them `await` with no try/catch. There is no async wrapper (`express-async-errors` etc.) and no `process.on('unhandledRejection')`. A rejected Prisma call in such a handler never reaches the global error handler (index.ts ~11668), the request hangs, and on Node 20 the unhandled rejection terminates the process (Docker `restart: always` then restarts it, dropping every in-flight request). Includes login, register, customers, settings, billing status.
   Fix: one wrapper applied at registration (or `express-async-errors`), plus a process-level handler that logs. Add a test that a thrown handler returns 500.
2. **Future-dated migrations.** Migrations are dated up to 20261205 while today is 30 Nov 2026. Anything created later with a real date sorts before them, which breaks ordering on fresh/reset databases and confuses review. Confirm which are applied in production (`prisma migrate status`) and rename unapplied ones before they ship.
3. **Unreviewed, data-changing work shipped by another tool (WorkBuddy).** Marketplace, RFQ, procurement, supplier billing, featured listings, lead credits, enterprise accounts, disputes, API keys, push, restocking were added outside the document-designer plan. Includes a data-changing migration (`quote_revision_publication`). Needs: production DB backup, rollback tag, one reviewed PR set instead of a dirty working tree.
4. **Nothing has been built/tested on the real project by me.** Validator, plans split and flags were only tested in a scratch copy. Run `npm test` and `npm run build` in `api` and `web`.

## Medium

5. **`xlsx@0.18.5`** (document-intake.ts) parses user-uploaded files. This version has known advisories (prototype pollution, ReDoS) and no fix on npm. Mitigate: cap size/rows, parse in the worker process, or move to a maintained library (exceljs / SheetJS CDN build).
6. **Rate limiting for public routes is in-memory** (`publicHits` Map, index.ts ~90). Resets on restart and is per-instance, so it will not hold when you run more than one API container. Login attempts are DB-backed (good). Move public limits to the DB or Redis.
7. **Plan limits at risk of races.** Quote-per-month and email-per-day quotas appear to be count-then-insert (verify); two parallel requests can pass the check. Use a transaction or a unique counter row.
8. **Hardcoded values.** `880100` Till shortcode in the NCBA webhook; `'KES'` and fixed currency in many places (index.ts 22 hits, QuoteWorkspace 8, ProcurementPanel 5); `http://localhost:5174` as PLATFORM_URL fallback in about 12 places (production-safe only if PLATFORM_URL is always set; add a startup check). Single-currency and Kenya-only assumptions are baked in.
9. **Preset duplication.** Document design presets exist in both `api/src/document-design.ts` and `web/src/pdf/themes.ts`. They can drift. Collapse into one source (API serves, web consumes).
10. **Known renderer defects** from the design plan: Acceptance block can land alone on page 2; rounding must use shared `roundMoney` and a test that printed lines sum to the subtotal.
11. **index.ts is a 688 KB single file** and QuoteWorkspace.tsx is 2,345 lines. High regression risk, hard review, slow tsc. Split into route modules.
12. **`any` usage:** 16 in api/src (verify each is not hiding a money or auth field).
13. **Body limit 10 MB JSON globally** (`express.json({limit:'10mb'})`); only needed on a few routes. Lower the default.
14. **Public preview/sample data endpoints** (index.ts ~1276-1311) render fake emails from hardcoded `user@example.com`, `localhost` URLs. Confirm they are dev-only and not reachable in production.

## Low / hygiene

- 13 silent `catch {}` / `.catch(() => {})` blocks; some are legitimate (webhook failure logging) but each should log.
- `void prisma.apiKey.update(... lastUsedAt)` is fire-and-forget with no catch: an unhandled rejection there is the same crash as item 1.
- Console logging only (`console.error`), although `logger.ts` exists: use it consistently, with request ids.
- CI runs api tests and builds; no web tests, no lint, no `npm audit`, no migration-order check.
- No CSRF token; protection relies on `SameSite=lax` cookies plus CORS allowlist. Acceptable for JSON APIs; confirm no state-changing GET routes.
- `dev-secret-change-me` JWT fallback is blocked in production (good); keep that check.

## Checked and fine

- Production refuses to start without a 32+ character JWT_SECRET.
- Session cookie: httpOnly, SameSite=lax, secure in production; tokens hashed at rest.
- NCBA customer-payment webhook: verifies stored username, password and hash, amount, merchant and shortcode before applying payment, and is idempotent on already-PAID.
- Resend webhook: Svix signature verified; 503 if secret missing.
- Public quote tokens: 24 random bytes (base64url), revocable.
- Upload: size 10 MB, 1 file, extension + MIME allowlist; storage keys random.
- Id-only `update/delete` calls sampled follow an organisation-scoped lookup (sample of ~50, not exhaustive).
- Tenant isolation, trial limits, plan enforcement, auth/invite, webhooks and procurement have tests.

## Not covered (needs a deeper pass)

Tenant isolation on every one of the 275 routes; money rounding paths in invoicing/payments; web-to-API payload mismatches; marketplace/RFQ logic; OCR/AI endpoints; `deploy.sh` and nginx config; data migrations' effect on existing rows.

## Suggested order

1. Async wrapper + unhandledRejection handler (small, high value).
2. Run build/tests, tag rollback, back up DB, `migrate status`, re-date unapplied migrations.
3. Replace/contain xlsx; move public rate limit off memory.
4. Quota race fixes, startup config checks (PLATFORM_URL etc.).
5. Collapse presets; split index.ts incrementally.
