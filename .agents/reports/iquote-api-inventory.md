# iQuote — API Endpoint Inventory
*Source: `api/src/index.ts` (6,955 lines). All endpoints registered on a single Express `app`.*

---

## Conventions

- **Auth:** `requireAuth` = authenticated session cookie; `requireTeamRole('OWNER','ADMIN')` = team role check; `requireSuperadmin` = SUPERADMIN role + MFA check
- **Org scope:** Routes derive `organisationId` from `getOrganisationId(user.id)` — never from request params
- **Public:** `publicRateLimit` middleware (60 req / 5 min per IP, in-memory)
- **Response:** JSON throughout; standard `{ message }` for errors; 404 on unmatched routes

---

## Infrastructure

| Method | Path | Purpose | Auth | Notes |
|---|---|---|---|---|
| GET | `/health` | Health check; queries DB `SELECT 1` | None | Returns uptime, DB status, version |
| GET | `/api/ping` | Liveness probe | None | Returns `{ ok: true }` |
| GET | `/api/version` | Returns commit hash and build timestamp | None | For deployment identification |
| GET | `/api/app` | Returns current user + org profile | requireAuth | Used by App.tsx on load |
| GET | `/api/tenant/current` | Resolves tenant from Host header | None | Used for subdomain routing |

---

## Auth

| Method | Path | Purpose | Auth | Models |
|---|---|---|---|---|
| POST | `/api/auth/register` | Full registration: user + org + subscription + industry pack | None | User, Organisation, Subscription, SignupVerification, ServiceItem, QuoteTemplate |
| POST | `/api/auth/verification/send` | Send/resend OTP to email | publicRateLimit | SignupVerification |
| POST | `/api/auth/verification/verify` | Verify OTP code | None | SignupVerification |
| POST | `/api/auth/login` | Email+password login; sets session cookie | None (LoginAttempt rate-limit) | User, Session, LoginAttempt |
| POST | `/api/auth/superadmin-mfa/verify` | TOTP verification for superadmin login | None | User, Session |
| POST | `/api/auth/logout` | Clears session cookie | None | Session |
| GET | `/api/auth/me` | Returns current user; flags MFA requirement | None | User, Session |

**Note:** Registration flow is 4-step (verify email OTP first, then register). Dead code removed from App.tsx in Stage 7 — only MarketingSite.tsx handles registration.

---

## Business Profile

| Method | Path | Purpose | Auth | Models |
|---|---|---|---|---|
| GET | `/api/business/me` | Returns org profile + subscription + entitlements | requireAuth | Organisation, Subscription |
| POST | `/api/business/setup` | Create or update business profile | requireAuth | Organisation, ServiceItem, QuoteTemplate |
| POST | `/api/settings/logo` | Upload business logo (multipart) | requireAuth | Organisation (logoUrl, logoWidth, logoHeight) |
| DELETE | `/api/settings/logo` | Remove business logo | requireAuth | Organisation |

---

## Email Settings

| Method | Path | Purpose | Auth | Models |
|---|---|---|---|---|
| GET | `/api/settings/email` | Returns email settings (key redacted) | requireAuth | TenantEmailSettings |
| PUT | `/api/settings/email` | Save platform/custom sender config (encrypts key) | requireAuth | TenantEmailSettings |
| POST | `/api/settings/email/domain` | Trigger Resend domain registration | requireAuth | TenantEmailSettings |
| POST | `/api/settings/email/domain/check` | Check Resend domain verification status | requireAuth | TenantEmailSettings |
| GET | `/api/email-preview/:template` | Render email template HTML | requireSuperadmin | None |

---

## Payment Settings

| Method | Path | Purpose | Auth | Models |
|---|---|---|---|---|
| GET | `/api/settings/payments` | Returns tenant payment settings (credentials redacted) | requireAuth | TenantPaymentSettings |
| PUT | `/api/settings/payments` | Save NCBA Till/Paybill + encrypted STK credentials | requireTeamRole('OWNER') | TenantPaymentSettings |

---

## Document Design

| Method | Path | Purpose | Auth | Models |
|---|---|---|---|---|
| GET | `/api/settings/document-design` | Returns design + plan-limited templates | requireTeamRole('OWNER','ADMIN') | Organisation.documentDesign |
| PUT | `/api/settings/document-design` | Save design + identity fields | requireTeamRole('OWNER','ADMIN') | Organisation |
| POST | `/api/settings/document-design/preview` | Render PDF preview (server-side) | requireTeamRole('OWNER','ADMIN') | — |
| POST | `/api/settings/document-design/reset` | Reset to template default | requireTeamRole('OWNER','ADMIN') | Organisation |

