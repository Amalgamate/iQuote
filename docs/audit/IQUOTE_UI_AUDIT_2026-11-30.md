# iQuote UI audit, 30 Nov 2026

Method: static review of web/src (TSX + CSS) plus the invoice-detail screenshot you sent. I did not run the app in a browser, so visual findings marked (verify) need a look on screen. Alignment fix already applied: `invoice-delivery-history` and `.panel-heading` padding (Workspace.css).

## 1. Unstyled screens (highest impact)
About 40 classes used in TSX have no CSS rule anywhere in Workspace.css, index.css, App.css or the other stylesheets. Those parts render with browser defaults or inherited styling (verify each on screen):
- Procurement: approval-timeline, approval-step, approval-icon, approval-info, approval-status, approval-comments, budget-progress-bar/-fill/-label, stats-card/-label/-value, form-success
- Modals: workspace-modal, restocking-modal, modal-header, modal-close (Developer, Price lists, Restocking), line-items-form, restock-line, table-secondary, section-description, scope-options, one-time-secret, checkbox-row
- Jobs/Reports: btn, btn-sm (Jobs, Reports), job-detail, job-link-quote-panel
- Proposals: proposal-comparison, proposal-form-wrap, proposal-totals, proposal-award-result
- Other: public-invoice-card, customer-activity-chart, customer-top-customers, subscription-settings-card, product-update-admin, workspace-detail-page, status-completed, pwa-push-toggle, pdf-download-control, sr-only (screen-reader-only text is therefore visible)
Note: `modal-*`/`workspace-modal` with no CSS means modals may not overlay at all.

## 2. Design-system inconsistency
- Three greens and a teal/navy mix: #176b4b (46 uses, the brand), #13795b (11), #0f766e (12, topbar domain link), #0a1128 navy (7). 276 distinct hex colours in Workspace.css; no CSS variables used for them.
- Fonts: Inter, Manrope, DM Sans, Poppins, Montserrat, Georgia are all in play (chatbot uses Poppins/Montserrat, billing uses Georgia headings). Pick two.
- Font sizes: 7px to 29px; 9px used 37 times and 10px 81 times. Text of 7-10px is below readable minimum (about 200 declarations). Move to a scale (12/13/14/16/20/24), nothing under 11px.
- Border radius: 4, 6, 7, 8, 9, 10, 13 px. Standardise to 6 / 10 / 999.
- Two parallel stylesheets: legacy App.css (`.panel`, `.panel-header`, `th/td` global padding 14px 18px) and Workspace.css (`.workspace-panel`, `.panel-heading`). Global `table, th, td` rules leak into every table.
- Spacing insets differ between panels (17, 18, 20, 22, 24, 26px). Define one inset token.

## 3. Alignment/layout
- Fixed: delivery history block flush to card edge; heading 17px vs grid 20px.
- (verify) `quote-composer-sheet` panel headings use 22px padding, other panels 20px.
- (verify) Topbar is sticky and the content's page title ("INVOICE DETAIL", Download PDF) sits tight under it; add scroll-margin/top spacing.
- Invoice detail shows the quote number (QT-2026-0001) as the invoice title. Invoices should show their own number (INV-...), with "From QT-..." as secondary text. Likely data/logic bug, not just UI.
- Sidebar "Proposals" item is greyed (looks disabled) between active items; confirm it is intentional.
- Many tables lack min-width / horizontal scroll wrappers outside `.table-scroll` (Procurement, PO, RFQ).

## 4. Responsiveness
- Breakpoints are scattered (480, 640, 760, 780, 850, 900, 1100): near-duplicates 760/780. Consolidate to 640/900/1100.
- Document designer collapses at 1050px; the rest of the app at 760-900px.
- No evidence of touch-target sizing: many controls have 30-34px height (icon buttons 30px). Aim 40px+ on mobile.
- Sticky preview (`.document-design-preview` top:18px) is fine on desktop but overlaps the sticky topbar (verify).

## 5. Accessibility
- Focus: only 4 `:focus-visible` rules and 3 `outline: none/0`; most buttons/inputs rely on the default or lose it. Add one global `:focus-visible` ring.
- Colour contrast: greys like #a8a29e, #849188, #98a29b, #94a3b8 on white/pale backgrounds at 9-11px fail WCAG AA (verify with a checker).
- `sr-only` class is missing (QuoteChatter), so hidden labels show or are absent.
- Click handlers on non-buttons: QuoteWorkspace 7, InvoicesPanel 1, JobsPanel 1, PurchaseOrders 1, PriceLists 1, Restocking 1, Developer 2, PwaControls 1, Chatbot 1 (`div/span/tr/li onClick`): not keyboard accessible. Use `<button>` or add role/tabIndex/onKeyDown.
- Buttons without `type=`: MarketingSite 20, MarketplaceCommercialAdmin 5, SuperadminDashboard 1, BillingGate 1; default type is submit and can submit forms by accident.
- Inputs without id/aria-label (crude count, many are probably wrapped in `<label>`): QuoteWorkspace 64, ProcurementPanel 16, InvoicesPanel 15, Superadmin 14, DocumentDesign 13, IndustryPacks 13, JobsPanel 13. Spot check.
- Colour-only status (delivery status text colours, status pills) with no icon/text variant.
- Native `confirm/alert` dialogs: Superadmin 12, QuoteWorkspace 7, others 1-2 each. Inconsistent with app look, not themed, block the UI thread. Replace with one confirm modal.

## 6. Code-level UI debt
- Inline `style={{}}`: SuperadminDashboard 50, ProcurementPanel 14, IndustryPacksAdmin 8. Move to classes.
- Giant components: QuoteWorkspace.tsx 2,345 lines, SuperadminDashboard 1,311, JobsPanel 757, PurchaseOrders 771, InvoicesPanel 640: hard to restyle consistently.
- `workspace-modal` etc. suggest each panel reinvents its modal; create one `<Modal>` with focus trap, Esc, scroll lock.
- Long invoice email-history line is a single concatenated string; split into labelled parts (status chip, recipient, date, PDF note).

## 7. States and copy (verify on screen)
- Check each panel for loading, empty and error states; `.empty-state` exists in App.css but is used by only three panels.
- Currency shown as "Ksh 5,800.00" in totals and "KES" in the Currency field: use one form.
- Dates: "28 Nov 2026" consistent; due date shows "—" (fine).
- Trial chip "Trial Quotes 7/7 • Invoices 1/7": at 7/7 the quote limit is reached, but there is no inline warning/upgrade hint in the topbar.

## Suggested order
1. Write CSS for the ~40 unstyled classes (start with modals, Procurement approvals, Proposals).
2. Add global `:focus-visible`, `.sr-only`, minimum 11px font size, and a CSS-variable palette.
3. Replace native confirm/alert with one modal; convert click-on-div to buttons.
4. Fix invoice number display.
5. Screenshot pass at 1440, 1024, 390 px for every screen, then collapse breakpoints and spacing tokens.
