# Implementation Plan — Phase 1.4: Supplier Contact Management

## Context

- **Backend**: single-file Express server at `api/src/index.ts` (TypeScript ESM). All routes use `requireAuth` + `getOrganisationId(user.id)` for org scoping. Customer CRUD (lines 2197–2367) is the canonical pattern to replicate exactly.
- **Schema**: `Supplier` model already exists in `api/prisma/schema.prisma` with `name`, `contactName`, `email`, `phone`, `address`, `website`, `notes`, `active`. Missing `archivedAt DateTime?`.
- **Tests**: vitest + supertest in `api/tests/`. Import `{ app, prisma }` from `'../src/index.js'`. Skip pattern: `const TEST_DB = Boolean(process.env.DATABASE_URL)`.
- **Frontend**: panel components in `web/src/` (TeamPanel.tsx pattern). QuoteWorkspace.tsx holds the `Page` type, sidebar nav, heading map, and renders panels inline.
- **Plan gating decision**: no plan entitlement check on supplier API endpoints. Customers have no backend gating; suppliers follow the same pattern. Nav item is visible on all plans.

---

- [ ] 1. Add `archivedAt` to the Supplier model in schema.prisma and create the migration file.

      In `api/prisma/schema.prisma`, add `archivedAt DateTime?` after the `active Boolean` field, and add `@@index([organisationId, archivedAt, name])` to match the Customer index pattern.

      Create `api/prisma/migrations/20261130010000_supplier_archived_at/migration.sql` containing exactly:
      ```sql
      ALTER TABLE "Supplier" ADD COLUMN "archivedAt" TIMESTAMP(3);
      ```

      Files: `api/prisma/schema.prisma`, `api/prisma/migrations/20261130010000_supplier_archived_at/migration.sql`

      Verify: `cd api && npx prisma generate` succeeds (or run full `npx prisma migrate dev --name supplier_archived_at` when DATABASE_URL is available). Then `cd api && npx tsc --noEmit` — zero errors.

- [ ] 2. Add 6 supplier route handlers to `api/src/index.ts`.

      Insert all handlers immediately after the `app.post('/api/customers/:id/restore', ...)` block (~line 2367). Follow the customer route pattern (same auth guard, same `getOrganisationId`, same 409 for missing workspace).

      **a. GET /api/suppliers** — list org suppliers. Params: `search`, `page` (default 1), `limit` (default 20, max 200), `archived` (`'true'` includes archived rows). Use Prisma `contains` + `mode: 'insensitive'` on `name`, `contactName`, `email`, `phone`. Return `{ suppliers, totalCount, page, limit, hasMore }`.

      **b. POST /api/suppliers** — create supplier. `name` required (max 200 chars). Optional: `contactName`, `email` (validate with `isValidEmail`), `phone`, `address`, `website`, `notes`. Return 201 `{ supplier }`. Catch Prisma `P2002` unique constraint → 409 `'A supplier with this name already exists.'`

      **c. GET /api/suppliers/:id** — get single supplier scoped to org. 404 if not found.

      **d. PUT /api/suppliers/:id** — update supplier. Same validation as POST. Catch P2002 → 409.

      **e. POST /api/suppliers/:id/archive** — soft delete. 404 if not found. 409 if already archived. 409 with message `'This supplier has linked service items and cannot be archived. Update or remove those items first.'` if `prisma.serviceItem.count({ where: { organisationId, supplierName: existing.name, active: true } }) > 0`. Otherwise set `archivedAt: new Date()`.

      **f. POST /api/suppliers/:id/restore** — unarchive. 404 if not found. Set `archivedAt: null`.

      Files: `api/src/index.ts`

      Verify: `cd api && npx tsc --noEmit` — zero errors.

