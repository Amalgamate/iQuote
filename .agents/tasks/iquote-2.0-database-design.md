# iQuote 2.0 — Target Database Design

> **Status:** Planning document. No schema changes have been made.
> **Source:** Verified against `api/prisma/schema.prisma` (35 models as of migration `20261129010000_delivery_suppressed_at`).
> **PostgreSQL version:** 16 (production), 18.1 (local dev)
> **ORM:** Prisma 5.22

---

## Model Classification

### Models to Retain (unchanged)
| Model | Reason |
|---|---|
| `Session` | Auth is working; no changes needed |
| `SignupVerification` | OTP flow is working |
| `BillingPayment` | Subscription payment ledger; correct |
| `PlatformPlanPrice` | Admin-configurable; correct |
| `PlatformNcbaConfig` | Singleton credentials; correct |
| `QuoteTemplate` | Working; version field not yet used |
| `QuoteLine` | Correct; Decimal precision adequate |
| `QuoteMessage` | Working |
| `QuoteDelivery` | Working |
| `QuoteSequence` | Race-safe sequential numbering; correct |
| `LoginAttempt` | DB-backed rate limiting; correct |
| `WebhookEvent` | Resend deduplication; correct |
| `SuperadminAuditEvent` | Immutable audit log; correct |
| `TenantEmailSettings` | Per-org Resend config; correct |
| `TenantPaymentSettings` | Per-org NCBA config; correct |
| `JobMilestone` | Working |
| `JobActivity` | Immutable audit; correct |
| `JobAttachment` | Authenticated download; correct |
| `JobCost` | Multi-currency cost ledger; correct |
| `InvoiceDelivery` | Working |
| `ReceiptDelivery` | Working |
| `Payment` | Idempotent payment recording; correct |
| `InvoicePaymentAttempt` | M-Pesa STK tracking; correct |
| `PaymentRefund` | Append-only ledger; correct |
| `PaymentAllocation` | Append-only ledger; correct |
| `InvoiceReconciliation` | Manual correction ledger; correct |

### Models to Modify
| Model | Changes |
|---|---|
| `User` | Rename `organisationId` → `activeOrganisationId`; add `OrganisationMembership` relation |
| `Organisation` | Add `type` field (`PERSONAL`, `BUSINESS`, `INSTITUTIONAL`); add marketplace relations |
| `Subscription` | Add marketplace entitlement fields; add `aiDraftUsed Int` counter |
| `ServiceItem` | Add optional `supplierId FK → Supplier`; existing 15 new fields retained |
| `Customer` | Add `externalRef String?` for marketplace cross-org customer linking |
| `Quote` | Add `rfqProposalId String?` FK → `MarketplaceProposal` (for converted proposals) |
| `Invoice` | Add `purchaseOrderId String?` FK → `PurchaseOrder` |
| `Job` | Add `purchaseOrderId String?` FK → `PurchaseOrder` |
| `Notification` | Add `notificationType String` discriminator; expand FK relations |
| `TeamInvitation` | Deprecate in favour of `OrganisationMembership` invitation flow |

### New Models to Introduce
| Model | Phase | Purpose |
|---|---|---|
| `OrganisationMembership` | Phase 0.4 | Multi-org membership junction table |
| `AiDraftLog` | Phase 1.2 | AI draft request log (append-only, 90-day retention) |
| `IndustryPack` | Phase 1.5 | DB-backed industry pack definitions |
| `IndustryPackItem` | Phase 1.5 | Pack items with `source: SYSTEM\|TENANT` provenance flag |
| `IndustryPackTemplate` | Phase 1.5 | Pack templates (seeds QuoteTemplate on registration) |
| `MarketplaceProfile` | Phase 2.1 | Cross-tenant marketplace registration |
| `RFQ` | Phase 2.2 | Request for Quotation |
| `RFQLineItem` | Phase 2.2 | Structured line items on an RFQ (first-class model, not embedded JSON) |
| `RFQInvitation` | Phase 2.3 | Private invitation to a supplier |
| `MarketplaceProposal` | Phase 2.4 | Supplier's response to an RFQ (supports multiple revisions) |
| `ProposalRevision` | Phase 2.4 | Append-only negotiation history per proposal |
| `RFQAward` | Phase 2.5 | Partial award (line item → proposal mapping) |
| `MarketplaceAudit` | Phase 2.9 | Immutable marketplace action audit trail (Postgres trigger enforced) |
| `PurchaseOrder` | Phase 2.6 | Formal purchase order after award |
| `PurchaseOrderItem` | Phase 2.6 | Line items on a PO |
| `POSequence` | Phase 2.6 | Race-safe PO number sequence (analogous to `QuoteSequence`) |
| `Dispute` | Phase 2.8 | Buyer-raised dispute on a PO |
| `PremiumListing` | Phase 3.2 | Supplier pays for elevated ranking |
| `PaymentConfirmation` | Phase 3.3 | Buyer records external payment to supplier |
| `Requisition` | Phase 4.2 | Institutional purchase request |
| `RequisitionApproval` | Phase 4.2 | Approval chain decision record |
| `BudgetCode` | Phase 4.3 | Budget line items for institutional buyers |

### Models to Consolidate
| Current | Proposed | Reason |
|---|---|---|
| `User.teamRole` + `TeamInvitation.role` + `User.organisationId` | `OrganisationMembership` | Multi-org requires a proper junction |
| Hardcoded `industry-packs.ts` | `IndustryPack` + `IndustryPackItem` | Admin-configurable, no-redeploy maintenance |

