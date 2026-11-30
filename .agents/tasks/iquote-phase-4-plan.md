# iQuote Phase 4 — Commercial Monetisation Plan

> **Status:** Planning document. No code changes have been made.
> **Generated from:** Direct inspection of `api/prisma/schema.prisma` (current production schema),
> `api/src/plans.ts`, `api/src/index.ts`, `.agents/tasks/iquote-2.0-master-plan.md`,
> `.agents/tasks/iquote-2.0-database-design.md`, `docs/marketplace/STAGE13_SCHEMA_DESIGN.md`.
> **Date:** December 2026

---

## Summary

Phase 4 adds five commercial monetisation layers on top of the Phase 2/3 marketplace:

1. **Supplier Subscription Tiers** — a separate billing product (FREE/PRO/ENTERPRISE) for marketplace suppliers, independent of the existing STARTER/GROWTH/TEAM business plans.
2. **Premium Supplier Visibility** — paid featured listings that boost a supplier's rank in buyer match results.
3. **Qualified Lead / Credit System** — suppliers buy credit packs and spend one credit per accepted invitation beyond their free monthly allowance.
4. **Platform Fee Model (optional/configurable)** — iQuote invoices the buyer a small fee on awarded POs; zero by default; supplier funds never touched.
5. **Enterprise Procurement Plans** — annual contracts for high-volume institutional buyers with dedicated account managers, unlimited RFQs, and a priority supplier pool.

All five items are **additive**. The existing `Subscription`, `BillingPayment`, `MarketplaceProfile`, and `PurchaseOrder` models are retained unchanged. New models are introduced through versioned `prisma migrate dev` migrations with timestamps in the `20261203XXXXXX` format. `prisma db push` against production is permanently prohibited (documented in `MEMORY.md`).

---

## Codebase Anchors

These are confirmed facts about the current schema and routes that every item below is grounded in.

| Fact | Source |
|---|---|
| `Subscription` model exists; has `plan`, `status`, `trialEndsAt`. No marketplace-specific fields. | `schema.prisma` line ~290 |
| `BillingPayment` model: `plan`, `amount`, `phone`, `idempotencyKey`, `transactionId`, `status`, `paidAt`. | `schema.prisma` line ~335 |
| `MarketplaceProfile` model: `role`, `verificationStatus`, `serviceCategories`, `coverageAreas`, `pilotCohort`. No premium/credit fields yet. | `schema.prisma` line ~100 |
| `PurchaseOrder` model: `organisationId` (buyer), `supplierOrgId`, `rfqId`, `proposalId`, `poNumber`, `status`, `total`. No fee field. | `schema.prisma` line ~1150 |
| NCBA STK Push client: `initiateNcbaStkPush`, `ncbaStkConfigured` from `api/src/ncba-client.ts`. Used in `/api/billing/pay`. | `index.ts` line ~16 |
| `hydratePlatformNcbaConfig()` loads encrypted credentials from `PlatformNcbaConfig` before every billing call. | `index.ts` line ~176 |
| `requireSuperadmin` middleware: opaque-token check + `role = 'SUPERADMIN'`. | `index.ts` line ~1136 |
| `requireAuth` + `getOrganisationId(user.id)` is the standard per-route auth pattern. | `index.ts` line ~1109 / 578 |
| `featureAllowed(ent, feature)`, `featureUnavailableMessage()`, `PLAN_FEATURE_CODE` in `plans.ts`. | `plans.ts` entire file |
| `quotaState(used, limit)` and `startOfMonthEAT()` in `plans.ts` — used for monthly quota tracking. | `plans.ts` lines ~90–100 |
| `POSequence` model: `(organisationId, year)` PK, `nextNumber Int` — race-safe sequential numbering. | `schema.prisma` line ~1180 |

---

## Item 1 — Supplier Subscription Tiers

### Decision rationale

Suppliers in the marketplace are a separate product from the Business plans (STARTER/GROWTH/TEAM). A printing shop may be on the GROWTH business plan for quoting but needs an independent marketplace-supplier subscription. Mixing them in the existing `Subscription` model would require a complex entitlement split. A separate `SupplierSubscription` model keeps the two billing products orthogonal and matches the Phase 3.1 outline in the master plan.

**Complexity: L**

---

### 1.1 New Model — `SupplierSubscription`

```prisma
// Migration: 20261203100000_add_supplier_subscription

model SupplierSubscription {
  id                    String       @id @default(cuid())
  organisationId        String       @unique
  organisation          Organisation @relation(fields: [organisationId], references: [id], onDelete: Cascade)
  plan                  String       @default("FREE")     // FREE | PRO | ENTERPRISE
  status                String       @default("ACTIVE")   // ACTIVE | SUSPENDED | CANCELLED | TRIALING
  billingInterval       String       @default("MONTHLY")  // MONTHLY | ANNUAL
  currentPeriodStart    DateTime     @default(now())
  currentPeriodEnd      DateTime?
  // Monthly usage counters (reset at period start)
  invitationsUsedThisMonth  Int      @default(0)
  invitationsMonthStart     DateTime?
  createdAt             DateTime     @default(now())
  updatedAt             DateTime     @updatedAt

  payments              SupplierBillingPayment[]

  @@index([plan, status])
  @@index([organisationId, status])
}

model SupplierBillingPayment {
  id                     String                @id @default(cuid())
  organisationId         String
  organisation           Organisation          @relation(fields: [organisationId], references: [id], onDelete: Cascade)
  supplierSubscriptionId String
  supplierSubscription   SupplierSubscription  @relation(fields: [supplierSubscriptionId], references: [id], onDelete: Cascade)
  plan                   String
  amount                 Decimal               @db.Decimal(14, 2)
  currency               String                @default("KES")
  phone                  String
  status                 String                @default("PENDING")  // PENDING | COMPLETED | FAILED | CANCELLED
  idempotencyKey         String                @unique
  transactionId          String?               @unique
  providerReference      String?
  statusDescription      String?
  paidAt                 DateTime?
  periodEndsAt           DateTime?
  createdAt              DateTime              @default(now())
  updatedAt              DateTime              @updatedAt

  @@index([organisationId, createdAt])
  @@index([status, createdAt])
}
```

