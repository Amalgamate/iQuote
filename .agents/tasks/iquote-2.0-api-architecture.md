# iQuote 2.0 — API Architecture

> **Status:** Planning document. No code has been changed.
> **Source:** `api/src/index.ts` (~6,955 lines), `api/src/plans.ts`, `api/src/ai-quote.ts`, `api/src/feature-flags.ts`, all audit reports.

---

## Current State

The entire API lives in a single Express file `api/src/index.ts` (~6,955 lines). This is the primary maintainability risk in the codebase: merge conflicts are frequent, TypeScript compilation is slow, and test isolation across feature areas is impossible without loading all 6,955 lines per test file.

**Proposed change:** Extract route groups into separate Express Router files. The main `index.ts` becomes an application bootstrap (middleware registration, router mounting, server start). Each route module is independently testable.

---

## Proposed Module Structure

```
api/src/
├── index.ts                  # App bootstrap: middleware, mount routers, start server
├── middleware.ts             # requireAuth, requireTeamRole, requireSuperadmin, publicRateLimit
├── plans.ts                  # (exists) Plan entitlements — unchanged
├── ai-quote.ts               # (exists) AI tool schema + validator — unchanged
├── feature-flags.ts          # (exists) Document design flags — unchanged
├── document-design.ts        # (exists) Document design logic — unchanged
├── industry-packs.ts         # Modified to read from DB (Phase 1.5); retain as reader
├── logger.ts                 # (exists) Structured logging — unchanged
├── ncba-client.ts            # (exists) NCBA STK subscription billing — unchanged
├── customer-mpesa.ts         # (exists) NCBA STK invoice collection — unchanged
├── pdf-service.tsx           # (exists) Server-side PDF rendering — unchanged
├── ocr-service.ts            # NEW (Phase 1.3): OCR provider abstraction
├── document-intake.ts        # NEW (Phase 1.3): Document upload pipeline
│
├── routes/
│   ├── auth.ts               # POST /api/auth/*, GET /api/auth/me, POST /api/auth/switch-org (Phase 0.4)
│   ├── business.ts           # GET/POST /api/business/*, settings/*
│   ├── customers.ts          # /api/customers
│   ├── service-items.ts      # /api/service-items
│   ├── quote-templates.ts    # /api/quote-templates
│   ├── quotes.ts             # /api/quotes (all quote routes)
│   ├── public.ts             # /api/public/* (unauthenticated)
│   ├── jobs.ts               # /api/jobs
│   ├── invoices.ts           # /api/invoices
│   ├── payments.ts           # /api/payments, /api/webhooks/*
│   ├── notifications.ts      # /api/notifications, /api/product-updates
│   ├── reports.ts            # /api/reports
│   ├── team.ts               # /api/team
│   ├── billing.ts            # /api/billing
│   ├── suppliers.ts          # /api/suppliers (Phase 1.4 — new)
│   ├── ai.ts                 # /api/quotes/ai-draft, /api/quotes/document-draft (Phase 1.2–1.3)
│   ├── marketplace/
│   │   ├── profile.ts        # /api/marketplace/profile (Phase 2.1)
│   │   ├── rfqs.ts           # /api/marketplace/rfqs (Phase 2.2)
│   │   ├── invitations.ts    # /api/marketplace/invitations (Phase 2.3)
│   │   ├── proposals.ts      # /api/marketplace/proposals (Phase 2.4)
│   │   └── purchase-orders.ts # /api/marketplace/purchase-orders (Phase 2.6)
│   ├── procurement/
│   │   ├── requisitions.ts   # /api/procurement/requisitions (Phase 4.2)
│   │   └── budgets.ts        # /api/procurement/budgets (Phase 4.3)
│   └── superadmin/
│       ├── workspaces.ts
│       ├── users.ts
│       ├── billing.ts
│       ├── operations.ts
│       └── marketplace.ts    # /api/superadmin/marketplace/* (Phase 2)
│
└── tests/                    # (existing; now per-route-module)
```

---

## Existing Endpoints — Disposition

### Endpoints to Retain (no changes)

