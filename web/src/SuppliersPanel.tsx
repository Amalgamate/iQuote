import { useEffect, useState, type FormEvent } from 'react'
import { apiRequest } from './api'
import DataTransferPanel from './DataTransferPanel'

type Business = { id: string; name: string; currency: string }

type Supplier = {
  id: string
  name: string
  contactName: string | null
  email: string | null
  phone: string | null
  address: string | null
  website: string | null
  notes: string | null
  active: boolean
  archivedAt: string | null
}

type SupplierForm = {
  id: string
  name: string
  contactName: string
  email: string
  phone: string
  address: string
  website: string
  notes: string
}

type SupplierListResponse = {
  suppliers: Supplier[]
  totalCount: number
  page: number
  hasMore: boolean
}

const blankForm: SupplierForm = {
  id: '',
  name: '',
  contactName: '',
  email: '',
  phone: '',
  address: '',
  website: '',
  notes: '',
}

function Pagination({ page, limit, total, onPageChange }: { page: number; limit: number; total: number; onPageChange: (page: number) => void }) {
  const totalPages = Math.ceil(total / limit)
  if (totalPages <= 1) return null
  return (
    <div className="pagination-controls">
      <button type="button" className="quiet-button" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>← Prev</button>
      <span className="pagination-info">Page {page} of {totalPages} · {total} total</span>
      <button type="button" className="quiet-button" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)}>Next →</button>
    </div>
  )
}

