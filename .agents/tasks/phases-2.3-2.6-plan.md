# Implementation Plan — iQuote Marketplace Phases 2.3–2.6

## Codebase orientation (read before writing a single line)

- **Workspace root**: `c:\Amalgamate\Projects\Trends CORE Apps\iQuote`
- **API entry**: `api/src/index.ts` — single-file Express server (~5 200 lines). All routes, helpers, and types live here.
- **Schema**: `api/prisma/schema.prisma` — PostgreSQL, Prisma ORM.
- **Build** (API): `cd api && npx tsc --noEmit` (type-check) or `npm run build` (emit).
- **Test** (API): `cd api && npm test` → `vitest run`. Tests are in `api/tests/rfq.test.ts`. They need `DATABASE_URL` to run against PostgreSQL.
- **Type-check** (web): `cd web && npx tsc -b`.
- **Financial arithmetic**: always use the `roundMoney(value: number)` function defined at line 665 of `index.ts`.
- **Auth helper**: `getMarketplaceOrganisationForRoles(userId, roles[])` — defined at line 4577. Use for every marketplace endpoint.
- **Sequence pattern** (race-safe numbering): `tx.quoteSequence.upsert({ where: {…}, update: { nextNumber: { increment: 1 } }, create: {…} })` inside `prisma.$transaction`. Copy this exact pattern for `POSequence`.
- **Privacy rule**: every supplier/buyer query must be scoped to `organisationId` in the Prisma `where` clause, never in application code after the query.
- **Do NOT overwrite** any committed code. Only add or extend.

---

## What is already done (do not re-implement)

After reading `index.ts` and `schema.prisma`:

- **Phase 2.3 API** is **fully implemented**: all six endpoints exist
  (`GET /matches`, `POST /invite`, `GET /invitations`, `GET /invitations/:id`,
  `POST /invitations/:id/accept`, `POST /invitations/:id/decline`).
- **`RFQInvitation` schema** is fully migrated (migration `20261201020000_rfq_invitation`).
  It already has `rfqId`, `supplierOrgId`, `supplierProfileId`, `status`, `sentAt`,
  `respondedAt`, `declineReason`, `createdAt`, `acceptedAt`, `declinedAt`, `expiredAt`, `createdBy`,
  `@@unique([rfqId, supplierOrgId])`, `@@index([rfqId, status])`, `@@index([supplierOrgId, status])`.
  **The only missing fields** are `proposal MarketplaceProposal?` (added in phase 2.4) and
  nothing else — do NOT recreate or alter the existing columns.
- **`RFQ` schema** already has `invitations RFQInvitation[]`. Missing: `proposals MarketplaceProposal[]` and `purchaseOrders PurchaseOrder[]`.
- **`Organisation`** already has `rfqs RFQ[]` and `rfqInvitations RFQInvitation[]`. Missing: `purchaseOrders PurchaseOrder[]`.
- **`SupplierInbox.tsx`** and **`RFQPanel.tsx`** are complete for phase 2.3. Do not rewrite them; only add `ProposalForm` wiring in step 7 and award + PO links in step 10/11.

---

## Plan

