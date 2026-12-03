import { useEffect, useState, type FormEvent } from 'react'
import { apiRequest } from './api'

type InstitutionProfile = {
  id: string
  organisationId: string
  institutionType: string
  budgetYear: number | null
  registrationNo: string | null
  department: string | null
  annualBudget: number | null
  currency: string
  approvalLevels: number
}

type ProcurementBudget = {
  id: string
  institutionId: string
  name: string
  totalAmount: number
  spentAmount: number
  remaining: number
  currency: string
  periodStart: string
  periodEnd: string
  status: string
}

type ProcurementApproval = {
  id: string
  level: number
  approverId: string
  approverName: string
  approverRole: string
  status: string
  comments: string | null
  decidedAt: string | null
}

type ProcurementRequisition = {
  id: string
  institutionId: string
  budgetId: string | null
  rfqId: string | null
  title: string
  description: string | null
  requestedBy: string
  requestedByName: string
  department: string | null
  estimatedAmount: number | null
  currency: string
  status: string
  priority: string
  requiredBy: string | null
  lineItems: Array<{ description: string; quantity: number; unit: string }>
  createdAt: string
  approvals?: ProcurementApproval[]
  budget?: { id: string; name: string; totalAmount: number; spentAmount: number } | null
}

type Tab = 'overview' | 'requisitions' | 'budgets' | 'settings'

type UserContext = { id: string; name: string; teamRole?: string }

function formatMoney(amount: number, currency: string) {
  try {
    return new Intl.NumberFormat('en-KE', { style: 'currency', currency }).format(amount)
  } catch {
    return `${currency} ${amount.toFixed(2)}`
  }
}

function statusBadge(status: string) {
  const map: Record<string, string> = {
    DRAFT: 'status-draft',
    PENDING_APPROVAL: 'status-sent',
    APPROVED: 'status-approved',
    REJECTED: 'status-declined',
    ORDERED: 'status-active',
    ACTIVE: 'status-active',
    CANCELLED: 'status-draft',
  }
  const cls = map[status] ?? ''
  return <span className={`status-badge ${cls}`}>{status.replace(/_/g, ' ')}</span>
}

function priorityBadge(priority: string) {
  const map: Record<string, string> = {
    URGENT: 'status-declined',
    HIGH: 'status-sent',
    NORMAL: '',
    LOW: 'status-draft',
  }
  return <span className={`status-badge ${map[priority] ?? ''}`}>{priority}</span>
}

function ProgressBar({ spent, total }: { spent: number; total: number }) {
  const pct = total > 0 ? Math.min(100, Math.round((spent / total) * 100)) : 0
  const color = pct >= 90 ? '#e74c3c' : pct >= 70 ? '#f39c12' : '#27ae60'
  return (
    <div className="budget-progress-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className="budget-progress-fill" style={{ width: `${pct}%`, backgroundColor: color }} />
      <span className="budget-progress-label">{pct}% spent</span>
    </div>
  )
}

