# Phase 2.2 — RFQ creation and management

## Delivered

- Added RFQ, RFQ line-item, and invitation-supporting Prisma models, relations, indexes, and the `20261201010000_rfq_models` migration.
- Added authenticated RFQ endpoints for creating, listing, viewing, editing, publishing, closing, and deleting buyer-owned RFQs. Access is tenant-scoped; creation requires a BUYER or BOTH marketplace profile, and lifecycle actions enforce RFQ status rules.
- Added the RFQ workspace panel with draft creation/editing, line items, category selection, deadlines, budget visibility, status and invitation counts, and publish/close/delete actions.
- Added API integration tests covering buyer authorization, line-item creation, tenant isolation, publish validation, and draft/open lifecycle rules.

## Verification

- `api`: `npx tsc --noEmit` passed; `npm test` passed (23 test files, 219 tests).
- `web`: `npx tsc --noEmit` passed; production build passed.
- Prisma schema validation and client generation passed; migration status is up to date.
- The requested `prisma migrate dev` could not create Prisma's shadow database with the configured database role. The migration was applied successfully with `prisma migrate deploy`.

## Files

- `api/prisma/schema.prisma`
- `api/prisma/migrations/20261201010000_rfq_models/migration.sql`
- `api/src/index.ts`
- `api/tests/rfq.test.ts`
- `web/src/RFQPanel.tsx`
- `web/src/QuoteWorkspace.tsx`
- `web/src/Workspace.css`
