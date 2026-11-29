# iQuote 2.0 — Testing Strategy

> **Status:** Planning document. No code has been changed.
> **Source:** `api/tests/` (15 test files, ~100+ tests), `api/package.json` (Vitest 5.1.1, Supertest 7.3.2), all audit reports.

---

## Current Test Infrastructure

**Framework:** Vitest 5.1.1 with Supertest 7.3.2 for HTTP assertions.
**DB:** Tests run against a real local PostgreSQL database (not mocked).
**Run command:** `cd api && npx vitest run` (or `npm run test`).
**CI:** `.github/workflows/ci.yml` runs `npx tsc --noEmit && npx vitest run`.
**Current count:** ~100+ tests across 15 files.

**What is tested:**
- Tenant isolation (27+ negative tests — one tenant cannot read/mutate another's data).
- AI quote validation (`ai-quote.test.ts`).
- Document design API and settings.
- Feature flags.
- Payment idempotency and billing.
- Trial limits and usage counters.
- Resend webhook events.
- PDF email attachment.
- Plans logic.

**What is not tested (gaps):**
- End-to-end browser-level flows.
- Frontend components.
- Marketplace flows (not built yet).
- Plan entitlement enforcement for jobs/reports/M-Pesa (enforcement not implemented yet).
- Full quote lifecycle (create → send → customer approves → job conversion).

---

## Testing Principles

1. **Every API endpoint that changes state must have at least one happy-path and one error-path test.**
2. **Tenant isolation must be tested for every new multi-tenant resource** (extend the existing negative test pattern).
3. **Financial calculations must be unit-tested** with known inputs and expected outputs.
4. **AI validation output must never be trusted without going through `validateProposal()`** — this is tested by existing AI tests and must stay tested.
5. **Plan entitlement gates must be tested on every gated endpoint** — both sides: plan allows, plan denies.
6. **Marketplace privacy rules must be tested with an "adversarial tenant" pattern** — Supplier A cannot see Supplier B's proposal.

---

## 1. Unit Tests

### Financial Calculations
**File:** `api/tests/financial.test.ts` (new)

```typescript
// Given/When/Then format:

// Given 3 lines with quantity 2.5, unitPrice 1000, taxRate 16%
// When roundMoney() is applied
// Then: lineTotal = 2500.00, taxAmount = 400.00, total = 2900.00

// Given a quote with discount applied after tax
// When totals computed
// Then discount does not reduce taxable base (tax-before-discount policy)

// Given a payment of KES 500 against an invoice total of KES 1500
// When balanceDue computed
// Then balanceDue = 1000.00

// Given multi-currency job costs (KES 5000 + USD 50)
// When profitability report runs
// Then each currency reported separately (not summed)
```

### AI Quote Validation
**File:** `api/tests/ai-quote.test.ts` (exists; extend)

New test cases to add:
```
Given: AI returns a price source of "user" with price 1500, but 1500 does not appear in userText
When: validateProposal() runs
Then: needsPrice = true, unitPrice = 0, warning added

Given: AI returns a line with no description
When: validateProposal() runs
Then: line is skipped with a warning

Given: AI returns 45 lines (exceeds MAX_LINES = 40)
When: validateProposal() runs
Then: error returned (not 45-line result)

Given: a catalogue item with defaultPrice = 2500
When: AI references that item by catalogueItemId
Then: unitPrice = 2500 (from catalogue, not AI's stated price)

Given: userText contains "5k" (meaning 5000)
When: numbersInText() runs
Then: 5000 is in the result set
```

### Plan Entitlements
**File:** `api/tests/plans.test.ts` (exists; extend)

```
Given: plan = STARTER, feature = 'jobs'
When: featureAllowed(ent, 'jobs')
Then: false

Given: plan = GROWTH, feature = 'jobs'
When: featureAllowed(ent, 'jobs')
Then: true

Given: status = TRIALING (any plan)
When: entitlementsFor()
Then: returns GROWTH entitlements

Given: used = 7, limit = 7 (trial)
When: quotaState(7, 7)
Then: { allowed: false, remaining: 0 }

Given: used = 6, limit = 7
When: quotaState(6, 7)
Then: { allowed: true, remaining: 1 }

Given: plan = TEAM, feature = 'aiDraft' (new)
When: featureAllowed(ent, 'aiDraft')
Then: true

Given: plan = STARTER, feature = 'aiDraft'
When: featureAllowed(ent, 'aiDraft')
Then: false
```

---

## 2. Integration Tests — API Endpoints

### Existing Tenant Isolation Tests (extend with new resources)

The existing pattern in `api/tests/tenant-isolation.test.ts` creates two separate organisations and verifies that cross-tenant access returns 403 or 404.

**All new Phase 2 models must follow this pattern:**

```typescript
// RFQ isolation
it('Tenant A cannot view Tenant B RFQ', async () => {
  const rfqId = await createRfqForTenantB()
  const response = await request(app)
    .get(`/api/marketplace/rfqs/${rfqId}`)
    .set('Cookie', tenantACookie)
  expect(response.status).toBe(404)
})

// Proposal isolation — the critical marketplace privacy test
it('Supplier A cannot see Supplier B proposal for the same RFQ', async () => {
  // Setup: RFQ with two proposals
  const rfqId = await createOpenRfq(buyerCookie)
  const proposalBId = await submitProposal(rfqId, supplierBCookie)
  
  // Supplier A queries proposals for this RFQ
  const response = await request(app)
    .get(`/api/marketplace/rfqs/${rfqId}/proposals`)
    .set('Cookie', supplierACookie)
  
  // Supplier A should not be able to query proposals (buyer-only endpoint)
  expect(response.status).toBe(403)
})

it('Supplier cannot see another supplier invitation for same RFQ', async () => {
  // Supplier A queries invitations for an RFQ they were NOT invited to
  const response = await request(app)
    .get(`/api/marketplace/invitations?rfqId=${rfqId}`)
    .set('Cookie', supplierACookie)
  
  // Returns only supplier A's own invitations (empty if none)
  const body = response.json()
  expect(body.every(inv => inv.providerOrganisationId === supplierAOrgId)).toBe(true)
})
```

**New isolation tests required (at minimum):**
- RFQ: tenant B cannot view tenant A's RFQ.
- RFQInvitation: supplier cannot see invitations they weren't sent.
- MarketplaceProposal: supplier cannot see another supplier's proposal.
- PurchaseOrder: buyer A cannot view buyer B's PO.
- Dispute: buyer A cannot view buyer B's dispute.

### Cross-Organisation Marketplace Privacy Tests (M2 fix)

For every marketplace endpoint, a negative test must confirm that Organisation B cannot read Organisation A's data. These are parameterised tests — one assertion per endpoint, all in `marketplace-privacy.test.ts`.

```typescript
// api/tests/marketplace-privacy.test.ts (new)

it('GET /api/marketplace/rfqs — Org B cannot see Org A RFQs', async () => {
  const rfqId = await createRfqForOrgA()
  const response = await request(app)
    .get('/api/marketplace/rfqs')
    .set('Cookie', orgBCookie)
  const body = response.json()
  expect(body.rfqs.map(r => r.id)).not.toContain(rfqId)
})

it('GET /api/marketplace/rfqs/:id/matches — Org B cannot see Org A supplier match list', async () => {
  const rfqId = await createRfqForOrgA()
  const response = await request(app)
    .get(`/api/marketplace/rfqs/${rfqId}/matches`)
    .set('Cookie', orgBCookie)
  expect(response.status).toBe(404)  // scoped to Org A; not visible to Org B
})

it('GET /api/marketplace/invitations — Supplier B cannot see invitations sent to Supplier A', async () => {
  const invitationId = await createInvitationForSupplierA()
  const response = await request(app)
    .get('/api/marketplace/invitations')
    .set('Cookie', supplierBCookie)
  const body = response.json()
  expect(body.invitations.map(i => i.id)).not.toContain(invitationId)
})

it('GET /api/marketplace/proposals/:id — Supplier B cannot read Supplier A proposal', async () => {
  const proposalId = await createProposalBySupplierA()
  const response = await request(app)
    .get(`/api/marketplace/proposals/${proposalId}`)
    .set('Cookie', supplierBCookie)
  expect(response.status).toBe(404)
})

it('POST /api/marketplace/rfqs/:id/award — Buyer B cannot award Buyer A RFQ', async () => {
  const { rfqId, proposalId } = await createRfqWithProposalForBuyerA()
  const response = await request(app)
    .post(`/api/marketplace/rfqs/${rfqId}/award`)
    .set('Cookie', buyerBCookie)
    .send({ proposalId })
  expect(response.status).toBe(404)
})

### Plan Entitlement Tests (new endpoint gates)

```
POST /api/jobs  with Starter plan → 403 PLAN_FEATURE_UNAVAILABLE
GET /api/reports  with Starter plan → 403
POST /api/invoices/:id/mpesa/stk  with Starter plan → 403
POST /api/quotes/ai-draft  with Starter plan → 403
POST /api/quotes/ai-draft  with Growth plan → 200

POST /api/team/invitations  when team already at Growth limit (2 members) → 403
```

### Quote Lifecycle Tests
**File:** `api/tests/quote-lifecycle.test.ts` (new)

```
Given: quote in DRAFT status
When: PUT /api/quotes/:id (update)
Then: 200 OK

Given: quote in SENT status
When: PUT /api/quotes/:id (update)
Then: 409 "Cannot edit a sent quote"

Given: quote in APPROVED status
When: POST /api/quotes/:id/revisions
Then: 200 OK (new DRAFT revision created with parentQuoteId set)

Given: trial workspace with 7 quotes used
When: POST /api/quotes (new quote)
Then: 403 PLAN_LIMIT_REACHED

Given: trial workspace with 7 quotes, existing revision of a trial quote
When: POST /api/quotes/:id/revisions
Then: 403 PLAN_LIMIT_REACHED (revisions count as quotes)
```

### Marketplace Flow Tests
**File:** `api/tests/marketplace.test.ts` (new)

```
Happy path: RFQ creation
Given: Buyer with MarketplaceProfile (BUYER, VERIFIED)
When: POST /api/marketplace/rfqs with valid scope/category/deadline
Then: 201, RFQ.status = DRAFT

Given: published RFQ with 2 invited suppliers
When: Supplier A accepts invitation
Then: RFQInvitation.status = ACCEPTED; MarketplaceAudit record created

Given: supplier accepted invitation, deadline not passed
When: POST /api/marketplace/proposals with valid lineItems
Then: 201, ProposalStatus = SUBMITTED; Buyer notification created

Given: buyer with 2 submitted proposals on their RFQ
When: POST /api/marketplace/rfqs/:id/award {proposalId: A}
Then: Proposal A → SELECTED, Proposal B → DECLINED, RFQ → AWARDED
Then: PurchaseOrder created, Quote created in buyer's org

Error paths:
Given: supplier submits proposal after deadline
Then: 409 "Submission deadline has passed"

Given: unverified supplier tries to accept invitation
Then: 403 "Supplier profile not verified"

Given: buyer tries to award a proposal on another buyer's RFQ
Then: 404 (org scoping prevents access)
```

---

## 3. End-to-End Acceptance Scenarios

These are full workflow tests run as integration tests (not browser tests). Each test clears state and runs from registration to completion.

### Scenario 1: Business creates a quote and customer approves it

```gherkin
Given a registered business "ABC Printers" with TRIALING status
And customer "John Mwangi" (email: john@example.com)
When the business creates a quote:
  - 500 flyers at KES 22 each (total KES 11,000)
  - Tax at 16%
Then the quote total should be KES 11,000 subtotal + KES 1,760 tax = KES 12,760

When the business sends the quote to john@example.com
Then a QuoteDelivery record is created with status PENDING
And the quote status is SENT

When john@example.com visits /api/public/quotes/:token
Then the quote status changes to VIEWED

When john approves the quote
Then the quote status changes to APPROVED
And a Notification is created for the business owner
And the trial quotes counter increments by 1
```

### Scenario 2: Invoice and manual payment

```gherkin
Given an APPROVED quote for KES 12,760
When the business creates an invoice from the quote
Then the invoice total is KES 12,760 and status is DRAFT

When the business records a manual payment of KES 6,380 (deposit)
Then the invoice status is PARTIALLY_PAID
And amountPaid = 6380, balanceDue = 6380

When the business records a second payment of KES 6,380
Then the invoice status is PAID
And amountPaid = 12760, balanceDue = 0
```

### Scenario 3: Trial expiry

```gherkin
Given a workspace with TRIALING status and trialEndsAt = yesterday
When the trial expiry sweep runs
Then Subscription.status = EXPIRED
And the workspace returns 402 on authenticated requests
```

### Scenario 4: Marketplace RFQ → Award → PO

```gherkin
Given buyer org "Mwangi School" with BUYER marketplace profile
And supplier org "Print Fast Ltd" with VERIFIED SUPPLIER profile

When Mwangi School posts an RFQ:
  - Category: printing
  - Scope: "500 A4 flyers, full colour, 170gsm"
  - Deadline: 72 hours from now
Then RFQ.status = OPEN

When matching algorithm runs
Then "Print Fast Ltd" appears in the matched list
  (because serviceCategories contains "printing" and coverageAreas matches)

When Mwangi School invites Print Fast Ltd
Then RFQInvitation created with status PENDING
And Print Fast Ltd receives a notification

When Print Fast Ltd accepts the invitation
Then RFQInvitation.status = ACCEPTED

When Print Fast Ltd submits a proposal:
  - 500 flyers at KES 22 each
  - Total KES 11,000 + 16% tax = KES 12,760
Then MarketplaceProposal created with status SUBMITTED

When Mwangi School views proposals
Then they see Print Fast Ltd's proposal (total KES 12,760)

When Mwangi School awards the proposal
Then:
  - MarketplaceProposal.status = SELECTED
  - RFQ.status = AWARDED
  - PurchaseOrder created with total KES 12,760
  - Quote created in Mwangi School's workspace

When Mwangi School issues the PO
Then PurchaseOrder.status = ISSUED
And Print Fast Ltd receives email notification

When Print Fast Ltd marks fulfilled
Then PurchaseOrder.status = FULFILLED

When Mwangi School confirms receipt
Then PurchaseOrder.status = ACKNOWLEDGED
And MarketplaceAudit has PO_FULFILLED entry
```

### Scenario 5: AI quote drafting

```gherkin
Given a Growth plan business with a ServiceItem catalogue:
  - "A4 Printing Paper (500 sheets)" at KES 1,800
  - "Bic Black Pens (box 10)" at KES 550

When the user submits text: "Quote for ABC School: 10 reams of A4 paper, 20 boxes of pens at 500 each"
And the AI tool returns a proposal with:
  - Line 1: A4 paper, matched by catalogueItemId to "A4 Printing Paper", priceSource: "catalogue"
  - Line 2: Pens, priceSource: "user", unitPrice: 500

Then validateProposal() returns:
  - Line 1: unitPrice = 1800 (from catalogue, not AI's value), needsPrice = false
  - Line 2: unitPrice = 500 (500 appears in userText), needsPrice = false

When the user submits: "Quote for 5 whatsit machines at 2500 each"
And AI cannot find "whatsit machines" in catalogue and claims priceSource: "user" with price 99999
But 99999 does NOT appear in the user text

Then validateProposal() returns:
  - Line 1: unitPrice = 0, needsPrice = true, warning: "price was not found in your message"
```

### Scenario 6: Partial award (Phase 2.5)

```gherkin
Given an RFQ with 3 line items:
  - 500 flyers (printing category)
  - 200 business cards (printing category)
  - 10 banner stands (signage category)

And 2 proposals received:
  - Supplier A: covers flyers + business cards (total KES 15,000)
  - Supplier B: covers banner stands only (total KES 8,000)

When buyer creates a partial award:
  - Lines 1 and 2 (flyers + business cards) → Supplier A
  - Line 3 (banner stands) → Supplier B

Then:
  - 2 PurchaseOrders created (one per supplier)
  - 2 Quotes created in buyer's workspace
  - Supplier A: SELECTED for lines 1–2
  - Supplier B: SELECTED for line 3
  - RFQ.status = AWARDED
```

### Team Invitation Acceptance Tests (Phase 0.4b — C2 fix)

**File:** `api/tests/team-invitation-acceptance.test.ts` (new)

```typescript
it('New user follows invite link → account created → membership created → acceptedAt set', async () => {
  const { token, orgId } = await createPendingInvitation({ email: 'new@example.com' })
  const response = await request(app)
    .post('/api/team/accept-invite')
    .send({ token, name: 'New User', password: 'SecurePass123!' })
  expect(response.status).toBe(201)
  // Verify: User created with the invited email
  const user = await prisma.user.findUnique({ where: { email: 'new@example.com' } })
  expect(user).not.toBeNull()
  // Verify: OrganisationMembership created
  const membership = await prisma.organisationMembership.findFirst({
    where: { userId: user.id, organisationId: orgId }
  })
  expect(membership).not.toBeNull()
  // Verify: TeamInvitation.acceptedAt set
  const invitation = await prisma.teamInvitation.findFirst({ where: { token } })
  expect(invitation.acceptedAt).not.toBeNull()
})

it('Existing user follows invite link → membership created → acceptedAt set', async () => {
  const existingUser = await createTestUser({ email: 'existing@example.com' })
  const { token, orgId } = await createPendingInvitation({ email: 'existing@example.com' })
  const response = await request(app)
    .post('/api/team/accept-invite')
    .set('Cookie', existingUser.cookie)
    .send({ token })
  expect(response.status).toBe(201)
  const membership = await prisma.organisationMembership.findFirst({
    where: { userId: existingUser.userId, organisationId: orgId }
  })
  expect(membership).not.toBeNull()
})

it('Expired token → 410 Gone', async () => {
  const { token } = await createExpiredInvitation()
  const response = await request(app)
    .post('/api/team/accept-invite')
    .send({ token, name: 'User', password: 'pass' })
  expect(response.status).toBe(410)
})

it('Already-accepted token → 409 Conflict', async () => {
  const { token } = await createAlreadyAcceptedInvitation()
  const response = await request(app)
    .post('/api/team/accept-invite')
    .send({ token, name: 'User', password: 'pass' })
  expect(response.status).toBe(409)
})

it('Token for wrong email used by different account → 403', async () => {
  const wrongUser = await createTestUser({ email: 'wrong@example.com' })
  const { token } = await createPendingInvitation({ email: 'right@example.com' })
  const response = await request(app)
    .post('/api/team/accept-invite')
    .set('Cookie', wrongUser.cookie)
    .send({ token })
  expect(response.status).toBe(403)
})
```

### `PLAN_ENFORCEMENT_ENABLED` Toggle Tests (M5 fix)

**File:** `api/tests/plan-enforcement-toggle.test.ts` (new)

```typescript
// Tests run twice: once with PLAN_ENFORCEMENT_ENABLED=false, once with =true

describe('PLAN_ENFORCEMENT_ENABLED = false (existing deployment default)', () => {
  beforeAll(() => { process.env.PLAN_ENFORCEMENT_ENABLED = 'false' })

  it('Starter user can access Jobs (existing behavior preserved)', async () => {
    const { cookie } = await createStarterWorkspace()
    const response = await request(app)
      .get('/api/jobs')
      .set('Cookie', cookie)
    expect(response.status).toBe(200)
  })

  it('Starter user can access Reports (existing behavior preserved)', async () => {
    const { cookie } = await createStarterWorkspace()
    const response = await request(app)
      .get('/api/reports')
      .set('Cookie', cookie)
    expect(response.status).toBe(200)
  })
})

describe('PLAN_ENFORCEMENT_ENABLED = true (after rollout)', () => {
  beforeAll(() => { process.env.PLAN_ENFORCEMENT_ENABLED = 'true' })

  it('Starter user gets 403 PLAN_FEATURE_CODE on Jobs', async () => {
    const { cookie } = await createStarterWorkspace()
    const response = await request(app)
      .post('/api/jobs')
      .set('Cookie', cookie)
      .send({ name: 'Test job' })
    expect(response.status).toBe(403)
    expect(response.body.code).toBe('PLAN_FEATURE_UNAVAILABLE')
  })

  it('Starter user gets 403 PLAN_FEATURE_CODE on Reports', async () => {
    const { cookie } = await createStarterWorkspace()
    const response = await request(app)
      .get('/api/reports')
      .set('Cookie', cookie)
    expect(response.status).toBe(403)
    expect(response.body.code).toBe('PLAN_FEATURE_UNAVAILABLE')
  })

  it('Growth user can still access Jobs', async () => {
    const { cookie } = await createGrowthWorkspace()
    const response = await request(app)
      .get('/api/jobs')
      .set('Cookie', cookie)
    expect(response.status).toBe(200)
  })
})
```

---

## 4. Marketplace Concurrency Tests

These tests ensure that two suppliers bidding simultaneously don't cause race conditions.

```typescript
// api/tests/marketplace-concurrency.test.ts (new)

it('Two suppliers submit proposals simultaneously', async () => {
  // Setup: RFQ with two accepted invitations
  // Both suppliers submit proposals at the same time
  const [resultA, resultB] = await Promise.all([
    submitProposal(rfqId, supplierAInvitation, supplierACookie),
    submitProposal(rfqId, supplierBInvitation, supplierBCookie)
  ])
  // Both should succeed independently (different invitationId)
  expect(resultA.status).toBe(201)
  expect(resultB.status).toBe(201)
  
  // Verify: 2 proposals exist for this RFQ
  const proposals = await prisma.marketplaceProposal.findMany({ where: { rfqId } })
  expect(proposals).toHaveLength(2)
})

it('Buyer double-clicks Award on the same proposal', async () => {
  // This tests the race condition when a buyer double-clicks "Award" in the UI.
  // Only one award should succeed.
  const rfqId = await createRfqWithProposals()
  
  const [resultA, resultB] = await Promise.all([
    awardProposal(rfqId, proposalId, buyerCookie),
    awardProposal(rfqId, proposalId, buyerCookie)
  ])
  
  // Exactly one must succeed (200) and one must fail (409 conflict)
  expect(new Set([resultA.status, resultB.status])).toEqual(new Set([200, 409]))
  
  // Verify: RFQ awarded exactly once
  const rfq = await prisma.rFQ.findUnique({ where: { id: rfqId } })
  expect(rfq.status).toBe('AWARDED')
})
```

---

## 5. Organisation Isolation Tests (Extended for Multi-Org)

### Phase 0.4 — Resolution Continuity Test (C1 fix)

This test is mandatory before Phase 0.4a goes to production. It verifies that `getOrganisationId(userId)` returns the same organisation for every existing user both before and after the 0.4a backfill migration.

```typescript
// api/tests/org-resolution-continuity.test.ts (new — run before and after Phase 0.4a migration)

it('getOrganisationId returns same org for all existing users before and after 0.4a backfill', async () => {
  // Step 1: Snapshot all existing { userId, organisationId } pairs BEFORE migration
  const usersBefore = await prisma.user.findMany({
    select: { id: true, organisationId: true }
  })
  const snapshotBefore = new Map(usersBefore.map(u => [u.id, u.organisationId]))

  // Step 2: Run the 0.4a migration (backfill activeOrganisationId, build OrganisationMembership)
  // (In practice this test runs against a scratch DB; migration is applied before this step)

  // Step 3: Call getOrganisationId() for every userId and compare to snapshot
  for (const [userId, expectedOrgId] of snapshotBefore.entries()) {
    if (expectedOrgId === null) continue  // users without an org: resolution may differ, OK
    const resolvedOrgId = await getOrganisationId(userId)
    expect(resolvedOrgId).toBe(expectedOrgId)
  }
})
```

After Phase 0.4 (multi-org membership), add:

```typescript
it('User switching to org B cannot access org A data', async () => {
  // User is member of both org A and org B
  const user = await createUserWithTwoMemberships()
  
  // Switch to org B
  await request(app)
    .post('/api/auth/switch-org')
    .set('Cookie', userCookie)
    .send({ organisationId: orgBId })
  
  // Try to access org A quote
  const response = await request(app)
    .get(`/api/quotes/${orgAQuoteId}`)
    .set('Cookie', userCookie)
  
  expect(response.status).toBe(404)  // Scoped to org B; org A quote not visible
})

it('User in two orgs cannot see org B customers from org A context', async () => {
  // Create customer in org A
  const customerId = await createCustomerInOrgA()
  
  // User is currently scoped to org B
  const response = await request(app)
    .get(`/api/customers/${customerId}`)
    .set('Cookie', userWithOrgBActiveCookie)
  
  expect(response.status).toBe(404)
})
```

---

## 6. Permissions Matrix Testing

For each protected route, the following matrix must be tested:

| Role | Quote create | Job create | Invite team | PO issue | Award RFQ |
|---|---|---|---|---|---|
| Starter plan | ✓ | ✗ | ✗ | n/a | n/a |
| Growth OWNER | ✓ | ✓ | ✓ | ✓ | ✓ |
| Growth ADMIN | ✓ | ✓ | ✓ | ✓ | ✓ |
| Growth MEMBER | ✓ | ✓ | ✗ | ✗ | ✗ |
| EXPIRED workspace | ✗ | ✗ | ✗ | ✗ | ✗ |
| SUSPENDED workspace | ✗ | ✗ | ✗ | ✗ | ✗ |

**Test file:** `api/tests/permissions-matrix.test.ts` (new)

---

## 7. Document Extraction Accuracy Tests

**File:** `api/tests/document-intake.test.ts` (new)

### Phase 1.3 Go/No-Go Gate (m1 fix)

Before Snap to Quote (Phase 1.3b, OCR path) is deployed, it must pass an accuracy benchmark against a minimum of 20 real Kenyan supplier documents. This benchmark is a hard go/no-go gate — Phase 1.3b must not go to production without passing it.

**Acceptance threshold:** Minimum 80% field-extraction accuracy across the benchmark set.

**Benchmark document types:**
- Printed supplier quotations (PDF, A4)
- Photographed handwritten lists (JPEG/PNG)
- Printed school booklists (PDF/image)
- Mixed English/Swahili purchase orders
- XLSX price lists

**How to run:**
```
npm run test:ocr:benchmark
```
This command is not part of the standard CI run (it requires live OCR API access). It is run manually by the engineer before Phase 1.3b goes to production.

**Result format:**
```
Benchmark: 20 documents
Field extraction accuracy: 83.5%
PASS (threshold: 80%)
```

If accuracy is below 80%, Phase 1.3b is blocked until the OCR provider is changed or the pipeline is improved.

### Standard CI Tests

These tests use fixture documents (not live OCR API in CI) with pre-recorded OCR responses:

```typescript
// Mock Textract responses stored in api/tests/fixtures/ocr-responses/
// Each fixture has: input (file), expected OCR output, expected AI draft lines

it('Extracts items from a printed Kenyan purchase order PDF', async () => {
  const mockOcrText = readFixture('printed_po_ocr.txt')
  // Mock the OCR service to return the fixture text
  const result = await processDocumentText(mockOcrText, context)
  
  expect(result.lines).toHaveLength(5)
  expect(result.lines[0].description).toContain('A4 paper')
})

it('Excel spreadsheet with item/qty/price columns → structured extraction', async () => {
  const excelBuffer = readFileSync('api/tests/fixtures/school_supplies.xlsx')
  const { text } = extractFromExcel(excelBuffer)
  
  expect(text).toContain('10')       // quantity
  expect(text).toContain('A4 paper') // item name
})

it('Empty image returns low confidence score', async () => {
  // OCR result with empty text
  const result = calculateConfidence([])
  expect(result.overall).toBe(0)
})
```

---

## 8. Regression Tests — Existing Flows Must Not Break

After every Phase 0–2 migration, the following existing test suites must pass unchanged:

| Test Suite | Tests | Phase Risks |
|---|---|---|
| Tenant isolation | 27+ negative tests | Phase 0.4 (multi-org migration) |
| AI quote validation | Existing cases | Phase 1.2 (new endpoint wraps existing validator) |
| Document design API | 22 tests | Phase 0.3 (flag activation) |
| Plans logic | Existing cases | Phase 0.2 (new entitlements added) |
| Payment idempotency | Existing cases | Phase 2 (new payment models) |
| Trial limits | Existing cases | Phase 1.2 (new AI draft counter) |
| Webhook events | Existing cases | Phase 2 (new audit events) |

**Regression run command:** `cd api && npm run test` — must report all existing tests passing.

---

## 9. Test Data Strategy

**Philosophy:** Tests create their own data and clean up after themselves (or rely on transaction rollback). No shared test fixtures that tests modify.

**Helper pattern (from existing tests):**
```typescript
// api/tests/helpers.ts (new shared helper)
async function createTestOrg(overrides = {}) {
  // Creates User + Organisation + Subscription (TRIALING)
  // Returns { cookie, organisationId, userId }
}

async function createMarketplaceOrgs() {
  // Creates buyer org + verified supplier org + marketplace profiles
  // Returns { buyer, supplierA, supplierB }
}
```

---

## 10. CI Pipeline

**Current CI:** `.github/workflows/ci.yml` runs:
1. `cd api && npx tsc --noEmit`
2. `cd api && npx vitest run`
3. `cd web && npm run build` (tsc -b && vite build)

**Additions for 2.0:**
1. Run `cd api && npx prisma validate` before tests (schema validation).
2. Run `cd api && npx prisma migrate status` and fail if any migrations are unapplied.
3. Run `cd web && npx tsc --noEmit` explicitly (the web build is the strict check; run separately for faster feedback).
4. After marketplace addition: add `api/tests/marketplace.test.ts` to CI.

**Non-CI tests (run manually):**
- OCR accuracy tests (require live Textract API; use `npm run test:ocr`).
- Performance tests (reports pagination; use `npm run test:perf`).
- End-to-end browser tests (future; Playwright or Cypress; not in Phase 1).

