# Phase 4 — Marketplace commercial monetisation

## Delivered

- Added supplier FREE/PRO/ENTERPRISE entitlements, M-Pesa subscription payments, lead-credit purchases and an auditable credit ledger.
- Enforced supplier acceptance quotas and credit deductions/refunds; added enterprise RFQ quotas and priority supplier-pool matching.
- Added featured listings and ranking, buyer platform-fee calculation and fee administration, and enterprise account administration.
- Added supplier plan, credit, featured-listing, fee and enterprise UI, including superadmin commercial controls.
- Added focused API integration tests and supplier plan entitlement tests.

## Validation

- `api`: `npx tsc --noEmit` passed; `npm test` passed (23 files, 234 tests).
- `web`: `npx tsc --noEmit` passed; `npm run build` passed.
- Prisma: `npx prisma migrate deploy` reported no pending migrations; migration status is up to date.
- The production bundle reports the existing large-chunk advisory. The UI detector reported five existing `Workspace.css` findings (four Inter font declarations and one decision-panel border); these are outside the Phase 4 UI additions.

## Scope note

Phase 2.7 delivery-tracking changes and the pre-existing institutional-procurement files remain uncommitted and are excluded from the Phase 4 commit.