- [ ] 1. Add `MarketplaceProposal`, `ProposalRevision`, `MarketplaceAudit`, `PurchaseOrder`,
         and `POSequence` models to `schema.prisma`.

      Add the five models in the order below, after the existing `RFQInvitation` model.
      Also add back-relation fields to existing models.

      **Exact additions to existing models** (do not touch any other field):

      To `RFQ`:
      ```
      proposals      MarketplaceProposal[]
      purchaseOrders PurchaseOrder[]
      ```

      To `RFQInvitation`:
      ```
      proposal MarketplaceProposal?
      ```

      To `Organisation`:
      ```
      purchaseOrders PurchaseOrder[]
      ```

      **New model: `MarketplaceProposal`**
      ```prisma
      model MarketplaceProposal {
        id             String            @id @default(cuid())
        rfqId          String
        rfq            RFQ               @relation(fields: [rfqId], references: [id], onDelete: Cascade)
        supplierOrgId  String
        invitationId   String            @unique
        invitation     RFQInvitation     @relation(fields: [invitationId], references: [id], onDelete: Cascade)
        status         String            @default("SUBMITTED")
        lineItems      Json
        notes          String?
        timeline       String?
        currency       String            @default("KES")
        subtotal       Decimal           @db.Decimal(14, 2)
        taxTotal       Decimal           @default(0) @db.Decimal(14, 2)
        total          Decimal           @db.Decimal(14, 2)
        submittedAt    DateTime          @default(now())
        withdrawnAt    DateTime?
        createdAt      DateTime          @default(now())
        updatedAt      DateTime          @updatedAt
        revisions      ProposalRevision[]

        @@unique([rfqId, supplierOrgId])
        @@index([rfqId, status])
        @@index([supplierOrgId, status])
      }
      ```

      **New model: `ProposalRevision`**
      ```prisma
      model ProposalRevision {
        id             String              @id @default(cuid())
        proposalId     String
        proposal       MarketplaceProposal @relation(fields: [proposalId], references: [id], onDelete: Cascade)
        revisionNumber Int
        lineItems      Json
        notes          String?
        timeline       String?
        subtotal       Decimal             @db.Decimal(14, 2)
        taxTotal       Decimal             @default(0) @db.Decimal(14, 2)
        total          Decimal             @db.Decimal(14, 2)
        submittedAt    DateTime            @default(now())
        submittedBy    String

        @@unique([proposalId, revisionNumber])
        @@index([proposalId, revisionNumber])
      }
      ```

      **New model: `MarketplaceAudit`**
      ```prisma
      model MarketplaceAudit {
        id             String   @id @default(cuid())
        rfqId          String?
        organisationId String
        actorId        String
        actorName      String
        event          String
        details        Json?
        createdAt      DateTime @default(now())

        @@index([rfqId, createdAt])
        @@index([organisationId, createdAt])
      }
      ```

      **New model: `PurchaseOrder`**
      ```prisma
      model PurchaseOrder {
        id              String       @id @default(cuid())
        organisationId  String
        organisation    Organisation @relation(fields: [organisationId], references: [id], onDelete: Cascade)
        rfqId           String?
        rfq             RFQ?         @relation(fields: [rfqId], references: [id], onDelete: SetNull)
        supplierOrgId   String
        proposalId      String?
        poNumber        String
        status          String       @default("ISSUED")
        lineItems       Json
        currency        String       @default("KES")
        subtotal        Decimal      @db.Decimal(14, 2)
        taxTotal        Decimal      @default(0) @db.Decimal(14, 2)
        total           Decimal      @db.Decimal(14, 2)
        notes           String?
        deliveryAddress String?
        requiredBy      DateTime?
        issuedAt        DateTime     @default(now())
        acknowledgedAt  DateTime?
        fulfilledAt     DateTime?
        cancelledAt     DateTime?
        createdAt       DateTime     @default(now())
        updatedAt       DateTime     @updatedAt

        @@unique([organisationId, poNumber])
        @@index([organisationId, status])
        @@index([supplierOrgId, status])
      }
      ```

      **New model: `POSequence`**
      ```prisma
      model POSequence {
        organisationId String
        organisation   Organisation @relation(fields: [organisationId], references: [id], onDelete: Cascade)
        year           Int
        nextNumber     Int          @default(0)

        @@id([organisationId, year])
      }
      ```

      Add `poSequences POSequence[]` to `Organisation`.

      Files: `api/prisma/schema.prisma`
      Verify: `cd api && npx prisma validate` — exits 0 with no errors.

---

