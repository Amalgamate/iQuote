import { useCallback, useEffect, useState } from 'react'
import { apiRequest, downloadAuthenticatedFile, formatMoney } from './api'

type PurchaseOrder = {
  id: string
  organisationId: string
  supplierOrgId: string
  rfqId: string | null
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
  receivedAt: string | null
  fulfilledAt: string | null
  cancelledAt: string | null
  deliveries?: PODelivery[]
  disputes?: MarketplaceDispute[]
}

type MarketplaceAttachment = {
  id: string
  originalFilename: string
  mimeType: string
  sizeBytes: number
  uploaderName: string
  createdAt: string
}

type PODelivery = {
  id: string
  status: string
  dispatchedAt: string | null
  deliveredAt: string | null
  deliveryNotes: string | null
  trackingRef: string | null
  confirmedBy: string | null
  confirmedAt: string | null
  createdAt: string
  attachments?: MarketplaceAttachment[]
}
type MarketplaceDisputeMessage = {
  id: string
  authorName: string
  authorRole: string
  body: string
  createdAt: string
}
type MarketplaceDispute = {
  id: string
  type: string
  description: string
  status: string
  createdAt: string
  resolvedAt: string | null
  messages: MarketplaceDisputeMessage[]
  attachments: MarketplaceAttachment[]
}
type PlatformFeeDisclosure = { feePercent: number; feeAmount: number; currency: string; status: string }

type POLineItem = {
  description: string
  quantity: string
  unit: string
  unitPrice: string
  taxRate: string
  amount: string
}

type Props = {
  role: 'BUYER' | 'SUPPLIER' | 'BOTH'
}

function formatDate(value: string | null) {
  if (!value) return '—'
  return new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium' }).format(new Date(value))
}

function fileToBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : ''
      const comma = result.indexOf(',')
      if (comma < 0) return reject(new Error('Could not read this file.'))
      resolve(result.slice(comma + 1))
    }
    reader.onerror = () => reject(new Error('Could not read this file.'))
    reader.readAsDataURL(file)
  })
}

