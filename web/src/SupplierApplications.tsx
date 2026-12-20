import { useCallback, useEffect, useState } from 'react'
import { apiRequest, formatMoney } from './api'

type ApplicationStatus = 'SUBMITTED' | 'AWARDED' | 'REJECTED' | 'WITHDRAWN'
type SupplierApplication = {
  id: string
  status: ApplicationStatus
  currency: string
  subtotal: number
  total: number
  submittedAt: string
  invitation: { id: string; status: string }
  rfq: { id: string; title: string; category: string; deadline: string | null; status: string }
}

type Props = {
  verified: boolean
  onOpenInvitations: () => void
}

const pageSize = 25

function applicationStatusLabel(status: ApplicationStatus) {
  if (status === 'SUBMITTED') return 'Submitted'
  if (status === 'AWARDED') return 'Awarded'
  if (status === 'REJECTED') return 'Not selected'
  return 'Withdrawn'
}

function applicationStatusTone(status: ApplicationStatus) {
  if (status === 'AWARDED') return 'status-verified'
  if (status === 'SUBMITTED') return 'status-open'
  return status === 'REJECTED' ? 'status-closed' : 'status-draft'
}

function formatApplicationDate(value: string) {
  return new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium' }).format(new Date(value))
}

export default function SupplierApplications({ verified, onOpenInvitations }: Props) {
  const [applications, setApplications] = useState<SupplierApplication[]>([])
  const [statusFilter, setStatusFilter] = useState<'ALL' | ApplicationStatus>('ALL')
  const [page, setPage] = useState(1)
  const [totalCount, setTotalCount] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const loadApplications = useCallback(async () => {
    try {
      const query = new URLSearchParams({ page: String(page), limit: String(pageSize), status: statusFilter })
      const response = await apiRequest<{
        applications: SupplierApplication[]
        totalCount: number
        hasMore: boolean
      }>(`/api/marketplace/supplier/applications?${query}`)
      setApplications(response.applications)
      setTotalCount(response.totalCount)
      setHasMore(response.hasMore)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not load your marketplace applications.')
    } finally {
      setLoading(false)
    }
  }, [page, statusFilter])

  useEffect(() => {
    void loadApplications()
  }, [loadApplications])

  const changeStatusFilter = (status: 'ALL' | ApplicationStatus) => {
    setLoading(true)
    setError('')
    setStatusFilter(status)
    setPage(1)
  }

  return (
    <section className="supplier-applications-page">
      <div className="list-toolbar">
        <div>
          <h2>My applications</h2>
          <p>Every proposal you have submitted, with its latest outcome.</p>
        </div>
        <button type="button" className="button button-secondary" onClick={onOpenInvitations}>RFQ invitations</button>
      </div>
      {!verified && (
        <div className="marketplace-verification-note" role="status">
          <strong>Supplier verification is required to respond to new opportunities.</strong>
          <span>Your application history remains available while your supplier profile is reviewed.</span>
        </div>
      )}
      <div className="filter-row">
        <select className="input-control filter-control" value={statusFilter} onChange={(event) => changeStatusFilter(event.target.value as 'ALL' | ApplicationStatus)} aria-label="Filter applications by status">
          <option value="ALL">All applications</option>
          <option value="SUBMITTED">Submitted</option>
          <option value="AWARDED">Awarded</option>
          <option value="REJECTED">Not selected</option>
          <option value="WITHDRAWN">Withdrawn</option>
        </select>
      </div>
      <section className="workspace-panel supplier-applications-panel">
        {loading ? (
          <div className="rfq-match-skeleton" aria-label="Loading applications"><span /><span /><span /></div>
        ) : error ? (
          <div className="panel-empty">
            <h3>Applications could not be loaded</h3>
            <p>{error}</p>
            <button type="button" className="button button-secondary" onClick={() => { setLoading(true); setError(''); void loadApplications() }}>Try again</button>
          </div>
        ) : applications.length ? (
          <>
            <div className="table-scroll">
              <table className="data-table">
                <thead><tr><th>Request</th><th>Submitted</th><th>Your offer</th><th>Status</th></tr></thead>
                <tbody>
                  {applications.map((application) => (
                    <tr key={application.id}>
                      <td>
                        <strong>{application.rfq.title}</strong>
                        <small>{application.rfq.category}{application.rfq.deadline ? ` · Deadline ${formatApplicationDate(application.rfq.deadline)}` : ''}</small>
                      </td>
                      <td>{formatApplicationDate(application.submittedAt)}</td>
                      <td>{formatMoney(application.total, application.currency)}</td>
                      <td>
                        <span className={`status-badge ${applicationStatusTone(application.status)}`}>{applicationStatusLabel(application.status)}</span>
                        {application.status === 'SUBMITTED' && application.rfq.status !== 'OPEN' && <small className="supplier-application-note">RFQ closed</small>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="supplier-applications-pagination">
              <span>{totalCount} application{totalCount === 1 ? '' : 's'}</span>
              <div>
                <button type="button" className="button button-secondary" disabled={page === 1} onClick={() => { setLoading(true); setPage((current) => Math.max(1, current - 1)) }}>Previous</button>
                <span>Page {page}</span>
                <button type="button" className="button button-secondary" disabled={!hasMore} onClick={() => { setLoading(true); setPage((current) => current + 1) }}>Next</button>
              </div>
            </div>
          </>
        ) : (
          <div className="panel-empty">
            <h3>{statusFilter === 'ALL' ? 'No applications yet' : `No ${applicationStatusLabel(statusFilter).toLowerCase()} applications`}</h3>
            <p>Proposals you submit for invited RFQs will stay here, including completed decisions.</p>
            <button type="button" className="button button-primary" onClick={onOpenInvitations}>View RFQ invitations</button>
          </div>
        )}
      </section>
    </section>
  )
}
