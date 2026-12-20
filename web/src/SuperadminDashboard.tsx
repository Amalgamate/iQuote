import { useEffect, useState, type FormEvent } from 'react'
import { apiRequest, downloadAuthenticatedFile, formatMoney } from './api'
import MarketplaceCommercialAdmin from './MarketplaceCommercialAdmin'
import PwaControls from './PwaControls'
import IndustryPacksAdmin from './IndustryPacksAdmin'
import './Workspace.css'

type WorkspaceRow = {
  id: string
  status: string
  archivedAt?: string | null
  archivedByEmail?: string | null
  archiveReason?: string | null
  statusBeforeArchive?: string | null
  unarchivedAt?: string | null
  unarchivedByEmail?: string | null
  name: string
  email: string | null
  country: string | null
  businessType: string | null
  currency: string
  createdAt: string
  owner: { id: string; name: string; email: string; createdAt: string }
  subscription: { plan: string; status: string; trialEndsAt: string; simulated: boolean } | null
  quoteCount: number
  totalQuotedValue: number
  customerCount: number
}
type WorkspaceDetailData = {
  workspace: WorkspaceRow & {
    phone: string | null
    website: string | null
    owner: WorkspaceRow['owner'] & { mfaEnabled: boolean }
    suspendedAt: string | null
    suspendedByEmail: string | null
    suspensionReason: string | null
    suspensionCode?: string | null
    restoredAt: string | null
    restoredByEmail: string | null
    subscription: (NonNullable<WorkspaceRow['subscription']> & { billingInterval: string }) | null
    members: Array<{ id: string; name: string; email: string; role: string; teamRole: string; createdAt: string }>
    metrics: { quoteCount: number; customerCount: number; jobCount: number; invoiceCount: number; totalQuotedValue: number }
  }
  recentQuotes: Array<{ id: string; documentNumber: string; status: string; currency: string; total: number; updatedAt: string; customer: { name: string }; delivery: { status: string; sentAt: string | null; deliveredAt: string | null; bouncedAt: string | null; errorMessage: string | null } | null }>
  recentJobs: Array<{ id: string; title: string; status: string; currency: string; updatedAt: string }>
  recentInvoices: Array<{ id: string; invoiceNumber: string; status: string; currency: string; total: number; amountPaid: number; balanceDue: number; updatedAt: string }>
}

type AuditEvent = {
  id: string
  actorEmail: string
  action: string
  targetType: string
  targetId: string | null
  summary: string
  metadata: { reason?: string } | null
  ipAddress: string | null
  userAgent: string | null
  createdAt: string
}
type PaginatedAudit = { events: AuditEvent[]; totalCount: number; hasMore: boolean }
type AdminAccount = { id: string; name: string; email: string; role: string; mfaEnabled: boolean; createdAt: string; workspace: { id: string; name: string | null; status: string } | null; activeSessionCount: number }
type AdminSession = { id: string; createdAt: string; expiresAt: string; deviceType: string; deviceLabel: string | null; ipAddress: string | null; lastSeenAt: string; mfaVerifiedAt: string | null }
type PaginatedUsers = { users: AdminAccount[]; totalCount: number; hasMore: boolean }
type OperationsSnapshot = {
  checkedAt: string
  uptimeSeconds: number
  database: string
  emailProvider: string
  emailProviderHealth: string
  sender: string
  webhookSecret: string
  deliveryCounts24h: Record<string, number>
  deliveryCounts7d: Record<string, number>
  incidents: Array<{ id: string; status: string; recipientEmail: string; errorMessage: string | null; createdAt: string; quote: { id: string; documentNumber: string; organisation: { id: string; name: string } } }>
  webhook: { latest: { source: string; eventType: string; processingStatus: string; processingError: string | null; receivedAt: string; processedAt: string | null } | null; events24h: number; failures24h: number; failures: Array<{ id: string; source: string; eventType: string; processingError: string | null; receivedAt: string }> }
  ocr: { configured: boolean; photoConfigured: boolean; scannedPdfConfigured: boolean; engine: string; engineVersion: string | null; pdfRendererConfigured: boolean; maxPdfPages: number }
}
type PlatformNcbaConfig = { configured: boolean; source: 'ADMIN' | 'ENVIRONMENT' | 'UNSET'; username: string; paybillNumber: string; tillAccountNumber: string; secretConfigured: boolean; encryptionReady: boolean; updatedAt: string | null }
type PlatformReport = {
  range: string
  from: string
  to: string
  bucket: string
  currencyTotals: Array<{ currency: string; quoted: number; invoiced: number; invoicePaid: number; receivables: number; paymentsRecorded: number }>
  periods: Array<{ bucket: string; currency: string; quoteCount: number; quoted: number; invoiceCount: number; invoiced: number; paymentCount: number; paymentsRecorded: number }>
  reconciliation: { issueCount: number; invoices: Array<{ id: string; organisation: string; invoiceNumber: string; currency: string; invoiceTotal: number; invoicePaid: number; paymentEvents: number; balanceDue: number; updatedAt: string }> }
}
type PlatformRevenue = {
  range: string
  from: string
  to: string
  collected: Array<{ currency: string; amount: number; payments: number }>
  paymentStates: Array<{ status: string; count: number }>
  subscriptions: Array<{ status: string; count: number }>
  activeUsers: number
  activeSessions: number
  devices: Array<{ type: string; count: number }>
  issues: { failedWebhooks: number; deliveryIssues: number; subscriberInvoiceReconciliation: number }
  recentPayments: Array<{ id: string; plan: string; amount: number; currency: string; paidAt: string | null; providerReference: string | null; organisation: { id: string; name: string | null; owner: { name: string; email: string } } }>
}

type PlatformPlanPrice = { plan: string; amount: number | null; currency: string; source: 'ADMIN' | 'ENVIRONMENT' | 'UNSET' }

type User = { id: string; name: string; email: string; role: string }

type MarketplaceAdminProfile = {
  id: string
  role: 'BUYER' | 'SUPPLIER' | 'BOTH'
  verificationStatus: 'UNVERIFIED' | 'VERIFIED' | 'REJECTED' | 'SUSPENDED'
  displayName: string | null
  serviceCategories: string[]
  createdAt: string
  organisation: { id: string; name: string | null }
}
type MarketplaceProfilesResponse = { profiles: MarketplaceAdminProfile[]; totalCount: number; hasMore: boolean }
type MarketplaceAdminDispute = {
  id: string
  purchaseOrderId: string
  type: string
  description: string
  status: 'OPEN' | 'UNDER_REVIEW' | 'RESOLVED' | 'ESCALATED'
  createdAt: string
  resolvedAt: string | null
  purchaseOrder: {
    id: string
    poNumber: string
    status: string
    currency: string
    total: string
    supplierOrgId: string
    organisation: { id: string; name: string | null }
  }
  messages: Array<{ id: string; authorName: string; authorRole: string; body: string; createdAt: string }>
  attachments: Array<{ id: string; originalFilename: string; mimeType: string; sizeBytes: number; uploaderName: string; createdAt: string }>
}
type MarketplaceDisputesResponse = { disputes: MarketplaceAdminDispute[]; totalCount: number; hasMore: boolean }

type AdminRfq = {
  id: string
  organisationId: string
  title: string
  description: string | null
  category: string
  location: string | null
  currency: string
  budgetAmount: string | number | null
  deadline: string | null
  status: 'DRAFT' | 'OPEN' | 'CLOSED' | 'AWARDED' | 'EXPIRED'
  archivedAt: string | null
  createdAt: string
  updatedAt: string
  lineItemCount: number
  invitationCount: number
  proposalCount: number
  organisation: { id: string; name: string | null; subdomain: string | null } | null
  guestRequest: { id: string; name: string | null; email: string | null; phone: string | null; source: string } | null
}
type AdminRfqDetail = AdminRfq & {
  lineItems: Array<{ id: string; description: string; quantity: string | number; unit: string | null }>
  invitations: Array<{
    id: string
    status: string
    supplierOrgId: string
    supplierName: string | null
    proposal: { id: string; status: string; total: string | number; currency: string; submittedAt: string | null } | null
  }>
}
type AdminRfqsResponse = { rfqs: AdminRfq[]; totalCount: number; counts: Record<string, number>; page: number; limit: number; hasMore: boolean }

type AdminRequestRow = {
  id: string
  kind: 'BOOKSHOP' | 'SCOPE'
  scope: string
  reference: string
  requester: string
  phone: string
  detail: string | null
  location: string
  context: string | null
  status: 'NEW' | 'REVIEWING' | 'QUOTED' | 'CLOSED'
  source: string
  hasAttachment: boolean
  createdAt: string
  organisationId: string
  organisationName: string | null
  organisationSubdomain: string | null
}
type AdminRequestsResponse = { requests: AdminRequestRow[]; totalCount: number; page: number; limit: number; hasMore: boolean }

const ADMIN_REQUEST_STATUSES = ['NEW', 'REVIEWING', 'QUOTED', 'CLOSED'] as const
type AdminRfqAction =
  | { type: 'status'; status: 'OPEN' | 'CLOSED'; label: string; busyLabel: string }
  | { type: 'delete'; label: string; busyLabel: string }
  | { type: 'archive' | 'restore'; label: string; busyLabel: string }

const ADMIN_RFQ_ACTIONS: Record<string, AdminRfqAction[]> = {
  DRAFT: [
    { type: 'status', status: 'OPEN', label: 'Publish', busyLabel: 'Publishing…' },
    { type: 'delete', label: 'Delete', busyLabel: 'Deleting…' },
  ],
  OPEN: [
    { type: 'status', status: 'CLOSED', label: 'Close', busyLabel: 'Closing…' },
    { type: 'delete', label: 'Delete', busyLabel: 'Deleting…' },
  ],
  CLOSED: [
    { type: 'status', status: 'OPEN', label: 'Reopen', busyLabel: 'Reopening…' },
    { type: 'delete', label: 'Delete', busyLabel: 'Deleting…' },
  ],
  EXPIRED: [
    { type: 'status', status: 'OPEN', label: 'Reopen', busyLabel: 'Reopening…' },
    { type: 'delete', label: 'Delete', busyLabel: 'Deleting…' },
  ],
  AWARDED: [
    { type: 'delete', label: 'Delete', busyLabel: 'Deleting…' },
  ],
}

const getAdminRfqActions = (rfq: AdminRfq): AdminRfqAction[] => rfq.archivedAt
  ? [
      { type: 'restore', label: 'Restore', busyLabel: 'Restoring…' },
      { type: 'delete', label: 'Delete', busyLabel: 'Deleting…' },
    ]
  : [
      ...(ADMIN_RFQ_ACTIONS[rfq.status] ?? []),
      { type: 'archive', label: 'Archive', busyLabel: 'Archiving…' },
    ]
const getAdminRfqActionKey = (action: AdminRfqAction) => action.type === 'status' ? `${action.type}:${action.status}` : action.type

type SuperadminPage = 'revenue' | 'workspaces' | 'accounts' | 'settings' | 'reports' | 'marketplace'
type MarketplaceAdminTab = 'profiles' | 'disputes' | 'rfqs' | 'requests' | 'commercial'
type PlatformSettingsSection = 'operations' | 'billing' | 'industry' | 'communications' | 'system'
type PlatformWhatsAppState = { status: 'DISCONNECTED' | 'CONNECTING' | 'CONNECTED' | 'RECONNECTING'; phoneNumber: string | null; connectedAt: string | null; lastError: string | null; qrImage: string | null; encryptionReady: boolean }

type PaginatedWorkspaces = { workspaces: WorkspaceRow[]; totalCount: number; hasMore: boolean }
type WorkspaceColumnKey = 'business' | 'owner' | 'country' | 'status' | 'plan' | 'quotes' | 'value' | 'customers' | 'joined' | 'actions'
const WORKSPACE_COLUMN_OPTIONS: Array<{ key: WorkspaceColumnKey; label: string; weight: number }> = [
  { key: 'business', label: 'Business', weight: 1.7 }, { key: 'owner', label: 'Owner & email', weight: 1.8 },
  { key: 'country', label: 'Country', weight: .7 }, { key: 'status', label: 'Workspace status', weight: .85 },
  { key: 'plan', label: 'Plan', weight: .9 }, { key: 'quotes', label: 'Quotes', weight: .6 },
  { key: 'value', label: 'Value quoted', weight: 1 }, { key: 'customers', label: 'Customers', weight: .7 },
  { key: 'joined', label: 'Joined', weight: .85 }, { key: 'actions', label: 'Actions', weight: .55 },
]
const DEFAULT_WORKSPACE_COLUMNS: WorkspaceColumnKey[] = ['business', 'owner', 'status', 'plan', 'actions']

const BILLING_PLAN_NAMES = ['STARTER', 'GROWTH', 'TEAM'] as const

function planBadgeClass(status: string) {
  if (status === 'TRIALING') return 'plan-badge plan-trial'
  if (status === 'ACTIVE') return 'plan-badge plan-active'
  if (status === 'PAST_DUE') return 'plan-badge plan-pastdue'
  if (status === 'CANCELLED') return 'plan-badge plan-cancelled'
  return 'plan-badge'
}

function trialStatus(org: WorkspaceRow): string {
  if (!org.subscription) return 'No plan'
  const sub = org.subscription
  if (sub.status === 'TRIALING') {
    const ends = new Date(sub.trialEndsAt)
    const now = new Date()
    const daysLeft = Math.max(0, Math.ceil((ends.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)))
    return `Trial · ${daysLeft}d left`
  }
  return sub.status.charAt(0) + sub.status.slice(1).toLowerCase()
}