- [ ] 2. Create the Prisma migration for all new schema additions.

      Run:
      ```
      cd api && npx prisma migrate dev --name marketplace_proposals_audit_po
      ```

      This emits one migration SQL file under `api/prisma/migrations/` covering all five new
      models and the back-relation fields added to `RFQ`, `RFQInvitation`, and `Organisation`.
      Review the generated SQL: confirm it creates the five tables with correct columns and
      indexes, and adds no unintended ALTER statements on pre-existing columns.

      Then regenerate the Prisma client:
      ```
      cd api && npx prisma generate
      ```

      Files: `api/prisma/migrations/<timestamp>_marketplace_proposals_audit_po/migration.sql`
      Verify: `cd api && npx prisma migrate status` — all migrations show "Applied".

---

- [ ] 3. Add `parseProposalInput` helper and proposal submission/revision endpoint logic
         to `index.ts` (phase 2.4 — supplier creates and revises proposals).

      Add all of the following after the existing `POST /api/marketplace/invitations/:id/decline`
      block (around line 5030). Follow the exact same pattern as `parseRfqInput`.

      **Helper `parseProposalInput`**: validates `lineItems` (array, 1–50 items, each with
      `description` (string), `quantity` (positive number), `unit` (string), `unitPrice`
      (non-negative number), `taxRate` (number 0–100 or null)), `notes` (string ≤ 4 000 chars,
      optional), `timeline` (string ≤ 500 chars, optional), `currency` (string, default `'KES'`).

      **Totals calculation** (use `roundMoney` for every arithmetic step):
      ```typescript
      function computeProposalTotals(items: ProposalLineItem[]) {
        const subtotal = roundMoney(items.reduce((s, l) => s + l.quantity * l.unitPrice, 0))
        const taxTotal = roundMoney(items.reduce((s, l) => s + l.quantity * l.unitPrice * (l.taxRate ?? 0) / 100, 0))
        return { subtotal, taxTotal, total: roundMoney(subtotal + taxTotal) }
      }
      ```

      **`POST /api/marketplace/invitations/:id/proposal`** (submit):
      - Auth: `getMarketplaceOrganisationForRoles(user.id, ['SUPPLIER', 'BOTH'])`.
      - Load `RFQInvitation` where `id = params.id AND supplierOrgId = actor.organisationId`.
        Return 404 if not found, 409 if `invitation.status !== 'ACCEPTED'`.
      - Check `invitation.rfq.status === 'OPEN'`; return 409 if not.
      - Check no existing proposal: `prisma.marketplaceProposal.findUnique({ where: { invitationId } })`.
        Return 409 "A proposal already exists for this invitation. Use PUT to revise." if found.
      - Parse body with `parseProposalInput`. Compute totals.
      - In a `$transaction`: create `MarketplaceProposal` with `revisionNumber`-less first revision
        (`revisions: { create: { revisionNumber: 1, lineItems, notes, timeline, ...totals, submittedAt: now, submittedBy: user.id } }`).
      - Return 201 `{ proposal }` (never include `supplierOrgId` of other orgs; this supplier sees only their own).

      **`PUT /api/marketplace/invitations/:id/proposal`** (revise):
      - Same auth and invitation checks as POST.
      - Load existing proposal where `invitationId = id AND supplierOrgId = actor.organisationId`.
        Return 404 if not found. Return 409 if `proposal.status === 'WITHDRAWN'` or if RFQ is not `'OPEN'`.
      - Parse and compute totals. In `$transaction`:
        - Count existing revisions: `revisionNumber = count + 1`.
        - Create new `ProposalRevision`.
        - `update` proposal with new `lineItems`, `notes`, `timeline`, totals, `updatedAt`.
      - Return 200 `{ proposal }`.

      **`DELETE /api/marketplace/invitations/:id/proposal`** (withdraw):
      - Same auth. Load proposal scoped to `supplierOrgId`.
      - Return 409 if already `WITHDRAWN` or RFQ is not `'OPEN'`.
      - Set `status = 'WITHDRAWN'`, `withdrawnAt = now`.
      - Return 200 `{ proposal: { id, status, withdrawnAt } }`.

      **`GET /api/marketplace/invitations/:id/proposal`** (supplier view own):
      - Same auth. Return `{ proposal }` scoped to `supplierOrgId`. Include `revisions`.
        Return 404 if no proposal exists.

      Files: `api/src/index.ts`
      Verify: `cd api && npx tsc --noEmit` — no TypeScript errors.

