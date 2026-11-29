# Phase 2.1 — Marketplace profile registration

## Delivered

- Added the one-per-organisation `MarketplaceProfile` model and PostgreSQL migration.
- Added authenticated profile read, create, and update endpoints with organisation scoping. Buyer profiles start verified; supplier and combined profiles require verification. User updates cannot set admin-controlled verification fields.
- Added MFA-protected superadmin listing, filtering, verification, and rejection endpoints. Verification records the admin and timestamp and enrolls the profile in the pilot cohort.
- Added the workspace marketplace entry, profile status view, and three-step registration/edit wizard.
- Added a superadmin marketplace review tab with status/role filters and moderation actions.
- Added API integration coverage for buyer/supplier defaults, missing profiles, tenant isolation, verification, and protected status fields.

## Validation

- `api`: `npm run build` — passed.
- `api`: `npm test` — passed (22 test files, 213 tests).
- `web`: `npm run build` — passed.
- `npx prisma migrate dev --name marketplace_profile` — blocked because the configured database user cannot create a shadow database. Applied the existing migration with `npx prisma migrate deploy` instead; it succeeded.
- `npx prisma migrate status` — database schema is up to date.
- `npx prisma generate` — passed.