export default function SuppliersPanel({ business: _business, canManageTransfer = false }: { business: Business; canManageTransfer?: boolean }) {
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [showArchived, setShowArchived] = useState(false)
  const [page, setPage] = useState(1)
  const limit = 20
  const [totalCount, setTotalCount] = useState(0)
  const [modal, setModal] = useState(false)
  const [form, setForm] = useState<SupplierForm>(blankForm)
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  const loadSuppliers = async (currentPage: number, query: string, archived: boolean) => {
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams()
      params.set('page', String(currentPage))
      params.set('limit', String(limit))
      if (query.trim()) params.set('search', query.trim())
      if (archived) params.set('archived', 'true')
      const response = await apiRequest<SupplierListResponse>(`/api/suppliers?${params.toString()}`)
      setSuppliers(response.suppliers)
      setTotalCount(response.totalCount)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load suppliers.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadSuppliers(page, search, showArchived)
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadSuppliers(page, search, showArchived)
    }, 300)
    return () => window.clearTimeout(timer)
  }, [search, showArchived, page])

  const openAdd = () => {
    setForm(blankForm)
    setFormError('')
    setModal(true)
  }

  const openEdit = (supplier: Supplier) => {
    setForm({
      id: supplier.id,
      name: supplier.name,
      contactName: supplier.contactName ?? '',
      email: supplier.email ?? '',
      phone: supplier.phone ?? '',
      address: supplier.address ?? '',
      website: supplier.website ?? '',
      notes: supplier.notes ?? '',
    })
    setFormError('')
    setModal(true)
  }

  const submitForm = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFormError('')
    setSaving(true)
    try {
      const isEdit = Boolean(form.id)
      const payload = {
        name: form.name,
        contactName: form.contactName || undefined,
        email: form.email || undefined,
        phone: form.phone || undefined,
        address: form.address || undefined,
        website: form.website || undefined,
        notes: form.notes || undefined,
      }
      const response = await apiRequest<{ supplier: Supplier }>(
        isEdit ? `/api/suppliers/${form.id}` : '/api/suppliers',
        { method: isEdit ? 'PUT' : 'POST', body: JSON.stringify(payload) }
      )
      setSuppliers((current) =>
        isEdit
          ? current.map((item) => item.id === response.supplier.id ? response.supplier : item)
          : [response.supplier, ...current]
      )
      if (!isEdit) setTotalCount((n) => n + 1)
      setModal(false)
      setForm(blankForm)
    } catch (requestError) {
      setFormError(requestError instanceof Error ? requestError.message : 'Unable to save supplier.')
    } finally {
      setSaving(false)
    }
  }

  const archiveSupplier = async (supplier: Supplier) => {
    if (!window.confirm(`Archive ${supplier.name}? They will be hidden until restored.`)) return
    try {
      const response = await apiRequest<{ supplier: Supplier }>(`/api/suppliers/${supplier.id}/archive`, { method: 'POST' })
      setSuppliers((current) => current.map((item) => item.id === response.supplier.id ? response.supplier : item))
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : 'Unable to archive supplier.'
      setError(message)
    }
  }

  const restoreSupplier = async (supplier: Supplier) => {
    try {
      const response = await apiRequest<{ supplier: Supplier }>(`/api/suppliers/${supplier.id}/restore`, { method: 'POST' })
      setSuppliers((current) => current.map((item) => item.id === response.supplier.id ? response.supplier : item))
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to restore supplier.')
    }
  }

  const isEditing = Boolean(form.id)

  return (
    <section className="workspace-content">
      <div className="list-toolbar">
        <div>
          <p className="workspace-eyebrow">Supplier directory</p>
          <h2>Suppliers</h2>
        </div>
        <div className="catalogue-toolbar-actions"><DataTransferPanel kind="suppliers" search={search} archived={showArchived} enabled={canManageTransfer} onImported={() => void loadSuppliers(page, search, showArchived)} /><button className="button button-primary" type="button" onClick={openAdd}>Add supplier</button></div>
      </div>

      {error && (
        <div className="workspace-alert" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} aria-label="Dismiss">×</button>
        </div>
      )}

      <div className="filter-row">
        <input
          className="input-control search-control"
          type="search"
          placeholder="Search by name, email or phone"
          value={search}
          onChange={(event) => { setSearch(event.target.value); setPage(1) }}
        />
        <label className="filter-toggle">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(event) => { setShowArchived(event.target.checked); setPage(1) }}
          />
          <span>Show archived</span>
        </label>
      </div>

      <section className="workspace-panel">
        {loading ? (
          <div className="panel-empty"><p>Loading suppliers…</p></div>
        ) : suppliers.length > 0 ? (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Phone</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {suppliers.map((supplier) => (
                  <tr key={supplier.id}>
                    <td>
                      <strong>{supplier.name}</strong>
                      {supplier.contactName && <small>{supplier.contactName}</small>}
                    </td>
                    <td>{supplier.email || '—'}</td>
                    <td>{supplier.phone || '—'}</td>
                    <td>
                      {supplier.archivedAt
                        ? <span className="status-badge status-archived">Archived</span>
                        : 'Active'}
                    </td>
                    <td>
                      <div className="table-action-group">
                        <button className="quiet-button" type="button" onClick={() => openEdit(supplier)}>Edit</button>
                        {supplier.archivedAt
                          ? <button className="quiet-button" type="button" onClick={() => void restoreSupplier(supplier)}>Restore</button>
                          : <button className="quiet-button danger-button" type="button" onClick={() => void archiveSupplier(supplier)}>Archive</button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="panel-empty">
            <h3>No suppliers yet</h3>
            <p>Add your first supplier to track contacts, emails, and phone numbers.</p>
            <button className="button button-primary" type="button" onClick={openAdd}>Add your first supplier</button>
          </div>
        )}
        <Pagination page={page} limit={limit} total={totalCount} onPageChange={setPage} />
      </section>

      {modal && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(false) }}
        >
          <form className="customer-modal" onSubmit={(event) => void submitForm(event)}>
            <div className="modal-heading">
              <div>
                <p className="workspace-eyebrow">Supplier directory</p>
                <h2>{isEditing ? 'Edit supplier' : 'Add supplier'}</h2>
              </div>
              <button className="quiet-button" type="button" onClick={() => setModal(false)} aria-label="Close">×</button>
            </div>

            <label className="field-label">
              Supplier name
              <input
                className="input-control"
                required
                value={form.name}
                onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
                placeholder="e.g. Acme Supplies Ltd"
              />
            </label>
            <label className="field-label">
              Contact name
              <input
                className="input-control"
                value={form.contactName}
                onChange={(event) => setForm((current) => ({ ...current, contactName: event.target.value }))}
                placeholder="Primary contact person"
              />
            </label>
            <label className="field-label">
              Email
              <input
                className="input-control"
                type="email"
                value={form.email}
                onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
                placeholder="contact@supplier.com"
              />
            </label>
            <label className="field-label">
              Phone
              <input
                className="input-control"
                value={form.phone}
                onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))}
                placeholder="+254 700 000 000"
              />
            </label>
            <label className="field-label">
              Address
              <input
                className="input-control"
                value={form.address}
                onChange={(event) => setForm((current) => ({ ...current, address: event.target.value }))}
                placeholder="Street address or P.O. Box"
              />
            </label>
            <label className="field-label">
              Website
              <input
                className="input-control"
                type="url"
                value={form.website}
                onChange={(event) => setForm((current) => ({ ...current, website: event.target.value }))}
                placeholder="https://supplier.com"
              />
            </label>
            <label className="field-label">
              Notes
              <textarea
                className="input-control"
                rows={3}
                value={form.notes}
                onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))}
                placeholder="Payment terms, delivery lead times, account numbers…"
              />
            </label>

            {formError && <p className="form-error" role="alert">{formError}</p>}

            <div className="modal-actions">
              <button type="button" className="button button-secondary" onClick={() => setModal(false)}>Cancel</button>
              <button type="submit" className="button button-primary" disabled={saving}>
                {saving ? 'Saving…' : isEditing ? 'Save changes' : 'Add supplier'}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  )
}
