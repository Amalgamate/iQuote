# iQuote — Database Architecture Reference
*Derived from `api/prisma/schema.prisma` and migration history. Last migration: `20261129010000_delivery_suppressed_at`.*

---

## Engine and ORM

| Item | Value |
|---|---|
| Database engine | PostgreSQL 16 (production), 18.1 (local dev) |
| ORM | Prisma 5.22 |
| Migration method | `prisma migrate deploy` via versioned migrations in `api/prisma/migrations/` |
| Client generation | `prisma generate` → `@prisma/client` |

---

## Migration History (35 migrations)

| Timestamp | Migration Name |
|---|---|
| 20261119000000 | init (baseline) |
| 20261119010000 | tenant_consistency |
| 20261119020000 | quote_delivery |
| 20261119030000 | stage10_scaling |
| 20261119035000 | stage15_team_mfa |
| 20261119040000 | jobs_and_financial_records |
| 20261119050000 | superadmin_mfa_sessions |
| 20261119060000 | workspace_lifecycle |
| 20261119070000 | superadmin_audit_log |
| 20261119080000 | superadmin_mfa_enforcement |
| 20261119090000 | webhook_processing_status |
| 20261119100000 | payment_idempotency |
| 20261119110000 | job_activity_history |
| 20261119120000 | customer_job_progress |
| 20261119130000 | invoice_reconciliation |
| 20261119140000 | job_attachments |
| 20261120100000 | ncba_subscription_billing |
| 20261120110000 | superadmin_plan_pricing |
| 20261120120000 | pwa_notifications_quote_chatter |
| 20261120130000 | invoice_mpesa_collection |
| 20261120140000 | invoice_mpesa_attempt_guard |
| 20261120150000 | payment_receipt_number |
| 20261120160000 | payment_refund_ledger |
| 20261120170000 | payment_allocation_ledger |
| 20261120180000 | deposit_rules_receipt_delivery |
| 20261120190000 | platform_ncba_config |
| 20261122223710 | logo_dimensions |
| 20261126100000 | organisation_website |
| 20261126120000 | trial_usage_counters |
| 20261127100000 | quote_revision_publication |
| 20261127130000 | workspace_archive |
| 20261127140000 | document_design |
| 20261127150000 | invoice_delivery |
| 20261128000000 | product_catalog_expansion |
| 20261128110000 | session_device_slots |
| 20261128140000 | workspace_suspension_code |
| 20261129010000 | delivery_suppressed_at |

---

## Model Catalogue

### User
**Purpose:** Platform account. One user is linked to at most one organisation at a time.

| Field | Type | Notes |
|---|---|---|
| id | String (cuid) | PK |
| name | String | Display name |
| email | String | Unique |
| passwordHash | String | bcrypt |
| role | String | `USER` or `SUPERADMIN` |
| teamRole | TeamRole enum | `OWNER`, `ADMIN`, `MEMBER` |
| mfaSecret | String? | Encrypted (AES-256-GCM) |
| mfaEnabled | Boolean | TOTP enforced for SUPERADMIN |
| organisationId | String? | FK → Organisation (member relation) |
| emailVerifiedAt | DateTime? | Null until OTP confirmed |

**Relationships:** owns Organisation (1:1), member of Organisation (M:1), has Sessions, Customers, Quotes, Jobs, JobCosts, TeamInvitations, Notifications, QuoteMessages.

**Multi-org:** A user has one `organisationId` at a time. Switching organisations is not implemented — the data model supports it structurally but no UI or API path exists for it.

**Usage:** Fully in use. SUPERADMIN role requires MFA.

---

### Organisation
**Purpose:** Tenant workspace — a registered business on the platform.

| Field | Type | Notes |
|---|---|---|
| id | String (cuid) | PK |
| subdomain | String? | Unique; used for tenant URL routing |
| name, email, phone, country | String? | Business profile |
| businessType | String? | Free text; drives industry pack selection |
| currency | String | Default `KES` |
| defaultTaxRate | Decimal(5,2)? | Used as quote default |
| quotePrefix | String? | Prefix for document numbers |
| logoUrl, logoWidth, logoHeight | Various | Uploaded logo metadata |
| website | String? | Added migration 20261126100000 |
| paymentInstructions, terms | String? | Printed on documents |
| documentDesign | Json? | Stored design settings; null = use default |
| kraPin, vatNumber, address | String? | Tax/identity, printed on docs |
| status | String | `ACTIVE`, `SUSPENDED`, `ARCHIVED` |
| suspensionCode | String? | `BILLING` or `POLICY` |
| ownerId | String | Unique FK → User |

