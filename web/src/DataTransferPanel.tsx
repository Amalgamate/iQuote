import { useState } from 'react'
import { apiRequest, downloadAuthenticatedFile, downloadBlobFile } from './api'

export type TransferKind = 'customers' | 'suppliers' | 'catalogue'
type RowResult = { row: number; action: 'CREATE' | 'UPDATE' | 'SKIP' | 'ERROR'; match?: string; changes?: string[]; errors: string[] }
type Preview = { results: RowResult[]; summary: { create: number; update: number; skip: number; error: number } }
type AuditRow = { id: string; actorName: string; module: string; operation: string; fileName: string; duplicateMode: string | null; createdCount: number; updatedCount: number; skippedCount: number; errorCount: number; recordCount: number; createdAt: string }

const definitions: Record<TransferKind, { title: string; columns: string[]; sample: string }> = {
  customers: { title: 'Customers', columns: ['name', 'email', 'phone'], sample: 'Amina Otieno,amina@example.com,+254700000000' },
  suppliers: { title: 'Suppliers', columns: ['name', 'contact_name', 'email', 'phone', 'address', 'website', 'notes'], sample: 'Textbook House,Peter,orders@example.com,+254700000001,Nairobi,https://example.com,Main supplier' },
  catalogue: { title: 'Products and services', columns: ['name', 'kind', 'category', 'subcategory', 'description', 'unit', 'sku', 'isbn', 'barcode', 'default_price', 'tax_rate', 'cost_price', 'supplier_name', 'supplier_sku', 'track_stock', 'reorder_level'], sample: 'Mathematics Grade 7,PRODUCT,Textbooks,Grade 7,Student book,book,BOOK-001,9780000000001,,850,16,500,Textbook House,TH-77,true,10' },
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

export default function DataTransferPanel({ kind, onImported, search = '', archived = false, enabled = true }: { kind: TransferKind; onImported?: () => void; search?: string; archived?: boolean; enabled?: boolean }) {
  const [open, setOpen] = useState(false)
  const [fileName, setFileName] = useState('')
  const [records, setRecords] = useState<Record<string, string>[]>([])
  const [preview, setPreview] = useState<Preview | null>(null)
  const [mode, setMode] = useState<'skip' | 'update'>('skip')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const [errorRows, setErrorRows] = useState<Array<{ row: number; errors: string[] }>>([])
  const [history, setHistory] = useState<AuditRow[]>([])
  const definition = definitions[kind]
  const apiPath = `/api/data-transfer/${kind}`

  const downloadTemplate = () => {
    const csv = [definition.columns.join(','), definition.sample].join('\r\n')
    downloadBlobFile(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }), `iquote-${kind}-template.csv`)
  }

  const chooseFile = async (file?: File) => {
    setError(''); setDone(''); setPreview(null); setRecords([]); setErrorRows([]); setFileName(file?.name ?? '')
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
      setBusy(true)
      const response = await apiRequest<Preview>(`${apiPath}/preview`, { method: 'POST', body: JSON.stringify({ records: parsed }) })
      setPreview(response)
      setErrorRows(response.results.filter((result) => result.action === 'ERROR').map((result) => ({ row: result.row, errors: result.errors })))
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : 'Could not read this CSV file.') }
    finally { setBusy(false) }
  }

  const apply = async () => {
    setBusy(true); setError(''); setDone('')
    try {
      const result = await apiRequest<{ created: number; updated: number; skipped: number; errors: Array<{ row: number; errors: string[] }> }>(`${apiPath}/apply`, { method: 'POST', body: JSON.stringify({ records, duplicateMode: mode, fileName }) })
      setDone(`${result.created} added · ${result.updated} updated · ${result.skipped} skipped`)
      setErrorRows(result.errors); setPreview(null); setRecords([]); setFileName(''); onImported?.()
      const audit = await apiRequest<{ history: AuditRow[] }>('/api/data-transfer/history')
      setHistory(audit.history)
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

  const downloadErrors = () => {
    const csv = ['row,errors', ...errorRows.map((item) => `${item.row},"${item.errors.join('; ').replaceAll('"', '""')}"`)].join('\r\n')
    downloadBlobFile(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }), `iquote-${kind}-import-errors.csv`)
  }

  return <>
    {enabled && <div className="data-transfer-actions"><button className="button button-secondary" type="button" disabled={busy} onClick={() => void exportData()}>Export CSV</button><button className="button button-secondary" type="button" onClick={() => void openImporter()}>Import CSV</button></div>}
    {error && !open && <p className="form-error" role="alert">{error}</p>}{done && !open && <p className="field-hint" role="status">Import complete: {done}</p>}
    {open && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setOpen(false) }}><section className="customer-modal data-transfer-modal" role="dialog" aria-modal="true" aria-labelledby={`transfer-${kind}-title`}>
      <div className="modal-heading"><div><p className="workspace-eyebrow">Spreadsheet tools</p><h2 id={`transfer-${kind}-title`}>Import {definition.title.toLowerCase()}</h2></div><button className="quiet-button" type="button" disabled={busy} onClick={() => setOpen(false)} aria-label="Close">×</button></div>
      <p>Download the template, fill in your records, then preview and confirm the changes. CSV imports support up to 1,000 rows per file.</p>
      <div className="data-transfer-actions"><button className="button button-secondary" type="button" onClick={downloadTemplate}>Download CSV template</button><label className="button button-secondary data-transfer-file">{fileName || 'Choose CSV file'}<input type="file" accept=".csv,text/csv" hidden onChange={(event) => void chooseFile(event.target.files?.[0])} /></label></div>
      {kind === 'catalogue' && <p className="field-hint">Stock quantities are not imported here. Use a future stock-opening balance flow so every quantity change has a history.</p>}
      {busy && <p role="status">{preview ? 'Applying import…' : 'Validating rows…'}</p>}
      {preview && <><div className="data-transfer-summary"><span>{preview.summary.create} new</span><span>{preview.summary.update} matched</span><span>{preview.summary.skip} skipped</span><span>{preview.summary.error} errors</span></div><label>When a row matches an existing record<select className="input-control" value={mode} onChange={(event) => setMode(event.target.value as 'skip' | 'update')}><option value="skip">Skip it</option><option value="update">Update it</option></select></label><div className="data-transfer-preview"><table className="data-table"><thead><tr><th>Row</th><th>Result</th><th>Details</th></tr></thead><tbody>{preview.results.slice(0, 20).map((result) => <tr key={result.row}><td>{result.row}</td><td>{result.action}</td><td>{result.errors.join('; ') || result.match || 'Ready'}</td></tr>)}</tbody></table>{preview.results.length > 20 && <small>Showing first 20 of {preview.results.length} rows.</small>}</div><p className="field-hint">This preview does not change records. Confirming will apply valid rows; rows with errors are left untouched.</p></>}
      {preview && <><div className="data-transfer-summary"><span>{preview.summary.create} new</span><span>{preview.summary.update} matched</span><span>{mode === 'update' ? preview.summary.update : 0} to update</span><span>{mode === 'skip' ? preview.summary.update : 0} to skip</span><span>{preview.summary.error} errors</span></div><label>When a row matches an existing record<select className="input-control" value={mode} onChange={(event) => setMode(event.target.value as 'skip' | 'update')}><option value="skip">Skip it</option><option value="update">Update it</option></select></label><div className="data-transfer-preview"><table className="data-table"><thead><tr><th>Row</th><th>Result</th><th>Details</th></tr></thead><tbody>{preview.results.slice(0, 20).map((result) => <tr key={result.row}><td>{result.row}</td><td>{result.action === 'SKIP' ? 'MATCHED' : result.action}</td><td>{result.errors.join('; ') || (result.changes?.length ? `Changes: ${result.changes.join('; ')}` : result.match || 'Ready')}</td></tr>)}</tbody></table>{preview.results.length > 20 && <small>Showing first 20 of {preview.results.length} rows.</small>}</div><p className="field-hint">This preview does not change records. Confirming will apply valid rows; rows with errors are left untouched.</p></>}
      {error && <p className="form-error" role="alert">{error}</p>}{done && <p className="field-hint" role="status">Import complete: {done}</p>}{errorRows.length > 0 && <button className="quiet-button" type="button" onClick={downloadErrors}>Download {errorRows.length} row errors</button>}
      {history.length > 0 && <div className="data-transfer-history"><h3>Recent imports and exports</h3>{history.filter((item) => item.module === kind).slice(0, 5).map((item) => <p key={item.id}><strong>{item.operation}: {item.fileName}</strong><span>{item.operation === 'EXPORT' ? `${item.recordCount} rows exported` : `${item.createdCount} added · ${item.updatedCount} updated · ${item.skippedCount} skipped · ${item.errorCount} errors`}</span><small>{new Date(item.createdAt).toLocaleString()} · {item.actorName}</small></p>)}</div>}
      <div className="modal-actions"><button className="button button-secondary" type="button" disabled={busy} onClick={() => { setOpen(false); setPreview(null); setRecords([]) }}>Close</button>{preview && <button className="button button-primary" type="button" disabled={busy || preview.summary.create + (mode === 'update' ? preview.summary.update : 0) === 0} onClick={() => void apply()}>Import {preview.summary.create + (mode === 'update' ? preview.summary.update : 0)} rows</button>}</div>
    </section></div>}
  </>
}