export default function SuperadminDashboard({ user, onLogout }: { user: User; onLogout: () => void }) {
  const [page, setPage] = useState<SuperadminPage>('revenue')
  const [settingsSection, setSettingsSection] = useState<PlatformSettingsSection>('operations')
  const [workspaces, setWorkspaces] = useState<WorkspaceRow[]>([])
  const [workspacesHasMore, setWorkspacesHasMore] = useState(false)
  const [workspacesTotal, setWorkspacesTotal] = useState(0)
  const [workspaceDetail, setWorkspaceDetail] = useState<WorkspaceDetailData | null>(null)
  const [workspaceDetailLoading, setWorkspaceDetailLoading] = useState(false)
  const [workspaceDrawerOpen, setWorkspaceDrawerOpen] = useState(false)
  const [paymentMessage, setPaymentMessage] = useState('')

  // Success toasts clear themselves so a stale "Payment recorded" never
  // sits next to a later, unrelated action.
  useEffect(() => {
    if (!paymentMessage) return
    const timer = window.setTimeout(() => setPaymentMessage(''), 8000)
    return () => window.clearTimeout(timer)
  }, [paymentMessage])

  useEffect(() => {
    if (!workspaceDrawerOpen) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setWorkspaceDrawerOpen(false)
        setWorkspaceDetail(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [workspaceDrawerOpen])
  const [workspaceSearchLoading, setWorkspaceSearchLoading] = useState(false)
  const [workspaceActionBusy, setWorkspaceActionBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [workspaceStatusFilter, setWorkspaceStatusFilter] = useState('CURRENT')
  const [workspaceColumns, setWorkspaceColumns] = useState<WorkspaceColumnKey[]>(() => {
    try {
      const stored = JSON.parse(localStorage.getItem('iquote-superadmin-workspace-columns') ?? 'null')
      if (!Array.isArray(stored)) return DEFAULT_WORKSPACE_COLUMNS
      const valid = stored.filter((key): key is WorkspaceColumnKey => WORKSPACE_COLUMN_OPTIONS.some((column) => column.key === key))
      return [...new Set<WorkspaceColumnKey>(['business', ...valid, 'actions'])]
    } catch { return DEFAULT_WORKSPACE_COLUMNS }
  })
  const [mfaEnabled, setMfaEnabled] = useState(false)
  const [mfaSecret, setMfaSecret] = useState('')
  const [mfaCode, setMfaCode] = useState('')
  const [mfaMessage, setMfaMessage] = useState('')
  const [mfaBusy, setMfaBusy] = useState(false)
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([])
  const [auditTotal, setAuditTotal] = useState(0)
  const [auditHasMore, setAuditHasMore] = useState(false)
  const [auditSearch, setAuditSearch] = useState('')
  const [auditLoading, setAuditLoading] = useState(false)
  const [adminUsers, setAdminUsers] = useState<AdminAccount[]>([])
  const [accountsTotal, setAccountsTotal] = useState(0)
  const [accountsHasMore, setAccountsHasMore] = useState(false)
  const [accountSearch, setAccountSearch] = useState('')
  const [accountsLoading, setAccountsLoading] = useState(false)
  const [selectedAccount, setSelectedAccount] = useState<AdminAccount | null>(null)
  const [accountSessions, setAccountSessions] = useState<AdminSession[]>([])
  const [operations, setOperations] = useState<OperationsSnapshot | null>(null)
  const [operationsLoading, setOperationsLoading] = useState(false)
  const [ncbaConfig, setNcbaConfig] = useState<PlatformNcbaConfig | null>(null)
  const [platformWhatsApp, setPlatformWhatsApp] = useState<PlatformWhatsAppState | null>(null)
  const [platformWhatsAppBusy, setPlatformWhatsAppBusy] = useState(false)
  const [ncbaInputs, setNcbaInputs] = useState({ username: '', secret: '', paybillNumber: '', tillAccountNumber: '', reason: '' })
  const [ncbaBusy, setNcbaBusy] = useState(false)
  const [ncbaMessage, setNcbaMessage] = useState('')
  const [platformReport, setPlatformReport] = useState<PlatformReport | null>(null)
  const [platformReportRange, setPlatformReportRange] = useState('30d')
  const [platformReportLoading, setPlatformReportLoading] = useState(false)
  const [platformRevenue, setPlatformRevenue] = useState<PlatformRevenue | null>(null)
  const [platformRevenueRange, setPlatformRevenueRange] = useState('30d')
  const [platformRevenueLoading, setPlatformRevenueLoading] = useState(false)
  const [planPrices, setPlanPrices] = useState<PlatformPlanPrice[]>([])
  const [priceInputs, setPriceInputs] = useState<Record<string, string>>({ STARTER: '', GROWTH: '', TEAM: '' })
  const [priceReason, setPriceReason] = useState('')
  const [priceMessage, setPriceMessage] = useState('')
  const [priceBusy, setPriceBusy] = useState(false)
  const [updateFeature, setUpdateFeature] = useState('')
  const [updateTitle, setUpdateTitle] = useState('')
  const [updateDetails, setUpdateDetails] = useState('')
  const [updateMessage, setUpdateMessage] = useState('')
  const [updateBusy, setUpdateBusy] = useState(false)
  const [marketplaceProfiles, setMarketplaceProfiles] = useState<MarketplaceAdminProfile[]>([])
  const [marketplaceProfilesTotal, setMarketplaceProfilesTotal] = useState(0)
  const [marketplaceProfilesHasMore, setMarketplaceProfilesHasMore] = useState(false)
  const [marketplaceProfilesLoading, setMarketplaceProfilesLoading] = useState(false)
  const [marketplaceStatusFilter, setMarketplaceStatusFilter] = useState('ALL')
  const [marketplaceRoleFilter, setMarketplaceRoleFilter] = useState('ALL')
  const [marketplacePage, setMarketplacePage] = useState(1)
  const [marketplaceActionId, setMarketplaceActionId] = useState('')
  const [marketplaceAdminTab, setMarketplaceAdminTab] = useState<MarketplaceAdminTab>('profiles')
  const [adminRfqs, setAdminRfqs] = useState<AdminRfq[]>([])
  const [adminRfqsTotal, setAdminRfqsTotal] = useState(0)
  const [adminRfqsHasMore, setAdminRfqsHasMore] = useState(false)
  const [adminRfqsCounts, setAdminRfqsCounts] = useState<Record<string, number>>({})
  const [adminRfqsLoading, setAdminRfqsLoading] = useState(false)
  const [adminRfqStatusFilter, setAdminRfqStatusFilter] = useState('ALL')
  const [adminRfqPage, setAdminRfqPage] = useState(1)
  const [adminRfqActionId, setAdminRfqActionId] = useState('')
  const [adminRfqActionKey, setAdminRfqActionKey] = useState('')
  const [adminRfqDetail, setAdminRfqDetail] = useState<AdminRfqDetail | null>(null)
  const [adminRfqDetailLoading, setAdminRfqDetailLoading] = useState(false)
  const [adminRequests, setAdminRequests] = useState<AdminRequestRow[]>([])
  const [adminRequestsTotal, setAdminRequestsTotal] = useState(0)
  const [adminRequestsHasMore, setAdminRequestsHasMore] = useState(false)
  const [adminRequestsLoading, setAdminRequestsLoading] = useState(false)
  const [adminRequestKindFilter, setAdminRequestKindFilter] = useState('ALL')
  const [adminRequestStatusFilter, setAdminRequestStatusFilter] = useState('ALL')
  const [adminRequestPage, setAdminRequestPage] = useState(1)
  const [adminRequestActionKey, setAdminRequestActionKey] = useState('')
  const [adminRequestMessage, setAdminRequestMessage] = useState('')
  const [marketplaceDisputes, setMarketplaceDisputes] = useState<MarketplaceAdminDispute[]>([])
  const [marketplaceDisputesTotal, setMarketplaceDisputesTotal] = useState(0)
  const [marketplaceDisputesHasMore, setMarketplaceDisputesHasMore] = useState(false)
  const [marketplaceDisputesLoading, setMarketplaceDisputesLoading] = useState(false)
  const [marketplaceDisputeStatusFilter, setMarketplaceDisputeStatusFilter] = useState('ALL')
  const [marketplaceDisputePage, setMarketplaceDisputePage] = useState(1)
  const [marketplaceDisputeActionId, setMarketplaceDisputeActionId] = useState('')
  const [selectedMarketplaceDisputeId, setSelectedMarketplaceDisputeId] = useState('')
  const [marketplaceDisputeMessage, setMarketplaceDisputeMessage] = useState('')

  // "Act as business" — a superadmin opens a workspace in the product itself to reproduce
  // a problem. The picker is searchable and every row has its own log-in action.
  const [actAsOpen, setActAsOpen] = useState(false)
  const [actAsQuery, setActAsQuery] = useState('')
  const [actAsResults, setActAsResults] = useState<WorkspaceRow[]>([])
  const [actAsLoading, setActAsLoading] = useState(false)
  const [actAsBusyId, setActAsBusyId] = useState('')
  const [actAsReason, setActAsReason] = useState('')
  const [actAsError, setActAsError] = useState('')

  const WORKSPACE_PAGE_SIZE = 50
  const loadAll = async () => {
    const wsRes = await apiRequest<PaginatedWorkspaces>(`/api/superadmin/workspaces?limit=${WORKSPACE_PAGE_SIZE}&status=${encodeURIComponent(workspaceStatusFilter)}`)
    setWorkspaces(wsRes.workspaces)
    setWorkspacesHasMore(wsRes.hasMore)
    setWorkspacesTotal(wsRes.totalCount)
  }

  const openActAs = () => {
    setActAsOpen(true)
    setActAsError('')
    setActAsReason('')
  }

  const closeActAs = () => {
    setActAsOpen(false)
    setActAsQuery('')
    setActAsResults([])
    setActAsError('')
    setActAsBusyId('')
  }

  // Search is debounced so typing does not fire a request per keystroke.
  useEffect(() => {
    if (!actAsOpen) return
    let cancelled = false
    setActAsLoading(true)
    const timer = window.setTimeout(() => {
      const query = new URLSearchParams({ limit: '25', status: 'ALL' })
      const term = actAsQuery.trim()
      if (term) query.set('q', term)
      apiRequest<PaginatedWorkspaces>(`/api/superadmin/workspaces?${query}`)
        .then((result) => { if (!cancelled) setActAsResults(result.workspaces) })
        .catch((err) => { if (!cancelled) setActAsError(err instanceof Error ? err.message : 'Could not load workspaces.') })
        .finally(() => { if (!cancelled) setActAsLoading(false) })
    }, 220)
    return () => { cancelled = true; window.clearTimeout(timer) }
  }, [actAsOpen, actAsQuery])

  const loginAsBusiness = async (workspace: WorkspaceRow) => {
    setActAsBusyId(workspace.id)
    setActAsError('')
    try {
      await apiRequest('/api/superadmin/act-as', {
        method: 'POST',
        body: JSON.stringify({ organisationId: workspace.id, reason: actAsReason.trim() }),
      })
      // Full reload so every workspace query starts against the new active organisation.
      window.location.replace('/')
    } catch (err) {
      setActAsError(err instanceof Error ? err.message : 'Could not open that workspace.')
      setActAsBusyId('')
    }
  }

  const loadMarketplaceProfiles = async (page = 1, append = false) => {
    setMarketplaceProfilesLoading(true)
    try {
      const query = new URLSearchParams({ page: String(page), limit: '25' })
      if (marketplaceStatusFilter !== 'ALL') query.set('status', marketplaceStatusFilter)
      if (marketplaceRoleFilter !== 'ALL') query.set('role', marketplaceRoleFilter)
      const result = await apiRequest<MarketplaceProfilesResponse>(`/api/superadmin/marketplace/profiles?${query}`)
      setMarketplaceProfiles((current) => append ? [...current, ...result.profiles] : result.profiles)
      setMarketplaceProfilesTotal(result.totalCount)
      setMarketplaceProfilesHasMore(result.hasMore)
      setMarketplacePage(page)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load marketplace profiles.')
    } finally {
      setMarketplaceProfilesLoading(false)
    }
  }

  const loadMarketplaceDisputes = async (page = 1, append = false) => {
    setMarketplaceDisputesLoading(true)
    try {
      const query = new URLSearchParams({ page: String(page), limit: '25' })
      if (marketplaceDisputeStatusFilter !== 'ALL') query.set('status', marketplaceDisputeStatusFilter)
      const result = await apiRequest<MarketplaceDisputesResponse>(`/api/superadmin/marketplace/disputes?${query}`)
      setMarketplaceDisputes((current) => append ? [...current, ...result.disputes] : result.disputes)
      setMarketplaceDisputesTotal(result.totalCount)
      setMarketplaceDisputesHasMore(result.hasMore)
      setMarketplaceDisputePage(page)
      if (selectedMarketplaceDisputeId && !append && !result.disputes.some((item) => item.id === selectedMarketplaceDisputeId)) {
        setSelectedMarketplaceDisputeId('')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load marketplace disputes.')
    } finally {
      setMarketplaceDisputesLoading(false)
    }
  }

  const updateMarketplaceDispute = async (dispute: MarketplaceAdminDispute, status: MarketplaceAdminDispute['status']) => {
    setMarketplaceDisputeActionId(dispute.id)
    setError('')
    try {
      const result = await apiRequest<{ dispute: MarketplaceAdminDispute }>(`/api/superadmin/marketplace/disputes/${encodeURIComponent(dispute.id)}/status`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      })
      setMarketplaceDisputes((current) => current.map((item) => item.id === dispute.id ? result.dispute : item))
      if (marketplaceDisputeStatusFilter !== 'ALL' && status !== marketplaceDisputeStatusFilter) {
        await loadMarketplaceDisputes(1)
        setSelectedMarketplaceDisputeId('')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update this dispute.')
    } finally {
      setMarketplaceDisputeActionId('')
    }
  }

  const loadAdminRfqs = async (page = 1, append = false) => {
    setAdminRfqsLoading(true)
    try {
      const query = new URLSearchParams({ page: String(page), limit: '25' })
      if (adminRfqStatusFilter === 'ARCHIVED') query.set('archived', 'true')
      else if (adminRfqStatusFilter !== 'ALL') query.set('status', adminRfqStatusFilter)
      const result = await apiRequest<AdminRfqsResponse>(`/api/superadmin/marketplace/rfqs?${query}`)
      setAdminRfqs((current) => append ? [...current, ...result.rfqs] : result.rfqs)
      setAdminRfqsTotal(result.totalCount)
      if (result.counts) setAdminRfqsCounts(result.counts)
      setAdminRfqsHasMore(result.hasMore)
      setAdminRfqPage(page)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load RFQs.')
    } finally {
      setAdminRfqsLoading(false)
    }
  }

  // Per-status totals must cover every status even while a filter is active,
  // so they come from an unfiltered request rather than the filtered list above.
  const loadAdminRfqCounts = async () => {
    try {
      const query = new URLSearchParams({ page: '1', limit: '1' })
      const result = await apiRequest<AdminRfqsResponse>(`/api/superadmin/marketplace/rfqs?${query}`)
      if (result.counts) setAdminRfqsCounts(result.counts)
    } catch {
      /* Totals are a convenience; the filtered list already reports its own count. */
    }
  }

  const openAdminRfq = async (rfqId: string) => {
    setAdminRfqDetailLoading(true)
    setAdminRfqDetail(null)
    setError('')
    try {
      const result = await apiRequest<{ rfq: AdminRfqDetail }>(`/api/superadmin/marketplace/rfqs/${encodeURIComponent(rfqId)}`)
      setAdminRfqDetail(result.rfq)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load this RFQ.')
    } finally {
      setAdminRfqDetailLoading(false)
    }
  }

  const updateAdminRfqStatus = async (rfq: AdminRfq, status: 'OPEN' | 'CLOSED') => {
    setAdminRfqActionId(rfq.id)
    setAdminRfqActionKey(`status:${status}`)
    setError('')
    try {
      const result = await apiRequest<{ rfq: AdminRfq }>(`/api/superadmin/marketplace/rfqs/${encodeURIComponent(rfq.id)}/status`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      })
      setAdminRfqs((current) => current.map((item) => item.id === rfq.id ? { ...item, ...result.rfq } : item))
      setAdminRfqDetail((current) => current && current.id === rfq.id ? { ...current, ...result.rfq } : current)
      if (adminRfqStatusFilter !== 'ALL' && status !== adminRfqStatusFilter) {
        await loadAdminRfqs(1)
      }
      // Refresh status totals without disturbing the page the admin is looking at.
      void loadAdminRfqCounts()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update this RFQ.')
    } finally {
      setAdminRfqActionId('')
      setAdminRfqActionKey('')
    }
  }

  const deleteAdminRfq = async (rfq: AdminRfq) => {
    if (!window.confirm(`Permanently delete RFQ "${rfq.title || 'Untitled RFQ'}"? This cannot be undone.`)) return
    setAdminRfqActionId(rfq.id)
    setAdminRfqActionKey('delete')
    setError('')
    try {
      await apiRequest<{ ok: boolean }>(`/api/superadmin/marketplace/rfqs/${encodeURIComponent(rfq.id)}`, { method: 'DELETE' })
      setAdminRfqs((current) => current.filter((item) => item.id !== rfq.id))
      setAdminRfqDetail((current) => current && current.id === rfq.id ? null : current)
      setAdminRfqsTotal((count) => Math.max(0, count - 1))
      void loadAdminRfqCounts()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete this RFQ.')
    } finally {
      setAdminRfqActionId('')
      setAdminRfqActionKey('')
    }
  }

  const updateAdminRfqArchive = async (rfq: AdminRfq, operation: 'archive' | 'restore') => {
    setAdminRfqActionId(rfq.id)
    setAdminRfqActionKey(operation)
    setError('')
    try {
      const result = await apiRequest<{ rfq: { archivedAt: string | null } }>(
        `/api/superadmin/marketplace/rfqs/${encodeURIComponent(rfq.id)}/${operation}`,
        { method: 'POST' },
      )
      setAdminRfqs((current) => current.filter((item) => item.id !== rfq.id))
      setAdminRfqDetail((current) => current && current.id === rfq.id ? { ...current, archivedAt: result.rfq.archivedAt } : current)
      setAdminRfqsTotal((count) => Math.max(0, count - 1))
      void loadAdminRfqCounts()
    } catch (err) {
      setError(err instanceof Error ? err.message : `Could not ${operation} this RFQ.`)
    } finally {
      setAdminRfqActionId('')
      setAdminRfqActionKey('')
    }
  }

  const runAdminRfqAction = async (rfq: AdminRfq, action: AdminRfqAction) => {
    if (action.type === 'status') await updateAdminRfqStatus(rfq, action.status)
    else if (action.type === 'delete') await deleteAdminRfq(rfq)
    else await updateAdminRfqArchive(rfq, action.type)
  }

  const loadAdminRequests = async (page = 1, append = false) => {
    setAdminRequestsLoading(true)
    try {
      const query = new URLSearchParams({ page: String(page), limit: '25' })
      if (adminRequestKindFilter !== 'ALL') query.set('kind', adminRequestKindFilter)
      if (adminRequestStatusFilter !== 'ALL') query.set('status', adminRequestStatusFilter)
      const result = await apiRequest<AdminRequestsResponse>(`/api/superadmin/requests?${query}`)
      setAdminRequests((current) => append ? [...current, ...result.requests] : result.requests)
      setAdminRequestsTotal(result.totalCount)
      setAdminRequestsHasMore(result.hasMore)
      setAdminRequestPage(page)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load requests.')
    } finally {
      setAdminRequestsLoading(false)
    }
  }

  const updateAdminRequestStatus = async (request: AdminRequestRow, status: AdminRequestRow['status']) => {
    const key = `${request.kind}:${request.id}`
    setAdminRequestActionKey(key)
    setAdminRequestMessage('')
    setError('')
    try {
      await apiRequest(`/api/superadmin/requests/${request.kind.toLowerCase()}/${encodeURIComponent(request.id)}/status`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      })
      setAdminRequests((current) => current.map((item) => item.kind === request.kind && item.id === request.id ? { ...item, status } : item))
      setAdminRequestMessage(`${request.reference} moved to ${status.replaceAll('_', ' ').toLowerCase()}.`)
      if (adminRequestStatusFilter !== 'ALL' && status !== adminRequestStatusFilter) {
        await loadAdminRequests(1)
      }
    } catch (err) {
      // Put the row's picker back to the stored status; re-render from the server list.
      await loadAdminRequests(adminRequestPage)
      setError(err instanceof Error ? err.message : 'Could not update this request.')
    } finally {
      setAdminRequestActionKey('')
    }
  }

  const sendMarketplaceDisputeMessage = async (dispute: MarketplaceAdminDispute) => {
    const body = marketplaceDisputeMessage.trim()
    if (!body) return
    setMarketplaceDisputeActionId(dispute.id)
    setError('')
    try {
      const result = await apiRequest<{ dispute: MarketplaceAdminDispute }>(`/api/marketplace/disputes/${encodeURIComponent(dispute.id)}/messages`, {
        method: 'POST',
        body: JSON.stringify({ body }),
      })
      setMarketplaceDisputes((current) => current.map((item) => item.id === dispute.id ? result.dispute : item))
      setMarketplaceDisputeMessage('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send this dispute update.')
    } finally {
      setMarketplaceDisputeActionId('')
    }
  }

  const downloadMarketplaceEvidence = async (dispute: MarketplaceAdminDispute, attachment: MarketplaceAdminDispute['attachments'][number]) => {
    try {
      await downloadAuthenticatedFile(
        `/api/marketplace/disputes/${encodeURIComponent(dispute.id)}/attachments/${encodeURIComponent(attachment.id)}`,
        attachment.originalFilename,
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not download dispute evidence.')
    }
  }

  const updateMarketplaceProfile = async (profile: MarketplaceAdminProfile, action: 'verify' | 'reject') => {
    const enteredReason = action === 'reject' ? window.prompt('Enter a reason for rejecting this profile:') : null
    if (action === 'reject' && enteredReason === null) return
    const reason = enteredReason?.trim() ?? ''
    if (action === 'reject' && reason.length < 5) {
      setError('Enter a rejection reason with at least five characters.')
      return
    }
    if (action === 'verify' && !window.confirm(`Verify the marketplace profile for ${profile.organisation.name ?? profile.displayName ?? 'this workspace'}?`)) return

    setMarketplaceActionId(profile.id)
    setError('')
    try {
      await apiRequest(`/api/superadmin/marketplace/profiles/${encodeURIComponent(profile.id)}/${action}`, {
        method: 'POST',
        ...(action === 'reject' ? { body: JSON.stringify({ reason }) } : {}),
      })
      await loadMarketplaceProfiles(marketplacePage)
    } catch (err) {
      setError(err instanceof Error ? err.message : `Could not ${action} this marketplace profile.`)
    } finally {
      setMarketplaceActionId('')
    }
  }

  const loadPlatformRevenue = async (range = platformRevenueRange) => {
    setPlatformRevenueLoading(true)
    try { setPlatformRevenue(await apiRequest<PlatformRevenue>(`/api/superadmin/revenue?range=${encodeURIComponent(range)}`)) }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not load platform revenue.') }
    finally { setPlatformRevenueLoading(false) }
  }

  const loadOperations = async () => {
    setOperationsLoading(true)
    try {
      setOperations(await apiRequest<OperationsSnapshot>('/api/superadmin/operations'))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load platform operations.')
    } finally { setOperationsLoading(false) }
  }

  const loadNcbaConfig = async () => {
    try {
      const result = await apiRequest<PlatformNcbaConfig>('/api/superadmin/billing/ncba')
      setNcbaConfig(result)
      setNcbaInputs((current) => ({ ...current, username: result.username, paybillNumber: result.paybillNumber, tillAccountNumber: result.tillAccountNumber }))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load NCBA billing configuration.')
    }
  }

  const loadPlatformWhatsApp = async () => {
    try { setPlatformWhatsApp(await apiRequest<PlatformWhatsAppState>('/api/superadmin/whatsapp')) }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not load the platform WhatsApp connection.') }
  }

  const connectPlatformWhatsApp = async () => {
    setPlatformWhatsAppBusy(true)
    setError('')
    try { setPlatformWhatsApp(await apiRequest<PlatformWhatsAppState>('/api/superadmin/whatsapp/connect', { method: 'POST' })) }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not start WhatsApp pairing.') }
    finally { setPlatformWhatsAppBusy(false) }
  }

  const disconnectPlatformWhatsApp = async () => {
    setPlatformWhatsAppBusy(true)
    setError('')
    try {
      await apiRequest('/api/superadmin/whatsapp', { method: 'DELETE' })
      await loadPlatformWhatsApp()
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not disconnect platform WhatsApp.') }
    finally { setPlatformWhatsAppBusy(false) }
  }

  const saveNcbaConfig = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setNcbaBusy(true)
    setNcbaMessage('')
    setError('')
    try {
      await apiRequest<{ message: string }>('/api/superadmin/billing/ncba', { method: 'PUT', body: JSON.stringify(ncbaInputs) })
      setNcbaInputs((current) => ({ ...current, secret: '', reason: '' }))
      setNcbaMessage('NCBA billing credentials saved securely.')
      await loadNcbaConfig()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save NCBA billing configuration.')
    } finally { setNcbaBusy(false) }
  }

  const reprocessWebhook = async (id: string) => {
    const reason = window.prompt('Why are you reprocessing this webhook?')?.trim()
    if (!reason) return
    try {
      await apiRequest(`/api/superadmin/operations/webhooks/${encodeURIComponent(id)}/reprocess`, { method: 'POST', body: JSON.stringify({ reason }) })
      await loadOperations()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reprocess webhook.')
    }
  }

  const loadPlatformReport = async (range = platformReportRange) => {
    setPlatformReportLoading(true)
    try {
      setPlatformReport(await apiRequest<PlatformReport>(`/api/superadmin/reports?range=${encodeURIComponent(range)}`))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load platform financial reporting.')
    } finally { setPlatformReportLoading(false) }
  }

  const loadPlanPrices = async () => {
    try {
      const result = await apiRequest<{ prices: PlatformPlanPrice[] }>('/api/superadmin/billing/prices')
      setPlanPrices(result.prices)
      setPriceInputs(Object.fromEntries(result.prices.map((item) => [item.plan, item.amount === null ? '' : String(item.amount)])))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load plan prices.')
    }
  }

  const savePlanPrices = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setPriceBusy(true)
    setPriceMessage('')
    setError('')
    try {
      const result = await apiRequest<{ prices: PlatformPlanPrice[]; message: string }>('/api/superadmin/billing/prices', {
        method: 'PUT',
        body: JSON.stringify({
          reason: priceReason,
          prices: BILLING_PLAN_NAMES.map((plan) => ({ plan, amount: priceInputs[plan].trim() === '' ? null : Number(priceInputs[plan]) })),
        }),
      })
      setPlanPrices(result.prices)
      setPriceInputs(Object.fromEntries(result.prices.map((item) => [item.plan, item.amount === null ? '' : String(item.amount)])))
      setPriceReason('')
      setPriceMessage(result.message)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save plan prices.')
    } finally { setPriceBusy(false) }
  }

  const publishProductUpdate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setUpdateBusy(true)
    setUpdateMessage('')
    setError('')
    try {
      const result = await apiRequest<{ message: string }>('/api/superadmin/product-updates', {
        method: 'POST',
        body: JSON.stringify({ feature: updateFeature, title: updateTitle, details: updateDetails }),
      })
      setUpdateMessage(result.message)
      setUpdateFeature('')
      setUpdateTitle('')
      setUpdateDetails('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not publish the product update.')
    } finally { setUpdateBusy(false) }
  }

  useEffect(() => {
    loadAll()
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load dashboard data.'))
      .finally(() => setLoading(false))
  }, [])

  const handleRefresh = async () => {
    setRefreshing(true)
    setError('')
    try {
      await loadAll()
      if (page === 'settings' && settingsSection === 'operations') await loadOperations()
      if (page === 'reports') await loadPlatformReport()
      if (page === 'revenue') await loadPlatformRevenue()
      if (page === 'marketplace' && marketplaceAdminTab === 'profiles') await loadMarketplaceProfiles(marketplacePage)
      if (page === 'marketplace' && marketplaceAdminTab === 'disputes') await loadMarketplaceDisputes(marketplaceDisputePage)
      if (page === 'marketplace' && marketplaceAdminTab === 'rfqs') { await loadAdminRfqs(adminRfqPage); await loadAdminRfqCounts() }
      if (page === 'marketplace' && marketplaceAdminTab === 'requests') await loadAdminRequests(adminRequestPage)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to refresh data.')
    } finally {
      setRefreshing(false)
    }
  }

  const handleRetry = async () => {
    setLoading(true)
    setError('')
    try {
      await loadAll()
      if (page === 'marketplace' && marketplaceAdminTab === 'profiles') await loadMarketplaceProfiles(1)
      if (page === 'marketplace' && marketplaceAdminTab === 'disputes') await loadMarketplaceDisputes(1)
      if (page === 'marketplace' && marketplaceAdminTab === 'rfqs') await loadAdminRfqs(1)
      if (page === 'marketplace' && marketplaceAdminTab === 'requests') await loadAdminRequests(1)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard data.')
    } finally {
      setLoading(false)
    }
  }

  const loadMoreWorkspaces = async () => {
    setLoadingMore(true)
    try {
      const query = new URLSearchParams({ limit: String(WORKSPACE_PAGE_SIZE), offset: String(workspaces.length), status: workspaceStatusFilter, ...(search.trim() ? { q: search.trim() } : {}) })
      const res = await apiRequest<PaginatedWorkspaces>(`/api/superadmin/workspaces?${query}`)
      setWorkspaces((current) => [...current, ...res.workspaces])
      setWorkspacesHasMore(res.hasMore)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load more workspaces.')
    } finally {
      setLoadingMore(false)
    }
  }

  const openWorkspace = async (id: string, inDrawer = false) => {
    setWorkspaceDrawerOpen(inDrawer)
    setWorkspaceDetailLoading(true)
    setWorkspaceDetail(null)
    setError('')
    try {
      setWorkspaceDetail(await apiRequest<WorkspaceDetailData>(`/api/superadmin/workspaces/${encodeURIComponent(id)}`))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load workspace details.')
    } finally { setWorkspaceDetailLoading(false) }
  }

  const updateWorkspaceLifecycle = async (id: string, action: 'suspend' | 'restore' | 'archive' | 'unarchive', reason = '') => {
    setWorkspaceActionBusy(true)
    setError('')
    try {
      await apiRequest(`/api/superadmin/workspaces/${encodeURIComponent(id)}/${action}`, { method: 'POST', body: JSON.stringify(['suspend', 'archive'].includes(action) ? { reason } : {}) })
      await loadAll()
      await openWorkspace(id, workspaceDrawerOpen)
    } catch (err) {
      setError(err instanceof Error ? err.message : `Could not ${action} workspace.`)
    } finally { setWorkspaceActionBusy(false) }
  }

  const updateWorkspacePlan = async (id: string, plan: string, reason: string) => {
    setWorkspaceActionBusy(true)
    setError('')
    try {
      await apiRequest(`/api/superadmin/workspaces/${encodeURIComponent(id)}/plan`, { method: 'POST', body: JSON.stringify({ plan, reason }) })
      await loadAll()
      await openWorkspace(id, true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the workspace plan.')
    } finally { setWorkspaceActionBusy(false) }
  }

  const markWorkspacePaid = async (id: string, input: { plan: string; reason: string; extendFrom: 'LATEST' | 'NOW'; reopen: boolean }) => {
    setWorkspaceActionBusy(true)
    setError('')
    setPaymentMessage('')
    try {
      const result = await apiRequest<{ subscription: { currentPeriodEndsAt: string }; workspaceStatus: string; reopenedFrom: 'SUSPENDED' | 'ARCHIVED' | null }>(`/api/superadmin/workspaces/${encodeURIComponent(id)}/mark-paid`, { method: 'POST', body: JSON.stringify(input) })
      await loadAll()
      await openWorkspace(id, true)
      const ends = new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium' }).format(new Date(result.subscription.currentPeriodEndsAt))
      const reopened = result.reopenedFrom ? ` Workspace access reopened (was ${result.reopenedFrom.toLowerCase()}).` : result.workspaceStatus !== 'ACTIVE' ? ` Workspace access is still ${result.workspaceStatus.toLowerCase()}; restore it from the access panel.` : ''
      setPaymentMessage(`Payment recorded. Access runs to ${ends}.${reopened}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record the payment.')
    } finally { setWorkspaceActionBusy(false) }
  }

  const approveWorkspace = async (id: string, reason: string) => {    setWorkspaceActionBusy(true)
    setError('')
    try {
      await apiRequest(`/api/superadmin/workspaces/${encodeURIComponent(id)}/approve`, { method: 'POST', body: JSON.stringify({ reason }) })
      await loadAll()
      await openWorkspace(id, workspaceDrawerOpen)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not approve workspace.')
    } finally { setWorkspaceActionBusy(false) }
  }

  const permanentlyDeleteWorkspace = async (id: string, confirmName: string, reason: string) => {
    setWorkspaceActionBusy(true)
    setError('')
    try {
      const result = await apiRequest<{ storageCleanupPending: number }>(`/api/superadmin/workspaces/${encodeURIComponent(id)}/permanent-delete`, { method: 'POST', body: JSON.stringify({ confirmName, reason }) })
      setWorkspaceDrawerOpen(false)
      setWorkspaceDetail(null)
      await loadAll()
      if (result.storageCleanupPending > 0) setError(`Workspace data was deleted, but ${result.storageCleanupPending} uploaded file(s) need storage cleanup. Check the API logs.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not permanently delete the workspace.')
    } finally { setWorkspaceActionBusy(false) }
  }

  useEffect(() => {
    if (page !== 'workspaces' || (workspaceDetail && !workspaceDrawerOpen)) return
    const timer = window.setTimeout(async () => {
      setWorkspaceSearchLoading(true)
      try {
        const query = new URLSearchParams({ limit: String(WORKSPACE_PAGE_SIZE), status: workspaceStatusFilter, ...(search.trim() ? { q: search.trim() } : {}) })
        const result = await apiRequest<PaginatedWorkspaces>(`/api/superadmin/workspaces?${query}`)
        setWorkspaces(result.workspaces)
        setWorkspacesHasMore(result.hasMore)
        setWorkspacesTotal(result.totalCount)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Workspace search failed.')
      } finally { setWorkspaceSearchLoading(false) }
    }, 250)
    return () => window.clearTimeout(timer)
  }, [page, search, workspaceStatusFilter, workspaceDetail, workspaceDrawerOpen])

  useEffect(() => {
    if (page !== 'settings' || settingsSection !== 'system') return
    const timer = window.setTimeout(async () => {
      setAuditLoading(true)
      try {
        const query = new URLSearchParams({ limit: '50', ...(auditSearch.trim() ? { q: auditSearch.trim() } : {}) })
        const result = await apiRequest<PaginatedAudit>(`/api/superadmin/audit?${query}`)
        setAuditEvents(result.events)
        setAuditTotal(result.totalCount)
        setAuditHasMore(result.hasMore)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not load admin activity.')
      } finally { setAuditLoading(false) }
    }, 200)
    return () => window.clearTimeout(timer)
  }, [page, settingsSection, auditSearch])

  const loadMoreAudit = async () => {
    setAuditLoading(true)
    try {
      const query = new URLSearchParams({ limit: '50', offset: String(auditEvents.length), ...(auditSearch.trim() ? { q: auditSearch.trim() } : {}) })
      const result = await apiRequest<PaginatedAudit>(`/api/superadmin/audit?${query}`)
      setAuditEvents((current) => [...current, ...result.events])
      setAuditHasMore(result.hasMore)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load older admin activity.')
    } finally { setAuditLoading(false) }
  }

  const fetchAdminUsers = async (offset = 0, append = false) => {
    setAccountsLoading(true)
    try {
      const query = new URLSearchParams({ limit: '50', offset: String(offset), ...(accountSearch.trim() ? { q: accountSearch.trim() } : {}) })
      const result = await apiRequest<PaginatedUsers>(`/api/superadmin/users?${query}`)
      setAdminUsers((current) => append ? [...current, ...result.users] : result.users)
      setAccountsTotal(result.totalCount)
      setAccountsHasMore(result.hasMore)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load user accounts.')
    } finally { setAccountsLoading(false) }
  }

  const openAccountSessions = async (account: AdminAccount) => {
    setSelectedAccount(account)
    setAccountSessions([])
    setAccountsLoading(true)
    try {
      const result = await apiRequest<{ sessions: AdminSession[] }>(`/api/superadmin/users/${encodeURIComponent(account.id)}/sessions`)
      setAccountSessions(result.sessions)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load account sessions.')
    } finally { setAccountsLoading(false) }
  }

  const revokeAccountSession = async (account: AdminAccount, sessionId?: string) => {
    if (account.id === user.id) return setError('Your own current admin session cannot be revoked here.')
    const reason = window.prompt('Enter a reason for revoking access (required):')?.trim() ?? ''
    if (reason.length < 5) return
    if (!window.confirm(`Revoke ${sessionId ? 'this session' : 'all active sessions'} for ${account.email}?`)) return
    try {
      if (sessionId) await apiRequest(`/api/superadmin/users/${encodeURIComponent(account.id)}/sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE', body: JSON.stringify({ reason }) })
      else await apiRequest(`/api/superadmin/users/${encodeURIComponent(account.id)}/revoke-sessions`, { method: 'POST', body: JSON.stringify({ reason }) })
      await Promise.all([openAccountSessions(account), fetchAdminUsers()])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not revoke sessions.')
    }
  }

  useEffect(() => {
    if (page !== 'accounts' || selectedAccount) return
    const timer = window.setTimeout(() => void fetchAdminUsers(), 200)
    return () => window.clearTimeout(timer)
  }, [page, accountSearch, selectedAccount])

  useEffect(() => {
    if (page === 'settings' && settingsSection === 'operations') { void loadOperations(); void loadNcbaConfig() }
  }, [page, settingsSection])

  useEffect(() => {
    if (page === 'reports') void loadPlatformReport(platformReportRange)
  }, [page, platformReportRange])

  useEffect(() => {
    if (page === 'revenue') void loadPlatformRevenue(platformRevenueRange)
  }, [page, platformRevenueRange])

  useEffect(() => {
    if (page !== 'marketplace') return
    if (marketplaceAdminTab === 'commercial') return
    const timer = window.setTimeout(() => {
      if (marketplaceAdminTab === 'profiles') void loadMarketplaceProfiles(1)
      else if (marketplaceAdminTab === 'disputes') void loadMarketplaceDisputes(1)
      else if (marketplaceAdminTab === 'rfqs') { void loadAdminRfqs(1); void loadAdminRfqCounts() }
      else if (marketplaceAdminTab === 'requests') void loadAdminRequests(1)
    }, 150)
    return () => window.clearTimeout(timer)
  }, [page, marketplaceAdminTab, marketplaceStatusFilter, marketplaceRoleFilter, marketplaceDisputeStatusFilter, adminRfqStatusFilter, adminRequestKindFilter, adminRequestStatusFilter])

  useEffect(() => {
    if (page === 'settings' && settingsSection === 'billing') void loadPlanPrices()
  }, [page, settingsSection])

  useEffect(() => {
    if (page !== 'settings' || settingsSection !== 'communications') return
    void loadPlatformWhatsApp()
    const timer = window.setInterval(() => void loadPlatformWhatsApp(), 2500)
    return () => window.clearInterval(timer)
  }, [page, settingsSection])

  const filteredWorkspaces = workspaces
  const visibleWorkspaceColumns = WORKSPACE_COLUMN_OPTIONS.filter((column) => workspaceColumns.includes(column.key))
  const workspaceColumnWeight = visibleWorkspaceColumns.reduce((sum, column) => sum + column.weight, 0)
  const setWorkspaceColumnVisible = (key: WorkspaceColumnKey, visible: boolean) => {
    setWorkspaceColumns((current) => {
      const next = visible ? [...new Set([...current, key])] : current.filter((item) => item !== key)
      try { localStorage.setItem('iquote-superadmin-workspace-columns', JSON.stringify(next)) } catch { /* Column preferences remain available for this session. */ }
      return next
    })
  }
  const resetWorkspaceColumns = () => {
    setWorkspaceColumns(DEFAULT_WORKSPACE_COLUMNS)
    try { localStorage.removeItem('iquote-superadmin-workspace-columns') } catch { /* The default view remains active for this session. */ }
  }

  const selectMarketplaceAdminTab = (tab: MarketplaceAdminTab) => {
    if (tab === 'disputes') setSelectedMarketplaceDisputeId('')
    if (tab === 'rfqs') setAdminRfqDetail(null)
    if (tab === 'requests') setAdminRequestMessage('')
    setMarketplaceAdminTab(tab)
  }

  const heading = page === 'revenue' ? 'Dashboard' : page === 'workspaces' ? 'Workspace Management' : page === 'accounts' ? 'Users & devices' : page === 'settings' ? 'Platform Settings' : page === 'marketplace' ? (marketplaceAdminTab === 'disputes' ? 'Marketplace disputes' : marketplaceAdminTab === 'rfqs' || marketplaceAdminTab === 'requests' ? 'RFQs & requests' : marketplaceAdminTab === 'commercial' ? 'Commercial tools' : 'Marketplace profiles') : 'Subscriber Reports'

  const openSecurity = async () => {
    setPage('settings')
    setSettingsSection('system')
    setMfaMessage('')
    try {
      const result = await apiRequest<{ secret?: string; mfaEnabled?: boolean }>('/api/superadmin/mfa/setup')
      setMfaEnabled(false)
      setMfaSecret(result.secret ?? '')
    } catch (error) {
      if (error instanceof Error && error.message.includes('already enabled')) {
        setMfaEnabled(true)
        setMfaSecret('')
      } else setMfaMessage(error instanceof Error ? error.message : 'Could not load security settings.')
    }
  }

  const submitMfa = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setMfaBusy(true)
    setMfaMessage('')
    try {
      await apiRequest('/api/superadmin/mfa/verify', { method: 'POST', body: JSON.stringify({ code: mfaCode }) })
      setMfaEnabled(true)
      setMfaSecret('')
      setMfaCode('')
      setMfaMessage('Authenticator protection is enabled for this super-admin account.')
    } catch (error) {
      setMfaMessage(error instanceof Error ? error.message : 'Could not update MFA settings.')
    } finally { setMfaBusy(false) }
  }

  if (loading) return <main className="workspace-loading">Loading superadmin dashboard…</main>

  return (
    <div className="workspace-root superadmin-root">
      <aside className="app-sidebar">
        <a className="brand brand-workspace" href="#revenue" onClick={(e) => { e.preventDefault(); setPage('revenue') }}>
          <span className="brand-mark">iQ</span><span className="brand-word">i<span className="brand-q">Q</span>uote<span className="brand-period">.</span> Admin</span>
        </a>
        <div className="sidebar-caption">Superadmin</div>
        <nav className="app-navigation" aria-label="Superadmin navigation">
          {([['revenue', 'Dashboard', '▦'], ['workspaces', 'Workspaces', '▤'], ['accounts', 'Users & devices', '♙'], ['marketplace', 'Marketplace', '◎'], ['reports', 'Subscriber reports', '▥'], ['settings', 'Platform settings', '⚙']] as const).map(([key, label, glyph]) => (
            <div className="superadmin-nav-group" key={key}>
              <button type="button" className={`app-nav-item ${page === key ? 'active' : ''}`} aria-current={page === key ? 'page' : undefined} onClick={() => { setWorkspaceDetail(null); setPage(key); if (key === 'settings') setSettingsSection('operations'); if (key !== 'accounts') setSelectedAccount(null) }}>
                <span className="nav-glyph" aria-hidden="true">{glyph}</span>
                <span>{label}</span>
              </button>
              {key === 'marketplace' && page === 'marketplace' && (
                <div className="sidebar-nested-group superadmin-marketplace-submenu" role="group" aria-label="Marketplace sections">
                  {([
                    ['profiles', 'Profile review'],
                    ['disputes', 'Disputes'],
                    ['rfqs', 'Marketplace RFQs'],
                    ['requests', 'Shop & scope requests'],
                    ['commercial', 'Commercial tools'],
                  ] as const).map(([tab, tabLabel]) => (
                    <button key={tab} type="button" className={`app-nav-item sidebar-nested-item ${marketplaceAdminTab === tab ? 'active' : ''}`} aria-current={marketplaceAdminTab === tab ? 'page' : undefined} onClick={() => selectMarketplaceAdminTab(tab)}>
                      <span>{tabLabel}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </nav>
        <div className="sidebar-spacer" />
        <button type="button" className="sidebar-business sidebar-business-button" onClick={openActAs} aria-haspopup="dialog" title="Open a business to troubleshoot it">
          <span className="business-avatar" aria-hidden="true">A</span>
          <span className="sidebar-business-copy"><strong>{user.email}</strong><small>Act as a business →</small></span>
        </button>
        <button type="button" className="app-nav-item logout-item" onClick={onLogout}><span className="nav-glyph">↪</span><span>Sign out</span></button>
      </aside>

      {actAsOpen && <div className="act-as-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeActAs() }}>
        <div className="act-as-dialog" role="dialog" aria-modal="true" aria-labelledby="act-as-title">
          <header className="act-as-header">
            <div>
              <p className="workspace-eyebrow">Superadmin</p>
              <h2 id="act-as-title">Open a business</h2>
              <p>Search a workspace and open it as that business to reproduce what they see. Everything you do is recorded in the platform audit log.</p>
            </div>
            <button type="button" className="act-as-close" aria-label="Close" onClick={closeActAs}>×</button>
          </header>

          <div className="act-as-search">
            <input
              className="input-control"
              autoFocus
              value={actAsQuery}
              onChange={(event) => setActAsQuery(event.target.value)}
              placeholder="Search by business name, email, owner, country…"
              aria-label="Search workspaces"
            />
            <input
              className="input-control"
              value={actAsReason}
              onChange={(event) => setActAsReason(event.target.value)}
              placeholder="What are you checking? (optional, kept in the audit log)"
              aria-label="Reason for opening this workspace"
            />
          </div>

          {actAsError && <div className="workspace-alert act-as-alert" role="alert"><span>{actAsError}</span><button type="button" onClick={() => setActAsError('')} aria-label="Dismiss">×</button></div>}

          <div className="act-as-results" aria-live="polite">
            {actAsLoading && !actAsResults.length && <div className="workspace-loading">Searching workspaces…</div>}
            {!actAsLoading && !actAsResults.length && <div className="panel-empty"><h3>No workspace matched</h3><p>Try the business name or the owner's email address.</p></div>}
            {actAsResults.map((workspace) => (
              <article className="act-as-row" key={workspace.id}>
                <div className="act-as-row-main">
                  <strong>{workspace.name || 'Unnamed workspace'}</strong>
                  <small>{workspace.owner.name} · {workspace.owner.email}</small>
                  <span className="act-as-meta">
                    <span className={`status-badge act-as-status status-${workspace.status.toLowerCase()}`}>{workspace.status}</span>
                    <span>{workspace.subscription?.plan ?? 'No plan'}</span>
                    <span>{workspace.quoteCount} quotes</span>
                    <span>{workspace.customerCount} customers</span>
                    {workspace.country && <span>{workspace.country}</span>}
                  </span>
                </div>
                <button
                  type="button"
                  className="button button-primary act-as-login"
                  disabled={Boolean(actAsBusyId)}
                  onClick={() => void loginAsBusiness(workspace)}
                >
                  {actAsBusyId === workspace.id ? 'Opening…' : 'Log in as this business'}
                </button>
              </article>
            ))}
          </div>
        </div>
      </div>}

      <main className="workspace-main">
        <header className="workspace-topbar">
          <div><p className="workspace-eyebrow">Superadmin</p><h1>{heading}</h1></div>
          <div className="topbar-right">
            <PwaControls />
            <button type="button" className="quiet-button" onClick={() => void handleRefresh()} disabled={refreshing}>
              {refreshing ? 'Refreshing…' : '↻ Refresh'}
            </button>
            <span className="topbar-user">{user.name}</span>
          </div>
        </header>

        {error && (
          <div className="workspace-alert" role="alert">
            <span>{error}</span>
            <div className="alert-actions">
              <button type="button" className="quiet-button" onClick={() => void handleRetry()}>Retry</button>
              <button type="button" onClick={() => setError('')} aria-label="Dismiss">×</button>
            </div>
          </div>
        )}

        {page === 'revenue' && <section className="workspace-content admin-revenue-page">
          <div className="list-toolbar"><div><p className="workspace-eyebrow">Platform overview</p><h2>Dashboard</h2><p>Platform health, subscriber activity, and confirmed subscription collections.</p></div><label className="workspace-eyebrow">Period <select className="input-control" value={platformRevenueRange} onChange={(event) => setPlatformRevenueRange(event.target.value)}><option value="7d">7 days</option><option value="30d">30 days</option><option value="90d">90 days</option><option value="365d">1 year</option></select></label></div>
          {platformRevenueLoading && !platformRevenue ? <div className="workspace-loading">Loading revenue and platform health…</div> : platformRevenue && <>
            <div className="admin-dashboard-metrics">
              <button type="button" className="workspace-panel admin-metric-card admin-metric-green" onClick={() => setPage('workspaces')} aria-label="View workspaces and active subscribers"><span>Active subscribers</span><strong>{platformRevenue.subscriptions.find((item) => item.status === 'ACTIVE')?.count ?? 0}</strong><small>Real, non-simulated plans <b>View workspaces →</b></small></button>
              <button type="button" className="workspace-panel admin-metric-card admin-metric-blue" onClick={() => setPage('accounts')} aria-label="View active users and devices"><span>Active users</span><strong>{platformRevenue.activeUsers}</strong><small>{platformRevenue.activeSessions} active sessions · maximum 2 per user <b>View users →</b></small></button>
              <button type="button" className="workspace-panel admin-metric-card admin-metric-amber" onClick={() => { setPage('settings'); setSettingsSection('operations') }} aria-label="Review platform issues"><span>Platform issues</span><strong>{platformRevenue.issues.failedWebhooks + platformRevenue.issues.deliveryIssues + platformRevenue.issues.subscriberInvoiceReconciliation}</strong><small>Webhook, email, and subscriber reconciliation <b>Review operations →</b></small></button>
              <button type="button" className="workspace-panel admin-metric-card admin-metric-violet" onClick={() => document.getElementById('subscription-checkout-activity')?.scrollIntoView({ behavior: 'smooth', block: 'center' })} aria-label="View subscription payment attempts"><span>Payment attempts</span><strong>{platformRevenue.paymentStates.reduce((sum, item) => sum + item.count, 0)}</strong><small>Subscription checkout activity in this period <b>View checkout activity ↓</b></small></button>
            </div>
            <section className="workspace-panel admin-quick-actions" aria-label="Dashboard quick actions">
              <div><p className="workspace-eyebrow">Quick actions</p><h3>Go to platform tasks</h3></div>
              <div className="admin-quick-action-list">
                <button type="button" onClick={() => setPage('workspaces')}><span className="admin-quick-icon quick-green">▤</span><span><strong>Workspaces</strong><small>Review businesses and subscriptions</small></span><b>→</b></button>
                <button type="button" onClick={() => setPage('accounts')}><span className="admin-quick-icon quick-blue">♙</span><span><strong>Users &amp; devices</strong><small>Manage accounts and active sessions</small></span><b>→</b></button>
                <button type="button" onClick={() => { setPage('settings'); setSettingsSection('operations') }}><span className="admin-quick-icon quick-amber">⚙</span><span><strong>Operations</strong><small>Check delivery and platform issues</small></span><b>→</b></button>
                <button type="button" onClick={() => setPage('reports')}><span className="admin-quick-icon quick-violet">▥</span><span><strong>Subscriber reports</strong><small>Open platform reporting</small></span><b>→</b></button>
                <button type="button" onClick={() => setPage('marketplace')}><span className="admin-quick-icon quick-cyan">◎</span><span><strong>Marketplace</strong><small>Review profiles and disputes</small></span><b>→</b></button>
              </div>
            </section>
            <div className="admin-revenue-grid">
              <section className="workspace-panel admin-chart-panel"><div className="admin-chart-heading"><div><h3>Subscription revenue</h3><p>Confirmed collections, kept separate by currency.</p></div><span className="admin-chart-badge">{platformRevenue.collected.reduce((sum, item) => sum + item.payments, 0)} payments</span></div>
                {platformRevenue.collected.length ? <div className="admin-currency-chart">{platformRevenue.collected.map((row, index) => <article className={`admin-currency-row currency-tone-${index % 4}`} key={row.currency}><span className="admin-currency-mark">{row.currency.slice(0, 1)}</span><div><strong>{row.currency}</strong><small>{row.payments} confirmed {row.payments === 1 ? 'payment' : 'payments'}</small></div><b>{formatMoney(row.amount, row.currency)}</b></article>)}</div> : <div className="panel-empty">No confirmed subscription payments in this period.</div>}
              </section>
              <section className="workspace-panel admin-chart-panel" id="subscription-checkout-activity"><div className="admin-chart-heading"><div><h3>Subscription &amp; checkout status</h3><p>Counts for the selected period.</p></div></div>
                <div className="admin-status-chart-group"><h4>Subscriptions</h4>{platformRevenue.subscriptions.map((row) => { const total = Math.max(1, platformRevenue.subscriptions.reduce((sum, item) => sum + item.count, 0)); const tone = row.status.toLowerCase().replaceAll('_', '-'); return <div className="admin-status-chart-row" key={`sub-${row.status}`}><div><span className={`admin-status-dot status-${tone}`} /><span>{row.status.replaceAll('_', ' ')}</span><strong>{row.count}</strong></div><span className="admin-status-track"><i className={`status-${tone}`} style={{ width: `${Math.max(row.count > 0 ? 3 : 0, row.count / total * 100)}%` }} /></span></div> })}</div>
                <div className="admin-status-chart-group"><h4>Checkout attempts</h4>{platformRevenue.paymentStates.map((row) => { const total = Math.max(1, platformRevenue.paymentStates.reduce((sum, item) => sum + item.count, 0)); const tone = row.status.toLowerCase().replaceAll('_', '-'); return <div className="admin-status-chart-row" key={`pay-${row.status}`}><div><span className={`admin-status-dot status-${tone}`} /><span>{row.status.replaceAll('_', ' ')}</span><strong>{row.count}</strong></div><span className="admin-status-track"><i className={`status-${tone}`} style={{ width: `${Math.max(row.count > 0 ? 3 : 0, row.count / total * 100)}%` }} /></span></div> })}</div>
              </section>
              <section className="workspace-panel" style={{ padding: 20 }}><h3>Issues to review</h3><p>Failed webhooks <strong>{platformRevenue.issues.failedWebhooks}</strong></p><p>Failed or bounced quote emails <strong>{platformRevenue.issues.deliveryIssues}</strong></p><p>Subscriber invoice mismatches <strong>{platformRevenue.issues.subscriberInvoiceReconciliation}</strong></p><button type="button" className="dashboard-text-link" onClick={() => { setPage('settings'); setSettingsSection('operations') }}>Open system operations →</button></section>
              <section className="workspace-panel" style={{ padding: 20 }}><h3>Sessions and gadgets</h3><p>Mobile devices <strong>{platformRevenue.devices.find((device) => device.type === 'MOBILE')?.count ?? 0}</strong></p><p>Desktop devices <strong>{platformRevenue.devices.find((device) => device.type === 'DESKTOP')?.count ?? 0}</strong></p><p>Each account can keep one phone and one desktop session active.</p><button type="button" className="dashboard-text-link" onClick={() => setPage('accounts')}>Manage users and devices →</button></section>
            </div>
            <section className="workspace-panel quote-list-panel"><div className="list-toolbar"><div><h3>Recent subscription payments</h3><p>Confirmed platform collections, not tenant invoice payments.</p></div></div><div className="table-scroll"><table className="data-table"><thead><tr><th>Paid</th><th>Workspace</th><th>Owner</th><th>Package</th><th>Amount</th><th>Provider reference</th></tr></thead><tbody>{platformRevenue.recentPayments.map((payment) => <tr key={payment.id}><td>{payment.paidAt ? new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(payment.paidAt)) : '—'}</td><td>{payment.organisation.name ?? 'Unnamed workspace'}</td><td>{payment.organisation.owner.name}<small>{payment.organisation.owner.email}</small></td><td>{payment.plan}</td><td>{formatMoney(payment.amount, payment.currency)}</td><td>{payment.providerReference ?? '—'}</td></tr>)}</tbody></table></div>{!platformRevenue.recentPayments.length && <div className="panel-empty">No confirmed subscription payments in this period.</div>}</section>
          </>}
        </section>}

        {page === 'settings' && <section className="workspace-content">
          <div className="list-toolbar"><div><p className="workspace-eyebrow">Platform configuration</p><h2>Settings</h2><p>Manage platform services, payment configuration, and subscription pricing.</p></div></div>
          <div className="admin-settings-nav" role="tablist" aria-label="Platform settings sections">
            <button type="button" role="tab" aria-selected={settingsSection === 'operations'} className={`app-nav-item ${settingsSection === 'operations' ? 'active' : ''}`} onClick={() => setSettingsSection('operations')}>Operations</button>
            <button type="button" role="tab" aria-selected={settingsSection === 'billing'} className={`app-nav-item ${settingsSection === 'billing' ? 'active' : ''}`} onClick={() => setSettingsSection('billing')}>Billing &amp; plans</button>
            <button type="button" role="tab" aria-selected={settingsSection === 'industry'} className={`app-nav-item ${settingsSection === 'industry' ? 'active' : ''}`} onClick={() => setSettingsSection('industry')}>Industry packs</button>
            <button type="button" role="tab" aria-selected={settingsSection === 'communications'} className={`app-nav-item ${settingsSection === 'communications' ? 'active' : ''}`} onClick={() => setSettingsSection('communications')}>Communications</button>
            <button type="button" role="tab" aria-selected={settingsSection === 'system'} className={`app-nav-item ${settingsSection === 'system' ? 'active' : ''}`} onClick={() => void openSecurity()}>System management</button>
          </div>
        </section>}

        {page === 'settings' && settingsSection === 'billing' && <section className="workspace-content">
          <div className="list-toolbar"><div><p className="workspace-eyebrow">Commercial settings</p><h2>Subscription plan prices</h2><p>Set the monthly KES price for each package. Saved prices appear in the customer renewal screen.</p></div></div>
          <form className="admin-pricing-form" onSubmit={(event) => void savePlanPrices(event)}>
            <div className="admin-price-grid">
              {BILLING_PLAN_NAMES.map((plan) => {
                const saved = planPrices.find((item) => item.plan === plan)
                return <label className="admin-price-card" key={plan}>
                  <span className="admin-price-name">{plan.charAt(0) + plan.slice(1).toLowerCase()}</span>
                  <span className="admin-price-period">Per workspace · monthly</span>
                  <span className="admin-price-input"><b>KES</b><input className="input-control" type="number" min="0.01" max="100000000" step="0.01" inputMode="decimal" placeholder="Leave blank to disable" value={priceInputs[plan] ?? ''} onChange={(event) => setPriceInputs((current) => ({ ...current, [plan]: event.target.value }))} aria-label={`${plan} monthly price in Kenyan shillings`} /></span>
                  <small className="admin-price-source">{saved?.source === 'ADMIN' ? 'Saved in platform settings' : saved?.source === 'ENVIRONMENT' ? 'Using server environment value' : 'Price not set'}</small>
                </label>
              })}
            </div>
            <div className="admin-pricing-note"><strong>Price changes affect future payment requests.</strong><span>Requests already sent to a customer keep their original amount. Clear a price and save to disable checkout for that package.</span></div>
            <label className="admin-price-reason">Reason for this change<input className="input-control" minLength={5} maxLength={300} required value={priceReason} onChange={(event) => setPriceReason(event.target.value)} placeholder="For example: approved launch pricing" /></label>
            <div className="admin-pricing-actions"><span role="status">{priceMessage}</span><button type="submit" className="button button-primary" disabled={priceBusy || priceReason.trim().length < 5}>{priceBusy ? 'Saving prices…' : 'Save plan prices'}</button></div>
          </form>
        </section>}

        {page === 'settings' && settingsSection === 'industry' && <IndustryPacksAdmin />}

        {page === 'settings' && settingsSection === 'communications' && <section className="workspace-content">
          <div className="list-toolbar"><div><p className="workspace-eyebrow">Platform communications</p><h2>Signup verification WhatsApp</h2><p>Connect the iQuote platform number used to send one-time signup codes. Shop WhatsApp connections stay in each shop’s Settings.</p></div></div>
          <section className="workspace-panel admin-ncba-config" style={{ padding: 20 }}>
            <div className="list-toolbar" style={{ padding: 0, marginBottom: 14 }}><div><p className="workspace-eyebrow">Baileys connection</p><h3>{platformWhatsApp?.status === 'CONNECTED' ? 'Number connected' : platformWhatsApp?.status === 'CONNECTING' ? 'Scan the QR code' : platformWhatsApp?.status === 'RECONNECTING' ? 'Reconnecting' : 'No number connected'}</h3><p>{platformWhatsApp?.phoneNumber ? `Connected number: +${platformWhatsApp.phoneNumber}` : 'Scan the QR code with the WhatsApp account dedicated to platform signup verification.'}</p></div><span className={`plan-badge ${platformWhatsApp?.status === 'CONNECTED' ? 'plan-active' : platformWhatsApp?.status === 'CONNECTING' ? 'plan-trial' : 'plan-pastdue'}`}>{platformWhatsApp?.status ?? 'Loading'}</span></div>
            {!platformWhatsApp?.encryptionReady && <div className="workspace-alert" style={{ display: 'block' }}>Set the server’s <code>JWT_SECRET</code> to a random value of at least 32 characters so WhatsApp session credentials can be encrypted.</div>}
            {platformWhatsApp?.lastError && <div className="workspace-alert" style={{ display: 'block' }}>{platformWhatsApp.lastError}</div>}
            {platformWhatsApp?.qrImage && <div style={{ display: 'grid', justifyItems: 'start', gap: 12, margin: '18px 0' }}><img src={platformWhatsApp.qrImage} alt="QR code for the platform WhatsApp connection" width={260} height={260} /><p className="workspace-eyebrow">On the iQuote verification phone: open WhatsApp → Linked devices → Link a device, then scan this code.</p></div>}
            <div className="admin-pricing-actions"><span className="workspace-eyebrow">Used only for individual, user-requested signup verification codes.</span><div style={{ display: 'flex', gap: 10 }}><button className="button button-primary" type="button" disabled={platformWhatsAppBusy || !platformWhatsApp?.encryptionReady || platformWhatsApp?.status === 'CONNECTED'} onClick={() => void connectPlatformWhatsApp()}>{platformWhatsAppBusy ? 'Working…' : platformWhatsApp?.status === 'CONNECTING' ? 'Refresh QR' : 'Connect WhatsApp'}</button>{platformWhatsApp?.status !== 'DISCONNECTED' && <button className="quiet-button" type="button" disabled={platformWhatsAppBusy} onClick={() => void disconnectPlatformWhatsApp()}>Disconnect</button>}</div></div>
          </section>
        </section>}

        {page === 'workspaces' && (
          <>
          <section className="workspace-content">
            <div className="list-toolbar">
              <div><p className="workspace-eyebrow">Platform</p><h2>All client workspaces</h2></div>
            </div>
            <div className="filter-row admin-workspace-filters">
              <input className="input-control search-control" type="search" placeholder="Search business, owner, email, country, or type" value={search} onChange={(e) => setSearch(e.target.value)} />
              <select className="input-control" value={workspaceStatusFilter} onChange={(event) => setWorkspaceStatusFilter(event.target.value)} aria-label="Filter workspaces by lifecycle status"><option value="CURRENT">Current and pending</option><option value="PENDING">Pending approval</option><option value="SUSPENDED">Suspended</option><option value="ARCHIVED">Archived</option><option value="ALL">All workspaces</option></select>
              <details className="workspace-column-picker"><summary>Columns <span>{workspaceColumns.length}</span></summary><div className="workspace-column-picker-menu"><strong>Show in table</strong>{WORKSPACE_COLUMN_OPTIONS.map((column) => <label key={column.key}><input type="checkbox" checked={workspaceColumns.includes(column.key)} disabled={column.key === 'business' || column.key === 'actions'} onChange={(event) => setWorkspaceColumnVisible(column.key, event.target.checked)} />{column.label}</label>)}<button type="button" className="quiet-button" onClick={resetWorkspaceColumns}>Reset to essentials</button></div></details>
              <span className="workspace-eyebrow" aria-live="polite">{workspaceSearchLoading ? 'Searching…' : `${workspacesTotal} workspaces`}</span>
            </div>
            <section className="workspace-panel quote-list-panel">
              <div className="admin-workspaces-table-wrap">
                <table className="data-table admin-workspaces-table">
                  <colgroup>{visibleWorkspaceColumns.map((column) => <col key={column.key} style={{ width: `${column.weight / workspaceColumnWeight * 100}%` }} />)}</colgroup>
                  <thead><tr>{visibleWorkspaceColumns.map((column) => <th key={column.key}>{column.label === 'Workspace status' ? 'Workspace' : column.label}</th>)}</tr></thead>
                  <tbody>
                    {filteredWorkspaces.map((ws) => (
                      <tr key={ws.id} className="admin-workspace-row" tabIndex={0} aria-label={`Open ${ws.name} workspace details`} onClick={() => void openWorkspace(ws.id, true)} onKeyDown={(event) => { if ((event.key === 'Enter' || event.key === ' ') && event.target === event.currentTarget) { event.preventDefault(); void openWorkspace(ws.id, true) } }}>
                        {workspaceColumns.includes('business') && <td className="workspace-table-business"><button type="button" className="dashboard-text-link" onClick={(event) => { event.stopPropagation(); void openWorkspace(ws.id, true) }}>{ws.name} →</button><small>{ws.businessType ?? 'General'}</small></td>}
                        {workspaceColumns.includes('owner') && <td className="workspace-table-owner">{ws.owner.name}<small>{ws.owner.email}</small></td>}
                        {workspaceColumns.includes('country') && <td>{ws.country ?? '—'}</td>}
                        {workspaceColumns.includes('status') && <td><span className={`workspace-state ${ws.status === 'SUSPENDED' ? 'suspended' : ws.status === 'ARCHIVED' ? 'archived' : ws.status === 'PENDING' ? 'pending' : 'active'}`}>{ws.status === 'SUSPENDED' ? 'Suspended' : ws.status === 'ARCHIVED' ? 'Archived' : ws.status === 'PENDING' ? 'Pending approval' : 'Active'}</span></td>}
                        {workspaceColumns.includes('plan') && <td><span className={planBadgeClass(ws.subscription?.status ?? '')}>{ws.subscription?.plan ?? 'FREE'}<small>{trialStatus(ws)}</small></span></td>}
                        {workspaceColumns.includes('quotes') && <td>{ws.quoteCount}</td>}
                        {workspaceColumns.includes('value') && <td>{formatMoney(ws.totalQuotedValue, ws.currency)}</td>}
                        {workspaceColumns.includes('customers') && <td>{ws.customerCount}</td>}
                        {workspaceColumns.includes('joined') && <td>{new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium' }).format(new Date(ws.createdAt))}</td>}
                        {workspaceColumns.includes('actions') && <td className="workspace-table-actions"><button type="button" className="workspace-row-menu" aria-label={`Open controls for ${ws.name}`} title="Workspace controls" onClick={(event) => { event.stopPropagation(); void openWorkspace(ws.id, true) }}>⋮</button></td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {filteredWorkspaces.length === 0 && <div className="panel-empty"><h3>No workspaces found</h3><p>Try a different search term.</p></div>}
              {workspacesHasMore && (
                <div className="load-more-row">
                  <button type="button" className="quiet-button" onClick={() => void loadMoreWorkspaces()} disabled={loadingMore}>
                    {loadingMore ? 'Loading…' : `Load more (${workspaces.length} of ${workspacesTotal})`}
                  </button>
                </div>
              )}
            </section>
          </section>
          {workspaceDrawerOpen && <div className="workspace-drawer-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) { setWorkspaceDrawerOpen(false); setWorkspaceDetail(null) } }}>
            <aside className="workspace-drawer" role="dialog" aria-modal="true" aria-label={workspaceDetail ? `${workspaceDetail.workspace.name} workspace controls` : 'Workspace controls'}>
              <button type="button" className="workspace-drawer-close" aria-label="Close workspace controls" onClick={() => { setWorkspaceDrawerOpen(false); setWorkspaceDetail(null) }}>×</button>
              {workspaceDetailLoading || !workspaceDetail ? <div className="workspace-loading">Loading workspace controls…</div> : <WorkspaceDetailView data={workspaceDetail} actionBusy={workspaceActionBusy} onApprove={(reason) => approveWorkspace(workspaceDetail.workspace.id, reason)} onSuspend={(reason) => updateWorkspaceLifecycle(workspaceDetail.workspace.id, 'suspend', reason)} onRestore={() => updateWorkspaceLifecycle(workspaceDetail.workspace.id, 'restore')} onArchive={(reason) => updateWorkspaceLifecycle(workspaceDetail.workspace.id, 'archive', reason)} onUnarchive={() => updateWorkspaceLifecycle(workspaceDetail.workspace.id, 'unarchive')} onChangePlan={(plan, reason) => updateWorkspacePlan(workspaceDetail.workspace.id, plan, reason)} onMarkPaid={(input) => markWorkspacePaid(workspaceDetail.workspace.id, input)} onDismissPaymentMessage={() => setPaymentMessage('')} paymentMessage={paymentMessage} error={error} onDelete={(confirmName, reason) => permanentlyDeleteWorkspace(workspaceDetail.workspace.id, confirmName, reason)} onBack={() => { setWorkspaceDrawerOpen(false); setWorkspaceDetail(null) }} />}
            </aside>
          </div>}
          </>
        )}

        {page === 'marketplace' && (
          <section className="workspace-content">
            <div className="filter-row marketplace-admin-tabs" role="tablist" aria-label="Marketplace administration">
              <button type="button" role="tab" aria-selected={marketplaceAdminTab === 'profiles'} className={`quiet-button${marketplaceAdminTab === 'profiles' ? ' active' : ''}`} onClick={() => selectMarketplaceAdminTab('profiles')}>Profile review</button>
              <button type="button" role="tab" aria-selected={marketplaceAdminTab === 'disputes'} className={`quiet-button${marketplaceAdminTab === 'disputes' ? ' active' : ''}`} onClick={() => selectMarketplaceAdminTab('disputes')}>Disputes</button>
              <button type="button" role="tab" aria-selected={marketplaceAdminTab === 'rfqs'} className={`quiet-button${marketplaceAdminTab === 'rfqs' ? ' active' : ''}`} onClick={() => selectMarketplaceAdminTab('rfqs')}>Marketplace RFQs</button>
              <button type="button" role="tab" aria-selected={marketplaceAdminTab === 'requests'} className={`quiet-button${marketplaceAdminTab === 'requests' ? ' active' : ''}`} onClick={() => selectMarketplaceAdminTab('requests')}>Shop & scope requests</button>
              <button type="button" role="tab" aria-selected={marketplaceAdminTab === 'commercial'} className={`quiet-button${marketplaceAdminTab === 'commercial' ? ' active' : ''}`} onClick={() => selectMarketplaceAdminTab('commercial')}>Commercial tools</button>
            </div>
            {marketplaceAdminTab === 'profiles' ? <>
            <div className="list-toolbar">
              <div><p className="workspace-eyebrow">Review queue</p><h2>Marketplace profiles</h2><p>Verify supplier participation and manage buyer and supplier profile status.</p></div>
              <span className="workspace-eyebrow">{marketplaceProfilesTotal} profiles</span>
            </div>
            <div className="filter-row">
              <select className="input-control" value={marketplaceStatusFilter} onChange={(event) => setMarketplaceStatusFilter(event.target.value)} aria-label="Filter by verification status">
                <option value="ALL">All statuses</option>
                <option value="UNVERIFIED">Unverified</option>
                <option value="VERIFIED">Verified</option>
                <option value="REJECTED">Rejected</option>
                <option value="SUSPENDED">Suspended</option>
              </select>
              <select className="input-control" value={marketplaceRoleFilter} onChange={(event) => setMarketplaceRoleFilter(event.target.value)} aria-label="Filter by marketplace role">
                <option value="ALL">All roles</option>
                <option value="BUYER">Buyer</option>
                <option value="SUPPLIER">Supplier</option>
                <option value="BOTH">Both</option>
              </select>
              <span className="workspace-eyebrow" aria-live="polite">{marketplaceProfilesLoading ? 'Loading…' : 'Newest first'}</span>
            </div>
            <section className="workspace-panel quote-list-panel">
              <div className="table-scroll">
                <table className="data-table">
                  <thead><tr><th>Business</th><th>Display name</th><th>Role</th><th>Categories</th><th>Status</th><th>Joined</th><th>Actions</th></tr></thead>
                  <tbody>
                    {marketplaceProfiles.map((profile) => (
                      <tr key={profile.id}>
                        <td><strong>{profile.organisation.name ?? 'Unnamed workspace'}</strong></td>
                        <td>{profile.displayName ?? '—'}</td>
                        <td>{profile.role}</td>
                        <td>{profile.serviceCategories.length ? profile.serviceCategories.join(', ') : '—'}</td>
                        <td><span className={`status-badge marketplace-status status-${profile.verificationStatus.toLowerCase()}`}>{profile.verificationStatus.replaceAll('_', ' ')}</span></td>
                        <td>{new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium' }).format(new Date(profile.createdAt))}</td>
                        <td>
                          <div className="table-action-group">
                            {profile.verificationStatus !== 'VERIFIED' && <button type="button" className="quiet-button" disabled={marketplaceActionId === profile.id} onClick={() => void updateMarketplaceProfile(profile, 'verify')}>{marketplaceActionId === profile.id ? 'Updating…' : 'Verify'}</button>}
                            {profile.verificationStatus !== 'REJECTED' && <button type="button" className="quiet-button danger-button" disabled={marketplaceActionId === profile.id} onClick={() => void updateMarketplaceProfile(profile, 'reject')}>Reject</button>}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!marketplaceProfiles.length && !marketplaceProfilesLoading && <div className="panel-empty"><h3>No marketplace profiles</h3><p>Profiles matching these filters will appear here.</p></div>}
              {marketplaceProfilesHasMore && <div className="load-more-row"><button type="button" className="quiet-button" disabled={marketplaceProfilesLoading} onClick={() => void loadMarketplaceProfiles(marketplacePage + 1, true)}>{marketplaceProfilesLoading ? 'Loading…' : `Load more (${marketplaceProfiles.length} of ${marketplaceProfilesTotal})`}</button></div>}
            </section>
            </> : marketplaceAdminTab === 'disputes' ? <>
              {(() => {
                const selectedDispute = marketplaceDisputes.find((item) => item.id === selectedMarketplaceDisputeId)
                if (selectedDispute) {
                  const availableStatuses: MarketplaceAdminDispute['status'][] = selectedDispute.status === 'OPEN'
                    ? ['UNDER_REVIEW', 'ESCALATED']
                    : selectedDispute.status === 'UNDER_REVIEW'
                      ? ['RESOLVED', 'ESCALATED']
                      : selectedDispute.status === 'ESCALATED'
                        ? ['UNDER_REVIEW', 'RESOLVED']
                        : []
                  return (
                    <>
                      <div className="list-toolbar">
                        <div>
                          <button type="button" className="dashboard-text-link" onClick={() => setSelectedMarketplaceDisputeId('')}>← All disputes</button>
                          <h2>{selectedDispute.purchaseOrder.poNumber} · {selectedDispute.type.replaceAll('_', ' ')}</h2>
                          <p>{selectedDispute.purchaseOrder.organisation.name ?? 'Buyer workspace'} · Supplier workspace {selectedDispute.purchaseOrder.supplierOrgId}</p>
                        </div>
                        <span className={`rfq-status status-${selectedDispute.status.toLowerCase()}`}>{selectedDispute.status.replaceAll('_', ' ')}</span>
                      </div>
                      <section className="workspace-panel po-admin-dispute-detail">
                        <dl className="rfq-detail-facts">
                          <div><dt>Purchase order</dt><dd>{selectedDispute.purchaseOrder.poNumber} · {formatMoney(Number(selectedDispute.purchaseOrder.total), selectedDispute.purchaseOrder.currency)}</dd></div>
                          <div><dt>PO status</dt><dd>{selectedDispute.purchaseOrder.status}</dd></div>
                          <div><dt>Opened</dt><dd>{new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(selectedDispute.createdAt))}</dd></div>
                        </dl>
                        <div className="rfq-detail-description"><h3>Reported issue</h3><p>{selectedDispute.description}</p></div>
                        <div className="rfq-detail-actions">
                          {availableStatuses.map((status) => (
                            <button
                              key={status}
                              type="button"
                              className={status === 'RESOLVED' ? 'button button-primary' : 'button button-secondary'}
                              disabled={marketplaceDisputeActionId === selectedDispute.id}
                              onClick={() => void updateMarketplaceDispute(selectedDispute, status)}
                            >
                              {marketplaceDisputeActionId === selectedDispute.id ? 'Updating…' : status.replaceAll('_', ' ')}
                            </button>
                          ))}
                        </div>
                        <section className="po-dispute-list" aria-label="Dispute conversation">
                          <h3>Conversation</h3>
                          {selectedDispute.messages.map((message) => (
                            <article className="po-dispute-message" key={message.id}>
                              <div><strong>{message.authorName}</strong><span>{message.authorRole} · {new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(message.createdAt))}</span></div>
                              <p>{message.body}</p>
                            </article>
                          ))}
                          {!selectedDispute.messages.length && <p className="po-delivery-empty">No updates have been posted.</p>}
                          {selectedDispute.attachments.length > 0 && (
                            <div className="po-attachment-list" aria-label="Dispute evidence">
                              {selectedDispute.attachments.map((attachment) => (
                                <button key={attachment.id} type="button" className="dashboard-text-link" onClick={() => void downloadMarketplaceEvidence(selectedDispute, attachment)}>
                                  {attachment.originalFilename} · {attachment.uploaderName}
                                </button>
                              ))}
                            </div>
                          )}
                        </section>
                        {selectedDispute.status !== 'RESOLVED' && (
                          <div className="po-dispute-form">
                            <label className="field-label">
                              Message both parties
                              <textarea className="input-control" rows={3} maxLength={5000} value={marketplaceDisputeMessage} onChange={(event) => setMarketplaceDisputeMessage(event.target.value)} />
                            </label>
                            <button type="button" className="button button-secondary" disabled={marketplaceDisputeActionId === selectedDispute.id || !marketplaceDisputeMessage.trim()} onClick={() => void sendMarketplaceDisputeMessage(selectedDispute)}>
                              {marketplaceDisputeActionId === selectedDispute.id ? 'Sending…' : 'Send update'}
                            </button>
                          </div>
                        )}
                      </section>
                    </>
                  )
                }
                return (
                  <>
                    <div className="list-toolbar">
                      <div><h2>Marketplace disputes</h2><p>Review delivery disputes and keep communication visible to both parties.</p></div>
                      <span className="workspace-eyebrow">{marketplaceDisputesTotal} disputes</span>
                    </div>
                    <div className="filter-row">
                      <select className="input-control" value={marketplaceDisputeStatusFilter} onChange={(event) => setMarketplaceDisputeStatusFilter(event.target.value)} aria-label="Filter disputes by status">
                        <option value="ALL">All statuses</option>
                        <option value="OPEN">Open</option>
                        <option value="UNDER_REVIEW">Under review</option>
                        <option value="ESCALATED">Escalated</option>
                        <option value="RESOLVED">Resolved</option>
                      </select>
                      <span className="workspace-eyebrow" aria-live="polite">{marketplaceDisputesLoading ? 'Loading…' : 'Recently updated'}</span>
                    </div>
                    <section className="workspace-panel quote-list-panel">
                      <div className="table-scroll">
                        <table className="data-table">
                          <thead><tr><th>Purchase order</th><th>Buyer</th><th>Issue</th><th>Status</th><th>Opened</th><th>Action</th></tr></thead>
                          <tbody>
                            {marketplaceDisputes.map((dispute) => (
                              <tr key={dispute.id}>
                                <td><strong>{dispute.purchaseOrder.poNumber}</strong><small>{dispute.purchaseOrder.supplierOrgId}</small></td>
                                <td>{dispute.purchaseOrder.organisation.name ?? 'Unnamed workspace'}</td>
                                <td>{dispute.type.replaceAll('_', ' ')}</td>
                                <td><span className={`rfq-status status-${dispute.status.toLowerCase()}`}>{dispute.status.replaceAll('_', ' ')}</span></td>
                                <td>{new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium' }).format(new Date(dispute.createdAt))}</td>
                                <td><button type="button" className="dashboard-text-link" onClick={() => { setSelectedMarketplaceDisputeId(dispute.id); setMarketplaceDisputeMessage('') }}>Review</button></td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      {!marketplaceDisputes.length && !marketplaceDisputesLoading && <div className="panel-empty"><h3>No disputes</h3><p>Open marketplace disputes will appear here.</p></div>}
                      {marketplaceDisputesHasMore && <div className="load-more-row"><button type="button" className="quiet-button" disabled={marketplaceDisputesLoading} onClick={() => void loadMarketplaceDisputes(marketplaceDisputePage + 1, true)}>{marketplaceDisputesLoading ? 'Loading…' : `Load more (${marketplaceDisputes.length} of ${marketplaceDisputesTotal})`}</button></div>}
                    </section>
                  </>
                )
              })()}
            </> : marketplaceAdminTab === 'rfqs' ? <>
              {adminRfqDetail || adminRfqDetailLoading ? (() => {
                const detail = adminRfqDetail
                if (!detail) {
                  return <section className="workspace-panel quote-list-panel"><div className="panel-empty"><h3>Loading RFQ…</h3></div></section>
                }
                const actions = getAdminRfqActions(detail)
                const buyerLabel = detail.guestRequest
                  ? `Guest buyer${detail.guestRequest.name ? ` · ${detail.guestRequest.name}` : ''}${detail.guestRequest.email ? ` · ${detail.guestRequest.email}` : ''}${detail.guestRequest.phone ? ` · ${detail.guestRequest.phone}` : ''}`
                  : detail.organisation?.name ?? 'Unnamed workspace'
                return (
                  <>
                    <div className="list-toolbar">
                      <div>
                        <button type="button" className="dashboard-text-link" onClick={() => setAdminRfqDetail(null)}>← All RFQs</button>
                        <h2>{detail.title || 'Untitled RFQ'}</h2>
                        <p>{buyerLabel} · {detail.category || 'No category'}{detail.location ? ` · ${detail.location}` : ''}</p>
                      </div>
                      <div className="rfq-status-group">
                        <span className={`rfq-status status-${detail.status.toLowerCase()}`}>{detail.status}</span>
                        {detail.archivedAt && <span className="rfq-status status-archived">Archived</span>}
                      </div>
                    </div>
                    <section className="workspace-panel po-admin-dispute-detail">
                      <dl className="rfq-detail-facts">
                        <div><dt>Buyer workspace</dt><dd>{detail.organisation?.name ?? 'Unnamed workspace'}{detail.organisation?.subdomain ? ` (${detail.organisation.subdomain})` : ''}{detail.guestRequest ? ' · guest sourcing request' : ''}</dd></div>
                        <div><dt>Line items</dt><dd>{detail.lineItemCount}</dd></div>
                        <div><dt>Invitations</dt><dd>{detail.invitationCount}</dd></div>
                        <div><dt>Proposals</dt><dd>{detail.proposalCount}</dd></div>
                        <div><dt>Deadline</dt><dd>{detail.deadline ? new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(detail.deadline)) : '—'}</dd></div>
                        <div><dt>Created</dt><dd>{new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(detail.createdAt))}</dd></div>
                        <div><dt>Budget</dt><dd>{detail.budgetAmount !== null && detail.budgetAmount !== undefined ? formatMoney(Number(detail.budgetAmount), detail.currency) : 'Not disclosed'}</dd></div>
                      </dl>
                      {detail.description && <div className="rfq-detail-description"><h3>Description</h3><p>{detail.description}</p></div>}
                      {actions.length > 0 && (
                        <div className="rfq-detail-actions">
                          {actions.map((action) => (
                            <button
                              key={action.type === 'status' ? action.status : action.type}
                              type="button"
                              className={action.type === 'delete' || (action.type === 'status' && action.status === 'CLOSED')
                                ? 'button button-secondary danger-button'
                                : action.type === 'status' && action.status === 'OPEN'
                                  ? 'button button-primary'
                                  : 'button button-secondary'}
                              disabled={adminRfqActionId === detail.id}
                              onClick={() => void runAdminRfqAction(detail, action)}
                            >
                              {adminRfqActionId === detail.id && adminRfqActionKey === getAdminRfqActionKey(action) ? action.busyLabel : action.label}
                            </button>
                          ))}
                        </div>
                      )}
                      <div className="rfq-detail-description">
                        <h3>Line items</h3>
                        {detail.lineItems.length ? (
                          <ul>
                            {detail.lineItems.map((line) => (
                              <li key={line.id}>{line.description} — {line.quantity}{line.unit ? ` ${line.unit}` : ''}</li>
                            ))}
                          </ul>
                        ) : <p>No line items.</p>}
                      </div>
                      <div className="rfq-detail-description">
                        <h3>Invitations &amp; proposals</h3>
                        {detail.invitations.length ? (
                          <ul>
                            {detail.invitations.map((invitation) => (
                              <li key={invitation.id}>
                                {invitation.supplierName ?? invitation.supplierOrgId} · {invitation.status}
                                {invitation.proposal ? ` · proposal ${invitation.proposal.status} · ${formatMoney(Number(invitation.proposal.total), invitation.proposal.currency)}` : ''}
                              </li>
                            ))}
                          </ul>
                        ) : <p>No suppliers have been invited yet.</p>}
                      </div>
                    </section>
                  </>
                )
              })() : (
                <>
                  <div className="list-toolbar">
                    <div><p className="workspace-eyebrow">Sourcing oversight</p><h2>Marketplace RFQs</h2><p>Every buyer&apos;s RFQs across all workspaces. View, publish, close, reopen, delete, or archive RFQs to hide them from this list, then restore them from Archived; buyers and suppliers manage proposals in their own workspace.</p></div>
                    <span className="workspace-eyebrow">{adminRfqsTotal} {adminRfqStatusFilter === 'ARCHIVED' ? 'archived RFQs' : 'RFQs'}</span>
                  </div>
                  <div className="filter-row">
                    <select className="input-control" value={adminRfqStatusFilter} onChange={(event) => setAdminRfqStatusFilter(event.target.value)} aria-label="Filter RFQs by status">
                      <option value="ALL">All active RFQs{Object.keys(adminRfqsCounts).length ? ` (${Object.entries(adminRfqsCounts).reduce((sum, [status, value]) => status === 'ARCHIVED' ? sum : sum + value, 0)})` : ''}</option>
                      <option value="DRAFT">Drafts{adminRfqsCounts.DRAFT ? ` (${adminRfqsCounts.DRAFT})` : ''}</option>
                      <option value="OPEN">Open{adminRfqsCounts.OPEN ? ` (${adminRfqsCounts.OPEN})` : ''}</option>
                      <option value="CLOSED">Closed{adminRfqsCounts.CLOSED ? ` (${adminRfqsCounts.CLOSED})` : ''}</option>
                      <option value="AWARDED">Awarded{adminRfqsCounts.AWARDED ? ` (${adminRfqsCounts.AWARDED})` : ''}</option>
                      <option value="EXPIRED">Expired{adminRfqsCounts.EXPIRED ? ` (${adminRfqsCounts.EXPIRED})` : ''}</option>
                      <option value="ARCHIVED">Archived ({adminRfqsCounts.ARCHIVED ?? 0})</option>
                    </select>
                    <span className="workspace-eyebrow" aria-live="polite">{adminRfqsLoading ? 'Loading…' : 'Newest first'}</span>
                  </div>
                  <section className="workspace-panel quote-list-panel rfq-list-panel">
                    <div className="table-scroll">
                      <table className="data-table">
                        <thead><tr><th>RFQ</th><th>Buyer</th><th>Category</th><th>Status</th><th>Invites</th><th>Proposals</th><th>Deadline</th><th>Created</th><th>Actions</th></tr></thead>
                        <tbody>
                          {adminRfqs.map((rfq) => {
                            const actions = getAdminRfqActions(rfq)
                            const buyer = rfq.guestRequest
                              ? `Guest buyer${rfq.guestRequest.name ? ` · ${rfq.guestRequest.name}` : ''}`
                              : rfq.organisation?.name ?? 'Unnamed workspace'
                            return (
                              <tr key={rfq.id}>
                                <td><button type="button" className="dashboard-text-link" onClick={() => void openAdminRfq(rfq.id)}><strong>{rfq.title || 'Untitled RFQ'}</strong></button><small>{rfq.lineItemCount} line items</small></td>
                                <td>{buyer}{rfq.guestRequest?.phone ? <small>{rfq.guestRequest.phone}</small> : null}</td>
                                <td>{rfq.category || '—'}</td>
                                <td><div className="rfq-status-group"><span className={`rfq-status status-${rfq.status.toLowerCase()}`}>{rfq.status}</span>{rfq.archivedAt && <span className="rfq-status status-archived">Archived</span>}</div></td>
                                <td>{rfq.invitationCount}</td>
                                <td>{rfq.proposalCount}</td>
                                <td>{rfq.deadline ? new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium' }).format(new Date(rfq.deadline)) : '—'}</td>
                                <td>{new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium' }).format(new Date(rfq.createdAt))}</td>
                                <td className="rfq-row-actions">
                                  <div className="rfq-hover-actions">
                                    <button type="button" className="quiet-button" onClick={() => void openAdminRfq(rfq.id)}>View</button>
                                    {actions.map((action) => (
                                      <button
                                        key={action.type === 'status' ? action.status : action.type}
                                        type="button"
                                        className={`quiet-button${action.type === 'delete' || (action.type === 'status' && action.status === 'CLOSED') ? ' danger-button' : ''}`}
                                        disabled={adminRfqActionId === rfq.id}
                                        onClick={() => void runAdminRfqAction(rfq, action)}
                                      >
                                        {adminRfqActionId === rfq.id && adminRfqActionKey === getAdminRfqActionKey(action) ? action.busyLabel : action.label}
                                      </button>
                                    ))}
                                  </div>
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                    {!adminRfqs.length && !adminRfqsLoading && <div className="panel-empty"><h3>{adminRfqStatusFilter === 'ARCHIVED' ? 'No archived RFQs' : 'No RFQs'}</h3><p>{adminRfqStatusFilter === 'ARCHIVED' ? 'Archived RFQs will appear here and can be restored at any time.' : 'RFQs matching these filters will appear here.'}</p></div>}
                    {adminRfqsHasMore && <div className="load-more-row"><button type="button" className="quiet-button" disabled={adminRfqsLoading} onClick={() => void loadAdminRfqs(adminRfqPage + 1, true)}>{adminRfqsLoading ? 'Loading…' : `Load more (${adminRfqs.length} of ${adminRfqsTotal})`}</button></div>}
                  </section>
                </>
              )}
            </> : marketplaceAdminTab === 'requests' ? <>
              <div className="list-toolbar">
                <div><p className="workspace-eyebrow">Sourcing oversight</p><h2>Shop &amp; scope requests</h2><p>Bookshop lists and scope job requests submitted through supplier request forms, across every workspace. Moving a status here also updates the request in the supplier&apos;s Inbox.</p></div>
                <span className="workspace-eyebrow">{adminRequestsTotal} requests</span>
              </div>
              <div className="filter-row">
                <select className="input-control" value={adminRequestKindFilter} onChange={(event) => setAdminRequestKindFilter(event.target.value)} aria-label="Filter requests by kind">
                  <option value="ALL">All request types</option>
                  <option value="BOOKSHOP">Bookshop lists</option>
                  <option value="SCOPE">Scope requests</option>
                </select>
                <select className="input-control" value={adminRequestStatusFilter} onChange={(event) => setAdminRequestStatusFilter(event.target.value)} aria-label="Filter requests by status">
                  <option value="ALL">All statuses</option>
                  <option value="NEW">New</option>
                  <option value="REVIEWING">Reviewing</option>
                  <option value="QUOTED">Quoted</option>
                  <option value="CLOSED">Closed</option>
                </select>
                <span className="workspace-eyebrow" aria-live="polite">{adminRequestsLoading ? 'Loading…' : adminRequestMessage || 'Newest first'}</span>
              </div>
              <section className="workspace-panel quote-list-panel">
                <div className="table-scroll">
                  <table className="data-table">
                    <thead><tr><th>Request</th><th>Supplier workspace</th><th>Requester</th><th>Details</th><th>Status</th><th>Received</th><th>Set status</th></tr></thead>
                    <tbody>
                      {adminRequests.map((request) => {
                        const actionKey = `${request.kind}:${request.id}`
                        const busy = adminRequestActionKey === actionKey
                        return (
                          <tr key={actionKey}>
                            <td><strong>{request.reference}</strong><small>{request.kind === 'BOOKSHOP' ? 'Bookshop list' : `Scope: ${request.scope}`}{request.source ? ` · ${request.source}` : ''}</small></td>
                            <td>{request.organisationName ?? 'Unnamed workspace'}{request.organisationSubdomain ? <small>{request.organisationSubdomain}</small> : null}</td>
                            <td>{request.requester}<small>{request.phone}</small></td>
                            <td>{request.context ? <strong>{request.context}</strong> : null}{request.location ? <small>{request.location}</small> : null}{request.detail ? <small>{request.detail.length > 140 ? `${request.detail.slice(0, 140)}…` : request.detail}</small> : null}</td>
                            <td><span className={`status-badge status-${request.status.toLowerCase()}`}>{request.status.replaceAll('_', ' ')}</span></td>
                            <td>{new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium' }).format(new Date(request.createdAt))}</td>
                            <td>
                              <select
                                className="input-control"
                                aria-label={`Status for ${request.reference}`}
                                value={request.status}
                                disabled={busy}
                                onChange={(event) => {
                                  const next = event.target.value as AdminRequestRow['status']
                                  const key = `${request.kind}:${request.id}`
                                  if (next === request.status || adminRequestActionKey === key) return
                                  setAdminRequests((current) => current.map((item) => item.kind === request.kind && item.id === request.id ? { ...item, status: next } : item))
                                  void updateAdminRequestStatus(request, next)
                                }}
                              >
                                {ADMIN_REQUEST_STATUSES.map((status) => <option key={status} value={status}>{status.replaceAll('_', ' ')}</option>)}
                              </select>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
                {!adminRequests.length && !adminRequestsLoading && <div className="panel-empty"><h3>No requests</h3><p>Bookshop and scope requests matching these filters will appear here.</p></div>}
                {adminRequestsHasMore && <div className="load-more-row"><button type="button" className="quiet-button" disabled={adminRequestsLoading} onClick={() => void loadAdminRequests(adminRequestPage + 1, true)}>{adminRequestsLoading ? 'Loading…' : `Load more (${adminRequests.length} of ${adminRequestsTotal})`}</button></div>}
              </section>
            </> : <MarketplaceCommercialAdmin />}
          </section>
        )}

        {page === 'accounts' && (
          <section className="workspace-content">
            {selectedAccount ? <>
              <div className="list-toolbar"><div><button className="dashboard-text-link" type="button" onClick={() => setSelectedAccount(null)}>← All users</button><p className="workspace-eyebrow" style={{ marginTop: 12 }}>Account support</p><h2>{selectedAccount.name}</h2><p>{selectedAccount.email} · {selectedAccount.role === 'SUPERADMIN' ? 'Super-admin' : 'User'}</p></div><button type="button" className="quiet-button danger-button" disabled={accountsLoading || selectedAccount.id === user.id || accountSessions.length === 0} onClick={() => void revokeAccountSession(selectedAccount)}>{accountsLoading ? 'Updating…' : `Revoke all sessions (${accountSessions.length})`}</button></div>
              <section className="workspace-panel" style={{ padding: 20 }}><div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}><p>MFA: <strong>{selectedAccount.mfaEnabled ? 'Enabled' : 'Not enabled'}</strong></p><p>Joined: <strong>{new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium' }).format(new Date(selectedAccount.createdAt))}</strong></p><p>Active sessions: <strong>{accountSessions.length}</strong></p><p>Workspace: <strong>{selectedAccount.workspace?.name ?? 'None'}</strong>{selectedAccount.workspace?.status === 'SUSPENDED' ? ' · Suspended' : ''}</p></div>{selectedAccount.id === user.id && <p className="workspace-eyebrow">Your current admin session is protected from this control.</p>}</section>
              <section className="workspace-panel quote-list-panel"><div className="list-toolbar" style={{ padding: '18px 18px 8px' }}><div><h3>Active sessions and devices</h3><p>Each account has one mobile and one desktop slot. Signing in again replaces the earlier session in that device category.</p></div></div><div className="table-scroll"><table className="data-table"><thead><tr><th>Device</th><th>IP</th><th>Last active</th><th>Started</th><th>Expires</th><th>MFA</th><th>Action</th></tr></thead><tbody>
                {accountSessions.map((session) => <tr key={session.id}><td><strong>{session.deviceLabel ?? (session.deviceType === 'MOBILE' ? 'Mobile device' : 'Desktop device')}</strong><small>{session.deviceType === 'MOBILE' ? 'Phone / tablet' : 'Desktop'} · <code>{session.id.slice(0, 8)}</code></small></td><td>{session.ipAddress ?? '—'}</td><td>{new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(session.lastSeenAt))}</td><td>{new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(session.createdAt))}</td><td>{new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(session.expiresAt))}</td><td>{session.mfaVerifiedAt ? 'Verified' : 'No'}</td><td><button type="button" className="dashboard-text-link danger-text" disabled={accountsLoading || selectedAccount.id === user.id} onClick={() => void revokeAccountSession(selectedAccount, session.id)}>Revoke</button></td></tr>)}
              </tbody></table></div>{!accountSessions.length && <div className="panel-empty">No active sessions.</div>}</section>
            </> : <>
              <div className="list-toolbar"><div><p className="workspace-eyebrow">Account support</p><h2>Users and sessions</h2><p>Find an account, review its active sessions, and revoke access when needed.</p></div><span className="workspace-eyebrow">{accountsTotal} users</span></div>
              <div className="filter-row"><input className="input-control search-control" type="search" placeholder="Search name, email, role, or workspace" value={accountSearch} onChange={(event) => setAccountSearch(event.target.value)} /><span className="workspace-eyebrow" aria-live="polite">{accountsLoading ? 'Loading…' : 'Newest first'}</span></div>
              <section className="workspace-panel quote-list-panel"><div className="table-scroll"><table className="data-table"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Workspace</th><th>MFA</th><th>Sessions</th><th>Joined</th><th></th></tr></thead><tbody>
                {adminUsers.map((account) => <tr key={account.id}><td><strong>{account.name}</strong></td><td>{account.email}</td><td>{account.role === 'SUPERADMIN' ? 'Super-admin' : 'User'}</td><td>{account.workspace?.name ?? '—'}{account.workspace?.status === 'SUSPENDED' ? <small>Suspended</small> : null}</td><td>{account.mfaEnabled ? 'On' : 'Off'}</td><td>{account.activeSessionCount}</td><td>{new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium' }).format(new Date(account.createdAt))}</td><td><button type="button" className="dashboard-text-link" onClick={() => void openAccountSessions(account)}>Manage →</button></td></tr>)}
              </tbody></table></div>{!adminUsers.length && !accountsLoading && <div className="panel-empty">No accounts match that search.</div>}{accountsHasMore && <div className="load-more-row"><button type="button" className="quiet-button" disabled={accountsLoading} onClick={() => void fetchAdminUsers(adminUsers.length, true)}>{accountsLoading ? 'Loading…' : `Load more (${adminUsers.length} of ${accountsTotal})`}</button></div>}</section>
            </>}
          </section>
        )}

        {page === 'settings' && settingsSection === 'operations' && (
          <section className="workspace-content">
            <div className="list-toolbar"><div><p className="workspace-eyebrow">Service signals</p><h2>Platform operations</h2><p>Configuration, live Resend API connectivity, and recent operational records.</p></div><span className="workspace-eyebrow" aria-live="polite">{operationsLoading ? 'Refreshing…' : operations ? `Checked ${new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(operations.checkedAt))}` : 'No snapshot loaded'}</span></div>
            <section className="workspace-panel admin-ncba-config" style={{ padding: 20 }}>
              <div className="list-toolbar" style={{ padding: 0, marginBottom: 14 }}><div><p className="workspace-eyebrow">Platform subscriptions</p><h3>NCBA STK Push</h3><p>Credentials for iQuote subscription checkout. Tenant customer-payment credentials remain managed in each workspace.</p></div><span className={`plan-badge ${ncbaConfig?.configured ? 'plan-active' : 'plan-pastdue'}`}>{ncbaConfig?.configured ? 'Configured' : 'Not configured'}</span></div>
              {ncbaConfig && <p className="workspace-eyebrow">Source: {ncbaConfig.source === 'ADMIN' ? 'Super-admin settings' : ncbaConfig.source === 'ENVIRONMENT' ? 'Server environment' : 'Not set'}{ncbaConfig.updatedAt ? ` · Updated ${new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(ncbaConfig.updatedAt))}` : ''}</p>}
              {!ncbaConfig?.encryptionReady && <div className="workspace-alert" style={{ display: 'block' }}>Credential encryption is not configured. Set <code>EMAIL_SETTINGS_ENCRYPTION_KEY</code> to a random value of at least 32 characters on the API before saving credentials.</div>}
              <form className="onboarding-form" onSubmit={(event) => void saveNcbaConfig(event)}>
                <div className="admin-ncba-fields">
                  <label>NCBA STK username<input className="input-control" autoComplete="off" required value={ncbaInputs.username} onChange={(event) => setNcbaInputs((current) => ({ ...current, username: event.target.value }))} /></label>
                  <label>STK secret key<input className="input-control" type="password" autoComplete="new-password" required={!ncbaConfig?.secretConfigured} placeholder={ncbaConfig?.secretConfigured ? 'Saved securely · leave blank to keep current key' : 'Enter secret key'} value={ncbaInputs.secret} onChange={(event) => setNcbaInputs((current) => ({ ...current, secret: event.target.value }))} /></label>
                  <label>NCBA Paybill number<input className="input-control" autoComplete="off" required value={ncbaInputs.paybillNumber} onChange={(event) => setNcbaInputs((current) => ({ ...current, paybillNumber: event.target.value }))} /></label>
                  <label>Till account reference<input className="input-control" autoComplete="off" required value={ncbaInputs.tillAccountNumber} onChange={(event) => setNcbaInputs((current) => ({ ...current, tillAccountNumber: event.target.value }))} /></label>
                </div>
                <label>Reason for change<input className="input-control" minLength={5} maxLength={500} required value={ncbaInputs.reason} onChange={(event) => setNcbaInputs((current) => ({ ...current, reason: event.target.value }))} placeholder="For example: NCBA production credentials activated" /></label>
                <div className="admin-pricing-actions"><span role="status">{ncbaMessage}</span><button className="button button-primary" type="submit" disabled={ncbaBusy || !ncbaConfig?.encryptionReady}>{ncbaBusy ? 'Saving securely…' : 'Save NCBA settings'}</button></div>
              </form>
              <p className="admin-ncba-footnote">Secrets are encrypted before database storage and never returned by the settings API. Saving updates the STK client configuration; this page does not perform a live NCBA credential test.</p>
            </section>
            <section className="workspace-panel" style={{ padding: 20 }}>
              <div className="list-toolbar" style={{ padding: 0, marginBottom: 14 }}><div><p className="workspace-eyebrow">Document intake</p><h3>Document reader (self-hosted OCR)</h3><p>Reads text from photos and scanned PDFs using Tesseract on this server. Text PDFs, spreadsheets, and CSV files are read locally too. No cloud account and no per-page billing.</p></div><span className={`plan-badge ${operations?.ocr.configured ? 'plan-active' : 'plan-pastdue'}`}>{operations?.ocr.configured ? 'Active' : operationsLoading ? 'Checking' : 'Not running'}</span></div>
              {operations?.ocr.configured ? <p className="workspace-eyebrow">Engine: {operations.ocr.engine} {operations.ocr.engineVersion ?? ''} · photos ready · scanned PDFs: {operations.ocr.scannedPdfConfigured ? `ready (up to ${operations.ocr.maxPdfPages} pages)` : 'needs poppler-utils on the server'}</p> : <>
                <div className="workspace-alert" style={{ display: 'block' }}>The document reader is not running on this server. Photos and scanned PDFs will be rejected with a message asking for a typed list; text PDFs, spreadsheets and CSV files still work.</div>
                <p className="admin-ncba-footnote">The engine is installed in the API image, not configured here. If this panel shows “Not running”, the container is missing <code>tesseract-ocr</code> or <code>poppler-utils</code> — rebuild and redeploy the API. There are no credentials to enter: everything runs on this machine.</p>
              </>}
            </section>
            <section className="workspace-panel product-update-admin" style={{ padding: 20 }}>
              <div className="list-toolbar" style={{ padding: 0, marginBottom: 14 }}><div><p className="workspace-eyebrow">Customer communication</p><h3>Publish a dashboard update</h3><p>Owners of active workspaces will see this in What’s new. It will not interrupt their work or send email.</p></div></div>
              <form className="onboarding-form" onSubmit={(event) => void publishProductUpdate(event)}>
                <div className="admin-ncba-fields">
                  <label>Feature area<input className="input-control" required maxLength={80} value={updateFeature} onChange={(event) => setUpdateFeature(event.target.value)} placeholder="For example: Invoices" /></label>
                  <label>Update title<input className="input-control" required minLength={4} maxLength={120} value={updateTitle} onChange={(event) => setUpdateTitle(event.target.value)} placeholder="For example: Faster invoice payments" /></label>
                </div>
                <label>What changed<textarea className="input-control" required minLength={10} maxLength={1600} rows={4} value={updateDetails} onChange={(event) => setUpdateDetails(event.target.value)} placeholder="Explain what changed and where the owner can find it." /></label>
                <div className="admin-pricing-actions"><span role="status">{updateMessage}</span><button className="button button-primary" type="submit" disabled={updateBusy}>{updateBusy ? 'Publishing…' : 'Publish to workspace owners'}</button></div>
              </form>
            </section>
            {operations && <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
                <section className="workspace-panel" style={{ padding: 18 }}><p className="workspace-eyebrow">Database</p><strong>{operations.database}</strong></section>
                <section className="workspace-panel" style={{ padding: 18 }}><p className="workspace-eyebrow">Email API key</p><strong>{operations.emailProvider}</strong></section>
                <section className="workspace-panel" style={{ padding: 18 }}><p className="workspace-eyebrow">Resend live health</p><strong>{operations.emailProviderHealth}</strong></section>
                <section className="workspace-panel" style={{ padding: 18 }}><p className="workspace-eyebrow">Sender configuration</p><strong>{operations.sender}</strong></section>
                <section className="workspace-panel" style={{ padding: 18 }}><p className="workspace-eyebrow">Webhook secret</p><strong>{operations.webhookSecret}</strong></section>
                <section className="workspace-panel" style={{ padding: 18 }}><p className="workspace-eyebrow">API process uptime</p><strong>{Math.floor(operations.uptimeSeconds / 3600)}h {Math.floor((operations.uptimeSeconds % 3600) / 60)}m</strong></section>
              </div>
              <section className="workspace-panel" style={{ padding: 20 }}><h3>Email deliveries</h3><div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}><div><p className="workspace-eyebrow">Last 24 hours</p>{Object.entries(operations.deliveryCounts24h).map(([status, count]) => <p key={status}><strong>{status}</strong> · {count}</p>)}{!Object.keys(operations.deliveryCounts24h).length && <p>No delivery records.</p>}</div><div><p className="workspace-eyebrow">Last 7 days</p>{Object.entries(operations.deliveryCounts7d).map(([status, count]) => <p key={status}><strong>{status}</strong> · {count}</p>)}{!Object.keys(operations.deliveryCounts7d).length && <p>No delivery records.</p>}</div></div></section>
              <section className="workspace-panel" style={{ padding: 20 }}><h3>Webhook activity</h3><p>{operations.webhook.events24h} events processed in the last 24 hours · {operations.webhook.failures24h} processing failures in the last 24 hours.</p><p>{operations.webhook.latest ? `Latest: ${operations.webhook.latest.eventType} · ${operations.webhook.latest.processingStatus} · ${new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(operations.webhook.latest.receivedAt))}` : 'No webhook events recorded yet.'}</p>{operations.webhook.failures.length > 0 && <div className="table-scroll"><table className="data-table"><thead><tr><th>Received</th><th>Event</th><th>Source</th><th>Processing error</th><th>Support action</th></tr></thead><tbody>{operations.webhook.failures.map((event) => <tr key={event.id}><td>{new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(event.receivedAt))}</td><td>{event.eventType}</td><td>{event.source}</td><td>{event.processingError ?? 'No error detail recorded'}</td><td><button type="button" className="dashboard-text-link" disabled={operationsLoading} onClick={() => void reprocessWebhook(event.id)}>Reprocess</button></td></tr>)}</tbody></table></div>}</section>
              <section className="workspace-panel quote-list-panel"><div className="list-toolbar" style={{ padding: '18px 18px 8px' }}><div><h3>Delivery incidents</h3><p>Failed, bounced, or pending for more than ten minutes · last 7 days</p></div><span className="workspace-eyebrow">{operations.incidents.length} shown</span></div><div className="table-scroll"><table className="data-table"><thead><tr><th>Time</th><th>State</th><th>Workspace</th><th>Quote</th><th>Recipient</th><th>Issue</th></tr></thead><tbody>
                {operations.incidents.map((incident) => <tr key={incident.id}><td>{new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(incident.createdAt))}</td><td><span className={`quote-status status-${incident.status.toLowerCase()}`}>{incident.status}</span></td><td>{incident.quote.organisation.name}</td><td>{incident.quote.documentNumber}</td><td>{incident.recipientEmail}</td><td>{incident.errorMessage ?? (incident.status === 'PENDING' ? 'No provider response after 10 minutes' : 'No provider error detail')}</td></tr>)}
              </tbody></table></div>{!operations.incidents.length && <div className="panel-empty">No recent delivery incidents.</div>}</section>
            </>}
          </section>
        )}

        {page === 'reports' && (
          <section className="workspace-content">
            <div className="list-toolbar"><div><p className="workspace-eyebrow">Paying customers</p><h2>Subscriber business reports</h2><p>Only active, non-simulated subscriber workspaces are included. Quotes, invoices, payments, and balances stay separate and currency-specific.</p></div><label className="workspace-eyebrow">Period <select className="input-control" value={platformReportRange} onChange={(event) => setPlatformReportRange(event.target.value)}><option value="7d">7 days</option><option value="30d">30 days</option><option value="90d">90 days</option><option value="365d">1 year</option></select></label></div>
            {platformReportLoading && !platformReport ? <main className="workspace-loading">Loading platform report…</main> : platformReport && <>
              <p className="workspace-eyebrow" aria-live="polite">{platformReportLoading ? 'Updating…' : `${new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium' }).format(new Date(platformReport.from))} – ${new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium' }).format(new Date(platformReport.to))}`}</p>
              <section className="workspace-panel quote-list-panel"><div className="table-scroll"><table className="data-table"><thead><tr><th>Currency</th><th>Quoted value</th><th>Invoiced</th><th>Invoice paid amount</th><th>Receivables</th><th>Recorded payments</th></tr></thead><tbody>
                {platformReport.currencyTotals.map((row) => <tr key={row.currency}><td><strong>{row.currency}</strong></td><td>{formatMoney(row.quoted, row.currency)}</td><td>{formatMoney(row.invoiced, row.currency)}</td><td>{formatMoney(row.invoicePaid, row.currency)}</td><td>{formatMoney(row.receivables, row.currency)}</td><td>{formatMoney(row.paymentsRecorded, row.currency)}</td></tr>)}
              </tbody></table></div>{!platformReport.currencyTotals.length && <div className="panel-empty">No quote, invoice, or payment activity in this period.</div>}</section>
              <section className="workspace-panel quote-list-panel"><div className="list-toolbar" style={{ padding: '18px 18px 8px' }}><div><h3>Invoice reconciliation</h3><p>Compares each invoice's stored paid and balance amounts with its immutable payment records.</p></div><span className="workspace-eyebrow">{platformReport.reconciliation.issueCount} mismatches</span></div>{platformReport.reconciliation.invoices.length > 0 ? <div className="table-scroll"><table className="data-table"><thead><tr><th>Workspace</th><th>Invoice</th><th>Currency</th><th>Invoice total</th><th>Stored paid</th><th>Payment records</th><th>Stored balance</th></tr></thead><tbody>{platformReport.reconciliation.invoices.map((invoice) => <tr key={invoice.id}><td>{invoice.organisation}</td><td>{invoice.invoiceNumber}</td><td>{invoice.currency}</td><td>{formatMoney(invoice.invoiceTotal, invoice.currency)}</td><td>{formatMoney(invoice.invoicePaid, invoice.currency)}</td><td>{formatMoney(invoice.paymentEvents, invoice.currency)}</td><td>{formatMoney(invoice.balanceDue, invoice.currency)}</td></tr>)}</tbody></table></div> : <div className="panel-empty">Invoice totals reconcile with recorded payment rows.</div>}</section>
              <section className="workspace-panel quote-list-panel"><div className="list-toolbar" style={{ padding: '18px 18px 8px' }}><div><h3>Activity over time</h3><p>Each row remains scoped to one currency.</p></div></div><div className="table-scroll"><table className="data-table"><thead><tr><th>Period</th><th>Currency</th><th>Quotes</th><th>Quoted</th><th>Invoices</th><th>Invoiced</th><th>Payments</th><th>Recorded amount</th></tr></thead><tbody>
                {platformReport.periods.map((row) => <tr key={`${row.bucket}-${row.currency}`}><td>{new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium' }).format(new Date(row.bucket))}</td><td>{row.currency}</td><td>{row.quoteCount}</td><td>{formatMoney(row.quoted, row.currency)}</td><td>{row.invoiceCount}</td><td>{formatMoney(row.invoiced, row.currency)}</td><td>{row.paymentCount}</td><td>{formatMoney(row.paymentsRecorded, row.currency)}</td></tr>)}
              </tbody></table></div>{!platformReport.periods.length && <div className="panel-empty">No activity buckets for the selected period.</div>}</section>
            </>}
          </section>
        )}

        {page === 'settings' && settingsSection === 'system' && (
          <section className="workspace-content">
            <div className="list-toolbar"><div><p className="workspace-eyebrow">Governance</p><h2>Super-admin activity</h2><p>Security and workspace lifecycle actions are recorded here.</p></div><span className="workspace-eyebrow">{auditTotal} events</span></div>
            <div className="filter-row"><input className="input-control search-control" type="search" placeholder="Search admin, action, workspace, or reason" value={auditSearch} onChange={(event) => setAuditSearch(event.target.value)} /><span className="workspace-eyebrow" aria-live="polite">{auditLoading ? 'Loading…' : 'Newest first'}</span></div>
            <section className="workspace-panel quote-list-panel"><div className="table-scroll"><table className="data-table"><thead><tr><th>When</th><th>Admin</th><th>Action</th><th>Target</th><th>Details</th><th>IP address</th></tr></thead><tbody>
              {auditEvents.map((event) => <tr key={event.id}><td>{new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(event.createdAt))}</td><td>{event.actorEmail}</td><td><strong>{event.action.replaceAll('_', ' ').toLowerCase()}</strong></td><td>{event.targetType}{event.targetId ? <small>{event.targetId}</small> : null}</td><td>{event.metadata?.reason ?? event.summary}</td><td>{event.ipAddress ?? '—'}</td></tr>)}
            </tbody></table></div>
              {!auditEvents.length && !auditLoading && <div className="panel-empty"><h3>No admin activity yet</h3><p>New sensitive actions will appear here.</p></div>}
              {auditHasMore && <div className="load-more-row"><button type="button" className="quiet-button" onClick={() => void loadMoreAudit()} disabled={auditLoading}>{auditLoading ? 'Loading…' : `Load older events (${auditEvents.length} of ${auditTotal})`}</button></div>}
            </section>
          </section>
        )}

        {page === 'settings' && settingsSection === 'system' && (
          <section className="workspace-content">
            <div className="list-toolbar"><div><p className="workspace-eyebrow">Account protection</p><h2>Super-admin security</h2></div></div>
            <section className="workspace-panel" style={{ maxWidth: 720, padding: 28 }}>
              <h3>Authenticator app</h3>
              <p>{mfaEnabled ? 'Two-step verification is required for this super-admin account. It cannot be disabled from the dashboard.' : 'Add an authenticator app to protect this super-admin account. Scan or enter the setup key, then confirm a current code.'}</p>
              {!mfaEnabled && mfaSecret && <div className="workspace-alert" style={{ display: 'block' }}><strong>Setup key</strong><p style={{ marginBottom: 8 }}>Add an account manually in your authenticator app with issuer iQuote.</p><code>{mfaSecret}</code><p style={{ marginBottom: 0 }}>Account: {user.email}</p></div>}
              {!mfaEnabled && <form className="onboarding-form" onSubmit={submitMfa}>
                <label>Confirm authenticator code<input className="input-control" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" required value={mfaCode} onChange={event => setMfaCode(event.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="000000" /></label>
                {mfaMessage && <p role="status">{mfaMessage}</p>}
                <button className="quiet-button" disabled={mfaBusy || !mfaSecret}>{mfaBusy ? 'Saving…' : 'Enable MFA'}</button>
              </form>}
              {!mfaEnabled && !mfaSecret && <button className="quiet-button" type="button" onClick={() => void openSecurity()}>Generate setup key</button>}
            </section>
          </section>
        )}
      </main>
    </div>
  )
}

function WorkspaceDetailView({ data, actionBusy, paymentMessage, error, onApprove, onSuspend, onRestore, onArchive, onUnarchive, onChangePlan, onMarkPaid, onDismissPaymentMessage, onDelete, onBack }: { data: WorkspaceDetailData; actionBusy: boolean; paymentMessage: string; error: string; onApprove: (reason: string) => void; onSuspend: (reason: string) => void; onRestore: () => void; onArchive: (reason: string) => void; onUnarchive: () => void; onChangePlan: (plan: string, reason: string) => void; onMarkPaid: (input: { plan: string; reason: string; extendFrom: 'LATEST' | 'NOW'; reopen: boolean }) => void; onDismissPaymentMessage: () => void; onDelete: (confirmName: string, reason: string) => void; onBack: () => void }) {
  const [suspensionReason, setSuspensionReason] = useState('')
  const [archiveReason, setArchiveReason] = useState('')
  const [approvalReason, setApprovalReason] = useState('')
  const [selectedPlan, setSelectedPlan] = useState(data.workspace.subscription?.plan ?? 'STARTER')
  const [planReason, setPlanReason] = useState('')
  const [paidPlan, setPaidPlan] = useState(data.workspace.subscription?.plan ?? 'STARTER')
  const [paidReason, setPaidReason] = useState('')
  const [paidExtendFrom, setPaidExtendFrom] = useState<'LATEST' | 'NOW'>('LATEST')
  const [paidReopen, setPaidReopen] = useState(true)
  const [deleteName, setDeleteName] = useState('')
  const [deleteReason, setDeleteReason] = useState('')
  const { workspace, recentQuotes, recentJobs, recentInvoices } = data
  const joined = new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium' }).format(new Date(workspace.createdAt))
  return <section className="workspace-content workspace-detail-page workspace-drawer-content">
    {error && <div className="workspace-alert workspace-alert-inline" role="alert"><span>{error}</span></div>}
    <div className="list-toolbar">
      <div><button className="dashboard-text-link" type="button" onClick={onBack}>← All workspaces</button><p className="workspace-eyebrow" style={{ marginTop: 12 }}>Workspace profile · Joined {joined}</p><h2>{workspace.name}</h2><p>{workspace.businessType ?? 'General business'}{workspace.country ? ` · ${workspace.country}` : ''}</p></div>
      <span className={planBadgeClass(workspace.subscription?.status ?? '')}>{workspace.subscription?.plan ?? 'FREE'}<small>{trialStatus(workspace)}</small></span>
    </div>

    <section className="workspace-panel" style={{ padding: 20, borderColor: workspace.status !== 'ACTIVE' ? '#efb3aa' : undefined }}>
      <div className="list-toolbar" style={{ padding: 0 }}><div><h3>Workspace access</h3><p>Current state: <span className={`workspace-state ${workspace.status === 'SUSPENDED' ? 'suspended' : workspace.status === 'ARCHIVED' ? 'archived' : 'active'}`}>{workspace.status === 'ARCHIVED' ? 'Archived' : workspace.status === 'SUSPENDED' ? 'Suspended' : 'Active'}</span></p></div></div>
      {workspace.suspendedAt && <div style={{ marginTop: 14 }}><p><strong>Last suspension reason:</strong> {workspace.suspensionReason}</p><small>Suspended {new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(workspace.suspendedAt))} by {workspace.suspendedByEmail ?? 'super-admin'}.</small>{workspace.restoredAt && <p><small>Restored {new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(workspace.restoredAt))} by {workspace.restoredByEmail ?? 'super-admin'}.</small></p>}</div>}
      {workspace.archivedAt && <div style={{ marginTop: 14 }}><p><strong>Archive reason:</strong> {workspace.archiveReason}</p><small>Archived {new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(workspace.archivedAt))} by {workspace.archivedByEmail ?? 'super-admin'}. Workspace data is retained; customer links are unavailable until restored.</small>{workspace.unarchivedAt && <p><small>Last restored from archive {new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(workspace.unarchivedAt))} by {workspace.unarchivedByEmail ?? 'super-admin'}.</small></p>}</div>}
      {workspace.status === 'ARCHIVED' ? <div style={{ marginTop: 14 }}><button type="button" className="quiet-button" disabled={actionBusy} onClick={() => { if (window.confirm(`Restore ${workspace.name} from archive? This restores its previous ${workspace.statusBeforeArchive === 'SUSPENDED' ? 'suspended' : 'active'} state.`)) onUnarchive() }}>{actionBusy ? 'Restoring…' : 'Restore from archive'}</button></div> : <>
        {workspace.status === 'PENDING' ? <form className="workspace-suspend-form" onSubmit={(event) => { event.preventDefault(); if (window.confirm(`Approve ${workspace.name} and allow workspace access?`)) onApprove(approvalReason) }}><label htmlFor="workspace-approval-reason">Approval reason required</label><input id="workspace-approval-reason" className="input-control" minLength={5} maxLength={500} value={approvalReason} onChange={(event) => setApprovalReason(event.target.value)} placeholder="For example: business verification completed" required /><button type="submit" className="quiet-button" disabled={actionBusy || approvalReason.trim().length < 5}>{actionBusy ? 'Approving…' : 'Approve workspace'}</button></form> : workspace.status === 'SUSPENDED' ? <div style={{ marginTop: 14 }}><button type="button" className="quiet-button" disabled={actionBusy} onClick={() => { if (window.confirm(`Restore access to ${workspace.name}?`)) onRestore() }}>{actionBusy ? 'Restoring…' : 'Restore access'}</button></div> : <form className="workspace-suspend-form" onSubmit={(event) => { event.preventDefault(); if (window.confirm(`Suspend ${workspace.name}? The workspace owner and team will lose dashboard access until restored.`)) onSuspend(suspensionReason) }}><label htmlFor="workspace-suspension-reason">Reason required</label><input id="workspace-suspension-reason" className="input-control" minLength={5} maxLength={500} value={suspensionReason} onChange={(event) => setSuspensionReason(event.target.value)} placeholder="For example: billing issue or policy review" required /><button type="submit" className="quiet-button danger-button" disabled={actionBusy || suspensionReason.trim().length < 5}>{actionBusy ? 'Suspending…' : 'Suspend workspace'}</button></form>}
        <form className="workspace-suspend-form workspace-archive-form" onSubmit={(event) => { event.preventDefault(); if (window.confirm(`Archive ${workspace.name}? Dashboard access and public quote/project links will be disabled. All workspace data will be retained and can be restored.`)) onArchive(archiveReason) }}><label htmlFor="workspace-archive-reason">Archive reason required</label><input id="workspace-archive-reason" className="input-control" minLength={5} maxLength={500} value={archiveReason} onChange={(event) => setArchiveReason(event.target.value)} placeholder="For example: customer requested closure" required /><button type="submit" className="quiet-button danger-button" disabled={actionBusy || archiveReason.trim().length < 5}>{actionBusy ? 'Archiving…' : 'Archive workspace'}</button></form>
      </>}
    </section>

    <section className="workspace-panel workspace-plan-control">
      <h3>Subscription package</h3>
      <p>This is an admin override: package access changes immediately, but it does not charge the customer or record a payment. Billing status and payment history stay unchanged. Archived workspaces must be restored first.</p>
      <form className="workspace-suspend-form" onSubmit={(event) => { event.preventDefault(); onChangePlan(selectedPlan, planReason) }}>
        <label htmlFor="workspace-plan-select">Package</label>
        <select id="workspace-plan-select" className="input-control" value={selectedPlan} onChange={(event) => setSelectedPlan(event.target.value)}><option value="STARTER">Starter</option><option value="GROWTH">Growth</option><option value="TEAM">Team</option></select>
        <label htmlFor="workspace-plan-reason">Reason required</label>
        <input id="workspace-plan-reason" className="input-control" minLength={5} maxLength={500} required value={planReason} onChange={(event) => setPlanReason(event.target.value)} placeholder="For example: approved package change" />
        <button type="submit" className="quiet-button" disabled={actionBusy || data.workspace.status === 'ARCHIVED' || selectedPlan === data.workspace.subscription?.plan || planReason.trim().length < 5}>{actionBusy ? 'Updating…' : 'Apply package'}</button>
      </form>
    </section>

    <section className="workspace-panel workspace-plan-control">
      <h3>Record a payment</h3>
      <p>For money that arrived outside the NCBA prompt, such as a bank transfer or cash, or for a payment NCBA confirmed but the app never saw. This sets the package, marks the subscription active, and runs access to one month later. A workspace suspended for billing reopens automatically; one suspended for policy only reopens if you tick the box below. Archived workspaces must be restored first.</p>
      <p>Billing status: <strong>{workspace.subscription ? `${workspace.subscription.plan} · ${workspace.subscription.status}${workspace.subscription.simulated ? ' · simulated' : ''}` : 'No subscription record'}</strong>{workspace.suspensionCode ? ` · Held for ${workspace.suspensionCode === 'BILLING' ? 'billing' : 'policy'}` : ''}</p>
      <form className="workspace-suspend-form" onSubmit={(event) => { event.preventDefault(); if (window.confirm(`Record a payment on the ${paidPlan} package for ${workspace.name}?`)) onMarkPaid({ plan: paidPlan, reason: paidReason, extendFrom: paidExtendFrom, reopen: paidReopen }) }}>
        <label htmlFor="workspace-paid-plan">Package paid for</label>
        <select id="workspace-paid-plan" className="input-control" value={paidPlan} onChange={(event) => setPaidPlan(event.target.value)}><option value="STARTER">Starter</option><option value="GROWTH">Growth</option><option value="TEAM">Team</option></select>
        <label htmlFor="workspace-paid-extend">New period starts from</label>
        <select id="workspace-paid-extend" className="input-control" value={paidExtendFrom} onChange={(event) => setPaidExtendFrom(event.target.value === 'NOW' ? 'NOW' : 'LATEST')}><option value="LATEST">Current period end (no lost days)</option><option value="NOW">Today (discard remaining days)</option></select>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}><input type="checkbox" checked={paidReopen} onChange={(event) => setPaidReopen(event.target.checked)} /> Reopen the workspace if it is suspended or archived</label>
        <label htmlFor="workspace-paid-reason">Reason required</label>
        <input id="workspace-paid-reason" className="input-control" minLength={5} maxLength={500} required value={paidReason} onChange={(event) => setPaidReason(event.target.value)} placeholder="For example: KES 3,500 received by bank transfer, ref 88214" />
        {paidReason.length > 0 && paidReason.trim().length < 5 && <p className="workspace-field-error">Reason must be at least 5 characters.</p>}
        <button type="submit" className="quiet-button" disabled={actionBusy || workspace.status === 'ARCHIVED' || !workspace.subscription || paidReason.trim().length < 5}>{actionBusy ? 'Recording…' : 'Record payment and extend access'}</button>
      </form>
      {!workspace.subscription && <p className="workspace-hint">This workspace has no subscription record, so a payment cannot be recorded against it yet.</p>}
      {workspace.status === 'ARCHIVED' && <p className="workspace-hint">Restore this workspace from archive first — payments cannot be recorded against archived workspaces.</p>}
      {paymentMessage && <div className="workspace-toast workspace-toast-success" role="status" aria-live="polite"><span>{paymentMessage}</span><button type="button" className="workspace-toast-dismiss" aria-label="Dismiss" onClick={onDismissPaymentMessage}>×</button></div>}
    </section>

    <section className="workspace-panel workspace-permanent-delete-note">
      <h3>Permanent deletion</h3>
      <p>This permanently deletes this workspace, its quotes, invoices, payments, jobs, customer records, and uploaded job files. Linked users lose this workspace membership and their active sessions are revoked; their login accounts remain. This cannot be undone. Archive the workspace first and download any records you need.</p>
      {workspace.status !== 'ARCHIVED' ? <p><strong>Archive this workspace before permanent deletion is enabled.</strong></p> : <form className="workspace-suspend-form" onSubmit={(event) => { event.preventDefault(); if (window.confirm(`Permanently delete ${workspace.name || 'Unnamed workspace'} and all of its data? This cannot be undone.`)) onDelete(deleteName, deleteReason) }}>
        <label htmlFor="workspace-delete-name">Type the workspace name exactly: <strong>{workspace.name || 'Unnamed workspace'}</strong></label>
        <input id="workspace-delete-name" className="input-control" required autoComplete="off" value={deleteName} onChange={(event) => setDeleteName(event.target.value)} />
        <label htmlFor="workspace-delete-reason">Reason required</label>
        <input id="workspace-delete-reason" className="input-control" minLength={10} maxLength={500} required value={deleteReason} onChange={(event) => setDeleteReason(event.target.value)} placeholder="Explain the approved deletion request" />
        <button type="submit" className="quiet-button danger-button" disabled={actionBusy || deleteName !== (workspace.name || 'Unnamed workspace') || deleteReason.trim().length < 10}>{actionBusy ? 'Deleting workspace…' : 'Permanently delete workspace'}</button>
      </form>}
    </section>

    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
      {[
        ['Quotes', workspace.metrics.quoteCount], ['Customers', workspace.metrics.customerCount], ['Jobs', workspace.metrics.jobCount], ['Invoices', workspace.metrics.invoiceCount],
      ].map(([label, value]) => <section className="workspace-panel" key={label} style={{ padding: 18 }}><p className="workspace-eyebrow">{label}</p><strong style={{ fontSize: 24 }}>{value}</strong></section>)}
    </div>

    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }}>
      <section className="workspace-panel" style={{ padding: 20 }}>
        <h3>Account &amp; owner</h3>
        <p><strong>{workspace.owner.name}</strong><br />{workspace.owner.email}</p>
        <p>{workspace.email ?? 'No business email'}{workspace.phone ? ` · ${workspace.phone}` : ''}</p>
        {workspace.website && <p><a href={workspace.website} target="_blank" rel="noreferrer">{workspace.website}</a></p>}
        <p>Owner account: {workspace.owner.mfaEnabled ? 'MFA enabled' : 'MFA not enabled'}</p>
        <p>Plan: {workspace.subscription ? `${workspace.subscription.plan} · ${workspace.subscription.billingInterval.toLowerCase()} · ${workspace.subscription.simulated ? 'simulated billing' : 'provider billing'}` : 'No subscription record'}</p>
      </section>
      <section className="workspace-panel" style={{ padding: 20 }}>
        <h3>Team ({workspace.members.length})</h3>
        {workspace.members.length ? <ul style={{ paddingLeft: 18 }}>{workspace.members.map(member => <li key={member.id} style={{ margin: '10px 0' }}><strong>{member.name}</strong> · {member.teamRole.toLowerCase()}<small style={{ display: 'block' }}>{member.email}</small></li>)}</ul> : <p>No additional team members are linked to this workspace.</p>}
      </section>
    </div>

    <section className="workspace-panel quote-list-panel">
      <div className="list-toolbar" style={{ padding: '18px 18px 8px' }}><div><h3>Recent quotes</h3><p>Latest activity and delivery status</p></div></div>
      <div className="table-scroll"><table className="data-table"><thead><tr><th>Quote</th><th>Customer</th><th>Total</th><th>Status</th><th>Delivery</th><th>Updated</th></tr></thead><tbody>
        {recentQuotes.map(quote => <tr key={quote.id}><td><strong>{quote.documentNumber}</strong></td><td>{quote.customer.name}</td><td>{formatMoney(quote.total, quote.currency)}</td><td>{quote.status}</td><td>{quote.delivery?.status ?? 'Not sent'}{quote.delivery?.errorMessage ? <small>{quote.delivery.errorMessage}</small> : null}</td><td>{new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium' }).format(new Date(quote.updatedAt))}</td></tr>)}
      </tbody></table></div>
      {!recentQuotes.length && <div className="panel-empty">No quotes yet.</div>}
    </section>

    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
      <section className="workspace-panel quote-list-panel"><div className="list-toolbar" style={{ padding: '18px 18px 8px' }}><div><h3>Recent jobs</h3></div></div><div className="table-scroll"><table className="data-table"><thead><tr><th>Job</th><th>Status</th><th>Updated</th></tr></thead><tbody>{recentJobs.map(job => <tr key={job.id}><td><strong>{job.title}</strong></td><td>{job.status.replaceAll('_', ' ')}</td><td>{new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium' }).format(new Date(job.updatedAt))}</td></tr>)}</tbody></table></div>{!recentJobs.length && <div className="panel-empty">No jobs yet.</div>}</section>
      <section className="workspace-panel quote-list-panel"><div className="list-toolbar" style={{ padding: '18px 18px 8px' }}><div><h3>Recent invoices</h3></div></div><div className="table-scroll"><table className="data-table"><thead><tr><th>Invoice</th><th>Status</th><th>Total</th><th>Balance</th></tr></thead><tbody>{recentInvoices.map(invoice => <tr key={invoice.id}><td><strong>{invoice.invoiceNumber}</strong></td><td>{invoice.status.replaceAll('_', ' ')}</td><td>{formatMoney(invoice.total, invoice.currency)}</td><td>{formatMoney(invoice.balanceDue, invoice.currency)}</td></tr>)}</tbody></table></div>{!recentInvoices.length && <div className="panel-empty">No invoices yet.</div>}</section>
    </div>
  </section>
}
