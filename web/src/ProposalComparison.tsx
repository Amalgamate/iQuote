import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { apiRequest, formatMoney } from './api'

type AwardedSupplier = {
  proposalId: string
  supplierOrgId: string
  displayName: string | null
  contactEmail: string | null
  contactPhone: string | null
}

type AwardResult = {
  awarded: AwardedSupplier[]
}
type PurchaseOrderSummary = { id: string; poNumber: string }

type ProposalRevision = {
  revisionNumber: number
}

type Proposal = {
  id: string
  supplierOrgId: string
  supplierDisplayName: string | null
  status: string
  timeline: string | null
  currency: string
  lineItems: Array<{ description: string; quantity: number; unit: string; unitPrice: number }>
  subtotal: string
  taxTotal: string
  total: string
  revisions: ProposalRevision[]
}

type Props = {
  rfqId: string
  rfq: { id: string; title?: string; status: string }
  onAwarded: (rfq: { id: string; status: string }) => void
  onOpenPurchaseOrders: () => void
}

type CriterionScore = {
  key: string
  label: string
  weight: number
  score: number | null
  basis: string
}

type ScoredProposal = {
  proposalId: string
  supplierOrgId: string
  supplierDisplayName: string | null
  total: number
  rank: number
  currency: string
  totalValue: number
  criteria: CriterionScore[]
  disqualifications: string[]
  nonCompliant: boolean
  strengths: string[]
  weaknesses: string[]
  status?: string
}

type Comparison = {
  proposals: ScoredProposal[]
  recommendedProposalId: string | null
  noRecommendation: boolean
  spread: { lowest: number; highest: number; currency: string; difference: number; percent: number } | null
  currencyWarning: string | null
  method: string
}

type Narrative = {
  summary: string
  perProposal: Record<string, string>
  cautions: string[]
  fallback: boolean
}

function whatsAppMessage(proposal: Proposal, rfqTitle?: string) {
  return [
    `Supplier quotation: ${proposal.supplierDisplayName ?? 'iQuote supplier'}`,
    rfqTitle ? `For: ${rfqTitle}` : 'From my iQuote sourcing request',
    `Total: ${formatMoney(Number(proposal.total), proposal.currency)}`,
    'Full proposal and supplier comparison are available in iQuote.',
  ].join('\n')
}

