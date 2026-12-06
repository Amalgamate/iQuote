import { useState } from 'react'
import { downloadAuthenticatedFile, downloadBlobFile } from './api'
import type { ReceiptData } from './ReceiptPdfDocument'

export type { ReceiptData } from './ReceiptPdfDocument'

/**
 * Receipt download button.
 *
 * Kept separate from `ReceiptPdfDocument` so that importing the button does not
 * pull `@react-pdf/renderer` into the bundle. The server renders the receipt in
 * normal operation; the in-browser renderer is only needed when it does not,
 * and it is imported at click time for that case.
 */
export function ReceiptPdfDownloadLink({ receipt }: { receipt: ReceiptData }) {
  const [downloading, setDownloading] = useState(false)
  const [error, setError] = useState('')
  async function download() {
    setDownloading(true); setError('')
    try {
      try {
        await downloadAuthenticatedFile(`/api/payments/${encodeURIComponent(receipt.paymentId)}/receipt.pdf`, `${receipt.receiptNumber}.pdf`)
      } catch (cause) {
        if (!(cause instanceof Error) || !cause.message.includes('Server PDF rendering is not available on this deployment.')) throw cause
        const [{ pdf }, { ReceiptDocument }] = await Promise.all([
          import('@react-pdf/renderer'),
          import('./ReceiptPdfDocument'),
        ])
        downloadBlobFile(await pdf(<ReceiptDocument receipt={receipt} />).toBlob(), `${receipt.receiptNumber}.pdf`)
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not download the receipt.') }
    finally { setDownloading(false) }
  }
  return <span className="pdf-download-control"><button type="button" className="dashboard-text-link" onClick={() => void download()} disabled={downloading}>{downloading ? 'Preparing…' : 'Download receipt'}</button>{error && <small role="alert">{error}</small>}</span>
}