| Method | Path | Module | Notes |
|---|---|---|---|
| GET | `/health` | index.ts | Keep in bootstrap |
| GET | `/api/ping` | index.ts | Keep in bootstrap |
| GET | `/api/version` | index.ts | Keep in bootstrap |
| GET | `/api/app` | business.ts | Returns user + org profile |
| GET | `/api/tenant/current` | business.ts | Subdomain routing |
| POST | `/api/auth/verification/send` | auth.ts | — |
| POST | `/api/auth/verification/verify` | auth.ts | — |
| POST | `/api/auth/login` | auth.ts | — |
| POST | `/api/auth/superadmin-mfa/verify` | auth.ts | — |
| POST | `/api/auth/logout` | auth.ts | — |
| GET | `/api/auth/me` | auth.ts | — |
| GET | `/api/business/me` | business.ts | — |
| POST | `/api/business/setup` | business.ts | — |
| POST | `/api/settings/logo` | business.ts | — |
| DELETE | `/api/settings/logo` | business.ts | — |
| GET/PUT | `/api/settings/email` | business.ts | — |
| POST | `/api/settings/email/domain` | business.ts | — |
| POST | `/api/settings/email/domain/check` | business.ts | — |
| GET/PUT/POST/POST | `/api/settings/document-design` | business.ts | — |
| GET | `/api/billing/status` | billing.ts | — |
| POST | `/api/billing/stk` | billing.ts | — |
| GET | `/api/billing/payments/:id` | billing.ts | — |
| GET | `/api/public/plans` | public.ts | — |
| All customer routes | customers.ts | — |
| All service-item routes | service-items.ts | — |
| All quote-template routes | quote-templates.ts | — |
| All quote routes | quotes.ts | — |
| All public quote routes | public.ts | — |
| All job routes | jobs.ts | — |
| All public job routes | public.ts | — |
| All invoice routes | invoices.ts | — |
| All payment routes | payments.ts | — |
| All notification routes | notifications.ts | — |
| GET | `/api/reports` | reports.ts | Add pagination (see extend) |
| All team routes | team.ts | — |
| GET/POST | `/api/export/workspace.json` | business.ts | — |
| POST | `/api/webhooks/resend` | payments.ts | — |
| POST | `/api/webhooks/ncba/customer-payment` | payments.ts | — |
| All superadmin routes | superadmin/*.ts | — |

### Endpoints to Extend

| Method | Path | Extension | Reason |
|---|---|---|---|
| POST | `/api/auth/register` | Add `type` parameter (PERSONAL, BUSINESS) | Support individual buyers (Phase 0.4) |
| GET | `/api/reports` | Add `?range=` and pagination | Unbounded `findMany` is a perf risk |
| POST | `/api/quotes` | Add `rfqProposalId?` parameter | Marketplace proposal → quote conversion |
| GET | `/api/billing/status` | Return marketplace entitlements + AI draft count | Phase 1.2 / Phase 2 |
| GET | `/api/team` | Read from `OrganisationMembership` | Phase 0.4 |
| POST | `/api/team/invitations` | Write `OrganisationMembership` on accept | Phase 0.4 |
| All team routes | team.ts | Migrate from `User.teamRole` to `OrganisationMembership.role` | Phase 0.4 |

### Endpoints to Replace

| Old | New | Reason |
|---|---|---|
| None today | — | Replacement needed only after Phase 0.4 migration |
| `getOrganisationId(userId)` (utility function) | Query `OrganisationMembership` by `userId` and `activeOrganisationId` | Phase 0.4: multi-org |

### New Endpoints Required

#### Auth (Phase 0.4)
| Method | Path | Purpose | Auth | Plan |
|---|---|---|---|---|
| POST | `/api/auth/switch-org` | Switch `User.activeOrganisationId` | requireAuth | Any |
| GET | `/api/auth/memberships` | List all orgs the current user belongs to | requireAuth | Any |

#### Suppliers (Phase 1.4)
| Method | Path | Purpose | Auth | Plan |
|---|---|---|---|---|
| GET | `/api/suppliers` | List tenant suppliers | requireAuth | Any |
| POST | `/api/suppliers` | Create supplier contact | requireAuth | Any |
| PUT | `/api/suppliers/:id` | Update | requireAuth | Any |
| DELETE | `/api/suppliers/:id` | Delete (guard FK) | requireTeamRole('OWNER','ADMIN') | Any |
| POST | `/api/suppliers/:id/archive` | Soft archive | requireTeamRole('OWNER','ADMIN') | Any |
| POST | `/api/suppliers/:id/restore` | Restore | requireTeamRole('OWNER','ADMIN') | Any |

#### AI (Phase 1.2–1.3)
| Method | Path | Purpose | Auth | Plan |
|---|---|---|---|---|
| POST | `/api/quotes/ai-draft` | AI quote from text | requireAuth | Growth+ |
| POST | `/api/quotes/document-draft` | AI quote from uploaded doc | requireAuth | Growth+ |

**Body (ai-draft):**
```json
{
  "text": "Quote for school supplies for Mwangi: 10 reams A4 at 500, 20 pens at 50 each",
  "customerId": "optional"
}
```
**Response:**
```json
{
  "ok": true,
  "customerName": "Mwangi",
  "lines": [
    {"description": "A4 Printing Paper", "quantity": 10, "unit": "ream", "unitPrice": 500, "taxRate": 16, "needsPrice": false},
    {"description": "Ball Point Pens", "quantity": 20, "unit": "pen", "unitPrice": 50, "taxRate": 16, "needsPrice": false}
  ],
  "assumptions": [],
  "questions": ["What brand of pens was requested?"],
  "warnings": []
}
```

#### Industry Packs (Phase 1.5)
| Method | Path | Purpose | Auth |
|---|---|---|---|
| GET | `/api/public/industry-types` | List active industry types (for onboarding dropdown) | None |
| GET | `/api/superadmin/industry-packs` | List all packs | requireSuperadmin |
| POST | `/api/superadmin/industry-packs` | Create pack | requireSuperadmin |
| PUT | `/api/superadmin/industry-packs/:id` | Update pack | requireSuperadmin |
| DELETE | `/api/superadmin/industry-packs/:id` | Delete pack (soft) | requireSuperadmin |
| POST | `/api/superadmin/industry-packs/:id/items` | Add items to pack | requireSuperadmin |

#### Marketplace Profile (Phase 2.1)
| Method | Path | Purpose | Auth | Org scope |
|---|---|---|---|---|
| GET | `/api/marketplace/profile` | View own marketplace profile | requireAuth | Yes |
| POST | `/api/marketplace/profile` | Create marketplace profile | requireAuth | Yes |
| PUT | `/api/marketplace/profile` | Update service categories/areas | requireAuth | Yes |

**Request body (PUT):**
```json
{
  "role": "SUPPLIER",
  "serviceCategories": ["printing", "signage", "branding"],
  "coverageAreas": ["Nairobi", "Kiambu"],
  "capacityPerMonth": 20
}
```

#### RFQ (Phase 2.2)
| Method | Path | Purpose | Auth | Plan |
|---|---|---|---|---|
| POST | `/api/marketplace/rfqs` | Create RFQ (DRAFT) | requireAuth | Growth+ |
| GET | `/api/marketplace/rfqs` | List own RFQs | requireAuth | Growth+ |
| GET | `/api/marketplace/rfqs/:id` | View RFQ detail | requireAuth | Growth+ |
| PUT | `/api/marketplace/rfqs/:id` | Update DRAFT RFQ | requireAuth | Growth+ |
| POST | `/api/marketplace/rfqs/:id/publish` | Publish RFQ (DRAFT → OPEN) | requireTeamRole('OWNER','ADMIN') | Growth+ |
| POST | `/api/marketplace/rfqs/:id/close` | Close RFQ manually | requireTeamRole('OWNER','ADMIN') | Growth+ |
| GET | `/api/marketplace/rfqs/:id/matches` | Get matched supplier list | requireAuth | Growth+ |
| POST | `/api/marketplace/rfqs/:id/invite` | Confirm invitations to suppliers | requireTeamRole('OWNER','ADMIN') | Growth+ |
| GET | `/api/marketplace/rfqs/:id/proposals` | View proposals (buyer) | requireAuth | Growth+ |
| POST | `/api/marketplace/rfqs/:id/award` | Award proposal(s) | requireTeamRole('OWNER','ADMIN') | Growth+ |

**RFQ create body:**
```json
{
  "scope": "Print 500 A4 flyers, full colour, 170gsm glossy",
  "category": "printing",
  "location": "Nairobi CBD",
  "timingNeeded": "2024-02-15",
  "timingFlexibility": "flexible",
  "budgetMin": 5000,
  "budgetMax": 15000,
  "budgetVisible": true,
  "deadline": "2024-02-10T17:00:00Z",
  "currency": "KES"
}
```

#### Invitations (Phase 2.3)
| Method | Path | Purpose | Auth | Org scope |
|---|---|---|---|---|
| GET | `/api/marketplace/invitations` | Supplier: list own invitation inbox | requireAuth | Yes (supplier) |
| GET | `/api/marketplace/invitations/:id` | View invitation detail | requireAuth | Yes |
| POST | `/api/marketplace/invitations/:id/accept` | Accept invitation | requireAuth | Yes |
| POST | `/api/marketplace/invitations/:id/decline` | Decline with optional reason | requireAuth | Yes |

#### Proposals (Phase 2.4)
| Method | Path | Purpose | Auth | Org scope |
|---|---|---|---|---|
| POST | `/api/marketplace/proposals` | Submit proposal | requireAuth | Yes (supplier) |
| GET | `/api/marketplace/proposals` | List own proposals | requireAuth | Yes (supplier) |
| GET | `/api/marketplace/proposals/:id` | View own proposal | requireAuth | Yes |
| POST | `/api/marketplace/proposals/:id/withdraw` | Withdraw proposal | requireAuth | Yes |

**Proposal body:**
```json
{
  "invitationId": "cuid...",
  "lineItems": [
    {"description": "Full colour A4 flyer printing, 170gsm glossy", "quantity": 500, "unit": "pcs", "unitPrice": 22, "taxRate": 16}
  ],
  "terms": "50% deposit required",
  "timeline": "5 working days after deposit received",
  "currency": "KES",
  "notes": "Price includes delivery within Nairobi CBD"
}
```

#### Purchase Orders (Phase 2.6)
| Method | Path | Purpose | Auth | Org scope |
|---|---|---|---|---|
| POST | `/api/marketplace/purchase-orders` | Create PO from award | requireTeamRole('OWNER','ADMIN') | Yes (buyer) |
| GET | `/api/marketplace/purchase-orders` | List buyer's POs | requireAuth | Yes |
| GET | `/api/marketplace/purchase-orders/:id` | PO detail | requireAuth | Yes |
| POST | `/api/marketplace/purchase-orders/:id/issue` | Issue PO to supplier | requireTeamRole('OWNER','ADMIN') | Yes |
| POST | `/api/marketplace/purchase-orders/:id/acknowledge` | Supplier acknowledges | requireAuth | Yes (supplier) |
| POST | `/api/marketplace/purchase-orders/:id/fulfil` | Supplier marks fulfilled | requireAuth | Yes (supplier) |
| POST | `/api/marketplace/purchase-orders/:id/confirm-receipt` | Buyer confirms receipt | requireAuth | Yes (buyer) |
| GET | `/api/marketplace/purchase-orders/:id/pdf` | Download PO PDF | requireAuth | Yes |
| POST | `/api/marketplace/purchase-orders/:id/disputes` | Raise dispute | requireAuth | Yes (buyer) |
| POST | `/api/marketplace/purchase-orders/:id/payments` | Record payment confirmation | requireTeamRole('OWNER','ADMIN') | Yes (buyer) |

#### Superadmin Marketplace (Phase 2)
| Method | Path | Purpose |
|---|---|---|
| GET | `/api/superadmin/marketplace/rfqs` | All RFQs (paginated) |
| GET | `/api/superadmin/marketplace/proposals` | All proposals |
| GET | `/api/superadmin/marketplace/audit` | Audit trail |
| POST | `/api/superadmin/marketplace/profiles/:id/verify` | Verify supplier |
| POST | `/api/superadmin/marketplace/profiles/:id/reject` | Reject supplier |
| POST | `/api/superadmin/marketplace/profiles/:id/deactivate` | Deactivate profile |

#### Procurement (Phase 4)
| Method | Path | Purpose | Auth |
|---|---|---|---|
| GET | `/api/procurement/requisitions` | List org requisitions | requireAuth |
| POST | `/api/procurement/requisitions` | Create requisition | requireAuth |
| GET | `/api/procurement/requisitions/:id` | View with approval chain | requireAuth |
| POST | `/api/procurement/requisitions/:id/submit` | Submit for approval | requireAuth |
| POST | `/api/procurement/requisitions/:id/approve` | Approve (role-gated) | requireTeamRole('ADMIN') |
| POST | `/api/procurement/requisitions/:id/reject` | Reject | requireTeamRole('ADMIN') |
| GET | `/api/procurement/budgets` | List budget codes | requireAuth |
| POST | `/api/procurement/budgets` | Create budget code | requireTeamRole('OWNER','ADMIN') |

---

## Authentication and Security Architecture

### Existing Auth (Unchanged)
- Opaque session tokens, SHA-256 hashed in `Session.token`.
- `requireAuth` middleware: validates session, sets `req.user`, `req.sessionId`.
- `requireTeamRole` middleware: checks `OrganisationMembership.role` (after Phase 0.4; currently checks `User.teamRole`).
- `requireSuperadmin` middleware: checks `User.role === 'SUPERADMIN'` and `Session.mfaVerifiedAt`.
- Origin header CSRF validation on all non-GET requests.
- DB-backed rate limiting (`LoginAttempt` model) on auth endpoints.

### Multi-Org Scope (Phase 0.4)
After migration, `getOrganisationId(userId)` uses three-tier resolution (C1 fix). The `owned` fallback from the current implementation is preserved as Tier 2 — removing it would cause cross-tenant data exposure for users whose `activeOrganisationId` is null.

```typescript
// Three-tier resolution — C1 fix
// Tier 1: User.activeOrganisationId (explicit user selection)
// Tier 2: organisation.findFirst({ where: { ownerId: userId } }) — owned-org fallback (MUST be preserved)
// Tier 3: OrganisationMembership.findFirst with deterministic ORDER BY
async function getOrganisationId(userId: string): Promise<string | null> {
  // Tier 1: explicit active org selection
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { activeOrganisationId: true }
  })
  if (user?.activeOrganisationId) return user.activeOrganisationId

  // Tier 2: owned-org fallback — MUST be preserved.
  // DELETE /api/team/members/:id sets User.organisationId = null, leaving this as the
  // only recovery path for workspace owners. Removing it is a cross-tenant data exposure risk.
  const owned = await prisma.organisation.findFirst({
    where: { ownerId: userId },
    select: { id: true }
  })
  if (owned?.id) return owned.id

  // Tier 3: OrganisationMembership fallback with deterministic tie-break.
  // ORDER: role DESC (OWNER > ADMIN > MEMBER), then joinedAt ASC, then id ASC.
  // This ensures backfill rows inserted in a single transaction (identical joinedAt)
  // still resolve deterministically via id.
  const membership = await prisma.organisationMembership.findFirst({
    where: { userId },
    orderBy: [
      { role: 'desc' },
      { joinedAt: 'asc' },
      { id: 'asc' }
    ]
  })
  return membership?.organisationId ?? null
}
```

---

## Call-Site Inventory — Phase 0.4b Migration (C3 fix)

Before Phase 0.4b is complete, every site in `index.ts` that reads `user.organisationId`, `user.teamRole`, or calls `getOrganisationId()` must be updated to use `OrganisationMembership`. This table is the authoritative inventory.

**Phase 0.4b acceptance criterion:** `grep -rn "\.teamRole\|\.organisationId" api/src/` returns zero matches in route handlers (excluding the migration helper itself).

### Group (a): Direct reads of `user.organisationId` in route handlers

| Line | Context | Replacement |
|---|---|---|
| Many sites | Route handlers deriving `organisationId` from `req.user.organisationId` | Replace with `await getOrganisationId(req.user.id)` |

These are the most common sites. After `getOrganisationId()` is updated to three-tier, most are fixed by the helper alone.

### Group (b): Direct reads of `user.teamRole` bypassing `requireTeamRole()`

The four inline authorisation guards that bypass `requireTeamRole()` are the highest-risk sites:

| Line | Context | Risk if null | Replacement |
|---|---|---|---|
| 347, 353, 358 | `toPublicUser()` serialiser | Serialises null to API response | Read from `OrganisationMembership.role` |
| 768 | Session hydration | Returns null role to client | Read from `OrganisationMembership.role` |
| 1123–1129 | `loadUserWithTeamRole()` | Helper returns null role | Read from `OrganisationMembership.role` |
| 1155, 1157 | `requireTeamRole()` guard itself | Internally consistent; update source | Read from `OrganisationMembership.role` |
| 4375 | `GET /api/team` member list | Null role in list | Read from `OrganisationMembership.role` |
| **5081** | `POST /api/jobs` owner-assignment guard: `['OWNER','ADMIN'].includes(user.teamRole ?? '')` | Fails closed (empty string) but by accident | Convert to `OrganisationMembership.role` lookup |
| **5347, 5351, 5361** | `PUT /api/jobs/:id` guards — same inline pattern | Fails closed by accident | Convert to `OrganisationMembership.role` lookup |
| 6520 | `GET /api/superadmin/users` | Null in superadmin display | Read from `OrganisationMembership.role` |
| 6658 | `GET /api/team` member select | Null in list | Read from `OrganisationMembership.role` |
| 6733, 6734 | `POST /api/team/members/:id/role` — writes `user.teamRole` | Writes to deprecated column | Write to `OrganisationMembership.role` |

**Note on lines 5081, 5347, 5351, 5361:** These four guards fail closed because `?? ''` produces an empty string that is not in `['OWNER', 'ADMIN']`. They do not silently grant access, but they are relying on accidental behaviour. Each must be converted to an explicit `OrganisationMembership` lookup with an adversarial test.

### Group (c): Calls to `getOrganisationId()`

All ~40 call sites in `index.ts` that call `getOrganisationId()` will be fixed automatically once the helper is updated to three-tier resolution (Phase 0.4a). No individual edits required per call site.

---

## Phase 0.4b — Team Invitation Acceptance (C2 fix)

**Context:** Team invitation acceptance does not currently exist. `TeamInvitation.acceptedAt` is read in two places in `index.ts` (lines 6662, 6705) but written nowhere. There is no `GET /accept-invite?token=` route and no frontend accept screen. Phase 0.4b must BUILD this feature from scratch — not modify existing code.

### New Endpoints

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/team/accept-invite?token=:token` | None (unauthenticated) | Look up invitation by token; return org name and invitee email |
| `POST` | `/api/team/accept-invite` | None (for new users) or `requireAuth` (for existing users) | Accept invitation — creates `OrganisationMembership` row |

**POST body — new user (not yet registered):**
```json
{
  "token": "...",
  "name": "Jane Kamau",
  "password": "..."
}
```
Server creates `User` account with the invitee email, then creates `OrganisationMembership` row, then sets `TeamInvitation.acceptedAt = now()`.

**POST body — existing authenticated user:**
```json
{
  "token": "..."
}
```
Server verifies the token email matches `req.user.email`, creates `OrganisationMembership` row, sets `TeamInvitation.acceptedAt = now()`.

**Error responses:**
- Expired token: `410 Gone`
- Already accepted: `409 Conflict`
- Token email does not match authenticated user: `403 Forbidden`
- Token not found: `404 Not Found`

---

## Route-by-Route Authorisation Matrix

| Route Group | Min Plan | Min Team Role | Org-Scoped | Public |
|---|---|---|---|---|
| Auth (login, register, me) | None | None | No | Yes |
| Auth (switch-org, memberships) | Any | Any | No | No |
| Quotes | Any (STARTER) | MEMBER | Yes | No |
| Jobs | Growth+ | MEMBER | Yes | No |
| Invoices | Any (STARTER) | MEMBER | Yes | No |
| Payments (M-Pesa customer) | Growth+ | OWNER/ADMIN | Yes | No |
| Reports | Growth+ | MEMBER | Yes | No |
| Team management | Any (STARTER) | OWNER/ADMIN | Yes | No |
| Team invitations | Growth+ (seat limit) | OWNER/ADMIN | Yes | No |
| Suppliers (Phase 1.4) | Any (STARTER) | MEMBER | Yes | No |
| Marketplace RFQs | Growth+ | MEMBER | Yes | No |
| Marketplace proposals | Growth+ | MEMBER | Yes | No |
| Marketplace PO issue | Growth+ | OWNER/ADMIN | Yes | No |
| AI Draft | Growth+ | MEMBER | Yes | No |
| Superadmin | SUPERADMIN role | N/A | No | No |
| Public quotes/jobs | None | None | No (token-scoped) | Yes |

---

## `marketplaceScopeGuard()` Helper (M2 fix)

All marketplace routes must call `marketplaceScopeGuard()` to enforce cross-org privacy. This is analogous to `getOrganisationId()` for the base workspace.

```typescript
// routes/marketplace/_guard.ts
//
// A shared function all marketplace routes must call.
// Enforces that the requesting organisation can only access resources it owns.
//
// For buyer routes: verifies req.organisationId === rfq.buyerOrganisationId
// For supplier routes: verifies req.organisationId === invitation.providerOrganisationId
//                   or req.organisationId === proposal.providerOrganisationId
//
// Never construct inline where: { ... } clauses that mix buyer and supplier access.
// Always derive scope from this guard.

interface MarketplaceScope {
  organisationId: string
  role: 'BUYER' | 'SUPPLIER' | 'BOTH'
  profileId: string
}

async function marketplaceScopeGuard(organisationId: string): Promise<MarketplaceScope> {
  const profile = await prisma.marketplaceProfile.findUnique({
    where: { organisationId },
    select: { id: true, role: true, active: true, verificationStatus: true }
  })
  if (!profile || !profile.active) {
    throw new MarketplaceAccessError('No active marketplace profile for this organisation')
  }
  return {
    organisationId,
    role: profile.role as 'BUYER' | 'SUPPLIER' | 'BOTH',
    profileId: profile.id
  }
}
```

**Usage contract:** Every marketplace route handler must call `marketplaceScopeGuard(organisationId)` before constructing any Prisma query. The returned `scope.organisationId` and `scope.profileId` must be the only source of `organisationId` in marketplace queries — no inline `req.user.id` substitution.

---

## Plan Entitlement Enforcement (Phase 0.2)

### `PLAN_ENFORCEMENT_ENABLED` Environment Variable

New deployments set this to `true` automatically. Existing deployments default to `false` to preserve current behavior during the rollout window.

```
PLAN_ENFORCEMENT_ENABLED=false   # default for existing deployments — Starter users keep current access
PLAN_ENFORCEMENT_ENABLED=true    # set after 14-day notice period for affected users
```

When `false`, Starter users can still access Jobs, Reports, and M-Pesa customer payment (existing behaviour preserved). When `true`, those routes return 403 with `PLAN_FEATURE_CODE` for Starter users.

**Phase 0.2 acceptance criterion:** Test suite covers both flag states (see testing-strategy.md §PLAN_ENFORCEMENT_ENABLED toggle test).
All marketplace queries include explicit org scoping at the Prisma query level:

```typescript
// Provider query — NEVER return other providers' proposals
const myProposals = await prisma.marketplaceProposal.findMany({
  where: { providerOrganisationId: req.organisationId }
})

// Buyer query — NEVER return proposals from other buyers' RFQs
const rfqProposals = await prisma.marketplaceProposal.findMany({
  where: {
    rfqId: params.rfqId,
    rfq: { buyerOrganisationId: req.organisationId },
    status: { not: 'WITHDRAWN' }
  }
})
```

---

## API Versioning Strategy

**Decision:** No `/v1/` prefix at this stage. The API has no external consumers — all requests come from the React frontend, which is deployed simultaneously with the API. Breaking changes are coordinated deployments, not versioned contracts.

**When to add versioning:** When third-party API access is introduced (developer programme, integrations). At that point, add a `/v1/` prefix to all current routes and mount the new prefix alongside the existing paths during a transition period.

**Current approach:** Add `X-Request-Id` header to responses for tracing. No `X-API-Version` header — it has no consumer and would be an unread header on every response.

**Note:** API versioning is deferred until a third-party developer programme exists. There are no external API consumers in iQuote 2.0.

---

## Validation Requirements

### Input Validation Patterns (from existing code)
The existing pattern is manual string coercion in route handlers:
```typescript
const name = typeof req.body?.name === 'string' ? req.body.name.trim() : null
if (!name) return res.status(400).json({ message: 'Name is required.' })
```

This is consistent and working. Continue the pattern. Do not introduce a validation library without product owner approval (adds a dependency and changes the error format, which the frontend handles explicitly).

### Decimal Fields
All monetary amounts validated with:
```typescript
const amount = parseFloat(req.body?.amount)
if (!Number.isFinite(amount) || amount < 0) return res.status(400).json({ message: '...' })
```
Then stored via Prisma as `Decimal` (never as `float`).

### Marketplace Totals
Proposal totals are computed server-side from `lineItems` JSON using `roundMoney()`. Client-submitted totals are ignored; the server recalculates. This prevents rounding manipulation.

---

## Refactoring Migration Plan

The monolithic `index.ts` is extracted incrementally. At each step, the existing tests must continue to pass. The order:

1. Extract `middleware.ts` (requireAuth, requireTeamRole, requireSuperadmin, rate limiters, getOrganisationId).
2. Extract `routes/superadmin/` (most isolated — superadmin routes don't interact with tenant routes).
3. Extract `routes/auth.ts`.
4. Extract `routes/quotes.ts` and its helpers (serializeQuote, roundMoney, etc.).
5. Extract remaining routes incrementally.
6. After extraction: each route file can have its own test file importing only that module.

**CI check:** `cd api && npx tsc --noEmit && npm run build && npx vitest run` must pass after each extraction step.

