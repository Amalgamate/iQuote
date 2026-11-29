# iQuote 2.0 — Frontend Architecture

> **Status:** Planning document. No code has been changed.
> **Source:** `web/src/` directory (all files), `DESIGN.md`, `web/package.json`, API inventory.

---

## Current Frontend Architecture

**Technology:** React 19, Vite 8, TypeScript, `@react-pdf/renderer` for PDF.
**Entry point:** `web/src/App.tsx` (70 lines, clean router).
**Large files:** `web/src/MarketingSite.tsx` and `web/src/QuoteWorkspace.tsx` are monolithic components (each likely 2,000+ lines). Extracting panels/sections from them is a prerequisite for maintainable development.

**Current route structure:**
- `/` → `MarketingSite` (landing + onboarding modal)
- `/workspace` → `QuoteWorkspace` (main app — 90% of functionality lives here)
- `/admin` → `SuperadminDashboard`
- `/quote/:token` → `PublicQuote`
- `/job-progress/:token` → `PublicJobProgress`
- `/billing` → `BillingGate`

---

## Design System (from `DESIGN.md`)

**Preserve these unchanged:**
- Typography: Poppins/Montserrat geometric sans-serif; no serif.
- Colour palette: `#0052FF` (blue-primary), `#081120` (navy-dark), `#F4F8FD` (canvas), `#059669` (success), `#DC2626` (danger).
- No gradients — solid surfaces only.
- Hover: cards lift −5px, `blue-hover: #003ECC`.
- Reduced motion: `@media(prefers-reduced-motion: reduce)` respected.

---

## Screen Inventory — Existing, Disposition

### Screens to Retain (unchanged)
| Screen/Component | File | Notes |
|---|---|---|
| Landing page (marketing site) | `MarketingSite.tsx` | Update business type dropdown only |
| Public quote view | `PublicQuote.tsx` | Fully working; no changes |
| Public job progress | `PublicJobProgress.tsx` | Fully working; no changes |
| Public project details | `PublicProjectDetails.tsx` | Fully working; no changes |
| Billing gate | `BillingGate.tsx` | No structural changes |
| Logo upload | `LogoUpload.tsx` | Reusable component |
| PWA controls | `PwaControls.tsx` | No changes |
| Product updates | `ProductUpdates.tsx` | No changes |
| Chatbot widget | `ChatbotWidget.tsx` | FAQ only; keep as-is |
| Quote document renderer | `QuoteDocument.tsx` | No changes |
| Quote PDF wrapper | `QuotePdf.tsx` | No changes |
| Receipt PDF | `ReceiptPdf.tsx` | No changes |
| PDF themes | `web/src/pdf/` | No changes |
| Notification centre | `NotificationCenter.tsx` | Extend for marketplace events |

### Screens to Modify
| Screen | File | Modifications |
|---|---|---|
| Workspace | `QuoteWorkspace.tsx` | Add org switcher, marketplace nav entries, AI draft button, supplier panel, product metadata display, plan gates |
| Marketing site | `MarketingSite.tsx` | Update business type dropdown; add buyer persona strip; update pricing for marketplace tier |
| Superadmin dashboard | `SuperadminDashboard.tsx` | Add marketplace moderation tabs, industry pack management, supplier verification |
| Document design settings | `DocumentDesignSettings.tsx` | Minor polish only (Phase 0.3) |
| Invoices panel | `InvoicesPanel.tsx` | Add `purchaseOrderId` link |
| Jobs panel | `JobsPanel.tsx` | Add `purchaseOrderId` link |
| Reports panel | `ReportsPanel.tsx` | Add marketplace metrics; pagination |
| Team panel | `TeamPanel.tsx` | Migrate to `OrganisationMembership` data model |
| Quote workspace catalogue | (inside QuoteWorkspace.tsx) | Display new ServiceItem product metadata fields |

### New Screens to Build

