import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { apiRequest, formatMoney } from './api'
import ProposalComparison from './ProposalComparison'

type IndustryTypeOption = { slug: string; name: string }
type RFQStatus = 'DRAFT' | 'OPEN' | 'CLOSED' | 'AWARDED' | 'EXPIRED'
type RFQLineItem = {
  id: string
  description: string
  quantity: string
  unit: string
  specification: string | null
  sortPosition: number
}
type RFQ = {
  id: string
  title: string
  description: string | null
  category: string
  location: string | null
  currency: string
  budgetAmount: string | null
  budgetVisible: boolean
  deadline: string | null
  status: RFQStatus
  createdAt: string
  updatedAt: string
  lineItems?: RFQLineItem[]
  lineItemCount?: number
  invitationCount: number
}
type SupplierMatch = {
  id: string
  supplierOrgId: string
  displayName: string | null
  description: string | null
  serviceCategories: string[]
  coverageAreas: string[]
  verifiedAt: string | null
  featured?: boolean
}
type RFQForm = {
  title: string
  description: string
  category: string
  location: string
  currency: string
  budgetAmount: string
  budgetVisible: boolean
  deadline: string
  lineItems: Array<{ key: string; description: string; quantity: string; unit: string; specification: string }>
}
type Props = { canCreate: boolean; defaultCurrency: string; onOpenPurchaseOrders?: () => void }

const emptyForm = (currency: string): RFQForm => ({
  title: '',
  description: '',
  category: '',
  location: '',
  currency,
  budgetAmount: '',
  budgetVisible: false,
  deadline: '',
  lineItems: [blankLine()],
})

function blankLine() {
  return { key: crypto.randomUUID(), description: '', quantity: '', unit: 'unit', specification: '' }
}

function formFromRFQ(rfq: RFQ): RFQForm {
  return {
    title: rfq.title,
    description: rfq.description ?? '',
    category: rfq.category,
    location: rfq.location ?? '',
    currency: rfq.currency,
    budgetAmount: rfq.budgetAmount ?? '',
    budgetVisible: rfq.budgetVisible,
    deadline: rfq.deadline ? new Date(rfq.deadline).toISOString().slice(0, 10) : '',
    lineItems: (rfq.lineItems ?? []).map((item) => ({
      key: item.id,
      description: item.description,
      quantity: item.quantity,
      unit: item.unit,
      specification: item.specification ?? '',
    })),
  }
}

function deadlineLabel(deadline: string | null) {
  if (!deadline) return 'No deadline'
  const remaining = new Date(deadline).getTime() - Date.now()
  if (remaining <= 0) return 'Deadline passed'
  const days = Math.ceil(remaining / 86400000)
  return `${days} day${days === 1 ? '' : 's'} left`
}

function displayDate(date: string | null) {
  if (!date) return 'No deadline'
  return new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium' }).format(new Date(date))
}

function statusClass(status: RFQStatus) {
  return `rfq-status status-${status.toLowerCase()}`
}

