# Implementation Plan — iQuote Phase 1.1: Product Catalogue Frontend Completion

## Context established from code reading

**Files that will change:**
- `web/src/QuoteWorkspace.tsx` — the single file containing all types, state, handlers, list view, and modal

**Files to leave untouched:**
- `api/src/index.ts` — the backend already accepts and returns all 15 fields; no API changes needed
- `web/src/Workspace.css` — new CSS rules will be added, but existing rules are not modified

**Key facts found:**

1. The `ServiceItem` TypeScript type (line 40) currently has **8 fields**: `id`, `name`, `category`, `kind`, `description`, `unit`, `defaultPrice`, `defaultTaxRate`, `isStarter`. All 15 migration fields are **missing** from this type.

2. The `ServiceForm` TypeScript type (line 42) is the edit-modal state shape. It currently has: `id`, `name`, `category`, `kind`, `description`, `unit`, `defaultPrice`, `defaultTaxRate`. All 15 fields are **missing**.

3. `blankService` (line 87) is the reset constant for `ServiceForm`. It needs new fields added with appropriate empty defaults.

4. `openServiceForm()` (line 723) maps a `ServiceItem` into a `ServiceForm`. Every new field needs a mapping expression.

5. `saveServiceItem()` (line 729) constructs `payload` manually. All 15 new fields must be added to this object.

6. The **list view** (inside `{page === 'services' && ...}`, line 1227) renders a `<table>` with columns: Name, Category, Type, Unit, Default price, (actions). The thumbnail and supplementary badges go in the Name cell's `<td>`.

7. The **service edit modal** (line 1517 in the final render) uses a `<div className="settings-grid">` containing `<label>` elements. New field sections go inside this grid, grouped logically.

8. The **role check pattern** already exists: `user.teamRole === 'OWNER' || user.teamRole === 'ADMIN'` gates the Document Design section and the M-Pesa settings. The same expression gates the Supplier & Cost section.

9. The API `GET /api/service-items` returns all 15 fields; `POST` and `PUT` already accept all 15 fields. The backend serialises `costPrice` as a number (Decimal → Number). The frontend payload just needs to include the new fields.

10. `filteredServiceItems` (line 550) filters by `name`, `category`, `description`, `kind`. Extend to also search `subcategory`, `sku`, `isbn`, `variant`, `barcode`, `supplierName`.

11. No separate component file is needed. The modal is currently inline JSX at the bottom of `AuthenticatedWorkspace`; keeping it inline is consistent with the existing customer modal and template modal patterns.

12. The `customer-modal` CSS class currently constrains modal width to `min(440px, 100%)`. The extended service form has 5 sections and will overflow. A wider variant class `service-modal` at `min(620px, 100%)` is needed.

13. `Workspace.css` already defines `.settings-grid`, `.span-two`, `.field-label`, `.field-hint`, `.status-badge`, `.checkbox-field-label` — all usable for new sections without new CSS classes, except the modal width and optional thumbnail/badge display rules.

---

## Implementation Plan

- [ ] 1. Extend the `ServiceItem` and `ServiceForm` TypeScript types, and update `blankService`.

  **What:** Add all 15 new fields to `ServiceItem` with correct TypeScript types. Add them to `ServiceForm` with string representations for controlled inputs. Update `blankService` with empty-string or `false` defaults.

  **`ServiceItem` additions** (nullable fields → `| null`, boolean → `boolean`, integers → `number | null`):
  ```
  sku: string | null
  isbn: string | null
  publisher: string | null
  subcategory: string | null
  supplierName: string | null
  supplierSku: string | null
  costPrice: number | null
  imageUrl: string | null
  gradeLevel: string | null
  variant: string | null
  barcode: string | null
  trackStock: boolean
  stockQty: number | null
  reorderLevel: number | null
  ```

  **`ServiceForm` additions** (all as `string` for `<input>` binding, except `trackStock` as `boolean`):
  ```
  sku: string
  isbn: string
  publisher: string
  subcategory: string
  supplierName: string
  supplierSku: string
  costPrice: string
  imageUrl: string
  gradeLevel: string
  variant: string
  barcode: string
  trackStock: boolean
  stockQty: string
  reorderLevel: string
  ```

  **`blankService` additions:**
  ```
  sku: '', isbn: '', publisher: '', subcategory: '', supplierName: '', supplierSku: '',
  costPrice: '', imageUrl: '', gradeLevel: '', variant: '', barcode: '',
  trackStock: false, stockQty: '', reorderLevel: ''
  ```

  Files: `web/src/QuoteWorkspace.tsx` (lines 40–42, 87)

  Verify: `cd web && npm run build` — TypeScript compilation succeeds with zero errors.