| Screen | Purpose | Phase |
|---|---|---|
| Org switcher modal | Switch between multiple orgs (shown only when user has multiple memberships) | Phase 0.4 |
| Org selector (post-login) | Choose workspace when user has multiple orgs and no activeOrganisationId | Phase 0.4 |
| Team Invitation Accept (`AcceptInvite.tsx`) | `/accept-invite?token=:token` — new user creates account; existing user clicks join | Phase 0.4b |
| AI Draft modal | Text input → AI quote generation | Phase 1.2 |
| Document upload modal | Upload PDF/image/Excel → extracted text review | Phase 1.3 |
| AI draft review | Review extracted lines, fill missing prices, read assumptions/questions/warnings | Phase 1.2/1.3 |
| Supplier panel | Tenant-scoped supplier contacts | Phase 1.4 |
| Industry pack admin (superadmin) | CRUD for industry packs | Phase 1.5 |
| Marketplace home | Entry point for iQuote Market experience | Phase 2 |
| Marketplace profile setup | Register as buyer or supplier | Phase 2.1 |
| Supplier verification status | Show verification badge and status | Phase 2.1 |
| RFQ creation wizard | Multi-step RFQ creation | Phase 2.2 |
| RFQ list (buyer) | List of buyer's posted RFQs | Phase 2.2 |
| RFQ detail (buyer) | RFQ with invitation list and proposal summary | Phase 2.2 |
| Invitation inbox (supplier) | Supplier's received invitations | Phase 2.3 |
| Invitation detail | Full RFQ scope + accept/decline | Phase 2.3 |
| Proposal editor (supplier) | Line items, timeline, terms form | Phase 2.4 |
| Proposal list (supplier) | Supplier's submitted proposals | Phase 2.4 |
| Proposal comparison (buyer) | Side-by-side comparison of received proposals | Phase 2.5 |
| Award confirmation | Select proposal(s), confirm award | Phase 2.5 |
| Purchase order detail | PO with line items, status, fulfilment | Phase 2.6 |
| Purchase order list | Buyer's POs | Phase 2.6 |
| Supplier PO view | Supplier sees their POs | Phase 2.6 |
| Delivery confirmation | Supplier marks fulfilled; buyer confirms receipt | Phase 2.7 |
| Dispute form | Buyer raises dispute on PO | Phase 2.8 |
| Superadmin marketplace | RFQ list, proposal list, audit, supplier verification | Phase 2 |
| Requisition form | Institutional: create purchase request | Phase 4.2 |
| Approval inbox | Approver's pending decisions | Phase 4.2 |
| Budget management | Budget codes and utilisation | Phase 4.3 |

---

## Navigation Hierarchy

### iQuote Business Workspace (existing, enhanced)

```
Workspace
├── Overview (dashboard)
├── Quotes
│   └── [Create quote — with AI Draft option]
├── Customers
├── Catalogue
│   └── [ServiceItem form with new metadata fields]
│   └── [Supplier contacts link]
├── Suppliers (Phase 1.4 — new panel)
├── Jobs (Growth+)
├── Finance / Invoices (Growth+)
├── Reports (Growth+)
├── Team (Growth+)
└── Settings
    ├── Business profile
    ├── Logo
    ├── Email settings
    ├── Payment settings
    └── Documents & Branding
```

### iQuote Market (new experience — Phase 2)

```
Market (top-level nav, accessible from workspace switcher)
├── Overview / Marketplace home
│   └── My RFQs summary + My proposals summary
├── Buyer
│   ├── Post an RFQ
│   ├── My RFQs
│   │   └── [RFQ detail → invitations → proposals → award]
│   └── Purchase Orders
│       └── [PO detail → delivery → dispute]
├── Supplier
│   ├── Invitation inbox
│   │   └── [Invitation detail → accept/decline → submit proposal]
│   ├── My Proposals
│   └── My Orders (POs received)
└── Profile
    └── Marketplace registration (buyer/supplier/both)
```

### iQuote Procurement (new experience — Phase 4)

```
Procurement
├── Requisitions
│   ├── New requisition
│   ├── My requisitions
│   └── Approval inbox
├── Purchase Orders (auto-linked to Market POs)
├── Budget management
└── Reports
    ├── Spend by supplier
    ├── Spend by budget code
    └── Approval turnaround
```

### Workspace Switcher (Phase 0.4)

The header shows the current organisation name with a dropdown chevron. When a user has more than one `OrganisationMembership` row, the chevron is active. Clicking it opens the org switcher component.