**Migration filename:** `20261203100000_add_supplier_subscription`

**Additive:** No existing column is modified. The existing `Subscription` model is completely untouched.

---

### 1.2 Supplier Plan Entitlements

Add a new entitlement map in `api/src/plans.ts` (a second export, entirely separate from `PLAN_ENTITLEMENTS`):

```typescript
// api/src/plans.ts — additions only

export const SUPPLIER_PLAN_NAMES = ['FREE', 'PRO', 'ENTERPRISE'] as const
export type SupplierPlanName = (typeof SUPPLIER_PLAN_NAMES)[number]

export type SupplierEntitlements = {
  /** Max invitations the supplier may ACCEPT per calendar month at no credit cost. */
  freeInvitationsPerMonth: number
  /** May submit proposals (true for all paid plans; FREE is limited). */
  proposalSubmissions: boolean
  /** Access to invitation analytics (response rate, win rate, category trends). */
  analyticsAccess: boolean
  /** May appear in featured listing results (PRO/ENTERPRISE only). */
  featuredListingEligible: boolean
}

export const SUPPLIER_PLAN_ENTITLEMENTS: Record<SupplierPlanName, SupplierEntitlements> = {
  FREE: {
    freeInvitationsPerMonth: 5,
    proposalSubmissions: true,
    analyticsAccess: false,
    featuredListingEligible: false,
  },
  PRO: {
    freeInvitationsPerMonth: 50,
    proposalSubmissions: true,
    analyticsAccess: true,
    featuredListingEligible: true,
  },
  ENTERPRISE: {
    freeInvitationsPerMonth: 999999,  // effectively unlimited
    proposalSubmissions: true,
    analyticsAccess: true,
    featuredListingEligible: true,
  },
}

export const SUPPLIER_PLAN_PRICES_KES: Record<SupplierPlanName, number | null> = {
  FREE: 0,
  PRO: 2500,
  ENTERPRISE: null,  // negotiated offline
}

export function supplierEntitlementsFor(plan: string | null | undefined): SupplierEntitlements {
  const name = typeof plan === 'string' ? plan.toUpperCase() : ''
  return (SUPPLIER_PLAN_NAMES as readonly string[]).includes(name)
    ? SUPPLIER_PLAN_ENTITLEMENTS[name as SupplierPlanName]
    : SUPPLIER_PLAN_ENTITLEMENTS.FREE
}
```

---

### 1.3 Entitlement Gate Logic

The gate is applied in `api/src/index.ts` on `POST /api/marketplace/invitations/:id/accept`:

```
1. Load SupplierSubscription for req.organisationId (or treat as FREE if none exists).
2. Load supplierEntitlementsFor(subscription.plan).
3. Compute invitationsUsedThisMonth (reset at startOfMonthEAT() boundary using same pattern as quotaState).
4. If invitationsUsedThisMonth >= freeInvitationsPerMonth AND supplier has zero lead credits:
   → Return 402 { code: 'SUPPLIER_INVITATION_LIMIT', message: 'You have used your monthly invitation allowance. Purchase credits or upgrade to PRO to accept more invitations.' }
5. If invitationsUsedThisMonth < freeInvitationsPerMonth: increment invitationsUsedThisMonth, proceed.
6. If credits available: deduct one credit (see Item 3), proceed.
```

The analytics gate is applied in `GET /api/marketplace/supplier/analytics`:

```
If !supplierEntitlements.analyticsAccess → 403 { code: 'SUPPLIER_PLAN_FEATURE_UNAVAILABLE' }
```

---

### 1.4 API Endpoints

| Method | Path | Auth | Body | Response |
|---|---|---|---|---|
| `GET` | `/api/marketplace/supplier/subscription` | `requireAuth` | — | `{ plan, status, invitationsUsedThisMonth, freeInvitationsPerMonth, currentPeriodEnd }` |
| `POST` | `/api/marketplace/supplier/subscription/pay` | `requireAuth` | `{ plan: 'PRO', phone: '0712...' }` | `{ ok, paymentId }` — initiates NCBA STK Push |
| `GET` | `/api/marketplace/supplier/subscription/payments/:id` | `requireAuth` | — | Payment status |
| `GET` | `/api/marketplace/supplier/analytics` | `requireAuth` | — | Invitation + win-rate stats (PRO/ENTERPRISE gate) |
| `GET` | `/api/superadmin/marketplace/supplier-subscriptions` | `requireSuperadmin` | — | Paginated list of all supplier subscriptions |
| `PUT` | `/api/superadmin/marketplace/supplier-subscriptions/:id` | `requireSuperadmin` | `{ plan, status }` | Updated subscription |
| `POST` | `/api/superadmin/marketplace/supplier-subscriptions/:orgId/create` | `requireSuperadmin` | `{ plan: 'ENTERPRISE' }` | Creates or upserts subscription |

**Payment flow for PRO:**
- `POST /api/marketplace/supplier/subscription/pay` calls `hydratePlatformNcbaConfig()` then `initiateNcbaStkPush()` — identical pattern to `/api/billing/pay` in `index.ts`.
- On callback (same `/api/webhooks/ncba/billing` path, discriminated by `idempotencyKey` prefix `SUB-SUPPLIER-`), upsert `SupplierSubscription` and create `SupplierBillingPayment`.
- Subscription `status` → `ACTIVE`, `currentPeriodEnd` = now + 30 days.

**ENTERPRISE plan:** No self-serve STK. Superadmin creates the subscription manually via `POST /api/superadmin/marketplace/supplier-subscriptions/:orgId/create`.

---

### 1.5 Frontend Components