**Flag-gated:** `DOCUMENT_DESIGN_ENABLED=1` required; returns 404 if off.

---

## Subscription / Billing

| Method | Path | Purpose | Auth | Models |
|---|---|---|---|---|
| GET | `/api/billing/status` | Trial/plan status + entitlements + usage | requireAuth | Subscription, BillingPayment, PlatformPlanPrice |
| POST | `/api/billing/stk` | Initiate NCBA STK Push for plan payment | requireTeamRole('OWNER') | BillingPayment, Subscription |
| GET | `/api/billing/payments/:id` | Poll billing payment status | requireAuth | BillingPayment |
| GET | `/api/public/plans` | Public plan prices and limits | publicRateLimit | PlatformPlanPrice |

---

## Customers

| Method | Path | Purpose | Auth | Org scope | Models |
|---|---|---|---|---|---|
| GET | `/api/customers` | Paginated list (search, filter, sort) | requireAuth | Yes | Customer |
| POST | `/api/customers` | Create customer | requireAuth | Yes | Customer |
| PUT | `/api/customers/:id` | Update customer | requireAuth | Yes | Customer |
| DELETE | `/api/customers/:id` | Delete customer (guards FK to quotes) | requireAuth | Yes | Customer |
| POST | `/api/customers/:id/archive` | Soft delete | requireAuth | Yes | Customer |
| POST | `/api/customers/:id/restore` | Restore from archive | requireAuth | Yes | Customer |

---

## Catalogue (Service Items)

| Method | Path | Purpose | Auth | Org scope | Models |
|---|---|---|---|---|---|
| GET | `/api/service-items` | List all items (category filter) | requireAuth | Yes | ServiceItem |
| POST | `/api/service-items` | Create item (new fields: sku, isbn, etc.) | requireAuth | Yes | ServiceItem |
| PUT | `/api/service-items/:id` | Update item | requireAuth | Yes | ServiceItem |
| DELETE | `/api/service-items/:id` | Delete item | requireAuth | Yes | ServiceItem |

**Note:** New product fields (sku, isbn, publisher, subcategory, supplierName, supplierSku, costPrice, gradeLevel, variant, barcode, trackStock, stockQty, reorderLevel) accepted and stored since migration 20261128000000. Frontend `ServiceItem` type in `QuoteWorkspace.tsx` does not yet expose these fields to the user.

---

## Quote Templates

| Method | Path | Purpose | Auth | Org scope | Models |
|---|---|---|---|---|---|
| GET | `/api/quote-templates` | List templates | requireAuth | Yes | QuoteTemplate |
| POST | `/api/quote-templates` | Create template | requireAuth | Yes | QuoteTemplate |
| PUT | `/api/quote-templates/:id` | Update template (version increments) | requireAuth | Yes | QuoteTemplate |
| DELETE | `/api/quote-templates/:id` | Delete template | requireAuth | Yes | QuoteTemplate |

---

## Quotes

| Method | Path | Purpose | Auth | Org scope | Models |
|---|---|---|---|---|---|
| GET | `/api/quotes` | Paginated list (search, status filter, sort) | requireAuth | Yes | Quote, Customer, QuoteDelivery |
| POST | `/api/quotes` | Create draft quote (checks trial/plan quota) | requireAuth | Yes | Quote, QuoteLine, QuoteSequence, Subscription |
| GET | `/api/quotes/:id` | Get quote detail | requireAuth | Yes | Quote, QuoteLine, QuoteDelivery |
| PUT | `/api/quotes/:id` | Update quote (rejected if non-DRAFT) | requireAuth | Yes | Quote, QuoteLine |
| DELETE | `/api/quotes/:id` | Delete draft quote | requireAuth | Yes | Quote |
| POST | `/api/quotes/:id/revisions` | Create revision of sent quote | requireTeamRole('OWNER','ADMIN') | Yes | Quote, QuoteLine |
| POST | `/api/quotes/:id/share` | Generate public token | requireAuth | Yes | Quote |
| POST | `/api/quotes/:id/send` | Send quote email via Resend + PDF attachment | requireAuth | Yes | Quote, QuoteDelivery, Notification |
| POST | `/api/quotes/:id/resend` | Resend to same or different email | requireAuth | Yes | QuoteDelivery |
| GET | `/api/quotes/:id/deliveries` | List delivery attempts | requireAuth | Yes | QuoteDelivery |
| POST | `/api/quotes/:id/revoke-link` | Revoke public token | requireAuth | Yes | Quote |
| GET | `/api/quotes/:id/pdf` | Download PDF (server-rendered) | requireAuth | Yes | — |
| GET | `/api/quotes/:id/messages` | List quote messages | requireAuth | Yes | QuoteMessage |
| POST | `/api/quotes/:id/messages` | Post message (business side) | requireAuth | Yes | QuoteMessage, Notification |