function ApprovalTimeline({ approvals, approvalLevels }: { approvals: ProcurementApproval[]; approvalLevels: number }) {
  const levels: Array<ProcurementApproval | null> = []
  for (let level = 1; level <= approvalLevels; level++) {
    levels.push(approvals.find((a) => a.level === level) ?? null)
  }
  return (
    <div className="approval-timeline">
      {levels.map((approval, index) => {
        const level = index + 1
        const icon = approval?.status === 'APPROVED' ? '✅' : approval?.status === 'REJECTED' ? '❌' : '⏳'
        return (
          <div key={level} className="approval-step">
            <span className="approval-icon">{icon}</span>
            <div className="approval-info">
              <strong>Level {level}</strong>
              {approval ? (
                <>
                  <span>{approval.approverName} ({approval.approverRole})</span>
                  <span className="approval-status">{approval.status}</span>
                  {approval.comments && <small className="approval-comments">{approval.comments}</small>}
                  {approval.decidedAt && <small>{new Date(approval.decidedAt).toLocaleDateString('en-KE')}</small>}
                </>
              ) : (
                <span>Awaiting assignment</span>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}

const institutionTypeOptions = [
  ['GOVERNMENT', 'Government'], ['NGO', 'NGO'], ['UNIVERSITY', 'University'], ['SCHOOL', 'School'], ['HOSPITAL', 'Hospital'], ['CORPORATE', 'Corporate'],
] as const

export default function ProcurementPanel({ user, currency }: { user: UserContext; currency: string }) {
  const [tab, setTab] = useState<Tab>('overview')
  const [profile, setProfile] = useState<InstitutionProfile | null>(null)
  const [profileLoading, setProfileLoading] = useState(true)
  const [profileError, setProfileError] = useState('')

  // Budgets state
  const [budgets, setBudgets] = useState<ProcurementBudget[]>([])
  const [budgetsLoading, setBudgetsLoading] = useState(false)
  const [budgetError, setBudgetError] = useState('')
  const [showBudgetForm, setShowBudgetForm] = useState(false)
  const [budgetForm, setBudgetForm] = useState({ name: '', totalAmount: '', currency, periodStart: '', periodEnd: '' })
  const [budgetSaving, setBudgetSaving] = useState(false)

  // Requisitions state
  const [requisitions, setRequisitions] = useState<ProcurementRequisition[]>([])
  const [reqLoading, setReqLoading] = useState(false)
  const [reqError, setReqError] = useState('')
  const [selectedReq, setSelectedReq] = useState<ProcurementRequisition | null>(null)
  const [showReqForm, setShowReqForm] = useState(false)
  const [reqForm, setReqForm] = useState({
    title: '',
    description: '',
    budgetId: '',
    department: '',
    estimatedAmount: '',
    currency,
    priority: 'NORMAL',
    requiredBy: '',
    lineItems: '[{"description":"","quantity":1,"unit":"unit"}]',
  })
  const [reqSaving, setReqSaving] = useState(false)
  const [actionError, setActionError] = useState('')
  const [approveComments, setApproveComments] = useState('')
  const [rejectComments, setRejectComments] = useState('')
  const [showApproveForm, setShowApproveForm] = useState(false)
  const [showRejectForm, setShowRejectForm] = useState(false)

  // Settings state
  const [settingsForm, setSettingsForm] = useState({
    institutionType: '',
    registrationNo: '',
    department: '',
    annualBudget: '',
    budgetYear: '',
    currency,
    approvalLevels: '2',
  })
  const [settingsSaving, setSettingsSaving] = useState(false)
  const [settingsError, setSettingsError] = useState('')
  const [settingsSaved, setSettingsSaved] = useState(false)

  const isAdminOrOwner = user.teamRole === 'OWNER' || user.teamRole === 'ADMIN'

  // Load institution profile
  useEffect(() => {
    void loadProfile()
  }, [])

  const loadProfile = async () => {
    setProfileLoading(true)
    setProfileError('')
    try {
      const data = await apiRequest<{ profile: InstitutionProfile }>('/api/institution/profile')
      setProfile(data.profile)
      setSettingsForm({
        institutionType: data.profile.institutionType,
        registrationNo: data.profile.registrationNo ?? '',
        department: data.profile.department ?? '',
        annualBudget: data.profile.annualBudget ? String(data.profile.annualBudget) : '',
        budgetYear: data.profile.budgetYear ? String(data.profile.budgetYear) : '',
        currency: data.profile.currency,
        approvalLevels: String(data.profile.approvalLevels),
      })
    } catch (error) {
      if (error instanceof Error && error.message.includes('404')) {
        setProfile(null)
      } else {
        setProfileError(error instanceof Error ? error.message : 'Unable to load institution profile.')
      }
    } finally {
      setProfileLoading(false)
    }
  }

  const loadBudgets = async () => {
    if (!profile) return
    setBudgetsLoading(true)
    setBudgetError('')
    try {
      const data = await apiRequest<{ budgets: ProcurementBudget[] }>('/api/institution/budgets')
      setBudgets(data.budgets)
    } catch (error) {
      setBudgetError(error instanceof Error ? error.message : 'Unable to load budgets.')
    } finally {
      setBudgetsLoading(false)
    }
  }

  const loadRequisitions = async () => {
    if (!profile) return
    setReqLoading(true)
    setReqError('')
    try {
      const data = await apiRequest<{ requisitions: ProcurementRequisition[] }>('/api/institution/requisitions')
      setRequisitions(data.requisitions)
    } catch (error) {
      setReqError(error instanceof Error ? error.message : 'Unable to load requisitions.')
    } finally {
      setReqLoading(false)
    }
  }

  useEffect(() => {
    if (tab === 'budgets' && profile) void loadBudgets()
    if (tab === 'requisitions' && profile) void loadRequisitions()
  }, [tab, profile])

  const handleSaveSettings = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSettingsError('')
    setSettingsSaving(true)
    setSettingsSaved(false)
    try {
      const payload = {
        institutionType: settingsForm.institutionType,
        registrationNo: settingsForm.registrationNo || undefined,
        department: settingsForm.department || undefined,
        annualBudget: settingsForm.annualBudget ? Number(settingsForm.annualBudget) : undefined,
        budgetYear: settingsForm.budgetYear ? Number(settingsForm.budgetYear) : undefined,
        currency: settingsForm.currency,
        approvalLevels: Number(settingsForm.approvalLevels),
      }
      if (profile) {
        const data = await apiRequest<{ profile: InstitutionProfile }>('/api/institution/profile', { method: 'PUT', body: JSON.stringify(payload) })
        setProfile(data.profile)
      } else {
        const data = await apiRequest<{ profile: InstitutionProfile }>('/api/institution/profile', { method: 'POST', body: JSON.stringify(payload) })
        setProfile(data.profile)
      }
      const [budgetResponse] = await Promise.all([
        apiRequest<{ budgets: ProcurementBudget[] }>('/api/institution/budgets').catch(() => ({ budgets: [] })),
        apiRequest<{ requisitions: ProcurementRequisition[] }>('/api/institution/requisitions').then((result) => setRequisitions(result.requisitions)).catch(() => undefined),
      ])
      setBudgets(budgetResponse.budgets)
      setSettingsSaved(true)
      setTab('overview')
    } catch (error) {
      setSettingsError(error instanceof Error ? error.message : 'Unable to save settings.')
    } finally {
      setSettingsSaving(false)
    }
  }

  const handleAddBudget = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setBudgetSaving(true)
    setBudgetError('')
    try {
      const data = await apiRequest<{ budget: ProcurementBudget }>('/api/institution/budgets', {
        method: 'POST',
        body: JSON.stringify({
          name: budgetForm.name,
          totalAmount: Number(budgetForm.totalAmount),
          currency: budgetForm.currency,
          periodStart: budgetForm.periodStart,
          periodEnd: budgetForm.periodEnd,
        }),
      })
      setBudgets((current) => [data.budget, ...current])
      setShowBudgetForm(false)
      setBudgetForm({ name: '', totalAmount: '', currency, periodStart: '', periodEnd: '' })
    } catch (error) {
      setBudgetError(error instanceof Error ? error.message : 'Unable to create budget.')
    } finally {
      setBudgetSaving(false)
    }
  }

  const handleAddRequisition = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setReqSaving(true)
    setReqError('')
    try {
      let lineItems: unknown[]
      try {
        lineItems = JSON.parse(reqForm.lineItems)
        if (!Array.isArray(lineItems)) throw new Error('Must be array')
      } catch {
        setReqError('Line items must be valid JSON array.')
        setReqSaving(false)
        return
      }
      const data = await apiRequest<{ requisition: ProcurementRequisition }>('/api/institution/requisitions', {
        method: 'POST',
        body: JSON.stringify({
          title: reqForm.title,
          description: reqForm.description || undefined,
          budgetId: reqForm.budgetId || undefined,
          department: reqForm.department || undefined,
          estimatedAmount: reqForm.estimatedAmount ? Number(reqForm.estimatedAmount) : undefined,
          currency: reqForm.currency,
          priority: reqForm.priority,
          requiredBy: reqForm.requiredBy || undefined,
          lineItems,
        }),
      })
      setRequisitions((current) => [data.requisition, ...current])
      setShowReqForm(false)
      setReqForm({ title: '', description: '', budgetId: '', department: '', estimatedAmount: '', currency, priority: 'NORMAL', requiredBy: '', lineItems: '[{"description":"","quantity":1,"unit":"unit"}]' })
    } catch (error) {
      setReqError(error instanceof Error ? error.message : 'Unable to create requisition.')
    } finally {
      setReqSaving(false)
    }
  }

  const openRequisitionDetail = async (req: ProcurementRequisition) => {
    setActionError('')
    setShowApproveForm(false)
    setShowRejectForm(false)
    setApproveComments('')
    setRejectComments('')
    try {
      const data = await apiRequest<{ requisition: ProcurementRequisition }>(`/api/institution/requisitions/${req.id}`)
      setSelectedReq(data.requisition)
    } catch {
      setSelectedReq(req)
    }
  }

  const handleSubmitRequisition = async (req: ProcurementRequisition) => {
    setActionError('')
    try {
      const data = await apiRequest<{ requisition: ProcurementRequisition }>(`/api/institution/requisitions/${req.id}/submit`, { method: 'POST' })
      setRequisitions((current) => current.map((r) => r.id === data.requisition.id ? data.requisition : r))
      setSelectedReq(null)
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Unable to submit requisition.')
    }
  }

  const handleApprove = async (req: ProcurementRequisition) => {
    setActionError('')
    try {
      const data = await apiRequest<{ requisition: ProcurementRequisition }>(`/api/institution/requisitions/${req.id}/approve`, {
        method: 'POST',
        body: JSON.stringify({ comments: approveComments || undefined }),
      })
      setRequisitions((current) => current.map((r) => r.id === data.requisition.id ? data.requisition : r))
      setSelectedReq(null)
      setShowApproveForm(false)
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Unable to approve requisition.')
    }
  }

  const handleReject = async (req: ProcurementRequisition) => {
    setActionError('')
    if (!rejectComments.trim()) {
      setActionError('Comments are required when rejecting.')
      return
    }
    try {
      const data = await apiRequest<{ requisition: ProcurementRequisition }>(`/api/institution/requisitions/${req.id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ comments: rejectComments }),
      })
      setRequisitions((current) => current.map((r) => r.id === data.requisition.id ? data.requisition : r))
      setSelectedReq(null)
      setShowRejectForm(false)
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Unable to reject requisition.')
    }
  }

  const handleConvertToRfq = async (req: ProcurementRequisition) => {
    setActionError('')
    if (!window.confirm(`Convert "${req.title}" to an RFQ? This will deduct the estimated amount from the budget.`)) return
    try {
      await apiRequest<{ rfqId: string }>(`/api/institution/requisitions/${req.id}/convert-to-rfq`, { method: 'POST' })
      await loadRequisitions()
      setSelectedReq(null)
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Unable to convert requisition to RFQ.')
    }
  }

  const handleCancelRequisition = async (req: ProcurementRequisition) => {
    if (!window.confirm(`Cancel "${req.title}"?`)) return
    setActionError('')
    try {
      const result = await apiRequest<{ requisition: ProcurementRequisition; needsBudgetRefund: string | null }>(`/api/institution/requisitions/${req.id}/cancel`, { method: 'POST' })
      setRequisitions((current) => current.map((item) => item.id === result.requisition.id ? result.requisition : item))
      setSelectedReq(result.requisition)
      if (result.needsBudgetRefund) setActionError(`This requisition has a recorded budget debit. Review and refund budget ${result.needsBudgetRefund} manually.`)
    } catch (error) { setActionError(error instanceof Error ? error.message : 'Unable to cancel requisition.') }
  }

  if (profileLoading) {
    return (
      <section className="workspace-content">
        <div className="workspace-loading">Loading procurement data…</div>
      </section>
    )
  }

  return (
    <section className="workspace-content">
      <div className="list-toolbar">
        <div>
          <p className="workspace-eyebrow">Institutional</p>
          <h2>Procurement</h2>
        </div>
      </div>

      {profileError && (
        <div className="workspace-alert" role="alert">
          <span>{profileError}</span>
          <button type="button" onClick={() => setProfileError('')} aria-label="Dismiss">×</button>
        </div>
      )}

      {/* Tab navigation */}
      <div className="filter-row rfq-filter-row">
        {(['overview', 'requisitions', 'budgets', 'settings'] as Tab[]).map((t) => (
          <button
            key={t}
            type="button"
            className={`quiet-button${tab === t ? ' active' : ''}`}
            onClick={() => setTab(t)}
          >
            {t.charAt(0).toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      {/* Overview tab */}
      {tab === 'overview' && (
        <section className="workspace-panel">
          {!profile ? (
            <div className="panel-empty">
              <h3>Set up institutional procurement</h3>
              <p>Configure your institution profile to manage budgets, requisitions, and approvals.</p>
              <button type="button" className="button button-primary" onClick={() => setTab('settings')}>Set up profile</button>
            </div>
          ) : (
            <>
              <div className="settings-section">
                <h3>{profile.institutionType}</h3>
                {profile.registrationNo && <p>Registration: {profile.registrationNo}</p>}
                {profile.department && <p>Department: {profile.department}</p>}
              </div>
              <div className="marketplace-chip-list" style={{ gap: '1rem', padding: '1rem 0' }}>
                <div className="stats-card">
                  <span className="stats-label">Annual Budget</span>
                  <strong className="stats-value">{profile.annualBudget ? formatMoney(profile.annualBudget, profile.currency) : '—'}</strong>
                </div>
                <div className="stats-card">
                  <span className="stats-label">Approval Levels</span>
                  <strong className="stats-value">{profile.approvalLevels}</strong>
                </div>
                <div className="stats-card">
                  <span className="stats-label">Currency</span>
                  <strong className="stats-value">{profile.currency}</strong>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '1rem', marginTop: '1rem' }}>
                <button type="button" className="button button-secondary" onClick={() => setTab('requisitions')}>View Requisitions</button>
                <button type="button" className="button button-secondary" onClick={() => setTab('budgets')}>View Budgets</button>
              </div>
            </>
          )}
        </section>
      )}

      {/* Requisitions tab */}
      {tab === 'requisitions' && (
        <>
          {!profile ? (
            <section className="workspace-panel">
              <div className="panel-empty">
                <p>Set up an institution profile first.</p>
                <button type="button" className="button button-primary" onClick={() => setTab('settings')}>Set up profile</button>
              </div>
            </section>
          ) : (
            <>
              <div className="list-toolbar" style={{ marginTop: '1rem' }}>
                <div><h3>Requisitions</h3></div>
                <button type="button" className="button button-primary" onClick={() => setShowReqForm(true)}>New Requisition</button>
              </div>

              {reqError && (
                <div className="workspace-alert" role="alert">
                  <span>{reqError}</span>
                  <button type="button" onClick={() => setReqError('')} aria-label="Dismiss">×</button>
                </div>
              )}

              <section className="workspace-panel">
                {reqLoading ? (
                  <div className="panel-empty"><p>Loading requisitions…</p></div>
                ) : requisitions.length > 0 ? (
                  <div className="table-scroll">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Title</th>
                          <th>Priority</th>
                          <th>Amount</th>
                          <th>Status</th>
                          <th>Created</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {requisitions.map((req) => (
                          <tr key={req.id}>
                            <td><strong>{req.title}</strong>{req.department && <small>{req.department}</small>}</td>
                            <td>{priorityBadge(req.priority)}</td>
                            <td>{req.estimatedAmount ? formatMoney(req.estimatedAmount, req.currency) : '—'}</td>
                            <td>{statusBadge(req.status)}</td>
                            <td><small>{new Date(req.createdAt).toLocaleDateString('en-KE')}</small></td>
                            <td>
                              <button type="button" className="quiet-button" onClick={() => void openRequisitionDetail(req)}>View</button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="panel-empty">
                    <h3>No requisitions yet</h3>
                    <p>Create a requisition to begin the procurement process.</p>
                    <button type="button" className="button button-primary" onClick={() => setShowReqForm(true)}>Create Requisition</button>
                  </div>
                )}
              </section>

              {/* New Requisition Modal */}
              {showReqForm && (
                <div
                  className="modal-backdrop"
                  role="presentation"
                  onMouseDown={(e) => { if (e.target === e.currentTarget) setShowReqForm(false) }}
                >
                  <form className="customer-modal" onSubmit={(e) => void handleAddRequisition(e)}>
                    <div className="modal-heading">
                      <div>
                        <p className="workspace-eyebrow">Procurement</p>
                        <h2>New Requisition</h2>
                      </div>
                      <button type="button" className="quiet-button" onClick={() => setShowReqForm(false)} aria-label="Close">×</button>
                    </div>
                    {reqError && <p className="form-error" role="alert">{reqError}</p>}
                    <label>Title *<input className="input-control" required value={reqForm.title} onChange={(e) => setReqForm((f) => ({ ...f, title: e.target.value }))} /></label>
                    <label>Description<textarea className="input-control" value={reqForm.description} onChange={(e) => setReqForm((f) => ({ ...f, description: e.target.value }))} /></label>
                    <label>Department<input className="input-control" value={reqForm.department} onChange={(e) => setReqForm((f) => ({ ...f, department: e.target.value }))} /></label>
                    <label>Priority
                      <select className="input-control" value={reqForm.priority} onChange={(e) => setReqForm((f) => ({ ...f, priority: e.target.value }))}>
                        <option value="LOW">Low</option>
                        <option value="NORMAL">Normal</option>
                        <option value="HIGH">High</option>
                        <option value="URGENT">Urgent</option>
                      </select>
                    </label>
                    <label>Budget
                      <select className="input-control" value={reqForm.budgetId} onChange={(e) => setReqForm((f) => ({ ...f, budgetId: e.target.value }))}>
                        <option value="">No budget assigned</option>
                        {budgets.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                      </select>
                    </label>
                    <label>Estimated Amount<input className="input-control" type="number" min="0" step="0.01" value={reqForm.estimatedAmount} onChange={(e) => setReqForm((f) => ({ ...f, estimatedAmount: e.target.value }))} /></label>
                    <label>Currency<input className="input-control" value={reqForm.currency} onChange={(e) => setReqForm((f) => ({ ...f, currency: e.target.value }))} /></label>
                    <label>Required By<input className="input-control" type="date" value={reqForm.requiredBy} onChange={(e) => setReqForm((f) => ({ ...f, requiredBy: e.target.value }))} /></label>
                    <label>Line Items (JSON)<textarea className="input-control" rows={4} value={reqForm.lineItems} onChange={(e) => setReqForm((f) => ({ ...f, lineItems: e.target.value }))} placeholder='[{"description":"Item","quantity":1,"unit":"unit"}]' /></label>
                    <div className="modal-actions">
                      <button type="button" className="button button-secondary" onClick={() => setShowReqForm(false)}>Cancel</button>
                      <button type="submit" className="button button-primary" disabled={reqSaving}>{reqSaving ? 'Saving…' : 'Create Requisition'}</button>
                    </div>
                  </form>
                </div>
              )}

              {/* Requisition Detail Modal */}
              {selectedReq && (
                <div
                  className="modal-backdrop"
                  role="presentation"
                  onMouseDown={(e) => { if (e.target === e.currentTarget) setSelectedReq(null) }}
                >
                  <div className="customer-modal" style={{ maxWidth: '640px' }}>
                    <div className="modal-heading">
                      <div>
                        <p className="workspace-eyebrow">Requisition Detail</p>
                        <h2>{selectedReq.title}</h2>
                      </div>
                      <button type="button" className="quiet-button" onClick={() => setSelectedReq(null)} aria-label="Close">×</button>
                    </div>

                    {actionError && <p className="form-error" role="alert">{actionError}</p>}

                    <div className="settings-section">
                      <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', marginBottom: '0.5rem' }}>
                        {statusBadge(selectedReq.status)}
                        {priorityBadge(selectedReq.priority)}
                      </div>
                      {selectedReq.description && <p>{selectedReq.description}</p>}
                      {selectedReq.department && <p><strong>Department:</strong> {selectedReq.department}</p>}
                      {selectedReq.estimatedAmount && <p><strong>Estimated:</strong> {formatMoney(selectedReq.estimatedAmount, selectedReq.currency)}</p>}
                      {selectedReq.requiredBy && <p><strong>Required by:</strong> {new Date(selectedReq.requiredBy).toLocaleDateString('en-KE')}</p>}
                      {selectedReq.budget && <p><strong>Budget:</strong> {selectedReq.budget.name}</p>}
                    </div>

                    {/* Line Items */}
                    {Array.isArray(selectedReq.lineItems) && selectedReq.lineItems.length > 0 && (
                      <div className="settings-section">
                        <h4>Line Items</h4>
                        <div className="table-scroll">
                          <table className="data-table">
                            <thead><tr><th>Description</th><th>Qty</th><th>Unit</th></tr></thead>
                            <tbody>
                              {selectedReq.lineItems.map((item, index) => (
                                <tr key={index}>
                                  <td>{item.description}</td>
                                  <td>{item.quantity}</td>
                                  <td>{item.unit}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {/* Approval Timeline */}
                    {profile && selectedReq.approvals && (
                      <div className="settings-section">
                        <h4>Approval Chain</h4>
                        <ApprovalTimeline approvals={selectedReq.approvals} approvalLevels={profile.approvalLevels} />
                      </div>
                    )}

                    {/* Action buttons */}
                    <div className="modal-actions" style={{ flexDirection: 'column', gap: '0.5rem' }}>
                      {selectedReq.status === 'DRAFT' && (
                        <button type="button" className="button button-primary" onClick={() => void handleSubmitRequisition(selectedReq)}>Submit for Approval</button>
                      )}
                      {selectedReq.status === 'PENDING_APPROVAL' && isAdminOrOwner && !showApproveForm && !showRejectForm && (
                        <div style={{ display: 'flex', gap: '0.5rem' }}>
                          <button type="button" className="button button-primary" onClick={() => setShowApproveForm(true)}>Approve</button>
                          <button type="button" className="button button-secondary" onClick={() => setShowRejectForm(true)}>Reject</button>
                        </div>
                      )}
                      {showApproveForm && (
                        <div>
                          <label>Comments (optional)<textarea className="input-control" value={approveComments} onChange={(e) => setApproveComments(e.target.value)} rows={3} /></label>
                          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
                            <button type="button" className="button button-primary" onClick={() => void handleApprove(selectedReq)}>Confirm Approve</button>
                            <button type="button" className="button button-secondary" onClick={() => setShowApproveForm(false)}>Cancel</button>
                          </div>
                        </div>
                      )}
                      {showRejectForm && (
                        <div>
                          <label>Reason for rejection *<textarea className="input-control" value={rejectComments} onChange={(e) => setRejectComments(e.target.value)} rows={3} required /></label>
                          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
                            <button type="button" className="button button-primary" style={{ backgroundColor: '#e74c3c' }} onClick={() => void handleReject(selectedReq)}>Confirm Reject</button>
                            <button type="button" className="button button-secondary" onClick={() => setShowRejectForm(false)}>Cancel</button>
                          </div>
                        </div>
                      )}
                      {selectedReq.status === 'APPROVED' && (
                        <button type="button" className="button button-primary" onClick={() => void handleConvertToRfq(selectedReq)}>Convert to RFQ</button>
                      )}
                      {['DRAFT', 'PENDING_APPROVAL', 'APPROVED'].includes(selectedReq.status) && <button type="button" className="button button-secondary" onClick={() => void handleCancelRequisition(selectedReq)}>Cancel requisition</button>}
                      <button type="button" className="button button-secondary" onClick={() => setSelectedReq(null)}>Close</button>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* Budgets tab */}
      {tab === 'budgets' && (
        <>
          {!profile ? (
            <section className="workspace-panel">
              <div className="panel-empty">
                <p>Set up an institution profile first.</p>
                <button type="button" className="button button-primary" onClick={() => setTab('settings')}>Set up profile</button>
              </div>
            </section>
          ) : (
            <>
              <div className="list-toolbar" style={{ marginTop: '1rem' }}>
                <div><h3>Budgets</h3></div>
                <button type="button" className="button button-primary" onClick={() => setShowBudgetForm(true)}>New Budget</button>
              </div>

              {budgetError && (
                <div className="workspace-alert" role="alert">
                  <span>{budgetError}</span>
                  <button type="button" onClick={() => setBudgetError('')} aria-label="Dismiss">×</button>
                </div>
              )}

              <section className="workspace-panel">
                {budgetsLoading ? (
                  <div className="panel-empty"><p>Loading budgets…</p></div>
                ) : budgets.length > 0 ? (
                  <div className="table-scroll">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Budget Name</th>
                          <th>Total</th>
                          <th>Spent</th>
                          <th>Remaining</th>
                          <th>Progress</th>
                          <th>Period</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {budgets.map((budget) => (
                          <tr key={budget.id}>
                            <td><strong>{budget.name}</strong></td>
                            <td>{formatMoney(budget.totalAmount, budget.currency)}</td>
                            <td>{formatMoney(budget.spentAmount, budget.currency)}</td>
                            <td>{formatMoney(budget.remaining, budget.currency)}</td>
                            <td style={{ minWidth: '120px' }}><ProgressBar spent={budget.spentAmount} total={budget.totalAmount} /></td>
                            <td><small>{new Date(budget.periodStart).toLocaleDateString('en-KE')} – {new Date(budget.periodEnd).toLocaleDateString('en-KE')}</small></td>
                            <td>{statusBadge(budget.status)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="panel-empty">
                    <h3>No budgets yet</h3>
                    <p>Create a budget to track procurement spending.</p>
                    <button type="button" className="button button-primary" onClick={() => setShowBudgetForm(true)}>Create Budget</button>
                  </div>
                )}
              </section>

              {/* New Budget Modal */}
              {showBudgetForm && (
                <div
                  className="modal-backdrop"
                  role="presentation"
                  onMouseDown={(e) => { if (e.target === e.currentTarget) setShowBudgetForm(false) }}
                >
                  <form className="customer-modal" onSubmit={(e) => void handleAddBudget(e)}>
                    <div className="modal-heading">
                      <div>
                        <p className="workspace-eyebrow">Procurement</p>
                        <h2>New Budget</h2>
                      </div>
                      <button type="button" className="quiet-button" onClick={() => setShowBudgetForm(false)} aria-label="Close">×</button>
                    </div>
                    {budgetError && <p className="form-error" role="alert">{budgetError}</p>}
                    <label>Budget Name *<input className="input-control" required value={budgetForm.name} onChange={(e) => setBudgetForm((f) => ({ ...f, name: e.target.value }))} /></label>
                    <label>Total Amount *<input className="input-control" type="number" min="1" step="0.01" required value={budgetForm.totalAmount} onChange={(e) => setBudgetForm((f) => ({ ...f, totalAmount: e.target.value }))} /></label>
                    <label>Currency<input className="input-control" value={budgetForm.currency} onChange={(e) => setBudgetForm((f) => ({ ...f, currency: e.target.value }))} /></label>
                    <label>Period Start *<input className="input-control" type="date" required value={budgetForm.periodStart} onChange={(e) => setBudgetForm((f) => ({ ...f, periodStart: e.target.value }))} /></label>
                    <label>Period End *<input className="input-control" type="date" required value={budgetForm.periodEnd} onChange={(e) => setBudgetForm((f) => ({ ...f, periodEnd: e.target.value }))} /></label>
                    <div className="modal-actions">
                      <button type="button" className="button button-secondary" onClick={() => setShowBudgetForm(false)}>Cancel</button>
                      <button type="submit" className="button button-primary" disabled={budgetSaving}>{budgetSaving ? 'Saving…' : 'Create Budget'}</button>
                    </div>
                  </form>
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* Settings tab */}
      {tab === 'settings' && (
        <form className="workspace-panel settings-form" onSubmit={(e) => void handleSaveSettings(e)}>
          <div className="settings-section">
            <h3>{profile ? 'Institution Settings' : 'Set up Institution Profile'}</h3>
            <p>Configure your institution type, registration details, and approval workflow.</p>
          </div>
          {settingsError && <p className="form-error" role="alert">{settingsError}</p>}
          {settingsSaved && <p className="form-success" role="status">Settings saved.</p>}
          <div className="settings-grid">
            <label>Institution Type *
              <select className="input-control" required value={settingsForm.institutionType} onChange={(e) => setSettingsForm((f) => ({ ...f, institutionType: e.target.value }))}><option value="">Choose institution type</option>{institutionTypeOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
            </label>
            <label>Registration Number
              <input className="input-control" value={settingsForm.registrationNo} onChange={(e) => setSettingsForm((f) => ({ ...f, registrationNo: e.target.value }))} />
            </label>
            <label>Department
              <input className="input-control" value={settingsForm.department} onChange={(e) => setSettingsForm((f) => ({ ...f, department: e.target.value }))} />
            </label>
            <label>Annual Budget
              <input className="input-control" type="number" min="0" step="0.01" value={settingsForm.annualBudget} onChange={(e) => setSettingsForm((f) => ({ ...f, annualBudget: e.target.value }))} />
            </label>
            <label>Budget Year
              <input className="input-control" type="number" min="2000" max="2200" step="1" value={settingsForm.budgetYear} onChange={(e) => setSettingsForm((f) => ({ ...f, budgetYear: e.target.value }))} placeholder={String(new Date().getFullYear())} />
            </label>
            <label>Currency
              <input className="input-control" value={settingsForm.currency} onChange={(e) => setSettingsForm((f) => ({ ...f, currency: e.target.value }))} />
            </label>
            <label>Approval Levels
              <input className="input-control" type="number" min="1" max="5" value={settingsForm.approvalLevels} onChange={(e) => setSettingsForm((f) => ({ ...f, approvalLevels: e.target.value }))} />
            </label>
          </div>
          <div className="form-actions" style={{ marginTop: '1rem' }}>
            <button type="submit" className="button button-primary" disabled={settingsSaving}>{settingsSaving ? 'Saving…' : profile ? 'Save Settings' : 'Create Profile'}</button>
          </div>
        </form>
      )}
    </section>
  )
}
