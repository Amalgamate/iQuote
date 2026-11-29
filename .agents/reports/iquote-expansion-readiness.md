# iQuote — Expansion Readiness Assessment
*Evaluates how well the current architecture supports each proposed capability.*

**Classification scale:**
- **Already supported** — works today, no changes needed
- **Supported with minor changes** — 1–3 day effort; existing patterns, no schema migration
- **Requires extension** — new API endpoints, minor schema addition, 1–2 week effort
- **Requires new module** — substantial new feature; new schema models, significant frontend, 2–6 week effort
- **Requires significant architectural change** — fundamentally different model; multi-week+ effort, risks to existing features

---

## 1. Snap to Quote / AI List Extraction

**Classification: Requires new module**

What exists: `api/src/ai-quote.ts` defines the full Anthropic `propose_quote` tool schema, input validation, and price-source rules. The validator ensures the AI cannot invent prices. This is production-quality code for the core validation layer.

What is missing: No live AI endpoint in `index.ts`. No ANTHROPIC_API_KEY or OPENAI_API_KEY in `.env.prod.example`. No connection between user input and the AI tool call.

Path to implementation: Wire a new `POST /api/quotes/ai-draft` endpoint in `index.ts` that accepts `{ text }`, calls Claude API with the `PROPOSE_QUOTE_TOOL`, passes through `validateProposal()`, and returns a draft quote. The frontend needs a "Describe your quote" text box and a draft review screen.

Effort: Medium (1–2 weeks). The hardest part — the tool schema and validator — is already done.

---

## 2. PDF / Image / Handwritten / Excel Processing (Document Input)

**Classification: Requires new module**

What exists: File upload infrastructure (`POST /api/settings/logo`; multer configured); `image-size` package available. The `ai-quote.ts` validator can handle extracted text from any source.

What is missing: No OCR library (e.g., Tesseract.js or Google Vision API). No Excel/CSV parser. No pipeline to extract structured text from images and pass it to the AI quote tool. No multipart upload endpoint for quote input documents.

Path to implementation: Add a document upload endpoint, integrate an OCR service (e.g., Google Cloud Vision or AWS Textract for handwriting), extract text, feed to `ai-quote.ts` → `validateProposal()`. Excel/CSV parsing is simpler — a library like `xlsx` can extract structured row data directly.

Effort: Medium-to-large (2–4 weeks depending on OCR provider choices). OCR accuracy for handwritten Kenyan invoices needs real testing.

---

## 3. Supplier Discovery and Matching

**Classification: Requires significant architectural change**

What exists: `Supplier` model in schema (tenant-scoped contact book, not a marketplace supplier). `docs/marketplace/STAGE13_SCHEMA_DESIGN.md` has a full designed schema: `MarketplaceProfile`, `RFQ`, `RFQInvitation`, `MarketplaceProposal`. These are design artifacts only — not in `schema.prisma`.

What is missing: Marketplace models in production schema. Provider profile management. Matching algorithm. Admin verification workflow. This requires the Stage 12 demand validation first (per CHECKLIST.md).

Path to implementation: Run Stage 12 demand validation → GO decision → implement Stage 13 schema. The existing Organisation/User infrastructure is reusable. The designed schema is thorough.

Effort: Large (4–8 weeks after Stage 12 evidence). Cannot start without founder's GO decision.

---

## 4. Multi-Supplier Quote Requests

**Classification: Requires significant architectural change**

What exists: Quote model supports one supplier → one customer. No multi-recipient quote concept.

What is missing: RFQ model that links one buyer request to multiple provider invitations. Provider response (proposal) model. Privacy enforcement between competing providers. This is core marketplace infrastructure.

Path: Part of Stage 13 marketplace schema. Cannot be bolted onto the existing Quote model without confusion.

---

## 5. Quote Comparisons (Buyer Comparing Multiple Quotes)

**Classification: Requires new module**

What exists: Quote display (QuoteDocument.tsx, QuotePdf.tsx) handles individual quote rendering well.

What is missing: A buyer-side comparison view. No data model for grouping proposals by RFQ. No comparison UI.

Path: Once marketplace proposals exist (Stage 13), a comparison screen takes 1–2 weeks. The underlying data structure is already in the design doc.

---

## 6. Wholesale / Retail Price Lists