| Component | File | Shows |
|---|---|---|
| `SupplierBillingPanel` | `web/src/marketplace/SupplierBillingPanel.tsx` | Current plan badge, usage bar (invitations used/limit), upgrade button, payment history table. |
| `SupplierUpgradeModal` | `web/src/marketplace/SupplierUpgradeModal.tsx` | Plan comparison table (FREE/PRO), M-Pesa phone input, pay button, polling for payment confirmation. |
| `SupplierAnalyticsDashboard` | `web/src/marketplace/SupplierAnalyticsDashboard.tsx` | Invitation response rate, win rate, category breakdown. Gated — shows upgrade prompt for FREE plan. |
| `SuperadminSupplierSubscriptions` | `web/src/admin/SuperadminSupplierSubscriptions.tsx` | Table of all supplier subscriptions; inline plan/status editor; create enterprise subscription form. |

---

### 1.6 Tests Required

```
api/tests/supplier-subscription.test.ts
```

1. **Gate test:** `POST /api/marketplace/invitations/:id/accept` with `plan=FREE` and `invitationsUsedThisMonth = 5` returns 402 `SUPPLIER_INVITATION_LIMIT`.
2. **Free allowance test:** Same endpoint with `invitationsUsedThisMonth = 4` succeeds and increments counter to 5.
3. **PRO plan test:** PRO subscriber with `invitationsUsedThisMonth = 49` accepts invitation, counter becomes 50 (no 402).
4. **Analytics gate:** `GET /api/marketplace/supplier/analytics` returns 403 for FREE plan, 200 for PRO.
5. **Payment flow test (mocked NCBA):** `POST .../pay` with `plan=PRO` creates a `SupplierBillingPayment` row and returns `{ ok: true, paymentId }`.
6. **Superadmin override:** Superadmin creates ENTERPRISE subscription via admin endpoint; subsequent invitation accepts are unlimited.

---

### 1.7 Dependencies

- Phase 2.3 (RFQInvitation model, `POST /api/marketplace/invitations/:id/accept`) must exist.
- Phase 0.3 (NCBA credentials configured) must be complete for payment to function.
- `hydratePlatformNcbaConfig()` and `initiateNcbaStkPush()` from `api/src/ncba-client.ts` are reused directly.

---

## Item 2 — Premium Supplier Visibility

### Decision rationale

The existing `MarketplaceProfile` has a `premiumUntil DateTime?` field described in the design docs but not yet wired to any matching algorithm or billing. This item builds the full featured-listing system on top of that existing field — adding a proper `FeaturedListing` model for auditability (a supplier may have multiple listing periods) and wiring it to the match results boost.

**Complexity: M**

---

### 2.1 New Model — `FeaturedListing`

```prisma
// Migration: 20261203110000_add_featured_listing

model FeaturedListing {
  id             String   @id @default(cuid())
  organisationId String
  organisation   Organisation @relation(fields: [organisationId], references: [id], onDelete: Cascade)
  category       String?  // null = all categories
  startDate      DateTime @default(now())
  endDate        DateTime
  priority       Int      @default(10)  // higher = more boosted in results; range 1–100
  active         Boolean  @default(true)
  grantedBy      String   // superadmin userId who created this listing
  grantedAt      DateTime @default(now())
  revokedAt      DateTime?
  revokedBy      String?
  revokeReason   String?
  // Payment reference (for paid listings managed by superadmin)
  paymentRef     String?
  monthlyFeeKes  Decimal? @db.Decimal(14, 2)
  createdAt      DateTime @default(now())
  updatedAt      DateTime @updatedAt

  @@index([organisationId, active, endDate])
  @@index([category, active, endDate, priority])
}
```

**Migration filename:** `20261203110000_add_featured_listing`

The existing `MarketplaceProfile.premiumUntil` field continues to be used as a quick lookup for "is this supplier currently featured?" — the `FeaturedListing` rows are the full audit record.

---

### 2.2 Match Algorithm Change

The current matching logic is in the route handler for `GET /api/marketplace/rfqs/:id/matches` (Phase 2.3). The boost is applied after eligibility filtering:

```typescript
// In api/src/index.ts, within GET /api/marketplace/rfqs/:id/matches

// After eligibility filtering, load active featured listings
const now = new Date()
const featured = await prisma.featuredListing.findMany({
  where: {
    active: true,
    endDate: { gte: now },
    revokedAt: null,
    OR: [{ category: rfq.category }, { category: null }],
  },
  select: { organisationId: true, priority: true },
})
const featuredMap = new Map(featured.map(f => [f.organisationId, f.priority]))

// Compose final score = baseScore + featuredBoost
const scored = eligibleProfiles.map(profile => ({
  ...profile,
  score: computeBaseScore(profile) + (featuredMap.get(profile.organisationId) ?? 0),
  featured: featuredMap.has(profile.organisationId),
}))

scored.sort((a, b) => b.score - a.score)
```

`computeBaseScore()` is the existing ranking logic (response history, selection history, verification recency from Stage 13 §9). The featured boost is additive on top — a supplier with priority=10 gets 10 added to their base score. Priority range is 1–100; a typical non-featured supplier scores 0–50 on base signals, so priority=10 is a moderate boost and priority=50 is prominent.

---

### 2.3 API Endpoints

| Method | Path | Auth | Body | Response |
|---|---|---|---|---|
| `GET` | `/api/superadmin/marketplace/featured-listings` | `requireSuperadmin` | — | Paginated list |
| `POST` | `/api/superadmin/marketplace/featured-listings` | `requireSuperadmin` | `{ organisationId, category?, startDate, endDate, priority, monthlyFeeKes?, paymentRef? }` | Created listing |
| `DELETE` | `/api/superadmin/marketplace/featured-listings/:id` | `requireSuperadmin` | `{ revokeReason }` | Sets `revokedAt`, `active=false`; updates `MarketplaceProfile.premiumUntil=null` if no other active listing |
| `PUT` | `/api/superadmin/marketplace/featured-listings/:id` | `requireSuperadmin` | `{ priority?, endDate?, monthlyFeeKes? }` | Updated listing |