---

- [ ] 4. Add buyer-facing proposal view endpoint to `index.ts` (phase 2.4).

      **`GET /api/marketplace/rfqs/:id/proposals`** (buyer sees all non-withdrawn):
      - Auth: `getMarketplaceOrganisationForRoles(user.id, ['BUYER', 'BOTH'])`.
      - Load RFQ: `prisma.rFQ.findFirst({ where: { id, organisationId: actor.organisationId } })`.
        Return 404 if not found.
      - Query proposals:
        ```typescript
        prisma.marketplaceProposal.findMany({
          where: { rfqId: id, status: { not: 'WITHDRAWN' } },
          include: { revisions: { orderBy: { revisionNumber: 'desc' }, take: 1 } },
          orderBy: { submittedAt: 'asc' },
        })
        ```
      - **Privacy**: strip `contactEmail` and `contactPhone` from every result. The supplier's
        display name is loaded from `MarketplaceProfile` by `supplierOrgId`, but never expose
        raw contact info at this stage. Load display names in a separate query:
        ```typescript
        prisma.marketplaceProfile.findMany({
          where: { organisationId: { in: supplierOrgIds } },
          select: { organisationId: true, displayName: true },
        })
        ```
      - Return `{ proposals: [...] }`.

      Files: `api/src/index.ts`
      Verify: `cd api && npx tsc --noEmit` — no errors.

---

- [ ] 5. Add award endpoint to `index.ts` (phase 2.5).

      **`POST /api/marketplace/rfqs/:id/award`**:
      - Auth: `getMarketplaceOrganisationForRoles(user.id, ['BUYER', 'BOTH'])`.
      - Body: `{ awards: [{ proposalId }] }`. Validate: array, 1–10 items, each has
        `proposalId` string. Reject duplicates.
      - Load RFQ scoped to `organisationId`. Return 404 if not found.
        Return 409 if `rfq.status !== 'OPEN' && rfq.status !== 'CLOSED'`.
      - In `prisma.$transaction`:
        1. Load all SUBMITTED/non-WITHDRAWN proposals for the RFQ:
           ```typescript
           tx.marketplaceProposal.findMany({ where: { rfqId, status: { not: 'WITHDRAWN' } } })
           ```
        2. Validate every `proposalId` in `awards` exists in this RFQ's proposals.
           Return 400 if any is missing.
        3. Set awarded proposals to `status = 'AWARDED'`.
        4. Set all other non-withdrawn proposals to `status = 'REJECTED'`.
        5. Set `rfq.status = 'AWARDED'`.
        6. For each awarded proposal, load supplier `MarketplaceProfile` including
           `contactEmail` and `contactPhone` — these are **only revealed at award time**.
        7. Create one `MarketplaceAudit` entry:
           ```
           { rfqId, organisationId: actor.organisationId, actorId: user.id, actorName: user.name,
             event: 'RFQ_AWARDED', details: { awardedProposalIds, rfqId } }
           ```
      - Return:
        ```typescript
        { rfq: { id, status }, awarded: [{ proposalId, supplierOrgId, displayName, contactEmail, contactPhone }] }
        ```
        `contactEmail` and `contactPhone` are included **only** in this response.
        They are never returned from any other endpoint.

      Files: `api/src/index.ts`
      Verify: `cd api && npx tsc --noEmit` — no errors.

---

