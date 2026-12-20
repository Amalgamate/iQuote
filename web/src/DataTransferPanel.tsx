import { useState } from 'react'
import { apiRequest, downloadAuthenticatedFile, downloadBlobFile } from './api'

export type TransferKind = 'customers' | 'suppliers' | 'catalogue'
type RowResult = { row: number; action: 'CREATE' | 'UPDATE' | 'SKIP' | 'ERROR'; match?: string; changes?: string[]; errors: string[] }
type AllowedCategory = { name: string; kinds: Array<'SERVICE' | 'PRODUCT'> }
/** A file category the business does not have, listed once with the rows it affects. */
type CategoryIssue = { category: string; count: number; kinds: Array<'SERVICE' | 'PRODUCT'>; reason: string; suggested: string | null }
type Preview = { results: RowResult[]; summary: { create: number; update: number; skip: number; error: number }; categories?: AllowedCategory[]; categoryIssues?: CategoryIssue[]; categoryMap?: Record<string, string> }
type ApplyError = { row: number; errors: string[]; rejectedCategory?: string | null; data?: Record<string, string> }
type AuditRow = { id: string; actorName: string; module: string; operation: string; fileName: string; duplicateMode: string | null; createdCount: number; updatedCount: number; skippedCount: number; errorCount: number; recordCount: number; createdAt: string }

const definitions: Record<TransferKind, { title: string; columns: string[]; sample: string }> = {
  customers: { title: 'Customers', columns: ['name', 'email', 'phone'], sample: 'Amina Otieno,amina@example.com,+254700000000' },
  suppliers: { title: 'Suppliers', columns: ['name', 'contact_name', 'email', 'phone', 'address', 'website', 'notes'], sample: 'Textbook House,Peter,orders@example.com,+254700000001,Nairobi,https://example.com,Main supplier' },
  catalogue: { title: 'Products and services', columns: ['name', 'kind', 'category', 'subcategory', 'description', 'unit', 'sku', 'isbn', 'barcode', 'default_price', 'tax_rate', 'cost_price', 'supplier_name', 'supplier_sku', 'track_stock', 'reorder_level'], sample: 'Example service,PRODUCT,Category,name,Your item description,item,SKU-001,,,850,16,500,Supplier name,SUP-01,true,10' },
}
// Same names the service worker caches API responses under (web/public/sw.js). After an
// import the page deletes the cache for the data it changed, before the parent refreshes,
// so the refreshed list (and the quote "add from price book" dropdown) is never a cached copy.
const cacheNames: Partial<Record<TransferKind, string>> = { catalogue: 'iq-service-items-v1', customers: 'iq-customers-v1' }
const categoryMapKey = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ')
/** Drop the service-worker copy of the list an import touches; the next read then comes from the server. */
async function clearImportCache(kind: TransferKind) {
  const cacheName = cacheNames[kind]
  if (cacheName && typeof caches !== 'undefined') await caches.delete(cacheName).catch(() => undefined)
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = [], cell = '', quoted = false
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]
    if (quoted && char === '"' && text[i + 1] === '"') { cell += '"'; i += 1 }
    else if (char === '"' && (quoted || cell.length === 0)) quoted = !quoted
    else if (char === ',' && !quoted) { row.push(cell); cell = '' }
    else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[i + 1] === '\n') i += 1
      row.push(cell); if (row.some((value) => value.trim())) rows.push(row); row = []; cell = ''
    } else cell += char
  }
  if (quoted) throw new Error('This CSV has an unclosed quoted field.')
  row.push(cell); if (row.some((value) => value.trim())) rows.push(row)
  return rows
}

/** RFC-4180 cell writer, matching the server's error file (protected against spreadsheet formulas). */
function csvCell(value: unknown) {
  let text = value === null || value === undefined ? '' : String(value)
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
  return `"${text.replaceAll('"', '""')}"`
}

