import { useCallback, useEffect, useState } from 'react'
import { apiRequest } from './api'

type BookshopEnquiry = {
  id: string
  reference: string
  parentName: string
  phone: string
  schoolName: string
  grade: string
  location: string
  instructions: string | null
  attachmentUrl: string | null
  source: string
  status: 'NEW' | 'REVIEWING' | 'QUOTED' | 'CLOSED'
  createdAt: string
}

export default function BookshopEnquiriesPanel({ onCreateQuote }: { onCreateQuote: (enquiry: BookshopEnquiry) => void }) {
  const [enquiries, setEnquiries] = useState<BookshopEnquiry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      const response = await apiRequest<{ enquiries: BookshopEnquiry[] }>('/api/bookshop-enquiries')
      setEnquiries(response.enquiries)
      setError('')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not load requests.')
    } finally { setLoading(false) }
  }, [])

  useEffect(() => { void load() }, [load])

  const updateStatus = async (item: BookshopEnquiry, status: BookshopEnquiry['status']) => {
    try {
      await apiRequest(`/api/bookshop-enquiries/${encodeURIComponent(item.id)}`, { method: 'PATCH', body: JSON.stringify({ status }) })
      setEnquiries((current) => current.map((row) => row.id === item.id ? { ...row, status } : row))
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not update request status.')
    }
  }

  const open = enquiries.filter((item) => item.status !== 'CLOSED').length

  return <section className="workspace-panel bookshop-enquiries-panel"><div className="panel-heading"><div><h2>Incoming booklist requests</h2><p>{open} open · requests from your profile, ads, and other channels</p></div><button className="quiet-button" type="button" onClick={() => void load()}>Refresh</button></div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {loading ? <div className="panel-empty"><p>Loading incoming requests…</p></div> : enquiries.length === 0 ? <div className="panel-empty"><h3>No requests yet</h3><p>Requests sent from your business page or bookshop campaigns will arrive here.</p></div> : <div className="bookshop-enquiry-list">{enquiries.map((item) => <article className="bookshop-enquiry-card" key={item.id}>
      <div className="bookshop-enquiry-top"><div><strong>{item.parentName}</strong><span>{item.schoolName} · {item.grade}</span></div><span className={`status-badge status-${item.status.toLowerCase()}`}>{item.status.toLowerCase()}</span></div>
      <div className="bookshop-enquiry-meta"><span>{item.reference}</span><span>{item.location}</span><span>{item.source.toLowerCase().replaceAll('_', ' ').replaceAll('-', ' ')}</span><span>{new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(item.createdAt))}</span></div>
      {item.instructions && <p className="bookshop-enquiry-notes">{item.instructions}</p>}
      {item.attachmentUrl && <a className="quiet-button" href={item.attachmentUrl} target="_blank" rel="noreferrer">Open attached list ↗</a>}
      <div className="bookshop-enquiry-actions"><a className="quiet-button" href={`tel:${encodeURIComponent(item.phone)}`}>Call {item.phone}</a><button className="button button-primary" type="button" onClick={() => onCreateQuote(item)}>Prepare quote</button>{item.status === 'NEW' && <button className="quiet-button" type="button" onClick={() => void updateStatus(item, 'REVIEWING')}>Mark reviewing</button>}{item.status === 'REVIEWING' && <button className="quiet-button" type="button" onClick={() => void updateStatus(item, 'QUOTED')}>Mark quoted</button>}{item.status !== 'CLOSED' && <button className="quiet-button" type="button" onClick={() => void updateStatus(item, 'CLOSED')}>Close</button>}</div>
    </article>)}</div>}
  </section>
}

export type { BookshopEnquiry }