export default function RFQPanel({ canCreate, defaultCurrency, onOpenPurchaseOrders = () => undefined }: Props) {
  const [rfqs, setRfqs] = useState<RFQ[]>([])
  const [rfqPage, setRfqPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [categories, setCategories] = useState<IndustryTypeOption[]>([])
  const [categoriesLoading, setCategoriesLoading] = useState(true)
  const [categoriesError, setCategoriesError] = useState('')
  const [mode, setMode] = useState<'list' | 'form' | 'detail'>('list')
  const [selected, setSelected] = useState<RFQ | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<RFQForm>(() => emptyForm(defaultCurrency || 'KES'))
  const [saving, setSaving] = useState(false)
  const [actionBusy, setActionBusy] = useState(false)
  const [matchesVisible, setMatchesVisible] = useState(false)
  const [matches, setMatches] = useState<SupplierMatch[]>([])
  const [matchesLoading, setMatchesLoading] = useState(false)
  const [selectedSupplierIds, setSelectedSupplierIds] = useState<string[]>([])
  const [inviting, setInviting] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [proposalsVisible, setProposalsVisible] = useState(false)

  const loadRFQs = useCallback(async (page: number, append = false) => {
    setError('')
    if (append) setLoadingMore(true)
    else setLoading(true)
    try {
      const response = await apiRequest<{ rfqs: RFQ[]; hasMore: boolean }>(`/api/marketplace/rfqs?page=${page}&limit=25`)
      setRfqs((current) => append ? [...current, ...response.rfqs] : response.rfqs)
      setRfqPage(page)
      setHasMore(response.hasMore)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not load your RFQs.')
    } finally {
      setLoading(false)
      setLoadingMore(false)
    }
  }, [])

  const loadCategories = useCallback(async () => {
    setCategoriesLoading(true)
    setCategoriesError('')
    try {
      const response = await apiRequest<{ types: IndustryTypeOption[] }>('/api/public/industry-types')
      setCategories(response.types)
    } catch (requestError) {
      setCategoriesError(requestError instanceof Error ? requestError.message : 'Could not load RFQ categories.')
    } finally {
      setCategoriesLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadRFQs(1)
    void loadCategories()
  }, [loadCategories, loadRFQs])

  const updateForm = <K extends keyof Omit<RFQForm, 'lineItems'>>(key: K, value: RFQForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }))
  }

  const updateLine = (key: string, field: 'description' | 'quantity' | 'unit' | 'specification', value: string) => {
    setForm((current) => ({
      ...current,
      lineItems: current.lineItems.map((item) => item.key === key ? { ...item, [field]: value } : item),
    }))
  }

  const beginNewRFQ = () => {
    setError('')
    setNotice('')
    setMatchesVisible(false)
    setSelected(null)
    setEditingId(null)
    setForm(emptyForm(defaultCurrency || 'KES'))
    setMode('form')
  }

  const beginEdit = (rfq: RFQ) => {
    setError('')
    setSelected(rfq)
    setEditingId(rfq.id)
    setForm(formFromRFQ(rfq))
    setMode('form')
  }

  const saveRFQ = async (publish: boolean) => {
    setSaving(true)
    setError('')
    const activeLineItems = form.lineItems.filter((item) => item.description.trim() || item.quantity.trim())
    if (activeLineItems.some((item) => !item.description.trim() || !item.quantity.trim())) {
      setError('Complete the description and quantity for each line item, or remove the empty row.')
      setSaving(false)
      return
    }
    const body = {
      title: form.title,
      description: form.description,
      category: form.category,
      location: form.location,
      currency: form.currency,
      budgetAmount: form.budgetAmount || null,
      budgetVisible: form.budgetVisible,
      deadline: form.deadline ? new Date(`${form.deadline}T23:59:59`).toISOString() : null,
      lineItems: activeLineItems.map(({ description, quantity, unit, specification }) => ({
        description,
        quantity,
        unit,
        specification,
      })),
    }
    let saved: RFQ | null = null
    try {
      const response = await apiRequest<{ rfq: RFQ }>(
        editingId ? `/api/marketplace/rfqs/${encodeURIComponent(editingId)}` : '/api/marketplace/rfqs',
        { method: editingId ? 'PUT' : 'POST', body: JSON.stringify(body) },
      )
      saved = response.rfq
      if (publish) {
        const published = await apiRequest<{ rfq: RFQ }>(`/api/marketplace/rfqs/${encodeURIComponent(saved.id)}/publish`, { method: 'POST' })
        saved = published.rfq
      }
      setSelected(saved)
      setEditingId(null)
      setMode('detail')
      await loadRFQs(1)
    } catch (requestError) {
      if (saved) {
        setSelected(saved)
        setEditingId(null)
        setMode('detail')
        await loadRFQs(1)
      }
      setError(requestError instanceof Error ? requestError.message : 'Could not save this RFQ.')
    } finally {
      setSaving(false)
    }
  }

  const updateStatus = async (rfq: RFQ, action: 'publish' | 'close') => {
    setActionBusy(true)
    setError('')
    try {
      const response = await apiRequest<{ rfq: RFQ }>(`/api/marketplace/rfqs/${encodeURIComponent(rfq.id)}/${action}`, { method: 'POST' })
      setSelected(response.rfq)
      await loadRFQs(1)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : `Could not ${action} this RFQ.`)
    } finally {
      setActionBusy(false)
    }
  }

  const deleteRFQ = async (rfq: RFQ) => {
    if (!window.confirm(`Delete the draft “${rfq.title || 'Untitled RFQ'}”? This cannot be undone.`)) return
    setActionBusy(true)
    setError('')
    try {
      await apiRequest(`/api/marketplace/rfqs/${encodeURIComponent(rfq.id)}`, { method: 'DELETE' })
      setSelected(null)
      setMode('list')
      await loadRFQs(1)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not delete this RFQ.')
    } finally {
      setActionBusy(false)
    }
  }

  const openRFQ = async (rfq: RFQ) => {
    setActionBusy(true)
    setError('')
    setNotice('')
    setMatchesVisible(false)
    try {
      const response = await apiRequest<{ rfq: RFQ }>(`/api/marketplace/rfqs/${encodeURIComponent(rfq.id)}`)
      setSelected(response.rfq)
      setMode('detail')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not load this RFQ.')
    } finally {
      setActionBusy(false)
    }
  }

  const findSuppliers = async (rfq: RFQ) => {
    setMatchesVisible(true)
    setMatchesLoading(true)
    setSelectedSupplierIds([])
    setError('')
    try {
      const response = await apiRequest<{ matches: SupplierMatch[] }>(
        `/api/marketplace/rfqs/${encodeURIComponent(rfq.id)}/matches`,
      )
      setMatches(response.matches)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not find matching suppliers.')
      setMatches([])
    } finally {
      setMatchesLoading(false)
    }
  }

  const inviteSelectedSuppliers = async () => {
    if (!selected || !selectedSupplierIds.length) return
    setInviting(true)
    setError('')
    setNotice('')
    try {
      const response = await apiRequest<{ invited: number }>(
        `/api/marketplace/rfqs/${encodeURIComponent(selected.id)}/invite`,
        { method: 'POST', body: JSON.stringify({ supplierOrgIds: selectedSupplierIds }) },
      )
      const invited = new Set(selectedSupplierIds)
      setMatches((current) => current.filter((match) => !invited.has(match.supplierOrgId)))
      setSelectedSupplierIds([])
      setSelected((current) => current
        ? { ...current, invitationCount: (current.invitationCount ?? 0) + response.invited }
        : current)
      setNotice(`${response.invited} supplier${response.invited === 1 ? '' : 's'} invited.`)
      await loadRFQs(1)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not invite the selected suppliers.')
    } finally {
      setInviting(false)
    }
  }

  const submitDraft = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void saveRFQ(false)
  }
  const goBack = () => {
    setError('')
    setMode(selected ? 'detail' : 'list')
    setEditingId(null)
  }

  return (
    <section className="rfq-panel" aria-labelledby="rfq-panel-title">
      {mode === 'list' && (
        <>
          <div className="list-toolbar rfq-toolbar">
            <div>
              <h2 id="rfq-panel-title">Your requests for quotation</h2>
              <p>Prepare a request, publish it, and track supplier invitations as they arrive.</p>
            </div>
            <button type="button" className="button button-primary" onClick={beginNewRFQ} disabled={!canCreate}>
              New RFQ
            </button>
          </div>
          {!canCreate && <p className="rfq-info" role="status">Choose Buyer or Both as your marketplace role to create RFQs.</p>}
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="filter-row rfq-filter-row">
            <strong>Requests</strong>
            <span className="workspace-eyebrow">{loading ? 'Loading…' : `${rfqs.length} shown`}</span>
          </div>
          <section className="workspace-panel quote-list-panel rfq-list-panel">
            {loading ? (
              <div className="workspace-loading" aria-live="polite">Loading your RFQs…</div>
            ) : rfqs.length ? (
              <div className="table-scroll">
                <table className="data-table">
                  <thead><tr><th>Request</th><th>Status</th><th>Budget</th><th>Deadline</th><th>Invitations</th><th>Action</th></tr></thead>
                  <tbody>
                    {rfqs.map((rfq) => (
                      <tr key={rfq.id}>
                        <td><strong>{rfq.title || 'Untitled RFQ'}</strong><small className="rfq-secondary-line">{rfq.category || 'No category selected'}</small></td>
                        <td><span className={statusClass(rfq.status)}>{rfq.status}</span></td>
                        <td>{rfq.budgetAmount && rfq.budgetVisible ? formatMoney(Number(rfq.budgetAmount), rfq.currency) : rfq.budgetAmount ? 'Private' : 'Not set'}</td>
                        <td><strong>{deadlineLabel(rfq.deadline)}</strong><small className="rfq-secondary-line">{displayDate(rfq.deadline)}</small></td>
                        <td><span className="rfq-invitation-count">{rfq.invitationCount} invited</span></td>
                        <td><button type="button" className="quiet-button" disabled={actionBusy} onClick={() => void openRFQ(rfq)}>View</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="panel-empty">
                <h3>No RFQs yet</h3>
                <p>Start with the item you need, then add a deadline and any useful specifications.</p>
                {canCreate && <button type="button" className="button button-primary" onClick={beginNewRFQ}>Create your first RFQ</button>}
              </div>
            )}
            {hasMore && <div className="load-more-row"><button type="button" className="quiet-button" disabled={loadingMore} onClick={() => void loadRFQs(rfqPage + 1, true)}>{loadingMore ? 'Loading…' : 'Load more requests'}</button></div>}
          </section>
        </>
      )}

      {mode === 'form' && (
        <section className="workspace-panel rfq-form-panel">
          <div className="list-toolbar">
            <div><h2>{editingId ? 'Edit draft RFQ' : 'Create a request for quotation'}</h2><p>Share enough detail for suppliers to understand the work and prepare a useful response.</p></div>
            <button type="button" className="quiet-button" onClick={goBack} disabled={saving}>Cancel</button>
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <form onSubmit={submitDraft}>
            <div className="rfq-form-grid">
              <label className="field-label rfq-field-wide">Title
                <input className="input-control" required maxLength={160} value={form.title} onChange={(event) => updateForm('title', event.target.value)} placeholder="e.g. Print materials for our annual event" />
              </label>
              <label className="field-label">Category
                <select className="input-control" required value={form.category} onChange={(event) => updateForm('category', event.target.value)} disabled={categoriesLoading || Boolean(categoriesError)}>
                  <option value="">{categoriesLoading ? 'Loading categories…' : 'Select a category'}</option>
                  {categories.map((category) => <option key={category.slug} value={category.slug}>{category.name}</option>)}
                  {form.category && !categories.some((category) => category.slug === form.category) && <option value={form.category}>{form.category}</option>}
                </select>
                {categoriesError && <small className="form-error" role="alert">{categoriesError} <button type="button" className="link-button" onClick={() => void loadCategories()}>Retry</button></small>}
              </label>
              <label className="field-label">Location
                <input className="input-control" maxLength={160} value={form.location} onChange={(event) => updateForm('location', event.target.value)} placeholder="Town, neighbourhood, or delivery area" />
              </label>
              <label className="field-label rfq-field-wide">Description
                <textarea className="input-control" rows={4} maxLength={4000} value={form.description} onChange={(event) => updateForm('description', event.target.value)} placeholder="Describe the work, intended use, and any context suppliers should know." />
              </label>
              <label className="field-label">Deadline
                <input className="input-control" type="date" value={form.deadline} onChange={(event) => updateForm('deadline', event.target.value)} />
              </label>
              <div className="field-label">Budget
                <div className="rfq-budget-fields">
                  <input className="input-control" type="number" min="0" step="0.01" value={form.budgetAmount} onChange={(event) => updateForm('budgetAmount', event.target.value)} placeholder={`Amount (${form.currency})`} aria-label="Budget amount" />
                  <label className="rfq-budget-toggle"><input type="checkbox" checked={form.budgetVisible} onChange={(event) => updateForm('budgetVisible', event.target.checked)} /> Show budget to suppliers</label>
                </div>
              </div>
            </div>

            <div className="rfq-lines-heading">
              <div><h3>Items requested</h3><p>Add one or more items with quantity and any specifications.</p></div>
              <button type="button" className="button button-secondary" onClick={() => setForm((current) => ({ ...current, lineItems: [...current.lineItems, blankLine()] }))}>Add line item</button>
            </div>
            <div className="rfq-line-items">
              <div className="rfq-line-header"><span>Description</span><span>Quantity</span><span>Unit</span><span>Specification</span><span /></div>
              {form.lineItems.map((item) => (
                <div className="rfq-line-row" key={item.key}>
                  <input className="input-control" value={item.description} onChange={(event) => updateLine(item.key, 'description', event.target.value)} maxLength={500} placeholder="What is needed?" aria-label="Line item description" />
                  <input className="input-control" type="number" min="0.001" step="0.001" value={item.quantity} onChange={(event) => updateLine(item.key, 'quantity', event.target.value)} placeholder="Qty" aria-label="Line item quantity" />
                  <input className="input-control" value={item.unit} onChange={(event) => updateLine(item.key, 'unit', event.target.value)} maxLength={40} placeholder="unit" aria-label="Line item unit" />
                  <input className="input-control" value={item.specification} onChange={(event) => updateLine(item.key, 'specification', event.target.value)} maxLength={1000} placeholder="Size, finish, material…" aria-label="Line item specification" />
                  <button type="button" className="quiet-button danger-button" disabled={form.lineItems.length === 1} onClick={() => setForm((current) => ({ ...current, lineItems: current.lineItems.filter((line) => line.key !== item.key) }))} aria-label="Remove line item">Remove</button>
                </div>
              ))}
            </div>
            <div className="modal-actions rfq-form-actions">
              <button type="button" className="button button-secondary" onClick={goBack} disabled={saving}>Cancel</button>
              <button type="submit" className="button button-secondary" disabled={saving || categoriesLoading}>{saving ? 'Saving…' : 'Save draft'}</button>
              <button type="button" className="button button-primary" disabled={saving || categoriesLoading} onClick={(event) => {
                const formElement = event.currentTarget.form
                if (formElement?.reportValidity()) void saveRFQ(true)
              }}>{saving ? 'Publishing…' : 'Publish RFQ'}</button>
            </div>
          </form>
        </section>
      )}

      {mode === 'detail' && selected && (
        <section className="workspace-panel rfq-detail-panel">
          <div className="list-toolbar">
            <div><h2>{selected.title || 'Untitled RFQ'}</h2><p>{selected.category || 'No category'}{selected.location ? ` · ${selected.location}` : ''}</p></div>
            <span className={statusClass(selected.status)}>{selected.status}</span>
          </div>
          <div className="rfq-detail-actions">
            <button type="button" className="button button-secondary" onClick={() => { setError(''); setMode('list') }}>All RFQs</button>
            {selected.status === 'DRAFT' && canCreate && <button type="button" className="button button-secondary" disabled={actionBusy} onClick={() => beginEdit(selected)}>Edit draft</button>}
            {selected.status === 'DRAFT' && canCreate && <button type="button" className="button button-primary" disabled={actionBusy} onClick={() => void updateStatus(selected, 'publish')}>{actionBusy ? 'Updating…' : 'Publish RFQ'}</button>}
            {selected.status === 'DRAFT' && canCreate && <button type="button" className="quiet-button danger-button" disabled={actionBusy} onClick={() => void deleteRFQ(selected)}>Delete draft</button>}
            {selected.status === 'OPEN' && canCreate && <button type="button" className="button button-primary" disabled={matchesLoading || inviting} onClick={() => void findSuppliers(selected)}>Find suppliers</button>}
            {selected.status === 'OPEN' && <button type="button" className="button button-secondary" disabled={actionBusy} onClick={() => void updateStatus(selected, 'close')}>{actionBusy ? 'Updating…' : 'Close RFQ'}</button>}
            {(selected.status === 'OPEN' || selected.status === 'CLOSED') && !proposalsVisible && (
              <button type="button" className="button button-secondary" onClick={() => setProposalsVisible(true)}>View proposals</button>
            )}
            {(selected.status === 'OPEN' || selected.status === 'CLOSED') && proposalsVisible && (
              <button type="button" className="button button-secondary" onClick={() => setProposalsVisible(false)}>Hide proposals</button>
            )}
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          {notice && <p className="rfq-success" role="status">{notice}</p>}
          {matchesVisible && (
            <section className="rfq-matches" aria-labelledby="rfq-matches-title">
              <div className="rfq-matches-heading">
                <div>
                  <h3 id="rfq-matches-title">Matching verified suppliers</h3>
                  <p>{selected.category}{selected.location ? ` · ${selected.location}` : ''} · up to 20 results</p>
                </div>
                <button type="button" className="quiet-button" onClick={() => setMatchesVisible(false)}>Hide matches</button>
              </div>
              {matchesLoading ? (
                <div className="rfq-match-skeleton" aria-label="Loading matching suppliers"><span /><span /><span /></div>
              ) : matches.length ? (
                <>
                  <div className="rfq-match-list">
                    {matches.map((match) => (
                      <label className="rfq-match-row" key={match.id}>
                        <input
                          type="checkbox"
                          checked={selectedSupplierIds.includes(match.supplierOrgId)}
                          disabled={inviting || (selectedSupplierIds.length >= Math.max(0, 10 - selected.invitationCount) && !selectedSupplierIds.includes(match.supplierOrgId))}
                          onChange={(event) => setSelectedSupplierIds((current) => event.target.checked
                            ? [...current, match.supplierOrgId]
                            : current.filter((id) => id !== match.supplierOrgId))}
                        />
                        <span className="rfq-match-copy">
                          <strong>{match.displayName || 'Supplier profile'}{match.featured && <span className="featured-supplier-badge">Featured</span>}</strong>
                          <small>{match.serviceCategories.join(', ')} · {match.coverageAreas.join(', ') || 'Coverage not listed'}</small>
                          {match.description && <span>{match.description}</span>}
                        </span>
                      </label>
                    ))}
                  </div>
                  <div className="rfq-match-actions">
                    {selected.invitationCount >= 10
                      ? <p className="rfq-info">This RFQ has reached the 10-invitation limit.</p>
                      : <>
                        <p className="rfq-info">{10 - selected.invitationCount} invitation{10 - selected.invitationCount === 1 ? '' : 's'} available.</p>
                        <button type="button" className="button button-primary" disabled={!selectedSupplierIds.length || inviting} onClick={() => void inviteSelectedSuppliers()}>
                          {inviting ? 'Inviting…' : `Invite selected${selectedSupplierIds.length ? ` (${selectedSupplierIds.length})` : ''}`}
                        </button>
                      </>}
                  </div>
                </>
              ) : (
                <div className="panel-empty rfq-match-empty">
                  <h4>No matching suppliers yet</h4>
                  <p>There are no verified pilot suppliers for this category and coverage area.</p>
                </div>
              )}
            </section>
          )}
          {proposalsVisible && (
            <ProposalComparison
              rfqId={selected.id}
              rfq={selected}
              onOpenPurchaseOrders={onOpenPurchaseOrders}
              onAwarded={(updated) => {
                setSelected((s) => s ? { ...s, status: updated.status as RFQStatus } : s)
                void loadRFQs(1)
              }}
            />
          )}
          <dl className="rfq-detail-facts">
            <div><dt>Deadline</dt><dd>{displayDate(selected.deadline)} <span>{deadlineLabel(selected.deadline)}</span></dd></div>
            <div><dt>Budget</dt><dd>{selected.budgetAmount ? formatMoney(Number(selected.budgetAmount), selected.currency) : 'Not set'} <span>{selected.budgetAmount ? selected.budgetVisible ? 'Visible to suppliers' : 'Private' : ''}</span></dd></div>
            <div><dt>Supplier invitations</dt><dd>{selected.invitationCount ?? 0} invitation{selected.invitationCount === 1 ? '' : 's'}</dd></div>
          </dl>
          {selected.description && <div className="rfq-detail-description"><h3>Request details</h3><p>{selected.description}</p></div>}
          <div className="rfq-lines-heading"><div><h3>Items requested</h3><p>{selected.lineItems?.length ?? 0} line item{selected.lineItems?.length === 1 ? '' : 's'}</p></div></div>
          {selected.lineItems?.length ? (
            <div className="table-scroll">
              <table className="data-table">
                <thead><tr><th>Description</th><th>Quantity</th><th>Unit</th><th>Specification</th></tr></thead>
                <tbody>{selected.lineItems.map((item) => <tr key={item.id}><td>{item.description}</td><td>{item.quantity}</td><td>{item.unit}</td><td>{item.specification || '—'}</td></tr>)}</tbody>
              </table>
            </div>
          ) : <p className="rfq-info">No line items have been added to this draft.</p>}
        </section>
      )}
    </section>
  )
}