**Relationships:** owner (1:1 User), members (M:M User), all tenant data (Customers, ServiceItems, Quotes, etc.), Subscription (1:1), BillingPayments, EmailSettings (1:1), PaymentSettings (1:1), Jobs, Invoices, Payments, TeamInvitations, Notifications, Suppliers.

**Multi-org:** Records isolated by `organisationId`. Cross-tenant queries are prevented at route level by `getOrganisationId(userId)`. Negative tests cover isolation (Stage 8).

**Usage:** Fully in use. Subdomain-based routing exists in Nginx config but wildcard SSL is pending (HTTP only for subdomains).

---

### Session
**Purpose:** Auth session. Stores hashed opaque token (SHA-256), not JWTs.

| Field | Type | Notes |
|---|---|---|
| token | String | Unique; SHA-256 of the actual cookie value |
| userId | FK | → User |
| deviceType | String | DESKTOP / MOBILE |
| deviceLabel | String? | User-agent summary |
| expiresAt | DateTime | Session TTL |
| mfaVerifiedAt | DateTime? | Set after TOTP verification for SUPERADMIN |

**Usage:** Fully in use. Session revocation works (Stage 8 tested).

---

### SignupVerification
**Purpose:** OTP code sent during registration. Email as PK — only one pending code per email at a time.

**Usage:** Fully in use. Rate-limited (5 attempts, 15 min lock via LoginAttempt).

---

### Subscription
**Purpose:** Tracks trial / plan status per organisation.

| Field | Type | Notes |
|---|---|---|
| plan | String | `STARTER`, `GROWTH`, `TEAM` |
| status | String | `TRIALING`, `ACTIVE`, `EXPIRED` |
| simulated | Boolean | True while billing provider not live |
| trialQuotesUsed | Int | Monotonic trial quota counter |
| trialInvoicesUsed | Int | Monotonic trial quota counter |
| trialEndsAt | DateTime | 14 days from registration |
| currentPeriodEndsAt | DateTime? | Set when paid |

**Usage:** Fully in use. Payment confirmed by NCBA STK, sets `ACTIVE`. Trial cap enforced at 7 quotes + 7 invoices. TRIALING workspaces get Growth entitlements.

---

### BillingPayment
**Purpose:** Subscription payments made via NCBA STK Push.

**Key fields:** plan, amount, currency, phone, status (PENDING → PAID/FAILED), idempotencyKey (unique), transactionId (unique).

**Usage:** Fully in use for subscription renewals. Customer-to-business invoices use a separate model (InvoicePaymentAttempt).

---

### PlatformPlanPrice
**Purpose:** Admin-configurable monthly prices per plan. Superadmin sets these.

**Usage:** In use. Prices confirmed as Starter KES 800, Growth KES 1,500, Team KES 4,500.

---

### PlatformNcbaConfig
**Purpose:** Singleton (id = "platform") storing encrypted NCBA STK credentials for subscription billing.

**Usage:** In use. Credentials stored AES-256-GCM encrypted.

---

### ServiceItem
**Purpose:** Catalogue item (product or service) belonging to an organisation.

| Field | Type | Notes |
|---|---|---|
| name, category, kind | String | kind = `SERVICE` or `PRODUCT` |
| unit, defaultPrice, defaultTaxRate | Various | Quoted as defaults |
| isStarter | Boolean | Seeded from industry pack |
| sku, isbn, publisher, subcategory | String? | Product metadata (migration 20261128000000) |
| supplierName, supplierSku, costPrice | Various? | Cost/supplier info |
| imageUrl, gradeLevel, variant, barcode | String? | Extended product data |
| trackStock, stockQty, reorderLevel | Boolean/Int? | Stock tracking (not yet used in UI) |

**Unique constraint:** `[organisationId, category, name]` — prevents duplicate items per org.

**Usage:** Fully in use for catalogue. New product fields (migration 20261128000000) are stored and returned by API; stock tracking UI not yet built.

---

### QuoteTemplate
**Purpose:** Reusable quote starter with predefined line items.

**Fields:** name, description, workflow, lineItems (Json), defaultNotes, defaultTerms, isStarter, version.

**Unique constraint:** `[organisationId, name]`

**Usage:** Fully in use. CRUD API exists. Version field stored but not used for diff/rollback yet.

---

### Quote
**Purpose:** A quotation created by a business for a customer.