### Deprecated Models to Remove (after migration)
| Model | When | Condition |
|---|---|---|
| `User.organisationId` → renamed `User.activeOrganisationId` | Phase 0.4a backfill (NOT deleted) | Rename with backfill; kept as a nullable pointer to the user's active org. Any existing non-null value backfilled to `activeOrganisationId`. This is a rename and backfill, not a deletion. |
| `User.teamRole` (column) | After Phase 0.4 | Replaced by `OrganisationMembership.role` |

---

## Complete Target Schema

### Core Identity

```prisma
model User {
  id                    String                   @id @default(cuid())
  name                  String
  email                 String                   @unique
  passwordHash          String
  role                  String                   @default("USER")  // USER | SUPERADMIN
  mfaSecret             String?
  mfaEnabled            Boolean                  @default(false)
  mfaEnabledAt          DateTime?
  createdAt             DateTime                 @default(now())
  updatedAt             DateTime                 @updatedAt
  emailVerifiedAt       DateTime?
  // Phase 0.4: multi-org. Null until user selects an org. Remains pointing at "current" org.
  activeOrganisationId  String?
  activeOrganisation    Organisation?            @relation("ActiveOrg", fields: [activeOrganisationId], references: [id])
  ownedOrganisation     Organisation?            @relation("OrganisationOwner")
  memberships           OrganisationMembership[]
  sessions              Session[]
  customers             Customer[]
  quotes                Quote[]
  jobs                  Job[]
  jobCosts              JobCost[]
  sentInvitations       TeamInvitation[]
  notifications         Notification[]
  authoredQuoteMessages QuoteMessage[]
}

model OrganisationMembership {
  id             String       @id @default(cuid())
  userId         String
  user           User         @relation(fields: [userId], references: [id], onDelete: Cascade)
  organisationId String
  organisation   Organisation @relation(fields: [organisationId], references: [id], onDelete: Cascade)
  role           TeamRole                        // OWNER | ADMIN | MEMBER
  joinedAt       DateTime     @default(now())
  invitedBy      String?

  // C1 / M1 fix: three-tier resolution requires a deterministic tie-break.
  // The three-tier helper (see api-architecture.md) uses:
  //   ORDER BY role = 'OWNER' DESC, joinedAt ASC, id ASC
  // Multiple OWNERs are permitted (PO-11); at least one must always exist (enforced at application level).

  @@unique([userId, organisationId])
  @@index([userId, role])
  @@index([organisationId, role])
}

// NOTE (Phase 0.4a): User.organisationId is renamed to User.activeOrganisationId.
// This is a rename + backfill migration — NOT a deletion.
// The column remains as a nullable pointer to the user's currently active org.
// Migration steps:
//   1. Add nullable column activeOrganisationId.
//   2. Backfill: UPDATE "User" SET "activeOrganisationId" = "organisationId" WHERE "organisationId" IS NOT NULL.
//   3. Build OrganisationMembership rows from User.organisationId values.
//   4. Drop organisationId column.
//   5. Run resolution-continuity regression test (see testing-strategy.md §Phase 0.4).
// Phase: 0.4a

model Organisation {
  id                  String               @id @default(cuid())
  subdomain           String?              @unique
  // Phase 2: PERSONAL = individual buyer (no business), BUSINESS = SME, INSTITUTIONAL = NGO/school/gov
  type                String               @default("BUSINESS")
  name                String?
  email               String?
  phone               String?
  country             String?
  businessType        String?
  currency            String               @default("KES")
  defaultTaxRate      Decimal?             @db.Decimal(5, 2)
  quotePrefix         String?
  logoUrl             String?
  logoWidth           Int?
  logoHeight          Int?
  website             String?
  paymentInstructions String?
  terms               String?
  documentDesign      Json?
  kraPin              String?
  vatNumber           String?
  address             String?
  status              String               @default("ACTIVE")
  suspendedAt         DateTime?
  suspendedByEmail    String?
  suspensionReason    String?
  suspensionCode      String?
  restoredAt          DateTime?
  restoredByEmail     String?
  archivedAt          DateTime?
  archivedByEmail     String?
  archiveReason       String?
  statusBeforeArchive String?
  unarchivedAt        DateTime?
  unarchivedByEmail   String?
  createdAt           DateTime             @default(now())
  updatedAt           DateTime             @updatedAt
  ownerId             String               @unique
  owner               User                 @relation("OrganisationOwner", fields: [ownerId], references: [id])
  activeUsers         User[]               @relation("ActiveOrg")
  memberships         OrganisationMembership[]
  // ... (all existing relations retained)
  marketplaceProfile  MarketplaceProfile?

  @@index([status, archivedAt])
  @@index([type, status])
}
```

### Subscription and Entitlements

```prisma
model Subscription {
  id                  String       @id @default(cuid())
  organisationId      String       @unique
  organisation        Organisation @relation(fields: [organisationId], references: [id], onDelete: Cascade)
  plan                String       @default("STARTER")
  status              String       @default("TRIALING")
  billingInterval     String       @default("MONTHLY")
  trialStartedAt      DateTime     @default(now())
  trialEndsAt         DateTime
  currentPeriodEndsAt DateTime?
  simulated           Boolean      @default(true)
  trialQuotesUsed     Int          @default(0)
  trialInvoicesUsed   Int          @default(0)
  // Phase 1.2: AI draft usage counter (per month, like quotes)
  aiDraftUsedThisMonth Int         @default(0)
  aiDraftMonthStart   DateTime?
  createdAt           DateTime     @default(now())
  updatedAt           DateTime     @updatedAt
}
```