**No self-serve endpoint for featured listings.** Pricing and grant are managed entirely by superadmin (manual invoice process).

**Side effect on grant:** When a listing is created, `MarketplaceProfile.premiumUntil` is set to `endDate`. When revoked, it is cleared if no other active listing exists.

---

### 2.4 Frontend Components

| Component | File | Shows |
|---|---|---|
| `FeaturedBadge` | `web/src/marketplace/FeaturedBadge.tsx` | Gold "Featured" badge — rendered on supplier cards in match results when `profile.featured === true`. |
| `MatchResultCard` | `web/src/marketplace/MatchResultCard.tsx` | Existing supplier card in match results. Add `FeaturedBadge` and sort featured suppliers to the top of the visible list. |
| `SuperadminFeaturedListings` | `web/src/admin/SuperadminFeaturedListings.tsx` | Table of all active/expired listings; create listing form (org picker, category, date range, priority, fee); revoke button. |

---

### 2.5 Tests Required

```
api/tests/featured-listing.test.ts
```

1. **Boost test:** Two eligible suppliers; one has an active `FeaturedListing` with priority=20; verify it appears first in `GET /api/marketplace/rfqs/:id/matches` response.
2. **Expired listing test:** `FeaturedListing.endDate` is yesterday; verify supplier's `featured` flag is `false` and boost is not applied.
3. **Category scoping test:** Listing with `category = 'printing'` does not boost supplier for an RFQ with `category = 'signage'`.
4. **Revoke test:** `DELETE /api/superadmin/marketplace/featured-listings/:id` sets `revokedAt` and clears `MarketplaceProfile.premiumUntil`.
5. **Badge test (frontend):** Match results response with `featured: true` renders `FeaturedBadge` on the supplier card.

---

### 2.6 Dependencies

- Phase 2.3 (`GET /api/marketplace/rfqs/:id/matches` route) must exist.
- Phase 2.1 (`MarketplaceProfile` model) must exist.

---

## Item 3 — Qualified Leads / Credit System

### Decision rationale

Credits are the pay-per-invitation model for suppliers who want more than their monthly free allowance without committing to a full PRO subscription. The deduction trigger is **accepted invitation** (not sent), because the supplier gets value only when they receive the RFQ details to respond to. Refunds on cancelled RFQs prevent suppliers from losing credits when the buyer cancels before proposals close.

**Complexity: L**

---

### 3.1 New Models — `LeadCredit` and `LeadCreditTransaction`

```prisma
// Migration: 20261203120000_add_lead_credits

model LeadCredit {
  id             String       @id @default(cuid())
  organisationId String       @unique
  organisation   Organisation @relation(fields: [organisationId], references: [id], onDelete: Cascade)
  balance        Int          @default(0)   // number of credits available
  createdAt      DateTime     @default(now())
  updatedAt      DateTime     @updatedAt

  transactions   LeadCreditTransaction[]
}

model LeadCreditTransaction {
  id             String     @id @default(cuid())
  organisationId String
  organisation   Organisation @relation(fields: [organisationId], references: [id], onDelete: Cascade)
  leadCreditId   String
  leadCredit     LeadCredit @relation(fields: [leadCreditId], references: [id], onDelete: Cascade)
  type           String     // PURCHASE | DEDUCTION | REFUND | ADJUSTMENT
  amount         Int        // positive = added, negative = deducted
  description    String
  // Reference to what triggered this transaction
  invitationId   String?    // for DEDUCTION and REFUND types
  rfqId          String?    // for REFUND (RFQ cancelled)
  billingRef     String?    // for PURCHASE — idempotencyKey from SupplierBillingPayment
  actorId        String?    // for ADJUSTMENT — superadmin userId
  createdAt      DateTime   @default(now())

  @@index([organisationId, createdAt])
  @@index([leadCreditId, createdAt])
  @@index([type, createdAt])
}
```

**Migration filename:** `20261203120000_add_lead_credits`

---

### 3.2 Credit Packs (Configurable)

Store pack definitions in a new singleton-style table so superadmin can adjust pricing without a redeploy:

```prisma
// In the same migration 20261203120000_add_lead_credits

model LeadCreditPack {
  id          String   @id @default(cuid())
  credits     Int      // e.g., 10
  priceKes    Decimal  @db.Decimal(14, 2)  // e.g., 3000.00 (KES 300/credit at 10-pack)
  active      Boolean  @default(true)
  sortOrder   Int      @default(0)
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt
}
```

**Initial seed data (insert in migration SQL):**

| Credits | Price (KES) | Per-credit cost |
|---|---|---|
| 5 | 1,750 | 350 |
| 10 | 3,000 | 300 |
| 25 | 6,250 | 250 |

---

### 3.3 Gate and Deduction Logic

Applied in the **invitation acceptance handler** (`POST /api/marketplace/invitations/:id/accept`) — same location as the `SupplierSubscription` gate from Item 1.

Full gate sequence (runs in a Prisma transaction to prevent race conditions):

```
Transaction begin
  1. Load SupplierSubscription (or FREE defaults).
  2. Load invitationsUsedThisMonth; compare to freeInvitationsPerMonth.
  3. If under free limit:
     - Increment SupplierSubscription.invitationsUsedThisMonth.
     - Accept invitation (update RFQInvitation.status = ACCEPTED).
     - Write MarketplaceAudit INVITATION_ACCEPTED.
  4. Else (over free limit):
     - Load LeadCredit.balance for this org.
     - If balance < 1:
       → ROLLBACK; return 402 { code: 'INSUFFICIENT_LEAD_CREDITS', message: 'You have no credits. Purchase a credit pack to accept more invitations this month.' }
     - Deduct 1 credit: UPDATE LeadCredit SET balance = balance - 1.
     - INSERT LeadCreditTransaction { type: 'DEDUCTION', amount: -1, invitationId, description: 'Invitation accepted: RFQ #{rfq.title}' }.
     - Accept invitation.
     - Write MarketplaceAudit INVITATION_ACCEPTED.
Transaction commit
```