| Field | Type | Notes |
|---|---|---|
| documentNumber | String | Sequential per org/year (race-safe) |
| publicToken | String? | Unique token for public review link |
| status | QuoteStatus enum | `DRAFT→SENT→VIEWED→APPROVED/DECLINED/EXPIRED` |
| currency | String | Per-quote currency |
| subtotal, taxTotal, total | Decimal(14,2) | Stored computed totals |
| validUntil | DateTime? | Expiry enforcement |
| version | Int | Increments on revision |
| parentQuoteId | String? | Link to previous version |
| publishedVersionId | String? | Added migration 20261127100000 |
| designSnapshot | Json? | Frozen at send time |
| tokenRevokedAt, tokenRevokedBy | Various? | For revoked share links |

**Unique constraint:** `[organisationId, documentNumber]`

**Usage:** Fully in use. Revisions tracked. Quote is immutable once non-DRAFT (PUT rejected). Public token enables unauthenticated customer review.

---

### QuoteLine
**Purpose:** One line item within a quote.

**Fields:** description, quantity (Decimal 12,3), unit, unitPrice (Decimal 14,2), taxRate (Decimal 5,2?), position.

**Usage:** Fully in use. Stored as individual rows (not JSON), allowing accurate totals.

---

### QuoteMessage
**Purpose:** Chat thread attached to a quote (supplier and customer visible).

**Usage:** Fully in use. Notifications generated on new messages.

---

### QuoteDelivery
**Purpose:** Tracks each email send attempt for a quote.

**Key fields:** status (PENDING → SENT → DELIVERED/BOUNCED/FAILED/SUPPRESSED), providerMessageId, attachedPdf, pdfBytes, attachmentError.

**Usage:** Fully in use. Resend webhook updates status. Idempotent retry via `/resend` endpoint.

---

### QuoteSequence
**Purpose:** Per-org, per-year auto-increment counter for document numbers. Race-safe.

**Usage:** Fully in use.

---

### Customer
**Purpose:** A customer record owned by an organisation.

**Fields:** name, phone, email, archivedAt (soft delete), organisationId, ownerId.

**Unique:** No uniqueness constraint on name/email within org (duplicate detection handled in UI only).

**Usage:** Fully in use. Archive/restore works. Quote references preserved after archive.

---

### Job
**Purpose:** A tracked work engagement, typically created from an approved quote.

| Field | Type | Notes |
|---|---|---|
| status | JobStatus enum | PLANNED, IN_PROGRESS, COMPLETED, ON_HOLD, CANCELLED |
| acceptedQuoteSnapshot | Json? | Immutable snapshot of accepted quote |
| progressTokenHash | String? | For public customer-facing progress page |
| currency | String | Per-job currency |

**Relationships:** Organisation, Quote (optional), Customer, User (owner), JobMilestones, JobCosts, JobActivities, JobAttachments, Invoices.

**Usage:** Implemented (Stage 14). Frontend JobsPanel exists. Conversion from approved quote works.

---

### JobMilestone
**Purpose:** Deliverable within a job with due date and customer visibility flag.

**Usage:** Implemented. CRUD in JobsPanel.

---

### JobActivity
**Purpose:** Immutable audit trail of job status changes and cost additions.

**Usage:** Implemented (Stage 11 / Stage 14 addition).

---

### JobAttachment
**Purpose:** Private file attachments on jobs (authenticated download only).

**Fields:** storageKey (unique), originalFilename, mimeType, sizeBytes, uploadedBy, uploaderName.

**Usage:** Implemented. Files stored server-side. Download requires auth.

---

### JobCost
**Purpose:** Cost records (materials, labour, supplier, transport, other) attached to a job.

**Fields:** category, description, amount, currency, incurredBy (FK → User), incurredAt.

**Usage:** Implemented. Cross-currency amounts shown separately; profitability report handles multi-currency correctly.

---

### Invoice
**Purpose:** Financial invoice raised against a customer (linked to a job or quote, or standalone).

| Field | Type | Notes |
|---|---|---|
| status | InvoiceStatus enum | DRAFT, SENT, PARTIALLY_PAID, PAID, OVERDUE, CANCELLED |
| invoiceNumber | String | Sequential per org |
| lineItems | Json? | Snapshot of line items |
| subtotal, taxTotal, total | Decimal | Stored totals |
| amountPaid, balanceDue | Decimal | Maintained by payment recording |
| depositRequired, depositPaid | Decimal? | For deposit-first workflows |
| sourceQuoteId | String? | Unique FK → Quote |
| designSnapshot | Json? | Frozen at send time |

**Usage:** Fully implemented. M-Pesa STK Push available for customer payment requests (Growth plan).

---

### Payment
**Purpose:** A recorded payment against an invoice.

**Fields:** receiptNumber (unique), idempotencyKey, amount, currency, method, isDeposit, paymentDate, receivedBy, designSnapshot.