---

## Public Quote (Unauthenticated Customer)

| Method | Path | Purpose | Auth | Models |
|---|---|---|---|---|
| GET | `/api/public/quotes/:token` | View quote (records VIEWED status) | publicRateLimit | Quote, QuoteLine, Organisation |
| GET | `/api/public/quotes/:token/pdf` | Download PDF | publicRateLimit | Quote (designSnapshot) |
| POST | `/api/public/quotes/:token/decision` | Approve or decline quote | publicRateLimit | Quote, Notification |
| GET | `/api/public/quotes/:token/messages` | Read conversation | publicRateLimit | QuoteMessage |
| POST | `/api/public/quotes/:token/messages` | Post message (customer side) | publicRateLimit | QuoteMessage, Notification |

---

## Jobs

| Method | Path | Purpose | Auth | Org scope | Models |
|---|---|---|---|---|---|
| GET | `/api/jobs` | List jobs | requireAuth | Yes | Job, Customer |
| POST | `/api/jobs` | Create job (optionally from approved quote) | requireAuth | Yes | Job, JobActivity, Invoice (if quote has one) |
| GET | `/api/jobs/:id` | Job detail | requireAuth | Yes | Job, JobMilestone, JobCost, JobActivity, JobAttachment |
| PUT | `/api/jobs/:id` | Update job (title, status, dates, owner) | requireAuth | Yes | Job, JobActivity |
| POST | `/api/jobs/:id/milestones` | Add milestone | requireAuth | Yes | JobMilestone |
| PUT | `/api/jobs/:id/milestones/:milestoneId` | Update milestone | requireAuth | Yes | JobMilestone |
| DELETE | `/api/jobs/:id/milestones/:milestoneId` | Delete milestone | requireAuth | Yes | JobMilestone |
| POST | `/api/jobs/:id/costs` | Add cost record | requireAuth | Yes | JobCost, JobActivity |
| GET | `/api/jobs/:id/costs` | List costs | requireAuth | Yes | JobCost |
| POST | `/api/jobs/:id/attachments` | Upload attachment (private) | requireAuth | Yes | JobAttachment |
| GET | `/api/jobs/:id/attachments/:attachmentId` | Download attachment (authenticated) | requireAuth | Yes | JobAttachment |
| GET | `/api/jobs/:id/activity` | Job activity log | requireAuth | Yes | JobActivity |
| POST | `/api/jobs/:id/progress-link` | Generate public progress token | requireTeamRole('OWNER','ADMIN') | Yes | Job |
| DELETE | `/api/jobs/:id/progress-link` | Revoke progress token | requireTeamRole('OWNER','ADMIN') | Yes | Job |
| POST | `/api/jobs/:id/invoice-draft` | Create invoice draft from job | requireTeamRole('OWNER','ADMIN') | Yes | Invoice, Subscription |

---

## Public Job Progress (Unauthenticated)

| Method | Path | Purpose | Models |
|---|---|---|---|
| GET | `/api/public/jobs/:token` | Customer-facing job progress | Job, JobMilestone, Invoice |
| GET | `/api/public/jobs/:token/messages` | Read job conversation | QuoteMessage (via quote) |
| POST | `/api/public/jobs/:token/messages` | Post customer message | QuoteMessage, Notification |

---

## Invoices