export default function DataTransferPanel({ kind, onImported, search = '', archived = false, enabled = true }: { kind: TransferKind; onImported?: () => void; search?: string; archived?: boolean; enabled?: boolean }) {
  const [open, setOpen] = useState(false)
  const [fileName, setFileName] = useState('')
  const [records, setRecords] = useState<Record<string, string>[]>([])
  const [preview, setPreview] = useState<Preview | null>(null)
  const [mode, setMode] = useState<'skip' | 'update'>('skip')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const [errorRows, setErrorRows] = useState<ApplyError[]>([])
  const [history, setHistory] = useState<AuditRow[]>([])
  // The category the owner picked for each unknown category in this file (keyed by the normalised text).
  const [mapping, setMapping] = useState<Record<string, string>>({})
  // What the server currently validates against: the preview's mapping (picks + name-based suggestions),
  // so the dropdowns and the apply request send exactly what the preview rows reflect.
  const [sentMapping, setSentMapping] = useState<Record<string, string>>({})
  const definition = definitions[kind]
  const apiPath = `/api/data-transfer/${kind}`

  const resetImport = () => { setPreview(null); setErrorRows([]) }

  const loadHistory = async () => {
    try {
      const response = await apiRequest<{ history: AuditRow[] }>('/api/data-transfer/history')
      setHistory(response.history)
    } catch { /* history is supplemental; the import itself already succeeded */ }
  }

  const downloadTemplate = async () => {
    setError('')
    if (kind !== 'catalogue') {
      const csv = [definition.columns.join(','), definition.sample].join('\r\n')
      downloadBlobFile(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }), `iquote-${kind}-template.csv`)
      return
    }
    // The catalogue template is built by the server from this business's own categories:
    // one sample line per category it may use, so the file itself shows the allowed list.
    try {
      await downloadAuthenticatedFile(`${apiPath}/template.csv`, 'iquote-catalogue-template.csv')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not download the template.')
    }
  }

  const runPreview = async (nextRecords: Record<string, string>[], nextMapping: Record<string, string>, currentMode: 'skip' | 'update' = mode) => {
    setBusy(true); setError(''); setDone('')
    try {
      // Clear whatever is cached now: the button below reads errorRows from this preview, so a
      // cached copy of the list would describe the file as it was before edits made since.
      await clearImportCache(kind)
      const response = await apiRequest<Preview>(`${apiPath}/preview`, { method: 'POST', body: JSON.stringify({ records: nextRecords, ...(kind === 'catalogue' ? { categoryMap: nextMapping } : {}), duplicateMode: currentMode }) })
      setPreview(response)
      setSentMapping(response.categoryMap ?? {})
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : 'Could not check this CSV file.') }
    finally { setBusy(false) }
  }

  const chooseFile = async (file?: File) => {
    setError(''); setDone(''); setPreview(null); setRecords([]); setErrorRows([]); setMapping({}); setSentMapping({}); setFileName(file?.name ?? '')
    if (!file) return
    if (!file.name.toLowerCase().endsWith('.csv')) { setError('Choose a CSV file. XLSX support will be added for linked sheets.'); return }
    if (file.size > 2 * 1024 * 1024) { setError('CSV files must be 2 MB or smaller. Split this file into smaller imports.'); return }
    try {
      const rows = parseCsv((await file.text()).replace(/^\uFEFF/, ''))
      if (rows.length < 2) { setError('The CSV needs a header row and at least one data row.'); return }
      const headers = rows[0].map((value) => value.trim().toLowerCase())
      if (headers.some((header) => !header) || new Set(headers).size !== headers.length) { setError('Column names must be non-empty and unique.'); return }
      const parsed = rows.slice(1).map((cells) => Object.fromEntries(headers.map((header, index) => [header, (cells[index] ?? '').trim()])))
      if (parsed.length > 1000) { setError('Import up to 1,000 rows at a time.'); return }
      setRecords(parsed)
      await runPreview(parsed, {})
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : 'Could not read this CSV file.') }
  }

  /** The mapping sent to the server: what the preview was validated with plus the picks made since (none for other kinds). */
  const activeMapping = (): Record<string, string> => (kind === 'catalogue' ? { ...sentMapping, ...mapping } : {})

  const chooseMapping = (issue: CategoryIssue, target: string) => {
    const next = { ...mapping }
    if (target) next[categoryMapKey(issue.category)] = target
    else delete next[categoryMapKey(issue.category)]
    setMapping(next)
    void runPreview(records, { ...sentMapping, ...next })
  }

  const issues = preview?.categoryIssues ?? []
  const allowedCategories = preview?.categories ?? []
  const toImport = preview ? preview.summary.create + (mode === 'update' ? preview.summary.update : 0) : 0

  const apply = async () => {
    setBusy(true); setError(''); setDone('')
    try {
      // Clear the cache the import is about to make stale BEFORE the request and the parent's
      // refresh run, so the catalogue list, the quote price-book dropdown and the next preview
      // all read straight from the server.
      await clearImportCache(kind)
      const result = await apiRequest<{ created: number; updated: number; skipped: number; errors: ApplyError[] }>(`${apiPath}/apply`, { method: 'POST', body: JSON.stringify({ records, duplicateMode: mode, fileName, ...(kind === 'catalogue' ? { categoryMap: activeMapping() } : {}) }) })
      // Cleared again: an older service worker may have re-cached the list while the import ran.
      await clearImportCache(kind)
      setDone(`${result.created} added · ${result.updated} updated · ${result.skipped} skipped${result.errors.length ? ` · ${result.errors.length} row${result.errors.length === 1 ? '' : 's'} not imported` : ''}`)
      setErrorRows(result.errors)
      // The parent refreshes the list it owns (catalogue table, quote dropdown, contacts…).
      onImported?.()
      setPreview(null); setErrorRows([]); setRecords([]); setFileName(''); setMapping({}); setSentMapping({})
      await loadHistory()
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : 'Could not apply this import.') }
    finally { setBusy(false) }
  }

  const exportData = async () => {
    setBusy(true); setError('')
    try {
      const query = new URLSearchParams()
      if (search.trim()) query.set('search', search.trim())
      if (archived) query.set('archived', 'true')
      await downloadAuthenticatedFile(`${apiPath}/export.csv${query.size ? `?${query}` : ''}`, `iquote-${kind}-export.csv`)
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : 'Could not export records.') }
    finally { setBusy(false) }
  }

  const openImporter = async () => {
    setOpen(true); setError(''); setDone('')
    if (enabled) {
      try { const response = await apiRequest<{ history: AuditRow[] }>('/api/data-transfer/history'); setHistory(response.history) }
      catch (requestError) { setError(requestError instanceof Error ? requestError.message : 'Could not load import history.') }
    }
  }

  // The error file is built by the server from the rows that failed: row number, rejected category,
  // allowed categories, the error text, then the original row's own columns. Fix and re-upload the
  // same file — the report columns are ignored on upload.
  const downloadErrors = async () => {
    if (!records.length || !errorRows.length) return
    setBusy(true); setError('')
    const failedRows = new Set(errorRows.map((item) => item.row))
    const failing = records.filter((_, index) => failedRows.has(index + 2))
    try {
      if (!failing.length) throw new Error('Nothing to download.')
      const query = new URLSearchParams({ records: JSON.stringify(failing) })
      const active = activeMapping()
      if (Object.keys(active).length) query.set('categoryMap', JSON.stringify(active))
      await downloadAuthenticatedFile(`${apiPath}/errors.csv?${query}`, `iquote-${kind}-import-errors.csv`)
    } catch {
      // Fallback: a plain report (not re-uploadable) if the server route is unavailable.
      const report = ['row,rejected_category,errors', ...errorRows.map((item) => [String(item.row), csvCell(item.rejectedCategory ?? ''), csvCell(item.errors.join('; '))].join(','))].join('\r\n')
      downloadBlobFile(new Blob([`\uFEFF${report}`], { type: 'text/csv;charset=utf-8' }), `iquote-${kind}-import-errors.csv`)
    }
    finally { setBusy(false) }
  }

  const hasErrorRows = errorRows.length > 0
  return <>
    {enabled && <div className="data-transfer-actions"><button className="button button-secondary" type="button" disabled={busy} onClick={() => void exportData()}>Export CSV</button><button className="button button-secondary" type="button" onClick={() => void openImporter()}>Import CSV</button></div>}
    {error && !open && <p className="form-error" role="alert">{error}</p>}{done && !open && <p className="field-hint" role="status">Import complete: {done}</p>}
    {open && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setOpen(false) }}><section className="customer-modal data-transfer-modal" role="dialog" aria-modal="true" aria-labelledby={`transfer-${kind}-title`}>
      <div className="modal-heading"><div><p className="workspace-eyebrow">Spreadsheet tools</p><h2 id={`transfer-${kind}-title`}>Import {definition.title.toLowerCase()}</h2></div><button className="quiet-button" type="button" disabled={busy} onClick={() => { setOpen(false); resetImport() }} aria-label="Close">×</button></div>
      <p>Download the template, fill in your records, then preview and confirm the changes. CSV imports support up to 1,000 rows per file.</p>
      {kind === 'catalogue' && <p className="field-hint">The template lists every category your business can use, one sample line per category. Category names are matched regardless of capital letters or extra spaces.</p>}
      {done && !error && <p className="data-transfer-done" role="status"><strong>Import complete:</strong> {done}{hasErrorRows ? ` · ${errorRows.length} row${errorRows.length === 1 ? '' : 's'} had errors and were left untouched` : ''}</p>}
      <div className="data-transfer-actions"><button className="button button-secondary" type="button" onClick={() => void downloadTemplate()}>Download CSV template</button>{!preview && <label className="button button-secondary data-transfer-file">{fileName || 'Choose CSV file'}<input type="file" accept=".csv,text/csv" hidden onChange={(event) => { const input = event.target; void chooseFile(input.files?.[0]).then(() => { input.value = '' }) }} /></label>}</div>
      {kind === 'catalogue' && <p className="field-hint">Stock quantities are not imported here. Use a future stock-opening balance flow so every quantity change has a history.</p>}
      {busy && <p role="status">{kind === 'catalogue' ? 'Checking rows…' : 'Validating rows…'}</p>}
      {preview && <>
        <div className="data-transfer-summary"><span>{preview.summary.create} new</span><span>{preview.summary.update} matched</span><span>{mode === 'update' ? preview.summary.update : 0} to update</span><span>{mode === 'skip' ? preview.summary.update : 0} to skip</span><span>{preview.summary.error} errors</span></div>
        {kind === 'catalogue' && issues.length > 0 && <div className="data-transfer-map" role="group" aria-label="Map unknown categories">
          <p><strong>{issues.length} categor{issues.length === 1 ? 'y' : 'ies'} in this file {issues.length === 1 ? 'is not part' : 'are not part'} of your business.</strong> Pick one of your own categories for each — every row using it gets that category.</p>
          <div className="data-transfer-map-list">
            {issues.map((issue) => {
              const key = categoryMapKey(issue.category)
              const current = mapping[key] ?? sentMapping[key] ?? issue.suggested ?? ''
              return <label key={key} className="data-transfer-map-row">
                <span><strong>{issue.category}</strong><small>{issue.count} row{issue.count === 1 ? '' : 's'} · {issue.kinds.map((item) => item === 'SERVICE' ? 'service' : 'product').join(' & ')}</small></span>
                <select className="input-control" aria-label={`Map "${issue.category}" to`} value={current} disabled={busy} onChange={(event) => chooseMapping(issue, event.target.value)}>
                  <option value="">{allowedCategories.length ? 'Leave as is (rows stay errors)' : 'No categories available'}</option>
                  {current && allowedCategories.some((option) => option.name === current) && <option value={current}>{current}{current === issue.suggested ? ' (suggested)' : ''}</option>}
                  {allowedCategories.filter((option) => option.name !== current && issue.kinds.every((item) => option.kinds.includes(item))).map((option) => <option key={option.name} value={option.name}>{option.name}{option.name === issue.suggested ? ' (suggested)' : ''}</option>)}
                </select>
              </label>
            })}
          </div>
          {allowedCategories.length > 0 && <p className="field-hint">Your categories: {allowedCategories.map((option) => option.name).join(', ')}.</p>}
        </div>}
        <label>When a row matches an existing record<select className="input-control" value={mode} onChange={(event) => { const next = event.target.value as 'skip' | 'update'; setMode(next); if (records.length) void runPreview(records, activeMapping(), next) }}><option value="skip">Skip it</option><option value="update">Update it</option></select></label>
        <div className="data-transfer-preview"><table className="data-table"><thead><tr><th>Row</th><th>Result</th><th>Details</th></tr></thead><tbody>{preview.results.slice(0, 20).map((result) => <tr key={result.row}><td>{result.row}</td><td>{result.action === 'SKIP' ? 'MATCHED' : result.action}</td><td>{result.errors.join('; ') || (result.changes?.length ? `Changes: ${result.changes.join('; ')}` : result.match || 'Ready')}</td></tr>)}</tbody></table>{preview.results.length > 20 && <small>Showing first 20 of {preview.results.length} rows.</small>}</div>
        <p className="field-hint">This preview does not change records. Confirming will apply valid rows; rows with errors are left untouched.{kind === 'catalogue' ? ' Rows with errors can be downloaded with their original data, fixed and uploaded again.' : ''}</p>
      </>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {errorRows.length > 0 && <div className="data-transfer-error-actions"><p className="field-hint"><strong>{errorRows.length} row{errorRows.length === 1 ? '' : 's'} not imported.</strong></p><ul className="data-transfer-error-list">{errorRows.slice(0, 5).map((item) => <li key={item.row}><strong>Row {item.row}</strong>{item.rejectedCategory ? ` · category “${item.rejectedCategory}”` : ''} — {item.errors.join('; ')}</li>)}</ul>{errorRows.length > 5 && <span className="field-hint">Showing the first 5 of {errorRows.length}; the download lists them all.</span>}<button className="quiet-button" type="button" disabled={busy} onClick={() => void downloadErrors()}>Download {errorRows.length} row error{errorRows.length === 1 ? '' : 's'} (CSV you can fix and re-upload)</button></div>}
      {history.length > 0 && <div className="data-transfer-history"><h3>Recent imports and exports</h3>{history.filter((item) => item.module === kind).slice(0, 5).map((item) => <p key={item.id}><strong>{item.operation}: {item.fileName}</strong><span>{item.operation === 'EXPORT' ? `${item.recordCount} rows exported` : `${item.createdCount} added · ${item.updatedCount} updated · ${item.skippedCount} skipped · ${item.errorCount} errors`}</span><small>{new Date(item.createdAt).toLocaleString()} · {item.actorName}</small></p>)}</div>}
      <div className="modal-actions">{preview && <button className="button button-secondary" type="button" disabled={busy} onClick={() => { resetImport(); setDone(''); setError('') }}>Choose another file</button>}<button className="button button-secondary" type="button" disabled={busy} onClick={() => { setOpen(false); resetImport(); setDone('') }}>Close</button>{preview && <button className="button button-primary" type="button" disabled={busy || toImport === 0} onClick={() => void apply()}>Import {toImport} row{toImport === 1 ? '' : 's'}</button>}</div>
    </section></div>}
  </>
}