**Usage:** Fully implemented. Idempotent via idempotencyKey. PDF receipts generated.

---

### InvoicePaymentAttempt
**Purpose:** Tracks each M-Pesa STK request for invoice payment (customer-to-business).

**Key fields:** idempotencyKey (unique), transactionId (unique), status, encrypted gateway credentials.

**Usage:** Implemented. Status queried from NCBA. Live merchant activation still required.

---

### PaymentRefund
**Purpose:** Records externally completed refunds (append-only ledger).

**Usage:** Implemented. Reduces invoice balance. No automatic refund rail yet.

---

### PaymentAllocation
**Purpose:** Tracks reassignment of payments between invoices (append-only ledger).

**Usage:** Implemented.

---

### InvoiceReconciliation
**Purpose:** Manual reconciliation records for correcting invoice balances.

**Usage:** Implemented.

---

### InvoiceDelivery / ReceiptDelivery
**Purpose:** Track email send attempts for invoices and receipts (mirrors QuoteDelivery pattern).

**Usage:** Implemented.

---

### TeamInvitation
**Purpose:** Invitation for a new user to join an organisation workspace.

**Fields:** email, role (TeamRole enum), token (unique), invitedBy, expiresAt, acceptedAt, revokedAt.

**Unique:** `[organisationId, email]`

**Usage:** Implemented (Stage 15). Invite/accept/revoke flow in TeamPanel.

---

### Supplier
**Purpose:** A supplier record for an organisation's catalogue (not a marketplace supplier).

**Fields:** name, contactName, email, phone, address, website, notes, active.

**Unique:** `[organisationId, name]`

**Usage:** Schema exists (migration 20261128000000). No API endpoints or UI implemented yet — infrastructure only for future supplier management.

---

### Notification
**Purpose:** In-app notifications for the workspace owner (quote views, decisions, messages).

**Fields:** type, title, body, sourceKey (unique — deduplication), readAt, links to Quote and QuoteMessage.

**Usage:** Fully implemented. 30-second polling in NotificationCenter.

---

### LoginAttempt
**Purpose:** Database-backed rate limiting for login and OTP endpoints (works across multiple API instances).

**Usage:** Fully in use.

---

### WebhookEvent
**Purpose:** Deduplication and replay-protection for Resend webhook events.

**Usage:** Fully in use. Processing status tracked; failed events can be reprocessed via superadmin.

---

### SuperadminAuditEvent
**Purpose:** Immutable log of superadmin actions (workspace suspend/restore/archive, user session revocation, MFA changes, etc.).

**Usage:** Fully in use.

---

### TenantEmailSettings
**Purpose:** Per-org Resend configuration (platform vs. custom sender). API key stored AES-256-GCM encrypted.

**Usage:** Implemented. `domainStatus` tracks Resend domain verification. Live email requires a configured RESEND_API_KEY.

---

### TenantPaymentSettings
**Purpose:** Per-org NCBA M-Pesa customer payment credentials (Till/Paybill, encrypted STK and notification credentials).

**Usage:** Implemented. Encrypted at rest. Live payments require NCBA merchant activation.

---

## Multi-Organisation Architecture Summary

| Question | Answer |
|---|---|
| Can one user belong to multiple orgs? | Structurally possible (remove/add organisationId) but no UI or API path exists |
| Can an org have multiple users? | Yes — owner + team members via TeamInvitation |
| How is org switching done? | Not implemented |
| Are records isolated between orgs? | Yes — every query filters by `organisationId` from the authenticated session |
| How is org ownership determined? | `Organisation.ownerId` (1:1 unique FK to User) |
| Can a supplier also be a buyer? | Not in the current model — single-role tenants |
| Super-admin access | Via SUPERADMIN role; bypasses org scoping; routes require `requireSuperadmin` middleware |
| Cross-org data leakage risk | Low — negative tenant tests exist and pass. No org-level encryption; physical isolation not in place |

---

## Data Integrity Notes

- `Customer.organisationId NOT NULL` enforced by migration `20261119010000_tenant_consistency`
- Cross-table org trigger created in same migration
- `Quote.customerId` is `RESTRICT` on delete — quotes reference customers safely
- `Payment.idempotencyKey` is unique — no double-counting
- `Notification.sourceKey` is unique — deduplication for trial notices and decisions
- **Missing:** No uniqueness constraint on Customer name/email within an org (duplicates possible)
- **Missing:** Supplier model has no API endpoints yet
- **Missing:** ServiceItem stock fields (`trackStock`, `stockQty`, `reorderLevel`) have no enforcement logic
