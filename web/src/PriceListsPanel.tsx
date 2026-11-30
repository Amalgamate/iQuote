import { useEffect, useState, type FormEvent } from 'react'
import { apiRequest, formatMoney } from './api'

type PriceList = {
  id: string
  name: string
  description: string | null
  currency: string
  discountType: 'PERCENT' | 'FIXED'
  discountValue: number
  minOrderValue: number | null
  active: boolean
}

type PriceListForm = {
  id: string
  name: string
  description: string
  currency: string
  discountType: 'PERCENT' | 'FIXED'
  discountValue: string
  minOrderValue: string
  active: boolean
}

const blankForm = (currency: string): PriceListForm => ({
  id: '',
  name: '',
  description: '',
  currency,
  discountType: 'PERCENT',
  discountValue: '',
  minOrderValue: '',
  active: true,
})

export default function PriceListsPanel({ currency, enabled }: { currency: string; enabled: boolean }) {
  const [priceLists, setPriceLists] = useState<PriceList[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [modal, setModal] = useState(false)
  const [form, setForm] = useState<PriceListForm>(() => blankForm(currency))
  const [saving, setSaving] = useState(false)

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const response = await apiRequest<{ priceLists: PriceList[] }>('/api/price-lists')
      setPriceLists(response.priceLists)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load price lists.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void load() }, [])

  const openNew = () => {
    setForm(blankForm(currency))
    setModal(true)
  }

  const openEdit = (item: PriceList) => {
    setForm({
      id: item.id,
      name: item.name,
      description: item.description ?? '',
      currency: item.currency,
      discountType: item.discountType,
      discountValue: String(item.discountValue),
      minOrderValue: item.minOrderValue === null ? '' : String(item.minOrderValue),
      active: item.active,
    })
    setModal(true)
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      const payload = {
        name: form.name,
        description: form.description || null,
        currency: form.currency,
        discountType: form.discountType,
        discountValue: Number(form.discountValue),
        minOrderValue: form.minOrderValue ? Number(form.minOrderValue) : null,
        active: form.active,
      }
      await apiRequest(form.id ? `/api/price-lists/${form.id}` : '/api/price-lists', {
        method: form.id ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      })
      setModal(false)
      await load()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to save price list.')
    } finally {
      setSaving(false)
    }
  }

  const remove = async (item: PriceList) => {
    if (!window.confirm(`Delete the "${item.name}" price list?`)) return
    try {
      await apiRequest(`/api/price-lists/${item.id}`, { method: 'DELETE' })
      setPriceLists((current) => current.filter((entry) => entry.id !== item.id))
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to delete price list.')
    }
  }

  return (
    <section className="workspace-content">
      {!enabled ? (
        <div className="workspace-panel settings-form">
          <p className="workspace-eyebrow">Growth feature</p>
          <h2>Wholesale price lists</h2>
          <p>Create customer-specific discounts and apply them to draft quotes. Upgrade to Growth to manage price lists.</p>
        </div>
      ) : (
        <>
          <div className="list-toolbar">
            <div><p className="workspace-eyebrow">Pricing</p><h2>Price lists</h2></div>
            <button type="button" className="button button-primary" onClick={openNew}>Create price list</button>
          </div>
          {error && <div className="workspace-alert" role="alert"><span>{error}</span><button type="button" onClick={() => setError('')} aria-label="Dismiss">×</button></div>}
          <section className="workspace-panel">
            {loading ? <p className="save-feedback">Loading price lists…</p> : priceLists.length === 0 ? (
              <div className="empty-state"><h3>No price lists yet</h3><p>Create a list to apply wholesale discounts to quote line items.</p></div>
            ) : (
              <div className="table-scroll">
                <table className="data-table">
                  <thead><tr><th>Name</th><th>Discount</th><th>Minimum order</th><th>Status</th><th>Actions</th></tr></thead>
                  <tbody>{priceLists.map((item) => (
                    <tr key={item.id}>
                      <td><strong>{item.name}</strong>{item.description && <small className="table-secondary">{item.description}</small>}</td>
                      <td>{item.discountType === 'PERCENT' ? `${item.discountValue}%` : formatMoney(item.discountValue, item.currency)}</td>
                      <td>{item.minOrderValue === null ? '—' : formatMoney(item.minOrderValue, item.currency)}</td>
                      <td><span className={`quote-status ${item.active ? 'status-approved' : 'status-draft'}`}>{item.active ? 'Active' : 'Inactive'}</span></td>
                      <td><div className="table-actions"><button type="button" className="quiet-button" onClick={() => openEdit(item)}>Edit</button><button type="button" className="quiet-button danger-button" onClick={() => void remove(item)}>Delete</button></div></td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </section>
          {modal && <div className="modal-backdrop" role="presentation" onClick={() => setModal(false)}>
            <form className="workspace-modal" role="dialog" aria-modal="true" aria-labelledby="price-list-title" onSubmit={(event) => void submit(event)} onClick={(event) => event.stopPropagation()}>
              <div className="modal-header"><div><p className="workspace-eyebrow">Pricing</p><h2 id="price-list-title">{form.id ? 'Edit price list' : 'Create price list'}</h2></div><button type="button" className="modal-close" aria-label="Close" onClick={() => setModal(false)}>×</button></div>
              <label className="field-label">Name<input className="input-control" required maxLength={100} value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} /></label>
              <label className="field-label">Description<textarea className="input-control" rows={3} maxLength={1000} value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} /></label>
              <div className="settings-grid">
                <label>Discount type<select className="input-control" value={form.discountType} onChange={(event) => setForm((current) => ({ ...current, discountType: event.target.value as PriceListForm['discountType'] }))}><option value="PERCENT">Percentage</option><option value="FIXED">Fixed per unit</option></select></label>
                <label>{form.discountType === 'PERCENT' ? 'Discount %' : `Discount (${form.currency})`}<input className="input-control" type="number" min="0.01" max={form.discountType === 'PERCENT' ? 100 : undefined} step="0.01" required value={form.discountValue} onChange={(event) => setForm((current) => ({ ...current, discountValue: event.target.value }))} /></label>
                <label>Currency<input className="input-control" value={form.currency} maxLength={3} required onChange={(event) => setForm((current) => ({ ...current, currency: event.target.value.toUpperCase() }))} /></label>
                <label>Minimum order ({form.currency})<input className="input-control" type="number" min="0" step="0.01" value={form.minOrderValue} onChange={(event) => setForm((current) => ({ ...current, minOrderValue: event.target.value }))} /></label>
              </div>
              <label className="checkbox-row"><input type="checkbox" checked={form.active} onChange={(event) => setForm((current) => ({ ...current, active: event.target.checked }))} /> Active and available for new quotes</label>
              <div className="settings-footer"><button type="button" className="button button-secondary" onClick={() => setModal(false)}>Cancel</button><button type="submit" className="button button-primary" disabled={saving}>{saving ? 'Saving…' : 'Save price list'}</button></div>
            </form>
          </div>}
        </>
      )}
    </section>
  )
}