---

### 3.4 Refund Rule

Applied in `POST /api/marketplace/rfqs/:id/cancel` (buyer cancels RFQ before proposals close):

```
1. For each ACCEPTED RFQInvitation on this RFQ:
   a. Find LeadCreditTransaction where invitationId = invitation.id AND type = 'DEDUCTION'.
   b. If found: INSERT LeadCreditTransaction { type: 'REFUND', amount: +1, invitationId, rfqId, description: 'RFQ cancelled before proposals closed: refund for #{invitation.id}' }.
   c. UPDATE LeadCredit SET balance = balance + 1.
2. This runs in a Prisma transaction with the RFQ status update.
```

Refunds are only issued if the cancellation occurs **before** `RFQ.status` reaches `AWARDED` or `CLOSED` with proposals submitted.

---

### 3.5 Purchase Flow

```
POST /api/marketplace/supplier/credits/pay
  Body: { packId: string, phone: string }
  Auth: requireAuth (supplier user)

1. Load LeadCreditPack where id = packId AND active = true.
2. Validate phone via normalizeKenyanPhone().
3. Generate idempotencyKey = `CREDIT-${organisationId}-${packId}-${Date.now()}`.
4. Call initiateNcbaStkPush({ amount: pack.priceKes, phone, idempotencyKey, description: `${pack.credits} lead credits` }).
5. Store a pending SupplierBillingPayment record (same model as Item 1).
6. Return { ok: true, paymentId }.

On NCBA callback (same webhook, discriminated by idempotencyKey prefix CREDIT-):
1. Confirm payment.
2. Upsert LeadCredit record (create if not exists).
3. UPDATE LeadCredit SET balance = balance + pack.credits.
4. INSERT LeadCreditTransaction { type: 'PURCHASE', amount: pack.credits, billingRef: idempotencyKey }.
5. Update SupplierBillingPayment.status = COMPLETED, paidAt = now().
```

---

### 3.6 API Endpoints

| Method | Path | Auth | Body | Response |
|---|---|---|---|---|
| `GET` | `/api/marketplace/supplier/credits` | `requireAuth` | — | `{ balance, transactions[] }` |
| `GET` | `/api/marketplace/supplier/credits/packs` | `requireAuth` | — | List of active `LeadCreditPack` rows |
| `POST` | `/api/marketplace/supplier/credits/pay` | `requireAuth` | `{ packId, phone }` | `{ ok, paymentId }` |
| `GET` | `/api/marketplace/supplier/credits/payments/:id` | `requireAuth` | — | Payment status |
| `GET` | `/api/superadmin/marketplace/credits` | `requireSuperadmin` | — | All orgs with balances (paginated) |
| `POST` | `/api/superadmin/marketplace/credits/:orgId/adjust` | `requireSuperadmin` | `{ amount: number, reason: string }` | Updated balance |
| `GET` | `/api/superadmin/marketplace/credit-packs` | `requireSuperadmin` | — | All packs |
| `PUT` | `/api/superadmin/marketplace/credit-packs/:id` | `requireSuperadmin` | `{ priceKes?, active?, credits? }` | Updated pack |
| `POST` | `/api/superadmin/marketplace/credit-packs` | `requireSuperadmin` | `{ credits, priceKes }` | New pack |

---

### 3.7 Frontend Components

| Component | File | Shows |
|---|---|---|
| `CreditBalanceWidget` | `web/src/marketplace/CreditBalanceWidget.tsx` | Current credit balance (integer), "Buy Credits" button — displayed in supplier dashboard header. |
| `CreditPurchaseModal` | `web/src/marketplace/CreditPurchaseModal.tsx` | Pack selector cards (5/10/25 credits with prices), phone input, pay button, polling confirmation. |
| `CreditTransactionHistory` | `web/src/marketplace/CreditTransactionHistory.tsx` | Table of PURCHASE/DEDUCTION/REFUND transactions with dates, amounts, and descriptions. |
| `SuperadminCreditManager` | `web/src/admin/SuperadminCreditManager.tsx` | Table of all supplier balances; manual adjustment form (amount + reason); pack pricing editor. |

---

### 3.8 Tests Required

```
api/tests/lead-credits.test.ts
```

1. **Deduction on accept:** Supplier with balance=3 accepts invitation over free limit; balance becomes 2; `LeadCreditTransaction` row `type=DEDUCTION` exists.
2. **Insufficient credits:** Supplier with balance=0, invitations used = free limit; accept returns 402 `INSUFFICIENT_LEAD_CREDITS`.
3. **Refund on RFQ cancel:** Supplier had credit deducted; buyer cancels RFQ; balance restored to 3; `LeadCreditTransaction` row `type=REFUND` exists.
4. **No refund after award:** RFQ status is AWARDED before cancel; refund not issued (guard clause test).
5. **Purchase flow (mocked NCBA):** `POST .../credits/pay` creates pending `SupplierBillingPayment`; callback handler upserts `LeadCredit` and writes `PURCHASE` transaction.
6. **Superadmin adjustment:** `POST /api/superadmin/marketplace/credits/:orgId/adjust` with `amount=5` increments balance by 5; `LeadCreditTransaction` type=ADJUSTMENT written.
7. **Race condition safety:** Two simultaneous accept requests; only one deduction occurs (Prisma transaction test with serialisable isolation).

---

### 3.9 Dependencies

- Item 1 (SupplierSubscription, invitation gate logic) — credit deduction is part of the same gate flow.
- Phase 2.3 (RFQInvitation accept route) — deduction hook goes here.
- Phase 2.2 (RFQ cancel route) — refund hook goes here.
- Phase 0.3 (NCBA configured).

---

## Item 4 — Transaction Fee Model (Optional / Configurable)

### Decision rationale

PO-7 is now decided as "implement as OPTIONAL/configurable". The key constraint from the master plan and legal notes: **iQuote must NOT hold supplier funds**. The fee is invoiced to the **buyer**, not deducted from supplier payment flows. It is a platform service fee — like a SaaS invoice — not an escrow or payment custody. The fee starts at 0% until a business decision activates it.