| Method | Path | Purpose | Auth | Org scope | Models |
|---|---|---|---|---|---|
| GET | `/api/invoices` | Paginated list | requireAuth | Yes | Invoice, Customer |
| POST | `/api/invoices` | Create invoice (checks trial quota) | requireTeamRole('OWNER','ADMIN') | Yes | Invoice, Subscription |
| GET | `/api/invoices/:id` | Invoice detail | requireAuth | Yes | Invoice, Payment, InvoiceDelivery, etc. |
| PUT | `/api/invoices/:id` | Update invoice | requireTeamRole('OWNER','ADMIN') | Yes | Invoice |
| POST | `/api/invoices/:id/send` | Send invoice email | requireTeamRole('OWNER','ADMIN') | Yes | Invoice, InvoiceDelivery |
| POST | `/api/invoices/:id/payments` | Record manual payment | requireTeamRole('OWNER','ADMIN') | Yes | Payment, Invoice, PaymentAllocation |
| GET | `/api/invoices/:id/payments` | List payments | requireAuth | Yes | Payment |
| POST | `/api/invoices/:id/refunds` | Record refund | requireTeamRole('OWNER','ADMIN') | Yes | PaymentRefund, Invoice |
| POST | `/api/invoices/:id/reconcile` | Manual reconciliation | requireTeamRole('OWNER','ADMIN') | Yes | InvoiceReconciliation, Invoice |
| POST | `/api/invoices/:id/mpesa/stk` | Initiate M-Pesa customer payment | requireTeamRole('OWNER','ADMIN') | Yes | InvoicePaymentAttempt |
| GET | `/api/invoices/:id/mpesa/attempts` | List STK attempts | requireAuth | Yes | InvoicePaymentAttempt |
| GET | `/api/invoices/:id/mpesa/attempts/:attemptId` | Poll STK attempt status | requireAuth | Yes | InvoicePaymentAttempt |
| GET | `/api/invoices/:id/pdf` | Download invoice PDF | requireAuth | Yes | Invoice (designSnapshot) |

---

## Payments & Receipts

| Method | Path | Purpose | Auth | Models |
|---|---|---|---|---|
| POST | `/api/payments/:paymentId/reallocate` | Reassign payment to different invoice | requireTeamRole('OWNER','ADMIN') | PaymentAllocation |
| POST | `/api/payments/:paymentId/send-receipt` | Email receipt PDF to customer | requireTeamRole('OWNER','ADMIN') | ReceiptDelivery |
| GET | `/api/payments/:paymentId/deliveries` | Receipt delivery status | requireAuth | ReceiptDelivery |
| GET | `/api/payments/:paymentId/receipt.pdf` | Download receipt PDF | requireAuth | Payment (designSnapshot) |

---

## M-Pesa Webhook (Customer Payments)

| Method | Path | Purpose | Auth | Notes |
|---|---|---|---|---|
| POST | `/api/webhooks/ncba/customer-payment` | NCBA payment notification (XML/SOAP) | None (hash verified) | Verifies NCBA hash; updates InvoicePaymentAttempt |

---

## Notifications

| Method | Path | Purpose | Auth |
|---|---|---|---|
| GET | `/api/notifications` | List notifications with unread count | requireAuth |
| POST | `/api/notifications/read-all` | Mark all read | requireAuth |
| POST | `/api/notifications/:id/read` | Mark one read | requireAuth |
| GET | `/api/product-updates` | Product update announcements | requireAuth |
| POST | `/api/product-updates/read-all` | Mark all updates read | requireAuth |

---

## Reports

| Method | Path | Purpose | Auth | Plan gate |
|---|---|---|---|---|
| GET | `/api/reports` | Quote funnel, repeat customers, revenue by currency, job profitability | requireAuth | GROWTH+ or TRIALING |

---

## Team

| Method | Path | Purpose | Auth | Models |
|---|---|---|---|---|
| GET | `/api/team` | List members and pending invitations | requireAuth | User, TeamInvitation |
| POST | `/api/team/invitations` | Send invitation | requireTeamRole('OWNER','ADMIN') | TeamInvitation |
| POST | `/api/team/invitations/:id/revoke` | Revoke invitation | requireTeamRole('OWNER','ADMIN') | TeamInvitation |
| POST | `/api/team/members/:id/role` | Change member role | requireTeamRole('OWNER') | User |
| DELETE | `/api/team/members/:id` | Remove member | requireTeamRole('OWNER') | User |

---

## Export / Retention

| Method | Path | Purpose | Auth |
|---|---|---|---|
| GET | `/api/export/workspace.json` | Full JSON export of tenant data | requireTeamRole('OWNER','ADMIN') |
| DELETE | `/api/export/workspace.json` | Initiate workspace data deletion | requireTeamRole('OWNER') |
| GET | `/api/settings/retention` | Retention policy info | requireAuth |

---

## Resend Webhook

| Method | Path | Purpose | Auth |
|---|---|---|---|
| POST | `/api/webhooks/resend` | Email delivery events (signature-verified) | None (HMAC sig) |

Handles: `email.sent`, `email.delivered`, `email.bounced`, `email.complained`, `email.delivery_delayed`. Deduplicates via `WebhookEvent.eventId`.

---

## Super Admin

All require `requireSuperadmin` (SUPERADMIN role + mfaVerifiedAt within session).

