# Phase 2.3 — Supplier discovery and invitations

## Delivered

- Extended the existing `RFQInvitation` model and migration with supplier-organisation fields, decline reason, creation time, and the `PENDING | ACCEPTED | DECLINED | WITHDRAWN` lifecycle. Existing invitation data is preserved; legacy `EXPIRED` statuses migrate to `WITHDRAWN`.
- Added buyer-only matching for owned open RFQs. Matching requires a verified, pilot-cohort supplier/both profile with case-insensitive category and optional coverage-area matches; previously invited organisations are excluded and results are capped at 20.
- Added invitation creation with verified-pilot supplier validation, duplicate protection, and a transaction-locked limit of 10 invitations per RFQ.
- Added supplier-scoped invitation list/detail and accept/decline endpoints. Supplier responses omit buyer contact data, hidden budgets are redacted, and invitation details never include other invitees.
- Added supplier discovery and selection to the RFQ detail view, invitation-count badges, and a supplier inbox with expandable RFQ scope and response actions.
- Updated the Stage 13 schema design reference to match the implemented invitation fields and privacy scope.

## Verification

- API Prisma validation and TypeScript check passed; full API suite passed (23 files, 222 tests).
- Web TypeScript check and production build passed; Vite reported a chunk larger than 500 kB.
- Prisma client generation succeeded and `prisma migrate status` reports the database up to date.
- `prisma migrate dev` remains blocked because the configured local database role cannot create a shadow database. The corrected migration was applied with `prisma migrate deploy`.
- Schema diff inspection found pre-existing drift in unrelated billing/job tables; no RFQ invitation differences were reported, and unrelated database objects were left untouched.
- The UI detector reported only the previously existing `Workspace.css` side-tab and Inter-font findings; no new findings were introduced by this work.