**Complexity: M**

---

### 4.1 New Model — `PlatformFee`

```prisma
// Migration: 20261203130000_add_platform_fee

model PlatformFee {
  id              String        @id @default(cuid())
  purchaseOrderId String        @unique   // one fee record per PO
  purchaseOrder   PurchaseOrder @relation(fields: [purchaseOrderId], references: [id], onDelete: Cascade)
  organisationId  String        // buyer org (payer of the fee)
  feePercent      Decimal       @db.Decimal(5, 4)   // e.g., 0.0150 = 1.5%
  feeAmount       Decimal       @db.Decimal(14, 2)  // feePercent * PO.total, rounded to 2dp
  currency        String        @default("KES")
  status          String        @default("PENDING")  // PENDING | INVOICED | PAID | WAIVED
  invoicedAt      DateTime?
  paidAt          DateTime?
  waivedAt        DateTime?
  waivedBy        String?       // superadmin userId
  waivedReason    String?
  createdAt       DateTime      @default(now())
  updatedAt       DateTime      @updatedAt

  @@index([organisationId, status])
  @@index([status, createdAt])
}
```

**Migration filename:** `20261203130000_add_platform_fee`

---

### 4.2 Platform Config — Fee Percentage

Add a row to the existing `PlatformNcbaConfig`-style pattern. Use a new `PlatformConfig` model (generic key-value for platform-level settings):

```prisma
// In the same migration 20261203130000_add_platform_fee

model PlatformConfig {
  key        String   @id    // e.g., 'transaction_fee_percent'
  value      String          // stored as string; parsed to Decimal at application level
  updatedBy  String?
  updatedAt  DateTime @updatedAt
}
```

**Initial seed row** (inserted in migration SQL):

```sql
INSERT INTO "PlatformConfig" (key, value, "updatedAt") VALUES ('transaction_fee_percent', '0.0000', NOW());
```

This means the fee is **off by default**. The superadmin sets it to e.g. `'0.0150'` when the business is ready.

---

### 4.3 Fee Calculation at Award Time

Applied in the PO issuance handler (`POST /api/marketplace/rfqs/:id/award` or the route that sets `PurchaseOrder.status = ISSUED`):

```
1. Load PlatformConfig where key = 'transaction_fee_percent'.
2. Parse value as Decimal. If 0.0000, skip fee creation entirely (no PlatformFee row).
3. If feePercent > 0:
   - feeAmount = roundMoney(PO.total * feePercent)
   - INSERT PlatformFee { purchaseOrderId, organisationId: po.organisationId, feePercent, feeAmount, currency: po.currency, status: 'PENDING' }
```

The `roundMoney()` function is from the existing codebase (confirmed in `api/src/index.ts` financial calculations pattern).

---

### 4.4 API Endpoints

| Method | Path | Auth | Body | Response |
|---|---|---|---|---|
| `GET` | `/api/marketplace/rfqs/:id/purchase-orders/:poId/fee` | `requireAuth` (buyer) | — | `{ feePercent, feeAmount, currency, status }` or `null` if no fee |
| `GET` | `/api/superadmin/marketplace/fees` | `requireSuperadmin` | — | Paginated list of all `PlatformFee` rows |
| `POST` | `/api/superadmin/marketplace/fees/:id/waive` | `requireSuperadmin` | `{ reason: string }` | Updated fee (status=WAIVED) |
| `GET` | `/api/superadmin/platform-config` | `requireSuperadmin` | — | All `PlatformConfig` rows |
| `PUT` | `/api/superadmin/platform-config/:key` | `requireSuperadmin` | `{ value: string }` | Updated config row |

The buyer never pays the fee through iQuote's payment system. The fee is informational: it shows the buyer what iQuote will invoice them. Actual collection is an offline invoice (Resend email) until a future billing feature is built.

---

### 4.5 Frontend Components

| Component | File | Shows |
|---|---|---|
| `POFeeDisclosure` | `web/src/marketplace/POFeeDisclosure.tsx` | On PO detail page: shows "Platform fee: KES X.XX (Y%)" when feePercent > 0. Hidden when fee is 0 or waived. The disclosure states: "iQuote charges a platform service fee on awarded orders." |
| `SuperadminFeeManager` | `web/src/admin/SuperadminFeeManager.tsx` | Table of all fees by status; waive button with reason input; link to PO detail. |
| `SuperadminPlatformConfig` | `web/src/admin/SuperadminPlatformConfig.tsx` | Key-value editor for `PlatformConfig`; confirms before changing `transaction_fee_percent` from 0. |

---

### 4.6 Tests Required

```
api/tests/platform-fee.test.ts
```

1. **Fee off by default:** PO issued with `transaction_fee_percent = '0.0000'`; no `PlatformFee` row created.
2. **Fee calculation:** `transaction_fee_percent = '0.0150'`; PO total = 100,000 KES; fee = 1,500.00 KES; `PlatformFee` row created with `status=PENDING`.
3. **Rounding test:** PO total = 33,333.33 KES; fee% = 1.5%; `feeAmount = roundMoney(500.00)` (verify exact rounding).
4. **Waive test:** `POST /api/superadmin/marketplace/fees/:id/waive` sets `status=WAIVED`, `waivedAt`, `waivedBy`, `waivedReason`.
5. **Buyer visibility:** Buyer calls `GET .../fee`; sees `{ feeAmount: 1500, feePercent: 0.015, status: 'PENDING' }`.
6. **Non-buyer blocked:** Supplier calling the buyer fee endpoint returns 403.

---

### 4.7 Dependencies

- Phase 2.6 (PurchaseOrder model and issuance flow).
- No NCBA dependency — fees are informational invoices, not STK Push payments at this stage.

---

## Item 5 — Enterprise Procurement Plans

### Decision rationale