### Product Catalogue

```prisma
// Existing — retain with additions
model ServiceItem {
  id             String       @id @default(cuid())
  organisationId String
  organisation   Organisation @relation(fields: [organisationId], references: [id], onDelete: Cascade)
  name           String
  category       String
  kind           String       @default("SERVICE")  // SERVICE | PRODUCT
  description    String?
  unit           String       @default("job")
  defaultPrice   Decimal      @default(0) @db.Decimal(14, 2)
  defaultTaxRate Decimal?     @db.Decimal(5, 2)
  active         Boolean      @default(true)
  isStarter      Boolean      @default(false)
  // Product metadata (migration 20261128000000)
  // CONFIRMED: All 15 fields below already exist in production from migration 20261128000000.
  // Do NOT propose adding them again. They are listed here for schema completeness.
  sku            String?
  isbn           String?
  publisher      String?
  subcategory    String?
  supplierName   String?       // free-text supplier name (Phase 1.4: optionally linked)
  supplierId     String?       // Phase 1.4: FK → Supplier
  supplier       Supplier?     @relation(fields: [supplierId], references: [id], onDelete: SetNull)
  supplierSku    String?
  costPrice      Decimal?     @db.Decimal(14, 2)
  imageUrl       String?
  gradeLevel     String?
  variant        String?
  barcode        String?
  trackStock     Boolean      @default(false)
  stockQty       Int?
  reorderLevel   Int?
  createdAt      DateTime     @default(now())
  updatedAt      DateTime     @updatedAt

  @@unique([organisationId, category, name])
  @@index([organisationId, active, category])
}

// Tenant-scoped supplier contact book (Phase 1.4 — DIFFERENT from marketplace MarketplaceProfile)
// M3 / PO-2: This model is the TENANT contact book (like a Customer). It is NOT the marketplace
// supplier identity — that is MarketplaceProfile. These are two separate models with different
// lifecycles and owners.
// CONFIRMED: This model already exists from migration 20261128000000. Do NOT recreate it.
// RENAME NOTE: Rename to SupplierContact in Phase 1.4 (data migration; no API exists yet for
// /api/suppliers, so this is low-risk). The rename is recommended before Phase 2 is built to
// eliminate naming ambiguity with MarketplaceProfile.
model Supplier {
  id             String       @id @default(cuid())
  organisationId String
  organisation   Organisation @relation(fields: [organisationId], references: [id], onDelete: Cascade)
  name           String
  contactName    String?
  email          String?
  phone          String?
  address        String?
  website        String?
  notes          String?
  active         Boolean      @default(true)
  archivedAt     DateTime?    // Phase 1.4 addition
  serviceItems   ServiceItem[]  // Phase 1.4: items linked to this supplier
  createdAt      DateTime     @default(now())
  updatedAt      DateTime     @updatedAt

  @@unique([organisationId, name])
  @@index([organisationId, active])
}

// Phase 1.5: DB-backed industry pack definitions
model IndustryPack {
  id             String             @id @default(cuid())
  slug           String             @unique
  name           String
  matchKeywords  Json               @default("[]")  // string array for getIndustryPack() matching
  active         Boolean            @default(true)
  sortOrder      Int                @default(0)
  items          IndustryPackItem[]
  templates      IndustryPackTemplate[]
  createdAt      DateTime           @default(now())
  updatedAt      DateTime           @updatedAt
}

model IndustryPackItem {
  id             String       @id @default(cuid())
  packId         String
  pack           IndustryPack @relation(fields: [packId], references: [id], onDelete: Cascade)
  name           String
  category       String
  subcategory    String?
  kind           String       @default("SERVICE")
  unit           String       @default("job")
  defaultPrice   Decimal?     @db.Decimal(14, 2)
  description    String?
  isbn           String?
  publisher      String?
  gradeLevel     String?
  sortOrder      Int          @default(0)
  // m2 fix: provenance flag — SYSTEM items are platform-seeded; TENANT items are
  // added by a tenant and must NEVER be overwritten by a re-seed operation.
  source         String       @default("SYSTEM")  // SYSTEM | TENANT

  @@index([packId, category])
}

model IndustryPackTemplate {
  id             String       @id @default(cuid())
  packId         String
  pack           IndustryPack @relation(fields: [packId], references: [id], onDelete: Cascade)
  name           String
  description    String
  workflow       String
  lineItems      Json
  defaultNotes   String?
  defaultTerms   String?
}
```

### AI Capabilities

```prisma
// Phase 1.2: append-only log of AI draft requests
// RETENTION: Rows older than 90 days must be purged (scheduled job or Postgres pg_cron).
// DATA PROTECTION: userText may contain PII (customer names, pricing). Treat under Kenya
// Data Protection Act 2019. Do not expose in superadmin UIs without redaction.
// Purge rule: DELETE FROM "AiDraftLog" WHERE "createdAt" < NOW() - INTERVAL '90 days';
model AiDraftLog {
  id             String   @id @default(cuid())
  organisationId String
  userId         String
  userText       String   @db.Text
  rawResponse    Json
  validatedOk    Boolean
  tokensUsed     Int?
  model          String   @default("claude-3-5-haiku")
  createdAt      DateTime @default(now())

  @@index([organisationId, createdAt])
}
```

### Marketplace Models (Phase 2)

