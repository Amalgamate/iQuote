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
  proposal: { status: string } | null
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
type SupplierPlanSummary = {
  plan: string
  status: string
  invitationsUsedThisMonth: number
  freeInvitationsPerMonth: number
  currentPeriodEnd: string | null
  prices: { FREE: number | null; PRO: number | null }
}
type CreditPack = { id: string; credits: number; priceKes: number }
type CreditTransaction = { id: string; type: string; amount: number; description: string; createdAt: string }
type SupplierPayment = { id: string; plan: string; status: string; statusDescription: string | null }
type Props = { supplierVerified: boolean }

function formatDeadline(deadline: string | null) {
  if (!deadline) return 'No deadline'
  return new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium' }).format(new Date(deadline))
}

function invitationStatusClass(status: InvitationStatus) {
  return `rfq-status rfq-invitation-status status-${status.toLowerCase()}`
}

function responseProgress(invitation: SupplierInvitation) {
  const proposalStatus = invitation.proposal?.status
  if (proposalStatus === 'WITHDRAWN') return { label: 'Proposal withdrawn', tone: 'status-expired' }
  if (proposalStatus) {
    const label = proposalStatus === 'SUBMITTED' ? 'Proposal submitted' : `Proposal ${proposalStatus.toLowerCase().replaceAll('_', ' ')}`
    return { label, tone: 'status-open' }
  }
  if (invitation.status === 'PENDING') {
    return invitation.rfq.status === 'OPEN'
      ? { label: 'Response needed', tone: 'status-closed' }
      : { label: 'RFQ closed', tone: 'status-expired' }
  }
  if (invitation.status === 'ACCEPTED') {
    return invitation.rfq.status === 'OPEN'
      ? { label: 'Response in progress', tone: 'status-draft' }
      : { label: 'RFQ closed', tone: 'status-expired' }
  }
  return { label: invitation.status === 'DECLINED' ? 'Declined' : 'Invitation withdrawn', tone: 'status-expired' }
}

function responseActionLabel(invitation: SupplierInvitation, supplierVerified: boolean) {
  if (invitation.rfq.status !== 'OPEN') return 'View RFQ'
  if (invitation.status === 'PENDING') return supplierVerified ? 'Review & respond' : 'View RFQ'
  if (invitation.status === 'ACCEPTED') {
    if (invitation.proposal?.status === 'WITHDRAWN') return 'View RFQ'
    return supplierVerified ? invitation.proposal ? 'Continue response' : 'Respond' : 'View RFQ'
  }
  return 'View RFQ'
}