export default function ProposalComparison({ rfqId, rfq, onAwarded, onOpenPurchaseOrders }: Props) {
  const [proposals, setProposals] = useState<Proposal[]>([])
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [awarding, setAwarding] = useState(false)
  const [awardResult, setAwardResult] = useState<AwardResult | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrderSummary[]>([])
  const [poBusy, setPoBusy] = useState(false)
  const [whatsAppProposal, setWhatsAppProposal] = useState<Proposal | null>(null)
  const [whatsAppPhone, setWhatsAppPhone] = useState('')
  const [whatsAppSending, setWhatsAppSending] = useState(false)
  const [whatsAppError, setWhatsAppError] = useState('')
  const [whatsAppNotice, setWhatsAppNotice] = useState('')
  const [comparison, setComparison] = useState<Comparison | null>(null)
  const [narrative, setNarrative] = useState<Narrative | null>(null)
  const [comparing, setComparing] = useState(false)
  const [compareError, setCompareError] = useState('')

  const loadProposals = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const response = await apiRequest<{ proposals: Proposal[] }>(
        `/api/marketplace/rfqs/${encodeURIComponent(rfqId)}/proposals`,
      )
      setProposals(response.proposals)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not load proposals.')
    } finally {
      setLoading(false)
    }
  }, [rfqId])

  useEffect(() => {
    void loadProposals()
  }, [loadProposals])

  const runComparison = useCallback(async (withNarrative = true) => {
    setComparing(true)
    setCompareError('')
    try {
      const result = await apiRequest<{ comparison: Comparison; narrative: Narrative | null }>(
        `/api/marketplace/rfqs/${encodeURIComponent(rfqId)}/compare`,
        { method: 'POST', body: JSON.stringify({ narrative: withNarrative }) },
      )
      setComparison(result.comparison)
      setNarrative(result.narrative)
    } catch (requestError) {
      setCompareError(requestError instanceof Error ? requestError.message : 'Could not compare these proposals.')
    } finally {
      setComparing(false)
    }
  }, [rfqId])

  // Comparison runs on its own once proposals exist, so the buyer sees a ranked
  // list rather than an unranked table. It is read-only: nothing is awarded here.
  useEffect(() => {
    if (loading || !proposals.length || comparison) return
    void runComparison()
  }, [loading, proposals.length, comparison, runComparison])

  const loadPurchaseOrders = useCallback(async () => {
    if (rfq.status !== 'AWARDED') return
    try {
      const result = await apiRequest<{ purchaseOrders: PurchaseOrderSummary[] }>(`/api/marketplace/rfqs/${encodeURIComponent(rfqId)}/purchase-orders`)
      setPurchaseOrders(result.purchaseOrders)
    } catch { setPurchaseOrders([]) }
  }, [rfq.id, rfq.status, rfqId])

  useEffect(() => { void loadPurchaseOrders() }, [loadPurchaseOrders])

  const canInteract = rfq.status === 'OPEN' || rfq.status === 'CLOSED'

  const toggleSelected = (id: string) => {
    setSelectedIds((current) =>
      current.includes(id) ? current.filter((s) => s !== id) : [...current, id],
    )
  }

  const handleAward = async () => {
    if (!selectedIds.length) return
    setAwarding(true)
    setError('')
    try {
      const response = await apiRequest<{ rfq: { id: string; status: string }; awarded: AwardedSupplier[] }>(
        `/api/marketplace/rfqs/${encodeURIComponent(rfqId)}/award`,
        {
          method: 'POST',
          body: JSON.stringify({ awards: selectedIds.map((id) => ({ proposalId: id })) }),
        },
      )
      setAwardResult({ awarded: response.awarded })
      onAwarded({ id: rfqId, status: 'AWARDED' })
      const existing = await apiRequest<{ purchaseOrders: PurchaseOrderSummary[] }>(`/api/marketplace/rfqs/${encodeURIComponent(rfqId)}/purchase-orders`)
      setPurchaseOrders(existing.purchaseOrders)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not award proposals.')
    } finally {
      setAwarding(false)
    }
  }

  const generatePurchaseOrders = async () => {
    setPoBusy(true); setError('')
    try {
      const result = await apiRequest<{ purchaseOrders: PurchaseOrderSummary[] }>(`/api/marketplace/rfqs/${encodeURIComponent(rfqId)}/purchase-orders`, { method: 'POST' })
      setPurchaseOrders(result.purchaseOrders)
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : 'Could not generate purchase orders.') }
    finally { setPoBusy(false) }
  }

  const sendProposalWithBaileys = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!whatsAppProposal || !whatsAppPhone.trim()) return
    setWhatsAppSending(true); setWhatsAppError(''); setWhatsAppNotice('')
    try {
      await apiRequest('/api/whatsapp/send-message', { method: 'POST', body: JSON.stringify({ phone: whatsAppPhone, content: whatsAppMessage(whatsAppProposal, rfq.title) }) })
      setWhatsAppNotice('Quote summary sent from your connected Baileys number.')
      setWhatsAppProposal(null); setWhatsAppPhone('')
    } catch (requestError) {
      setWhatsAppError(requestError instanceof Error ? requestError.message : 'Could not send with Baileys.')
    } finally { setWhatsAppSending(false) }
  }

  return (
    <section className="proposal-comparison" aria-labelledby="proposal-comparison-title">
      <div className="list-toolbar">
        <div>
          <h3 id="proposal-comparison-title">Supplier proposals</h3>
          <p>{loading ? 'Loading…' : `${proposals.length} proposal${proposals.length === 1 ? '' : 's'} received`}</p>
        </div>
        {canInteract && selectedIds.length > 0 && !awardResult && (
          <button
            type="button"
            className="button button-primary"
            disabled={awarding}
            onClick={() => void handleAward()}
          >
            {awarding ? 'Awarding…' : `Award selected (${selectedIds.length})`}
          </button>
        )}
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {awardResult && (
        <div className="proposal-award-result">
          <p className="rfq-success" role="status">
            Award confirmed. Contact details are shown here for the first time. Save them before leaving this page.
          </p>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Supplier</th>
                  <th>Contact email</th>
                  <th>Contact phone</th>
                </tr>
              </thead>
              <tbody>
                {awardResult.awarded.map((supplier) => (
                  <tr key={supplier.proposalId}>
                    <td>{supplier.displayName ?? supplier.supplierOrgId}</td>
                    <td>{supplier.contactEmail ?? '—'}</td>
                    <td>{supplier.contactPhone ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {(awardResult || rfq.status === 'AWARDED') && <div className="proposal-po-actions">{purchaseOrders.length ? <><span>Purchase orders created: {purchaseOrders.map((order) => order.poNumber).join(', ')}</span><button type="button" className="button button-secondary" onClick={onOpenPurchaseOrders}>Open Purchase Orders</button></> : <button type="button" className="button button-primary" disabled={poBusy} onClick={() => void generatePurchaseOrders()}>{poBusy ? 'Generating…' : 'Generate purchase orders'}</button>}</div>}
      {loading ? (
        <div className="rfq-match-skeleton" aria-label="Loading proposals"><span /><span /><span /></div>
      ) : proposals.length ? (
        <>
          {compareError && <p className="form-error" role="alert">{compareError}</p>}
          {(comparison || comparing) && (
            <section className="proposal-ranking" aria-labelledby="proposal-ranking-title">
              <div className="proposal-ranking-head">
                <div>
                  <p className="workspace-eyebrow">RANKED COMPARISON</p>
                  <h4 id="proposal-ranking-title">
                    {comparing ? 'Comparing proposals…' : comparison?.recommendedProposalId ? 'Best value, by the numbers' : 'No compliant proposal'}
                  </h4>
                </div>
                <button type="button" className="quiet-button" disabled={comparing} onClick={() => void runComparison()}>
                  {comparing ? 'Working…' : 'Recalculate'}
                </button>
              </div>

              {narrative?.summary && <p className="proposal-ranking-summary">{narrative.summary}</p>}
              {narrative?.fallback && <p className="proposal-ranking-note">Written from the computed scores, without AI commentary.</p>}

              {comparison?.spread && (
                <p className="proposal-ranking-spread">
                  Compliant offers range from <strong>{formatMoney(comparison.spread.lowest, comparison.spread.currency)}</strong> to{' '}
                  <strong>{formatMoney(comparison.spread.highest, comparison.spread.currency)}</strong> — a {comparison.spread.percent}% difference.
                </p>
              )}
              {comparison?.currencyWarning && <p className="proposal-ranking-warning" role="note">{comparison.currencyWarning}</p>}

              {comparison?.proposals.length ? (
                <ol className="proposal-ranking-list">
                  {comparison.proposals.map((entry) => {
                    const isRecommended = entry.proposalId === comparison.recommendedProposalId
                    return (
                      <li key={entry.proposalId} className={isRecommended ? 'proposal-rank-item is-recommended' : entry.nonCompliant ? 'proposal-rank-item is-noncompliant' : 'proposal-rank-item'}>
                        <div className="proposal-rank-line">
                          <span className="proposal-rank-number">{entry.rank}</span>
                          <div className="proposal-rank-name">
                            <strong>{entry.supplierDisplayName ?? entry.supplierOrgId}</strong>
                            <small>{formatMoney(entry.totalValue, entry.currency)}</small>
                          </div>
                          <div className="proposal-rank-score" aria-label={`Score ${entry.total} out of 100`}>
                            <span>{entry.total}</span><small>/100</small>
                          </div>
                          {isRecommended && <span className="proposal-rank-badge">Recommended</span>}
                          {entry.nonCompliant && <span className="proposal-rank-badge is-warning">Does not fully meet the request</span>}
                        </div>
                        {narrative?.perProposal[entry.proposalId] && <p className="proposal-rank-note">{narrative.perProposal[entry.proposalId]}</p>}
                        <div className="proposal-rank-criteria">
                          {entry.criteria.map((criterion) => (
                            <div key={criterion.key} className="proposal-rank-criterion">
                              <span className="proposal-rank-criterion-label">{criterion.label}</span>
                              <span className="proposal-rank-criterion-bar" aria-hidden="true">
                                <span style={{ width: `${criterion.score ?? 0}%` }} className={criterion.score === null ? 'is-missing' : ''} />
                              </span>
                              <span className="proposal-rank-criterion-value">{criterion.basis}</span>
                            </div>
                          ))}
                        </div>
                        {entry.disqualifications.length > 0 && (
                          <ul className="proposal-rank-problems">{entry.disqualifications.map((problem) => <li key={problem}>{problem}</li>)}</ul>
                        )}
                        {canInteract && !awardResult && entry.status === 'SUBMITTED' && (
                          <button type="button" className="quiet-button" onClick={() => toggleSelected(entry.proposalId)}>
                            {selectedIds.includes(entry.proposalId) ? 'Remove from selection' : 'Select this proposal'}
                          </button>
                        )}
                      </li>
                    )
                  })}
                </ol>
              ) : null}

              {comparison?.method && <details className="proposal-ranking-method"><summary>How this ranking was calculated</summary><p>{comparison.method}</p></details>}
              {narrative?.cautions.length ? (
                <ul className="proposal-ranking-cautions">{narrative.cautions.map((caution) => <li key={caution}>{caution}</li>)}</ul>
              ) : null}
              <p className="proposal-ranking-disclaimer">
                Scores are a guide, not a decision. iQuote does not award work automatically — selecting and awarding is your choice, and supplier contact details are only revealed after you award.
              </p>
            </section>
          )}
          <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Supplier</th>
                <th>Status</th>
                <th>Timeline</th>
                <th>Subtotal</th>
                <th>Tax</th>
                <th>Total</th>
                <th>Revisions</th>
                <th>WhatsApp</th>
                {canInteract && !awardResult && <th>Select</th>}
              </tr>
            </thead>
            <tbody>
              {proposals.map((proposal) => (
                <tr key={proposal.id}>
                  <td>{proposal.supplierDisplayName ?? proposal.supplierOrgId}</td>
                  <td><span className={`rfq-status status-${proposal.status.toLowerCase()}`}>{proposal.status}</span></td>
                  <td>{proposal.timeline ?? '—'}</td>
                  <td>{formatMoney(Number(proposal.subtotal), proposal.currency)}</td>
                  <td>{formatMoney(Number(proposal.taxTotal), proposal.currency)}</td>
                  <td>{formatMoney(Number(proposal.total), proposal.currency)}</td>
                  <td>{proposal.revisions.length}</td>
                  <td><button type="button" className="quiet-button proposal-wa-share" onClick={() => { setWhatsAppProposal(proposal); setWhatsAppError(''); setWhatsAppNotice('') }}>Send with Baileys</button></td>
                  {canInteract && !awardResult && (
                    <td>
                      <input
                        type="checkbox"
                        disabled={proposal.status !== 'SUBMITTED'}
                        checked={selectedIds.includes(proposal.id)}
                        onChange={() => toggleSelected(proposal.id)}
                        aria-label={`Select proposal from ${proposal.supplierDisplayName ?? proposal.supplierOrgId}`}
                      />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
      ) : (
        <div className="panel-empty">
          <h4>No proposals yet</h4>
          <p>Suppliers who accepted your invitation will submit their proposals here.</p>
        </div>
      )}
      {whatsAppNotice && <p className="rfq-success" role="status">{whatsAppNotice}</p>}
      {whatsAppProposal && <div className="proposal-whatsapp-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !whatsAppSending) setWhatsAppProposal(null) }}>
        <section className="proposal-whatsapp-dialog" role="dialog" aria-modal="true" aria-labelledby="proposal-whatsapp-title">
          <button type="button" className="proposal-whatsapp-close" aria-label="Close" disabled={whatsAppSending} onClick={() => setWhatsAppProposal(null)}>×</button>
          <h3 id="proposal-whatsapp-title">Send quote summary</h3>
          <p>This message will be sent by your connected Baileys WhatsApp number. The full proposal stays in iQuote.</p>
          <form onSubmit={(event) => void sendProposalWithBaileys(event)}>
            <label>Recipient WhatsApp number<input type="tel" required value={whatsAppPhone} onChange={(event) => setWhatsAppPhone(event.target.value)} placeholder="+254 700 000 000" /></label>
            {whatsAppError && <p className="form-error" role="alert">{whatsAppError}</p>}
            <button type="submit" className="button button-primary" disabled={whatsAppSending}>{whatsAppSending ? 'Sending…' : 'Send using Baileys'}</button>
          </form>
        </section>
      </div>}
    </section>
  )
}