export default function PurchaseOrdersPanel({ role }: Props) {
  const [pos, setPos] = useState<PurchaseOrder[]>([])
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [selectedPo, setSelectedPo] = useState<PurchaseOrder | null>(null)
  const [error, setError] = useState('')
  const [actionBusy, setActionBusy] = useState(false)
  const [detailLoading, setDetailLoading] = useState(false)
  const [notice, setNotice] = useState('')
  const [viewerOrganisationId, setViewerOrganisationId] = useState('')
  const [trackingRef, setTrackingRef] = useState('')
  const [deliveryNotes, setDeliveryNotes] = useState('')
  const [platformFee, setPlatformFee] = useState<PlatformFeeDisclosure | null>(null)
  const [feeLoading, setFeeLoading] = useState(false)
  const [disputeFormOpen, setDisputeFormOpen] = useState(false)
  const [disputeType, setDisputeType] = useState('DELIVERY_NOT_RECEIVED')
  const [disputeDescription, setDisputeDescription] = useState('')
  const [disputeMessages, setDisputeMessages] = useState<Record<string, string>>({})

  const loadPos = useCallback(async (pageNum: number, append = false) => {
    setError('')
    if (!append) setLoading(true)
    try {
      const response = await apiRequest<{ purchaseOrders: PurchaseOrder[]; hasMore: boolean; viewerOrganisationId: string }>(
        `/api/purchase-orders?page=${pageNum}&limit=25`,
      )
      setPos((current) => append ? [...current, ...response.purchaseOrders] : response.purchaseOrders)
      setViewerOrganisationId(response.viewerOrganisationId)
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
      setPos((current) => current.map((item) => item.id === po.id
        ? { ...response.purchaseOrder, deliveries: item.deliveries }
        : item))
      setSelectedPo((current) => current?.id === po.id
        ? { ...response.purchaseOrder, deliveries: current.deliveries, disputes: current.disputes }
        : current)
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

  const isBuyer = (po: PurchaseOrder) =>
    po.organisationId === viewerOrganisationId && role !== 'SUPPLIER'
  const isSupplier = (po: PurchaseOrder) =>
    po.supplierOrgId === viewerOrganisationId && role !== 'BUYER'

  useEffect(() => {
    if (!selectedPo || !selectedPo.rfqId || selectedPo.organisationId !== viewerOrganisationId || role === 'SUPPLIER') {
      setPlatformFee(null)
      return
    }
    let active = true
    setFeeLoading(true)
    apiRequest<{ fee: PlatformFeeDisclosure | null }>(`/api/marketplace/rfqs/${encodeURIComponent(selectedPo.rfqId)}/purchase-orders/${encodeURIComponent(selectedPo.id)}/fee`)
      .then((response) => { if (active) setPlatformFee(response.fee) })
      .catch((requestError) => { if (active) setError(requestError instanceof Error ? requestError.message : 'Could not load the platform fee.') })
      .finally(() => { if (active) setFeeLoading(false) })
    return () => { active = false }
  }, [selectedPo?.id, selectedPo?.rfqId, selectedPo?.organisationId, viewerOrganisationId, role])

  const refreshSelectedPo = async (po: PurchaseOrder, path: string, body?: object) => {
    setActionBusy(true)
    setError('')
    try {
      const response = await apiRequest<{ purchaseOrder: PurchaseOrder; invoiceDraftCreated?: boolean }>(
        `/api/purchase-orders/${encodeURIComponent(po.id)}/${path}`,
        { method: 'POST', ...(body ? { body: JSON.stringify(body) } : {}) },
      )
      setSelectedPo(response.purchaseOrder)
      setPos((current) => current.map((item) => item.id === po.id ? response.purchaseOrder : item))
      setTrackingRef('')
      setDeliveryNotes('')
      setNotice(response.invoiceDraftCreated
        ? 'Receipt confirmed. A draft invoice is ready for the supplier to review and issue.'
        : '')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not update delivery tracking.')
    } finally {
      setActionBusy(false)
    }
  }

  const addDelivery = async (po: PurchaseOrder) => {
    await refreshSelectedPo(po, 'deliveries')
  }

  const dispatchDelivery = async (po: PurchaseOrder, deliveryId: string) => {
    await refreshSelectedPo(po, `deliveries/${encodeURIComponent(deliveryId)}/dispatch`, {
      trackingRef,
      deliveryNotes,
    })
  }

  const confirmDelivery = async (po: PurchaseOrder, deliveryId: string, status: 'DELIVERED' | 'PARTIAL') => {
    await refreshSelectedPo(po, `deliveries/${encodeURIComponent(deliveryId)}/confirm`, { status })
  }

  const openPurchaseOrder = async (po: PurchaseOrder) => {
    setSelectedPo(po)
    setError('')
    setNotice('')
    setDisputeFormOpen(false)
    setDisputeDescription('')
    setDisputeMessages({})
    setDetailLoading(true)
    try {
      const response = await apiRequest<{ purchaseOrder: PurchaseOrder }>(`/api/purchase-orders/${encodeURIComponent(po.id)}`)
      setSelectedPo(response.purchaseOrder)
      setPos((current) => current.map((item) => item.id === po.id ? response.purchaseOrder : item))
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not load purchase order details.')
    } finally {
      setDetailLoading(false)
    }
  }

  const refreshPurchaseOrder = async (po: PurchaseOrder) => {
    const response = await apiRequest<{ purchaseOrder: PurchaseOrder }>(`/api/purchase-orders/${encodeURIComponent(po.id)}`)
    setSelectedPo(response.purchaseOrder)
    setPos((current) => current.map((item) => item.id === po.id ? response.purchaseOrder : item))
  }

  const uploadAttachment = async (path: string, file: File, po: PurchaseOrder) => {
    if (file.size > 6 * 1024 * 1024) {
      setError('Marketplace attachments are limited to 6 MB.')
      return
    }
    setActionBusy(true)
    setError('')
    setNotice('')
    try {
      const contentBase64 = await fileToBase64(file)
      await apiRequest(path, {
        method: 'POST',
        body: JSON.stringify({ filename: file.name, mimeType: file.type, contentBase64 }),
      })
      await refreshPurchaseOrder(po)
      setNotice('Evidence uploaded.')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not upload this file.')
    } finally {
      setActionBusy(false)
    }
  }

  const createDispute = async (po: PurchaseOrder) => {
    setActionBusy(true)
    setError('')
    setNotice('')
    try {
      await apiRequest(`/api/purchase-orders/${encodeURIComponent(po.id)}/disputes`, {
        method: 'POST',
        body: JSON.stringify({ type: disputeType, description: disputeDescription }),
      })
      await refreshPurchaseOrder(po)
      setDisputeDescription('')
      setDisputeFormOpen(false)
      setNotice('Dispute opened. Both parties can add updates and evidence here.')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not open this dispute.')
    } finally {
      setActionBusy(false)
    }
  }

  const sendDisputeMessage = async (po: PurchaseOrder, dispute: MarketplaceDispute) => {
    const body = disputeMessages[dispute.id]?.trim()
    if (!body) return
    setActionBusy(true)
    setError('')
    setNotice('')
    try {
      await apiRequest(`/api/marketplace/disputes/${encodeURIComponent(dispute.id)}/messages`, {
        method: 'POST',
        body: JSON.stringify({ body }),
      })
      await refreshPurchaseOrder(po)
      setDisputeMessages((current) => ({ ...current, [dispute.id]: '' }))
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not send this dispute update.')
    } finally {
      setActionBusy(false)
    }
  }

  const downloadAttachment = async (path: string, attachment: MarketplaceAttachment) => {
    try {
      await downloadAuthenticatedFile(path, attachment.originalFilename)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not download this file.')
    }
  }

  if (selectedPo) {
    const lines = lineItemsArray(selectedPo)
    const deliveries = selectedPo.deliveries ?? []
    const disputes = selectedPo.disputes ?? []
    const buyerSide = isBuyer(selectedPo)
    const supplierSide = isSupplier(selectedPo)
    const canDispatch = supplierSide
      && selectedPo.status === 'FULFILLED'
    const hasOpenDelivery = deliveries.some((delivery) => delivery.status === 'PENDING' || delivery.status === 'DISPATCHED')
    const hasConfirmedDelivery = deliveries.some((delivery) => delivery.status === 'DELIVERED')
    const canAddDelivery = supplierSide
      && selectedPo.status === 'FULFILLED'
      && !hasOpenDelivery
      && !hasConfirmedDelivery
    return (
      <section className="workspace-panel rfq-detail-panel" aria-labelledby="po-detail-title">
        <div className="list-toolbar">
          <div>
            <h3 id="po-detail-title">{selectedPo.poNumber}</h3>
            <p>{buyerSide ? `Supplier: ${selectedPo.supplierOrgId}` : `Buyer: ${selectedPo.organisationId}`}</p>
          </div>
          <span className={`rfq-status status-${selectedPo.status.toLowerCase()}`}>{selectedPo.status}</span>
        </div>
        <div className="rfq-detail-actions">
          <button
            type="button"
            className="button button-secondary"
            onClick={() => { setSelectedPo(null); setNotice('') }}
          >
            All purchase orders
          </button>
          {buyerSide && (selectedPo.status === 'ISSUED' || selectedPo.status === 'ACCEPTED') && (
            <button
              type="button"
              className="quiet-button danger-button"
              disabled={actionBusy}
              onClick={() => void doAction(selectedPo, 'cancel')}
            >
              {actionBusy ? 'Cancelling…' : 'Cancel PO'}
            </button>
          )}
          {supplierSide && selectedPo.status === 'ISSUED' && (
            <button
              type="button"
              className="button button-primary"
              disabled={actionBusy}
              onClick={() => void doAction(selectedPo, 'acknowledge')}
            >
              {actionBusy ? 'Accepting…' : 'Accept PO'}
            </button>
          )}
          {supplierSide && selectedPo.status === 'ACCEPTED' && (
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
        {notice && <p className="rfq-success" role="status">{notice}</p>}
        {detailLoading && <div className="workspace-loading" aria-live="polite">Loading delivery and dispute records…</div>}
        {supplierSide && selectedPo.status === 'ACKNOWLEDGED' && (
          <p className="rfq-success" role="status">Receipt is confirmed. Your draft invoice is available in Finance to review and issue.</p>
        )}
        <dl className="rfq-detail-facts">
          <div><dt>Status</dt><dd>{selectedPo.status}</dd></div>
          <div><dt>Issued</dt><dd>{formatDate(selectedPo.issuedAt)}</dd></div>
          <div><dt>Required by</dt><dd>{formatDate(selectedPo.requiredBy)}</dd></div>
          <div><dt>Supplier accepted</dt><dd>{formatDate(selectedPo.acknowledgedAt)}</dd></div>
          <div><dt>Buyer received</dt><dd>{formatDate(selectedPo.receivedAt)}</dd></div>
          <div><dt>Fulfilled</dt><dd>{formatDate(selectedPo.fulfilledAt)}</dd></div>
          <div><dt>Cancelled</dt><dd>{formatDate(selectedPo.cancelledAt)}</dd></div>
          <div><dt>Total</dt><dd>{formatMoney(Number(selectedPo.total), selectedPo.currency)}</dd></div>
        </dl>
        {buyerSide && feeLoading && <p className="platform-fee-note">Loading platform fee…</p>}
        {buyerSide && platformFee && platformFee.feePercent > 0 && platformFee.status !== 'WAIVED' && (
          <div className="platform-fee-note" role="note">
            <strong>Platform service fee: {formatMoney(platformFee.feeAmount, platformFee.currency)} ({(platformFee.feePercent * 100).toLocaleString('en-KE')}%)</strong>
            <span>iQuote charges this service fee to the buyer on awarded orders. It is not deducted from supplier payments; invoicing is handled separately.</span>
          </div>
        )}
        {selectedPo.notes && (
          <div className="rfq-detail-description">
            <h4>Notes</h4>
            <p>{selectedPo.notes}</p>
          </div>
        )}
        <section className="po-deliveries" aria-labelledby="po-deliveries-title">
          <div className="rfq-lines-heading">
            <div>
              <h4 id="po-deliveries-title">Delivery tracking</h4>
              <p>Each shipment is tracked separately. Confirm partial receipts before recording the next one.</p>
            </div>
            {canAddDelivery && (
              <button
                type="button"
                className="button button-secondary"
                disabled={actionBusy}
                onClick={() => void addDelivery(selectedPo)}
              >
                Add delivery
              </button>
            )}
          </div>
          {deliveries.length === 0 ? (
            <p className="po-delivery-empty">
              {supplierSide ? 'No delivery has been recorded yet.' : 'The supplier has not recorded a delivery yet.'}
            </p>
          ) : (
            <div className="po-delivery-list">
              {deliveries.map((delivery, index) => (
                <article className="po-delivery-entry" key={delivery.id}>
                  <div className="po-delivery-heading">
                    <strong>Delivery {index + 1}</strong>
                    <span className={`rfq-status status-${delivery.status.toLowerCase()}`}>{delivery.status}</span>
                  </div>
                  <dl className="po-delivery-facts">
                    <div><dt>Tracking reference</dt><dd>{delivery.trackingRef || 'Not provided'}</dd></div>
                    <div><dt>Dispatched</dt><dd>{formatDate(delivery.dispatchedAt)}</dd></div>
                    <div><dt>Confirmed</dt><dd>{formatDate(delivery.confirmedAt)}</dd></div>
                    {delivery.confirmedBy && <div><dt>Confirmed by</dt><dd>{delivery.confirmedBy}</dd></div>}
                  </dl>
                  {delivery.deliveryNotes && <p className="po-delivery-notes">{delivery.deliveryNotes}</p>}
                  {!!delivery.attachments?.length && (
                    <div className="po-attachment-list" aria-label="Delivery evidence">
                      {delivery.attachments.map((attachment) => (
                        <button
                          key={attachment.id}
                          type="button"
                          className="dashboard-text-link"
                          onClick={() => void downloadAttachment(
                            `/api/purchase-orders/${encodeURIComponent(selectedPo.id)}/deliveries/${encodeURIComponent(delivery.id)}/attachments/${encodeURIComponent(attachment.id)}`,
                            attachment,
                          )}
                        >
                          {attachment.originalFilename} · {formatDate(attachment.createdAt)}
                        </button>
                      ))}
                    </div>
                  )}
                  {supplierSide && delivery.status === 'PENDING' && !canDispatch && (
                    <p className="po-delivery-empty">Accept and mark the PO fulfilled before dispatching this delivery.</p>
                  )}
                  {supplierSide && selectedPo.status !== 'CANCELLED' && selectedPo.status !== 'ACKNOWLEDGED' && (delivery.status === 'PENDING' || delivery.status === 'DISPATCHED') && (
                    <label className="button button-secondary po-evidence-upload">
                      {actionBusy ? 'Uploading…' : 'Add delivery evidence'}
                      <input
                        type="file"
                        accept="application/pdf,image/png,image/jpeg,image/webp"
                        disabled={actionBusy}
                        hidden
                        onChange={(event) => {
                          const file = event.currentTarget.files?.[0]
                          event.currentTarget.value = ''
                          if (file) void uploadAttachment(
                            `/api/purchase-orders/${encodeURIComponent(selectedPo.id)}/deliveries/${encodeURIComponent(delivery.id)}/attachments`,
                            file,
                            selectedPo,
                          )
                        }}
                      />
                    </label>
                  )}
                  {canDispatch && delivery.status === 'PENDING' && (
                    <div className="po-delivery-form">
                      <label className="field-label">
                        Tracking reference
                        <input
                          className="input-control"
                          maxLength={200}
                          value={trackingRef}
                          onChange={(event) => setTrackingRef(event.target.value)}
                        />
                      </label>
                      <label className="field-label">
                        Delivery notes (include items and quantities for partial shipments)
                        <textarea
                          className="input-control"
                          maxLength={2000}
                          rows={3}
                          value={deliveryNotes}
                          onChange={(event) => setDeliveryNotes(event.target.value)}
                        />
                      </label>
                      <button
                        type="button"
                        className="button button-primary"
                        disabled={actionBusy}
                        onClick={() => void dispatchDelivery(selectedPo, delivery.id)}
                      >
                        {actionBusy ? 'Updating…' : 'Mark dispatched'}
                      </button>
                    </div>
                  )}
                  {buyerSide && selectedPo.status !== 'CANCELLED' && delivery.status === 'DISPATCHED' && (
                    <div className="rfq-detail-actions">
                      <button
                        type="button"
                        className="button button-primary"
                        disabled={actionBusy}
                        onClick={() => void confirmDelivery(selectedPo, delivery.id, 'DELIVERED')}
                      >
                        Confirm delivered
                      </button>
                      <button
                        type="button"
                        className="button button-secondary"
                        disabled={actionBusy}
                        onClick={() => void confirmDelivery(selectedPo, delivery.id, 'PARTIAL')}
                      >
                        Confirm partial
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
        <section className="po-disputes" aria-labelledby="po-disputes-title">
          <div className="rfq-lines-heading">
            <div>
              <h4 id="po-disputes-title">Disputes and updates</h4>
              <p>Keep delivery concerns and supporting evidence with this purchase order.</p>
            </div>
            {!disputeFormOpen && selectedPo.status !== 'CANCELLED' && (
              <button type="button" className="button button-secondary" disabled={actionBusy} onClick={() => setDisputeFormOpen(true)}>
                Raise a dispute
              </button>
            )}
          </div>
          {disputeFormOpen && (
            <div className="po-dispute-form">
              <label className="field-label">
                Issue type
                <select className="input-control" value={disputeType} onChange={(event) => setDisputeType(event.target.value)}>
                  <option value="DELIVERY_NOT_RECEIVED">Delivery not received</option>
                  <option value="ITEMS_INCORRECT">Items are incorrect</option>
                  <option value="PARTIAL_DELIVERY">Partial delivery</option>
                  <option value="OTHER">Other</option>
                </select>
              </label>
              <label className="field-label">
                Describe the issue
                <textarea className="input-control" minLength={10} maxLength={5000} rows={4} value={disputeDescription} onChange={(event) => setDisputeDescription(event.target.value)} />
              </label>
              <div className="rfq-detail-actions">
                <button type="button" className="button button-primary" disabled={actionBusy || disputeDescription.trim().length < 10} onClick={() => void createDispute(selectedPo)}>
                  {actionBusy ? 'Opening…' : 'Open dispute'}
                </button>
                <button type="button" className="quiet-button" disabled={actionBusy} onClick={() => setDisputeFormOpen(false)}>Cancel</button>
              </div>
            </div>
          )}
          {!disputes.length ? (
            <p className="po-delivery-empty">No disputes have been raised for this purchase order.</p>
          ) : (
            <div className="po-dispute-list">
              {disputes.map((dispute) => (
                <article className="po-dispute-entry" key={dispute.id}>
                  <div className="po-delivery-heading">
                    <strong>{dispute.type.replaceAll('_', ' ')}</strong>
                    <span className={`rfq-status status-${dispute.status.toLowerCase()}`}>{dispute.status.replaceAll('_', ' ')}</span>
                  </div>
                  <p className="po-delivery-notes">{dispute.description}</p>
                  <div className="po-dispute-messages">
                    {dispute.messages.map((message) => (
                      <div className="po-dispute-message" key={message.id}>
                        <div><strong>{message.authorName}</strong><span>{message.authorRole} · {formatDate(message.createdAt)}</span></div>
                        <p>{message.body}</p>
                      </div>
                    ))}
                  </div>
                  {!!dispute.attachments.length && (
                    <div className="po-attachment-list" aria-label="Dispute evidence">
                      {dispute.attachments.map((attachment) => (
                        <button
                          key={attachment.id}
                          type="button"
                          className="dashboard-text-link"
                          onClick={() => void downloadAttachment(
                            `/api/marketplace/disputes/${encodeURIComponent(dispute.id)}/attachments/${encodeURIComponent(attachment.id)}`,
                            attachment,
                          )}
                        >
                          {attachment.originalFilename} · {formatDate(attachment.createdAt)}
                        </button>
                      ))}
                    </div>
                  )}
                  {dispute.status !== 'RESOLVED' && (
                    <>
                      <label className="field-label">
                        Add an update
                        <textarea
                          className="input-control"
                          rows={3}
                          maxLength={5000}
                          value={disputeMessages[dispute.id] ?? ''}
                          onChange={(event) => setDisputeMessages((current) => ({ ...current, [dispute.id]: event.target.value }))}
                        />
                      </label>
                      <div className="rfq-detail-actions">
                        <button type="button" className="button button-secondary" disabled={actionBusy || !(disputeMessages[dispute.id] ?? '').trim()} onClick={() => void sendDisputeMessage(selectedPo, dispute)}>
                          {actionBusy ? 'Sending…' : 'Send update'}
                        </button>
                        <label className="button button-secondary po-evidence-upload">
                          {actionBusy ? 'Uploading…' : 'Attach evidence'}
                          <input
                            type="file"
                            accept="application/pdf,image/png,image/jpeg,image/webp"
                            disabled={actionBusy}
                            hidden
                            onChange={(event) => {
                              const file = event.currentTarget.files?.[0]
                              event.currentTarget.value = ''
                              if (file) void uploadAttachment(`/api/marketplace/disputes/${encodeURIComponent(dispute.id)}/attachments`, file, selectedPo)
                            }}
                          />
                        </label>
                      </div>
                    </>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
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
          <p>{role === 'BUYER' ? 'Purchase orders issued from your awarded RFQs.' : role === 'SUPPLIER' ? 'Purchase orders issued to your organisation.' : 'Purchase orders for your buyers and suppliers.'}</p>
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
                    <th>Other organisation</th>
                    <th>Status</th>
                    <th>Delivery</th>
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
                      onClick={() => void openPurchaseOrder(po)}
                    >
                      <td><strong>{po.poNumber}</strong></td>
                      <td>{po.organisationId === viewerOrganisationId ? po.supplierOrgId : po.organisationId}</td>
                      <td><span className={`rfq-status status-${po.status.toLowerCase()}`}>{po.status}</span></td>
                      <td>
                        {po.deliveries?.length
                          ? <span className={`rfq-status status-${po.deliveries[po.deliveries.length - 1].status.toLowerCase()}`}>{po.deliveries[po.deliveries.length - 1].status}</span>
                          : 'Not started'}
                      </td>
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
            <p>{role === 'BUYER' ? 'Award an RFQ to generate purchase orders.' : role === 'SUPPLIER' ? 'Purchase orders will appear here when a buyer awards your proposal.' : 'Purchase orders will appear here as your organisation buys and supplies.'}</p>
          </div>
        )}
      </section>
    </section>
  )
}
