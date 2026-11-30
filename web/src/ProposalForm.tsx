import { useEffect, useState } from 'react'
import { apiRequest, formatMoney } from './api'

export type Proposal = {
  id: string
  status: string
  lineItems: unknown
  notes: string | null
  timeline: string | null
  currency: string
  subtotal: string
  taxTotal: string
  total: string
  withdrawnAt: string | null
  revisions: Array<{ revisionNumber: number }>
}

type RFQLineItem = {
  id: string
  description: string
  quantity: string
  unit: string
}

type ProposalLineItem = {
  rfqLineItemId: string
  description: string
  quantity: string
  unit: string
  unitPrice: string
  taxRate: string
}

type Props = {
  invitationId: string
  rfq: { id: string; currency: string; lineItems: RFQLineItem[] }
  existing: Proposal | null
  onSaved: (proposal: Proposal) => void
  onCancel: () => void
}

function roundMoney(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

function computeTotals(items: ProposalLineItem[]) {
  const subtotal = roundMoney(
    items.reduce((sum, item) => sum + Number(item.quantity || 0) * Number(item.unitPrice || 0), 0),
  )
  const taxTotal = roundMoney(
    items.reduce(
      (sum, item) =>
        sum + Number(item.quantity || 0) * Number(item.unitPrice || 0) * Number(item.taxRate || 0) / 100,
      0,
    ),
  )
  return { subtotal, taxTotal, total: roundMoney(subtotal + taxTotal) }
}

export default function ProposalForm({ invitationId, rfq, existing, onSaved, onCancel }: Props) {
  const [lineItems, setLineItems] = useState<ProposalLineItem[]>(() =>
    rfq.lineItems.map((item) => ({
      rfqLineItemId: item.id,
      description: item.description,
      quantity: item.quantity,
      unit: item.unit,
      unitPrice: '',
      taxRate: '',
    })),
  )
  const [notes, setNotes] = useState(existing?.notes ?? '')
  const [timeline, setTimeline] = useState(existing?.timeline ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (existing?.lineItems) {
      try {
        const saved = existing.lineItems as Array<{
          rfqLineItemId?: string
          description?: string
          quantity?: string
          unit?: string
          unitPrice?: string
          taxRate?: string
        }>
        setLineItems(
          rfq.lineItems.map((rfqItem) => {
            const match = saved.find((s) => s.rfqLineItemId === rfqItem.id)
            return {
              rfqLineItemId: rfqItem.id,
              description: rfqItem.description,
              quantity: rfqItem.quantity,
              unit: rfqItem.unit,
              unitPrice: match?.unitPrice ?? '',
              taxRate: match?.taxRate ?? '',
            }
          }),
        )
      } catch {
        // keep defaults
      }
    }
  }, [existing, rfq.lineItems])

  const updateLine = (index: number, field: 'unitPrice' | 'taxRate', value: string) => {
    setLineItems((current) =>
      current.map((item, i) => (i === index ? { ...item, [field]: value } : item)),
    )
  }

  const { subtotal, taxTotal, total } = computeTotals(lineItems)

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      const body = {
        currency: rfq.currency,
        lineItems: lineItems.map(({ rfqLineItemId, description, quantity, unit, unitPrice, taxRate }) => ({
          rfqLineItemId,
          description,
          quantity,
          unit,
          unitPrice: unitPrice || '0',
          taxRate: taxRate || '0',
        })),
        notes: notes.trim() || null,
        timeline: timeline.trim() || null,
      }
      const url = `/api/marketplace/invitations/${encodeURIComponent(invitationId)}/proposal`
      const method = existing ? 'PUT' : 'POST'
      const response = await apiRequest<{ proposal: Proposal }>(url, {
        method,
        body: JSON.stringify(body),
      })
      onSaved(response.proposal)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not save your proposal.')
    } finally {
      setSaving(false)
    }
  }

  const handleWithdraw = async () => {
    if (!existing || existing.status === 'WITHDRAWN') return
    if (!window.confirm('Withdraw this proposal? This cannot be undone.')) return
    setSaving(true)
    setError('')
    try {
      const response = await apiRequest<{ proposal: Proposal }>(
        `/api/marketplace/invitations/${encodeURIComponent(invitationId)}/proposal`,
        { method: 'DELETE' },
      )
      onSaved(response.proposal)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not withdraw your proposal.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="proposal-form-wrap">
      <div className="list-toolbar">
        <div>
          <h4>{existing ? 'Revise proposal' : 'Submit proposal'}</h4>
          <p>Provide unit prices and tax rates for each requested item.</p>
        </div>
        <button type="button" className="quiet-button" disabled={saving} onClick={onCancel}>
          Cancel
        </button>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <form onSubmit={(event) => void handleSubmit(event)}>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Description</th>
                <th>Quantity</th>
                <th>Unit</th>
                <th>Unit price ({rfq.currency})</th>
                <th>Tax rate (%)</th>
              </tr>
            </thead>
            <tbody>
              {lineItems.map((item, index) => (
                <tr key={item.rfqLineItemId}>
                  <td>{item.description}</td>
                  <td>{item.quantity}</td>
                  <td>{item.unit}</td>
                  <td>
                    <input
                      className="input-control"
                      type="number"
                      min="0"
                      step="0.01"
                      required
                      value={item.unitPrice}
                      onChange={(event) => updateLine(index, 'unitPrice', event.target.value)}
                      aria-label={`Unit price for ${item.description}`}
                    />
                  </td>
                  <td>
                    <input
                      className="input-control"
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      value={item.taxRate}
                      onChange={(event) => updateLine(index, 'taxRate', event.target.value)}
                      placeholder="0"
                      aria-label={`Tax rate for ${item.description}`}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="proposal-totals">
          <span>Subtotal: {formatMoney(subtotal, rfq.currency)}</span>
          <span>Tax: {formatMoney(taxTotal, rfq.currency)}</span>
          <strong>Total: {formatMoney(total, rfq.currency)}</strong>
        </div>
        <label className="field-label">
          Notes (optional)
          <textarea
            className="input-control"
            rows={3}
            maxLength={2000}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Any relevant details, assumptions, or delivery terms…"
          />
        </label>
        <label className="field-label">
          Timeline (optional)
          <input
            className="input-control"
            type="text"
            maxLength={200}
            value={timeline}
            onChange={(event) => setTimeline(event.target.value)}
            placeholder="e.g. 5 business days after order confirmation"
          />
        </label>
        <div className="supplier-invitation-actions">
          {existing && existing.status !== 'WITHDRAWN' && (
            <button
              type="button"
              className="quiet-button danger-button"
              disabled={saving}
              onClick={() => void handleWithdraw()}
            >
              Withdraw proposal
            </button>
          )}
          <button type="submit" className="button button-primary" disabled={saving}>
            {saving ? 'Saving…' : existing ? 'Update proposal' : 'Submit proposal'}
          </button>
        </div>
      </form>
      {existing && (
        <p className="rfq-info">
          Revision {(existing.revisions?.length ?? 0) + 1}
          {existing.revisions?.length ? ` · ${existing.revisions.length} previous revision${existing.revisions.length === 1 ? '' : 's'}` : ''}
        </p>
      )}
    </div>
  )
}
