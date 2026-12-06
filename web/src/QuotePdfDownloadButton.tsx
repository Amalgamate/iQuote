import { useState } from 'react'
import type { QuoteDocumentData } from './QuoteDocument'
import { downloadAuthenticatedFile, downloadBlobFile, downloadPublicFile } from './api'
import type { TemplateKey } from './pdf/themes'

/**
 * PDF download button that never pulls `@react-pdf/renderer` into the page bundle.
 *
 * The server renders the PDF on both authenticated and public paths. The
 * in-browser renderer exists only as a fallback for deployments that cannot
 * render server-side, and it is >2 MB — so it is imported dynamically, on the
 * click that actually needs it, instead of at module load. Statically importing
 * it (via `./QuotePdf`) was adding that 2 MB to every public page, which is why
 * first paint took half a second and page transitions flashed.
 */
const SERVER_PDF_UNAVAILABLE = 'Server PDF rendering is not available on this deployment.'

async function renderInBrowser(quote: QuoteDocumentData, template?: TemplateKey | string | null) {
  const [{ pdf }, { QuotePdfDocument }] = await Promise.all([
    import('@react-pdf/renderer'),
    import('./pdf/QuotePdfDocument'),
  ])
  return pdf(<QuotePdfDocument quote={quote} template={template} />).toBlob()
}

export default function QuotePdfDownloadButton({
  quote,
  quoteId,
  publicToken,
  className,
  template,
  label = 'Download PDF',
  useServer = true,
}: {
  quote: QuoteDocumentData
  quoteId?: string
  publicToken?: string
  className?: string
  template?: TemplateKey | string | null
  label?: string
  /** Kept for call-site compatibility; the server is always tried first now. */
  useServer?: boolean
}) {
  const [downloading, setDownloading] = useState(false)
  const [error, setError] = useState('')
  const filename = `${quote.documentNumber.replace(/[^a-zA-Z0-9_-]/g, '-') || 'quotation'}.pdf`

  async function download() {
    setDownloading(true)
    setError('')
    try {
      if (useServer && quoteId) {
        try {
          await downloadAuthenticatedFile(`/api/quotes/${encodeURIComponent(quoteId)}/pdf`, filename)
          return
        } catch (cause) {
          if (!(cause instanceof Error) || !cause.message.includes(SERVER_PDF_UNAVAILABLE)) throw cause
        }
      } else if (useServer && publicToken) {
        try {
          await downloadPublicFile(`/api/public/quotes/${encodeURIComponent(publicToken)}/pdf`, filename)
          return
        } catch (cause) {
          if (!(cause instanceof Error) || !cause.message.includes(SERVER_PDF_UNAVAILABLE)) throw cause
        }
      }
      downloadBlobFile(await renderInBrowser(quote, template), filename)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not download the quotation.')
    } finally {
      setDownloading(false)
    }
  }

  return (
    <span className="pdf-download-control">
      <button type="button" className={className} onClick={() => void download()} disabled={downloading}>
        {downloading ? 'Preparing PDF…' : label}
      </button>
      {error && <small role="alert">{error}</small>}
    </span>
  )
}