**Classification: Requires extension**

What exists: `ServiceItem.defaultPrice` is a single price per item. No price tiers or customer-group pricing.

What is missing: Price list model (e.g., a `PriceList` table linking ServiceItem to price tiers or customer groups). Price list selection on quote creation.

Path: Add `PriceList` and `PriceListItem` models. Modify quote line creation to accept a price list override. This is a schema addition but does not change the core quote engine.

Effort: Medium (1–2 weeks).

---

## 7. Product Catalogues and Supplier Listings

**Classification: Supported with minor changes**

What exists: Full ServiceItem catalogue with new product metadata fields (SKU, ISBN, publisher, subcategory, supplierName, supplierSku, costPrice, gradeLevel, variant, barcode, imageUrl). Industry packs for 16 business types seed detailed product data. The `GET /api/service-items` endpoint returns all fields.

What is missing: Frontend catalogue views that expose the new metadata fields (the `ServiceItem` type in `QuoteWorkspace.tsx` does not yet display sku/isbn/publisher etc.). Image display for `imageUrl`. Filtering by subcategory/gradeLevel in the catalogue UI.

Effort: Small-to-medium (1 week to expose new fields in frontend).

---

## 8. Product Variants and Specs

**Classification: Supported with minor changes**

What exists: `ServiceItem.variant` field (text string). `ServiceItem.sku`, `barcode`, `gradeLevel`, `subcategory` provide product spec metadata.

What is missing: Structured variant modelling (e.g., size × colour matrix). Currently `variant` is a free-text string. No variant-aware stock tracking. No variant selection on quote line entry.

Path: Extend to a `ServiceItemVariant` model for structured variants. This is an extension, not a rebuild.

Effort: Medium (1–2 weeks for structured variants).

---

## 9. Consolidated Shopping Baskets

**Classification: Requires new module**

What exists: Quote lines serve as an ad-hoc basket for one quote. No shared basket across multiple supplier quotes.

What is missing: A basket model that aggregates line items from multiple suppliers. This requires the marketplace to exist first (supplier discovery, multi-supplier quotes) and then a basket aggregation layer.

Effort: Dependent on marketplace. Post-marketplace addition: medium (2–3 weeks).

---

## 10. Purchase Orders

**Classification: Requires new module**

What exists: Job model approximates a work order for service delivery. Invoice model handles payment requests.

What is missing: A formal PO model with PO number, delivery address, payment terms, and goods receipt confirmation. PO is typically a buyer-to-supplier document, different from an invoice (supplier-to-buyer).

Path: Add `PurchaseOrder` model. This is a new module that can build on existing customer/supplier infrastructure.

Effort: Medium (2–3 weeks for a basic PO module).

---

## 11. Partial Supplier Awards

**Classification: Requires significant architectural change**

What exists: Quote approval is all-or-nothing (APPROVED/DECLINED). No concept of awarding different line items to different suppliers.

What is missing: Line-item-level supplier assignment. This requires the marketplace RFQ/proposal infrastructure to exist first, plus a new award model that maps individual quote lines to individual proposals.

Effort: Large. Requires marketplace + new award logic.

---

## 12. Supplier Delivery Management

**Classification: Requires new module**

What exists: Job milestones provide a simple delivery tracking structure. Job status (PLANNED → IN_PROGRESS → COMPLETED).

What is missing: Supplier-specific delivery workflows (dispatch notes, delivery confirmation, proof of delivery). Location tracking. This is a logistics layer on top of Jobs.

Effort: Medium-large (2–4 weeks for a delivery management module within Jobs).

---

## 13. Recurring Restocking

**Classification: Requires new module**

What exists: Quotes can be duplicated (revision functionality). No scheduled/recurring quote capability.

What is missing: A recurring order scheduler that generates new quotes/orders at defined intervals. Standing order model.

Effort: Medium (2 weeks for a basic recurring order scheduler).

---

## 14. Institutional Procurement Workflows

**Classification: Requires new module**

What exists: Team roles (OWNER/ADMIN/MEMBER) provide some approval hierarchy. Invoice/job workflows handle the financial side.

What is missing: Multi-level approval chains. Budget authorisation. Requisition → PO → delivery → invoice → payment cycle. Delegation of authority rules.

Effort: Large. Institutional procurement is a significant standalone module.