| Method | Path | Purpose | Models |
|---|---|---|---|
| GET | `/api/superadmin/stats` | Platform totals (orgs, quotes, users, revenue) | Organisation, Quote, User |
| GET | `/api/superadmin/workspaces` | Paginated workspace list | Organisation, Subscription |
| GET | `/api/superadmin/workspaces/:id` | Workspace detail + recent activity | Organisation, Quote, Job, Invoice |
| POST | `/api/superadmin/workspaces/:id/plan` | Override subscription plan | Organisation, Subscription |
| POST | `/api/superadmin/workspaces/:id/mark-paid` | Mark subscription as paid | Subscription, BillingPayment |
| POST | `/api/superadmin/workspaces/:id/suspend` | Suspend workspace | Organisation, SuperadminAuditEvent |
| POST | `/api/superadmin/workspaces/:id/approve` | Approve workspace (clear POLICY suspension) | Organisation, SuperadminAuditEvent |
| POST | `/api/superadmin/workspaces/:id/restore` | Restore from suspension | Organisation, SuperadminAuditEvent |
| POST | `/api/superadmin/workspaces/:id/archive` | Archive workspace | Organisation, SuperadminAuditEvent |
| POST | `/api/superadmin/workspaces/:id/unarchive` | Unarchive workspace | Organisation, SuperadminAuditEvent |
| POST | `/api/superadmin/workspaces/:id/permanent-delete` | Permanently delete workspace | All org-scoped models |
| GET | `/api/superadmin/quotes` | Recent quotes across all tenants | Quote |
| GET | `/api/superadmin/users` | Paginated user list | User, Organisation |
| GET | `/api/superadmin/users/:id/sessions` | User's active sessions | Session |
| DELETE | `/api/superadmin/users/:userId/sessions/:sessionId` | Revoke one session | Session |
| POST | `/api/superadmin/users/:id/revoke-sessions` | Revoke all sessions | Session |
| POST | `/api/superadmin/promote` | Promote user to SUPERADMIN | User |
| GET | `/api/superadmin/audit` | Paginated audit log | SuperadminAuditEvent |
| GET | `/api/superadmin/operations` | Ops snapshot: DB, email, webhooks, incidents | QuoteDelivery, WebhookEvent |
| POST | `/api/superadmin/operations/webhooks/:id/reprocess` | Reprocess failed webhook | WebhookEvent |
| GET | `/api/superadmin/revenue` | Revenue by currency (invoice vs collected) | Invoice, Payment |
| GET | `/api/superadmin/reports` | 7/30/90/365 day time-bucketed reports | Quote, Organisation, Subscription |
| GET | `/api/superadmin/billing/prices` | Get plan prices | PlatformPlanPrice |
| PUT | `/api/superadmin/billing/prices` | Set plan prices | PlatformPlanPrice |
| GET | `/api/superadmin/billing/ncba` | Get platform NCBA config | PlatformNcbaConfig |
| PUT | `/api/superadmin/billing/ncba` | Set platform NCBA credentials | PlatformNcbaConfig |
| POST | `/api/superadmin/product-updates` | Publish product update announcement | Notification |

---

## Superadmin MFA (pre-login; not requireSuperadmin gated)

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/superadmin/mfa/setup` | Get TOTP setup secret + QR URI |
| POST | `/api/superadmin/mfa/verify` | Verify TOTP code, enable MFA |
| POST | `/api/superadmin/mfa/disable` | Returns 409 — MFA cannot be disabled |

---

## Security Observations

1. **CSRF:** Origin header validation on non-safe methods; Referer fallback; production rejects missing Origin.
2. **Rate limiting:** Login attempts (DB-backed, 5 attempts → 15 min lock); public endpoints (in-memory, 60/5 min); OTP send (1 per 60s via `lastSentAt`).
3. **Tenant isolation:** All queries scope by `organisationId` from session, not from request params. Negative tests pass (27+ tests).
4. **Upload safety:** Only `image/jpeg`, `image/png`, `image/webp`, `image/gif` accepted for logo; SVG rejected; magic bytes validated; files served from `/uploads/` via static middleware.
5. **Missing:** No AI-driven API endpoints present. The `ai-quote.ts` module provides a tool definition and validator (pure functions) but no live Claude/OpenAI integration endpoint exists yet.
6. **Missing:** No suppliers API endpoints despite Supplier model and migration existing.
7. **Potential:** `GET /api/reports` loads all quotes, customers, jobs, invoices without pagination — could be slow for large tenants.
