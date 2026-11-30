import { useEffect, useState, type FormEvent } from 'react'
import { apiRequest, formatMoney } from './api'

type RestockLine = { description: string; quantity: number; unit: string; unitPrice: number }
type Supplier = { id: string; name: string }
type Schedule = {
  id: string
  name: string
  supplierId: string | null
  supplier: Supplier | null
  frequency: 'WEEKLY' | 'MONTHLY' | 'QUARTERLY'
  nextRunAt: string
  lastRunAt: string | null
  lineItems: RestockLine[]
  currency: string
  deliveryAddress: string | null
  notes: string | null
  active: boolean
}
type FormState = {
  id: string
  name: string
  supplierId: string
  frequency: Schedule['frequency']
  nextRunAt: string
  deliveryAddress: string
  notes: string
  lineItems: RestockLine[]
}

const blankLine = (): RestockLine => ({ description: '', quantity: 1, unit: 'unit', unitPrice: 0 })

function countdown(value: string) {
  const hours = Math.max(0, Math.ceil((new Date(value).getTime() - Date.now()) / 3_600_000))
  if (hours < 24) return `${hours} hours`
  const days = Math.ceil(hours / 24)
  return `${days} day${days === 1 ? '' : 's'}`
}

export default function RestockingPanel({ currency, enabled }: { currency: string; enabled: boolean }) {
  const [schedules, setSchedules] = useState<Schedule[]>([])
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [modal, setModal] = useState(false)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState<FormState>({
    id: '', name: '', supplierId: '', frequency: 'MONTHLY',
    nextRunAt: '', deliveryAddress: '', notes: '', lineItems: [blankLine()],
  })

  const load = async () => {
    if (!enabled) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError('')
    try {
      const [scheduleResponse, supplierResponse] = await Promise.all([
        apiRequest<{ schedules: Schedule[] }>('/api/restocking'),
        apiRequest<{ suppliers: Supplier[] }>('/api/suppliers?limit=100'),
      ])
      setSchedules(scheduleResponse.schedules)
      setSuppliers(supplierResponse.suppliers)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load restocking schedules.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void load() }, [enabled])

  const openNew = () => {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000)
    setForm({ id: '', name: '', supplierId: '', frequency: 'MONTHLY', nextRunAt: tomorrow.toISOString().slice(0, 10), deliveryAddress: '', notes: '', lineItems: [blankLine()] })
    setModal(true)
  }

  const openEdit = (schedule: Schedule) => {
    setForm({
      id: schedule.id,
      name: schedule.name,
      supplierId: schedule.supplierId ?? '',
      frequency: schedule.frequency,
      nextRunAt: schedule.nextRunAt.slice(0, 10),
      deliveryAddress: schedule.deliveryAddress ?? '',
      notes: schedule.notes ?? '',
      lineItems: schedule.lineItems.length ? schedule.lineItems : [blankLine()],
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
        supplierId: form.supplierId || null,
        frequency: form.frequency,
        nextRunAt: new Date(`${form.nextRunAt}T00:00:00`).toISOString(),
        currency,
        deliveryAddress: form.deliveryAddress || null,
        notes: form.notes || null,
        lineItems: form.lineItems.map((line) => ({ ...line, quantity: Number(line.quantity), unitPrice: Number(line.unitPrice) })),
      }
      await apiRequest(form.id ? `/api/restocking/${form.id}` : '/api/restocking', {
        method: form.id ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      })
      setModal(false)
      await load()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to save schedule.')
    } finally {
      setSaving(false)
    }
  }

  const scheduleAction = async (schedule: Schedule, action: 'pause' | 'resume' | 'run-now') => {
    setError('')
    try {
      const response = await apiRequest<{ type?: string }>(`/api/restocking/${schedule.id}/${action}`, { method: 'POST' })
      if (action === 'run-now' && response.type) setError(`Created ${response.type === 'RFQ' ? 'an RFQ' : 'a purchase order'} for ${schedule.name}.`)
      await load()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : `Unable to ${action} schedule.`)
    }
  }

  const updateLine = (index: number, patch: Partial<RestockLine>) => {
    setForm((current) => ({ ...current, lineItems: current.lineItems.map((line, lineIndex) => lineIndex === index ? { ...line, ...patch } : line) }))
  }

  return (
    <section className="workspace-content">
      {!enabled ? (
        <div className="workspace-panel settings-form"><p className="workspace-eyebrow">Growth feature</p><h2>Recurring restocking</h2><p>Schedule repeat orders and RFQs for supplies. Upgrade to Growth to manage schedules.</p></div>
      ) : (
        <>
          <div className="list-toolbar"><div><p className="workspace-eyebrow">Purchasing</p><h2>Restocking schedules</h2></div><button type="button" className="button button-primary" onClick={openNew}>New schedule</button></div>
          <p className="section-description">Run schedules manually or let iQuote create an RFQ or supplier purchase order on the due date.</p>
          {error && <div className="workspace-alert" role="status"><span>{error}</span><button type="button" onClick={() => setError('')} aria-label="Dismiss">×</button></div>}
          <section className="workspace-panel">
            {loading ? <p className="save-feedback">Loading schedules…</p> : schedules.length === 0 ? <div className="empty-state"><h3>No schedules yet</h3><p>Set up repeat ordering for regularly replenished products.</p></div> : (
              <div className="table-scroll"><table className="data-table">
                <thead><tr><th>Schedule</th><th>Supplier</th><th>Frequency</th><th>Next run</th><th>Status</th><th>Actions</th></tr></thead>
                <tbody>{schedules.map((schedule) => (
                  <tr key={schedule.id}>
                    <td><strong>{schedule.name}</strong><small className="table-secondary">{schedule.lineItems.length} line item{schedule.lineItems.length === 1 ? '' : 's'} · {formatMoney(schedule.lineItems.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0), schedule.currency)}</small></td>
                    <td>{schedule.supplier?.name ?? 'Marketplace RFQ'}</td><td>{schedule.frequency.toLowerCase()}</td><td>{countdown(schedule.nextRunAt)}</td>
                    <td><span className={`quote-status ${schedule.active ? 'status-approved' : 'status-draft'}`}>{schedule.active ? 'Active' : 'Paused'}</span></td>
                    <td><div className="table-actions"><button type="button" className="quiet-button" onClick={() => void scheduleAction(schedule, 'run-now')} disabled={!schedule.active}>Run now</button><button type="button" className="quiet-button" onClick={() => void scheduleAction(schedule, schedule.active ? 'pause' : 'resume')}>{schedule.active ? 'Pause' : 'Resume'}</button><button type="button" className="quiet-button" onClick={() => openEdit(schedule)}>Edit</button></div></td>
                  </tr>
                ))}</tbody>
              </table></div>
            )}
          </section>
          {modal && <div className="modal-backdrop" role="presentation" onClick={() => setModal(false)}>
            <form className="workspace-modal restocking-modal" role="dialog" aria-modal="true" aria-labelledby="restocking-title" onSubmit={(event) => void submit(event)} onClick={(event) => event.stopPropagation()}>
              <div className="modal-header"><div><p className="workspace-eyebrow">Purchasing</p><h2 id="restocking-title">{form.id ? 'Edit schedule' : 'Create schedule'}</h2></div><button type="button" className="modal-close" aria-label="Close" onClick={() => setModal(false)}>×</button></div>
              <label className="field-label">Name<input className="input-control" required maxLength={120} value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} /></label>
              <div className="settings-grid">
                <label>Supplier<select className="input-control" value={form.supplierId} onChange={(event) => setForm((current) => ({ ...current, supplierId: event.target.value }))}><option value="">Find suppliers through RFQ</option>{suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select></label>
                <label>Frequency<select className="input-control" value={form.frequency} onChange={(event) => setForm((current) => ({ ...current, frequency: event.target.value as FormState['frequency'] }))}><option value="WEEKLY">Weekly</option><option value="MONTHLY">Monthly</option><option value="QUARTERLY">Quarterly</option></select></label>
                <label>Next run<input className="input-control" type="date" required value={form.nextRunAt} onChange={(event) => setForm((current) => ({ ...current, nextRunAt: event.target.value }))} /></label>
                <label>Delivery address<input className="input-control" value={form.deliveryAddress} onChange={(event) => setForm((current) => ({ ...current, deliveryAddress: event.target.value }))} /></label>
              </div>
              <label className="field-label">Notes<textarea className="input-control" rows={2} value={form.notes} onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))} /></label>
              <div className="line-items-form"><div className="panel-heading"><div><h3>Line items</h3><p>Amounts are used to estimate each recurring order.</p></div><button type="button" className="quiet-button" onClick={() => setForm((current) => ({ ...current, lineItems: [...current.lineItems, blankLine()] }))}>+ Add line</button></div>
                {form.lineItems.map((line, index) => <div className="restock-line" key={index}><input className="input-control" aria-label="Description" required placeholder="Description" value={line.description} onChange={(event) => updateLine(index, { description: event.target.value })} /><input className="input-control" aria-label="Quantity" type="number" min="0.001" step="0.001" value={line.quantity} onChange={(event) => updateLine(index, { quantity: Number(event.target.value) })} /><input className="input-control" aria-label="Unit" value={line.unit} onChange={(event) => updateLine(index, { unit: event.target.value })} /><input className="input-control" aria-label="Unit price" type="number" min="0" step="0.01" value={line.unitPrice} onChange={(event) => updateLine(index, { unitPrice: Number(event.target.value) })} /><button type="button" className="quiet-button danger-button" aria-label="Remove line" disabled={form.lineItems.length <= 1} onClick={() => setForm((current) => ({ ...current, lineItems: current.lineItems.filter((_, lineIndex) => lineIndex !== index) }))}>×</button></div>)}
              </div>
              <div className="settings-footer"><button type="button" className="button button-secondary" onClick={() => setModal(false)}>Cancel</button><button type="submit" className="button button-primary" disabled={saving}>{saving ? 'Saving…' : 'Save schedule'}</button></div>
            </form>
          </div>}
        </>
      )}
    </section>
  )
}