Institutional buyers (schools, NGOs, hospitals, government agencies) need unlimited RFQ capacity, a dedicated account manager contact, and optionally a supplier pool scoped to pre-vetted vendors. This is built as `EnterpriseAccount` linked to an existing `Organisation` — not a new org type — because institutional orgs already exist as `Organisation.type = 'INSTITUTIONAL'` per the database design doc. The Phase 3 `InstitutionProfile` is a future concept; `EnterpriseAccount` stands alone and integrates with it when it arrives.

Annual contracts are priced offline and activated by superadmin. No self-serve payment flow for enterprise.

**Complexity: L**

---

### 5.1 New Model — `EnterpriseAccount`

```prisma
// Migration: 20261203140000_add_enterprise_account

model EnterpriseAccount {
  id                    String       @id @default(cuid())
  organisationId        String       @unique
  organisation          Organisation @relation(fields: [organisationId], references: [id], onDelete: Cascade)
  accountManager        String       // name of iQuote account manager
  accountManagerEmail   String       // iQuote staff email for direct contact
  accountManagerPhone   String?
  contractStart         DateTime
  contractEnd           DateTime
  // Entitlements
  monthlyRFQLimit       Int          @default(0)   // 0 = unlimited
  dedicatedSupplierPool Json         @default("[]") // string[] of supplierOrgId (MarketplaceProfile.organisationId)
  priorityMatching      Boolean      @default(true)
  // Status
  status                String       @default("ACTIVE")  // ACTIVE | SUSPENDED | EXPIRED
  suspendedAt           DateTime?
  suspendedReason       String?
  // Audit
  createdBy             String       // superadmin userId
  createdAt             DateTime     @default(now())
  updatedAt             DateTime     @updatedAt

  @@index([status, contractEnd])
  @@index([organisationId, status])
}
```

**Migration filename:** `20261203140000_add_enterprise_account`

---

### 5.2 Gate Logic

Applied in `POST /api/marketplace/rfqs` (RFQ creation):

```
1. Load EnterpriseAccount for req.organisationId (may not exist).
2. If exists AND status = ACTIVE AND contractEnd >= now():
   - If monthlyRFQLimit = 0: no quota check (unlimited).
   - If monthlyRFQLimit > 0: apply quota (same quotaState() pattern as quotesPerMonth in plans.ts).
   - Set rfq.priorityMatching = enterpriseAccount.priorityMatching.
3. Else: apply normal buyer entitlements (Growth/Team plan required for marketplace buyer).
```

**Priority supplier matching:** When `EnterpriseAccount.dedicatedSupplierPool` is non-empty, the match algorithm for `GET /api/marketplace/rfqs/:id/matches` prioritises suppliers in the pool:

```typescript
// If enterprise account has a dedicatedSupplierPool:
const poolSet = new Set(enterpriseAccount.dedicatedSupplierPool as string[])
// Pool members get a +50 priority boost applied before featured listing boost
const poolBoost = poolSet.has(profile.organisationId) ? 50 : 0
```

---

### 5.3 API Endpoints

| Method | Path | Auth | Body | Response |
|---|---|---|---|---|
| `GET` | `/api/marketplace/enterprise` | `requireAuth` | — | Enterprise account for current org (if any), including account manager contact details |
| `GET` | `/api/superadmin/marketplace/enterprise-accounts` | `requireSuperadmin` | — | Paginated list of all enterprise accounts |
| `POST` | `/api/superadmin/marketplace/enterprise-accounts` | `requireSuperadmin` | `{ organisationId, accountManager, accountManagerEmail, accountManagerPhone?, contractStart, contractEnd, monthlyRFQLimit, dedicatedSupplierPool?, priorityMatching? }` | Created `EnterpriseAccount` |
| `PUT` | `/api/superadmin/marketplace/enterprise-accounts/:id` | `requireSuperadmin` | `{ accountManager?, accountManagerEmail?, contractEnd?, monthlyRFQLimit?, dedicatedSupplierPool?, status? }` | Updated account |
| `POST` | `/api/superadmin/marketplace/enterprise-accounts/:id/suspend` | `requireSuperadmin` | `{ reason: string }` | Suspended account |
| `POST` | `/api/superadmin/marketplace/enterprise-accounts/:id/restore` | `requireSuperadmin` | — | Restored to ACTIVE |

---

### 5.4 Integration with Phase 3 `InstitutionProfile`

The database design doc lists `InstitutionProfile` as a Phase 4 concept (`Organisation.type = 'INSTITUTIONAL'`). When `InstitutionProfile` arrives:

- `EnterpriseAccount` gains an optional FK `institutionProfileId String?` → `InstitutionProfile`.
- The `EnterpriseAccount` onboarding form gains a "Link to institution profile" step.
- For now, `EnterpriseAccount` stands alone linked to `Organisation` directly.

This is an **additive FK** in a future migration — no changes needed in the Phase 4 migration.

---

### 5.5 Frontend Components

| Component | File | Shows |
|---|---|---|
| `EnterpriseAccountBanner` | `web/src/marketplace/EnterpriseAccountBanner.tsx` | Shown at top of marketplace dashboard if org has an active enterprise account: "Enterprise Account — Account Manager: [name], [email], [phone]". |
| `EnterpriseRFQLimitWidget` | `web/src/marketplace/EnterpriseRFQLimitWidget.tsx` | Shows "X RFQs remaining this month" if `monthlyRFQLimit > 0`; "Unlimited RFQs" if 0. |
| `SuperadminEnterpriseAccounts` | `web/src/admin/SuperadminEnterpriseAccounts.tsx` | Table of all enterprise accounts with contract dates, status, account manager; create/edit form; suspend/restore buttons; dedicated supplier pool editor (org search + add). |

---

### 5.6 Tests Required

```
api/tests/enterprise-account.test.ts
```