```prisma
// Phase 2.1: Cross-tenant marketplace participation profile
model MarketplaceProfile {
  id                 String   @id @default(cuid())
  organisationId     String   @unique
  organisation       Organisation @relation(fields: [organisationId], references: [id], onDelete: Cascade)
  role               String   @default("BUYER")   // BUYER | SUPPLIER | BOTH
  serviceCategories  Json     @default("[]")       // string[]
  coverageAreas      Json     @default("[]")       // string[]
  capacityPerMonth   Int?
  verificationStatus String   @default("UNVERIFIED")  // UNVERIFIED | PENDING | VERIFIED | REJECTED
  verifiedAt         DateTime?
  verifiedBy         String?
  pilotCohort        Boolean  @default(false)
  active             Boolean  @default(true)
  // Phase 3.2: premium listing expiry
  premiumUntil       DateTime?
  createdAt          DateTime @default(now())
  updatedAt          DateTime @updatedAt

  rfqsCreated        RFQ[]             @relation("BuyerRFQs")
  invitations        RFQInvitation[]   @relation("ProviderInvitations")
  proposals          MarketplaceProposal[] @relation("ProviderProposals")

  @@index([role, active, verificationStatus])
  @@index([pilotCohort, active])
  @@index([premiumUntil])
}

enum RFQStatus {
  DRAFT
  OPEN
  CLOSED
  AWARDED
  EXPIRED
}

// Phase 2.2: Request for Quotation
model RFQ {
  id                   String     @id @default(cuid())
  buyerOrganisationId  String
  buyerOrganisation    Organisation @relation("BuyerOrg", fields: [buyerOrganisationId], references: [id], onDelete: Cascade)
  buyerProfileId       String
  buyerProfile         MarketplaceProfile @relation("BuyerRFQs", fields: [buyerProfileId], references: [id])
  buyerCustomerId      String?
  scope                String     @db.Text
  category             String
  location             String
  timingNeeded         String
  timingFlexibility    String?
  budgetMin            Decimal?   @db.Decimal(14, 2)
  budgetMax            Decimal?   @db.Decimal(14, 2)
  budgetVisible        Boolean    @default(true)
  attachments          Json       @default("[]")
  deadline             DateTime
  eligibilityNotes     String?
  currency             String     @default("KES")
  status               RFQStatus  @default(DRAFT)
  createdBy            String
  createdAt            DateTime   @default(now())
  updatedAt            DateTime   @updatedAt
  closedAt             DateTime?
  awardedAt            DateTime?

  invitations          RFQInvitation[]
  proposals            MarketplaceProposal[]
  purchaseOrders       PurchaseOrder[]
  auditEntries         MarketplaceAudit[]
  lineItems            RFQLineItem[]

  @@index([buyerOrganisationId, status, createdAt])
  @@index([category, status, deadline])
  @@index([status, deadline])
}

enum InvitationStatus {
  PENDING
  ACCEPTED
  DECLINED
  EXPIRED
}

// Phase 2.2: Structured RFQ line items — first-class model (not embedded JSON)
// C4 fix: RFQAward.lineItemIndices references RFQ.lineItems. For partial awards to work,
// line items must exist as a queryable structure. This model replaces the need for lineItems Json on RFQ.
model RFQLineItem {
  id             String  @id @default(cuid())
  rfqId          String
  rfq            RFQ     @relation(fields: [rfqId], references: [id], onDelete: Cascade)
  description    String
  quantity       Decimal @db.Decimal(12, 3)
  unit           String
  specification  String?
  sortPosition   Int     @default(0)

  @@index([rfqId, sortPosition])
}

// Phase 2.3: Private supplier invitation
model RFQInvitation {
  id                      String            @id @default(cuid())
  rfqId                   String
  rfq                     RFQ               @relation(fields: [rfqId], references: [id], onDelete: Cascade)
  providerOrganisationId  String
  providerOrganisation    Organisation      @relation("ProviderOrg", fields: [providerOrganisationId], references: [id], onDelete: Cascade)
  providerProfileId       String
  providerProfile         MarketplaceProfile @relation("ProviderInvitations", fields: [providerProfileId], references: [id])
  status                  InvitationStatus  @default(PENDING)
  sentAt                  DateTime          @default(now())
  respondedAt             DateTime?
  expiredAt               DateTime?
  createdBy               String

  proposal                MarketplaceProposal?
  auditEntries            MarketplaceAudit[]

  @@unique([rfqId, providerOrganisationId])
  @@index([providerOrganisationId, status])
  @@index([rfqId, status])
}

enum ProposalStatus {
  SUBMITTED
  WITHDRAWN
  SELECTED
  DECLINED
}

// Phase 2.4: Supplier's proposal in response to an invitation
// C6 fix: invitationId is NOT @unique — suppliers can submit revised proposals.
// revisionNumber increments per revision. @@unique([invitationId, revisionNumber]) enforces
// exactly one proposal per invitation per revision.
// PO-11: multi-revision approach (not withdraw-resubmit) preserves audit narrative.
// C7 fix: contactName/Phone/Email populated at submission, revealed only after award.
model MarketplaceProposal {
  id                      String          @id @default(cuid())
  rfqId                   String
  rfq                     RFQ             @relation(fields: [rfqId], references: [id], onDelete: Cascade)
  providerOrganisationId  String
  providerOrganisation    Organisation    @relation("ProposalProvider", fields: [providerOrganisationId], references: [id], onDelete: Cascade)
  providerProfileId       String
  providerProfile         MarketplaceProfile @relation("ProviderProposals", fields: [providerProfileId], references: [id])
  invitationId            String          // NOT @unique — multiple revisions allowed
  invitation              RFQInvitation   @relation(fields: [invitationId], references: [id], onDelete: Restrict)
  revisionNumber          Int             @default(1)   // increments per supplier revision
  lineItems               Json
  terms                   String?
  timeline                String
  total                   Decimal         @db.Decimal(14, 2)
  taxTotal                Decimal         @default(0) @db.Decimal(14, 2)
  subtotal                Decimal         @default(0) @db.Decimal(14, 2)
  currency                String          @default("KES")
  notes                   String?
  status                  ProposalStatus  @default(SUBMITTED)
  submittedAt             DateTime        @default(now())
  withdrawnAt             DateTime?
  selectedAt              DateTime?
  declinedAt              DateTime?
  convertedQuoteId        String?         @unique  // M7 fix: exactly one Quote per proposal
  convertedAt             DateTime?
  createdBy               String
  // C7 fix: supplier contact details — populated at submission, revealed only after RFQ is AWARDED
  contactName             String?
  contactPhone            String?
  contactEmail            String?

  revisions               ProposalRevision[]
  awards                  RFQAward[]
  auditEntries            MarketplaceAudit[]

  @@unique([invitationId, revisionNumber])  // one entry per revision per invitation
  @@index([rfqId, status])
  @@index([providerOrganisationId, status])
}

// Phase 2.5: Partial award — maps specific line items to a proposal
model RFQAward {
  id             String              @id @default(cuid())
  rfqId          String
  rfq            RFQ                 @relation(fields: [rfqId], references: [id], onDelete: Cascade)
  proposalId     String
  proposal       MarketplaceProposal @relation(fields: [proposalId], references: [id], onDelete: Cascade)
  lineItemIndices Json               // int[] — 0-based indices into RFQ.lineItems
  awardedTotal   Decimal             @db.Decimal(14, 2)
  currency       String              @default("KES")
  createdAt      DateTime            @default(now())

  @@index([rfqId])
  @@index([proposalId])
}

// Phase 2.4: Negotiation history — append-only revision ledger per proposal
// PO-11 fix: pre-award negotiation records each supplier revision.
// Rows in this table are NEVER updated or deleted (append-only).
model ProposalRevision {
  id             String   @id @default(cuid())
  proposalId     String
  proposal       MarketplaceProposal @relation(fields: [proposalId], references: [id], onDelete: Cascade)
  revisionNumber Int
  lineItems      Json
  notes          String?
  submittedAt    DateTime @default(now())
  submittedBy    String   // userId of the supplier user who submitted this revision

  @@index([proposalId, revisionNumber])
}

// Phase 2.6: Race-safe purchase order numbering — analogous to QuoteSequence
// M6 fix: PurchaseOrder uses this for sequential, collision-safe PO numbers.
// Format: PO-{YYYY}-{NNNN} (e.g. PO-2027-0001)
// Locking: use SELECT ... FOR UPDATE within a transaction to increment nextNumber.
model POSequence {
  organisationId String
  year           Int
  nextNumber     Int      @default(0)

  @@id([organisationId, year])
}

enum AuditAction {
  RFQ_CREATED
  RFQ_PUBLISHED
  RFQ_CLOSED
  RFQ_EXPIRED
  RFQ_AWARDED
  INVITATION_SENT
  INVITATION_ACCEPTED
  INVITATION_DECLINED
  INVITATION_EXPIRED
  PROPOSAL_SUBMITTED
  PROPOSAL_REVISED
  PROPOSAL_WITHDRAWN
  PROPOSAL_SELECTED
  PROPOSAL_DECLINED
  PROPOSAL_CONVERTED_TO_QUOTE
  PROFILE_CREATED
  PROFILE_VERIFIED
  PROFILE_REJECTED
  PROFILE_DEACTIVATED
  PO_ISSUED
  PO_ACKNOWLEDGED
  PO_FULFILLED
  DISPUTE_RAISED
  DISPUTE_RESOLVED
  MODERATION_FLAGGED
  MODERATION_RESOLVED
}

// Phase 2.9: Append-only marketplace audit trail
// M8 fix: Immutability must be enforced at the database level, not just by convention.
// Postgres trigger recommendation:
//   CREATE OR REPLACE FUNCTION marketplace_audit_immutable() RETURNS trigger AS $$
//   BEGIN
//     RAISE EXCEPTION 'MarketplaceAudit rows are immutable and cannot be updated or deleted';
//   END;
//   $$ LANGUAGE plpgsql;
//   CREATE TRIGGER enforce_audit_immutable
//     BEFORE UPDATE OR DELETE ON "MarketplaceAudit"
//     FOR EACH ROW EXECUTE FUNCTION marketplace_audit_immutable();
//
// DATA PROTECTION (Kenya Data Protection Act 2019 §29):
//   Lawful basis: legitimate interests (audit trail for marketplace dispute resolution).
//   Retention: 180 days. After 180 days, actorUserId and actorOrganisationId are
//   pseudonymised (replaced with a hash). The event record and rfqId are retained.
//   Right-to-erasure: satisfied by pseudonymisation at 180 days.
//
// Applications must NEVER call prisma.marketplaceAudit.update() or .delete().
// A Prisma middleware that throws on update/delete is recommended.
model MarketplaceAudit {
  id                    String               @id @default(cuid())
  action                AuditAction
  actorUserId           String?
  actorOrganisationId   String?
  rfqId                 String?
  rfq                   RFQ?                 @relation(fields: [rfqId], references: [id], onDelete: SetNull)
  invitationId          String?
  invitation            RFQInvitation?       @relation(fields: [invitationId], references: [id], onDelete: SetNull)
  proposalId            String?
  proposal              MarketplaceProposal? @relation(fields: [proposalId], references: [id], onDelete: SetNull)
  targetOrganisationId  String?
  detail                Json?
  ipAddress             String?
  createdAt             DateTime             @default(now())

  @@index([action, createdAt])
  @@index([actorOrganisationId, createdAt])
  @@index([rfqId, createdAt])
}

// Phase 2.6: Purchase Orders
enum PurchaseOrderStatus {
  DRAFT
  ISSUED
  ACKNOWLEDGED
  FULFILLED
  CANCELLED
}

model PurchaseOrder {
  id              String              @id @default(cuid())
  organisationId  String              // buyer org
  organisation    Organisation        @relation(fields: [organisationId], references: [id], onDelete: Cascade)
  rfqId           String?
  rfq             RFQ?                @relation(fields: [rfqId], references: [id], onDelete: SetNull)
  proposalId      String?             // from MarketplaceProposal.id
  supplierProfileId String?           // MarketplaceProfile.id of winning supplier
  poNumber        String
  deliveryAddress String?
  deliveryDate    DateTime?
  paymentTerms    String?
  lineItems       Json
  subtotal        Decimal             @db.Decimal(14, 2)
  taxTotal        Decimal             @db.Decimal(14, 2)
  total           Decimal             @db.Decimal(14, 2)
  currency        String              @default("KES")
  status          PurchaseOrderStatus @default(DRAFT)
  issuedAt        DateTime?
  acknowledgedAt  DateTime?
  fulfilledAt     DateTime?
  cancelledAt     DateTime?
  cancelReason    String?
  designSnapshot  Json?
  createdAt       DateTime            @default(now())
  updatedAt       DateTime            @updatedAt

  items           PurchaseOrderItem[]
  disputes        Dispute[]
  payments        PaymentConfirmation[]
  invoices        Invoice[]

  @@unique([organisationId, poNumber])
  @@index([organisationId, status])
  @@index([supplierProfileId, status])
}

model PurchaseOrderItem {
  id             String        @id @default(cuid())
  purchaseOrderId String
  purchaseOrder  PurchaseOrder @relation(fields: [purchaseOrderId], references: [id], onDelete: Cascade)
  description    String
  quantity       Decimal       @db.Decimal(12, 3)
  unit           String        @default("unit")
  unitPrice      Decimal       @db.Decimal(14, 2)
  taxRate        Decimal?      @db.Decimal(5, 2)
  position       Int           @default(0)

  @@index([purchaseOrderId, position])
}

// Phase 2.8: Disputes
model Dispute {
  id              String        @id @default(cuid())
  organisationId  String        // raising org
  purchaseOrderId String
  purchaseOrder   PurchaseOrder @relation(fields: [purchaseOrderId], references: [id], onDelete: Cascade)
  type            String        // DELIVERY_NOT_RECEIVED | WRONG_ITEM | PARTIAL_DELIVERY | QUALITY
  description     String        @db.Text
  evidence        Json          @default("[]")  // attachment URLs
  status          String        @default("OPEN")  // OPEN | UNDER_REVIEW | RESOLVED | ESCALATED
  resolution      String?
  raisedAt        DateTime      @default(now())
  resolvedAt      DateTime?
  escalatedAt     DateTime?
  createdAt       DateTime      @default(now())
  updatedAt       DateTime      @updatedAt

  @@index([organisationId, status])
  @@index([purchaseOrderId])
}

// Phase 3.3: Buyer records payment confirmation to supplier (iQuote does not hold funds)
model PaymentConfirmation {
  id              String        @id @default(cuid())
  organisationId  String        // buyer org
  purchaseOrderId String
  purchaseOrder   PurchaseOrder @relation(fields: [purchaseOrderId], references: [id], onDelete: Cascade)
  amount          Decimal       @db.Decimal(14, 2)
  currency        String        @default("KES")
  method          String        // MPESA | BANK_TRANSFER | CASH | CHEQUE
  reference       String?
  confirmedAt     DateTime
  confirmedBy     String
  confirmedByName String
  createdAt       DateTime      @default(now())

  @@index([purchaseOrderId])
  @@index([organisationId, confirmedAt])
}
```

