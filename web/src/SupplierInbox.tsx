import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { apiRequest, formatMoney } from './api'
import ProposalForm, { type Proposal } from './ProposalForm'

type InvitationStatus = 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'WITHDRAWN'
type SupplierInvitation = {
  id: string
  status: InvitationStatus
  sentAt: string
  respondedAt: string | null
  declineReason: string | null
  rfq: {
    title: string
    category: string
    deadline: string | null
    status: string
    lineItemCount: number
  }
}
type InvitationDetail = SupplierInvitation & {
  createdAt: string
  rfq: SupplierInvitation['rfq'] & {
    id: string
    description: string | null
    location: string | null
    currency: string
    budgetAmount: string | null
    budgetVisible: boolean
    lineItems: Array<{
      id: string
      description: string
      quantity: string
      unit: string
      specification: string | null
      sortPosition: number
    }>
  }
}

function formatDeadline(deadline: string | null) {
  if (!deadline) return 'No deadline'
  return new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium' }).format(new Date(deadline))
}

function invitationStatusClass(status: InvitationStatus) {
  return `rfq-status rfq-invitation-status status-${status.toLowerCase()}`
}

export default function SupplierInbox() {
  const [invitations, setInvitations] = useState<SupplierInvitation[]>([])
  const [details, setDetails] = useState<Record<string, InvitationDetail>>({})
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [decliningId, setDecliningId] = useState<string | null>(null)
  const [declineReason, setDeclineReason] = useState('')
  const [loading, setLoading] = useState(true)
  const [detailLoadingId, setDetailLoadingId] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [proposalsByInvitationId, setProposalsByInvitationId] = useState<Record<string, Proposal | null>>({})
  const [showProposalFormFor, setShowProposalFormFor] = useState<string | null>(null)

  const loadInvitations = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const response = await apiRequest<{ invitations: SupplierInvitation[] }>('/api/marketplace/invitations')
      setInvitations(response.invitations)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not load supplier invitations.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadInvitations()
  }, [loadInvitations])

  const toggleDetails = async (id: string) => {
    if (expandedId === id) {
      setExpandedId(null)
      return
    }
    setExpandedId(id)
    if (details[id]) return
    setDetailLoadingId(id)
    setError('')
    try {
      const response = await apiRequest<{ invitation: InvitationDetail }>(`/api/marketplace/invitations/${encodeURIComponent(id)}`)
      setDetails((current) => ({ ...current, [id]: response.invitation }))
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not load RFQ details.')
    } finally {
      setDetailLoadingId(null)
    }
    if (!(id in proposalsByInvitationId)) {
      try {
        const proposalResponse = await apiRequest<{ proposal: Proposal }>(`/api/marketplace/invitations/${encodeURIComponent(id)}/proposal`)
        setProposalsByInvitationId((current) => ({ ...current, [id]: proposalResponse.proposal }))
      } catch {
        setProposalsByInvitationId((current) => ({ ...current, [id]: null }))
      }
    }
  }

  const respond = async (invitation: SupplierInvitation, action: 'accept' | 'decline', reason?: string) => {
    setBusyId(invitation.id)
    setError('')
    try {
      const response = await apiRequest<{ invitation: { status: InvitationStatus; respondedAt: string | null; declineReason: string | null } }>(
        `/api/marketplace/invitations/${encodeURIComponent(invitation.id)}/${action}`,
        { method: 'POST', ...(action === 'decline' ? { body: JSON.stringify({ reason }) } : {}) },
      )
      setInvitations((current) => current.map((item) => item.id === invitation.id
        ? { ...item, ...response.invitation }
        : item))
      setDetails((current) => current[invitation.id]
        ? { ...current, [invitation.id]: { ...current[invitation.id], ...response.invitation } }
        : current)
      setDecliningId(null)
      setDeclineReason('')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : `Could not ${action} this invitation.`)
    } finally {
      setBusyId(null)
    }
  }

  const submitDecline = (event: FormEvent<HTMLFormElement>, invitation: SupplierInvitation) => {
    event.preventDefault()
    void respond(invitation, 'decline', declineReason.trim())
  }

  return (
    <section className="supplier-inbox" aria-labelledby="supplier-inbox-title">
      <div className="list-toolbar">
        <div>
          <h2 id="supplier-inbox-title">Supplier invitations</h2>
          <p>Review private requests sent to your organisation.</p>
        </div>
        <button type="button" className="button button-secondary" disabled={loading} onClick={() => void loadInvitations()}>
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <section className="workspace-panel supplier-inbox-list">
        {loading ? (
          <div className="rfq-match-skeleton" aria-label="Loading invitations"><span /><span /><span /></div>
        ) : invitations.length ? (
          <div className="supplier-invitation-list">
            {invitations.map((invitation) => {
              const detail = details[invitation.id]
              const isPending = invitation.status === 'PENDING' && invitation.rfq.status === 'OPEN'
              return (
                <article className="supplier-invitation" key={invitation.id}>
                  <div className="supplier-invitation-heading">
                    <div>
                      <h3>{invitation.rfq.title}</h3>
                      <p>{invitation.rfq.category} · Reply by {formatDeadline(invitation.rfq.deadline)}</p>
                    </div>
                    <span className={invitationStatusClass(invitation.status)}>{invitation.status}</span>
                  </div>
                  <div className="supplier-invitation-meta">
                    <span>{invitation.rfq.lineItemCount} requested item{invitation.rfq.lineItemCount === 1 ? '' : 's'}</span>
                    <span>Received {formatDeadline(invitation.sentAt)}</span>
                  </div>
                  <div className="supplier-invitation-actions">
                    <button type="button" className="button button-secondary" disabled={detailLoadingId === invitation.id} onClick={() => void toggleDetails(invitation.id)}>
                      {detailLoadingId === invitation.id ? 'Loading…' : expandedId === invitation.id ? 'Hide RFQ details' : 'View RFQ details'}
                    </button>
                    {isPending && (
                      <>
                        <button type="button" className="button button-primary" disabled={busyId === invitation.id} onClick={() => void respond(invitation, 'accept')}>
                          {busyId === invitation.id ? 'Saving…' : 'Accept'}
                        </button>
                        <button type="button" className="button button-secondary" disabled={busyId === invitation.id} onClick={() => { setDecliningId(invitation.id); setDeclineReason('') }}>
                          Decline
                        </button>
                      </>
                    )}
                    {invitation.status === 'PENDING' && invitation.rfq.status !== 'OPEN' && <span className="rfq-info">This RFQ is closed; responses are unavailable.</span>}
                  </div>
                  {decliningId === invitation.id && (
                    <form className="supplier-decline-form" onSubmit={(event) => submitDecline(event, invitation)}>
                      <label className="field-label">Reason (optional)
                        <textarea className="input-control" rows={2} maxLength={1000} value={declineReason} onChange={(event) => setDeclineReason(event.target.value)} />
                      </label>
                      <div className="supplier-invitation-actions">
                        <button type="button" className="quiet-button" disabled={busyId === invitation.id} onClick={() => setDecliningId(null)}>Cancel</button>
                        <button type="submit" className="button button-secondary" disabled={busyId === invitation.id}>{busyId === invitation.id ? 'Sending…' : 'Send decline'}</button>
                      </div>
                    </form>
                  )}
                  {expandedId === invitation.id && (
                    <div className="supplier-rfq-detail">
                      {detailLoadingId === invitation.id ? (
                        <p className="rfq-info">Loading request details…</p>
                      ) : detail ? (
                        <>
                          <dl className="rfq-detail-facts">
                            <div><dt>Category</dt><dd>{detail.rfq.category}</dd></div>
                            <div><dt>Delivery area</dt><dd>{detail.rfq.location || 'Not specified'}</dd></div>
                            <div><dt>Deadline</dt><dd>{formatDeadline(detail.rfq.deadline)}</dd></div>
                            <div><dt>Budget</dt><dd>{detail.rfq.budgetAmount
                              ? formatMoney(Number(detail.rfq.budgetAmount), detail.rfq.currency)
                              : detail.rfq.budgetVisible ? 'Not set' : 'Not disclosed'}</dd></div>
                          </dl>
                          {detail.rfq.description && <div className="rfq-detail-description"><h4>Request details</h4><p>{detail.rfq.description}</p></div>}
                          <div className="rfq-lines-heading"><div><h4>Items requested</h4><p>{detail.rfq.lineItems.length} line item{detail.rfq.lineItems.length === 1 ? '' : 's'}</p></div></div>
                          <div className="table-scroll">
                            <table className="data-table">
                              <thead><tr><th>Description</th><th>Quantity</th><th>Unit</th><th>Specification</th></tr></thead>
                              <tbody>{detail.rfq.lineItems.map((item) => <tr key={item.id}><td>{item.description}</td><td>{item.quantity}</td><td>{item.unit}</td><td>{item.specification || '—'}</td></tr>)}</tbody>
                            </table>
                          </div>
                          {invitation.status === 'ACCEPTED' && (
                            showProposalFormFor === invitation.id ? (
                              <ProposalForm
                                invitationId={invitation.id}
                                rfq={detail.rfq}
                                existing={proposalsByInvitationId[invitation.id] ?? null}
                                onSaved={(proposal) => {
                                  setProposalsByInvitationId((current) => ({ ...current, [invitation.id]: proposal }))
                                  setShowProposalFormFor(null)
                                }}
                                onCancel={() => setShowProposalFormFor(null)}
                              />
                            ) : (
                              <div className="supplier-invitation-actions">
                                {proposalsByInvitationId[invitation.id] == null && (
                                  <button
                                    type="button"
                                    className="button button-primary"
                                    onClick={() => setShowProposalFormFor(invitation.id)}
                                  >
                                    Submit proposal
                                  </button>
                                )}
                                {proposalsByInvitationId[invitation.id] != null &&
                                  proposalsByInvitationId[invitation.id]?.status !== 'WITHDRAWN' && (
                                    <button
                                      type="button"
                                      className="button button-secondary"
                                      onClick={() => setShowProposalFormFor(invitation.id)}
                                    >
                                      Revise proposal
                                    </button>
                                  )}
                                {proposalsByInvitationId[invitation.id] != null && (
                                  <button
                                    type="button"
                                    className="button button-secondary"
                                    onClick={() => setShowProposalFormFor(invitation.id)}
                                  >
                                    View proposal
                                  </button>
                                )}
                              </div>
                            )
                          )}
                        </>
                      ) : (
                        <p className="rfq-info">Request details could not be loaded. Close and reopen this section to retry.</p>
                      )}
                    </div>
                  )}
                </article>
              )
            })}
          </div>
        ) : (
          <div className="panel-empty">
            <h3>No invitations yet</h3>
            <p>When a buyer selects your verified supplier profile for an open request, the invitation will appear here.</p>
          </div>
        )}
      </section>
    </section>
  )
}