**Org Switcher Component (`<OrgSwitcher />`):**
- Appears in the workspace header only when the user has multiple `OrganisationMembership` rows.
- On open: calls `GET /api/auth/memberships` to list all orgs for the current user.
- Shows a dropdown with each org's name, type (Business / Personal), and the user's role in that org.
- Switching calls `POST /api/auth/switch-org` with `{ organisationId }`, then reloads the workspace.
- After reload, `OrgContext` refreshes to reflect the new active org.

```
[Current: Mwangi Bookshop ▼]
  → Switch to: Mwangi Events Ltd      Business  OWNER
  → Switch to: Personal (buyer)       Personal  OWNER
  + Create new organisation
```

**Org Selector Screen (post-login, Phase 0.4):**
- Shown after login if the user has multiple `OrganisationMembership` rows AND `User.activeOrganisationId` is null.
- Lists each org with: name, type badge (Business / Personal), and the user's role.
- Selecting an org calls `POST /api/auth/switch-org` and redirects to `/workspace`.
- If the user has exactly one org, this screen is skipped entirely.

**Team Invitation Accept Screen (`web/src/AcceptInvite.tsx`, Phase 0.4b):**
- Route: `/accept-invite?token=:token`
- Calls `GET /api/team/accept-invite?token=:token` on mount to validate the token and retrieve the org name and invitee email.
- Two states:
  - **User is not logged in:** Shows the org name ("You've been invited to join Mwangi Bookshop") and fields for name and password to create an account. On submit, calls `POST /api/team/accept-invite` with `{ token, name, password }`. On success, redirects to `/workspace`.
  - **User is logged in:** Shows "Join [OrgName]" confirm button. On confirm, calls `POST /api/team/accept-invite` with `{ token }`. On success, refreshes `OrgContext` and shows the org switcher with the new org available.
- Error states: Expired token (`410`) → "This invitation has expired"; Already accepted (`409`) → "This invitation has already been used"; Wrong account (`403`) → "This invitation was sent to a different email address."

Switching calls `POST /api/auth/switch-org` and refreshes the workspace.

---

## User Journeys

### Journey 1: Business creates a quote with AI assistance (Phase 1.2)

1. User is in QuoteWorkspace → Quotes → "New Quote".
2. Clicks "✨ AI Draft" button.
3. AI Draft modal opens: `<textarea placeholder="Describe what you need to quote...">`.
4. User types: "Quote for ABC School: 10 cartons of A4 paper 500 sheets at 1800 each, 50 black pens at 55 each".
5. Submit → Loading spinner → API call to `POST /api/quotes/ai-draft`.
6. AI Draft Review screen appears:
   - Shows extracted lines table with quantities, prices, `needsPrice` indicators.
   - Shows `assumptions` and `questions` from AI.
   - User can edit any line.
   - Lines with `needsPrice = true` shown in amber with "Price needed" badge.
7. "Create quote from draft" → Populates standard quote editor.
8. User reviews, selects customer, sends.

### Journey 2: Buyer posts an RFQ (Phase 2.2–2.4)

1. User navigates to Market → Buyer → "Post an RFQ".
2. RFQ creation wizard (3 steps):
   - Step 1: What do you need? (category, scope description, attachments)
   - Step 2: Where and when? (location, timing, budget range, deadline)
   - Step 3: Review and publish
3. On publish: system runs matching algorithm → shows matched supplier list.
4. Buyer reviews list (shows verification badge, service categories, coverage).
5. Buyer selects which suppliers to invite → Confirm invitations.
6. RFQ moves to OPEN; invited suppliers notified.

### Journey 3: Supplier responds to invitation (Phase 2.3–2.4)

1. Supplier receives in-app notification: "New invitation for Printing RFQ".
2. Navigates to Market → Supplier → Invitation inbox.
3. Opens invitation detail: sees RFQ scope, category, location, timing, budget (if visible).
4. "Accept invitation" → proposal editor appears.
5. Fills in line items (from own catalogue or free-text), timeline, terms.
6. Submits proposal → visible to buyer.
7. If withdrawn: "Withdraw proposal" button (before deadline).

### Journey 4: Buyer compares proposals and awards (Phase 2.5)

