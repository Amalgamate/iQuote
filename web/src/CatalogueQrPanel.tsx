import { useEffect, useState } from 'react'
import { apiRequest } from './api'

type CatalogueQr = { catalogueUrl: string; svg: string }

export default function CatalogueQrPanel({ verified }: { verified: boolean }) {
  const [qr, setQr] = useState<CatalogueQr | null>(null)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!verified) return
    let cancelled = false
    apiRequest<CatalogueQr>('/api/marketplace/profile/catalogue-qr')
      .then((result) => { if (!cancelled) setQr(result) })
      .catch((requestError) => { if (!cancelled) setError(requestError instanceof Error ? requestError.message : 'Could not load the catalogue QR.') })
    return () => { cancelled = true }
  }, [verified])

  const copyLink = async () => {
    if (!qr) return
    try {
      await navigator.clipboard.writeText(qr.catalogueUrl)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2500)
    } catch {
      setError('Could not copy the catalogue link. You can copy it from the address shown.')
    }
  }

  const downloadSvg = () => {
    if (!qr) return
    const blobUrl = URL.createObjectURL(new Blob([qr.svg], { type: 'image/svg+xml;charset=utf-8' }))
    const anchor = document.createElement('a')
    anchor.href = blobUrl
    anchor.download = 'shop-catalogue-qr.svg'
    anchor.click()
    URL.revokeObjectURL(blobUrl)
  }

  return (
    <section className="workspace-panel catalogue-qr-panel">
      <div className="catalogue-qr-copy">
        <p className="workspace-eyebrow">Shop catalogue</p>
        <h3>Let customers scan to browse</h3>
        <p>{verified ? 'Put this QR on posters, flyers, shelf labels, or your shop window. It opens your public shop page and catalogue, where customers can send a request.' : 'Your print-ready QR will appear here after your supplier profile is verified and your public catalogue is available.'}</p>
        {verified && <>
        {qr ? <><a className="catalogue-qr-link" href={qr.catalogueUrl} target="_blank" rel="noreferrer">{qr.catalogueUrl}</a><div className="catalogue-qr-actions"><button className="button button-primary" type="button" onClick={downloadSvg}>Download print-ready QR</button><button className="button button-secondary" type="button" onClick={() => void copyLink()}>{copied ? 'Link copied' : 'Copy shop link'}</button></div><small>This stable iQuote short link stays the same for printed QR codes. SVG stays sharp at poster size.</small></> : error ? <p className="catalogue-qr-error" role="status">{error}</p> : <p>Preparing your QR…</p>}
        </>}
      </div>
      {verified && qr && <div className="catalogue-qr-preview"><img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(qr.svg)}`} alt="QR code linking to the shop catalogue" /><span>Scan to view catalogue</span></div>}
    </section>
  )
}
