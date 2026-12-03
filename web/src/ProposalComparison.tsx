import { useCallback, useEffect, useState } from 'react'
import { apiRequest, formatMoney } from './api'

type AwardedSupplier = {
  proposalId: string
  supplierOrgId: string
  displayName: string | null
  contactEmail: string | null
  contactPhone: string | null
}

type AwardResult = {
  awarded: AwardedSupplier[]
}
type PurchaseOrderSummary = { id: string; poNumber: string }

type ProposalRevision = {
  revisionNumber: number
}

type Proposal = {
  id: string
  supplierOrgId: string
  supplierDisplayName: string | null
  status: string
  timeline: string | null
  currency: string
  subtotal: string
  taxTotal: string
  total: string
  revisions: ProposalRevision[]
}

type Props = {
  rfqId: string
  rfq: { id: string; status: string }
  onAwarded: (rfq: { id: string; status: string }) => void
  onOpenPurchaseOrders: () => void
}

export default function ProposalComparison({ rfqId, rfq, onAwarded, onOpenPurchaseOrders }: Props) {
  const [proposals, setProposals] = useState<Proposal[]>([])
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [awarding, setAwarding] = useState(false)
  const [awardResult, setAwardResult] = useState<AwardResult | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrderSummary[]>([])
  const [poBusy, setPoBusy] = useState(false)

  const loadProposals = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const response = await apiRequest<{ proposals: Proposal[] }>(
        `/api/marketplace/rfqs/${encodeURIComponent(rfqId)}/proposals`,
      )
      setProposals(response.proposals)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not load proposals.')
    } finally {
      setLoading(false)
    }
  }, [rfqId])

  useEffect(() => {
    void loadProposals()
  }, [loadProposals])

  const loadPurchaseOrders = useCallback(async () => {
    if (rfq.status !== 'AWARDED') return
    try {
      const result = await apiRequest<{ purchaseOrders: PurchaseOrderSummary[] }>(`/api/marketplace/rfqs/${encodeURIComponent(rfqId)}/purchase-orders`)
      setPurchaseOrders(result.purchaseOrders)
    } catch { setPurchaseOrders([]) }
  }, [rfq.id, rfq.status, rfqId])

  useEffect(() => { void loadPurchaseOrders() }, [loadPurchaseOrders])

  const canInteract = rfq.status === 'OPEN' || rfq.status === 'CLOSED'

  const toggleSelected = (id: string) => {
    setSelectedIds((current) =>
      current.includes(id) ? current.filter((s) => s !== id) : [...current, id],
    )
  }

  const handleAward = async () => {
    if (!selectedIds.length) return
    setAwarding(true)
    setError('')
    try {
      const response = await apiRequest<{ rfq: { id: string; status: string }; awarded: AwardedSupplier[] }>(
        `/api/marketplace/rfqs/${encodeURIComponent(rfqId)}/award`,
        {
          method: 'POST',
          body: JSON.stringify({ awards: selectedIds.map((id) => ({ proposalId: id })) }),
        },
      )
      setAwardResult({ awarded: response.awarded })
      onAwarded({ id: rfqId, status: 'AWARDED' })
      const existing = await apiRequest<{ purchaseOrders: PurchaseOrderSummary[] }>(`/api/marketplace/rfqs/${encodeURIComponent(rfqId)}/purchase-orders`)
      setPurchaseOrders(existing.purchaseOrders)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not award proposals.')
    } finally {
      setAwarding(false)
    }
  }

  const generatePurchaseOrders = async () => {
    setPoBusy(true); setError('')
    try {
      const result = await apiRequest<{ purchaseOrders: PurchaseOrderSummary[] }>(`/api/marketplace/rfqs/${encodeURIComponent(rfqId)}/purchase-orders`, { method: 'POST' })
      setPurchaseOrders(result.purchaseOrders)
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : 'Could not generate purchase orders.') }
    finally { setPoBusy(false) }
  }

  return (
    <section className="proposal-comparison" aria-labelledby="proposal-comparison-title">
      <div className="list-toolbar">
        <div>
          <h3 id="proposal-comparison-title">Supplier proposals</h3>
          <p>{loading ? 'Loading…' : `${proposals.length} proposal${proposals.length === 1 ? '' : 's'} received`}</p>
        </div>
        {canInteract && selectedIds.length > 0 && !awardResult && (
          <button
            type="button"
            className="button button-primary"
            disabled={awarding}
            onClick={() => void handleAward()}
          >
            {awarding ? 'Awarding…' : `Award selected (${selectedIds.length})`}
          </button>
        )}
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {awardResult && (
        <div className="proposal-award-result">
          <p className="rfq-success" role="status">
            Award confirmed. Contact details are shown here for the first time. Save them before leaving this page.
          </p>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Supplier</th>
                  <th>Contact email</th>
                  <th>Contact phone</th>
                </tr>
              </thead>
              <tbody>
                {awardResult.awarded.map((supplier) => (
                  <tr key={supplier.proposalId}>
                    <td>{supplier.displayName ?? supplier.supplierOrgId}</td>
                    <td>{supplier.contactEmail ?? '—'}</td>
                    <td>{supplier.contactPhone ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {(awardResult || rfq.status === 'AWARDED') && <div className="proposal-po-actions">{purchaseOrders.length ? <><span>Purchase orders created: {purchaseOrders.map((order) => order.poNumber).join(', ')}</span><button type="button" className="button button-secondary" onClick={onOpenPurchaseOrders}>Open Purchase Orders</button></> : <button type="button" className="button button-primary" disabled={poBusy} onClick={() => void generatePurchaseOrders()}>{poBusy ? 'Generating…' : 'Generate purchase orders'}</button>}</div>}
      {loading ? (
        <div className="rfq-match-skeleton" aria-label="Loading proposals"><span /><span /><span /></div>
      ) : proposals.length ? (
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Supplier</th>
                <th>Status</th>
                <th>Timeline</th>
                <th>Subtotal</th>
                <th>Tax</th>
                <th>Total</th>
                <th>Revisions</th>
                {canInteract && !awardResult && <th>Select</th>}
              </tr>
            </thead>
            <tbody>
              {proposals.map((proposal) => (
                <tr key={proposal.id}>
                  <td>{proposal.supplierDisplayName ?? proposal.supplierOrgId}</td>
                  <td><span className={`rfq-status status-${proposal.status.toLowerCase()}`}>{proposal.status}</span></td>
                  <td>{proposal.timeline ?? '—'}</td>
                  <td>{formatMoney(Number(proposal.subtotal), proposal.currency)}</td>
                  <td>{formatMoney(Number(proposal.taxTotal), proposal.currency)}</td>
                  <td>{formatMoney(Number(proposal.total), proposal.currency)}</td>
                  <td>{proposal.revisions.length}</td>
                  {canInteract && !awardResult && (
                    <td>
                      <input
                        type="checkbox"
                        disabled={proposal.status !== 'SUBMITTED'}
                        checked={selectedIds.includes(proposal.id)}
                        onChange={() => toggleSelected(proposal.id)}
                        aria-label={`Select proposal from ${proposal.supplierDisplayName ?? proposal.supplierOrgId}`}
                      />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="panel-empty">
          <h4>No proposals yet</h4>
          <p>Suppliers who accepted your invitation will submit their proposals here.</p>
        </div>
      )}
    </section>
  )
}
