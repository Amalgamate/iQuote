import { useEffect, useState } from 'react'
import { apiRequest } from './api'

type BooklistQr = { formUrl: string; svg: string; displayName: string }

export default function BooklistEnquiryQrPanel({ verified }: { verified: boolean }) {
  const [qr, setQr] = useState<BooklistQr | null>(null)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!verified) return
    let cancelled = false
    apiRequest<BooklistQr>('/api/marketplace/profile/booklist-enquiry-qr')
      .then((result) => { if (!cancelled) setQr(result) })
      .catch((requestError) => { if (!cancelled) setError(requestError instanceof Error ? requestError.message : 'Could not load the booklist form QR.') })
    return () => { cancelled = true }
  }, [verified])

  const copyLink = async () => {
    if (!qr) return
    try {
      await navigator.clipboard.writeText(qr.formUrl)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2500)
    } catch {
      setError('Could not copy the form link. You can copy it from the address shown.')
    }
  }

  const downloadSvg = () => {
    if (!qr) return
    const blobUrl = URL.createObjectURL(new Blob([qr.svg], { type: 'image/svg+xml;charset=utf-8' }))
    const anchor = document.createElement('a')
    anchor.href = blobUrl
    anchor.download = 'booklist-form-qr.svg'
    anchor.click()
    URL.revokeObjectURL(blobUrl)
  }

  return (
    <section className="workspace-panel catalogue-qr-panel">
      <div className="catalogue-qr-copy">
        <p className="workspace-eyebrow">Booklist requests</p>
        <h3>Share your booklist form</h3>
        <p>{verified ? 'Put this QR on flyers, WhatsApp status, school noticeboards, or social posts. It opens a pre-filled request form that lands straight in your inbox.' : 'Your print-ready QR and shareable link will appear here after your supplier profile is verified.'}</p>
        {verified && <>
        {qr ? <><a className="catalogue-qr-link" href={qr.formUrl} target="_blank" rel="noreferrer">{qr.formUrl}</a><div className="catalogue-qr-actions"><button className="button button-primary" type="button" onClick={downloadSvg}>Download print-ready QR</button><button className="button button-secondary" type="button" onClick={() => void copyLink()}>{copied ? 'Link copied' : 'Copy form link'}</button></div><small>This stable iQuote short link keeps working on printed materials. Parents scan, fill their details, and the request appears in your Operations Desk inbox.</small></> : error ? <p className="catalogue-qr-error" role="status">{error}</p> : <p>Preparing your form link…</p>}
        </>}
      </div>
      {verified && qr && <div className="catalogue-qr-preview"><img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(qr.svg)}`} alt="QR code linking to the booklist request form" /><span>Scan to submit booklist</span></div>}
    </section>
  )
}
