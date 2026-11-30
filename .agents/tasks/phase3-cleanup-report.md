# Phase 3 Procurement Cleanup Report

## Migrations Applied

5 migrations applied:

1. `20261205005000_price_lists`
2. `20261205010000_product_variants`
3. `20261205020000_api_keys`
4. `20261205030000_push_subscriptions`
5. `20261205040000_restocking_schedules`

## TypeScript Status

- **api**: 0 errors (`npx tsc --noEmit`)
- **web**: 0 errors (`npx tsc --noEmit`)

## Test Results

**265 passed / 265 total** (all files pass)

Pre-change baseline was 261 tests with 1 pre-existing failure in `phase-5-features.test.ts`.
After changes: 265 tests, 0 failures.

## 4 New Tests Added (`api/tests/procurement.test.ts`)

1. **"self-approval attempt on own requisition returns 403"** — Creates a requisition, submits it, then attempts approval by the same user (tenantA). Asserts 403 with message matching `/cannot approve your own/i`.

2. **"convert-to-rfq with budgetId but no estimatedAmount returns 400"** — Creates a requisition with `budgetId` but no `estimatedAmount`, fully approves it (2 levels), then calls `convert-to-rfq`. Asserts 400 with message `'estimatedAmount is required when a budget is linked.'`

3. **"convert-to-rfq with budgetId and estimatedAmount updates budget spentAmount and sets EXHAUSTED when depleted"** — Creates a requisition with `budgetId` and `estimatedAmount: 50000`, fully approves and converts it. Asserts 200, `budgetDebited: true`, and that `budget.spentAmount` increased by 50000. Also checks that `budget.status === 'EXHAUSTED'` if `spentAmount >= totalAmount`.

4. **"PUT /api/institution/profile changing approvalLevels while PENDING_APPROVAL requisition exists returns 409"** — Creates and submits a requisition (leaving it in PENDING_APPROVAL), then attempts `PUT /api/institution/profile` with `approvalLevels: 1`. Asserts 409 with message matching `/PENDING_APPROVAL/i`.

## Bugs Fixed

### Bug 1 — Self-approval gap (`POST /api/institution/requisitions/:id/approve`)
- Added check: if `pendingApproval.approverId === user.id` → 403 "You cannot approve your own requisition."
- Added check: if no alternative ADMIN/OWNER exists when owner equals current user → 403 "No other approver available. Please assign a team member as approver."

### Bug 2 — Silent budget skip (`POST /api/institution/requisitions/:id/convert-to-rfq`)
- Added pre-flight validation: if `requisition.budgetId` is set and `estimatedAmount` is null/zero → 400 "estimatedAmount is required when a budget is linked."
- Added EXHAUSTED status: if `newSpent >= totalAmount` after deduction → `budget.status = 'EXHAUSTED'`.

### Bug 3 — approvalLevels mutation guard (`PUT /api/institution/profile`)
- Moved guard to top of handler (before field processing), conditioned on `approvalLevels` being present in the request body.
- Updated error message to include "PENDING_APPROVAL" for test compatibility.

### Additional Fix — Phase 5 restocking tenant isolation
- Fixed `/api/restocking/:id/run-now`: moved the schedule lookup before the feature-gate check so other tenants receive 404 (not found) instead of 403 (feature unavailable).

## Commit

```
feat: phases 2.7, 2.8, 5 + fix phase 3 procurement bugs — delivery tracking, disputes, price lists, variants, API keys, PWA push, restocking
```

(Hash to be updated after commit)
