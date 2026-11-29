# iQuote Phase 0.4a — Multi-Org Membership Migration Report

**Date:** 2026-11-30

## Migration Applied
Yes — `20261130000000_multi_org_membership` executed manually against the database (shadow DB creation is restricted for the `iquote` user; migration marked as applied via `prisma migrate resolve --applied`).

## Schema Changes
- `User.organisationId` renamed to `User.activeOrganisationId` (column rename + relation renamed `"ActiveOrg"`).
- `Organisation.members User[]` renamed to `Organisation.activeUsers User[]`.
- New `OrganisationMembership` model added with `UserMemberships` / `OrgMemberships` relations.

## OrganisationMembership Rows Backfilled
3 rows — 1 from active User.activeOrganisationId, 2 from Organisation owner backfill.

## Call Sites Updated
13 sites in `api/src/index.ts`, plus test fixture updates in 4 files:
- `api/tests/document-design-api.test.ts` (3 sites)
- `api/tests/plan-enforcement.test.ts` (4 sites)
- `api/tests/tenant-isolation.test.ts` (4 sites)
- `api/tests/trial-notices.test.ts` (4 sites)

## TypeScript
Clean — API (`npx tsc --noEmit`) and Web (`npx tsc --noEmit`) both exit 0 with no errors.

## Tests
174 / 174 pass across 16 test files.

## Phase 0.4b Remaining Work
- Switch-org endpoint (`POST /api/user/active-org`) to update `activeOrganisationId`.
- Org-switcher UI component in `web/src/`.
- Invitation acceptance flow that creates an `OrganisationMembership` row.
- Third-tier membership fallback in `getOrganisationId`: check `OrganisationMembership` when `activeOrganisationId` is null and no owned org exists.
