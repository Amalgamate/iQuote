# Phase 2.7–2.8 implementation report

## Phase 2.7 — fulfilment and delivery confirmation

- Separated supplier acceptance (`ACCEPTED`) from buyer receipt (`ACKNOWLEDGED`); added `receivedAt` for the buyer's final receipt.
- Added private PDF/image evidence for deliveries, with participant-scoped downloads.
- Full delivery confirmation creates a supplier-owned `DRAFT` invoice linked to its purchase order. Partial receipt keeps the PO open and does not create an invoice.
- Updated the purchase-order panel for acceptance, dispatch, partial/full receipt, evidence, and draft-invoice confirmation.

## Phase 2.8 — disputes

- Added dispute, message, and private evidence models and API routes. Either PO participant can open a dispute, message the other party, and add supported evidence.
- Enforced participant-only access to dispute details and attachments; superadmins can access the review queue, communicate with both parties, and move disputes through valid statuses.
- Audited superadmin status changes and messages; added the review and conversation UI to the superadmin marketplace section.
- Updated the master plan and execution roadmap with the implemented workflow and status transitions.

## Validation and rollout

- Applied migration `20261205000000_marketplace_disputes_invoice_workflow` to the local PostgreSQL database; migration status is up to date. No production migration or deployment was performed.
- API build passed. Focused RFQ/PO/dispute tests passed (20 tests); the marketplace profile and RFQ focused run passed 26 tests.
- Frontend `tsc --noEmit` passed. The full web build remains blocked by the existing unresolved `ProcurementPanel` reference in `QuoteWorkspace.tsx`.
- The full API suite reported 253 passing tests and 3 failures in the existing Phase 3 procurement tests (`api/tests/procurement.test.ts`); the Phase 2.7–2.8 tests passed.
- The UI detector reported existing global `Workspace.css` font/accent warnings; it found no new findings in the added UI rules.