### Institutional Procurement (Phase 4)

```prisma
// Phase 4.3: Budget management for institutional buyers
model BudgetCode {
  id             String   @id @default(cuid())
  organisationId String
  code           String
  name           String
  periodStart    DateTime
  periodEnd      DateTime
  approvedAmount Decimal  @db.Decimal(14, 2)
  currency       String   @default("KES")
  active         Boolean  @default(true)
  createdAt      DateTime @default(now())

  requisitions   Requisition[]

  @@unique([organisationId, code, periodStart])
  @@index([organisationId, active, periodEnd])
}

enum RequisitionStatus {
  DRAFT
  SUBMITTED
  APPROVED
  REJECTED
  RETURNED
  PO_RAISED
  CANCELLED
}

// Phase 4.2: Institutional purchase request
model Requisition {
  id              String            @id @default(cuid())
  organisationId  String
  submittedBy     String
  budgetCodeId    String?
  budgetCode      BudgetCode?       @relation(fields: [budgetCodeId], references: [id])
  title           String
  justification   String            @db.Text
  estimatedCost   Decimal           @db.Decimal(14, 2)
  currency        String            @default("KES")
  items           Json              // [{description, quantity, unit, estimatedUnitPrice}]
  status          RequisitionStatus @default(DRAFT)
  rfqId           String?           // FK → RFQ (auto-generated on approval)
  submittedAt     DateTime?
  createdAt       DateTime          @default(now())
  updatedAt       DateTime          @updatedAt

  approvals       RequisitionApproval[]

  @@index([organisationId, status, createdAt])
  @@index([submittedBy, status])
}

// Phase 4.2: Each approval decision in the chain
model RequisitionApproval {
  id              String       @id @default(cuid())
  requisitionId   String
  requisition     Requisition  @relation(fields: [requisitionId], references: [id], onDelete: Cascade)
  level           Int          // 1, 2, 3... approval level
  approverId      String
  approverName    String
  approverRole    String
  decision        String       // APPROVED | REJECTED | RETURNED
  comment         String?
  decidedAt       DateTime
  createdAt       DateTime     @default(now())

  @@index([requisitionId, level])
}
```