---

- [ ] 2. Update `openServiceForm()` to map all 15 new fields from `ServiceItem` into `ServiceForm`.

  **What:** In the `item ? { ... } : blankService` expression inside `openServiceForm`, add the 15 field mappings. String fields: `String(item.fieldName ?? '')`. `costPrice`: `item.costPrice === null ? '' : String(item.costPrice)`. Integer fields (`stockQty`, `reorderLevel`): same pattern as `costPrice`. `trackStock`: `item.trackStock`.

  Files: `web/src/QuoteWorkspace.tsx` (line 725 area)

  Verify: `cd web && npm run build` — no TypeScript errors; opening any existing item in the modal should not throw a runtime error.

---

- [ ] 3. Update `saveServiceItem()` to include all 15 new fields in the POST/PUT payload.

  **What:** Extend the `payload` object in `saveServiceItem()`. String fields send `serviceForm.fieldName.trim() || null` (empty string → null). `costPrice`, `stockQty`, `reorderLevel` send `serviceForm.field === '' ? null : Number(serviceForm.field)`. `trackStock` sends `serviceForm.trackStock` (boolean directly).

  **Full payload additions:**
  ```ts
  sku: serviceForm.sku.trim() || null,
  isbn: serviceForm.isbn.trim() || null,
  publisher: serviceForm.publisher.trim() || null,
  subcategory: serviceForm.subcategory.trim() || null,
  supplierName: serviceForm.supplierName.trim() || null,
  supplierSku: serviceForm.supplierSku.trim() || null,
  costPrice: serviceForm.costPrice === '' ? null : Number(serviceForm.costPrice),
  imageUrl: serviceForm.imageUrl.trim() || null,
  gradeLevel: serviceForm.gradeLevel.trim() || null,
  variant: serviceForm.variant.trim() || null,
  barcode: serviceForm.barcode.trim() || null,
  trackStock: serviceForm.trackStock,
  stockQty: serviceForm.stockQty === '' ? null : Number(serviceForm.stockQty),
  reorderLevel: serviceForm.reorderLevel === '' ? null : Number(serviceForm.reorderLevel),
  ```

  Files: `web/src/QuoteWorkspace.tsx` (line 733 area)

  Verify: `cd web && npm run build` — zero TypeScript errors.

---

- [ ] 4. Extend `filteredServiceItems` search to cover new text fields.

  **What:** The current filter at line 552 searches `[item.name, item.category, item.description ?? '', item.kind]`. Add `item.subcategory ?? ''`, `item.sku ?? ''`, `item.isbn ?? ''`, `item.variant ?? ''`, `item.barcode ?? ''`, `item.supplierName ?? ''` to the array.

  Files: `web/src/QuoteWorkspace.tsx` (line 552)

  Verify: `cd web && npm run build` — zero errors.

---

- [ ] 5. Add thumbnail and supplementary badges to the list-view Name cell.

  **What:** In the `{page === 'services' && ...}` table body, the Name `<td>` currently renders:
  ```jsx
  <td>
    <strong>{item.name}</strong>
    <small>{item.description || ...}</small>
  </td>
  ```

  Replace with:
  ```jsx
  <td>
    {item.imageUrl && (
      <img
        src={item.imageUrl}
        alt=""
        className="catalogue-thumb"
        loading="lazy"
      />
    )}
    <strong>{item.name}</strong>
    <div className="catalogue-meta">
      {item.subcategory && (
        <span className="status-badge">{item.subcategory}</span>
      )}
      {item.gradeLevel && (
        <span className="status-badge status-pending">{item.gradeLevel}</span>
      )}
      {(item.sku || item.isbn) && (
        <span className="catalogue-code">
          {item.sku ? `SKU: ${item.sku}` : `ISBN: ${item.isbn}`}
        </span>
      )}
    </div>
    <small>{item.description || (item.isStarter ? 'Starter item · add your own description' : 'No description')}</small>
  </td>
  ```

  The `status-badge` class already exists in `Workspace.css` with neutral and amber (`status-pending`) variants — no new badge CSS is needed. `catalogue-thumb`, `catalogue-meta`, and `catalogue-code` need new rules (see step 7).

  Files: `web/src/QuoteWorkspace.tsx` (services list tbody td, line ~1232)

  Verify: `cd web && npm run build` — zero errors.

