import { useCallback, useEffect, useState } from 'react'
import { apiRequest, formatMoney } from './api'

type PurchaseOrder = {
  id: string
  organisationId: string
  supplierOrgId: string
  poNumber: string
  status: string
  lineItems: unknown
  currency: string
  subtotal: string
  taxTotal: string
  total: string
  notes: string | null
  requiredBy: string | null
  issuedAt: string
  acknowledgedAt: string | null
  fulfilledAt: string | null
  cancelledAt: string | null
}

type POLineItem = {
  description: string
  quantity: string
  unit: string
  unitPrice: string
  taxRate: string
  amount: string
}

type Props = {
  role: 'buyer' | 'supplier'
}

function formatDate(value: string | null) {
  if (!value) return '—'
  return new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium' }).format(new Date(value))
}

export default function PurchaseOrdersPanel({ role }: Props) {
  const [pos, setPos] = useState<PurchaseOrder[]>([])
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [selectedPo, setSelectedPo] = useState<PurchaseOrder | null>(null)
  const [error, setError] = useState('')
  const [actionBusy, setActionBusy] = useState(false)

  const loadPos = useCallback(async (pageNum: number, append = false) => {
    setError('')
    if (!append) setLoading(true)
    try {
      const response = await apiRequest<{ purchaseOrders: PurchaseOrder[]; hasMore: boolean }>(
        `/api/purchase-orders?page=${pageNum}&limit=25`,
      )
      setPos((current) => append ? [...current, ...response.purchaseOrders] : response.purchaseOrders)
      setPage(pageNum)
      setHasMore(response.hasMore)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not load purchase orders.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadPos(1)
  }, [loadPos])

  const doAction = async (po: PurchaseOrder, action: 'cancel' | 'acknowledge' | 'fulfil') => {
    setActionBusy(true)
    setError('')
    try {
      const response = await apiRequest<{ purchaseOrder: PurchaseOrder }>(
        `/api/purchase-orders/${encodeURIComponent(po.id)}/${action}`,
        { method: 'POST' },
      )
      setPos((current) => current.map((item) => item.id === po.id ? response.purchaseOrder : item))
      setSelectedPo(response.purchaseOrder)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : `Could not ${action} this purchase order.`)
    } finally {
      setActionBusy(false)
    }
  }

  const lineItemsArray = (po: PurchaseOrder): POLineItem[] => {
    if (!po.lineItems) return []
    try {
      return po.lineItems as POLineItem[]
    } catch {
      return []
    }
  }

  if (selectedPo) {
    const lines = lineItemsArray(selectedPo)
    return (
      <section className="workspace-panel rfq-detail-panel" aria-labelledby="po-detail-title">
        <div className="list-toolbar">
          <div>
            <h3 id="po-detail-title">{selectedPo.poNumber}</h3>
            <p>{role === 'buyer' ? `Supplier: ${selectedPo.supplierOrgId}` : `Buyer: ${selectedPo.organisationId}`}</p>
          </div>
          <span className={`rfq-status status-${selectedPo.status.toLowerCase()}`}>{selectedPo.status}</span>
        </div>
        <div className="rfq-detail-actions">
          <button
            type="button"
            className="button button-secondary"
            onClick={() => setSelectedPo(null)}
          >
            All purchase orders
          </button>
          {role === 'buyer' && (selectedPo.status === 'ISSUED' || selectedPo.status === 'ACKNOWLEDGED') && (
            <button
              type="button"
              className="quiet-button danger-button"
              disabled={actionBusy}
              onClick={() => void doAction(selectedPo, 'cancel')}
            >
              {actionBusy ? 'Cancelling…' : 'Cancel PO'}
            </button>
          )}
          {role === 'supplier' && selectedPo.status === 'ISSUED' && (
            <button
              type="button"
              className="button button-primary"
              disabled={actionBusy}
              onClick={() => void doAction(selectedPo, 'acknowledge')}
            >
              {actionBusy ? 'Acknowledging…' : 'Acknowledge'}
            </button>
          )}
          {role === 'supplier' && selectedPo.status === 'ACKNOWLEDGED' && (
            <button
              type="button"
              className="button button-primary"
              disabled={actionBusy}
              onClick={() => void doAction(selectedPo, 'fulfil')}
            >
              {actionBusy ? 'Marking…' : 'Mark fulfilled'}
            </button>
          )}
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <dl className="rfq-detail-facts">
          <div><dt>Status</dt><dd>{selectedPo.status}</dd></div>
          <div><dt>Issued</dt><dd>{formatDate(selectedPo.issuedAt)}</dd></div>
          <div><dt>Required by</dt><dd>{formatDate(selectedPo.requiredBy)}</dd></div>
          <div><dt>Acknowledged</dt><dd>{formatDate(selectedPo.acknowledgedAt)}</dd></div>
          <div><dt>Fulfilled</dt><dd>{formatDate(selectedPo.fulfilledAt)}</dd></div>
          <div><dt>Cancelled</dt><dd>{formatDate(selectedPo.cancelledAt)}</dd></div>
          <div><dt>Total</dt><dd>{formatMoney(Number(selectedPo.total), selectedPo.currency)}</dd></div>
        </dl>
        {selectedPo.notes && (
          <div className="rfq-detail-description">
            <h4>Notes</h4>
            <p>{selectedPo.notes}</p>
          </div>
        )}
        {lines.length > 0 && (
          <>
            <div className="rfq-lines-heading">
              <div><h4>Line items</h4><p>{lines.length} item{lines.length === 1 ? '' : 's'}</p></div>
            </div>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Description</th>
                    <th>Quantity</th>
                    <th>Unit</th>
                    <th>Unit price</th>
                    <th>Tax rate</th>
                    <th>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((line, index) => (
                    <tr key={index}>
                      <td>{line.description}</td>
                      <td>{line.quantity}</td>
                      <td>{line.unit}</td>
                      <td>{formatMoney(Number(line.unitPrice), selectedPo.currency)}</td>
                      <td>{line.taxRate}%</td>
                      <td>{formatMoney(Number(line.amount), selectedPo.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    )
  }

  return (
    <section className="rfq-panel" aria-labelledby="po-panel-title">
      <div className="list-toolbar rfq-toolbar">
        <div>
          <h2 id="po-panel-title">Purchase orders</h2>
          <p>{role === 'buyer' ? 'Purchase orders issued from your awarded RFQs.' : 'Purchase orders issued to your organisation.'}</p>
        </div>
        <button
          type="button"
          className="button button-secondary"
          disabled={loading}
          onClick={() => void loadPos(1)}
        >
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <section className="workspace-panel rfq-list-panel">
        {loading ? (
          <div className="workspace-loading" aria-live="polite">Loading purchase orders…</div>
        ) : pos.length ? (
          <>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>PO Number</th>
                    <th>{role === 'buyer' ? 'Supplier ID' : 'Buyer ID'}</th>
                    <th>Status</th>
                    <th>Total</th>
                    <th>Required By</th>
                    <th>Issued At</th>
                  </tr>
                </thead>
                <tbody>
                  {pos.map((po) => (
                    <tr
                      key={po.id}
                      style={{ cursor: 'pointer' }}
                      onClick={() => setSelectedPo(po)}
                    >
                      <td><strong>{po.poNumber}</strong></td>
                      <td>{role === 'buyer' ? po.supplierOrgId : po.organisationId}</td>
                      <td><span className={`rfq-status status-${po.status.toLowerCase()}`}>{po.status}</span></td>
                      <td>{formatMoney(Number(po.total), po.currency)}</td>
                      <td>{formatDate(po.requiredBy)}</td>
                      <td>{formatDate(po.issuedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {hasMore && (
              <div className="load-more-row">
                <button
                  type="button"
                  className="quiet-button"
                  onClick={() => void loadPos(page + 1, true)}
                >
                  Load more
                </button>
              </div>
            )}
          </>
        ) : (
          <div className="panel-empty">
            <h3>No purchase orders yet</h3>
            <p>{role === 'buyer' ? 'Award an RFQ to generate purchase orders.' : 'Purchase orders will appear here when a buyer awards your proposal.'}</p>
          </div>
        )}
      </section>
    </section>
  )
}