---

## Industry Vertical Readiness

| Vertical | Readiness | Gaps |
|---|---|---|
| Bookshops / Publishers | ✅ Ready | 55+ items seeded with ISBN, publisher, gradeLevel; API accepts all fields |
| Education / School supplies | ✅ Ready | Same as bookshop; subcategory and gradeLevel fields exist |
| Hardware / Construction | ✅ Ready | 14-item hardware pack; building materials, plumbing, electrical categories |
| Pharmacy / Medical | ✅ Ready | 12-item pharmacy pack; could expand with prescription handling |
| Restaurants / Hospitality | ✅ Ready | 11-item restaurant pack; catering event template |
| Auto Repair / Automotive | ✅ Ready | 12-item auto pack; labour + parts pattern |
| Salon / Beauty | ✅ Ready | 11-item salon pack |
| Tailoring / Fashion | ✅ Ready | 10-item tailoring pack with fabric metering |
| Printing / Branding | ✅ Ready | 10-item printing pack |
| Events / Equipment Rental | ✅ Ready | 10-item events pack; rental unit modelling works |
| Photography | ✅ Ready | 10-item photography pack |
| Universities / TVET / KMTC | ⚠️ Partial | No institution-specific pack; would use retail/services general pack |
| Medical / Lab Supplies | ⚠️ Partial | Pharmacy pack exists; lab equipment, reagents not modelled |
| Agriculture / Agrovets | ❌ Missing | No agrovet pack; could add with existing ServiceItem schema |
| Office / Institutional | ❌ Missing | No office supplies pack; would need separate pack |
| Industrial / Manufacturing | ❌ Missing | No industrial pack; existing schema supports it |
| Professional Services | ⚠️ Partial | General pack covers consulting; no specialised legal/accounting pack |
| Retail / Wholesale | ✅ Ready | Retail pack; `defaultPrice` field; wholesale needs price tiers |

**Key finding:** The ServiceItem schema (with new product fields) is flexible enough for all verticals. The configurable industry pack system (`getIndustryPack()` function) means adding a new vertical is a data addition in `industry-packs.ts`, not an architectural change. All 10 new packs added in migration 20261128000000 work within the existing schema.

---

## Architecture Configurability Assessment

| Question | Assessment |
|---|---|
| Is the industry pack system configurable? | Partially. Pack matching is code (switch logic in `getIndustryPack()`); packs are TypeScript data. Adding a new vertical requires a code change and redeploy — not an admin-configurable catalogue. |
| Is product metadata extensible? | Yes. The 15 new fields on ServiceItem cover most verticals. Additional metadata can be added via migration. |
| Are categories hardcoded? | Yes. Categories are free-text strings on ServiceItem. No category model or admin management. |
| Are business types hardcoded? | Yes. Types are hardcoded in both `MarketingSite.tsx` and `QuoteWorkspace.tsx` dropdowns. |
| Can a business switch verticals? | Yes — the `businessType` field on Organisation is a free string. `ensureIndustryDefaults` only runs once at registration. Changing it later does not reseed catalogue items. |

---

## Top Expansion Opportunities (Ranked by Readiness)

1. **Expose product catalogue metadata in the frontend** — New fields (SKU, ISBN, publisher, gradeLevel, subcategory) are already in the schema and API. Only frontend work needed. 1 week.

2. **AI quote drafting** — `ai-quote.ts` is production-ready. One endpoint + a simple UI text box gets "describe your quote in text" working. 1–2 weeks.

3. **Add missing industry packs** (agrovets, office supplies, lab/medical, industrial) — Pure data additions to `industry-packs.ts` + dropdown options. 2–3 days per pack.

4. **Price lists / wholesale tiers** — Schema extension (PriceList model); moderate frontend work. Does not break existing quote flow. 1–2 weeks.

5. **Admin-configurable industry packs and categories** — Move packs and categories from code to database; add superadmin CRUD. Architecture change, but contained. 2–3 weeks.

6. **PDF/Excel/image input for quotes** — Build on `ai-quote.ts` validator; add OCR integration. Real value for Kenyan SMEs handling handwritten shopping lists. 2–4 weeks.

7. **Marketplace / supplier discovery** — Requires Stage 12 demand validation first. Schema design complete. Large effort after GO decision.