---

- [ ] 6. Replace the service edit modal with the five-section form.

  **What:** The current modal `<div className="settings-grid">` (line 1517) contains 7 `<label>` elements. Replace the entire inner `<div className="settings-grid">` block with five labelled sections. The modal outer wrapper (`modal-backdrop`, `customer-modal`, `modal-heading`, `serviceError`, `modal-actions`) is unchanged except the class `customer-modal` is replaced with `customer-modal service-modal`.

  **Section 1 — Product Identity** (always visible):
  - Name (existing, `required`, `maxLength={100}`)
  - Category (existing, `required`, `maxLength={60}`)
  - Subcategory (`text`, `maxLength={60}`, placeholder "e.g. Exercise Books")
  - Type (existing `<select>`)
  - Unit (existing)
  - Variant (`text`, `maxLength={60}`, placeholder "e.g. A4, Blue, 500ml")
  - SKU (`text`, `maxLength={60}`, placeholder "Internal stock code")
  - ISBN (`text`, `maxLength={20}`, placeholder "978-…")
  - Barcode (`text`, `maxLength={60}`, placeholder "EAN-13 or QR value")
  - Grade level (`text`, `maxLength={40}`, placeholder "e.g. Grade 7, Form 2")

  **Section 2 — Pricing** (always visible):
  - Default price (existing)
  - Tax rate % (existing)

  **Section 3 — Supplier & Cost** (visible only when `user.teamRole === 'OWNER' || user.teamRole === 'ADMIN'`):
  - Publisher (`text`, `maxLength={100}`, placeholder "Publisher name")
  - Supplier name (`text`, `maxLength={100}`)
  - Supplier SKU (`text`, `maxLength={60}`)
  - Cost price (`number`, `min="0"`, `step="0.01"`, placeholder "Your cost / buying price")

  **Section 4 — Image** (always visible):
  - Image URL (`url`, `maxLength={500}`, placeholder "https://…", hint: "Direct link to a product image. Shown as thumbnail in the catalogue list.")
  - Live preview: `{serviceForm.imageUrl && <img src={serviceForm.imageUrl} alt="Preview" className="catalogue-thumb" />}`

  **Section 5 — Stock** (always visible, but `stockQty` and `reorderLevel` inputs only enabled when `trackStock === true`):
  - Track stock (checkbox with label "Track stock quantity for this item")
  - Stock quantity (`number`, `min="0"`, `step="1"`, disabled when `!serviceForm.trackStock`, placeholder "Current on-hand qty")
  - Reorder level (`number`, `min="0"`, `step="1"`, disabled when `!serviceForm.trackStock`, placeholder "Alert threshold")

  **Implementation note:** Use `<div className="settings-section">` + `<h3>` headings inside the modal, then a `<div className="settings-grid">` inside each section. The existing `.settings-section` and `.settings-grid` CSS rules apply inside a modal because they are not scoped. `span-two` can be used for full-width fields.

  Files: `web/src/QuoteWorkspace.tsx` (the `{serviceModal && ...}` block, bottom of component)

  Verify: `cd web && npm run build` — zero TypeScript errors.

---