- [ ] 6. Add purchase order endpoints to `index.ts` (phase 2.6).

      Add a `generatePoNumber` helper modelled exactly on the `QuoteSequence` pattern:
      ```typescript
      async function generatePoNumber(tx: PrismaTypes.TransactionClient, organisationId: string): Promise<string> {
        const year = new Date().getFullYear()
        const seq = await tx.pOSequence.upsert({
          where: { organisationId_year: { organisationId, year } },
          update: { nextNumber: { increment: 1 } },
          create: { organisationId, year, nextNumber: 1 },
        })
        return `PO-${year}-${String(seq.nextNumber).padStart(4, '0')}`
      }
      ```

      **`POST /api/marketplace/rfqs/:id/purchase-orders`** (generate POs after award):
      - Auth: `getMarketplaceOrganisationForRoles(user.id, ['BUYER', 'BOTH'])`.
      - Load RFQ scoped to `organisationId`. Return 404 if not found.
        Return 409 if `rfq.status !== 'AWARDED'`.
      - Load all AWARDED proposals for the RFQ.
        Return 400 if none.
      - In `$transaction`: for each awarded proposal, call `generatePoNumber(tx, organisationId)`,
        then `tx.purchaseOrder.create({...})`. Use proposal `lineItems`, `currency`, `subtotal`,
        `taxTotal`, `total` directly (already computed with `roundMoney` at submission time).
        Set `poNumber`, `rfqId`, `supplierOrgId = proposal.supplierOrgId`,
        `proposalId = proposal.id`, `status = 'ISSUED'`.
      - Return 201 `{ purchaseOrders: [...] }`.

      **`GET /api/purchase-orders`** (buyer lists own):
      - Auth: `requireAuth`. Scope: `organisationId`.
      - Paginate (`page`, `limit` ≤ 100). Return `{ purchaseOrders, hasMore }`.

      **`GET /api/purchase-orders/:id`** (buyer or supplier views):
      - Auth: `requireAuth`. Load PO:
        ```typescript
        prisma.purchaseOrder.findFirst({
          where: { id, OR: [{ organisationId }, { supplierOrgId: organisationId }] },
        })
        ```
      - Return 404 if not found.

      **`POST /api/purchase-orders/:id/acknowledge`** (supplier):
      - Auth: `getMarketplaceOrganisationForRoles(user.id, ['SUPPLIER', 'BOTH'])`.
      - Load PO where `id AND supplierOrgId = actor.organisationId`.
        Return 409 if `status !== 'ISSUED'`.
      - Set `status = 'ACKNOWLEDGED'`, `acknowledgedAt = now`.
      - Return 200 `{ purchaseOrder }`.

      **`POST /api/purchase-orders/:id/fulfil`** (supplier):
      - Same auth. Load PO scoped to `supplierOrgId`.
        Return 409 if `status !== 'ACKNOWLEDGED'`.
      - Set `status = 'FULFILLED'`, `fulfilledAt = now`.
      - Return 200 `{ purchaseOrder }`.

      **`POST /api/purchase-orders/:id/cancel`** (buyer):
      - Auth: `getMarketplaceOrganisationForRoles(user.id, ['BUYER', 'BOTH'])`.
      - Load PO scoped to `organisationId` (buyer's org).
        Return 409 if `status` is not `'ISSUED'` or `'ACKNOWLEDGED'`.
      - Set `status = 'CANCELLED'`, `cancelledAt = now`.
      - Return 200 `{ purchaseOrder }`.

      Files: `api/src/index.ts`
      Verify: `cd api && npx tsc --noEmit` — no errors.

---

- [ ] 7. Create `web/src/ProposalForm.tsx` and wire it into `SupplierInbox.tsx`.

      **`ProposalForm.tsx`** — a supplier form for submitting or revising a proposal:
      - Props: `invitationId: string`, `rfq: InvitationDetail['rfq']`,
        `existing: Proposal | null` (null on first submit), `onSaved: (proposal: Proposal) => void`,
        `onCancel: () => void`.
      - State: `lineItems` mirroring the RFQ's line items pre-populated from `rfq.lineItems`
        (description pre-filled, quantity and unit from RFQ, `unitPrice` and `taxRate` blank).
        `notes`, `timeline`, `currency` (defaults to `rfq.currency`).
      - Compute `subtotal`, `taxTotal`, `total` **client-side** as the user types, using the same
        rounding formula (`Math.round((v + Number.EPSILON) * 100) / 100`) for display only.
        The server recomputes authoritatively on save.
      - On submit: `POST` or `PUT /api/marketplace/invitations/:invitationId/proposal`.
        Call `onSaved` with the returned proposal.
      - Withdraw button (only shown when `existing && existing.status !== 'WITHDRAWN'`):
        `DELETE /api/marketplace/invitations/:invitationId/proposal`, then `onSaved`.

      **Wire into `SupplierInbox.tsx`**:
      - Add `Proposal` type and `proposalsByInvitationId` state (`Record<string, Proposal>`).
      - After an invitation is `ACCEPTED` and the detail panel is expanded, show a
        "Submit proposal" button (when no proposal exists) or "Revise proposal" / "View proposal"
        (when one exists). Clicking toggles `ProposalForm` inline.
      - Load the existing proposal on detail expand:
        `GET /api/marketplace/invitations/:id/proposal` — catch 404 gracefully (no proposal yet).

      Do not rewrite the existing accept/decline logic. Only add proposal state and the
      conditional `ProposalForm` render.

      Files: `web/src/ProposalForm.tsx` (new), `web/src/SupplierInbox.tsx` (extend)
      Verify: `cd web && npx tsc -b` — no TypeScript errors.

---

- [ ] 8. Create `web/src/ProposalComparison.tsx` with award flow, and wire into `RFQPanel.tsx`.

      **`ProposalComparison.tsx`** — buyer comparison table:
      - Props: `rfqId: string`, `rfq: RFQ`, `onAwarded: (rfq: RFQ) => void`.
      - On mount: `GET /api/marketplace/rfqs/:rfqId/proposals` → display a table with columns:
        Supplier (display name), Status, Timeline, Subtotal, Tax, **Total**, Notes, Revisions.
      - Each row has a checkbox (award selector). Checkboxes are only enabled for `SUBMITTED`
        proposals and only when `rfq.status` is `'OPEN'` or `'CLOSED'`.
      - "Award selected" button: disabled unless at least one proposal is checked.
        On click: `POST /api/marketplace/rfqs/:rfqId/award` with
        `{ awards: selectedProposalIds.map(id => ({ proposalId: id })) }`.
        On success: show awarded suppliers' `displayName` and newly-revealed `contactEmail` /
        `contactPhone` in a results panel, then call `onAwarded(rfq)`.
      - Display supplier contact info (email, phone) **only** in the award success panel.
        No other part of this component shows contact info.

      **Wire into `RFQPanel.tsx`** (detail mode):
      - Import `ProposalComparison`. Add `proposalsVisible` boolean state.
      - In the detail-mode action bar, when `selected.status === 'OPEN' || selected.status === 'CLOSED'`,
        add a "View proposals" button that sets `proposalsVisible = true`.
      - When `proposalsVisible`, render `<ProposalComparison rfqId={selected.id} rfq={selected}
        onAwarded={(updated) => { setSelected(updated); void loadRFQs(1) }} />`.
      - Do not modify any other detail-mode logic.

      Files: `web/src/ProposalComparison.tsx` (new), `web/src/RFQPanel.tsx` (extend)
      Verify: `cd web && npx tsc -b` — no TypeScript errors.

---

- [ ] 9. Create `web/src/PurchaseOrdersPanel.tsx` and wire into the marketplace navigation.

      **`PurchaseOrdersPanel.tsx`** — buyer PO list and detail:
      - Renders a paginated list of the buyer's purchase orders via `GET /api/purchase-orders`.
      - Columns: PO Number, Supplier (display name from `supplierOrgId` — load from
        `/api/marketplace/rfqs/:rfqId/matches` is not needed here; display the `supplierOrgId`
        label or a loaded `displayName`), Status badge, Total, Required By, Issued At.
      - Status badges: `ISSUED` (neutral), `ACKNOWLEDGED` (info), `FULFILLED` (success),
        `CANCELLED` (danger). Follow the `rfq-status status-{status.toLowerCase()}` class pattern
        already used in `RFQPanel.tsx`.
      - Click a row to show detail: `GET /api/purchase-orders/:id`. Detail shows all fields
        plus a line-items table.
      - Supplier view: when the caller is a supplier, the same component can be reused by
        switching to query `/api/purchase-orders` (the backend returns POs where
        `supplierOrgId = organisationId`). Pass `role: 'buyer' | 'supplier'` prop to control
        which actions to display.
      - Buyer actions in detail: "Cancel" button (calls `POST /api/purchase-orders/:id/cancel`),
        visible only when `status === 'ISSUED' || status === 'ACKNOWLEDGED'`.
      - Supplier actions in detail: "Acknowledge" (`POST …/acknowledge`) when `ISSUED`;
        "Mark fulfilled" (`POST …/fulfil`) when `ACKNOWLEDGED`.

      **Wire into marketplace navigation**: find the component that renders the buyer
      marketplace workspace (search `index.ts` for `QuoteWorkspace` or look for the top-level
      tab/panel that hosts `RFQPanel`). Import `PurchaseOrdersPanel` and add a "Purchase Orders"
      tab/button alongside the RFQ panel button. Use the same nav-tab pattern already in use.
      If no such nav wrapper exists yet, add it to the same file that imports `RFQPanel`.

      Files: `web/src/PurchaseOrdersPanel.tsx` (new), and the file that hosts the marketplace
      navigation (determine by searching `import.*RFQPanel` in the web source).
      Verify: `cd web && npx tsc -b` — no TypeScript errors.

---

- [ ] 10. Add new tests to `api/tests/rfq.test.ts` covering the new phases.

       **Do not modify or delete any existing test.** Append a new `describe` block named
       `'Marketplace proposals, awards, and purchase orders'`.

       Write the following `it` cases inside that block:

       1. **Supplier A cannot see Supplier B's proposal**
          - Create an open RFQ, invite supplierA and supplierB, have both accept.
          - SupplierA submits a proposal via `POST /api/marketplace/invitations/:invitationAId/proposal`.
          - SupplierB calls `GET /api/marketplace/invitations/:invitationAId/proposal`
            (supplierA's invitation ID). Expect 404.
          - SupplierB calls their own proposal GET — expect 404 (no proposal submitted yet).

       2. **Award flow: proposal statuses update and audit entry is created**
          - Create an open RFQ, invite supplierA and supplierB, both accept and submit proposals.
          - Buyer calls `POST /api/marketplace/rfqs/:rfqId/award` with `supplierA`'s `proposalId`.
          - Expect 200. Expect `awarded[0]` has `contactEmail` field (now revealed).
          - Load supplierA's proposal via `GET /api/marketplace/invitations/:id/proposal` →
            expect `status = 'AWARDED'`.
          - Load supplierB's proposal → expect `status = 'REJECTED'`.
          - Load RFQ as buyer → expect `rfq.status = 'AWARDED'`.
          - Query `prisma.marketplaceAudit.findFirst({ where: { rfqId, event: 'RFQ_AWARDED' } })`
            directly → expect the row exists (this is the only place a direct DB assertion is
            acceptable; it mirrors the pattern used for `rfqId` assertions in the existing tests).

       3. **PO number format and sequence correctness**
          - After awarding, call `POST /api/marketplace/rfqs/:rfqId/purchase-orders`.
          - Expect 201. Expect `purchaseOrders[0].poNumber` matches `/^PO-\d{4}-\d{4}$/`.
          - Call again on a second awarded RFQ — expect the sequence number increments
            (`PO-YYYY-0002`).

       4. **Buyer cannot see another buyer's POs**
          - buyerA creates POs from an awarded RFQ.
          - buyerB calls `GET /api/purchase-orders` → response list must not contain buyerA's PO IDs.
          - buyerB calls `GET /api/purchase-orders/:poId` where `poId` is buyerA's → expect 404.

       Include `beforeAll` / `afterAll` teardown that deletes only the test-created resources
       (follow the pattern at the top of the existing test file).

       Files: `api/tests/rfq.test.ts`
       Verify: `cd api && DATABASE_URL=$DATABASE_URL npm test` — all tests pass, including all
       pre-existing ones.

---

- [ ] 11. Run full verification and fix any failures.

       Run all checks in sequence:

       ```
       cd c:\Amalgamate\Projects\Trends CORE Apps\iQuote\api
       npx prisma migrate dev
       npx prisma generate
       npx tsc --noEmit
       npm test
       ```

       ```
       cd c:\Amalgamate\Projects\Trends CORE Apps\iQuote\web
       npx tsc -b
       ```

       Fix every error before moving to the commit step. Common failure modes:
       - **Migration drift**: if `prisma migrate dev` prompts about schema drift, check that
         no manual edits were made to `schema.prisma` before `prisma generate` was run after
         the previous migration.
       - **TypeScript errors**: Prisma type names follow the model name exactly —
         `prisma.marketplaceProposal`, `prisma.proposalRevision`, `prisma.marketplaceAudit`,
         `prisma.purchaseOrder`, `prisma.pOSequence`. Note the casing: `pOSequence` not
         `poSequence` (Prisma lowercases the first character).
       - **Test failures on `DATABASE_URL`**: tests are skipped when `DATABASE_URL` is unset;
         this is expected in CI environments without a database.

       Files: any file with a TypeScript error.
       Verify: all four commands exit 0.

---

- [ ] 12. Commit all changes.

       ```
       git -C "c:\Amalgamate\Projects\Trends CORE Apps\iQuote" add -A
       git -C "c:\Amalgamate\Projects\Trends CORE Apps\iQuote" commit -m "feat: phases 2.3-2.6 — invitations, proposals, awards and purchase orders"
       ```

       Verify: `git -C "c:\Amalgamate\Projects\Trends CORE Apps\iQuote" log --oneline -1`
       shows the new commit.

---

## Key rules summary (apply throughout every step)

| Rule | Detail |
|---|---|
| `roundMoney` for all money | Use `roundMoney(value: number)` defined in `index.ts` for every financial arithmetic expression. |
| Privacy at query level | Scope every Prisma query to `supplierOrgId = actor.organisationId` (supplier) or `organisationId = actor.organisationId` (buyer). Never filter in memory after a broad query. |
| `contactEmail`/`contactPhone` gated | These fields from `MarketplaceProfile` are only exposed in the `POST /award` response body. Strip them from every other response. |
| `MarketplaceAudit` append-only | Never call `update` or `delete` on `MarketplaceAudit`. Never add `updatedAt` to this model. |
| `POSequence` transaction | The PO number must be generated inside a `$transaction` using the `upsert` + `increment` pattern — identical to `QuoteSequence`. |
| Extend, never overwrite | `SupplierInbox.tsx` and `RFQPanel.tsx` already work for phase 2.3. Add new state and JSX; do not replace existing state or handlers. |
| Ordering matters | Each step depends on the previous. Run `prisma generate` (step 2) before writing any TypeScript that uses the new Prisma models (steps 3–6). Run `tsc --noEmit` after each step. |