- [ ] 3. Write supplier tests in `api/tests/suppliers.test.ts`.

      Follow the `tenant-isolation.test.ts` pattern exactly (vitest, supertest, `{ app, prisma }` import, `beforeAll`/`afterAll` with cleanup, login helper, cookie extraction). `const TEST_DB = Boolean(process.env.DATABASE_URL)` guard on the describe block.

      Test cases:
      - `POST /api/suppliers` creates a supplier scoped to orgA (`supplier.organisationId === orgA.id`, status 201).
      - `GET /api/suppliers` returns only orgA's suppliers (create one for orgB, assert it doesn't appear in orgA's list).
      - `POST /api/suppliers/:id/archive` archives correctly (response has `archivedAt` set, GET then returns it in archived list when `?archived=true`).
      - Org B cannot read Org A's supplier via `GET /api/suppliers/:id` (404).
      - `POST /api/suppliers` with missing name returns 400.
      - `POST /api/suppliers` with a duplicate name returns 409.

      Files: `api/tests/suppliers.test.ts`

      Verify: `cd api && npm test` — all new tests pass (or skip cleanly without `DATABASE_URL`).

- [ ] 4. Create `web/src/SuppliersPanel.tsx`.

      Self-contained functional component. Props: `{ business: { id: string; name: string; currency: string } }`. Pattern: TeamPanel.tsx (useEffect load, local state, inline modal form).

      Features:
      - Toolbar with eyebrow `'Supplier directory'`, heading `'Suppliers'`, `'Add supplier'` button.
      - Filter row: `search` input (300ms debounced `useEffect`), `'Show archived'` checkbox.
      - `data-table` inside `table-scroll` inside `workspace-panel`: columns Name (bold; contactName as `<small>` underneath), Email, Phone, Status badge (`status-badge status-archived` when `archivedAt` is set), Actions (Edit / Archive / Restore).
      - Archive action calls `POST /api/suppliers/:id/archive` after `window.confirm`. Shows the API error message on 409.
      - Restore action calls `POST /api/suppliers/:id/restore`.
      - Add/Edit modal: fields `name` (required), `contactName`, `email`, `phone`, `address`, `website`, `notes`. Error displayed in the modal.
      - `Pagination` component (import from same pattern used in QuoteWorkspace — inline or extract to `Pagination` function). Limit=20, totalCount from API, page state.
      - Empty state when no suppliers.

      Files: `web/src/SuppliersPanel.tsx`

      Verify: `cd web && npx tsc --noEmit` — zero errors.

- [ ] 5. Wire `SuppliersPanel` into `QuoteWorkspace.tsx`.

      Four targeted edits only — do not touch unrelated code:

      a. **Page type**: add `'suppliers'` to the `Page` union type at the top of the file.

      b. **Import**: add `import SuppliersPanel from './SuppliersPanel'` with the other panel imports.

      c. **Nav button**: in the `'Workspace'` `sidebar-nav-group`, after the Catalogue button, add:
      ```tsx
      <button type="button" className={'app-nav-item ' + (page === 'suppliers' ? 'active' : '')} onClick={() => changePage('suppliers')}>
        <span className="nav-icon nav-glyph" aria-hidden="true">⊞</span>
        <span>Suppliers</span>
      </button>
      ```

      d. **Heading**: add `page === 'suppliers' ? 'Suppliers' :` before the final fallback in the `heading` constant.

      e. **Panel render**: after the `{page === 'customers' && ...}` block, add:
      ```tsx
      {page === 'suppliers' && business && <SuppliersPanel business={business} />}
      ```

      Files: `web/src/QuoteWorkspace.tsx`

      Verify: `cd web && npx tsc --noEmit` — zero errors.

- [ ] 6. Final verification and report.

      Run full verification suite:
      ```
      cd c:\Amalgamate\Projects\Trends CORE Apps\iQuote\api && npx tsc --noEmit && npm test
      cd c:\Amalgamate\Projects\Trends CORE Apps\iQuote\web && npx tsc --noEmit
      ```

      Write a summary report to `c:\Amalgamate\Projects\Trends CORE Apps\iQuote\.agents\tasks\iquote-phase-1.4-report.md` covering: what was implemented, verification results, any assumptions made.

      Commit with message: `feat: phase 1.4 — supplier contact management`

      Files: `.agents/tasks/iquote-phase-1.4-report.md`

      Verify: `git log --oneline -1` shows the commit.