- [ ] 7. Add CSS rules for `service-modal`, `catalogue-thumb`, `catalogue-meta`, and `catalogue-code`.

  **What:** Append to `web/src/Workspace.css`:

  ```css
  /* Service catalogue list view — thumbnail and meta badges */
  .catalogue-thumb {
    display: block;
    width: 40px;
    height: 40px;
    object-fit: cover;
    border-radius: 4px;
    border: 1px solid #e7e5e4;
    margin-bottom: 4px;
  }
  .catalogue-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
    margin: 2px 0 3px;
  }
  .catalogue-code {
    font-size: 10px;
    color: #78716c;
    font-family: monospace;
    padding: 1px 5px;
    background: #f5f5f4;
    border-radius: 3px;
    border: 1px solid #e7e5e4;
  }

  /* Service edit modal — wider to accommodate five sections */
  .service-modal {
    width: min(620px, 100%);
    max-height: 90vh;
    overflow-y: auto;
  }
  /* Section headings inside the service modal */
  .service-modal .settings-section {
    border-top: 1px solid #f0eeec;
    padding-top: 14px;
    margin-top: 4px;
  }
  .service-modal .settings-section:first-child {
    border-top: 0;
    padding-top: 0;
  }
  .service-modal .settings-section h3 {
    font-size: 12px;
    font-weight: 650;
    color: #526158;
    margin: 0 0 10px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  ```

  Files: `web/src/Workspace.css`

  Verify: `cd web && npm run build` — zero errors; no existing tests broken.

---

## Order of work summary

Steps 1–4 are purely type/data wiring and can be done in a single editing pass. Step 1 must precede 2, 3, and 4 because the new type fields must exist before `openServiceForm`, `saveServiceItem`, and the filter can reference them. Steps 5 and 6 (UI render changes) can follow in any order after step 1 is complete. Step 7 (CSS) is independent and can be done at any point; without it the build still compiles, the UI just lacks visual polish.

```
1 (types) → 2 (openServiceForm mapping)
           → 3 (payload)
           → 4 (search filter)
           → 5 (list view badges/thumb)
           → 6 (modal form sections)
7 (CSS) — independent, do alongside 5–6
```

## Risk notes

1. **Modal scroll on small screens.** The five-section form is long. The `max-height: 90vh; overflow-y: auto` rule in step 7 mitigates this, but it must be applied before merging.

2. **`imageUrl` is an external URL, not a managed upload.** This matches what the backend stores (`TEXT` column, no upload endpoint). The image preview in the modal relies on the browser being able to fetch the URL cross-origin. For catalogue items whose images are behind auth-walled CDNs this will silently fail — `<img>` just shows as broken. This is acceptable for the first pass; a managed upload (like `LogoUpload`) can be a future enhancement.

3. **`costPrice` visibility.** The Supplier & Cost section is hidden from MEMBERs in the edit modal. However, the **list view** does not expose `costPrice` at all (by design — no cost column in the table). If a MEMBER opens the edit modal via the "Edit" button in the list, the section simply does not render; the payload they submit will omit the cost field entirely, which causes the PUT handler to overwrite `costPrice` with `null`. To avoid accidental MEMBER-triggered cost erasure, the "Edit" button in the list view should **also** be gated: `{(user.teamRole === 'OWNER' || user.teamRole === 'ADMIN') ? <button ...>Edit</button> : null}`. This is an additional change not originally scoped but is a correctness requirement that follows from the access design. Include it in step 6.

   **Alternative considered and rejected:** Send the existing `costPrice` back unchanged when the submitting user is a MEMBER. This requires the backend to know the user's role and conditionally skip the `costPrice` update — a backend change, which is out of scope for this phase. Gating the Edit button is a frontend-only fix with no backend touch.

4. **`trackStock: false` sent on every save even for PRODUCT items without stock tracking.** The API accepts `false` and stores it correctly (`DEFAULT false`). No issue.

5. **`blankService` reset.** After `setServiceModal(false)` and `setServiceForm(blankService)`, the new fields clear to empty strings and `false`. Confirm `blankService` has all 15 new fields (covered in step 1) to avoid stale data showing in a subsequent "Add" action.

6. **`filteredServiceItems` currently filters by `item.kind` as a plain string include-match.** The existing behaviour searches for the literal string `'PRODUCT'` or `'SERVICE'` as a substring of the query — a user typing "prod" matches PRODUCT items. Adding `subcategory`, `sku`, etc. to the array is additive and does not break this.
