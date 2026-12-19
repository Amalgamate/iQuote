import { useEffect, useRef, useState, type FormEvent } from 'react'
import { apiRequest, formatMoney } from './api'
import { ReceiptPdfDownloadLink } from './ReceiptPdf'
import { receiptDeliveryLabel } from './receiptStatus'

type Delivery = {
  id: string
  recipientEmail: string
  recipientName: string | null
  status: string
  errorMessage: string | null
  attachedPdf: boolean
  pdfBytes: number | null
  attachmentError: string | null
  sentAt: string | null
  createdAt: string
}

type Receipt = {
  id: string
  receiptNumber: string
  invoiceId: string
  invoiceNumber: string
  customer: { id: string; name: string; email: string | null; phone: string | null }
  amount: number
  refunded: number
  currency: string
  method: string
  reference: string | null
  isDeposit: boolean
  paymentDate: string
  deliveries: Delivery[]
}

type ReceiptsResponse = { receipts: Receipt[]; totalCount: number; hasMore: boolean }
type SendResponse = { delivery: { attachedPdf: boolean; pdfBytes: number | null; attachmentError: string | null } }

type Business = {
  name: string
  email?: string | null
  phone?: string | null
  country?: string | null
  documentDesign?: { design?: { email?: { attachPdf?: boolean } } } | null
}

const methodNames: Record<string, string> = {
  CASH: 'Cash',
  BANK_TRANSFER: 'Bank Transfer',
  MOBILE_MONEY: 'Mobile Money',
  CARD: 'Card',
  OTHER: 'Other',
}

const PAGE_SIZE = 50

