# Import and export plan

## Purpose

Make it practical for a business to bring its existing records into iQuote, keep them current, and take useful reports out. Imports and exports should live in the module that owns the records. The Settings page should retain a separate owner/admin workspace backup.

## Implementation status

The first CSV wave is implemented in Customers, Suppliers, and Catalogue & pricing: downloadable templates, up to 1,000 rows per import, validation preview, explicit skip/update duplicate choice, downloadable row errors, current-search exports, and recent import history. Imports are OWNER/ADMIN only. Catalogue imports omit on-hand stock; exports can include the current balance. The `DataTransferAudit` migration must be applied before import history appears. XLSX, variants, price lists, stock movement imports, and historical financial migration remain follow-up work.

## What exists today

- There is no structured CSV/XLSX import API or module export workflow.
- Spreadsheet parsing in `api/src/document-intake.ts` is used to read source documents for AI quote drafting. It does not create or update catalogue, contact, or financial records.
- Settings offers `GET /api/export/workspace.json` to OWNER/ADMIN. It is a versioned JSON snapshot (formatVersion 2), not a restore flow. It currently contains organisation profile, team summary, customers, quotes and lines, jobs and related detail, invoices/payment detail, payment attempts, service items, quote templates, subscription, and selected email settings.
- That export omits suppliers, price lists, product variants, restocking schedules, purchase orders, procurement/marketplace records, and interaction histories. It also selects only a subset of service-item fields. It should not be described as a complete backup until coverage and restore behavior are defined.
- Current records are already paginated in parts of the UI, so export must be server-side and based on the full filtered query, not just the visible page.
- Stock is stored as `ServiceItem.stockQty`; there is no stock movement ledger. A normal catalogue update can currently overwrite stock quantity without an auditable reason.
- Price lists currently hold a name, currency, discount type/value, minimum order value and active flag. They do not yet model customer groups, per-item prices, or effective dates.

## Where actions belong

| Module | Import | Export | Priority |
| --- | --- | --- | --- |
| Contacts (customers and, when unified, other contact categories) | Bulk add/update contacts from CSV/XLSX; map name, email, phone, company/category and optional source. | Current filtered contacts; optionally separate customer/supplier sheets with category and source. | Phase 1 |
| Catalogue & pricing → Products and services | Bulk create/update items; include SKU, ISBN, barcode, category, unit, price, tax, cost, supplier reference, stock tracking and reorder threshold. Variants should use a second sheet keyed by parent SKU. | Full or filtered product/service list, including identifiers, prices, cost where permitted, variants and stock fields. | Phase 1 |
| Catalogue & pricing → Price lists | Import list headers and discount rules. Once the model supports them, include customer-group scope and effective dates. | Price lists and their rules/scope as separate sheets. | Phase 1, after schema decision |
| Suppliers | Import supplier directory and contact details; stable external key or normalized name for matching. | Filtered supplier directory. | Phase 1 |
| Stock / Restocking | Import opening balances only at first; later import dated movements or receipts against purchase orders. | Stock on hand, low-stock list, and dated stock movement ledger. | Phase 2, after ledger |
| Procurement / purchase orders | Do not create issued orders from an ordinary spreadsheet. Later offer controlled supplier catalogue/receipt import, and a reviewed draft PO import if there is a clear migration need. | Purchase orders, line items, supplier, status and received quantities. | Phase 2 |
| Quotes | Avoid importing live sent/approved quotes through the everyday import tool. Offer a controlled historical migration only if required, preserving original reference, dates, customer and status. | Quote register and line-item detail, filtered by date/status/customer. | Phase 3 |
| Jobs | No generic import initially; historical migration must resolve customer/quote links and status deliberately. | Jobs, milestones, costs and status history as separate sheets. | Phase 3 |
| Invoices, payments and refunds | Never treat a normal CSV import as a payment. A controlled opening-balance or historical migration workflow must preserve references, dates, currency and reconciliation totals, and must not send invoices or trigger payment actions. | Invoice register, line details, payments/refunds, balances and reconciliation report; OWNER/ADMIN only. | Phase 3 |
| Reports | Not applicable. | Exports are the report output: sales, quote conversion, outstanding invoices, costs, stock, supplier spend and customer activity. Respect report filters and permissions. | Phase 1–3 |
| Settings → Workspace data | A separate full restore tool may be added only after a versioned backup contract and relationship-safe restore behavior exist. | Keep the full workspace JSON backup here; clearly state its coverage/version and do not imply it is an import template. | Improve now |

The Contacts module proposed in `CONTACTS_INBOX_SOCIAL_MODULE.md` should own contact import/export rather than creating parallel customer and supplier upload screens. If customers and suppliers remain separate screens in the first iteration, put the same shared import flow in each and keep the underlying contact matching rules consistent.

## Recommended user flow

1. From the relevant module, choose **Import** or **Export**. Import offers a downloadable template and a link to the field guide; export defaults to the current filters and offers “current view” or “all records I can access.”
2. Upload CSV first (UTF-8, comma-separated) and XLSX where multiple related sheets are useful. Show supported formats and file-size/row limits before upload.
3. Preview the detected sheet and headers. Let the user map source columns to iQuote fields, show sample values, and flag unrecognized columns. Save mappings per business for repeat imports.
4. Validate the entire file without writing data. Show counts for new, matched, unchanged, invalid and ambiguous rows. Each issue should identify the sheet, row, field and reason; allow downloading an error file.
5. Let the user choose a duplicate policy where relevant: create new, update matched records, or skip matches. Show exactly what will change, including overwritten values. No silent partial success.
6. On confirmation, process as an import job with an audit record, progress and a downloadable result. Use transactions or safe batches, and make retrying the same batch idempotent.