---

## ER Diagrams

### Multi-Org Membership Relationship (C1 fix)

The following diagram shows the three-tier resolution for `getOrganisationId()`:
- Tier 1: `User.activeOrganisationId` (nullable pointer — explicit user selection)
- Tier 2: `Organisation.ownerId` → owned-org fallback (preserved from current code)
- Tier 3: `OrganisationMembership` — earliest-joined with deterministic tie-break

```mermaid
erDiagram
    User {
        string id PK
        string email UK
        string activeOrganisationId FK "nullable — Tier 1 resolution pointer"
    }
    Organisation {
        string id PK
        string ownerId UK FK "one owner per org (Tier 2 fallback)"
        string type "PERSONAL | BUSINESS | INSTITUTIONAL"
    }
    OrganisationMembership {
        string id PK
        string userId FK
        string organisationId FK
        string role "OWNER | ADMIN | MEMBER"
        datetime joinedAt "used for Tier 3 tie-break"
    }

    User ||--o{ OrganisationMembership : "belongs to (many orgs)"
    Organisation ||--o{ OrganisationMembership : "has members"
    User ||--o| Organisation : "owns (ownerId — Tier 2 fallback)"
    User }o--o| Organisation : "activeOrganisationId (Tier 1 pointer)"
```

**Resolution rule:** For any request, `getOrganisationId(userId)` resolves as:
1. `User.activeOrganisationId` if non-null → use it.
2. `Organisation.findFirst({ where: { ownerId: userId } })` → owned-org fallback (MUST be preserved).
3. `OrganisationMembership.findFirst({ where: { userId }, orderBy: [{ role: 'desc' }, { joinedAt: 'asc' }, { id: 'asc' }] })` → deterministic tie-break.