1. **Unlimited RFQs:** Enterprise account with `monthlyRFQLimit = 0`; create 100 RFQs; no 403.
2. **Limited quota enforced:** `monthlyRFQLimit = 5`; sixth RFQ returns 403 `PLAN_LIMIT_REACHED`.
3. **Expired contract:** `contractEnd` = yesterday; enterprise gate falls through to standard buyer entitlement check.
4. **Priority pool boost:** Enterprise account with `dedicatedSupplierPool = ['org-abc']`; `org-abc` appears first in match results even with lower base score.
5. **Non-enterprise buyer:** Org with no `EnterpriseAccount`; standard Growth plan quota applies.
6. **Superadmin onboarding:** `POST /api/superadmin/marketplace/enterprise-accounts` creates account; `GET /api/marketplace/enterprise` returns it.
7. **Suspend/restore:** Suspended account; enterprise gate reverts to standard entitlements.

---

### 5.7 Dependencies

- Phase 2.1 (MarketplaceProfile, buyer registration) must exist.
- Phase 2.2 (`POST /api/marketplace/rfqs`) must exist — the gate hooks here.
- Phase 2.3 (`GET /api/marketplace/rfqs/:id/matches`) — dedicated pool boost hooks here.

---

## Migration Order Summary

All migrations are additive (new tables, new nullable columns). No existing tables are modified. Each migration must be applied in this exact order.

| # | Filename | Timestamp | Contents |
|---|---|---|---|
| 1 | `20261203100000_add_supplier_subscription` | 20261203100000 | `SupplierSubscription`, `SupplierBillingPayment` |
| 2 | `20261203110000_add_featured_listing` | 20261203110000 | `FeaturedListing` |
| 3 | `20261203120000_add_lead_credits` | 20261203120000 | `LeadCredit`, `LeadCreditTransaction`, `LeadCreditPack` + seed data |
| 4 | `20261203130000_add_platform_fee` | 20261203130000 | `PlatformFee`, `PlatformConfig` + seed row |
| 5 | `20261203140000_add_enterprise_account` | 20261203140000 | `EnterpriseAccount` |

Each migration requires:
1. `prisma migrate dev --name <migration_name>` locally.
2. Review generated SQL.
3. Test against scratch database (see Phase 0.1 procedure in `MEMORY.md`).
4. `prisma migrate deploy` to production.
5. `prisma db push` against production is **permanently prohibited**.

---

## Schema Additions to `api/src/plans.ts`

Add the following **alongside** (not replacing) the existing exports:

- `SUPPLIER_PLAN_NAMES`, `SupplierPlanName` type
- `SupplierEntitlements` type
- `SUPPLIER_PLAN_ENTITLEMENTS` constant
- `SUPPLIER_PLAN_PRICES_KES` constant
- `supplierEntitlementsFor()` function

Do not modify `PLAN_ENTITLEMENTS`, `PLAN_NAMES`, `Entitlements`, `entitlementsFor()`, or any other existing export.

---

## `Organisation` Relations to Add (additive)

The `Organisation` model needs new `@relation` entries for the new models. These are added in the respective migrations as part of the new model definitions — no separate migration needed. The Prisma schema additions:

```prisma
// In Organisation model (additive — no SQL column change, only Prisma relation metadata)
  supplierSubscription  SupplierSubscription?
  featuredListings      FeaturedListing[]
  leadCredit            LeadCredit?
  leadCreditTransactions LeadCreditTransaction[]
  enterpriseAccount     EnterpriseAccount?
  platformFees          PlatformFee[]
  supplierBillingPayments SupplierBillingPayment[]
```

---

## Complexity Estimates

| Item | Estimate | Rationale |
|---|---|---|
| 1 — Supplier Subscription Tiers | **L** | New billing product, 2 models, STK push integration, superadmin CRUD, 6 frontend components |
| 2 — Premium Supplier Visibility | **M** | 1 model, algorithm change to existing route, 2 frontend components |
| 3 — Qualified Lead / Credit System | **L** | 3 models, transactional deduction logic, refund logic, STK push, 4 frontend components |
| 4 — Transaction Fee Model | **M** | 2 models (PlatformFee, PlatformConfig), hook into PO issuance, 3 frontend components |
| 5 — Enterprise Procurement Plans | **L** | 1 model, quota gate, pool boost algorithm, superadmin onboarding, 3 frontend components |

---

## Cross-Item Dependencies

```
Phase 2.1 (MarketplaceProfile) ← Items 1, 2, 3, 5
Phase 2.2 (RFQ, POST /api/marketplace/rfqs) ← Item 5
Phase 2.3 (RFQInvitation, accept route) ← Items 1, 3
Phase 2.6 (PurchaseOrder, issuance route) ← Item 4
Phase 0.3 (NCBA configured) ← Items 1, 3
```

Items 2, 4, and 5 do not depend on each other and can be implemented in any order after their Phase 2 prerequisites exist. Item 3 depends on Item 1 (the invitation gate from Item 1 must exist for Item 3 to hook into it).

---

## Open Questions for Product Owner

| # | Question | Affects |
|---|---|---|
| Q1 | What is the monthly fee for a PRO supplier subscription? The plan uses KES 2,500 from master plan Phase 3.1 — confirm or override. | Item 1 `SUPPLIER_PLAN_PRICES_KES` |
| Q2 | What is the monthly fee for a featured listing? Currently managed offline by superadmin. Confirm whether a self-serve purchase flow is needed in Phase 4 or deferred. | Item 2 |
| Q3 | Credit pack prices (350/300/250 KES per credit at 5/10/25 packs). Confirm or override before seed data is inserted in migration. | Item 3 |
| Q4 | What is the target platform fee percentage when activated? The plan starts at 0% — confirm the activation threshold and go-live decision process. | Item 4 |
| Q5 | Enterprise contract pricing. The plan says "annual contract, invoiced offline" — confirm whether a standard annual price exists or is fully negotiated per account. | Item 5 |
| Q6 | Phase 3 `InstitutionProfile` model: when is it planned? Needed only to wire the optional FK from `EnterpriseAccount`. Not blocking Phase 4. | Item 5 |