For small contact/catalogue files, validation and apply can be synchronous if bounded. Larger jobs should run asynchronously. Every operation must be tenant-scoped on the server; a client-provided organisation ID is never authoritative.

## Matching and safety rules

- Do not require internal database IDs in user templates. Accept an optional `external_id` column and use domain keys: contacts by normalized email/phone with ambiguous cases reviewed; suppliers by external ID or normalized name; catalogue items by external ID or SKU, with category + name as a review suggestion only. SKU and barcode are not currently unique in the schema, so the importer must detect duplicates rather than assume uniqueness.
- Keep an import batch ID and row result. If users repeat an upload after a timeout, the same batch must not duplicate records.
- Validate numbers, dates, currency codes, enum values and cross-row references before applying. Reject formulas/macros and do not evaluate spreadsheet formulas. Protect CSV exports from spreadsheet formula injection by escaping cells beginning with `=`, `+`, `-` or `@` where they are text.
- Require OWNER/ADMIN for imports initially. Keep financial exports OWNER/ADMIN. Lower roles can only export non-sensitive records if their existing role permissions allow access. Audit actor, time, module, filename, operation and counts; never log full PII rows or credentials.
- Export secrets, session tokens, WhatsApp credentials, API keys and provider tokens never. Exclude message contents by default; a future inbox export needs its own scope and permission.
- A workspace JSON export is a backup artifact; operational CSV/XLSX exports are reports/migration files. A backup restore must be a separate, explicit workflow with version checks, tenant and relation validation, a dry run, collision strategy, and a recoverable transaction plan.

## Stock dependency

Before adding a general stock import or “edit quantity” action, add a stock movement ledger. Each movement should record organisation/item, signed quantity delta, movement type (opening balance, receipt/restock, sale/usage, return, damage, correction), reason, timestamp, actor and optional supplier/PO/source reference. Update `stockQty` and append the movement atomically. The first stock import should be an **opening balance** action that records the baseline as a movement; subsequent imports should be dated receipts/adjustments, never silent replacements of the current balance. Catalogue exports may show on-hand quantity, but quantity cells in a product update import should be read-only/ignored after the opening-balance step.

## Price-list dependency

Decide whether lists are broad discount rules or item-level price overrides before importing them. The current model only supports a list-level discount. To support the requested customer targeting and start/end dates, add explicit relations to customer groups (or defined customer segments) and `startsAt`/`endsAt`, with server-side validation and one rule for overlapping lists. If different books/services need unique prices inside one list, add price-list item rows keyed to the catalogue item/variant. Then template import can use linked sheets (list header, rules, eligible groups, item prices) and export those same relationships without encoding them in a JSON cell.

## Rollout

### Phase 1 — Get businesses onboarded

- Shared import/export framework, template download, preview/validation, duplicate review and import result history.
- Customers/contacts, suppliers, products/services and product variants.
- Price lists after deciding list scope and adding any necessary schema fields.
- Export current filtered contacts, suppliers, catalogue, variants and price lists.
- Expand or relabel the Settings JSON export so its exact included modules and omissions are explicit.

### Phase 2 — Inventory and procurement

- Stock movement model and audited opening-balance import.
- Restock receipts that can match suppliers/purchase orders; movement-history and low-stock exports.
- Purchase order exports and carefully scoped draft import if customers need migration from an existing system.

### Phase 3 — Financial and historical migration

- Reporting exports for quotes, jobs, invoices, payments, refunds, costs and balances.
- Separate controlled historical migration tools, with duplicate/idempotency keys and reconciliation summaries. Never make these ordinary “upload a spreadsheet” operations.

## Suggested first templates

- `contacts.csv`: `external_id,name,email,phone,category,company,source,notes`
- `suppliers.csv`: `external_id,name,contact_name,email,phone,address,website,notes`
- `catalogue.csv`: `external_id,name,kind,category,subcategory,description,unit,sku,isbn,barcode,default_price,tax_rate,cost_price,supplier_name,supplier_sku,track_stock,reorder_level`
- `variants.csv`: `parent_sku,variant_name,sku,default_price,attributes_json` (or normalized attribute columns if variant needs filtering/reporting)
- `opening_stock.csv`: `sku,quantity,effective_at,reason,reference` — only after the movement ledger exists.
- `price_lists.csv`: initially the current fields; after the model update add `starts_at,ends_at,customer_group,scope`, plus a separate `price_list_items.csv` if item-level prices are supported.

All templates should include an example row on a separate “Instructions” sheet for XLSX, not a live record. CSV template downloads should include headers and a separate help page explaining allowed values, date format (ISO 8601), decimal separator and organisation currency behavior.

## Decisions to make before implementation

1. Are customer groups manual tags, saved segments, or a first-class entity? This determines price-list targeting and contact imports.
2. Do price lists only apply percentage/fixed discounts, or can a list override prices by product/variant?
3. Should imports support XLSX in v1, or begin with CSV and add XLSX for linked multi-sheet data?
4. Which historical data must move into iQuote: only contacts/catalogue/stock, or also quotes/jobs/invoices? Financial migration deserves a separate reconciliation workflow.

Recommended default: CSV-first imports for contacts, suppliers and catalogue; XLSX for linked variants/price-list sheets; no ordinary financial imports; establish the stock ledger before stock uploads.