function formatDate(date: string | null | undefined): string {
  if (!date) return '—'
  try { return new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium' }).format(new Date(date)) } catch { return '—' }
}

/**
 * The Receipts page: every payment receipt in the workspace in one place, newest first.
 *
 * A receipt is created the moment a payment is recorded, so each one appears here straight away,
 * whether or not it has been emailed. From here a receipt can be downloaded as a PDF or emailed
 * (and re-emailed) to the customer, with the outcome of each send shown on the row.
 */
export default function ReceiptsPanel({ business, canManageFinancials, onOpenInvoices }: { business: Business; canManageFinancials: boolean; onOpenInvoices: () => void }) {
  const [receipts, setReceipts] = useState<Receipt[]>([])
  const [totalCount, setTotalCount] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [limit, setLimit] = useState(PAGE_SIZE)
  const [search, setSearch] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const [target, setTarget] = useState<Receipt | null>(null)
  const [email, setEmail] = useState('')
  const [attachPdf, setAttachPdf] = useState(business.documentDesign?.design?.email?.attachPdf ?? true)
  const [sending, setSending] = useState(false)
  const [formError, setFormError] = useState('')
  const formRef = useRef<HTMLFormElement | null>(null)

  useEffect(() => {
    let active = true
    const timer = window.setTimeout(() => {
      setLoading(true)
      setError('')
      void apiRequest<ReceiptsResponse>(`/api/receipts?limit=${limit}${search.trim() ? `&search=${encodeURIComponent(search.trim())}` : ''}`)
        .then((response) => {
          if (!active) return
          setReceipts(response.receipts)
          setTotalCount(response.totalCount)
          setHasMore(response.hasMore)
        })
        .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : 'Unable to load receipts.') })
        .finally(() => { if (active) setLoading(false) })
    }, search ? 300 : 0)
    return () => { active = false; window.clearTimeout(timer) }
  }, [limit, search, reloadKey])

  useEffect(() => {
    if (target) formRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [target])

  const openSend = (receipt: Receipt) => {
    setTarget(receipt)
    setEmail(receipt.deliveries[0]?.recipientEmail ?? receipt.customer.email ?? '')
    setFormError('')
    setNotice('')
  }

  const send = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!target) return
    setSending(true)
    setFormError('')
    try {
      const response = await apiRequest<SendResponse>(`/api/payments/${encodeURIComponent(target.id)}/send-receipt`, {
        method: 'POST',
        body: JSON.stringify({ recipientEmail: email, attachPdf }),
      })
      const { delivery } = response
      setNotice(`Receipt ${target.receiptNumber} emailed to ${email}.${delivery.attachedPdf ? ` PDF attached (${Math.max(1, Math.ceil((delivery.pdfBytes ?? 0) / 1024))} KB).` : delivery.attachmentError ? ` Sent without PDF: ${delivery.attachmentError}` : ' No PDF attached.'}`)
      setTarget(null)
      setEmail('')
    } catch (cause) {
      // Shown beside the form, not at the top of the page where it would be out of sight.
      setFormError(cause instanceof Error ? cause.message : 'Unable to send the receipt.')
    } finally {
      setSending(false)
      setReloadKey((key) => key + 1)
    }
  }

  return (
    <section className="workspace-content sales-document-page">
      <div className="list-toolbar">
        <div>
          <p className="workspace-eyebrow">Sales documents</p>
          <h2>Receipts</h2>
          <p>A receipt is issued every time a payment is recorded against an invoice. Download it as a PDF or email it to the customer.</p>
        </div>
        <button className="button button-secondary" type="button" onClick={onOpenInvoices}>Open invoices</button>
      </div>

      {error && <div className="workspace-alert" role="alert"><span>{error}</span><button type="button" onClick={() => setError('')} aria-label="Dismiss">×</button></div>}
      {notice && <div className="workspace-alert workspace-alert-success" role="status"><span>{notice}</span><button type="button" onClick={() => setNotice('')} aria-label="Dismiss">×</button></div>}

      <div className="filter-row">
        <input className="input-control filter-control" type="search" placeholder="Search receipt, invoice, customer or reference" value={search} onChange={(event) => { setSearch(event.target.value); setLimit(PAGE_SIZE) }} aria-label="Search receipts" />
      </div>

      {target && canManageFinancials && (
        <form ref={formRef} className="cost-add-form refund-form" onSubmit={(event) => void send(event)}>
          <div className="span-two"><strong>Email receipt {target.receiptNumber}</strong><p>Sent to the address below for invoice {target.invoiceNumber}.</p></div>
          <label className="field-label span-two">Recipient email<input className="input-control" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="customer@example.com" /></label>
          <label className="span-two"><input type="checkbox" checked={attachPdf} onChange={(event) => setAttachPdf(event.target.checked)} /> Attach a PDF receipt. The email is sent without it if the PDF cannot be prepared.</label>
          {formError && <p className="form-error span-two" role="alert">{formError}</p>}
          <div className="table-action-group span-two">
            <button className="button button-secondary" type="button" onClick={() => setTarget(null)}>Cancel</button>
            <button className="button button-primary" type="submit" disabled={sending}>{sending ? 'Sending…' : 'Send receipt'}</button>
          </div>
        </form>
      )}

      <section className="workspace-panel">
        {loading && receipts.length === 0 ? (
          <div className="panel-empty"><p>Loading receipts…</p></div>
        ) : receipts.length > 0 ? (
          <>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr><th>Receipt</th><th>Date</th><th>Customer</th><th>Invoice</th><th>Method</th><th>Amount</th><th>Email</th><th /></tr>
                </thead>
                <tbody>
                  {receipts.map((receipt) => {
                    const latest = receipt.deliveries[0]
                    const label = latest ? receiptDeliveryLabel(latest.status) : null
                    return (
                      <tr key={receipt.id}>
                        <td><strong>{receipt.receiptNumber}</strong>{receipt.isDeposit && <span className="deposit-badge" title="This payment was marked as a deposit">Deposit</span>}</td>
                        <td>{formatDate(receipt.paymentDate)}</td>
                        <td>{receipt.customer.name}</td>
                        <td>{receipt.invoiceNumber}</td>
                        <td>{methodNames[receipt.method] ?? receipt.method}{receipt.reference ? <small> · {receipt.reference}</small> : null}</td>
                        <td>{formatMoney(receipt.amount, receipt.currency)}{receipt.refunded > 0 && <small> · {formatMoney(receipt.refunded, receipt.currency)} refunded</small>}</td>
                        <td>
                          {latest && label ? (
                            <small className={`delivery-status delivery-${latest.status.toLowerCase()}`}>
                              {label.text} · {latest.recipientEmail}{latest.sentAt ? ` · ${formatDate(latest.sentAt)}` : ''}
                              {latest.errorMessage && <span className="delivery-error"> — {latest.errorMessage}</span>}
                              {latest.attachedPdf && <span> · PDF attached</span>}
                              {!latest.attachedPdf && latest.attachmentError && <span> · Sent without PDF: {latest.attachmentError}</span>}
                            </small>
                          ) : <small>Not emailed yet</small>}
                        </td>
                        <td>
                          <div className="table-action-group">
                            <ReceiptPdfDownloadLink receipt={{ paymentId: receipt.id, receiptNumber: receipt.receiptNumber, invoiceNumber: receipt.invoiceNumber, customerName: receipt.customer.name, business, amount: receipt.amount, currency: receipt.currency, method: methodNames[receipt.method] ?? receipt.method, reference: receipt.reference, paymentDate: receipt.paymentDate }} />
                            {canManageFinancials && <button className="quiet-button" type="button" onClick={() => openSend(receipt)}>{latest ? 'Resend' : 'Send'}</button>}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <div className="panel-footer">
              <small>Showing {receipts.length} of {totalCount} receipt{totalCount === 1 ? '' : 's'}</small>
              {hasMore && <button className="quiet-button" type="button" disabled={loading} onClick={() => setLimit((current) => current + PAGE_SIZE)}>{loading ? 'Loading…' : 'Show more'}</button>}
            </div>
          </>
        ) : (
          <div className="panel-empty">
            <h3>{search.trim() ? 'No receipts match your search' : 'No receipts yet'}</h3>
            <p>{search.trim() ? 'Try a receipt number, invoice number, customer name or payment reference.' : 'A receipt appears here as soon as you record a payment on an invoice.'}</p>
            {!search.trim() && <button className="button button-primary" type="button" onClick={onOpenInvoices}>Open invoices</button>}
          </div>
        )}
      </section>
    </section>
  )
}