### Core Identity and Multi-Organisation

```mermaid
erDiagram
    User {
        string id PK
        string email UK
        string activeOrganisationId FK
        boolean mfaEnabled
    }
    Organisation {
        string id PK
        string ownerId UK FK
        string subdomain UK
        string type
        string status
    }
    OrganisationMembership {
        string id PK
        string userId FK
        string organisationId FK
        string role
    }
    Session {
        string id PK
        string userId FK
        string token UK
        datetime expiresAt
    }
    Subscription {
        string id PK
        string organisationId UK FK
        string plan
        string status
    }

    User ||--o{ OrganisationMembership : "belongs to (many)"
    User ||--o| Organisation : "owns"
    User }o--o| Organisation : "activeOrganisationId"
    Organisation ||--o{ OrganisationMembership : "has members"
    Organisation ||--o| Subscription : "has"
    User ||--o{ Session : "has"
```

### Catalogue and AI

```mermaid
erDiagram
    Organisation ||--o{ ServiceItem : "owns"
    Organisation ||--o{ Supplier : "owns (contact book)"
    ServiceItem }o--o| Supplier : "optional link"
    Organisation ||--o{ AiDraftLog : "logs"
    IndustryPack ||--o{ IndustryPackItem : "contains"
    IndustryPack ||--o{ IndustryPackTemplate : "contains"
```

### Marketplace Core

```mermaid
erDiagram
    Organisation ||--o| MarketplaceProfile : "has"
    MarketplaceProfile ||--o{ RFQ : "creates (buyer)"
    MarketplaceProfile ||--o{ RFQInvitation : "receives (supplier)"
    MarketplaceProfile ||--o{ MarketplaceProposal : "submits (supplier)"

    RFQ {
        string id PK
        string buyerOrganisationId FK
        string category
        string location
        string status
        datetime deadline
    }
    RFQInvitation {
        string id PK
        string rfqId FK
        string providerOrganisationId FK
        string status
    }
    MarketplaceProposal {
        string id PK
        string rfqId FK
        string providerOrganisationId FK
        string invitationId UK FK
        decimal total
        string status
    }

    RFQ ||--o{ RFQInvitation : "has"
    RFQ ||--o{ MarketplaceProposal : "receives"
    RFQInvitation ||--o| MarketplaceProposal : "produces"
    RFQ ||--o{ MarketplaceAudit : "logged in"
```

### Purchase Order and Fulfilment