1. Buyer receives notification: "3 proposals received for your printing RFQ".
2. Opens RFQ detail → Proposals tab → comparison view.
3. Table: supplier name | total price | timeline | terms. Sort by price.
4. Clicks "View detail" on individual proposals.
5. "Award this proposal" → confirmation modal.
6. Award confirmed → PO generated → Quote created in buyer's workspace.
7. Non-winning suppliers notified: "Thank you for submitting — another provider was selected."

### Journey 5: Document upload → RFQ (Phase 1.3 + Phase 2.2)

1. User navigates to Market → Buyer → "Post an RFQ from document".
2. Upload modal: drag-drop or click to upload PDF/image/Excel.
3. File submitted → OCR extraction in progress (loading state).
4. Extracted text shown in review panel; user can correct OCR errors.
5. "Extract items" → AI processes text → draft item list.
6. User reviews extracted lines → "Create RFQ from list".
7. RFQ creation wizard pre-populated with extracted items.

---

## Shared Component Library Gaps

The following components are needed across multiple screens and do not exist:

| Component | Used By | Priority |
|---|---|---|
| `PlanGate` | Anywhere Growth/Team feature is gated | P0 |
| `OrgSwitcher` | Workspace header | Phase 0.4 |
| `UpgradePrompt` | On 403 PLAN_FEATURE_CODE responses | Phase 0.2 |
| `AiDraftModal` | Quote editor | Phase 1.2 |
| `DocumentUploadModal` | Quote editor, RFQ creation | Phase 1.3 |
| `DraftReviewTable` | AI draft review | Phase 1.2–1.3 |
| `ProposalLineItemsTable` | Proposal editor and viewer | Phase 2.4 |
| `ProposalComparisonTable` | Buyer's proposal comparison | Phase 2.5 |
| `VerificationBadge` | Supplier profile displays | Phase 2.1 |
| `RFQStatusBadge` | RFQ lists | Phase 2.2 |
| `PurchaseOrderStatusBadge` | PO lists | Phase 2.6 |
| `BudgetProgressBar` | Requisition form | Phase 4.3 |
| `ConfirmationModal` | Award confirmation, PO issue, dispute | Multiple |
| `EmptyState` | Empty lists (consistent pattern) | P0 |
| `Pagination` | All paginated lists | P0 |
| `SearchBar` | All searchable lists | P0 |
| `FileAttachmentList` | RFQ attachments, job attachments | Phase 2.2 |

**Note:** `EmptyState`, `Pagination`, and `SearchBar` patterns exist informally in `QuoteWorkspace.tsx` but are not extracted as reusable components. The workspace refactoring work should extract them.

---

## Upgrade Prompt Component (`<UpgradePrompt />`)

When any API call returns HTTP 403 with a `PLAN_FEATURE_CODE` error code, the application must show an upgrade prompt rather than a generic error toast.

**Component signature:**
```tsx
<UpgradePrompt feature="jobs" />
// feature prop: 'jobs' | 'reports' | 'mpesa' | 'aiDraft' | 'teamSeats' | 'marketplace'
```

**Behaviour:**
- Rendered inline where the gated feature would appear (not as a modal).
- Shows the feature name, the minimum plan required, and a "Upgrade to Growth" button.
- On button click: navigates to `/billing` or opens the billing upgrade flow.

**Usage requirement:** This component MUST be used consistently across all plan-gated features:
- Jobs panel (Starter users)
- Reports panel (Starter users)
- M-Pesa customer payment (Starter users)
- AI Draft button (Starter users)
- Marketplace features (non-Growth users)

This ensures that every 403 `PLAN_FEATURE_CODE` response has a consistent, actionable UI response instead of a generic error.

---

## Snap to Quote Upload UI (Phase 1.3)

The quote creation flow gains a "Upload a list" button alongside the existing manual line-item entry.

**Upload trigger:** A "📎 Upload a list" button in the quote editor toolbar opens the Document Upload modal.

**Document Upload modal (`<DocumentUploadModal />`):**
- File picker accepting: JPEG, PNG, WEBP, PDF, XLSX.
- Drag-and-drop zone.
- Shows a progress spinner while the document is uploaded and OCR extraction runs.
- After extraction: shows the raw extracted text in a scrollable review panel so the user can verify or correct OCR errors before proceeding.
- "Extract items →" button sends the corrected text to the AI draft endpoint.

