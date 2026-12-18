import { assetUrl, formatMoney } from './api'
import { describeExchangeRate, taxLabelForCountry } from './pdf/format'

export type QuoteLine = {
  id?: string
  description: string
  quantity: number
  unit: string
  unitPrice: number
  baseUnitPrice?: number | null
  /** Base-currency price this line was converted from (null/undefined when not converted). */
  fxSourceUnitPrice?: number | null
  taxRate: number | null
}

export type QuoteDocumentData = {
  documentNumber: string
  createdAt?: string
  status?: string
  currency: string
  /** Base currency the quote was converted from, e.g. 'KES' for a quote in ZAR. */
  baseCurrency?: string | null
  /** Base units per 1 quote unit: 1 ZAR = 7.12 KES is stored as 7.12. */
  exchangeRate?: number | null
  exchangeRateAsOf?: string | null
  exchangeRateSource?: string | null
  fxMarginPercent?: number | null
  /** Server-rendered "1 ZAR = 7.12 KES, 18 Dec 2026" line; computed locally when absent. */
  fxLine?: string | null
  validUntil?: string | null
  notes?: string | null
  terms?: string | null
  /** Payment details for this quote (copied from Settings when drafted, editable per quote). */
  paymentInstructions?: string | null
  subtotal: number
  taxTotal: number
  total: number
  lines: QuoteLine[]
  customer: { id?: string; name: string; email?: string | null; phone?: string | null }
  organisation: {
    name: string
    email?: string | null
    phone?: string | null
    country?: string | null
    website?: string | null
    logoUrl?: string | null
    logoWidth?: number | null
    logoHeight?: number | null
    paymentInstructions?: string | null
    brandColor?: string | null
    kraPin?: string | null
    vatNumber?: string | null
    address?: string | null
    documentTemplate?: string | null
  }
}

function dateLabel(value?: string | null) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium' }).format(date)
}

function cleanUrl(url?: string | null) {
  if (!url) return null
  return url.replace(/^https?:\/\//, '').replace(/\/$/, '')
}

export default function QuoteDocument({ quote }: { quote: QuoteDocumentData }) {
  // Older quotes carry no payment details of their own: show the business's Settings value.
  const paymentDetails = quote.paymentInstructions ?? quote.organisation.paymentInstructions
  const hasFooterDetails = quote.organisation.email || quote.organisation.phone || quote.organisation.country || quote.organisation.website || paymentDetails
  const taxIds = [
    quote.organisation.kraPin && `${taxLabelForCountry(quote.organisation.country)}: ${quote.organisation.kraPin}`,
    quote.organisation.vatNumber && `VAT No: ${quote.organisation.vatNumber}`,
  ].filter(Boolean) as string[]
  const fxLine = quote.fxLine || describeExchangeRate(quote.baseCurrency ?? '', quote.currency, Number(quote.exchangeRate ?? 0), quote.exchangeRateAsOf)

  // Detect logo aspect ratio
  const logoAspect = (quote.organisation.logoWidth && quote.organisation.logoHeight) 
    ? quote.organisation.logoWidth / quote.organisation.logoHeight 
    : 1
  const logoType = logoAspect > 1.3 ? 'landscape' : 'square'

  return (
    <article className="quote-paper" aria-label={`Quotation ${quote.documentNumber}`}>
      <header className="document-header">
        <div className="document-brand">
          {quote.organisation.logoUrl ? (
            <img src={assetUrl(quote.organisation.logoUrl) ?? undefined} alt={`${quote.organisation.name} logo`} data-logo-type={logoType} />
          ) : (
            <div className="document-logo-placeholder" aria-hidden="true">{quote.organisation.name.slice(0, 1).toUpperCase()}</div>
          )}
          <div className="document-business-details">
            <strong>{quote.organisation.name}</strong>
            <div className="document-business-meta">
              {quote.organisation.email && <span>{quote.organisation.email}</span>}
              {quote.organisation.phone && <span>{quote.organisation.phone}</span>}
              {quote.organisation.country && <span>{quote.organisation.country}</span>}
              {quote.organisation.website && <span>{cleanUrl(quote.organisation.website)}</span>}
            </div>
            {taxIds.length > 0 && <div className="document-business-meta document-business-tax">{taxIds.join(' · ')}</div>}
          </div>
        </div>
        <div className="document-title">
          <p>Quotation</p>
          <strong>{quote.documentNumber}</strong>
          <span>Prepared {dateLabel(quote.createdAt ?? new Date().toISOString())}</span>
          {quote.validUntil && <span>Valid until {dateLabel(quote.validUntil)}</span>}
        </div>
      </header>

      <section className="document-recipient">
        <span>Prepared for</span>
        <strong>{quote.customer.name || 'Customer'}</strong>
        {quote.customer.email && <span>{quote.customer.email}</span>}
        {quote.customer.phone && <span>{quote.customer.phone}</span>}
      </section>

      <table className="document-lines">
        <thead>
          <tr><th>Description</th><th>Qty</th><th>Unit price</th><th>Tax</th><th>Amount</th></tr>
        </thead>
        <tbody>
          {quote.lines.length ? quote.lines.map((line, index) => (
            <tr key={line.id ?? index}>
              <td>{line.description}<small>{line.unit}</small></td>
              <td>{line.quantity}</td>
              <td>{formatMoney(line.unitPrice, quote.currency)}</td>
              <td>{line.taxRate == null ? '—' : `${line.taxRate}%`}</td>
              <td>{formatMoney(line.quantity * line.unitPrice, quote.currency)}</td>
            </tr>
          )) : <tr><td colSpan={5} className="document-empty-line">Line items will appear here.</td></tr>}
        </tbody>
      </table>

      <div className="document-totals">
        <div><span>Subtotal</span><strong>{formatMoney(quote.subtotal, quote.currency)}</strong></div>
        <div><span>Tax</span><strong>{formatMoney(quote.taxTotal, quote.currency)}</strong></div>
        <div className="document-total"><span>Total</span><strong>{formatMoney(quote.total, quote.currency)}</strong></div>
        {fxLine && <p className="document-fx-rate">Converted at {fxLine}</p>}
      </div>

      {(quote.notes || quote.terms || paymentDetails) && (
        <section className="document-notes">
          {quote.notes && <div className="document-note"><strong>Notes</strong><p>{quote.notes}</p></div>}
          {quote.terms && <div className="document-note"><strong>Terms and conditions</strong><p>{quote.terms}</p></div>}
          {paymentDetails && <div className="document-note document-note-payment"><strong>Payment details</strong><p>{paymentDetails}</p></div>}
        </section>
      )}

      <footer className="document-footer">
        <div className="document-footer-main">
          <span>Thank you for your consideration.</span>
          {hasFooterDetails && (
            <div className="document-footer-contacts">
              {quote.organisation.email && <span>{quote.organisation.email}</span>}
              {quote.organisation.phone && <span>{quote.organisation.phone}</span>}
              {quote.organisation.country && <span>{quote.organisation.country}</span>}
              {quote.organisation.website && <span>{cleanUrl(quote.organisation.website)}</span>}
            </div>
          )}
        </div>
        {paymentDetails && (
          <div className="document-footer-payment">
            <strong>Payment details</strong>
            <p>{paymentDetails}</p>
          </div>
        )}
      </footer>
    </article>
  )
}