```mermaid
erDiagram
    PurchaseOrder {
        string id PK
        string organisationId FK
        string rfqId FK
        string supplierProfileId FK
        string status
        decimal total
    }
    PurchaseOrderItem {
        string id PK
        string purchaseOrderId FK
        decimal quantity
        decimal unitPrice
    }
    Dispute {
        string id PK
        string purchaseOrderId FK
        string type
        string status
    }
    PaymentConfirmation {
        string id PK
        string purchaseOrderId FK
        decimal amount
        string method
    }

    MarketplaceProposal ||--o{ PurchaseOrder : "generates"
    PurchaseOrder ||--o{ PurchaseOrderItem : "has"
    PurchaseOrder ||--o{ Dispute : "may have"
    PurchaseOrder ||--o{ PaymentConfirmation : "has"
    PurchaseOrder }o--o{ Invoice : "linked to"
```

### Quote Workflow (Existing, Extended)

```mermaid
erDiagram
    Quote {
        string id PK
        string organisationId FK
        string customerId FK
        string rfqProposalId FK
        string status
        decimal total
    }
    QuoteLine {
        string id PK
        string quoteId FK
        decimal quantity
        decimal unitPrice
    }
    Invoice {
        string id PK
        string organisationId FK
        string customerId FK
        string purchaseOrderId FK
        string status
        decimal total
    }

    Quote ||--o{ QuoteLine : "has"
    Quote ||--o| Invoice : "generates"
    MarketplaceProposal ||--o| Quote : "converts to"
    PurchaseOrder ||--o{ Invoice : "linked to"
```

---

## Index Strategy

### Critical indexes for marketplace queries

```sql
-- GIN index for JSON array containment queries (supplier matching)
CREATE INDEX marketplace_profile_service_categories_gin
  ON "MarketplaceProfile" USING GIN ("serviceCategories" jsonb_path_ops);

CREATE INDEX marketplace_profile_coverage_areas_gin
  ON "MarketplaceProfile" USING GIN ("coverageAreas" jsonb_path_ops);

-- Composite indexes for common query patterns
CREATE INDEX rfq_buyer_status_created ON "RFQ" ("buyerOrganisationId", status, "createdAt" DESC);
CREATE INDEX rfq_category_status_deadline ON "RFQ" (category, status, deadline);
CREATE INDEX invitation_provider_status ON "RFQInvitation" ("providerOrganisationId", status);
CREATE INDEX proposal_provider_status ON "MarketplaceProposal" ("providerOrganisationId", status);
CREATE INDEX proposal_rfq_status ON "MarketplaceProposal" ("rfqId", status);
```

---

## Data Integrity Rules

### Organisation Ownership
Every row of tenant data has `organisationId NOT NULL`. This is enforced by the existing `tenant_consistency` migration and all subsequent migrations. The marketplace models follow the same pattern: `RFQ.buyerOrganisationId`, `RFQInvitation.providerOrganisationId`, `MarketplaceProposal.providerOrganisationId`.

### Proposal Privacy
No endpoint exposes a list of proposals filtered only by `rfqId` to a provider. The only bulk-read of proposals by `rfqId` is through buyer-scoped routes (checked via `rfq.buyerOrganisationId`).

### Audit Immutability
`MarketplaceAudit`, `JobActivity`, `SuperadminAuditEvent`, `PaymentRefund`, `PaymentAllocation` are append-only. No `UPDATE` or `DELETE` endpoints exist for these models. Applications must never issue `prisma.marketplaceAudit.update()`.

### Financial Precision
All monetary amounts use `Decimal(14, 2)` (matches existing pattern). `roundMoney()` from the existing codebase is used for all calculations. Quantities use `Decimal(12, 3)` to support fractional units (e.g., 2.5 kg).

### PO Funds Separation
`PaymentConfirmation` records buyer-to-supplier payments for reference only. iQuote does not hold, process, or guarantee these funds. The model has no FK to any iQuote payment gateway model.

---

## Migration Order

1. **Migration 1:** `OrganisationMembership` table + backfill + rename `User.organisationId` → `activeOrganisationId` (Phase 0.4). Requires explicit `DOWN` migration documented. Run resolution-continuity regression test after apply.
2. **Migration 2:** `AiDraftLog` + `Subscription.aiDraftUsedThisMonth` (Phase 1.2).
3. **Migration 3:** `Supplier.archivedAt` + `ServiceItem.supplierId` (Phase 1.4).
4. **Migration 4:** `IndustryPack` + `IndustryPackItem` + `IndustryPackTemplate` + seed data (Phase 1.5). Re-seed rule: only seed if no `source = 'SYSTEM'` items exist for that org + pack combination.
5. **Migration 5:** `MarketplaceProfile` + GIN indexes (Phase 2.1).
6. **Migration 6:** `RFQ` + `RFQStatus` enum + `RFQLineItem` (Phase 2.2).
7. **Migration 7:** `RFQInvitation` + `InvitationStatus` enum (Phase 2.3).
8. **Migration 8:** `MarketplaceProposal` (with `revisionNumber`, contact fields, `@@unique([invitationId, revisionNumber])`) + `ProposalRevision` + `ProposalStatus` enum (Phase 2.4).
9. **Migration 9:** `RFQAward` + `MarketplaceAudit` + append-only trigger + `AuditAction` enum (Phase 2.5 / 2.9).
10. **Migration 10:** `PurchaseOrder` + `PurchaseOrderItem` + `POSequence` + `Dispute` + `PaymentConfirmation` (Phase 2.6–2.8).
11. **Migration 11:** `BudgetCode` + `Requisition` + `RequisitionApproval` (Phase 4.2–4.3).

Each migration is additive (new tables, new nullable columns). No destructive changes except Migration 1 (column rename), which requires a backfill step.