**AI Draft Review screen (`<DraftReviewTable />`):**
- Appears after the AI processes the extracted text.
- Shows extracted line items in a table: description, quantity, unit, unit price.
- Lines with `needsPrice = true` are shown in amber with a "Price needed" badge — user must fill price before continuing.
- Shows `assumptions`, `questions`, and `warnings` from the AI response below the table.
- "Create quote from draft" button is disabled until all `needsPrice = true` lines have prices filled.
- On confirm: populates the standard quote editor with the reviewed lines.

**Flow summary:**
1. User clicks "Upload a list" → Document Upload modal opens.
2. User selects file (JPEG / PNG / WEBP / PDF / XLSX).
3. File uploaded → OCR extraction in progress (spinner).
4. Extracted text shown for review; user corrects if needed.
5. "Extract items →" → AI processes text → Draft Review screen appears.
6. User reviews line items, fills missing prices, reads assumptions/questions.
7. "Create quote from draft" → standard quote editor pre-populated.

---

## Existing Screen Confirmations

**`web/src/DocumentDesignSettings.tsx` — CONFIRMED EXISTS.** This screen already exists in the codebase. Do not propose building it. Phase 0.3 work is minor polish only (flag activation and testing).

---

## Mobile and Responsive Behaviour

### Existing Behaviour
The current workspace is primarily desktop-designed but functions on mobile. The marketing site is responsive. The public quote and job progress pages are mobile-optimised.

### Minimum Requirements for 2.0

**iQuote Business (mobile):**
- Quote list and quote creation: fully usable on mobile.
- AI Draft modal: works on mobile keyboard.
- Notifications: readable on mobile.
- Settings: readable/editable on mobile.

**iQuote Market (mobile):**
- RFQ creation: multi-step wizard must work on mobile (Kenyan buyers often on phone).
- Invitation inbox: fully usable on mobile.
- Proposal submission: usable on mobile (supplier may be in the field).
- Proposal comparison: table must scroll horizontally on mobile, or switch to card view.
- PO view: readable on mobile.

**Breakpoints:**
- `< 640px`: mobile layout (single column, stacked navigation).
- `640px–1024px`: tablet (two-column where possible).
- `> 1024px`: desktop (sidebar + content).

**Specific mobile-first components:**
- Invitation inbox: card-based list (not table).
- Proposal comparison: horizontal scroll table with sticky first column (supplier name).
- RFQ wizard: step indicator at top, full-width form fields.

---

## Workspace Refactoring Priority

The `QuoteWorkspace.tsx` monolith (estimated 2,000+ lines) needs extraction before new panels can be added without collision. Extraction order:

1. Extract `DashboardPanel` (overview/stats).
2. Extract `QuoteListPanel` and `QuoteEditorPanel`.
3. Extract `CustomerPanel`.
4. Extract `CataloguePanel` (ServiceItems).
5. Extract `SettingsPanel`.
6. Add `SupplierPanel` (Phase 1.4) as a new extracted panel.
7. Add `MarketPanel` (Phase 2) as a new extracted panel.

Each extraction: move code to `web/src/panels/[name].tsx`, update `QuoteWorkspace.tsx` to render the extracted component, run build.

---

## State Management

**Current approach:** React component state + `api.ts` fetch wrapper. No external state manager.

**Decision for 2.0:** Continue with React state + React context for cross-component state (org context, plan entitlements, notification count). Do not add Redux or Zustand — the complexity does not justify a new dependency at this scale.

**Org context (Phase 0.4):** Add `OrgContext` provider that wraps the workspace, exposing:
```typescript
interface OrgContext {
  organisationId: string
  organisationName: string
  plan: PlanName
  entitlements: Entitlements
  memberships: { id: string; name: string }[]
  switchOrg: (orgId: string) => void
}
```

---

## Frontend Build and Quality

**Build command (web):** `npm run build` = `tsc -b && vite build`.
**Linter:** oxlint 1.90.0.
**TypeScript:** Strict mode enabled.

**New components must:** pass the TypeScript build, not introduce `any` types, and follow the existing naming convention (`PascalCase` components, `camelCase` props).

**Bundle size:** No new heavy dependencies without approval. The existing bundle includes `@react-pdf/renderer` (large). Any new library must be justified by use case.

