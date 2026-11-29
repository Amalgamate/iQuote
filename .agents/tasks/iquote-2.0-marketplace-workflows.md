# iQuote 2.0 — Marketplace Workflows

> **Status:** Planning document. No code has been changed.
> **Prerequisite:** Stage 12 demand validation GO decision required before implementation.
> **⚠️ PHASE 2 IS UNSCHEDULED.** Phase 2 does not begin until `docs/marketplace/DECISION_RECORD.md` exists with a signed GO or NARROW decision. The absence of that file is a hard gate — no Phase 2 engineering, estimation, or sprint planning may proceed without it.
> **Source:** `docs/marketplace/STAGE13_SCHEMA_DESIGN.md`, `docs/marketplace/STAGE12_VALIDATION.md`, `docs/marketplace/INTEGRATION_POINTS.md`.

---

## 1. Buyer Registration and Profile

### Individual Buyer (without an organisation)

**Trigger:** A person needs supplies but does not run a registered business.

**Flow:**
1. User registers at `/signup` with `type: "PERSONAL"`.
2. API creates: `User`, `Organisation` (personal, name = user's name, `type = PERSONAL`), `Subscription` (TRIALING, Growth entitlements).
3. No industry pack seeded (personal orgs don't need a catalogue).
4. User lands on Market home directly (no Business workspace navigation).
5. Personal buyer can post RFQs and receive proposals.
6. Personal buyer cannot act as a supplier.

**Edge cases:**
- Personal buyer later starts a business: they create a second organisation (`POST /api/auth/create-org`), which appears in their org switcher.
- Personal buyer tries to register as a supplier: blocked (personal orgs cannot have `MarketplaceProfile.role = SUPPLIER`).

### Business Buyer

**Trigger:** An existing iQuote Business user wants to also post RFQs to the marketplace.

**Flow:**
1. User is in Business workspace. Navigates to Market section.
2. If no `MarketplaceProfile` exists: profile setup wizard.
3. Selects role: "I want to buy" (BUYER) or "I want to sell" (SUPPLIER) or "Both".
4. BUYER registration requires no verification; profile is immediately active.
5. User can now post RFQs.

---

## 2. Supplier Registration and Verification

**Trigger:** A business wants to receive RFQs and submit proposals.

**Flow:**
1. Business navigates to Market → "Register as supplier".
2. Fills in profile:
   - Service categories (multi-select from administered list): printing, signage, branding, construction, etc.
   - Coverage areas (multi-select): Nairobi CBD, Westlands, Kiambu, Mombasa, etc.
   - Capacity per month (optional integer).
   - Business description (free text, 500 chars).
3. API creates `MarketplaceProfile` with `verificationStatus = UNVERIFIED`.
4. Superadmin notified: "New supplier profile pending verification."
5. Superadmin reviews: `GET /api/superadmin/marketplace/profiles` shows pending profiles.
6. Superadmin approves: `POST /api/superadmin/marketplace/profiles/:id/verify`.
   - Sets `verificationStatus = VERIFIED`, `verifiedAt = now()`, `verifiedBy = adminUserId`.
   - Writes `PROFILE_VERIFIED` audit entry.
   - Supplier notified: "Your supplier profile has been verified."
7. OR superadmin rejects: provides reason; supplier notified.

**Pilot cohort flag:** Only `pilotCohort = true` orgs participate in the marketplace pilot. Superadmin sets this alongside verification.

**Edge cases:**
- Supplier submits incomplete profile: form validation prevents submission.
- Supplier changes service categories after verification: `verificationStatus` returns to `PENDING` automatically (admin re-reviews scope expansion).
- Supplier verified but organisation is SUSPENDED: marketplace invitations blocked; supplier profile remains VERIFIED but `active` set to false while suspended.
- Superadmin deactivates profile: `active = false`. All open invitations for that supplier are cancelled.

---

## 3. Product Listing and Catalogue Management

**Context:** Marketplace suppliers use their existing iQuote Business `ServiceItem` catalogue as the basis for proposal line items. There is no separate "marketplace catalogue" in Phase 2 — suppliers construct proposal line items freely.

**Future consideration (Phase 2 extension):** Public supplier product listings (browsable by buyers) would require a `PublicProductListing` model that exposes selected `ServiceItem` rows with public pricing. This is deferred.

**Supplier catalogue best practices:**
1. Supplier adds items to their Business workspace catalogue with accurate `defaultPrice`.
2. When submitting a proposal, they can select catalogue items (pre-filled price) or add custom items.
3. Proposal line items are stored in `MarketplaceProposal.lineItems` JSON — independent of the supplier's catalogue after submission.

---

## 4. RFQ Creation (Manual and Snap to Quote)

### Manual RFQ

**Flow:**
1. Buyer navigates to Market → "Post an RFQ".
2. Step 1 — What you need:
   - Category (from administered list).
   - Scope description (required, 2000 chars).
   - **Structured line items:** Buyers add individual `RFQLineItem` rows — description, quantity, unit, specification (optional). These are stored as a first-class `RFQLineItem` model (not embedded JSON in `RFQ.scope`). This is required for partial awards to work: `RFQAward.lineItemIndices` references 0-based positions in the ordered `RFQLineItem` list.
   - Attachments (optional: images, PDFs, specs).
3. Step 2 — Where and when:
   - Location (city/area).
   - Timing: specific date or "within N weeks".
   - Timing flexibility: Exact / Flexible / Urgent.
   - Budget range (optional): `budgetMin`, `budgetMax`, `budgetVisible` toggle.
   - Proposal deadline: buyer sets this (default: 72 hours from publication).
4. Step 3 — Review and publish.
5. API creates `RFQ` with `status = DRAFT` and associated `RFQLineItem` rows.
6. On "Publish": status → `OPEN`; matching algorithm runs; buyer reviews matched supplier list.

**RFQLineItem structure:**
```json
{
  "description": "A4 printing paper, 500 sheets per ream",
  "quantity": 10,
  "unit": "ream",
  "specification": "Bond paper, 80gsm, white",
  "sortPosition": 0
}
```

**Null-lineItems fallback (backward compatibility):** For RFQs created with only a `scope` text field (legacy / plain-text scope), `lineItems` is empty. `RFQAward` treats an empty line-item list as a whole-RFQ single-line award — the buyer cannot create a partial award on a plain-text-only RFQ.

### RFQ from Snap to Quote (AI + Document)

**Flow:**
1. Buyer uploads document or enters text (Phase 1.3 pipeline).
2. Extracted item list shown in review panel.
3. Buyer clicks "Create RFQ from list".
4. RFQ creation wizard pre-populated:
   - `scope`: formatted extracted item list as summary text.
   - `lineItems`: individual `RFQLineItem` rows created from AI-extracted lines (description, quantity, unit from extraction result).

**C4 resolution:** `RFQ.lineItems` is now modelled as the `RFQLineItem` first-class table (not an embedded JSON field). The gap noted previously ("Stage 13 RFQ model has no lineItems") is resolved by this design. `RFQAward.lineItemIndices` references 0-based positions in the `RFQLineItem` ordered set.

---

## 5. Supplier Discovery and Matching Algorithm

```mermaid
flowchart TD
    A[RFQ Published] --> B[Run Matching Algorithm]
    B --> C{Eligible Suppliers}
    C --> |role = SUPPLIER or BOTH| D[Filter]
    D --> |verificationStatus = VERIFIED| E[Filter]
    E --> |active = true| F[Filter]
    F --> |pilotCohort = true| G[Filter]
    G --> |serviceCategories contains RFQ.category| H[Filter]
    H --> |coverageAreas contains RFQ.location| I[Filter]
    I --> |capacityPerMonth > active proposal count| J[Filter]
    J --> K[Rank by: response history, selection history, verification recency]
    K --> L[Present list to buyer]
    L --> M{Buyer selects which to invite}
    M --> N[RFQInvitation created per selected supplier]
    N --> O[Supplier notified]
```

**Algorithm implementation notes:**
- Filter steps run as a single Prisma query with compound `where` conditions.
- JSON array containment uses PostgreSQL GIN index: `serviceCategories @> '["printing"]'::jsonb`.
- Ranking in-memory after DB query (small result sets; no need for DB-level ranking).
- Response history: count `RFQInvitation` rows for provider where `status = ACCEPTED` (last 90 days).
- Selection history: count `MarketplaceProposal` rows where `status = SELECTED` (last 90 days).
- Fairness: log invitation count per provider per month. Alert superadmin if any provider > 60%.

**What the buyer sees:**
```
Matched Providers (5 found)
─────────────────────────────────────────
✓ Nairobi Print Hub         ⭐ Verified
  Categories: printing, signage
  Covers: Nairobi CBD, Westlands
  Response rate: 90%  Selected: 3 of 4

✓ Kitengela Press           ⭐ Verified
  Categories: printing, branding
  Covers: Kitengela, Athi River
  Response rate: 75%  Selected: 1 of 2
─────────────────────────────────────────
[Select all]  [Confirm invitations →]
```

---

## 6. Supplier Invitations

**Flow:**
1. Buyer confirms invitation list.
2. For each selected supplier: create `RFQInvitation` row with `status = PENDING`.
3. Write `INVITATION_SENT` audit entry per invitation.
4. Notify each supplier via in-app notification.
5. Email supplier (if `TenantEmailSettings` configured): "You've been invited to submit a proposal."
6. Invitation includes: RFQ scope, category, location, timing, budget (if `budgetVisible = true`), deadline.
7. Each supplier sees ONLY their own invitation; they cannot see the invitation list.

**Invitation expiry:**
- Automatic expiry: `RFQInvitation.expiredAt` set when `RFQ.deadline` passes.
- Background sweep (like trial expiry sweep): every 15 minutes, expire overdue invitations.

**Edge cases:**
- Buyer invites the same supplier twice: blocked by `@@unique([rfqId, providerOrganisationId])`.
- Buyer invites a supplier who deactivates before accepting: invitation shows EXPIRED status.
- Zero suppliers match the algorithm: system shows "No verified suppliers found for this category and location" with guidance to post manually or contact support.

---

## 7. Supplier Responses and Quotations

### Accept and Decline

**Flow (accept):**
1. Supplier opens invitation: sees RFQ scope and details.
2. Clicks "Accept and Prepare Proposal".
3. `RFQInvitation.status = ACCEPTED`, `respondedAt = now()`.
4. Write `INVITATION_ACCEPTED` audit entry.
5. Buyer sees acceptance count in RFQ dashboard (but not which specific suppliers accepted).
6. Proposal editor opens.

**Flow (decline):**
1. Supplier clicks "I cannot take this job".
2. Optional reason field (pre-defined choices: "Capacity full", "Outside coverage area", "Category doesn't match", "Other").
3. `RFQInvitation.status = DECLINED`.
4. Write `INVITATION_DECLINED` audit entry.
5. Buyer sees: "2 of 5 providers accepted" (count only; no names).

### Proposal Submission

**Flow:**
1. Supplier fills proposal form:
   - Line items table: description, quantity, unit, unit price, tax rate.
   - Or: select from own ServiceItem catalogue (auto-fills price from `defaultPrice`).
   - Timeline: free text ("5 business days after PO receipt") or specific date.
   - Terms: free text (optional).
   - Notes: free text (optional).
   - Currency: defaults to supplier's org currency (usually KES).
2. Totals computed server-side from `lineItems` on submission (`roundMoney()` for each line).
3. Submit → `MarketplaceProposal` created with `status = SUBMITTED`.
4. Write `PROPOSAL_SUBMITTED` audit entry.
5. Buyer notified: "A new proposal has been received."

**Edge cases:**
- Supplier submits after RFQ deadline: `POST /api/marketplace/proposals` returns 409 "Submission deadline has passed."
- Supplier submits with zero total: blocked (minimum proposal total 1 KES).
- Supplier submits with currency different from buyer's default currency: allowed; proposal stored with `currency` field; comparison view shows exchange rate note (rates informational only — not enforced).
- Supplier submits without accepting invitation first: blocked (`invitationId` must have `status = ACCEPTED`).

---

## 8. Negotiation and Revised Quotations

The Stage 13 design uses the existing `Quote` model for negotiation after a proposal is selected and converted. The marketplace also supports a lightweight negotiation layer before the award decision.

**Phase 2 approach (pre-award negotiation):**
1. Buyer can send a message to a supplier via `QuoteMessage` on the converted-quote thread.
2. Supplier can submit a **revised proposal**: a new `MarketplaceProposal` row linked to the same invitation with `revisionNumber` incremented. The previous proposal status is not changed.
3. A `ProposalRevision` row is written (append-only) capturing the previous revision's `lineItems` and `notes` for history.
4. Buyer sees the latest proposal version with a "Revised" badge; can click "View revision history" to see all previous revisions via `ProposalRevision` rows.
5. `PROPOSAL_REVISED` audit entry written to `MarketplaceAudit`.

**C6 / PO-11 resolution:** `invitationId @unique` has been removed from `MarketplaceProposal`. The unique constraint is now `@@unique([invitationId, revisionNumber])`, allowing multiple revisions per invitation. The withdraw-resubmit approach is NOT used, because it would generate `PROPOSAL_WITHDRAWN` + `PROPOSAL_SUBMITTED` as unrelated audit events, destroying the negotiation narrative.

### Proposal Revision Sequence Diagram

```mermaid
sequenceDiagram
    participant Buyer
    participant System
    participant Supplier

    Note over Supplier: Supplier has already submitted revisionNumber=1

    Buyer->>System: (reviews proposal — requests lower price via message)
    System-->>Supplier: Message notification: "Buyer has a question"

    Supplier->>System: POST /api/marketplace/proposals (invitationId, same) with updated lineItems
    Note over System: revisionNumber = 2; previous revision preserved in ProposalRevision
    System->>System: Write ProposalRevision (revisionNumber=1 snapshot)
    System->>System: Create MarketplaceProposal (revisionNumber=2, status=SUBMITTED)
    System->>System: Write PROPOSAL_REVISED audit entry
    System-->>Buyer: Notification: "Supplier has submitted a revised proposal"

    Buyer->>System: GET /api/marketplace/rfqs/:id/proposals
    System-->>Buyer: Latest proposal (revisionNumber=2) with "Revised" badge
    Buyer->>System: GET /api/marketplace/proposals/:id/revisions
    System-->>Buyer: [ProposalRevision(revisionNumber=1), current(revisionNumber=2)]

    Buyer->>System: POST /api/marketplace/rfqs/:id/award {proposalId: latest_id}
    System-->>Buyer: Award confirmed; PO created
```

**Supplier contact disclosure after award (C7 fix):**
At the point `RFQInvitation.status` transitions to `AWARDED` (i.e., `RFQ.status = AWARDED`), the buyer gains access to `MarketplaceProposal.contactEmail` and `MarketplaceProposal.contactPhone`. Before award, only the supplier's display name and service category are visible. The PO detail response includes these contact fields after the PO is issued.

Before award — buyer sees:
```
Supplier: Nairobi Print Hub  ⭐ Verified
Category: Printing, Signage
```

After award / on PO detail — buyer sees:
```
Supplier: Nairobi Print Hub  ⭐ Verified
Contact:  Jane Kamau
Phone:    +254 712 345 678
Email:    jane@nairobiprintthub.co.ke
```

---

## 9. Quotation Comparison

**Buyer's proposal comparison view:**

```
Proposals for RFQ: 500 A4 flyers, full colour
─────────────────────────────────────────────────────────────────
Supplier               | Total Price | Timeline        | Terms
─────────────────────────────────────────────────────────────────
✓ Nairobi Print Hub    | KES 11,000  | 5 business days | 50% upfront
  Kitengela Press      | KES 9,500   | 7 business days | Full payment
  Quickprint Nairobi   | KES 12,500  | 3 business days | 30% deposit
─────────────────────────────────────────────────────────────────
                        [View details] [Award this proposal]
```

**Rules:**
- WITHDRAWN proposals not shown.
- If budget range was set: proposals outside range flagged with ⚠️.
- Buyer can sort by: total price, timeline, submission date.
- "View details" expands line items for a proposal.
- Buyer can download individual proposals as PDFs (server-rendered).

---

## 10. Partial Awards and Split Orders

**When applicable:** Buyer receives proposals where different suppliers offer better value on different line items. Buyer wants to split the order.

**Flow (Phase 2.5):**
1. Buyer clicks "Split award" in comparison view.
2. Partial award wizard:
   - Per RFQ line item (or category of items): select which proposal/supplier provides it.
   - System calculates total allocated to each supplier.
3. Confirm: creates `RFQAward` rows (one per supplier portion).
4. System creates separate `PurchaseOrder` per awarded supplier.
5. System creates separate `Quote` per supplier (in buyer's org) if conversion is needed.

**Edge cases:**
- Some line items unawarded: buyer must resolve before finalising (each line item must be assigned to exactly one proposal).
- Supplier price mismatch: if line item was not in a supplier's proposal, the award cannot assign that line to them.
- Partial award to only one supplier: system treats it as a full award (simplification).

---

## 11. Purchase Orders

**Flow (single award PO):**
1. Buyer awards proposal → `MarketplaceProposal.status = SELECTED`.
2. API creates `PurchaseOrder`:
   - `poNumber` = sequential per org per year, generated race-safely using `POSequence` (same locking pattern as `QuoteSequence`). Format: `PO-{YYYY}-{NNNN}` (e.g. `PO-2027-0001`). The `POSequence` row is updated using `SELECT ... FOR UPDATE` within a transaction to prevent duplicate numbers from concurrent PO creation.
   - `lineItems` = from `MarketplaceProposal.lineItems`.
   - `total/subtotal/taxTotal` = from proposal.
   - `status = DRAFT`.
3. Buyer reviews PO (can edit delivery address, payment terms, delivery date).
4. Buyer issues PO: `POST /api/marketplace/purchase-orders/:id/issue`.
   - `status = ISSUED`, `issuedAt = now()`.
   - PO PDF generated.
   - Supplier emailed with PO PDF attachment.
   - Write `PO_ISSUED` audit entry.
5. API also creates a `Quote` in buyer's org (from `MarketplaceProposal.lineItems`).

**`MarketplaceAudit` append-only enforcement:**
Rows in `MarketplaceAudit` must never be updated or deleted. A Postgres trigger (`enforce_audit_immutable`) is recommended that raises an exception on any `UPDATE` or `DELETE` against this table (see database design). Additionally, a Prisma middleware should throw if `prisma.marketplaceAudit.update()` or `prisma.marketplaceAudit.delete()` is ever called from application code.

---

## 12. Independent Supplier Fulfilment

**Flow:**
1. Supplier receives PO notification.
2. Supplier acknowledges: `POST /api/marketplace/purchase-orders/:id/acknowledge`.
   - `status = ACKNOWLEDGED`.
   - Buyer notified.
3. Supplier fulfils order and delivers to buyer (physical delivery — iQuote does not track logistics).
4. Supplier marks fulfilled: `POST /api/marketplace/purchase-orders/:id/fulfil`.
   - `status = FULFILLED`.
   - `fulfilledAt = now()`.
   - Optional: attach delivery note (PDF/image upload).
   - Buyer notified: "Your order has been marked as delivered."
5. Buyer confirms receipt: `POST /api/marketplace/purchase-orders/:id/confirm-receipt`.
   - `status = ACKNOWLEDGED` (from buyer side).
   - Write `PO_FULFILLED` audit entry.
6. Payment confirmation: buyer records confirmation externally.
   - `POST /api/marketplace/purchase-orders/:id/payments` with method, reference, amount.
   - **iQuote does NOT hold or process this payment.**
7. Automatic confirmation grace period: if buyer doesn't confirm within 7 days of `FULFILLED`, system auto-confirms (configurable).

**Edge cases:**
- Supplier marks fulfilled but order not yet delivered: buyer disputes (see section 13).
- Supplier cannot fulfil (capacity issue, force majeure): supplier cancels via `POST /api/marketplace/purchase-orders/:id/cancel` with reason. Buyer notified; PO → CANCELLED. Buyer may need to issue a new RFQ.
- Partial delivery: supplier marks fulfilled with `partialDelivery = true` and quantity notes. Buyer can confirm partial and raise dispute for remainder.

---

## 13. Disputes

**Flow:**
1. Buyer clicks "Raise dispute" on a `FULFILLED` PO.
2. Dispute form:
   - Type: Delivery not received / Wrong item / Partial delivery / Quality issue.
   - Description (required, 2000 chars).
   - Evidence attachments (optional).
3. `Dispute` created with `status = OPEN`.
4. Supplier notified: "A dispute has been raised on PO #XYZ."
5. Superadmin notified (all disputes visible in marketplace moderation view).
6. Supplier responds via dispute comment (new `DisputeMessage` model, or reuse `QuoteMessage` pattern).
7. Resolution options:
   - Buyer and supplier agree → buyer marks "Resolved": `status = RESOLVED`.
   - Supplier not responding within 3 days → buyer escalates: `status = ESCALATED` → superadmin reviews.
8. Superadmin resolution: document decision; update `status = RESOLVED` with `resolution` text.

**What iQuote does NOT do in a dispute:**
- Does not adjudicate financial outcomes.
- Does not hold funds (so there's nothing to release or return).
- Does not debit supplier accounts.
- Superadmin can flag/deactivate a supplier profile for persistent dispute patterns.

---

## Sequence Diagram: RFQ → Award → PO Flow

```mermaid
sequenceDiagram
    participant Buyer
    participant System
    participant Supplier A
    participant Supplier B

    Buyer->>System: POST /api/marketplace/rfqs (scope, category, deadline)
    System-->>Buyer: RFQ created (DRAFT)
    Buyer->>System: POST /api/marketplace/rfqs/:id/publish
    System->>System: Run matching algorithm
    System-->>Buyer: Matched supplier list (5 suppliers)
    Buyer->>System: POST /api/marketplace/rfqs/:id/invite {supplierIds: [A, B]}
    System->>Supplier A: RFQInvitation (PENDING) + notification
    System->>Supplier B: RFQInvitation (PENDING) + notification

    Supplier A->>System: POST /api/marketplace/invitations/:id/accept
    System-->>Supplier A: Invitation ACCEPTED; proposal editor available
    Supplier A->>System: POST /api/marketplace/proposals (lineItems, timeline, total)
    System-->>Supplier A: Proposal SUBMITTED
    System-->>Buyer: Notification: "New proposal received"

    Supplier B->>System: POST /api/marketplace/invitations/:id/accept
    Supplier B->>System: POST /api/marketplace/proposals (lineItems, timeline, total)
    System-->>Buyer: Notification: "2 proposals received"

    Buyer->>System: GET /api/marketplace/rfqs/:id/proposals
    System-->>Buyer: [Proposal A, Proposal B] (BOTH proposals visible to buyer ONLY)

    Note over Supplier A, Supplier B: Neither supplier can see the other's proposal

    Buyer->>System: POST /api/marketplace/rfqs/:id/award {proposalId: A_id}
    System->>System: Proposal A → SELECTED
    System->>System: Proposal B → DECLINED
    System->>System: RFQ → AWARDED
    System->>System: Create PurchaseOrder (DRAFT)
    System->>System: Create Quote in buyer's org (DRAFT)
    System-->>Buyer: PO created; Quote created
    System-->>Supplier A: Notification: "Your proposal was selected"
    System-->>Supplier B: Notification: "Thank you — another provider was selected"

    Buyer->>System: POST /api/marketplace/purchase-orders/:id/issue
    System->>Supplier A: Email PO PDF
    System-->>Buyer: PO ISSUED

    Supplier A->>System: POST /api/marketplace/purchase-orders/:id/acknowledge
    Note over Supplier A: (Supplier delivers physically)
    Supplier A->>System: POST /api/marketplace/purchase-orders/:id/fulfil
    System-->>Buyer: Notification: "Order marked as delivered"
    Buyer->>System: POST /api/marketplace/purchase-orders/:id/confirm-receipt
    System->>System: PO → ACKNOWLEDGED; audit entry
    Buyer->>System: POST /api/marketplace/purchase-orders/:id/payments {method: MPESA, reference: ..., amount: ...}
    Note over Buyer, Supplier A: Payment is direct buyer-to-supplier; iQuote records confirmation only
```

---

## Edge Cases Register

| Scenario | Handling |
|---|---|
| Zero matching suppliers | Show "No verified suppliers found" + guidance; don't publish RFQ |
| All invited suppliers decline | RFQ remains OPEN; buyer can invite more suppliers |
| Proposal deadline passes with no proposals | RFQ → EXPIRED; buyer notified; can re-post |
| Buyer abandons RFQ mid-process | DRAFT RFQs auto-archived after 30 days of inactivity |
| Supplier submits after deadline | 409 error; submission blocked |
| Two suppliers submit identical total | Both shown; buyer chooses; no tie-breaking algorithm |
| Buyer wants to invite a supplier not in the matched list | Manual invite: buyer enters supplier's org ID or email; invites directly (bypasses matching) |
| Supplier verified but org suspended | Invitations blocked; existing invitations remain but supplier cannot respond |
| Buyer awards to unverified supplier | Blocked by API guard: `providerProfile.verificationStatus !== 'VERIFIED'` returns 403 |
| Currency mismatch (supplier KES, buyer USD) | Proposal stored with supplier's currency; comparison shows "Approx. USD X" note |
| Partial delivery confirmed | Buyer records partial delivery; can raise dispute for remainder; can issue new PO for balance |
| Supplier ghosts (no acknowledgement in 3 days) | System sends reminder; after 7 days, auto-cancels PO; buyer notified |
| RFQ with zero budget disclosed | Proposals shown without budget comparison warning |
| Multiple concurrent proposals from same supplier | Blocked: `@@unique([rfqId, providerOrganisationId])` on RFQInvitation; one invitation per supplier per RFQ |