export default function SupplierInbox({ supplierVerified }: Props) {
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
  const [supplierPlan, setSupplierPlan] = useState<SupplierPlanSummary | null>(null)
  const [creditBalance, setCreditBalance] = useState(0)
  const [creditTransactions, setCreditTransactions] = useState<CreditTransaction[]>([])
  const [creditPacks, setCreditPacks] = useState<CreditPack[]>([])
  const [selectedPackId, setSelectedPackId] = useState('')
  const [paymentPhone, setPaymentPhone] = useState('')
  const [supplierPayment, setSupplierPayment] = useState<SupplierPayment | null>(null)
  const [paymentBusy, setPaymentBusy] = useState(false)
  const [commercialError, setCommercialError] = useState('')
  const [upgradePrompt, setUpgradePrompt] = useState(false)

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

  const loadCommercial = useCallback(async () => {
    try {
      const [plan, credits, packs] = await Promise.all([
        apiRequest<SupplierPlanSummary>('/api/marketplace/supplier/subscription'),
        apiRequest<{ balance: number; transactions: CreditTransaction[] }>('/api/marketplace/supplier/credits'),
        apiRequest<{ packs: CreditPack[] }>('/api/marketplace/supplier/credits/packs'),
      ])
      setSupplierPlan(plan)
      setCreditBalance(credits.balance)
      setCreditTransactions(credits.transactions)
      setCreditPacks(packs.packs)
      setSelectedPackId((current) => current && packs.packs.some((pack) => pack.id === current) ? current : packs.packs[0]?.id ?? '')
    } catch (requestError) {
      setCommercialError(requestError instanceof Error ? requestError.message : 'Could not load supplier plan and credits.')
    }
  }, [])

  useEffect(() => {
    void loadInvitations()
  }, [loadInvitations])

  useEffect(() => {
    void loadCommercial()
  }, [loadCommercial])

  useEffect(() => {
    if (!supplierPayment || supplierPayment.status !== 'PENDING') return
    let active = true
    let timer = 0
    const poll = async () => {
      try {
        const path = supplierPayment.plan === 'CREDIT_PACK'
          ? `/api/marketplace/supplier/credits/payments/${encodeURIComponent(supplierPayment.id)}`
          : `/api/marketplace/supplier/subscription/payments/${encodeURIComponent(supplierPayment.id)}`
        const result = await apiRequest<{ payment: SupplierPayment }>(path)
        if (!active) return
        setSupplierPayment(result.payment)
        if (result.payment.status === 'COMPLETED') await loadCommercial()
        else if (result.payment.status === 'PENDING') timer = window.setTimeout(() => void poll(), 5000)
        else setCommercialError(result.payment.statusDescription || 'The payment was not completed.')
      } catch {
        if (active) timer = window.setTimeout(() => void poll(), 5000)
      }
    }
    timer = window.setTimeout(() => void poll(), 5000)
    return () => { active = false; window.clearTimeout(timer) }
  }, [supplierPayment?.id, supplierPayment?.status, loadCommercial])

  const toggleDetails = async (id: string) => {
    if (expandedId === id) {
      setExpandedId(null)
      return
    }
    setExpandedId(id)
    if (details[id] && id in proposalsByInvitationId) return
    setDetailLoadingId(id)
    setError('')
    try {
      if (!details[id]) {
        const response = await apiRequest<{ invitation: InvitationDetail }>(`/api/marketplace/invitations/${encodeURIComponent(id)}`)
        setDetails((current) => ({ ...current, [id]: response.invitation }))
      }
      if (!(id in proposalsByInvitationId)) {
        try {
          const proposalResponse = await apiRequest<{ proposal: Proposal }>(`/api/marketplace/invitations/${encodeURIComponent(id)}/proposal`)
          setProposalsByInvitationId((current) => ({ ...current, [id]: proposalResponse.proposal }))
        } catch {
          setProposalsByInvitationId((current) => ({ ...current, [id]: null }))
        }
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not load RFQ details.')
    } finally {
      setDetailLoadingId(null)
    }
  }

  const openResponse = async (invitation: SupplierInvitation) => {
    if (expandedId === invitation.id) {
      setExpandedId(null)
      setShowProposalFormFor((current) => current === invitation.id ? null : current)
      return
    }
    await toggleDetails(invitation.id)
    if (supplierVerified && invitation.status === 'ACCEPTED' && invitation.rfq.status === 'OPEN' && invitation.proposal?.status !== 'WITHDRAWN') {
      setShowProposalFormFor(invitation.id)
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
      const message = requestError instanceof Error ? requestError.message : `Could not ${action} this invitation.`
      if (message.toLowerCase().includes('monthly invitation allowance')) setUpgradePrompt(true)
      setError(message)
    } finally {
      setBusyId(null)
    }
  }

  const submitDecline = (event: FormEvent<HTMLFormElement>, invitation: SupplierInvitation) => {
    event.preventDefault()
    void respond(invitation, 'decline', declineReason.trim())
  }

  const startSupplierPayment = async (kind: 'PRO' | 'CREDIT_PACK') => {
    setPaymentBusy(true)
    setCommercialError('')
    setSupplierPayment(null)
    try {
      const endpoint = kind === 'PRO'
        ? '/api/marketplace/supplier/subscription/pay'
        : '/api/marketplace/supplier/credits/pay'
      const body = kind === 'PRO'
        ? { plan: 'PRO', phone: paymentPhone }
        : { packId: selectedPackId, phone: paymentPhone }
      const response = await apiRequest<{ paymentId: string; status: string; statusDescription: string | null }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      })
      setSupplierPayment({ id: response.paymentId, plan: kind === 'PRO' ? 'PRO' : 'CREDIT_PACK', status: response.status, statusDescription: response.statusDescription })
    } catch (requestError) {
      setCommercialError(requestError instanceof Error ? requestError.message : 'Could not start the M-Pesa payment.')
    } finally {
      setPaymentBusy(false)
    }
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
      <section className="workspace-panel supplier-commercial-panel" aria-label="Supplier plan and lead credits">
        <div className="supplier-commercial-heading">
          <div>
            <h3>Supplier plan &amp; credits</h3>
            <p>Use your monthly allowance first; lead credits cover accepted invitations beyond it.</p>
          </div>
          <span className="status-badge">{supplierPlan?.plan ?? 'Loading…'}</span>
        </div>
        <div className="supplier-commercial-stats">
          <div><span>Invitations this month</span><strong>{supplierPlan ? `${supplierPlan.invitationsUsedThisMonth} / ${supplierPlan.freeInvitationsPerMonth.toLocaleString()}` : '—'}</strong></div>
          <div><span>Lead credits</span><strong>{creditBalance}</strong></div>
          {supplierPlan?.currentPeriodEnd && <div><span>Plan renews</span><strong>{new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium' }).format(new Date(supplierPlan.currentPeriodEnd))}</strong></div>}
        </div>
        {upgradePrompt && <div className="supplier-upgrade-prompt" role="alert">
          <strong>Monthly allowance reached</strong>
          <span>Use a lead credit or upgrade to PRO for 50 free accepted invitations each month.</span>
          <button type="button" className="button button-secondary" disabled={paymentBusy || supplierPayment?.status === 'PENDING'} onClick={() => void startSupplierPayment('PRO')}>
            Upgrade to PRO · KES {supplierPlan?.prices.PRO?.toLocaleString('en-KE') ?? '2,500'} / month
          </button>
        </div>}
        <div className="supplier-credit-purchase">
          <label className="field-label">M-Pesa number
            <input className="input-control" type="tel" inputMode="tel" autoComplete="tel" placeholder="0712 345 678" value={paymentPhone} onChange={(event) => setPaymentPhone(event.target.value)} />
          </label>
          <label className="field-label">Credit pack
            <select className="input-control" value={selectedPackId} onChange={(event) => setSelectedPackId(event.target.value)} disabled={!creditPacks.length}>
              {creditPacks.map((pack) => <option key={pack.id} value={pack.id}>{pack.credits} credits · {formatMoney(pack.priceKes, 'KES')}</option>)}
            </select>
          </label>
          <button type="button" className="button button-primary" disabled={paymentBusy || !selectedPackId || supplierPayment?.status === 'PENDING'} onClick={() => void startSupplierPayment('CREDIT_PACK')}>
            {paymentBusy ? 'Starting…' : 'Buy credits'}
          </button>
        </div>
        {supplierPayment && <p className={`supplier-payment-status ${supplierPayment.status.toLowerCase()}`} role="status">
          {supplierPayment.status === 'COMPLETED' ? 'Payment confirmed.' : supplierPayment.status === 'FAILED' ? 'Payment not completed.' : 'Approve the M-Pesa request on your phone.'}
          {supplierPayment.statusDescription ? ` ${supplierPayment.statusDescription}` : ''}
        </p>}
        {commercialError && <p className="form-error" role="alert">{commercialError}</p>}
        {creditTransactions.length > 0 && <details className="supplier-credit-history">
          <summary>Recent credit activity</summary>
          <ul>{creditTransactions.slice(0, 6).map((transaction) => (
            <li key={transaction.id}>
              <span>{transaction.description}<small>{new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium' }).format(new Date(transaction.createdAt))}</small></span>
              <strong className={transaction.amount < 0 ? 'credit-negative' : 'credit-positive'}>{transaction.amount > 0 ? '+' : ''}{transaction.amount}</strong>
            </li>
          ))}</ul>
        </details>}
      </section>
      <section className="workspace-panel supplier-inbox-list">
        {loading ? (
          <div className="rfq-match-skeleton" aria-label="Loading invitations"><span /><span /><span /></div>
        ) : invitations.length ? (
          <div className="supplier-invitation-list">
            {invitations.map((invitation) => {
              const detail = details[invitation.id]
              const isPending = invitation.status === 'PENDING' && invitation.rfq.status === 'OPEN'
              const progress = responseProgress(invitation)
              const canRespond = invitation.rfq.status === 'OPEN'
                && supplierVerified
                && (invitation.status === 'PENDING' || invitation.status === 'ACCEPTED')
                && invitation.proposal?.status !== 'WITHDRAWN'
              return (
                <article className="supplier-invitation" key={invitation.id}>
                  <div className="supplier-invitation-heading">
                    <div>
                      <h3>{invitation.rfq.title}</h3>
                      <p>{invitation.rfq.category} · Reply by {formatDeadline(invitation.rfq.deadline)}</p>
                    </div>
                    <div className="supplier-invitation-statuses">
                      <span className={invitationStatusClass(invitation.status)}>{invitation.status}</span>
                      <span className={`rfq-status supplier-response-progress ${progress.tone}`}>{progress.label}</span>
                    </div>
                  </div>
                  <div className="supplier-invitation-meta">
                    <span>{invitation.rfq.lineItemCount} requested item{invitation.rfq.lineItemCount === 1 ? '' : 's'}</span>
                    <span>Received {formatDeadline(invitation.sentAt)}</span>
                  </div>
                  <div className="supplier-invitation-actions">
                    <button
                      type="button"
                      className={`button ${canRespond && invitation.status === 'ACCEPTED' ? 'button-primary' : 'button-secondary'}`}
                      disabled={detailLoadingId === invitation.id || busyId === invitation.id}
                      onClick={() => void openResponse(invitation)}
                    >
                      {detailLoadingId === invitation.id ? 'Loading…' : expandedId === invitation.id ? 'Hide RFQ details' : responseActionLabel(invitation, supplierVerified)}
                    </button>
                    {isPending && (
                      <>
                        {supplierVerified
                          ? <button type="button" className="button button-primary" disabled={busyId === invitation.id} onClick={() => void respond(invitation, 'accept')}>
                            {busyId === invitation.id ? 'Saving…' : 'Accept'}
                          </button>
                          : <span className="rfq-info">Accepting invitations is available after supplier verification.</span>}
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
                            !supplierVerified ? (
                              <p className="rfq-info">Proposal submissions are available after supplier verification.</p>
                            ) : showProposalFormFor === invitation.id ? (
                              <ProposalForm
                                invitationId={invitation.id}
                                rfq={detail.rfq}
                                existing={proposalsByInvitationId[invitation.id] ?? null}
                                onSaved={(proposal) => {
                                  setProposalsByInvitationId((current) => ({ ...current, [invitation.id]: proposal }))
                                  setInvitations((current) => current.map((item) => item.id === invitation.id
                                    ? { ...item, proposal: { status: proposal.status } }
                                    : item))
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
