import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { apiRequest, formatMoney, assetUrl } from './api'
import LogoUpload from './LogoUpload'
import PublicQuote from './PublicQuote'
import QuoteDocument, { type QuoteDocumentData, type QuoteLine } from './QuoteDocument'
import { describeExchangeRate } from './pdf/format'
import { QuotePdfDownloadLink } from './QuotePdf'
import QuoteChatter from './QuoteChatter'
import NotificationCenter from './NotificationCenter'
import NotificationToasts, { toastFromMessage, toastFromNotification, type Toast } from './NotificationToasts'
import type { LiveMessage } from './useLiveNotifications'
import ProductUpdates from './ProductUpdates'
import PwaControls from './PwaControls'
import DocumentDesignSettings from './DocumentDesignSettings'
import JobsPanel from './JobsPanel'
import InvoicesPanel from './InvoicesPanel'
import ReceiptsPanel from './ReceiptsPanel'
import FinancePanel from './FinancePanel'
import ReportsPanel from './ReportsPanel'
import TeamPanel from './TeamPanel'
import SuppliersPanel from './SuppliersPanel'
import MarketplaceSetup, { type MarketplaceProfile } from './MarketplaceSetup'
import RFQPanel from './RFQPanel'
import SupplierInbox from './SupplierInbox'
import SupplierApplications from './SupplierApplications'
import PurchaseOrdersPanel from './PurchaseOrdersPanel'
import ProcurementPanel from './ProcurementPanel'
import PriceListsPanel from './PriceListsPanel'
import RestockingPanel from './RestockingPanel'
import BookshopEnquiriesPanel, { type BookshopEnquiry } from './BookshopEnquiriesPanel'
import ScopeEnquiriesPanel, { type ScopeEnquiry } from './ScopeEnquiriesPanel'
import { SCOPE_META, scopeMetaForBusiness } from './scopeMeta'
import CatalogueQrPanel from './CatalogueQrPanel'
import BooklistEnquiryQrPanel from './BooklistEnquiryQrPanel'
import DataTransferPanel from './DataTransferPanel'
import CategoryPicker from './CategoryPicker'
import WorkspaceAssistant, { type DraftProposal } from './WorkspaceAssistant'
import ContactsModule from './ContactsModule'
import InboxModule from './InboxModule'
import { WorkspaceTabBar, WorkspaceMoreSheet, assertPrimaryMatchesGroups } from './WorkspaceMobileNav'
import './Workspace.css'
import googlePlayBadge from './assets/google-play-badge.svg'

type User = { id: string; name: string; email: string; teamRole?: string }
type EnterpriseSummary = {
  account: {
    accountManager: string
    accountManagerEmail: string
    accountManagerPhone: string | null
    contractEnd: string
    monthlyRFQLimit: number
    status: string
  } | null
  active?: boolean
  rfqsUsedThisMonth: number
  rfqsRemaining: number | null
}
type IndustryTypeOption = { slug: string; name: string }
type TrialUsage = { plan: string; status: string; trialEndsAt: string | null; trialLimits: { quotes: number; invoices: number } | null; trialUsage: { quotes: number; invoices: number } | null }
type Business = {
  id: string
  name: string
  email: string | null
  phone: string | null
  country: string | null
  businessType: string | null
  requestScope?: string | null
  institutionType?: string | null
  modules?: string[]
  currency: string
  defaultTaxRate: number | string | null
  quotePrefix: string | null
  logoUrl: string | null
  website: string | null
  paymentInstructions: string | null
  terms: string | null
  subdomain: string | null
  subscription?: { plan: string; status: string; trialEndsAt: string; simulated: boolean } | null
  documentDesign?: { design?: { email?: { attachPdf?: boolean } } } | null
}
type Customer = { id: string; name: string; phone: string | null; email: string | null; archivedAt: string | null }
type ServiceItem = { id: string; name: string; category: string; kind: 'SERVICE' | 'PRODUCT'; description: string | null; unit: string; defaultPrice: number; defaultTaxRate: number | null; isStarter: boolean; sku: string | null; isbn: string | null; publisher: string | null; subcategory: string | null; supplierName: string | null; supplierSku: string | null; costPrice: number | null; imageUrl: string | null; gradeLevel: string | null; variant: string | null; barcode: string | null; trackStock: boolean; stockQty: number | null; reorderLevel: number | null; marketplaceListed: boolean }
/** `stale` marks a category from another industry pack that an old item still uses: the server refuses it on every save. */
type CatalogueCategory = { name: string; kinds: Array<'SERVICE' | 'PRODUCT'>; stale?: true }
type ProductVariant = { id: string; name: string; sku: string | null; defaultPrice: number; attributes: Record<string, unknown> }
type QuoteTemplate = { id: string; name: string; description: string; workflow: string; lineItems: Array<{ description: string; unit: string }>; defaultNotes: string | null; defaultTerms: string | null; isStarter: boolean }
type ServiceForm = { id: string; name: string; category: string; kind: 'SERVICE' | 'PRODUCT'; description: string; unit: string; defaultPrice: string; defaultTaxRate: string; sku: string; isbn: string; publisher: string; subcategory: string; supplierName: string; supplierSku: string; costPrice: string; imageUrl: string; gradeLevel: string; variant: string; barcode: string; trackStock: boolean; stockQty: string; reorderLevel: string; marketplaceListed: boolean }
type ProductVariantForm = { id: string; name: string; sku: string; defaultPrice: string; attributes: string }
type QuoteStatus = 'DRAFT' | 'SENT' | 'VIEWED' | 'APPROVED' | 'DECLINED' | 'EXPIRED'
type Quote = QuoteDocumentData & {
  id: string
  publicToken: string | null
  status: QuoteStatus
  createdAt: string
  updatedAt: string
  viewedAt: string | null
  decidedAt: string | null
  decisionComment: string | null
  version?: number
  priceListId?: string | null
  parentQuoteId?: string | null
  invoice?: { id: string; invoiceNumber: string; status: string } | null
}
type CurrencyOption = { code: string; name: string; symbol: string; digits: number }
type SavedExchangeRate = { id: string; baseCurrency: string; quoteCurrency: string; rate: number; asOf: string; source: string; note: string | null; stale: boolean }
type ExchangeRateResponse = { baseCurrency: string; quoteCurrency: string; rate: SavedExchangeRate | null; rates: SavedExchangeRate[] }
type QuoteDraft = {
  customerId: string
  validUntil: string
  notes: string
  terms: string
  /** Payment details for this quote. Prefilled from Settings on a new quote; editable here. */
  paymentInstructions: string
  priceListId: string | null
  lines: QuoteLine[]
  /** Currency the quote is priced in. Falls back to the business currency when absent. */
  currency?: string | null
  baseCurrency?: string | null
  exchangeRate?: number | null
  exchangeRateAsOf?: string | null
  exchangeRateSource?: string | null
  fxMarginPercent?: number | null
  fxLine?: string | null
}
type PriceList = { id: string; name: string; currency: string; discountType: 'PERCENT' | 'FIXED'; discountValue: number; active: boolean }
type AiDraftResponse = {
  ok: true
  lines: Array<{ description: string; quantity: number; unit: string; unitPrice: number; taxRate: number | null; needsPrice: boolean }>
  customerName: string | null
  notes: string | null
  validDays: number | null
  assumptions: string[]
  questions: string[]
  warnings: string[]
}
type Page = 'dashboard' | 'quotes' | 'contacts' | 'inbox' | 'services' | 'jobs' | 'invoices' | 'delivery-notes' | 'receipts' | 'profit-loss' | 'expenses' | 'chart-of-accounts' | 'reports' | 'team' | 'settings' | 'editor' | 'conversation' | 'suppliers' | 'marketplace' | 'procurement' | 'price-lists' | 'restocking' | 'booklist-requests' | 'scope-requests'
type ChartRange = '7D' | '30D' | '90D' | '1Y'
type CustomerForm = { id: string; name: string; phone: string; email: string }
type EmailSettings = { provider: 'PLATFORM' | 'CUSTOM'; senderName: string; senderEmail: string; customDomain: string; domainStatus: string; domainRecords: unknown[] | null; apiKeySet: boolean; encryptionReady: boolean; platformSenderAvailable: boolean }
type EmailSettingsForm = { provider: 'PLATFORM' | 'CUSTOM'; senderName: string; senderEmail: string; customDomain: string; apiKey: string }
type WhatsAppSettings = { status: 'DISCONNECTED' | 'CONNECTING' | 'CONNECTED' | 'RECONNECTING'; phoneNumber: string | null; connectedAt: string | null; lastError: string | null; qrImage: string | null; encryptionReady: boolean; assistantEnabled: boolean }
type PaymentSettings = { merchantType: 'TILL' | 'PAYBILL'; tillNumber: string; paybillNumber: string; enabled: boolean; stkCredentialsSet: boolean; notificationCredentialsSet: boolean; encryptionReady: boolean }
type PaymentSettingsForm = { merchantType: 'TILL' | 'PAYBILL'; tillNumber: string; paybillNumber: string; stkUsername: string; stkSecret: string; notificationUsername: string; notificationPassword: string; notificationSecret: string; enabled: boolean }
type DeliveryStatus = 'PENDING' | 'SENT' | 'DELIVERED' | 'BOUNCED' | 'SUPPRESSED' | 'FAILED'
type WhatsAppDelivery = {
  id: string
  status: DeliveryStatus
  recipientPhone: string
  sentAt: string | null
  errorMessage: string | null
  createdAt: string
}
type QuoteDelivery = {
  id: string
  status: DeliveryStatus
  recipientEmail: string
  sentAt: string | null
  deliveredAt: string | null
  bouncedAt: string | null
  errorMessage: string | null
  messageId: string | null
  attachedPdf?: boolean
  pdfBytes?: number | null
  attachmentError?: string | null
}

const blankCustomer: CustomerForm = { id: '', name: '', phone: '', email: '' }
const blankService: ServiceForm = { id: '', name: '', category: '', kind: 'SERVICE', description: '', unit: 'job', defaultPrice: '0', defaultTaxRate: '', sku: '', isbn: '', publisher: '', subcategory: '', supplierName: '', supplierSku: '', costPrice: '', imageUrl: '', gradeLevel: '', variant: '', barcode: '', trackStock: false, stockQty: '', reorderLevel: '', marketplaceListed: false }
const blankProductVariant: ProductVariantForm = { id: '', name: '', sku: '', defaultPrice: '', attributes: '{}' }
const emptyBusiness: Omit<Business, 'id'> = {
  name: '', email: '', phone: '', country: 'Kenya', businessType: '', requestScope: '', currency: 'KES', defaultTaxRate: '16',
  quotePrefix: 'QT', logoUrl: '', website: '', paymentInstructions: '', terms: '', subdomain: null,
}
const statusNames: Record<QuoteStatus, string> = {
  DRAFT: 'Draft', SENT: 'Sent', VIEWED: 'Viewed', APPROVED: 'Approved', DECLINED: 'Declined', EXPIRED: 'Expired',
}

function statusClass(status: QuoteStatus) { return `quote-status status-${status.toLowerCase()}` }
function roundMoney(value: number) { return Math.round((value + Number.EPSILON) * 100) / 100 }

function quoteTotals(lines: QuoteLine[]) {
  const subtotal = roundMoney(lines.reduce((sum, line) => sum + Number(line.quantity || 0) * Number(line.unitPrice || 0), 0))
  const taxTotal = roundMoney(lines.reduce((sum, line) => sum + Number(line.quantity || 0) * Number(line.unitPrice || 0) * Number(line.taxRate || 0) / 100, 0))
  return { subtotal, taxTotal, total: roundMoney(subtotal + taxTotal) }
}

function quoteRevisionChanges(previous: QuoteLine[], current: QuoteLine[]) {
  const shared = Math.min(previous.length, current.length)
  let changed = 0
  for (let index = 0; index < shared; index += 1) {
    const before = previous[index]
    const after = current[index]
    if (before.description !== after.description || Number(before.quantity) !== Number(after.quantity) || before.unit !== after.unit || Number(before.unitPrice) !== Number(after.unitPrice) || Number(before.taxRate ?? 0) !== Number(after.taxRate ?? 0)) changed += 1
  }
  return { added: Math.max(0, current.length - previous.length), removed: Math.max(0, previous.length - current.length), changed }
}

function quoteDraftFrom(quote: Quote): QuoteDraft {
  return {
    customerId: quote.customer.id ?? '',
    validUntil: quote.validUntil ? quote.validUntil.slice(0, 10) : '',
    notes: quote.notes ?? '',
    terms: quote.terms ?? '',
    // Quotes saved before payment details lived on the quote fall back to the business settings.
    paymentInstructions: quote.paymentInstructions ?? '',
    priceListId: quote.priceListId ?? null,
    lines: quote.lines.map((line) => ({ description: line.description, quantity: line.quantity, unit: line.unit, unitPrice: line.unitPrice, baseUnitPrice: line.baseUnitPrice ?? null, fxSourceUnitPrice: line.fxSourceUnitPrice ?? null, taxRate: line.taxRate })),
    currency: quote.currency ?? null,
    baseCurrency: quote.baseCurrency ?? null,
    exchangeRate: quote.exchangeRate ?? null,
    exchangeRateAsOf: quote.exchangeRateAsOf ?? null,
    exchangeRateSource: quote.exchangeRateSource ?? null,
    fxMarginPercent: quote.fxMarginPercent ?? null,
    fxLine: quote.fxLine ?? null,
  }
}

function documentFromDraft(draft: QuoteDraft, quoteNumber: string, business: Business, customer: Customer | undefined): QuoteDocumentData {
  const totals = quoteTotals(draft.lines)
  const currency = draft.currency || business.currency
  const fxLine = draft.fxLine || (draft.baseCurrency && draft.exchangeRate ? describeExchangeRate(draft.baseCurrency, currency, draft.exchangeRate, draft.exchangeRateAsOf ?? null) : '')
  return {
    documentNumber: quoteNumber,
    currency,
    baseCurrency: draft.baseCurrency ?? null,
    exchangeRate: draft.exchangeRate ?? null,
    exchangeRateAsOf: draft.exchangeRateAsOf ?? null,
    exchangeRateSource: draft.exchangeRateSource ?? null,
    fxMarginPercent: draft.fxMarginPercent ?? null,
    fxLine: fxLine || null,
    validUntil: draft.validUntil || null,
    notes: draft.notes,
    terms: draft.terms,
    paymentInstructions: draft.paymentInstructions,
    ...totals,
    lines: draft.lines,
    customer: customer ?? { name: '' },
    organisation: {
      name: business.name,
      email: business.email,
      phone: business.phone,
      country: business.country,
      website: business.website,
      logoUrl: assetUrl(business.logoUrl),
      paymentInstructions: business.paymentInstructions,
    },
  }
}

function CustomerCombobox({
  customers,
  selectedId,
  onSelect,
  onCreateQuick,
  onCreateAndEdit,
}: {
  customers: Customer[]
  selectedId: string
  onSelect: (customer: Customer) => void
  onCreateQuick: (name: string) => Promise<void>
  onCreateAndEdit: (name: string) => void
}) {
  const [isOpen, setIsOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [isCreating, setIsCreating] = useState(false)
  const wrapperRef = useRef<HTMLDivElement>(null)

  const selectedCustomer = customers.find((c) => c.id === selectedId)

  useEffect(() => {
    if (!isOpen) {
      setQuery(selectedCustomer ? selectedCustomer.name : '')
    }
  }, [selectedCustomer, isOpen])

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setIsOpen(false)
        setQuery(selectedCustomer ? selectedCustomer.name : '')
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [selectedCustomer])

  const filtered = customers.filter((c) => {
    const q = query.toLowerCase().trim()
    if (!q) return true
    return (
      c.name.toLowerCase().includes(q) ||
      (c.email && c.email.toLowerCase().includes(q)) ||
      (c.phone && c.phone.toLowerCase().includes(q))
    )
  })

  const exactMatch = customers.some(
    (c) => c.name.toLowerCase().trim() === query.toLowerCase().trim()
  )

  const handleQuickCreate = async () => {
    if (!query.trim() || isCreating) return
    setIsCreating(true)
    try {
      await onCreateQuick(query.trim())
      setIsOpen(false)
    } finally {
      setIsCreating(false)
    }
  }

  return (
    <div className="combobox-container" ref={wrapperRef}>
      <div className="combobox-control-wrap">
        <input
          className="input-control combobox-input"
          placeholder="Search customer by name, email or phone…"
          value={query}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value)
            setIsOpen(true)
          }}
        />
        {selectedCustomer && (
          <button
            type="button"
            className="combobox-clear"
            title="Clear customer"
            onClick={(e) => {
              e.stopPropagation()
              setQuery('')
              setIsOpen(true)
            }}
          >
            ×
          </button>
        )}
      </div>

      {isOpen && (
        <div className="combobox-dropdown" role="listbox">
          {filtered.slice(0, 8).map((customer) => (
            <div
              key={customer.id}
              className={`combobox-item ${customer.id === selectedId ? 'active' : ''}`}
              onClick={() => {
                onSelect(customer)
                setIsOpen(false)
              }}
            >
              <span className="combobox-item-title">{customer.name}</span>
              {(customer.email || customer.phone) && (
                <span className="combobox-item-subtitle">
                  {[customer.phone, customer.email].filter(Boolean).join(' · ')}
                </span>
              )}
            </div>
          ))}

          {query.trim().length > 0 && !exactMatch && (
            <>
              <div
                className="combobox-create-item"
                role="button"
                onClick={() => void handleQuickCreate()}
              >
                <span>+</span>
                <span>
                  {isCreating ? 'Creating…' : `Create "${query.trim()}"`}
                </span>
              </div>
              <div
                className="combobox-create-edit-item"
                role="button"
                onClick={() => {
                  setIsOpen(false)
                  onCreateAndEdit(query.trim())
                }}
              >
                <span>✎</span>
                <span>Create and edit…</span>
              </div>
            </>
          )}

          {filtered.length === 0 && !query.trim() && (
            <div className="combobox-item muted-text">No customers saved yet. Type a name to create one.</div>
          )}
        </div>
      )}
    </div>
  )
}

function LineItemDescriptionField({
  index,
  line,
  serviceItems,
  currency,
  businessTaxRate,
  onUpdateLine,
  onUpdateFullLine,
  onSaveToCatalog,
  disabled = false,
}: {
  index: number
  line: QuoteLine
  serviceItems: ServiceItem[]
  currency: string
  businessTaxRate: number
  disabled?: boolean
  onUpdateLine: (index: number, field: keyof QuoteLine, value: string | number) => void
  onUpdateFullLine: (index: number, patch: Partial<QuoteLine>) => void
  onSaveToCatalog: (line: QuoteLine) => Promise<void>
}) {
  const [isOpen, setIsOpen] = useState(false)
  const [saved, setSaved] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [variants, setVariants] = useState<ProductVariant[]>([])
  const [variantsError, setVariantsError] = useState('')
  const containerRef = useRef<HTMLDivElement>(null)

  const selectedCatalogItem = serviceItems.find((item) =>
    line.description === item.name || line.description.startsWith(`${item.name} — `),
  )

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  useEffect(() => {
    let active = true
    if (!selectedCatalogItem || selectedCatalogItem.kind !== 'PRODUCT') {
      setVariants([])
      setVariantsError('')
      return () => { active = false }
    }
    setVariantsError('')
    void apiRequest<{ variants: ProductVariant[] }>(`/api/service-items/${encodeURIComponent(selectedCatalogItem.id)}/variants`)
      .then((response) => { if (active) setVariants(response.variants) })
      .catch((requestError) => {
        if (!active) return
        setVariants([])
        setVariantsError(requestError instanceof Error ? requestError.message : 'Unable to load product variants.')
      })
    return () => { active = false }
  }, [selectedCatalogItem?.id, selectedCatalogItem?.kind])

  const query = line.description.toLowerCase().trim()
  const matching = serviceItems.filter((item) =>
    query ? item.name.toLowerCase().includes(query) || item.category.toLowerCase().includes(query) : true
  )
  const selectedVariantName = selectedCatalogItem && line.description.startsWith(`${selectedCatalogItem.name} — `)
    ? line.description.slice(selectedCatalogItem.name.length + 3)
    : ''

  const isExactInCatalog = serviceItems.some(
    (item) => item.name.toLowerCase().trim() === line.description.toLowerCase().trim()
  )

  const handleSelectService = (item: ServiceItem) => {
    onUpdateFullLine(index, {
      description: item.name,
      unitPrice: item.defaultPrice,
      baseUnitPrice: item.defaultPrice,
      unit: item.unit,
      taxRate: item.defaultTaxRate !== null && item.defaultTaxRate !== undefined ? item.defaultTaxRate : businessTaxRate,
    })
    setIsOpen(false)
  }

  const handleSaveCatalog = async () => {
    if (isSaving || saved || !line.description.trim()) return
    setIsSaving(true)
    try {
      await onSaveToCatalog(line)
      setSaved(true)
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="line-desc-wrap" ref={containerRef}>
      <input
        className="input-control"
        value={line.description}
        placeholder="Service or product name…"
        readOnly={disabled}
        onFocus={() => { if (!disabled) setIsOpen(true) }}
        onChange={(event) => {
          setSaved(false)
          onUpdateLine(index, 'description', event.target.value)
          setIsOpen(true)
        }}
      />

      {selectedCatalogItem?.kind === 'PRODUCT' && variants.length > 0 && (
        <select
          className="input-control quote-variant-select"
          aria-label={`Variant for ${selectedCatalogItem.name}`}
          value={selectedVariantName}
          onChange={(event) => {
            const variant = variants.find((candidate) => candidate.name === event.target.value)
            if (!variant) {
              onUpdateFullLine(index, { description: selectedCatalogItem.name, unitPrice: selectedCatalogItem.defaultPrice, baseUnitPrice: selectedCatalogItem.defaultPrice })
              return
            }
            onUpdateFullLine(index, {
              description: `${selectedCatalogItem.name} — ${variant.name}`,
              unitPrice: variant.defaultPrice,
              baseUnitPrice: variant.defaultPrice,
              unit: selectedCatalogItem.unit,
            })
          }}
        >
          <option value="">Default product price</option>
          {variants.map((variant) => <option key={variant.id} value={variant.name}>{variant.name} · {formatMoney(variant.defaultPrice, currency)}</option>)}
        </select>
      )}
      {variantsError && <p className="field-hint" role="status">{variantsError}</p>}

      {isOpen && matching.length > 0 && query.length > 0 && (
        <div className="catalog-dropdown">
          {matching.slice(0, 6).map((item) => (
            <div key={item.id} className="catalog-item" onClick={() => handleSelectService(item)}>
              <div className="catalog-item-info">
                <span className="catalog-item-name">{item.name}</span>
                <span className="catalog-item-cat">{item.category} · {item.unit}</span>
              </div>
              <span className="catalog-item-price">{formatMoney(item.defaultPrice, currency)}</span>
            </div>
          ))}
        </div>
      )}

      {line.description.trim().length >= 3 && !isExactInCatalog && (
        <button
          type="button"
          className={`save-catalog-pill ${saved ? 'saved' : ''}`}
          onClick={() => void handleSaveCatalog()}
          disabled={saved || isSaving}
        >
          {saved ? '✓ Saved to price book' : isSaving ? 'Saving…' : '+ Save to price book'}
        </button>
      )}
    </div>
  )
}

export default function QuoteWorkspace({ user, onLogout, onOpenBilling }: { user: User; onLogout: () => void; onOpenBilling: (reason: 'manage' | 'trial-cap') => void }) {
  const publicMatch = window.location.pathname.match(/^\/quote\/([^/]+)\/?$/)
  if (publicMatch) return <PublicQuote token={decodeURIComponent(publicMatch[1])} />
  return <AuthenticatedWorkspace user={user} onLogout={onLogout} onOpenBilling={onOpenBilling} />
}

function AuthenticatedWorkspace({ user, onLogout, onOpenBilling }: { user: User; onLogout: () => void; onOpenBilling: (reason: 'manage' | 'trial-cap') => void }) {
  const [page, setPage] = useState<Page>('dashboard')
  const [settingsGroup, setSettingsGroup] = useState<'business' | 'documents' | 'communications' | 'payments' | 'plan' | 'data' | 'about'>('business')
  const [catalogueKindFilter, setCatalogueKindFilter] = useState<'ALL' | 'PRODUCT' | 'SERVICE'>('ALL')
  const [documentDesignDirty, setDocumentDesignDirty] = useState(false)
  const [business, setBusiness] = useState<Business | null>(null)
  const modules = business?.modules ?? ['dashboard', 'quotes', 'customers', 'contacts', 'inbox', 'services', 'jobs', 'invoices', 'reports', 'team', 'settings', 'marketplace', 'suppliers', 'restocking']
  const growthFeaturesEnabled = business?.subscription?.plan === 'GROWTH' || business?.subscription?.plan === 'TEAM' || business?.subscription?.status === 'TRIALING'
  const [marketplaceProfile, setMarketplaceProfile] = useState<MarketplaceProfile | null>(null)
  const [marketplaceLoading, setMarketplaceLoading] = useState(false)
  const [enterpriseSummary, setEnterpriseSummary] = useState<EnterpriseSummary | null>(null)
  const [marketplaceSetupOpen, setMarketplaceSetupOpen] = useState(false)
  const [marketplaceTab, setMarketplaceTab] = useState<'rfqs' | 'applications' | 'inbox' | 'listings' | 'purchase-orders'>('rfqs')
  const [trialUsage, setTrialUsage] = useState<TrialUsage | null>(null)
  const [businessForm, setBusinessForm] = useState(emptyBusiness)
  const [industryTypes, setIndustryTypes] = useState<IndustryTypeOption[]>([])
  const [staffMenuOpen, setStaffMenuOpen] = useState(false)
  const [salesMenuOpen, setSalesMenuOpen] = useState(true)
  const [financeMenuOpen, setFinanceMenuOpen] = useState(true)
  const [moreSheetOpen, setMoreSheetOpen] = useState(false)
  // The assistant's panel is opened from the More sheet on a phone (its floating
  // launcher is hidden there, see WorkspaceAssistant.css), so the state lives here.
  const [assistantOpen, setAssistantOpen] = useState(false)
  // The request the user wants to open in the Inbox. Set when they click a
  // request in the Booklist/Scope requests list.
  const [inboxEnquiryId, setInboxEnquiryId] = useState<string | null>(null)
  const savedBusinessType = businessForm.businessType?.trim() ?? ''
  const savedBusinessTypeIsListed = industryTypes.some((option) => option.name === savedBusinessType)
  const industryTypeOptions = savedBusinessType && !savedBusinessTypeIsListed
    ? [{ slug: 'saved-business-type', name: savedBusinessType }, ...industryTypes]
    : industryTypes
  const [customers, setCustomers] = useState<Customer[]>([])
  const [contactsRoleFilter, setContactsRoleFilter] = useState<'ALL' | 'CUSTOMER'>('ALL')
  const [serviceItems, setServiceItems] = useState<ServiceItem[]>([])
  const [priceLists, setPriceLists] = useState<PriceList[]>([])
  const [quoteTemplates, setQuoteTemplates] = useState<QuoteTemplate[]>([])
  const [quotes, setQuotes] = useState<Quote[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [quoteStatusFilter, setQuoteStatusFilter] = useState('ALL')
  const [quotesPage, setQuotesPage] = useState(1)
  const [quotesLimit] = useState(50)
  const [quotesTotal, setQuotesTotal] = useState(0)
  const [customerModal, setCustomerModal] = useState(false)
  const [customerForm, setCustomerForm] = useState<CustomerForm>(blankCustomer)
  const [customerError, setCustomerError] = useState('')
  const [serviceModal, setServiceModal] = useState(false)
  const [serviceForm, setServiceForm] = useState<ServiceForm>(blankService)
  const [serviceError, setServiceError] = useState('')
  const [categoryError, setCategoryError] = useState('')
  const [catalogueCategories, setCatalogueCategories] = useState<CatalogueCategory[]>([])
  const [productVariants, setProductVariants] = useState<ProductVariant[]>([])
  const [variantForm, setVariantForm] = useState<ProductVariantForm>(blankProductVariant)
  const [variantError, setVariantError] = useState('')
  const [variantsLoading, setVariantsLoading] = useState(false)
  const offlineDraftKeyRef = useRef<string | null>(null)
  const [templateModal, setTemplateModal] = useState(false)
  const [templateName, setTemplateName] = useState('')
  const [templateDescription, setTemplateDescription] = useState('')
  const [editor, setEditor] = useState<QuoteDraft | null>(null)
  const [editorQuoteId, setEditorQuoteId] = useState<string | null>(null)
  const [editorRevisionSource, setEditorRevisionSource] = useState<{ id: string; documentNumber: string; publicToken: string | null; total: number; lines: QuoteLine[]; version: number } | null>(null)
  const [conversationQuote, setConversationQuote] = useState<{ id: string; documentNumber: string; publicToken: string | null; status: QuoteStatus } | null>(null)
  const [editorNumber, setEditorNumber] = useState('')
  const [editorDirty, setEditorDirty] = useState(false)
  // Opening a quote must never write. A sent quote is opened read-only; editing
  // one is an explicit "Revise" action that forks a new draft version.
  const [editorReadOnly, setEditorReadOnly] = useState(false)
  // Multi-currency: the currency picker works on the saved draft via POST /api/quotes/:id/currency,
  // which rewrites every line price. The quote is reloaded afterwards so the editor cannot save stale prices back.
  const [currencies, setCurrencies] = useState<CurrencyOption[]>([])
  const [fxCurrency, setFxCurrency] = useState('')
  const [fxRateInput, setFxRateInput] = useState('')
  const [fxMarginInput, setFxMarginInput] = useState('')
  const [fxRateInfo, setFxRateInfo] = useState<ExchangeRateResponse | null>(null)
  const [fxWorking, setFxWorking] = useState(false)
  const [fxError, setFxError] = useState('')
  const [fxNotice, setFxNotice] = useState('')
  const [saveState, setSaveState] = useState('')
  const [sharedUrl, setSharedUrl] = useState('')
  const [copied, setCopied] = useState(false)
  const [showMobilePreview, setShowMobilePreview] = useState(false)
  const [businessSaving, setBusinessSaving] = useState(false)
  const [emailSettings, setEmailSettings] = useState<EmailSettings | null>(null)
  const [emailSettingsForm, setEmailSettingsForm] = useState<EmailSettingsForm>({ provider: 'PLATFORM', senderName: '', senderEmail: '', customDomain: '', apiKey: '' })
  const [emailSettingsSaving, setEmailSettingsSaving] = useState(false)
  const [emailSettingsMessage, setEmailSettingsMessage] = useState('')
  const [whatsAppSettings, setWhatsAppSettings] = useState<WhatsAppSettings | null>(null)
  const [whatsAppBusy, setWhatsAppBusy] = useState(false)
  const [whatsAppMessage, setWhatsAppMessage] = useState('')
  const [paymentSettings, setPaymentSettings] = useState<PaymentSettings | null>(null)
  const [paymentSettingsForm, setPaymentSettingsForm] = useState<PaymentSettingsForm>({ merchantType: 'TILL', tillNumber: '', paybillNumber: '', stkUsername: '', stkSecret: '', notificationUsername: '', notificationPassword: '', notificationSecret: '', enabled: false })
  const [paymentSettingsSaving, setPaymentSettingsSaving] = useState(false)
  const [paymentSettingsMessage, setPaymentSettingsMessage] = useState('')
  const [chartRange, setChartRange] = useState<ChartRange>('30D')
  const [showSendModal, setShowSendModal] = useState(false)
  const [sendEmail, setSendEmail] = useState('')
  const [sendPhone, setSendPhone] = useState('')
  const [activeBookshopEnquiryId, setActiveBookshopEnquiryId] = useState<string | null>(null)
  // Scope requests share the editor hand-off, but are tracked separately so the
  // bookshop flow keeps its own endpoint.
  const [activeScopeEnquiryId, setActiveScopeEnquiryId] = useState<string | null>(null)
  const [bookshopEnquiryCount, setBookshopEnquiryCount] = useState(0)
  const [bookshopNewCount, setBookshopNewCount] = useState(0)
  const [scopeEnquiryCount, setScopeEnquiryCount] = useState(0)
  const [scopeNewCount, setScopeNewCount] = useState(0)
  // Unread messages across every inbox channel. This is what the sidebar
  // badge shows, so it always agrees with the Inbox header.
  const [inboxUnreadCount, setInboxUnreadCount] = useState(0)
  // Live events raise a popup and a chime; the inbox badge is driven by the
  // same stream so a new message is visible immediately.
  const [liveToasts, setLiveToasts] = useState<Toast[]>([])
  const [sendCc, setSendCc] = useState('')
  const [sendCustomMessage, setSendCustomMessage] = useState('')
  const [syncCustomerEmail, setSyncCustomerEmail] = useState(false)
  const [attachQuotePdf, setAttachQuotePdf] = useState(true)
  const [sendMessage, setSendMessage] = useState('')
  const [sendStatus, setSendStatus] = useState<'success' | 'error' | null>(null)
  const [sending, setSending] = useState(false)
  const [deliveries, setDeliveries] = useState<QuoteDelivery[]>([])
  const [whatsAppDeliveries, setWhatsAppDeliveries] = useState<WhatsAppDelivery[]>([])
  const [revoking, setRevoking] = useState(false)
  const [invoiceConvertingId, setInvoiceConvertingId] = useState<string | null>(null)
  const [aiDraftOpen, setAiDraftOpen] = useState(false)
  const [aiDraftText, setAiDraftText] = useState('')
  const [aiDraftResult, setAiDraftResult] = useState<AiDraftResponse | null>(null)
  const [aiDraftLoading, setAiDraftLoading] = useState(false)
  const [aiDraftError, setAiDraftError] = useState('')
  const [aiDraftNeedsUpgrade, setAiDraftNeedsUpgrade] = useState(false)
  const [documentUploading, setDocumentUploading] = useState(false)
  const [documentWordCount, setDocumentWordCount] = useState<number | null>(null)
  const [documentTruncated, setDocumentTruncated] = useState(false)
  const [aiDraftFromUpload, setAiDraftFromUpload] = useState(false)
  const documentFileInput = useRef<HTMLInputElement>(null)
  const editorRef = useRef<QuoteDraft | null>(null)

  useEffect(() => {
    let cancelled = false
    apiRequest<{ types: IndustryTypeOption[] }>('/api/public/industry-types')
      .then((response) => {
        if (!cancelled) setIndustryTypes(response.types)
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])

  useEffect(() => { editorRef.current = editor }, [editor])

  // While pairing, poll until the phone reports the device is linked. The poll
  // also runs for a short while after a scan so a slow server-side status
  // update cannot leave the panel showing a QR code that no longer works.
  useEffect(() => {
    if (!whatsAppSettings || !['CONNECTING', 'RECONNECTING'].includes(whatsAppSettings.status)) return
    let cancelled = false
    let attempts = 0
    const timer = window.setInterval(() => {
      attempts += 1
      if (attempts > 50) { window.clearInterval(timer); return }
      void apiRequest<WhatsAppSettings>('/api/settings/whatsapp').then((state) => {
        if (cancelled) return
        setWhatsAppSettings(state)
        if (state.status === 'CONNECTED') {
          window.clearInterval(timer)
          setWhatsAppMessage(`Linked. This shop now sends WhatsApp messages from +${state.phoneNumber ?? 'its number'}.`)
        }
      }).catch(() => undefined)
    }, 1800)
    return () => { cancelled = true; window.clearInterval(timer) }
  }, [whatsAppSettings?.status])

  useEffect(() => {
    const handleOfflineQueueMessage = (event: MessageEvent<{
      type?: string
      draftKey?: string | null
      payload?: { quote?: Quote }
      message?: string
    }>) => {
      const { type, draftKey, payload } = event.data
      if (type === 'OFFLINE_QUEUE_SYNCED' && payload?.quote) {
        const quote = payload.quote
        setQuotes((current) => [quote, ...current.filter((item) => item.id !== quote.id)])
        if (draftKey && offlineDraftKeyRef.current === draftKey) {
          offlineDraftKeyRef.current = null
          setEditorQuoteId(quote.id)
          setEditorNumber(quote.documentNumber)
          setEditorDirty(false)
          setSaveState(`Saved ${new Intl.DateTimeFormat('en-KE', { hour: 'numeric', minute: '2-digit' }).format(new Date(quote.updatedAt))}`)
          setTrialUsage((current) => current?.trialUsage && current.trialLimits
            ? { ...current, trialUsage: { ...current.trialUsage, quotes: Math.min(current.trialLimits.quotes, current.trialUsage.quotes + 1) } }
            : current)
        } else if (quote.id === editorQuoteId) {
          setSaveState('Offline changes synced')
        }
      }
      if (type === 'OFFLINE_QUEUE_FAILED' && draftKey && offlineDraftKeyRef.current === draftKey) {
        setEditorDirty(true)
        setSaveState(event.data.message ?? 'A queued draft could not be saved.')
      }
    }
    navigator.serviceWorker?.addEventListener('message', handleOfflineQueueMessage)
    return () => navigator.serviceWorker?.removeEventListener('message', handleOfflineQueueMessage)
  }, [editorQuoteId])

  const loadWorkspace = async () => {
    const [businessResponse, serviceResponse, templateResponse] = await Promise.all([
      apiRequest<{ organisation: Business | null; documentDesign?: { design?: { email?: { attachPdf?: boolean } } } | null; institutionType?: string | null; modules?: string[] }>('/api/business/me'),
      apiRequest<{ items: ServiceItem[]; categories?: CatalogueCategory[] }>('/api/service-items'),
      apiRequest<{ templates: QuoteTemplate[] }>('/api/quote-templates'),
    ])
    if (!businessResponse.organisation) throw new Error('Your business profile is missing. Sign out and complete setup again.')
    const loadedBusiness = { ...businessResponse.organisation, documentDesign: businessResponse.documentDesign, ...(businessResponse.institutionType !== undefined ? { institutionType: businessResponse.institutionType } : {}), ...(businessResponse.modules ? { modules: businessResponse.modules } : {}) }
    setBusiness(loadedBusiness)
    setBusinessForm({ ...emptyBusiness, ...loadedBusiness })
    setServiceItems(serviceResponse.items)
    if (Array.isArray(serviceResponse.categories) && serviceResponse.categories.length > 0) setCatalogueCategories(serviceResponse.categories)
    try {
      const priceListResponse = await apiRequest<{ priceLists: PriceList[] }>('/api/price-lists')
      setPriceLists(priceListResponse.priceLists.filter((item) => item.active && item.currency === loadedBusiness.currency))
    } catch {
      setPriceLists([])
    }
    setQuoteTemplates(templateResponse.templates)
    await Promise.all([loadCustomers(), loadQuotes(1, 'ALL', '')])
    try { setTrialUsage(await apiRequest<TrialUsage>('/api/billing/status')) } catch { /* billing usage is supplemental */ }
    try {
      const emailResponse = await apiRequest<EmailSettings>('/api/settings/email')
      setEmailSettings(emailResponse)
      setEmailSettingsForm({ provider: emailResponse.provider, senderName: emailResponse.senderName, senderEmail: emailResponse.senderEmail, customDomain: emailResponse.customDomain, apiKey: '' })
    } catch { /* workspace remains usable when the email settings table is not migrated yet */ }
    try { setWhatsAppSettings(await apiRequest<WhatsAppSettings>('/api/settings/whatsapp')) } catch { /* WhatsApp setup is optional until its migration is applied */ }
    try {
      const response = await apiRequest<PaymentSettings>('/api/settings/payments')
      setPaymentSettings(response)
      setPaymentSettingsForm((current) => ({ ...current, merchantType: response.merchantType, tillNumber: response.tillNumber, paybillNumber: response.paybillNumber, enabled: response.enabled }))
    } catch { /* payment setup remains optional until its database migration is applied */ }
  }

  const loadCustomers = async () => {
    const params = new URLSearchParams({ page: '1', limit: '200' })
    const response = await apiRequest<{ customers: Customer[]; totalCount: number; page: number; hasMore: boolean }>(`/api/customers?${params.toString()}`)
    setCustomers(response.customers)
  }

  const loadQuotes = async (page: number, status: string, query: string) => {
    const params = new URLSearchParams()
    params.set('page', String(page))
    params.set('limit', String(quotesLimit))
    if (status !== 'ALL') params.set('status', status)
    if (query.trim()) params.set('search', query.trim())
    const response = await apiRequest<{ quotes: Quote[]; totalCount: number; page: number; hasMore: boolean }>(`/api/quotes?${params.toString()}`)
    setQuotes(response.quotes)
    setQuotesTotal(response.totalCount)
    setQuotesPage(response.page)
  }

  useEffect(() => {
    loadWorkspace().catch((requestError) => setError(requestError instanceof Error ? requestError.message : 'Unable to load your workspace.'))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    if (page !== 'quotes') return
    const timer = window.setTimeout(() => {
      setLoading(true)
      loadQuotes(quotesPage, quoteStatusFilter, search).catch((requestError) => setError(requestError instanceof Error ? requestError.message : 'Unable to load quotes.'))
        .finally(() => setLoading(false))
    }, 300)
    return () => window.clearTimeout(timer)
  }, [page, quotesPage, search, quoteStatusFilter])

  useEffect(() => {
    if (page !== 'marketplace') return
    let cancelled = false
    setMarketplaceLoading(true)
    apiRequest<{ profile: MarketplaceProfile | null }>('/api/marketplace/profile')
      .then((response) => {
        if (!cancelled) {
          setMarketplaceProfile(response.profile)
          if (response.profile?.role === 'SUPPLIER') {
            setMarketplaceTab((current) => current === 'rfqs' ? 'applications' : current)
          }
        }
      })
      .catch((requestError) => {
        if (!cancelled) setError(requestError instanceof Error ? requestError.message : 'Unable to load your marketplace profile.')
      })
      .finally(() => {
        if (!cancelled) setMarketplaceLoading(false)
      })
    apiRequest<EnterpriseSummary>('/api/marketplace/enterprise')
      .then((response) => { if (!cancelled) setEnterpriseSummary(response) })
      .catch(() => { if (!cancelled) setEnterpriseSummary(null) })
    return () => { cancelled = true }
  }, [page])

  const filteredQuotes = useMemo(() => quotes, [quotes])
  const filteredServiceItems = useMemo(() => {
    const query = search.trim().toLowerCase()
    return serviceItems.filter((item) => (catalogueKindFilter === 'ALL' || item.kind === catalogueKindFilter) && (!query || [item.name, item.category, item.description ?? '', item.kind, item.subcategory ?? '', item.sku ?? '', item.isbn ?? '', item.variant ?? '', item.barcode ?? '', item.supplierName ?? ''].some((value) => value.toLowerCase().includes(query))))
  }, [serviceItems, search, catalogueKindFilter])
  const catalogueKindCount = catalogueKindFilter === 'ALL' ? serviceItems.length : serviceItems.filter((item) => item.kind === catalogueKindFilter).length

  // Only categories that belong to this business type (and to the item's
  // kind) are offered. The server sends own-pack categories plus the ones
  // the business already uses on legacy items. A stale category (one that
  // belongs to another industry pack) is listed only so the item being
  // edited still shows the category it is filed under: the server refuses it
  // on every save, so it is never pre-filled and picking it is not offered
  // as a valid choice — the form asks for one of the business's own
  // categories instead.
  const categoriesForKind = (kind: ServiceForm['kind']) => catalogueCategories.filter((category) => category.kinds.includes(kind) && !category.stale).map((category) => category.name)
  const isStaleCategory = (name: string) => catalogueCategories.some((category) => category.stale && category.name.toLowerCase() === name.trim().toLowerCase())
  const categoryOptions = (kind: ServiceForm['kind'], include?: string) => {
    // A stale category is never offered as a choice, not even the current one: the item
    // keeps showing it as its value, but the list only holds categories a save accepts.
    const names = categoriesForKind(kind)
    const extra = (include ?? '').trim()
    if (!extra || isStaleCategory(extra) || names.some((name) => name.toLowerCase() === extra.toLowerCase())) return names
    return [...names, extra]
  }
  const firstCategoryFor = (kind: ServiceForm['kind']) => categoriesForKind(kind)[0] ?? ''
  const serviceCategoryChoices = categoryOptions(serviceForm.kind, serviceForm.category)
  const serviceCategoryIsStale = isStaleCategory(serviceForm.category)
  // Shown under the field while the item still sits on a refused category (an old item
  // left behind by a business-type change): until a proper one is picked the save fails.
  const staleCategoryHint = serviceCategoryIsStale ? `“${serviceForm.category}” is not one of your business type's categories. Pick one of yours to save this item.` : ''
  // The picker lists only categories a save accepts; the stale one stays as a flag on the field.
  const offeredCategoryChoices = serviceCategoryIsStale ? categoriesForKind(serviceForm.kind) : serviceCategoryChoices
  // True when the business has never chosen a business type. The API refuses every
  // new catalogue item for such a workspace with "Choose your business type…", so the
  // form asks for that first instead of letting the user pick from a list it will refuse.
  const needsBusinessType = !((business?.businessType ?? '').trim())

  const chartData = useMemo(() => {
    const now = new Date()
    const days = chartRange === '7D' ? 7 : chartRange === '30D' ? 30 : chartRange === '90D' ? 90 : 365
    const buckets: { label: string; value: number; count: number }[] = []
    const bucketSize = days <= 7 ? 1 : days <= 30 ? 3 : days <= 90 ? 10 : 30
    const bucketCount = Math.ceil(days / bucketSize)
    for (let i = bucketCount - 1; i >= 0; i--) {
      const end = new Date(now)
      end.setDate(end.getDate() - i * bucketSize)
      const start = new Date(end)
      start.setDate(start.getDate() - (bucketSize - 1))
      const dayQuotes = quotes.filter((q) => {
        const qd = new Date(q.createdAt)
        return qd >= start && qd <= end
      })
      const value = dayQuotes.reduce((sum, q) => sum + q.total, 0)
      const label = bucketSize === 1
        ? end.toLocaleDateString('en-KE', { weekday: 'short' })
        : bucketSize >= 30
          ? end.toLocaleDateString('en-KE', { month: 'short' })
          : `${end.getDate()}/${end.getMonth() + 1}`
      buckets.push({ label, value, count: dayQuotes.length })
    }
    const maxValue = Math.max(...buckets.map((b) => b.value), 1)
    return { buckets, maxValue, totalQuotes: buckets.reduce((s, b) => s + b.count, 0) }
  }, [quotes, chartRange])

  const currentScope = useMemo(
    () => scopeMetaForBusiness(business?.businessType, business?.requestScope),
    [business?.businessType, business?.requestScope],
  )
  // The bookshop keeps its own richer inbox, so it is excluded from the generic
  // one. Derived from the resolved scope rather than the business type, so an
  // owner who pins their form to bookshop gets the bookshop inbox too.
  const isBookshop = currentScope.slug === 'bookshop'

  // Requests inbox counts. Every business has one; the bookshop keeps its own
  // richer inbox, so this only counts non-bookshop scopes.
  useEffect(() => {
    if (!business || isBookshop) { setScopeEnquiryCount(0); setScopeNewCount(0); return }
    let cancelled = false
    const loadScopeCounts = () => {
      apiRequest<{ enquiries: ScopeEnquiry[] }>(`/api/scope-enquiries?scope=${encodeURIComponent(currentScope.slug)}`)
        .then((response) => {
          if (cancelled) return
          setScopeEnquiryCount(response.enquiries.filter((item) => item.status !== 'CLOSED').length)
          setScopeNewCount(response.enquiries.filter((item) => item.status === 'NEW').length)
        })
        .catch(() => undefined)
    }
    loadScopeCounts()
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') loadScopeCounts() }, 60000)
    return () => { cancelled = true; window.clearInterval(timer) }
  }, [business, isBookshop, currentScope.slug, page])

  useEffect(() => {
    if (!isBookshop) { setBookshopEnquiryCount(0); setBookshopNewCount(0); return }
    let cancelled = false
    const loadEnquiryCounts = () => {
      apiRequest<{ enquiries: BookshopEnquiry[] }>('/api/bookshop-enquiries')
        .then((response) => {
          if (cancelled) return
          setBookshopEnquiryCount(response.enquiries.filter((item) => item.status !== 'CLOSED').length)
          setBookshopNewCount(response.enquiries.filter((item) => item.status === 'NEW').length)
        })
        .catch(() => undefined)
    }
    loadEnquiryCounts()
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') loadEnquiryCounts() }, 60000)
    return () => { cancelled = true; window.clearInterval(timer) }
  }, [isBookshop, page])

  // Live inbox events. A message arriving raises a popup and a chime, and
  // refreshes the request counts so the sidebar badge stays honest.
  const pushLiveToast = useCallback((toast: Toast) => {
    setLiveToasts((current) => [toast, ...current.filter((entry) => entry.id !== toast.id)].slice(0, 4))
  }, [])

  // The badge counts unread messages, the same number the Inbox header shows.
  useEffect(() => {
    let cancelled = false
    const loadUnread = () => {
      apiRequest<{ unreadCount: number }>('/api/inbox/unread-count')
        .then((response) => { if (!cancelled) setInboxUnreadCount(response.unreadCount) })
        .catch(() => undefined)
    }
    loadUnread()
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') loadUnread() }, 30000)
    return () => { cancelled = true; window.clearInterval(timer) }
  }, [])

  const onLiveMessage = useCallback((message: LiveMessage) => {
    pushLiveToast(toastFromMessage(message))
    // The counts are re-read so a new request shows up in the badge.
    void apiRequest<{ enquiries: ScopeEnquiry[] }>(`/api/scope-enquiries?scope=${encodeURIComponent(currentScope.slug)}`)
      .then((response) => {
        setScopeEnquiryCount(response.enquiries.filter((item) => item.status !== 'CLOSED').length)
        setScopeNewCount(response.enquiries.filter((item) => item.status === 'NEW').length)
      })
      .catch(() => undefined)
    void apiRequest<{ unreadCount: number }>('/api/inbox/unread-count')
      .then((response) => setInboxUnreadCount(response.unreadCount))
      .catch(() => undefined)
  }, [currentScope.slug, pushLiveToast])

  const updateEditor = (patch: Partial<QuoteDraft>) => {
    setEditor((current) => current ? { ...current, ...patch } : current)
    setEditorDirty(true)
    setSaveState('')
  }

  const uploadDocumentForDraft = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setAiDraftError('')
    setAiDraftResult(null)
    setAiDraftFromUpload(true)
    setDocumentWordCount(null)
    setDocumentTruncated(false)
    if (file.size > 10 * 1024 * 1024) {
      setAiDraftOpen(true)
      setAiDraftError('This file is larger than 10 MB. Choose a smaller document.')
      return
    }
    setDocumentUploading(true)
    try {
      const formData = new FormData()
      formData.append('document', file)
      const response = await apiRequest<{ extractedText: string; wordCount: number; truncated?: boolean }>('/api/quotes/document-draft', { method: 'POST', body: formData })
      setAiDraftText(response.extractedText)
      setDocumentWordCount(response.wordCount)
      setDocumentTruncated(Boolean(response.truncated))
      setAiDraftOpen(true)
    } catch (requestError) {
      const error = requestError as Error & { code?: string }
      const messages: Record<string, string> = {
        DOCUMENT_TOO_LARGE: 'This file is larger than 10 MB. Choose a smaller document.',
        UNSUPPORTED_DOCUMENT_TYPE: 'Choose a JPEG, PNG, WebP, PDF, Excel, or CSV file.',
        DOCUMENT_NOT_ENOUGH_TEXT: 'Could not extract enough text from document. Try a clearer image or a document with more detail.',
        DOCUMENT_OCR_UNAVAILABLE: 'Document text extraction is not configured yet. Contact your administrator.',
        DOCUMENT_EXTRACTION_FAILED: 'We could not read that document. Check that it is clear and try again.',
        DOCUMENT_UPLOAD_LIMIT_REACHED: 'This workspace has used its 50 document uploads for this month. The allowance resets next month.',
      }
      setAiDraftError((error.code && messages[error.code]) || error.message || 'Document upload failed. Please try again.')
      setAiDraftOpen(true)
    } finally {
      setDocumentUploading(false)
    }
  }

  const requestAiDraft = async (event: FormEvent) => {
    event.preventDefault()
    if (!editor || !aiDraftText.trim()) {
      setAiDraftError('Describe the work you want to quote.')
      return
    }
    setAiDraftLoading(true)
    setAiDraftError('')
    setAiDraftNeedsUpgrade(false)
    setAiDraftResult(null)
    try {
      const result = await apiRequest<AiDraftResponse>('/api/quotes/ai-draft', {
        method: 'POST',
        body: JSON.stringify({ text: aiDraftText.trim(), customerId: editor.customerId || undefined }),
      })
      setAiDraftResult(result)
    } catch (requestError) {
      const error = requestError as Error & { code?: string }
      if (error.code === 'PLAN_FEATURE_UNAVAILABLE') {
        setAiDraftNeedsUpgrade(true)
        setAiDraftError('AI quote drafting is included with Growth and Team. Choose a plan to use it.')
      } else if (error.code === 'OLLAMA_OFFLINE' || error.code === 'OLLAMA_MODEL_NOT_FOUND') {
        setAiDraftError(error.message || 'The local AI drafting service is unavailable right now. Please try again later.')
      } else if (error.code === 'AI_DRAFT_LIMIT_REACHED') {
        setAiDraftError(error.message)
      } else {
        setAiDraftError(error.message || 'We could not create a draft. Please try again.')
      }
    } finally {
      setAiDraftLoading(false)
    }
  }

  const applyAiDraft = () => {
    if (!aiDraftResult || !editor) return
    const matchedCustomer = !editor.customerId && aiDraftResult.customerName
      ? customers.find((item) => item.name.trim().toLowerCase() === aiDraftResult.customerName?.trim().toLowerCase())
      : undefined
    updateEditor({
      ...(matchedCustomer ? { customerId: matchedCustomer.id } : {}),
      lines: aiDraftResult.lines.map(({ description, quantity, unit, unitPrice, taxRate }) => ({ description, quantity, unit, unitPrice, taxRate })),
      ...(aiDraftResult.notes ? { notes: aiDraftResult.notes } : {}),
    })
    setAiDraftOpen(false)
  }

  // Opening another quote, or starting a new draft, must not carry the previous quote's delivery history.
  useEffect(() => {
    setDeliveries([])
    setWhatsAppDeliveries([])
  }, [editorQuoteId])

  const saveDraft = async (draft: QuoteDraft, id: string | null) => {
    const payload = {
      customerId: draft.customerId,
      validUntil: draft.validUntil || null,
      notes: draft.notes,
      terms: draft.terms,
      paymentInstructions: draft.paymentInstructions,
      priceListId: draft.priceListId,
      lines: draft.lines.map((line) => ({ ...line, quantity: Number(line.quantity), unitPrice: Number(line.unitPrice), fxSourceUnitPrice: line.fxSourceUnitPrice ?? null, taxRate: line.taxRate === null ? null : Number(line.taxRate) })),
    }
    const offlineDraftKey = id ? null : offlineDraftKeyRef.current ?? crypto.randomUUID()
    if (!id && offlineDraftKey) offlineDraftKeyRef.current = offlineDraftKey
    const response = await apiRequest<{ quote?: Quote; offlineQueued?: boolean; message?: string }>(id ? `/api/quotes/${id}` : '/api/quotes', {
      method: id ? 'PUT' : 'POST',
      body: JSON.stringify(payload),
      ...(offlineDraftKey ? { headers: { 'X-IQuote-Offline-Draft': offlineDraftKey } } : {}),
    })
    if (response.offlineQueued) return null
    if (!response.quote) throw new Error('The server did not return the saved quote.')
    const savedQuote = response.quote
    offlineDraftKeyRef.current = null
    setEditorQuoteId(savedQuote.id)
    setEditorNumber(savedQuote.documentNumber)
    setQuotes((current) => [savedQuote, ...current.filter((quote) => quote.id !== savedQuote.id)])
    if (!id) setTrialUsage((current) => current?.trialUsage && current.trialLimits
      ? { ...current, trialUsage: { ...current.trialUsage, quotes: Math.min(current.trialLimits.quotes, current.trialUsage.quotes + 1) } }
      : current)
    return savedQuote
  }

  useEffect(() => {
    if (page !== 'editor' || !editor || editorReadOnly || !editorDirty || !editor.customerId) return
    const snapshot = editor
    const timer = window.setTimeout(async () => {
      setSaveState('Saving…')
      try {
        const saved = await saveDraft(snapshot, editorQuoteId)
        if (!saved && JSON.stringify(editorRef.current) === JSON.stringify(snapshot)) {
          setEditorDirty(false)
          setSaveState('Draft queued offline · will sync when reconnected')
        } else if (saved && JSON.stringify(editorRef.current) === JSON.stringify(snapshot)) {
          setEditorDirty(false)
          setSaveState(`Saved ${new Intl.DateTimeFormat('en-KE', { hour: 'numeric', minute: '2-digit' }).format(new Date(saved.updatedAt))}`)
        }
      } catch (requestError) {
        setSaveState(requestError instanceof Error ? requestError.message : 'Unable to save draft')
      }
    }, 700)
    return () => window.clearTimeout(timer)
  }, [page, editor, editorDirty, editorQuoteId, editorReadOnly])

  const startNewQuote = () => {
    if (page === 'settings' && documentDesignDirty && !window.confirm('You have unsaved document design changes. Leave this page and discard them?')) return
    if (trialUsage?.status === 'TRIALING' && trialUsage.trialUsage && trialUsage.trialLimits && trialUsage.trialUsage.quotes >= trialUsage.trialLimits.quotes) {
      setError(`Your free trial includes up to ${trialUsage.trialLimits.quotes} quotes, and you have used them all. Choose a plan and pay by M-Pesa to keep creating quotes. Your existing work is still available.`)
      return
    }
    if (!customers.length) {
      setPage('contacts')
      setError('Add a customer in Contacts first, then create a quote.')
      return
    }
    // New quotes start with the business's payment details and terms from Settings; both fields
    // are pre-filled, editable per quote, and saved with the draft.
    setEditor({ customerId: customers[0].id, validUntil: '', notes: '', terms: business?.terms ?? '', paymentInstructions: business?.paymentInstructions ?? '', priceListId: null, lines: [{ description: '', quantity: 1, unit: 'unit', unitPrice: 0, taxRate: Number(business?.defaultTaxRate ?? 0) }] })
    offlineDraftKeyRef.current = crypto.randomUUID()
    setEditorQuoteId(null)
    setEditorRevisionSource(null)
    setEditorReadOnly(false)
    setEditorNumber(`${business?.quotePrefix || 'QT'}-${new Date().getFullYear()}-Draft`)
    setEditorDirty(false)
    setSaveState('')
    setSharedUrl('')
    setActiveBookshopEnquiryId(null)
    setPage('editor')
    // Refresh the price book quietly: items imported (or edited on another device) since the
    // workspace loaded are then pickable from "Add from price book…" straight away.
    void apiRequest<{ items: ServiceItem[]; categories?: CatalogueCategory[] }>('/api/service-items')
      .then((serviceResponse) => {
        setServiceItems(serviceResponse.items)
        if (Array.isArray(serviceResponse.categories) && serviceResponse.categories.length > 0) setCatalogueCategories(serviceResponse.categories)
      })
      .catch(() => undefined)
  }

  const startQuoteFromAssistant = (proposal: DraftProposal) => {
    if (!business) return
    if (!customers.length) {
      setPage('contacts')
      setError('Add a customer in Contacts first. Your assistant draft is ready, but a quote needs a customer record.')
      return
    }
    const matchedCustomer = proposal.customerName
      ? customers.find((item) => item.name.trim().toLowerCase() === proposal.customerName?.trim().toLowerCase())
      : undefined
    const validUntil = proposal.validDays
      ? new Date(Date.now() + proposal.validDays * 86_400_000).toISOString().slice(0, 10)
      : ''
    setEditor({
      customerId: matchedCustomer?.id ?? customers[0].id,
      validUntil,
      notes: proposal.notes ?? '',
      terms: business.terms ?? '',
      paymentInstructions: business.paymentInstructions ?? '',
      priceListId: null,
      lines: proposal.lines.map(({ description, quantity, unit, unitPrice, taxRate }) => ({ id: crypto.randomUUID(), description, quantity, unit, unitPrice, taxRate })),
    })
    offlineDraftKeyRef.current = crypto.randomUUID()
    setEditorQuoteId(null)
    setEditorRevisionSource(null)
    setEditorReadOnly(false)
    setEditorNumber(`${business.quotePrefix || 'QT'}-${new Date().getFullYear()}-Draft`)
    setEditorDirty(true)
    setSaveState('Review AI draft before sending')
    setSharedUrl('')
    setActiveBookshopEnquiryId(null)
    setPage('editor')
    const needsPrice = proposal.lines.some((line) => line.needsPrice)
    setError(needsPrice ? 'The assistant left unconfirmed prices at zero. Review and enter prices before sending.' : '')
  }

  const startQuoteFromBookshopEnquiry = async (enquiry: BookshopEnquiry) => {
    if (!business) return
    if (trialUsage?.status === 'TRIALING' && trialUsage.trialUsage && trialUsage.trialLimits && trialUsage.trialUsage.quotes >= trialUsage.trialLimits.quotes) {
      setError(`Your free trial includes up to ${trialUsage.trialLimits.quotes} quotes, and you have used them all. Choose a plan to keep creating quotes.`)
      return
    }
    try {
      const digits = (value: string) => value.replace(/\D/g, '').replace(/^0/, '254')
      let customer = customers.find((item) => item.phone && digits(item.phone) === digits(enquiry.phone))
      if (!customer) {
        const response = await apiRequest<{ customer: Customer }>('/api/customers', { method: 'POST', body: JSON.stringify({ name: enquiry.parentName, phone: enquiry.phone }) })
        customer = response.customer
        setCustomers((current) => [response.customer, ...current])
      }
      const notes = [`Booklist request ${enquiry.reference}`, `${enquiry.schoolName} · ${enquiry.grade}`, `Delivery / collection location: ${enquiry.location}`, enquiry.instructions ? `Customer notes: ${enquiry.instructions}` : ''].filter(Boolean).join('\n')
      const draftLines = enquiry.aiDraft?.lines ?? []
      const lines = draftLines.length > 0
        ? draftLines.map(({ description, quantity, unit, unitPrice, taxRate }) => ({ id: crypto.randomUUID(), description, quantity, unit, unitPrice, taxRate }))
        : [{ description: '', quantity: 1, unit: 'unit', unitPrice: 0, taxRate: Number(business.defaultTaxRate ?? 0) }]
      setEditor({ customerId: customer.id, validUntil: '', notes: draftLines.length > 0 && enquiry.aiDraft?.notes ? `${notes}\n\n${enquiry.aiDraft.notes}` : notes, terms: business.terms ?? '', paymentInstructions: business.paymentInstructions ?? '', priceListId: null, lines })
      offlineDraftKeyRef.current = crypto.randomUUID()
      setEditorQuoteId(null)
      setEditorRevisionSource(null)
      setEditorReadOnly(false)
      setEditorNumber(`${business.quotePrefix || 'QT'}-${new Date().getFullYear()}-Draft`)
      setEditorDirty(draftLines.length > 0)
      setSaveState(draftLines.length > 0 ? 'Review the AI draft before sending' : '')
      setSharedUrl('')
      setActiveBookshopEnquiryId(enquiry.id)
      setPage('editor')
      if (draftLines.some((line) => line.needsPrice)) {
        setError('The AI draft left some titles unpriced. Enter those prices before sending the quote.')
      }
      await apiRequest(`/api/bookshop-enquiries/${encodeURIComponent(enquiry.id)}`, { method: 'PATCH', body: JSON.stringify({ status: 'REVIEWING' }) }).catch(() => undefined)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not start a quote for this request.')
    }
  }

  const startQuoteFromScopeEnquiry = async (enquiry: ScopeEnquiry) => {
    if (!business) return
    if (trialUsage?.status === 'TRIALING' && trialUsage.trialUsage && trialUsage.trialLimits && trialUsage.trialUsage.quotes >= trialUsage.trialLimits.quotes) {
      setError(`Your free trial includes up to ${trialUsage.trialLimits.quotes} quotes, and you have used them all. Choose a plan to keep creating quotes.`)
      return
    }
    try {
      const digits = (value: string) => value.replace(/\D/g, '').replace(/^0/, '254')
      let customer = customers.find((item) => item.phone && digits(item.phone) === digits(enquiry.phone))
      if (!customer) {
        const response = await apiRequest<{ customer: Customer }>('/api/customers', { method: 'POST', body: JSON.stringify({ name: enquiry.contactName, phone: enquiry.phone }) })
        customer = response.customer
        setCustomers((current) => [response.customer, ...current])
      }
      const meta = currentScope
      const notes = [
        `${meta.label} ${meta.requestNoun} ${enquiry.reference}`,
        enquiry.location ? `Location: ${enquiry.location}` : '',
        enquiry.eventDate ? `Date needed: ${enquiry.eventDate}` : '',
        enquiry.detail ? `Customer notes: ${enquiry.detail}` : '',
      ].filter(Boolean).join('\n')
      const draftLines = enquiry.aiDraft?.lines ?? []
      const lines = draftLines.length > 0
        ? draftLines.map(({ description, quantity, unit, unitPrice, taxRate }) => ({ id: crypto.randomUUID(), description, quantity, unit, unitPrice, taxRate }))
        : [{ description: enquiry.detail ?? '', quantity: 1, unit: 'unit', unitPrice: 0, taxRate: Number(business.defaultTaxRate ?? 0) }]
      setEditor({
        customerId: customer.id,
        validUntil: '',
        notes: draftLines.length > 0 && enquiry.aiDraft?.notes ? `${notes}\n\n${enquiry.aiDraft.notes}` : notes,
        terms: business.terms ?? '',
        paymentInstructions: business.paymentInstructions ?? '',
        priceListId: null,
        lines,
      })
      offlineDraftKeyRef.current = crypto.randomUUID()
      setEditorQuoteId(null)
      setEditorRevisionSource(null)
      setEditorReadOnly(false)
      setEditorNumber(`${business.quotePrefix || 'QT'}-${new Date().getFullYear()}-Draft`)
      setEditorDirty(draftLines.length > 0)
      setSaveState(draftLines.length > 0 ? 'Review the AI draft before sending' : '')
      setSharedUrl('')
      setActiveBookshopEnquiryId(null)
      setActiveScopeEnquiryId(enquiry.id)
      setPage('editor')
      if (draftLines.some((line) => line.needsPrice)) {
        setError(`The AI draft left some ${meta.lineNoun}s unpriced. Enter those prices before sending the quote.`)
      }
      await apiRequest(`/api/scope-enquiries/${encodeURIComponent(enquiry.id)}`, { method: 'PATCH', body: JSON.stringify({ status: 'REVIEWING' }) }).catch(() => undefined)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not start a quote for this request.')
    }
  }

  // Opening a quote is a read operation. Drafts open in the editor; anything
  // already sent opens read-only so simply looking at it cannot mint a version.
  // Currency list for the quote-currency picker (static registry, new in multi-currency Phase A).
  useEffect(() => {
    if (!user) return
    void apiRequest<{ currencies: CurrencyOption[] }>('/api/currencies')
      .then((response) => setCurrencies(Array.isArray(response.currencies) ? response.currencies : []))
      .catch(() => undefined)
  }, [user])

  // Quote currency state: the picker resets whenever a different quote (or a new draft) is loaded.
  const editorCurrency = editor?.currency || business?.currency || 'KES'
  const fxBaseCurrency = business?.currency || 'KES'
  const fxAlreadyLoaded = Boolean(editorQuoteId && editor?.baseCurrency && editor?.exchangeRate && editorCurrency !== fxBaseCurrency)
  useEffect(() => {
    if (page !== 'editor') return
    setFxError('')
    setFxNotice('')
    setFxCurrency(editorCurrency)
    setFxRateInput(fxAlreadyLoaded && editor?.exchangeRate ? String(editor.exchangeRate) : '')
    setFxMarginInput(fxAlreadyLoaded && editor?.fxMarginPercent != null ? String(editor.fxMarginPercent) : '0')
    setFxRateInfo(null)
    // Reset only when the quote being edited changes; typing in the picker must not wipe the inputs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, editorQuoteId, editorNumber])

  useEffect(() => {
    if (page !== 'editor' || editorQuoteId === undefined) return
    if (fxRateInfo && fxRateInfo.quoteCurrency === fxCurrency) return
    if (!fxCurrency || fxCurrency === fxBaseCurrency) { setFxRateInfo(null); return }
    let cancelled = false
    void apiRequest<ExchangeRateResponse>(`/api/exchange-rates?quoteCurrency=${encodeURIComponent(fxCurrency)}`)
      .then((response) => { if (!cancelled) setFxRateInfo(response) })
      .catch(() => { if (!cancelled) setFxRateInfo(null) })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, editorQuoteId, fxCurrency, fxBaseCurrency])

  const openQuote = async (quote: Quote) => {
    setError('')
    setSaveState('Loading quote…')
    try {
      const response = await apiRequest<{ quote: Quote }>(`/api/quotes/${encodeURIComponent(quote.id)}`)
      setEditor(quoteDraftFrom(response.quote))
      offlineDraftKeyRef.current = null
      setEditorQuoteId(response.quote.id)
      setEditorNumber(response.quote.documentNumber)
      setEditorRevisionSource(null)
      setEditorDirty(false)
      setEditorReadOnly(response.quote.status !== 'DRAFT')
      setQuotes((current) => [response.quote, ...current.filter((item) => item.id !== response.quote.id)])
      setPage('editor')
      setSharedUrl('')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to open quote.')
    } finally {
      setSaveState('')
    }
  }

  // Revising a sent quote is the only path that creates a draft version.
  const reviseQuote = async (quote: Quote) => {
    if (trialUsage?.status === 'TRIALING' && trialUsage.trialUsage && trialUsage.trialLimits && trialUsage.trialUsage.quotes >= trialUsage.trialLimits.quotes) {
      setError(`Your free trial includes up to ${trialUsage.trialLimits.quotes} quotes, and you have used them all. Choose a plan to create quote revisions. Your existing quotes remain available.`)
      return
    }
    setError('')
    setSaveState('Loading quote…')
    try {
      const response: { quote: Quote; revisedFrom?: Quote } = quote.status === 'DRAFT'
        ? await apiRequest<{ quote: Quote }>(`/api/quotes/${encodeURIComponent(quote.id)}`)
        : await apiRequest<{ quote: Quote; revisedFrom: Quote }>(`/api/quotes/${encodeURIComponent(quote.id)}/revisions`, { method: 'POST', body: JSON.stringify({}) })
      setEditor(quoteDraftFrom(response.quote))
      offlineDraftKeyRef.current = null
      setEditorQuoteId(response.quote.id)
      setEditorNumber(response.quote.documentNumber)
      setEditorReadOnly(false)
      const revisionBase = response.revisedFrom ?? quote
      setEditorRevisionSource(quote.status === 'DRAFT' ? null : { id: revisionBase.id, documentNumber: revisionBase.documentNumber, publicToken: revisionBase.publicToken, total: revisionBase.total, lines: revisionBase.lines, version: response.quote.version ?? 2 })
      setEditorDirty(false)
      setQuotes((current) => [response.quote, ...current.filter((item) => item.id !== response.quote.id)])
      if (quote.status !== 'DRAFT' && response.quote.id !== quote.id) setTrialUsage((current) => current?.trialUsage && current.trialLimits ? { ...current, trialUsage: { ...current.trialUsage, quotes: Math.min(current.trialLimits.quotes, current.trialUsage.quotes + 1) } } : current)
      setPage('editor')
      setSharedUrl('')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to open quote.')
    } finally {
      setSaveState('')
    }
  }

  // From the read-only preview: edit a draft, or fork a revision of a sent quote.
  const editFromPreview = () => {
    const current = quotes.find((item) => item.id === editorQuoteId)
    if (!current) return
    if (current.status === 'DRAFT') {
      setEditorReadOnly(false)
      return
    }
    void reviseQuote(current)
  }

  const convertQuoteToInvoice = async (quote: Quote) => {
    if (quote.status !== 'APPROVED' || quote.invoice || invoiceConvertingId) return
    if (trialUsage?.status === 'TRIALING' && trialUsage.trialUsage && trialUsage.trialLimits && trialUsage.trialUsage.invoices >= trialUsage.trialLimits.invoices) {
      setError(`Your free trial includes up to ${trialUsage.trialLimits.invoices} invoices, and you have used them all. Choose a plan to create more invoices. Your existing work remains available.`)
      return
    }
    setError('')
    setInvoiceConvertingId(quote.id)
    try {
      const { invoice } = await apiRequest<{ invoice: { id: string; invoiceNumber: string; status: string } }>('/api/invoices', {
        method: 'POST',
        body: JSON.stringify({ quoteId: quote.id }),
      })
      setQuotes((current) => current.map((item) => item.id === quote.id ? { ...item, invoice } : item))
      setTrialUsage((current) => current?.trialUsage && current.trialLimits ? { ...current, trialUsage: { ...current.trialUsage, invoices: Math.min(current.trialLimits.invoices, current.trialUsage.invoices + 1) } } : current)
      setPage('invoices')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to convert this quote to an invoice.')
    } finally {
      setInvoiceConvertingId(null)
    }
  }

  const openConversation = async (quoteId: string) => {
    try {
      const { quote } = await apiRequest<{ quote: Quote }>(`/api/quotes/${encodeURIComponent(quoteId)}`)
      setConversationQuote({ id: quote.id, documentNumber: quote.documentNumber, publicToken: quote.publicToken, status: quote.status })
      setPage('conversation')
      setError('')
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : 'Unable to open this quote conversation.') }
  }

  const addLine = () => updateEditor({ lines: [...(editor?.lines ?? []), { description: '', quantity: 1, unit: 'unit', unitPrice: 0, taxRate: Number(business?.defaultTaxRate ?? 0) }] })
  const addServiceItemToQuote = (itemId: string) => {
    const item = serviceItems.find((candidate) => candidate.id === itemId)
    if (!editor || !item) return
    updateEditor({ lines: [...editor.lines, { description: item.name, quantity: 1, unit: item.unit, unitPrice: item.defaultPrice, baseUnitPrice: item.defaultPrice, taxRate: item.defaultTaxRate ?? Number(business?.defaultTaxRate ?? 0) }] })
  }

  const applyQuoteTemplate = (templateId: string) => {
    const template = quoteTemplates.find((candidate) => candidate.id === templateId)
    if (!editor || !template) return
    updateEditor({
      notes: template.defaultNotes ?? editor.notes,
      terms: template.defaultTerms ?? editor.terms,
      lines: template.lineItems.map((line) => ({ description: line.description, quantity: 1, unit: line.unit, unitPrice: 0, taxRate: Number(business?.defaultTaxRate ?? 0) })),
    })
  }

  const openServiceForm = (item?: ServiceItem, newItemKind: ServiceItem['kind'] = 'SERVICE', listOnMarketplace = false) => {
    setServiceError('')
    setCategoryError('')
    setVariantError('')
    setProductVariants([])
    setVariantForm(blankProductVariant)
    setServiceForm(item ? { id: item.id, name: item.name, category: item.category, kind: item.kind, description: item.description ?? '', unit: item.unit, defaultPrice: String(item.defaultPrice), defaultTaxRate: item.defaultTaxRate === null ? '' : String(item.defaultTaxRate), sku: item.sku ?? '', isbn: item.isbn ?? '', publisher: item.publisher ?? '', subcategory: item.subcategory ?? '', supplierName: item.supplierName ?? '', supplierSku: item.supplierSku ?? '', costPrice: item.costPrice === null ? '' : String(item.costPrice), imageUrl: item.imageUrl ?? '', gradeLevel: item.gradeLevel ?? '', variant: item.variant ?? '', barcode: item.barcode ?? '', trackStock: item.trackStock, stockQty: item.stockQty === null ? '' : String(item.stockQty), reorderLevel: item.reorderLevel === null ? '' : String(item.reorderLevel), marketplaceListed: item.marketplaceListed } : { ...blankService, kind: newItemKind, category: firstCategoryFor(newItemKind), unit: newItemKind === 'PRODUCT' ? 'item' : 'job', marketplaceListed: listOnMarketplace })
    setServiceModal(true)
    if (item?.kind === 'PRODUCT') {
      setVariantsLoading(true)
      void apiRequest<{ variants: ProductVariant[] }>(`/api/service-items/${encodeURIComponent(item.id)}/variants`)
        .then((response) => setProductVariants(response.variants))
        .catch((requestError) => setVariantError(requestError instanceof Error ? requestError.message : 'Unable to load product variants.'))
        .finally(() => setVariantsLoading(false))
    } else {
      setVariantsLoading(false)
    }
  }

  const saveServiceItem = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setServiceError('')
    setCategoryError('')
    if (!serviceForm.category.trim()) {
      setCategoryError(needsBusinessType ? 'Choose your business type in Settings first.' : 'Choose a category for this item.')
      return
    }
    if (serviceCategoryIsStale) {
      setCategoryError(staleCategoryHint)
      return
    }
    const isUpdate = Boolean(serviceForm.id)
    const payload = { name: serviceForm.name, category: serviceForm.category, kind: serviceForm.kind, description: serviceForm.description, unit: serviceForm.unit, defaultPrice: Number(serviceForm.defaultPrice), defaultTaxRate: serviceForm.defaultTaxRate === '' ? null : Number(serviceForm.defaultTaxRate), sku: serviceForm.sku.trim() || null, isbn: serviceForm.isbn.trim() || null, publisher: serviceForm.publisher.trim() || null, subcategory: serviceForm.subcategory.trim() || null, supplierName: serviceForm.supplierName.trim() || null, supplierSku: serviceForm.supplierSku.trim() || null, costPrice: serviceForm.costPrice === '' ? null : Number(serviceForm.costPrice), imageUrl: serviceForm.imageUrl.trim() || null, gradeLevel: serviceForm.gradeLevel.trim() || null, variant: serviceForm.variant.trim() || null, barcode: serviceForm.barcode.trim() || null, trackStock: serviceForm.trackStock, stockQty: serviceForm.stockQty === '' ? null : Number(serviceForm.stockQty), reorderLevel: serviceForm.reorderLevel === '' ? null : Number(serviceForm.reorderLevel), marketplaceListed: serviceForm.marketplaceListed }
    try {
      const response = await apiRequest<{ item: ServiceItem }>(isUpdate ? `/api/service-items/${serviceForm.id}` : '/api/service-items', { method: isUpdate ? 'PUT' : 'POST', body: JSON.stringify(payload) })
      setServiceItems((current) => isUpdate ? current.map((item) => item.id === response.item.id ? response.item : item) : [...current, response.item].sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name)))
      if (!isUpdate && serviceForm.kind === 'PRODUCT') {
        setServiceForm((current) => ({ ...current, id: response.item.id }))
        setServiceError('')
        return
      }
      setServiceModal(false)
      setServiceForm(blankService)
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : 'Unable to save this service or product.'
      // Category refusals belong next to the category field, not in the form-wide alert.
      if (/categor|business type/i.test(message)) setCategoryError(message)
      else setServiceError(message)
    }
  }

  const saveProductVariant = async () => {
    if (!serviceForm.id) {
      setVariantError('Save the product first, then add its variants.')
      return
    }
    if (!variantForm.name.trim() || !Number.isFinite(Number(variantForm.defaultPrice)) || Number(variantForm.defaultPrice) < 0) {
      setVariantError('Enter a variant name and a valid non-negative price.')
      return
    }
    let attributes: Record<string, unknown>
    try {
      const parsed: unknown = JSON.parse(variantForm.attributes || '{}')
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Attributes must be a JSON object.')
      attributes = Object.fromEntries(Object.entries(parsed))
    } catch (requestError) {
      setVariantError(requestError instanceof Error ? requestError.message : 'Enter valid JSON object attributes.')
      return
    }
    setVariantError('')
    const isUpdate = Boolean(variantForm.id)
    try {
      const response = await apiRequest<{ variant: ProductVariant }>(
        isUpdate
          ? `/api/service-items/${encodeURIComponent(serviceForm.id)}/variants/${encodeURIComponent(variantForm.id)}`
          : `/api/service-items/${encodeURIComponent(serviceForm.id)}/variants`,
        {
          method: isUpdate ? 'PUT' : 'POST',
          body: JSON.stringify({ name: variantForm.name, sku: variantForm.sku, defaultPrice: Number(variantForm.defaultPrice), attributes }),
        },
      )
      setProductVariants((current) => [
        ...current.filter((variant) => variant.id !== response.variant.id),
        response.variant,
      ].sort((left, right) => left.name.localeCompare(right.name)))
      setVariantForm(blankProductVariant)
    } catch (requestError) {
      setVariantError(requestError instanceof Error ? requestError.message : 'Unable to save this variant.')
    }
  }

  const editProductVariant = (variant: ProductVariant) => {
    setVariantForm({
      id: variant.id,
      name: variant.name,
      sku: variant.sku ?? '',
      defaultPrice: String(variant.defaultPrice),
      attributes: JSON.stringify(variant.attributes, null, 2),
    })
    setVariantError('')
  }

  const deleteProductVariant = async (variant: ProductVariant) => {
    if (!serviceForm.id) return
    setVariantError('')
    try {
      await apiRequest(`/api/service-items/${encodeURIComponent(serviceForm.id)}/variants/${encodeURIComponent(variant.id)}`, { method: 'DELETE' })
      setProductVariants((current) => current.filter((candidate) => candidate.id !== variant.id))
      if (variantForm.id === variant.id) setVariantForm(blankProductVariant)
    } catch (requestError) {
      setVariantError(requestError instanceof Error ? requestError.message : 'Unable to remove this variant.')
    }
  }

  const archiveServiceItem = async (item: ServiceItem) => {
    try {
      await apiRequest(`/api/service-items/${item.id}`, { method: 'DELETE' })
      setServiceItems((current) => current.filter((candidate) => candidate.id !== item.id))
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to archive this item.')
    }
  }

  const saveQuoteTemplate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!editor) return
    try {
      const response = await apiRequest<{ template: QuoteTemplate }>('/api/quote-templates', { method: 'POST', body: JSON.stringify({ name: templateName, description: templateDescription, workflow: 'CUSTOM', lineItems: editor.lines.map(({ description, unit }) => ({ description, unit })), defaultNotes: editor.notes, defaultTerms: editor.terms }) })
      setQuoteTemplates((current) => [...current, response.template].sort((a, b) => Number(b.isStarter) - Number(a.isStarter) || a.name.localeCompare(b.name)))
      setTemplateModal(false)
      setTemplateName('')
      setTemplateDescription('')
      setSaveState('Template saved')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to save this quote template.')
    }
  }
  const canManageRates = user.teamRole === 'OWNER' || user.teamRole === 'ADMIN'
  // A draft has at most one currency change in flight: the conversion reloads the editor afterwards.
  const fxBusy = fxWorking

  /** Save the rate in the rate field to the organisation's rate book (append-only), so future quotes can reuse it. */
  const saveFxRate = async () => {
    if (!editor || fxBusy) return
    setFxError('')
    setFxNotice('')
    if (!fxCurrency || fxCurrency === fxBaseCurrency) { setFxError(`Quotes in ${fxBaseCurrency} need no exchange rate.`); return }
    const rateValue = fxRateInput.trim() === '' ? NaN : Number(fxRateInput)
    if (!Number.isFinite(rateValue) || rateValue <= 0) { setFxError('Enter an exchange rate greater than zero.'); return }
    setFxWorking(true)
    try {
      await apiRequest<{ rate: SavedExchangeRate }>('/api/exchange-rates', {
        method: 'PUT',
        body: JSON.stringify({ quoteCurrency: fxCurrency, rate: rateValue, note: 'Saved from quote editor' }),
      })
      const refreshed = await apiRequest<ExchangeRateResponse>(`/api/exchange-rates?quoteCurrency=${encodeURIComponent(fxCurrency)}`)
      setFxRateInfo(refreshed)
      setFxNotice(`Saved: 1 ${fxCurrency} = ${rateValue} ${fxBaseCurrency}. New quotes in ${fxCurrency} will use this rate.`)
    } catch (requestError) {
      setFxError(requestError instanceof Error ? requestError.message : 'Unable to save the exchange rate.')
    } finally {
      setFxWorking(false)
    }
  }

  /**
   * Convert the open draft to the currency chosen in the picker. The API rewrites every line price, so the
   * quote is reloaded afterwards: the editor must never hold stale prices that a debounced save would write back.
   */
  const applyQuoteCurrency = async () => {
    if (!editor || fxBusy) return
    setFxError('')
    setFxNotice('')
    if (!editorQuoteId) { setFxError('This draft has not been saved yet. Wait for the save to finish, then choose a currency.'); return }
    const target = fxCurrency || fxBaseCurrency
    if (target === fxBaseCurrency && !(editor.baseCurrency && editor.baseCurrency !== editorCurrency)) return
    const body: { currency: string; rate?: number; marginPercent?: number } = { currency: target }
    let rateValue: number | null = null
    if (target !== fxBaseCurrency) {
      const typed = fxRateInput.trim() !== '' ? Number(fxRateInput) : null
      if (fxRateInput.trim() !== '' && (typed === null || !Number.isFinite(typed) || typed <= 0)) { setFxError('Enter an exchange rate greater than zero.'); return }
      // A rate typed into the field wins for this conversion; the saved rate is the fallback.
      if (typed !== null && typed !== (fxRateInfo?.rate?.rate ?? null)) { body.rate = typed; rateValue = typed }
      else if (fxRateInfo?.rate) rateValue = fxRateInfo.rate.rate
      const marginText = fxMarginInput.trim()
      if (marginText !== '') {
        const margin = Number(marginText)
        if (!Number.isFinite(margin) || margin < 0) { setFxError('Margin must be zero or more.'); return }
        body.marginPercent = margin
      }
    }
    setFxWorking(true)
    try {
      await apiRequest<{ quote: Quote; rate: { rate: number; marginPercent: number; asOf: string | null; source: string | null; stale: boolean } | null; rateLine: string | null }>(`/api/quotes/${encodeURIComponent(editorQuoteId)}/currency`, {
        method: 'POST',
        body: JSON.stringify(body),
      })
      // Reload: the server is the source of truth for converted prices, totals and FX fields.
      const response = await apiRequest<{ quote: Quote }>(`/api/quotes/${encodeURIComponent(editorQuoteId)}`)
      const reloaded = response.quote
      setEditor(quoteDraftFrom(reloaded))
      setEditorQuoteId(reloaded.id)
      setEditorNumber(reloaded.documentNumber)
      setEditorRevisionSource(null)
      setEditorDirty(false)
      setEditorReadOnly(reloaded.status !== 'DRAFT')
      setQuotes((current) => [reloaded, ...current.filter((item) => item.id !== reloaded.id)])
      setFxCurrency(reloaded.currency || fxBaseCurrency)
      setFxRateInput(reloaded.exchangeRate != null ? String(Number(reloaded.exchangeRate)) : fxRateInput)
      setFxMarginInput(reloaded.fxMarginPercent != null ? String(Number(reloaded.fxMarginPercent)) : '0')
      setFxNotice(target === fxBaseCurrency
        ? `Quote is back in ${fxBaseCurrency}: every line price has been restored to its ${fxBaseCurrency} value.`
        : `Quote converted to ${target}${rateValue ? ` at 1 ${target} = ${rateValue} ${fxBaseCurrency}` : ''}.${reloaded.fxLine ? ` ${reloaded.fxLine}` : ''}`)
      setSaveState('Currency updated · prices reloaded')
    } catch (requestError) {
      // Reload even on failure so the editor matches the server exactly.
      try {
        const response = await apiRequest<{ quote: Quote }>(`/api/quotes/${encodeURIComponent(editorQuoteId)}`)
        setEditor(quoteDraftFrom(response.quote))
        setEditorDirty(false)
      } catch { /* keep the error message below */ }
      setFxError(requestError instanceof Error ? requestError.message : 'Unable to change the currency of this quote.')
    } finally {
      setFxWorking(false)
    }
  }

  const liveFxPreview = (): string => {
    if (!editor || fxCurrency === fxBaseCurrency) return ''
    const rate = fxRateInput.trim() !== '' ? Number(fxRateInput) : fxRateInfo?.rate?.rate ?? null
    const margin = fxMarginInput.trim() !== '' ? Number(fxMarginInput) : 0
    if (!rate || !Number.isFinite(rate) || rate <= 0) return ''
    const converted = quoteTotals(editor.lines).total / rate * (1 + margin / 100)
    return `Approx. ${formatMoney(converted, fxCurrency)}${margin > 0 ? ` (incl. ${margin}% margin)` : ''} at 1 ${fxCurrency} = ${rate} ${fxBaseCurrency}`
  }

  const updateLine = (index: number, field: keyof QuoteLine, value: string | number) => {
    if (!editor) return
    const strVal = String(value)
    const lines = editor.lines.map((line, lineIndex) => lineIndex === index
      ? {
          ...line,
          [field]: field === 'description' || field === 'unit' ? strVal : field === 'taxRate' && strVal === '' ? null : Number(value),
          ...(field === 'unitPrice' ? { baseUnitPrice: Number(value), fxSourceUnitPrice: null } : {}),
        }
      : line)
    updateEditor({ lines })
  }

  const updateFullLine = (index: number, patch: Partial<QuoteLine>) => {
    if (!editor) return
    const lines = editor.lines.map((line, lineIndex) => lineIndex === index ? { ...line, ...patch } : line)
    updateEditor({ lines })
  }

  const submitCustomer = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setCustomerError('')
    try {
      const edit = Boolean(customerForm.id)
      const response = await apiRequest<{ customer: Customer }>(edit ? `/api/customers/${customerForm.id}` : '/api/customers', {
        method: edit ? 'PUT' : 'POST',
        body: JSON.stringify({ name: customerForm.name, phone: customerForm.phone, email: customerForm.email }),
      })
      setCustomers((current) => edit ? current.map((item) => item.id === response.customer.id ? response.customer : item) : [response.customer, ...current])
      setCustomerModal(false)
      setCustomerForm(blankCustomer)
      if (!edit && page === 'editor' && editor) updateEditor({ customerId: response.customer.id })
    } catch (requestError) {
      setCustomerError(requestError instanceof Error ? requestError.message : 'Unable to save customer.')
    }
  }

  const createCustomerQuick = async (name: string) => {
    try {
      const response = await apiRequest<{ customer: Customer }>('/api/customers', {
        method: 'POST',
        body: JSON.stringify({ name }),
      })
      setCustomers((current) => [response.customer, ...current])
      updateEditor({ customerId: response.customer.id })
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to create customer.')
    }
  }

  const openCustomerCreateAndEdit = (name: string) => {
    setCustomerForm({ ...blankCustomer, name })
    setCustomerError('')
    setCustomerModal(true)
  }

  const saveLineToCatalog = async (line: QuoteLine) => {
    const category = firstCategoryFor('SERVICE') || firstCategoryFor('PRODUCT')
    if (!category) {
      setError('Set up your business type first, so we know which catalogue category this item belongs to.')
      return
    }
    try {
      const response = await apiRequest<{ item: ServiceItem }>('/api/service-items', {
        method: 'POST',
        body: JSON.stringify({
          name: line.description.trim(),
          category,
          unit: line.unit.trim() || 'item',
          defaultPrice: Number(line.unitPrice) || 0,
          defaultTaxRate: line.taxRate ?? null,
        }),
      })
      setServiceItems((prev) => [response.item, ...prev])
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to save item to price book.')
    }
  }

  const handleBusinessSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setBusinessSaving(true)
    setError('')
    try {
      const response = await apiRequest<{ organisation: Business }>('/api/business/setup', { method: 'POST', body: JSON.stringify({ ...businessForm, terms: undefined }) })
      setBusiness((current) => ({ ...response.organisation, documentDesign: current?.documentDesign }))
      setBusinessForm({ ...emptyBusiness, ...response.organisation })
      const [serviceResponse, templateResponse] = await Promise.all([
        apiRequest<{ items: ServiceItem[]; categories?: CatalogueCategory[] }>('/api/service-items'),
        apiRequest<{ templates: QuoteTemplate[] }>('/api/quote-templates'),
      ])
      setServiceItems(serviceResponse.items)
      if (serviceResponse.categories) setCatalogueCategories(serviceResponse.categories)
      setQuoteTemplates(templateResponse.templates)
      setSaveState('Business profile saved')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to save business profile.')
    } finally {
      setBusinessSaving(false)
    }
  }

  const saveEmailSettings = async () => {
    setEmailSettingsSaving(true)
    setEmailSettingsMessage('')
    try {
      const response = await apiRequest<EmailSettings>('/api/settings/email', { method: 'PUT', body: JSON.stringify(emailSettingsForm) })
      setEmailSettings(response)
      setEmailSettingsForm((current) => ({ ...current, apiKey: '' }))
      setEmailSettingsMessage('Email settings saved. Your API key stays encrypted and hidden.')
      return true
    } catch (requestError) {
      setEmailSettingsMessage(requestError instanceof Error ? requestError.message : 'Could not save email settings.')
      return false
    } finally {
      setEmailSettingsSaving(false)
    }
  }

  const connectWhatsApp = async () => {
    setWhatsAppBusy(true)
    setWhatsAppMessage('')
    try {
      const state = await apiRequest<WhatsAppSettings>('/api/settings/whatsapp/connect', { method: 'POST' })
      setWhatsAppSettings(state)
      setWhatsAppMessage('Scan this QR from WhatsApp → Linked devices → Link a device.')
    } catch (requestError) {
      setWhatsAppMessage(requestError instanceof Error ? requestError.message : 'Could not start WhatsApp pairing.')
    } finally { setWhatsAppBusy(false) }
  }

  const disconnectWhatsApp = async () => {
    setWhatsAppBusy(true)
    setWhatsAppMessage('')
    try {
      await apiRequest('/api/settings/whatsapp', { method: 'DELETE' })
      setWhatsAppSettings((current) => current ? { ...current, status: 'DISCONNECTED', phoneNumber: null, qrImage: null, connectedAt: null } : current)
      setWhatsAppMessage('WhatsApp has been disconnected.')
    } catch (requestError) {
      setWhatsAppMessage(requestError instanceof Error ? requestError.message : 'Could not disconnect WhatsApp.')
    } finally { setWhatsAppBusy(false) }
  }

  const setWhatsAppAssistantEnabled = async (enabled: boolean) => {
    setWhatsAppBusy(true)
    setWhatsAppMessage('')
    try {
      const result = await apiRequest<{ assistantEnabled: boolean }>('/api/settings/whatsapp/assistant', { method: 'POST', body: JSON.stringify({ enabled }) })
      setWhatsAppSettings((current) => current ? { ...current, assistantEnabled: result.assistantEnabled } : current)
      setWhatsAppMessage(result.assistantEnabled ? 'AI reply suggestions are on. A shop owner or admin must review and send every reply.' : 'WhatsApp AI reply suggestions are off.')
    } catch (requestError) {
      setWhatsAppMessage(requestError instanceof Error ? requestError.message : 'Could not update the WhatsApp assistant.')
    } finally { setWhatsAppBusy(false) }
  }

  const savePaymentSettings = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setPaymentSettingsSaving(true)
    setPaymentSettingsMessage('')
    try {
      const response = await apiRequest<PaymentSettings>('/api/settings/payments', { method: 'PUT', body: JSON.stringify(paymentSettingsForm) })
      setPaymentSettings(response)
      setPaymentSettingsForm((current) => ({ ...current, stkUsername: '', stkSecret: '', notificationUsername: '', notificationPassword: '', notificationSecret: '' }))
      setPaymentSettingsMessage('M-Pesa collection settings saved securely.')
    } catch (requestError) {
      setPaymentSettingsMessage(requestError instanceof Error ? requestError.message : 'Could not save M-Pesa settings.')
    } finally {
      setPaymentSettingsSaving(false)
    }
  }

  const setupEmailDomain = async () => {
    setEmailSettingsSaving(true)
    setEmailSettingsMessage('')
    try {
      const savedSettings = await saveEmailSettings()
      if (!savedSettings) return
      const response = await apiRequest<{ domainStatus: string; domainRecords: unknown[] | null }>('/api/settings/email/domain', { method: 'POST' })
      setEmailSettings((current) => current ? { ...current, domainStatus: response.domainStatus, domainRecords: response.domainRecords } : current)
      setEmailSettingsMessage('Resend returned DNS records. Add them at your DNS provider, then check status again after propagation.')
    } catch (requestError) {
      setEmailSettingsMessage(requestError instanceof Error ? requestError.message : 'Could not start domain setup.')
    } finally {
      setEmailSettingsSaving(false)
    }
  }

  const checkEmailDomain = async () => {
    setEmailSettingsSaving(true)
    setEmailSettingsMessage('')
    try {
      const response = await apiRequest<{ domainStatus: string; domainRecords: unknown[] | null }>('/api/settings/email/domain/check', { method: 'POST' })
      setEmailSettings((current) => current ? { ...current, domainStatus: response.domainStatus, domainRecords: response.domainRecords } : current)
      setEmailSettingsMessage(`Domain status: ${response.domainStatus.toLowerCase().replaceAll('_', ' ')}.`)
    } catch (requestError) {
      setEmailSettingsMessage(requestError instanceof Error ? requestError.message : 'Could not check domain status.')
    } finally {
      setEmailSettingsSaving(false)
    }
  }

  const handleEmailSettingsSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void saveEmailSettings()
  }

  // Sharing publishes the quote: from then on the server treats it as sent and
  // refuses further edits. The editor must mirror that, or the next save gets a 409.
  const shareQuote = async () => {
    if (!editor || !editor.customerId) return
    setError('')
    setEditorDirty(false)
    try {
      setSaveState('Saving…')
      const saved = await saveDraft(editor, editorQuoteId)
      if (!saved) {
        setSaveState('Draft queued offline · reconnect before sharing')
        return
      }
      const response = await apiRequest<{ quote: { id: string; publicToken: string } }>(`/api/quotes/${saved.id}/share`, { method: 'POST' })
      const url = `${window.location.origin}/quote/${response.quote.publicToken}`
      setSharedUrl(url)
      setCopied(false)
      markPublished(saved.id, response.quote.publicToken)
      setSaveState('Quote shared')
    } catch (requestError) {
      setEditorDirty(true)
      setError(requestError instanceof Error ? requestError.message : 'Unable to share quote.')
      setSaveState('')
    }
  }

  // A quote that has been shared is final: lock the editor to the sent state
  // (same as opening a sent quote) and keep its link available.
  const markPublished = (quoteId: string, publicToken: string | null | undefined) => {
    const token = publicToken ?? null
    setQuotes((current) => current.map((quote) => quote.id === quoteId ? { ...quote, status: 'SENT', publicToken: token } : quote))
    setEditorReadOnly(true)
    setEditorDirty(false)
    if (token && (editorQuoteId === quoteId || editorQuoteId == null)) setSharedUrl(`${window.location.origin}/quote/${encodeURIComponent(token)}`)
  }

  const isQuoteDraft = (quoteId: string | null) => {
    if (!quoteId) return true
    return quotes.find((quote) => quote.id === quoteId)?.status === 'DRAFT'
  }

  const openSendModal = () => {
    const activeCustomer = customers.find((c) => c.id === editor?.customerId)
    const emailOnRecord = activeCustomer?.email || ''
    setSendPhone(activeCustomer?.phone || '')
    setSendEmail(emailOnRecord)
    setSendCc('')
    setSendCustomMessage(editorRevisionSource ? `We’ve updated your quotation. Please review the latest version. It replaces the earlier copy.` : '')
    setSyncCustomerEmail(!emailOnRecord)
    setAttachQuotePdf(business?.documentDesign?.design?.email?.attachPdf ?? true)
    setSendMessage('')
    setSendStatus(null)
    setShowSendModal(true)
    if (editorQuoteId) {
      void loadDeliveries(editorQuoteId)
      void loadWhatsAppDeliveries(editorQuoteId)
    }
  }

  const sendQuoteEmail = async () => {
    if (!editorQuoteId || !editor || !sendEmail.trim()) return
    setSending(true)
    setSendMessage('')
    setSendStatus(null)
    try {
      // Only a draft can be saved. A quote that was already shared (e.g. via WhatsApp)
      // is final on the server, so email it as it stands instead of re-saving it.
      if (isQuoteDraft(editorQuoteId)) {
        const saved = await saveDraft(editor!, editorQuoteId)
        if (!saved) {
          setSendMessage('Draft queued offline. Reconnect and sync it before sending.')
          return
        }
        setEditorQuoteId(saved.id)
      }
      const quoteId = editorQuoteId!
      if (!quoteId) return
      const response = await apiRequest<{ delivery: QuoteDelivery; quote: Quote; customerUpdated?: boolean }>(
        `/api/quotes/${quoteId}/send`,
        {
          method: 'POST',
          body: JSON.stringify({
            recipientEmail: sendEmail.trim(),
            ccEmails: sendCc.trim() || undefined,
            message: sendCustomMessage.trim() || undefined,
            syncCustomerEmail,
            attachPdf: attachQuotePdf,
          }),
        }
      )
      const emailOutcome = response.delivery.attachedPdf ? ' PDF attached.' : response.delivery.attachmentError ? ` Sent without PDF: ${response.delivery.attachmentError}` : ' No PDF attached.'
      setSendMessage(`${editorRevisionSource ? 'Updated quote email sent. The customer link now shows this version.' : 'Quote email sent. Delivery status will update below.'}${emailOutcome}`)
      // The server marks a draft as SENT on first email; lock the editor to match.
      if (!editorRevisionSource) markPublished(quoteId, response.quote?.publicToken)
      if (editorRevisionSource) {
        setQuotes((current) => current.map((item) => item.id === quoteId ? { ...item, status: 'SENT' } : item))
        setSaveState('Updated quote sent')
      }
      setSendStatus('success')
      setShowSendModal(false)
      if (activeBookshopEnquiryId) await apiRequest(`/api/bookshop-enquiries/${encodeURIComponent(activeBookshopEnquiryId)}`, { method: 'PATCH', body: JSON.stringify({ status: 'QUOTED' }) }).catch(() => undefined)
      if (activeScopeEnquiryId) await apiRequest(`/api/scope-enquiries/${encodeURIComponent(activeScopeEnquiryId)}`, { method: 'PATCH', body: JSON.stringify({ status: 'QUOTED' }) }).catch(() => undefined)

      if (syncCustomerEmail && editor?.customerId) {
        const updatedEmail = sendEmail.trim().toLowerCase()
        const targetCustomerId = editor.customerId
        setCustomers((prev) =>
          prev.map((c) => (c.id === targetCustomerId ? { ...c, email: updatedEmail } : c))
        )
      }

      await loadDeliveries(quoteId)
    } catch (requestError) {
      setSendMessage(requestError instanceof Error ? requestError.message : 'Unable to send quote email.')
      setSendStatus('error')
    } finally {
      setSending(false)
    }
  }

  const sendQuoteWhatsApp = async () => {
    if (!editorQuoteId || !editor || !sendPhone.trim()) return
    setSending(true)
    setSendMessage('')
    setSendStatus(null)
    try {
      // Only a draft can be saved. Publishing a draft turns it into a sent quote,
      // which the server will not let us edit again.
      const draft = isQuoteDraft(editorQuoteId)
      let quoteId = editorQuoteId!
      if (draft) {
        const saved = await saveDraft(editor, editorQuoteId)
        if (!saved) throw new Error('Draft queued offline. Reconnect and sync it before sending.')
        quoteId = saved.id
        if (saved.status === 'DRAFT') {
          if (editorRevisionSource) throw new Error('Send the updated quote first so the customer link shows the latest version.')
          const shared = await apiRequest<{ quote: { id: string; publicToken: string } }>(`/api/quotes/${saved.id}/share`, { method: 'POST' })
          markPublished(saved.id, shared.quote.publicToken)
          loadDeliveries(saved.id)
        }
      }
      const response = await apiRequest<{ message: string }>(`/api/quotes/${quoteId}/send-whatsapp`, { method: 'POST', body: JSON.stringify({ phone: sendPhone.trim() }) })
      setSendMessage(response.message)
      setSendStatus('success')
      void loadWhatsAppDeliveries(quoteId)
      if (activeBookshopEnquiryId) await apiRequest(`/api/bookshop-enquiries/${encodeURIComponent(activeBookshopEnquiryId)}`, { method: 'PATCH', body: JSON.stringify({ status: 'QUOTED' }) }).catch(() => undefined)
      if (activeScopeEnquiryId) await apiRequest(`/api/scope-enquiries/${encodeURIComponent(activeScopeEnquiryId)}`, { method: 'PATCH', body: JSON.stringify({ status: 'QUOTED' }) }).catch(() => undefined)
    } catch (requestError) {
      setSendMessage(requestError instanceof Error ? requestError.message : 'Unable to send the quote link over WhatsApp.')
      setSendStatus('error')
    } finally { setSending(false) }
  }

  const resendQuoteEmail = async () => {
    if (!editorQuoteId) return
    setSending(true)
    setSendMessage('')
    setSendStatus(null)
    try {
      await apiRequest(`/api/quotes/${editorQuoteId}/resend`, { method: 'POST', body: JSON.stringify({ attachPdf: business?.documentDesign?.design?.email?.attachPdf ?? true }) })
      setSendMessage('Resent. Delivery status will update below.')
      setSendStatus('success')
      await loadDeliveries(editorQuoteId)
    } catch (requestError) {
      setSendMessage(requestError instanceof Error ? requestError.message : 'Unable to resend.')
      setSendStatus('error')
    } finally {
      setSending(false)
    }
  }

  const loadDeliveries = async (quoteId: string) => {
    try {
      const response = await apiRequest<{ deliveries: QuoteDelivery[]; whatsAppDeliveries?: WhatsAppDelivery[] }>(`/api/quotes/${quoteId}/deliveries`)
      setDeliveries(response.deliveries)
      setWhatsAppDeliveries(response.whatsAppDeliveries ?? [])
    } catch { /* deliveries may not exist yet */ }
  }

  const loadWhatsAppDeliveries = async (quoteId: string) => {
    try {
      const response = await apiRequest<{ deliveries: QuoteDelivery[]; whatsAppDeliveries?: WhatsAppDelivery[] }>(`/api/quotes/${quoteId}/deliveries`)
      setWhatsAppDeliveries(response.whatsAppDeliveries ?? [])
    } catch { /* WhatsApp sends are optional history */ }
  }

  const revokeQuoteLink = async () => {
    if (!editorQuoteId || !window.confirm('Revoke the current public quote link? The customer will no longer be able to view it. A new link can be generated later.')) return
    setRevoking(true)
    try {
      await apiRequest(`/api/quotes/${editorQuoteId}/revoke-link`, { method: 'POST' })
      setSharedUrl('')
      setQuotes((current) => current.map((quote) => quote.id === editorQuoteId ? { ...quote, publicToken: null } : quote))
      setSaveState('Link revoked')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to revoke link.')
    } finally {
      setRevoking(false)
    }
  }

  const deleteDraft = async () => {
    if (!editorQuoteId || !window.confirm('Delete this draft quote?')) return
    try {
      await apiRequest(`/api/quotes/${editorQuoteId}`, { method: 'DELETE' })
      setQuotes((current) => current.filter((quote) => quote.id !== editorQuoteId))
      setEditor(null)
      setEditorQuoteId(null)
      setEditorRevisionSource(null)
      setEditorReadOnly(false)
      setPage('quotes')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to delete draft.')
    }
  }

  const changePage = (next: Page) => {
    if (page === 'settings' && next !== 'settings' && documentDesignDirty && !window.confirm('You have unsaved document design changes. Leave this page and discard them?')) return
    if (['quotes', 'invoices', 'receipts', 'delivery-notes'].includes(next)) setSalesMenuOpen(true)
    if (['profit-loss', 'chart-of-accounts', 'expenses'].includes(next)) setFinanceMenuOpen(true)
    setError('')
    if (next === 'team') setStaffMenuOpen(true)
    setPage(next)
    setSearch('')
    setQuotesPage(1)
    setQuoteStatusFilter('ALL')
  }
  useEffect(() => {
    if (business && page === 'procurement' && !modules.includes('procurement')) setPage('dashboard')
  }, [business, page])
  useEffect(() => {
    const navigate = (event: Event) => {
      const destination = (event as CustomEvent<Page>).detail
      if (destination) changePage(destination)
    }
    window.addEventListener('iquote:navigate', navigate)
    return () => window.removeEventListener('iquote:navigate', navigate)
  }, [page, documentDesignDirty])
  const changeCatalogueView = (view: 'ALL' | 'PRODUCT' | 'SERVICE' | 'price-lists') => {
    if (view === 'price-lists') {
      changePage('price-lists')
      return
    }
    setCatalogueKindFilter(view)
    changePage('services')
    // The catalogue view always opens on the full list, never filtering by a search left over from Quotes.
    setSearch('')
  }
  // Open a request inside the Inbox, where the conversation lives.
  const openEnquiryInInbox = (enquiryId: string) => {
    setInboxEnquiryId(enquiryId)
    changePage('inbox')
  }
  const selectMarketplaceTab = (tab: 'rfqs' | 'applications' | 'inbox' | 'listings' | 'purchase-orders') => {
    setMarketplaceTab(tab)
    changePage('marketplace')
  }
  const handleMarketplaceProfileSaved = (profile: MarketplaceProfile) => {
    setMarketplaceProfile(profile)
    setMarketplaceTab((current) => {
      const isSupplier = profile.role === 'SUPPLIER' || profile.role === 'BOTH'
      const isBuyer = profile.role === 'BUYER' || profile.role === 'BOTH'
      if (current === 'applications' || current === 'inbox' || current === 'listings') return isSupplier ? current : 'rfqs'
      if (current === 'rfqs') return isBuyer ? current : 'applications'
      return current
    })
  }
  const openApprovedQuotes = () => {
    changePage('quotes')
    setQuoteStatusFilter('APPROVED')
  }
  const heading = page === 'dashboard' ? 'Overview' : page === 'quotes' ? 'Quotes' : page === 'booklist-requests' ? 'Booklist requests' : page === 'scope-requests' ? `${currentScope.label} requests` : page === 'contacts' || page === 'inbox' ? 'Operations Desk' : page === 'services' || page === 'price-lists' ? 'Catalogue & pricing' : page === 'jobs' ? 'Projects' : page === 'invoices' ? 'Invoices' : page === 'delivery-notes' ? 'Delivery notes' : page === 'receipts' ? 'Receipts' : page === 'profit-loss' ? 'Profit & loss' : page === 'expenses' ? 'Expenses' : page === 'chart-of-accounts' ? 'Chart of accounts' : page === 'reports' ? 'Reports' : page === 'team' ? 'Team' : page === 'settings' ? 'Settings' : page === 'suppliers' ? 'Suppliers' : page === 'marketplace' ? 'Marketplace' : page === 'procurement' ? 'Procurement' : page === 'restocking' ? 'Restocking' : page === 'conversation' ? 'Quote conversation' : 'Quote editor'

  /*
   * One nav definition, three consumers: the desktop sidebar, the mobile tab bar
   * and the mobile More sheet. Keeping it in a single array is what stops the two
   * mobile views from drifting out of sync with the sidebar as items are added.
   *
   * `primary` marks the four items that live on the mobile tab bar (the fifth tab
   * is "More", which is not a destination). Everything else falls through to the
   * More sheet, which groups them exactly as the sidebar does.
   */
  const navGroups: Array<{ title: string; items: Array<{ key: Page; label: string; glyph: string; module?: string; primary?: boolean }> }> = [
    { title: 'Workspace', items: [
      { key: 'dashboard', label: 'Overview', glyph: '▦', primary: true },
      { key: 'inbox', label: 'Inbox', glyph: '▤', primary: true },
      { key: 'contacts', label: 'Contacts', glyph: '♙', primary: true },
      { key: 'services', label: 'Catalogue & pricing', glyph: '◇' },
      { key: 'procurement', label: 'Procurement', glyph: '▧', module: 'procurement' },
      { key: 'restocking', label: 'Restocking', glyph: '↻', module: 'restocking' },
    ] },
    { title: 'Sales', items: [
      { key: 'quotes', label: 'Quotes', glyph: '▤', primary: true }, { key: 'invoices', label: 'Invoices', glyph: '▧' },
      { key: 'receipts', label: 'Receipts', glyph: '▣' }, { key: 'delivery-notes', label: 'Delivery notes', glyph: '⇢' },
    ] },
    { title: 'Find work', items: [{ key: 'marketplace', label: 'Marketplace', glyph: '◎', module: 'marketplace' }] },
    { title: 'Deliver work', items: [{ key: 'jobs', label: 'Projects', glyph: '▣' }] },
    { title: 'Finance', items: [{ key: 'profit-loss', label: 'Books', glyph: '↗' }, { key: 'chart-of-accounts', label: 'Charts', glyph: '▦' }, { key: 'expenses', label: 'Expenses', glyph: '−' }] },
    { title: 'Insights', items: [{ key: 'reports', label: 'Reports', glyph: '▥' }] },
    { title: 'Account', items: [{ key: 'settings', label: 'Settings', glyph: '⚙' }] },
  ]

  // Module gating and the growth-features flag applied once, so every consumer
  // sees the same item set the sidebar does.
  const visibleNavGroups = navGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => (!item.module || modules.includes(item.module)) && (item.key !== 'restocking' || growthFeaturesEnabled)),
    }))
    .filter((group) => group.items.length > 0)

  // Dev-only: fail loudly if the `primary` flags and the tab bar's own list ever
  // disagree. That drift would silently either duplicate an item (on the bar and
  // in the sheet) or drop it from both.
  if (import.meta.env.DEV) assertPrimaryMatchesGroups(visibleNavGroups)

  // Booklist / scope requests are sidebar-only extras (they are not `Page` items in
  // `navGroups` because their label is dynamic), so the More sheet takes them as a
  // separate list rather than pretending they belong to a group.
  const requestNavItem = isBookshop
    ? { key: 'booklist-requests' as Page, label: 'Booklist requests', count: bookshopEnquiryCount, isNew: bookshopNewCount > 0 }
    : { key: 'scope-requests' as Page, label: `${currentScope.label} requests`, count: scopeEnquiryCount, isNew: scopeNewCount > 0 }

  // A destination reached some other way (deep link, notification, another tab)
  // must not leave the More sheet open over the new page. Escape handling and the
  // scroll lock live in `WorkspaceMoreSheet`, which owns the sheet's lifecycle.
  useEffect(() => { setMoreSheetOpen(false) }, [page])
  const goFromSheet = (destination: Page) => {
    setMoreSheetOpen(false)
    if (destination === 'services') { changeCatalogueView(catalogueKindFilter); return }
    if (destination === 'contacts') { setContactsRoleFilter('ALL'); changePage('contacts'); return }
    changePage(destination)
  }

  const renderWorkspaceNavItem = (item: { key: Page; label: string; glyph: string; module?: string }) => {
    if (item.key === 'marketplace') {
      const marketplaceSections = [
        ...((marketplaceProfile?.role === 'BUYER' || marketplaceProfile?.role === 'BOTH') ? [{ key: 'rfqs' as const, label: 'RFQs' }] : []),
        ...((marketplaceProfile?.role === 'SUPPLIER' || marketplaceProfile?.role === 'BOTH') ? [
          { key: 'applications' as const, label: 'My applications' },
          { key: 'inbox' as const, label: 'RFQ invitations' },
          { key: 'listings' as const, label: 'My listings' },
        ] : []),
        { key: 'purchase-orders' as const, label: 'Purchase Orders' },
      ]
      return <div className="sidebar-nested-group" key={item.key}>
        <button type="button" className={`app-nav-item ${page === 'marketplace' ? 'active' : ''}`} onClick={() => changePage('marketplace')}><span className="nav-icon nav-glyph" aria-hidden="true">{item.glyph}</span><span>{item.label}</span></button>
        {page === 'marketplace' && marketplaceProfile && marketplaceSections.map((section) => (
          <button key={section.key} type="button" className={`app-nav-item sidebar-nested-item ${marketplaceTab === section.key ? 'active' : ''}`} aria-current={marketplaceTab === section.key ? 'page' : undefined} onClick={() => selectMarketplaceTab(section.key)}>
            <span>{section.label}</span>
          </button>
        ))}
      </div>
    }
    if (item.key !== 'contacts') return <button key={item.key} type="button" className={`app-nav-item ${page === item.key || (item.key === 'services' && page === 'price-lists') ? 'active' : ''}`} onClick={() => item.key === 'services' ? changeCatalogueView(catalogueKindFilter) : changePage(item.key)}><span className="nav-icon nav-glyph" aria-hidden="true">{item.glyph}</span><span>{item.label}</span>{item.key === 'quotes' && quotes.length > 0 && <small>{quotes.length}</small>}{item.key === 'inbox' && inboxUnreadCount > 0 && <small className="nav-count-new">{inboxUnreadCount > 99 ? '99+' : inboxUnreadCount}</small>}</button>
    return <div className="sidebar-nested-group" key={item.key}>
      <button type="button" className={`app-nav-item ${page === 'contacts' && contactsRoleFilter === 'ALL' ? 'active' : ''}`} onClick={() => { setContactsRoleFilter('ALL'); changePage('contacts') }}><span className="nav-icon nav-glyph" aria-hidden="true">{item.glyph}</span><span>{item.label}</span></button>
      <button type="button" className={`app-nav-item sidebar-nested-item ${page === 'contacts' && contactsRoleFilter === 'CUSTOMER' ? 'active' : ''}`} onClick={() => { setContactsRoleFilter('CUSTOMER'); changePage('contacts') }}><span>Customers</span></button>
      {modules.includes('suppliers') && <button type="button" className={`app-nav-item sidebar-nested-item ${page === 'suppliers' ? 'active' : ''}`} onClick={() => changePage('suppliers')}><span>Suppliers</span></button>}
      <div className="sidebar-staff-group">
        <button type="button" className={`app-nav-item sidebar-nested-item ${page === 'team' ? 'active' : ''}`} aria-expanded={staffMenuOpen} onClick={() => { setStaffMenuOpen((open) => !open); if (page !== 'team') changePage('team') }}><span>Staff</span><span className="sidebar-submenu-chevron" aria-hidden="true">{staffMenuOpen ? '⌄' : '›'}</span></button>
        {staffMenuOpen && <div className="sidebar-staff-submenu"><button type="button" className="app-nav-item sidebar-nested-item" onClick={() => changePage('team')}><span>Office</span></button><button type="button" className="app-nav-item sidebar-nested-item" onClick={() => changePage('team')}><span>Delivery</span></button></div>}
      </div>
    </div>
  }

  if (loading) return <main className="workspace-loading">Loading your workspace…</main>

  return (
    <div className="workspace-root">
      <aside className="app-sidebar">
        <a className="brand brand-workspace" href="#dashboard" onClick={(event) => { event.preventDefault(); changePage('dashboard') }}>
          <span className="brand-mark">iQ</span><span className="brand-word">i<span className="brand-q">Q</span>uote<span className="brand-period">.</span></span>
        </a>
        <nav className="app-navigation" aria-label="Workspace navigation">
          {visibleNavGroups.map((group) => {
            const collapsible = group.title === 'Sales' || group.title === 'Finance'
            const expanded = group.title === 'Sales' ? salesMenuOpen : financeMenuOpen
            const toggleGroup = group.title === 'Sales' ? setSalesMenuOpen : setFinanceMenuOpen
            return <div className={`sidebar-nav-group ${group.title === 'Account' ? 'sidebar-nav-account' : ''} ${collapsible ? 'sidebar-collapsible-group' : ''}`} key={group.title}>
              {collapsible ? <button type="button" className="sidebar-group-toggle" aria-expanded={expanded} onClick={() => toggleGroup((open) => !open)}><span>{group.title}</span><span className="sidebar-submenu-chevron" aria-hidden="true">{expanded ? '⌄' : '›'}</span></button> : <span className="sidebar-section-label">{group.title}</span>}
              {(!collapsible || expanded) && <div className={collapsible ? 'sidebar-group-children' : undefined}>{group.items.map(renderWorkspaceNavItem)}</div>}
            </div>
          })}
          {isBookshop && <button type="button" className={`app-nav-item ${page === 'booklist-requests' ? 'active' : ''}`} onClick={() => changePage('booklist-requests')}>
            <span className="nav-icon" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" /><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" /><line x1="8" y1="7" x2="16" y2="7" /></svg></span>
            <span>Booklist requests</span>
            {bookshopEnquiryCount > 0 && <small className={bookshopNewCount > 0 ? 'nav-count-new' : ''}>{bookshopEnquiryCount}</small>}
          </button>}
          {!isBookshop && <button type="button" className={`app-nav-item ${page === 'scope-requests' ? 'active' : ''}`} onClick={() => changePage('scope-requests')}>
            <span className="nav-icon" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="9" y1="13" x2="15" y2="13" /><line x1="9" y1="17" x2="13" y2="17" /></svg></span>
            <span>{currentScope.label} requests</span>
            {scopeEnquiryCount > 0 && <small className={scopeNewCount > 0 ? 'nav-count-new' : ''}>{scopeEnquiryCount}</small>}
          </button>}
        </nav>
        <div className="sidebar-spacer" />
        <div className="sidebar-user-card">
          <span className="user-avatar">{user.name?.slice(0, 1).toUpperCase() || 'U'}</span>
          <div className="sidebar-user-info">
            <strong>{user.name}</strong>
            <small>{business?.name || 'Your business'}</small>
          </div>
          <button type="button" className="sidebar-logout" onClick={() => { if (page === 'settings' && documentDesignDirty && !window.confirm('You have unsaved document design changes. Sign out and discard them?')) return; onLogout() }} aria-label="Sign out">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" /></svg>
          </button>
        </div>
      </aside>

      {/*
       * Mobile primary navigation. The sidebar above collapses into a 58px bottom
       * bar at <=780px, and it used to hold every nav item in a horizontal
       * scroller (~1,100px of content in a ~390px viewport) — Settings, Reports and
       * Books were effectively unreachable. It now carries four destinations plus a
       * More tab that opens a sheet mirroring the sidebar's own grouping.
       *
       * Hidden above 780px by CSS; the sidebar is the only nav there.
       */}
      <WorkspaceTabBar
        page={page}
        counts={{ quotes: quotes.length, inbox: inboxUnreadCount }}
        newKeys={['inbox']}
        moreOpen={moreSheetOpen}
        onNavigate={goFromSheet}
        onToggleMore={() => setMoreSheetOpen((open) => !open)}
      />
      <WorkspaceMoreSheet
        open={moreSheetOpen}
        page={page}
        groups={visibleNavGroups}
        extras={[{ ...requestNavItem, glyph: '✉' }, { key: 'team' as const, label: 'Team', glyph: '♚' }, ...(modules.includes('suppliers') ? [{ key: 'suppliers' as const, label: 'Suppliers', glyph: '⊞' }] : [])]}
        userName={user.name || ''}
        businessName={business?.name || 'Your business'}
        onNavigate={goFromSheet}
        onClose={() => setMoreSheetOpen(false)}
        onOpenAssistant={() => setAssistantOpen(true)}
        onSignOut={() => { setMoreSheetOpen(false); if (page === 'settings' && documentDesignDirty && !window.confirm('You have unsaved document design changes. Sign out and discard them?')) return; onLogout() }}
      />

      <main className="workspace-main">
        <header className="workspace-topbar">
          <div className="topbar-left">
            <h1>{heading}</h1>
          </div>
          <div className="topbar-right">
            {trialUsage?.status === 'TRIALING' && trialUsage.trialUsage && trialUsage.trialLimits && <div className="trial-usage-chip" title="Trial document usage"><span>Trial</span><b>Quotes {trialUsage.trialUsage.quotes}/{trialUsage.trialLimits.quotes}</b><i /><b>Invoices {trialUsage.trialUsage.invoices}/{trialUsage.trialLimits.invoices}</b><button type="button" onClick={() => onOpenBilling('trial-cap')}>Plans</button></div>}
            {business?.subdomain && <a className="topbar-domain-link" href={`https://${business.subdomain}.trendscore.co.ke`} target="_blank" rel="noreferrer">{business.subdomain}.trendscore.co.ke</a>}
            <PwaControls />
            {user.teamRole === 'OWNER' && <ProductUpdates />}
            <NotificationCenter onOpenQuote={(id) => void openConversation(id)} onLiveNotification={(notification) => pushLiveToast(toastFromNotification(notification))} onLiveMessage={onLiveMessage} />
            {page !== 'editor' && <button type="button" className="button button-primary" onClick={startNewQuote}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
              New Quote
            </button>}
          </div>
        </header>

        {error && <div className="workspace-alert" role="alert"><span>{error}</span>{error.toLowerCase().includes('trial includes up to') && <button type="button" className="workspace-alert-action" onClick={() => onOpenBilling('trial-cap')}>View packages</button>}<button type="button" onClick={() => setError('')} aria-label="Dismiss">×</button></div>}

        {page === 'dashboard' && business && <CustomerDashboard user={user} business={business} quotes={quotes} customers={customers} chartRange={chartRange} chartData={chartData} onRangeChange={setChartRange} onNewQuote={startNewQuote} onViewQuotes={() => changePage('quotes')} onViewCustomers={() => changePage('contacts')} onViewServices={() => changePage('services')} onViewSettings={() => changePage('settings')} onOpenQuote={openQuote} onReviseQuote={reviseQuote} bookshopOpenCount={bookshopEnquiryCount} bookshopNewCount={bookshopNewCount} onViewBooklistRequests={() => changePage('booklist-requests')} />}

        {page === 'booklist-requests' && isBookshop && <div className="workspace-content"><BookshopEnquiriesPanel onCreateQuote={(enquiry) => { void startQuoteFromBookshopEnquiry(enquiry) }} onOpenInInbox={openEnquiryInInbox} /></div>}

        {page === 'scope-requests' && !isBookshop && <div className="workspace-content"><ScopeEnquiriesPanel scope={currentScope} onCreateQuote={(enquiry) => { void startQuoteFromScopeEnquiry(enquiry) }} onOpenInInbox={openEnquiryInInbox} /></div>}

        {page === 'marketplace' && (
          <section className="workspace-content marketplace-page">
            {marketplaceLoading ? <div className="workspace-loading">Loading your marketplace profile…</div> : marketplaceProfile ? (
              <>
                <div className="list-toolbar">
                  <div><h2>{marketplaceProfile.displayName || business?.name || 'Marketplace profile'}</h2><p>{marketplaceProfile.description || 'Your organisation profile for marketplace participation.'}</p></div>
                  <button type="button" className="button button-secondary" onClick={() => setMarketplaceSetupOpen(true)}>Edit profile</button>
                </div>
                <section className={`workspace-panel marketplace-profile-summary ${marketplaceProfile.role !== 'BUYER' ? 'supplier-profile-summary' : ''}`}>
                  <div className="marketplace-profile-status">
                    <span className={`status-badge marketplace-status status-${marketplaceProfile.verificationStatus.toLowerCase()}`}>{marketplaceProfile.verificationStatus.replaceAll('_', ' ')}</span>
                    <strong>{marketplaceProfile.role === 'BOTH' ? 'Buyer and supplier' : marketplaceProfile.role === 'BUYER' ? 'Buyer' : 'Supplier'}</strong>
                  </div>
                  {marketplaceProfile.role !== 'BUYER' && (
                    <div className="marketplace-verification-note" role="status">
                      <strong>{marketplaceProfile.verificationStatus === 'VERIFIED' ? 'Supplier profile verified' : marketplaceProfile.verificationStatus === 'REJECTED' ? 'Verification needs attention' : marketplaceProfile.verificationStatus === 'SUSPENDED' ? 'Supplier profile suspended' : 'Verification in progress'}</strong>
                      <span>{marketplaceProfile.verificationStatus === 'VERIFIED'
                        ? 'Your supplier profile is approved for marketplace participation.'
                        : marketplaceProfile.verificationStatus === 'REJECTED'
                          ? marketplaceProfile.rejectionReason || 'Please contact support for next steps.'
                          : marketplaceProfile.verificationStatus === 'SUSPENDED'
                            ? 'Marketplace access is currently paused. Contact support for details.'
                            : 'Your profile is pending verification. We’ll notify you when it has been reviewed.'}</span>
                    </div>
                  )}
                  {marketplaceProfile.serviceCategories.length > 0 && <div><h3>Service categories</h3><div className="marketplace-chip-list">{marketplaceProfile.serviceCategories.map((category) => <span className="marketplace-chip" key={category}>{category}</span>)}</div></div>}
                  {marketplaceProfile.coverageAreas.length > 0 && <div><h3>Coverage areas</h3><div className="marketplace-chip-list">{marketplaceProfile.coverageAreas.map((area) => <span className="marketplace-chip" key={area}>{area}</span>)}</div></div>}
                  {marketplaceProfile.role === 'BUYER' && <p className="marketplace-buyer-ready">Your buyer profile is active. You can now post RFQs.</p>}
                </section>
                {(marketplaceProfile.role === 'SUPPLIER' || marketplaceProfile.role === 'BOTH') && <CatalogueQrPanel verified={marketplaceProfile.verificationStatus === 'VERIFIED'} />}
                {(marketplaceProfile.role === 'SUPPLIER' || marketplaceProfile.role === 'BOTH') && <BooklistEnquiryQrPanel verified={marketplaceProfile.verificationStatus === 'VERIFIED'} />}
                {enterpriseSummary?.account && (
                  <section className={`workspace-panel enterprise-account-banner ${enterpriseSummary.active ? 'active' : 'inactive'}`} aria-label="Enterprise account">
                    <div className="enterprise-account-heading">
                      <div><h3>Enterprise procurement</h3><p>{enterpriseSummary.active ? 'Your organisation has priority marketplace support.' : 'This account is currently outside its active contract period.'}</p></div>
                      <span className={`status-badge ${enterpriseSummary.active ? 'status-verified' : 'status-suspended'}`}>{enterpriseSummary.active ? 'Active' : enterpriseSummary.account.status}</span>
                    </div>
                    <div className="enterprise-account-details">
                      <span>Account manager <strong>{enterpriseSummary.account.accountManager}</strong></span>
                      <a href={`mailto:${enterpriseSummary.account.accountManagerEmail}`}>{enterpriseSummary.account.accountManagerEmail}</a>
                      {enterpriseSummary.account.accountManagerPhone && <a href={`tel:${enterpriseSummary.account.accountManagerPhone}`}>{enterpriseSummary.account.accountManagerPhone}</a>}
                      <span>{enterpriseSummary.account.monthlyRFQLimit === 0
                        ? 'Unlimited RFQs'
                        : `${enterpriseSummary.rfqsRemaining ?? 0} of ${enterpriseSummary.account.monthlyRFQLimit} RFQs remaining this month`}</span>
                    </div>
                  </section>
                )}
                <div className="filter-row rfq-filter-row marketplace-section-tabs">
                  {(marketplaceProfile.role === 'BUYER' || marketplaceProfile.role === 'BOTH') && (
                    <button type="button" className={`quiet-button${marketplaceTab === 'rfqs' ? ' active' : ''}`} onClick={() => selectMarketplaceTab('rfqs')}>RFQs</button>
                  )}
                  {(marketplaceProfile.role === 'SUPPLIER' || marketplaceProfile.role === 'BOTH') && (
                    <button type="button" className={`quiet-button${marketplaceTab === 'applications' ? ' active' : ''}`} onClick={() => selectMarketplaceTab('applications')}>My applications</button>
                  )}
                  {(marketplaceProfile.role === 'SUPPLIER' || marketplaceProfile.role === 'BOTH') && (
                    <button type="button" className={`quiet-button${marketplaceTab === 'inbox' ? ' active' : ''}`} onClick={() => selectMarketplaceTab('inbox')}>RFQ invitations</button>
                  )}
                  {(marketplaceProfile.role === 'SUPPLIER' || marketplaceProfile.role === 'BOTH') && (
                    <button type="button" className={`quiet-button${marketplaceTab === 'listings' ? ' active' : ''}`} onClick={() => selectMarketplaceTab('listings')}>My listings</button>
                  )}
                  {(marketplaceProfile.role === 'BUYER' || marketplaceProfile.role === 'SUPPLIER' || marketplaceProfile.role === 'BOTH') && (
                    <button type="button" className={`quiet-button${marketplaceTab === 'purchase-orders' ? ' active' : ''}`} onClick={() => selectMarketplaceTab('purchase-orders')}>Purchase Orders</button>
                  )}
                </div>
                {marketplaceTab === 'rfqs' && (marketplaceProfile.role === 'BUYER' || marketplaceProfile.role === 'BOTH') && (
                  <RFQPanel canCreate defaultCurrency={business?.currency ?? 'KES'} onOpenPurchaseOrders={() => setMarketplaceTab('purchase-orders')} />
                )}
                {marketplaceTab === 'applications' && (marketplaceProfile.role === 'SUPPLIER' || marketplaceProfile.role === 'BOTH') && (
                  <SupplierApplications verified={marketplaceProfile.verificationStatus === 'VERIFIED'} onOpenInvitations={() => selectMarketplaceTab('inbox')} />
                )}
                {marketplaceTab === 'inbox' && (marketplaceProfile.role === 'SUPPLIER' || marketplaceProfile.role === 'BOTH') && <SupplierInbox supplierVerified={marketplaceProfile.verificationStatus === 'VERIFIED'} />}
                {marketplaceTab === 'listings' && (marketplaceProfile.role === 'SUPPLIER' || marketplaceProfile.role === 'BOTH') && (
                  <section className="supplier-listings-page">
                    <div className="list-toolbar">
                      <div><h2>My listings</h2><p>Manage the products and services shown on your public supplier profile.</p></div>
                      {(user.teamRole === 'OWNER' || user.teamRole === 'ADMIN') && (
                        <div className="supplier-listing-actions">
                          <button type="button" className="button button-secondary" onClick={() => openServiceForm(undefined, 'SERVICE', marketplaceProfile.verificationStatus === 'VERIFIED')}>Add a service</button>
                          <button type="button" className="button button-primary" onClick={() => openServiceForm(undefined, 'PRODUCT', marketplaceProfile.verificationStatus === 'VERIFIED')}>Add a product</button>
                        </div>
                      )}
                    </div>
                    {marketplaceProfile.verificationStatus !== 'VERIFIED' && (
                      <div className="marketplace-verification-note" role="status">
                        <strong>Your supplier profile must be verified before listings go public.</strong>
                        <span>You can prepare products and services now; they remain private until approval.</span>
                      </div>
                    )}
                    <section className="workspace-panel supplier-listings-panel">
                      {serviceItems.length ? (
                        <div className="table-scroll">
                          <table className="data-table">
                            <thead><tr><th>Item</th><th>Type</th><th>Category</th><th>Price</th><th>Visibility</th><th /></tr></thead>
                            <tbody>{serviceItems.map((item) => {
                              const published = item.marketplaceListed && marketplaceProfile.verificationStatus === 'VERIFIED'
                              return <tr key={item.id}>
                                <td><strong>{item.name}</strong><small>{item.description || 'No description'}</small></td>
                                <td>{item.kind === 'PRODUCT' ? 'Product' : 'Service'}</td>
                                <td>{item.category}</td>
                                <td>{formatMoney(item.defaultPrice, business?.currency ?? 'KES')} / {item.unit}</td>
                                <td><span className={`status-badge ${published ? 'status-verified' : 'status-pending'}`}>{published ? 'Published' : item.marketplaceListed ? 'Hidden until verified' : 'Private'}</span></td>
                                <td>{(user.teamRole === 'OWNER' || user.teamRole === 'ADMIN') && <button type="button" className="quiet-button" onClick={() => openServiceForm(item)}>Edit</button>}</td>
                              </tr>
                            })}</tbody>
                          </table>
                        </div>
                      ) : (
                        <div className="panel-empty">
                          <h3>No products or services yet</h3>
                          <p>Add items to your catalogue, then choose which ones to publish on your supplier profile.</p>
                        </div>
                      )}
                    </section>
                  </section>
                )}
                {marketplaceTab === 'purchase-orders' && <PurchaseOrdersPanel role={marketplaceProfile.role} />}
              </>
            ) : (
              <section className="workspace-panel marketplace-join-panel">
                <div>
                  <h2>Join the marketplace</h2>
                  <p>Find providers for work your business needs, offer your services, or do both.</p>
                </div>
                <button type="button" className="button button-primary" onClick={() => setMarketplaceSetupOpen(true)}>Join Marketplace</button>
              </section>
            )}
          </section>
        )}

        {page === 'conversation' && conversationQuote && <section className="workspace-content conversation-page"><div className="list-toolbar"><div><p className="workspace-eyebrow">Quote activity</p><h2>{conversationQuote.documentNumber}</h2><p>Messages stay attached to the quote and are shared with its customer.</p></div><div className="conversation-actions"><button className="button button-secondary" type="button" onClick={() => changePage('quotes')}>← All quotes</button>{conversationQuote.publicToken && <a className="button button-secondary" href={`/quote/${encodeURIComponent(conversationQuote.publicToken)}`} target="_blank" rel="noreferrer">Open customer view</a>}</div></div><QuoteChatter quoteId={conversationQuote.id} mode="business" readOnly={conversationQuote.status === 'EXPIRED'} /></section>}

        {page === 'quotes' && business && (
          <section className="workspace-content">
            <div className="list-toolbar"><div><p className="workspace-eyebrow">Documents</p><h2>All quotes</h2></div><button className="button button-primary" type="button" onClick={startNewQuote}>New quote</button></div>
            <div className="filter-row"><input className="input-control search-control" type="search" placeholder="Search by quote or customer" value={search} onChange={(event) => setSearch(event.target.value)} /><select className="input-control filter-control" value={quoteStatusFilter} onChange={(event) => setQuoteStatusFilter(event.target.value)}><option value="ALL">All statuses</option>{Object.entries(statusNames).map(([status, label]) => <option key={status} value={status}>{label}</option>)}</select></div>
            <section className="workspace-panel quote-list-panel"><QuoteTable quotes={filteredQuotes} currency={business.currency} onOpen={openQuote} onRevise={reviseQuote} onConvert={convertQuoteToInvoice} onViewInvoices={() => changePage('invoices')} convertingId={invoiceConvertingId} canConvert={user.teamRole === 'OWNER' || user.teamRole === 'ADMIN'} /><Pagination page={quotesPage} limit={quotesLimit} total={quotesTotal} onPageChange={setQuotesPage} />{quotes.length === 0 ? <div className="panel-empty"><h3>No quotes yet</h3><p>Create a quotation and send a public link to your customer.</p><button className="button button-primary" type="button" onClick={startNewQuote}>Create your first quote</button></div> : <EmptyRows hasQuotes={filteredQuotes.length > 0} label="No quotes match this search" />}</section>
          </section>
        )}

        {(page === 'contacts' || page === 'inbox') && <section className="workspace-content operations-desk-nav"><nav className="operations-desk-tabs" aria-label="Operations Desk sections"><button type="button" className={page === 'inbox' ? 'active' : ''} aria-current={page === 'inbox' ? 'page' : undefined} onClick={() => changePage('inbox')}>Inbox &amp; conversations</button><button type="button" className={page === 'contacts' ? 'active' : ''} aria-current={page === 'contacts' ? 'page' : undefined} onClick={() => changePage('contacts')}>People &amp; organisations</button></nav></section>}
        {page === 'contacts' && <ContactsModule user={user} roleFilter={contactsRoleFilter} onCustomersChanged={() => void loadCustomers()} />}
        {page === 'inbox' && <InboxModule user={user} onOpenQuote={(quoteId) => void openConversation(quoteId)} openEnquiryId={inboxEnquiryId} />}
        {page === 'services' && (
          <section className="workspace-content">
            <div className="list-toolbar"><div><p className="workspace-eyebrow">Catalogue & pricing</p><h2>{catalogueKindFilter === 'PRODUCT' ? 'Products' : catalogueKindFilter === 'SERVICE' ? 'Services' : 'Products & services'}</h2><p>Manage the items you sell and the prices customers see on quotes.</p></div><div className="catalogue-toolbar-actions"><label className="catalogue-view-control"><span>Inside this module</span><select className="input-control" value={catalogueKindFilter} onChange={(event) => changeCatalogueView(event.target.value as 'ALL' | 'PRODUCT' | 'SERVICE' | 'price-lists')}><option value="ALL">All products &amp; services</option><option value="PRODUCT">Products</option><option value="SERVICE">Services</option><option value="price-lists">Price lists</option></select></label><DataTransferPanel kind="catalogue" search={search} enabled={user.teamRole === 'OWNER' || user.teamRole === 'ADMIN'} onImported={() => { setSearch(''); void loadWorkspace().then(() => pushLiveToast({ id: `catalogue-import-${Date.now()}`, title: 'Catalogue imported', body: 'New items are now listed under Products & services.', kind: 'notification' })).catch((requestError) => setError(requestError instanceof Error ? requestError.message : 'Unable to refresh the catalogue.')) }} /><button className="button button-primary" type="button" onClick={() => openServiceForm(undefined, catalogueKindFilter === 'PRODUCT' ? 'PRODUCT' : 'SERVICE')}>Add {catalogueKindFilter === 'PRODUCT' ? 'product' : catalogueKindFilter === 'SERVICE' ? 'service' : 'item'}</button></div></div>
            <div className="filter-row"><input className="input-control search-control" type="search" placeholder="Search name or category" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
            <section className="workspace-panel quote-list-panel">
              {filteredServiceItems.length > 0 ? <div className="table-scroll"><table className="data-table"><thead><tr><th>Name</th><th>Category</th><th>Type</th><th>Unit</th><th>Default price</th><th>Stock</th><th /></tr></thead><tbody>{filteredServiceItems.map((item) => { const lowStock = item.trackStock && item.stockQty !== null && item.reorderLevel !== null && item.stockQty <= item.reorderLevel; return <tr key={item.id}><td><div className="catalogue-item-cell">{item.imageUrl ? <img src={item.imageUrl} alt="" className="catalogue-thumb" loading="lazy" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }} /> : <span className="catalogue-thumb catalogue-thumb-placeholder" aria-hidden="true" />}<div><strong>{item.name}</strong><div className="catalogue-meta">{item.subcategory && <span className="status-badge">{item.subcategory}</span>}{item.gradeLevel && <span className="status-badge status-pending">{item.gradeLevel}</span>}{item.sku && <span className="catalogue-code">SKU: {item.sku}</span>}{item.isbn && <span className="catalogue-code">ISBN: {item.isbn}</span>}{item.barcode && <span className="catalogue-code">Barcode: {item.barcode}</span>}</div><small>{item.description || (item.isStarter ? 'Starter item · add your own description' : 'No description')}</small></div></div></td><td>{item.category}</td><td>{item.kind === 'PRODUCT' ? 'Product' : 'Service'}</td><td>{item.unit}</td><td>{formatMoney(item.defaultPrice, business?.currency ?? 'KES')}{item.defaultPrice === 0 && <small>Set your rate</small>}</td><td>{item.kind !== 'PRODUCT' ? '—' : !item.trackStock ? 'Not tracked' : item.stockQty === null ? 'No count' : <span className={`status-badge ${lowStock ? 'status-pending' : ''}`}>{item.stockQty}{lowStock ? ' · Low' : ''}</span>}</td><td><div className="table-action-group">{(user.teamRole === 'OWNER' || user.teamRole === 'ADMIN') && <button className="quiet-button" type="button" onClick={() => openServiceForm(item)}>Edit</button>}{(user.teamRole === 'OWNER' || user.teamRole === 'ADMIN') && <button className="quiet-button danger-button" type="button" onClick={() => void archiveServiceItem(item)}>Archive</button>}</div></td></tr>})}</tbody></table></div> : <div className="panel-empty"><h3>{search ? 'No items match this search' : catalogueKindCount ? 'No items match this search' : catalogueKindFilter === 'PRODUCT' ? 'No products yet' : catalogueKindFilter === 'SERVICE' ? 'No services yet' : 'Your starter price book is ready'}</h3><p>{search ? 'Try another name, category, SKU, or barcode.' : catalogueKindCount ? 'Try another search or switch the catalogue view.' : 'Add your own items here. You can set prices, stock details, SKUs, and product variants.'}</p><button className="button button-primary" type="button" onClick={() => openServiceForm(undefined, catalogueKindFilter === 'PRODUCT' ? 'PRODUCT' : 'SERVICE')}>Add {catalogueKindFilter === 'PRODUCT' ? 'product' : catalogueKindFilter === 'SERVICE' ? 'service' : 'item'}</button></div>}
            </section>
            {catalogueKindFilter !== 'PRODUCT' && <section className="workspace-panel"><div className="panel-heading"><div><h2>Quote templates</h2><p>Start with a workflow that fits the work, then edit every line.</p></div></div><div className="template-card-grid">{quoteTemplates.map((template) => <article className="template-card" key={template.id}><span className="template-workflow">{template.workflow.replaceAll('_', ' ').toLowerCase()}</span><h3>{template.name}</h3><p>{template.description}</p><small>{template.lineItems.length} starter line{template.lineItems.length === 1 ? '' : 's'} · {template.isStarter ? 'Business starter' : 'Your template'}</small></article>)}</div></section>}
          </section>
        )}

        {page === 'settings' && (
          <section className="workspace-content settings-content">
            <nav className="workspace-breadcrumb" aria-label="Breadcrumb"><span>Workspace</span><span aria-hidden="true">›</span><strong>Settings</strong></nav>
            <div className="settings-layout">
              <nav className="settings-group-nav" aria-label="Settings groups">
                {([
                  ['business', 'Business profile', 'Details and quote defaults'],
                  ['documents', 'Documents & branding', 'Logo and document design'],
                  ['communications', 'Customer channels', 'Email and WhatsApp'],
                  ['payments', 'Payments', 'Customer M-Pesa collection'],
                  ['plan', 'Plan & billing', 'Subscription and usage'],
                  ['data', 'Data & privacy', 'Workspace data export'],
                  ['about', 'About iQuote', 'App information'],
                ] as const).filter(([key]) => (key !== 'payments' || user.teamRole === 'OWNER') && (key !== 'data' || user.teamRole !== 'MEMBER') && (key !== 'documents' || user.teamRole === 'OWNER' || user.teamRole === 'ADMIN')).map(([key, label, description]) => <button type="button" key={key} className={settingsGroup === key ? 'active' : ''} aria-current={settingsGroup === key ? 'page' : undefined} onClick={() => { if (settingsGroup === 'documents' && documentDesignDirty && !window.confirm('You have unsaved document design changes. Leave this section and discard them?')) return; setSettingsGroup(key) }}><strong>{label}</strong><small>{description}</small></button>)}
              </nav>
              <div className="settings-panels">
            {settingsGroup === 'documents' && (user.teamRole === 'OWNER' || user.teamRole === 'ADMIN') && <DocumentDesignSettings logoUrl={business?.logoUrl ?? null} name={business?.name ?? 'Business'} onDirtyChange={setDocumentDesignDirty} fallbackTerms={business?.terms ?? ''} onTermsSaved={(terms) => { setBusiness((current) => current ? { ...current, terms: terms || null } : current); setBusinessForm((current) => ({ ...current, terms })) }} />}
            {settingsGroup === 'plan' && <>
            <section className="workspace-panel settings-form subscription-settings-card"><div className="settings-section"><h3>Subscription &amp; packages</h3><p>Review your current plan, trial allowance, and monthly package prices.</p><div className="subscription-settings-summary"><strong>{trialUsage?.plan ?? 'Loading plan…'}</strong><span>{trialUsage?.status === 'TRIALING' && trialUsage.trialEndsAt ? `Trial ends ${new Date(trialUsage.trialEndsAt).toLocaleDateString('en-KE', { dateStyle: 'medium' })}` : trialUsage?.status ?? 'Subscription details unavailable'}</span>{trialUsage?.trialUsage && trialUsage.trialLimits && <small>Trial usage: {trialUsage.trialUsage.quotes}/{trialUsage.trialLimits.quotes} quotes · {trialUsage.trialUsage.invoices}/{trialUsage.trialLimits.invoices} invoices</small>}<button type="button" className="button button-primary" onClick={() => onOpenBilling('manage')}>View packages &amp; pay</button></div></div></section>
            </>}
            {settingsGroup === 'business' && <>
            <form className="workspace-panel settings-form" onSubmit={(event) => void handleBusinessSave(event)}>
              <div className="settings-section"><h3>Business profile</h3><p>Contact details and quote numbering</p><div className="settings-grid">
                <label>Business name<input className="input-control" required value={businessForm.name} onChange={(event) => setBusinessForm((current) => ({ ...current, name: event.target.value }))} /></label>
                <label>Business email<input className="input-control" type="email" value={businessForm.email ?? ''} onChange={(event) => setBusinessForm((current) => ({ ...current, email: event.target.value }))} /></label>
                <label>Phone<input className="input-control" value={businessForm.phone ?? ''} onChange={(event) => setBusinessForm((current) => ({ ...current, phone: event.target.value }))} /></label>
                <label>Website<input className="input-control" type="url" value={businessForm.website ?? ''} onChange={(event) => setBusinessForm((current) => ({ ...current, website: event.target.value }))} placeholder="https://yourbusiness.com" /></label>
                <label>Country<input className="input-control" value={businessForm.country ?? ''} onChange={(event) => setBusinessForm((current) => ({ ...current, country: event.target.value }))} /></label>
                <label>Business type<select className="input-control" value={businessForm.businessType ?? ''} onChange={(event) => setBusinessForm((current) => ({ ...current, businessType: event.target.value }))}><option value="">General service business</option>{industryTypeOptions.map((option) => <option key={option.slug} value={option.name}>{option.name}</option>)}</select></label>
                <label>Customer request form<select className="input-control" value={businessForm.requestScope ?? ''} onChange={(event) => setBusinessForm((current) => ({ ...current, requestScope: event.target.value }))}><option value="">Match my business type automatically</option>{SCOPE_META.map((scope) => <option key={scope.slug} value={scope.slug}>{scope.label} — {scope.requestNoun}</option>)}</select><small className="settings-field-hint">What customers fill in when they ask you for a quote.</small></label>
                <label>Currency<input className="input-control" maxLength={3} required value={businessForm.currency} onChange={(event) => setBusinessForm((current) => ({ ...current, currency: event.target.value.toUpperCase() }))} /></label>
                <label>Default tax rate (%)<input className="input-control" type="number" min="0" max="100" step="0.01" value={businessForm.defaultTaxRate ?? ''} onChange={(event) => setBusinessForm((current) => ({ ...current, defaultTaxRate: event.target.value }))} /></label>
                <label>Quote prefix<input className="input-control" maxLength={8} value={businessForm.quotePrefix ?? 'QT'} onChange={(event) => setBusinessForm((current) => ({ ...current, quotePrefix: event.target.value.toUpperCase() }))} /></label>
              </div></div>
              <div className="settings-section">
                <h3>Logo</h3>
                <p>Upload your business logo — it appears on every quote document.</p>
                <LogoUpload
                  logoUrl={businessForm.logoUrl ?? null}
                  onUploaded={(url) => {
                    setBusinessForm((current) => ({ ...current, logoUrl: url }))
                    setBusiness((current) => current ? { ...current, logoUrl: url } : current)
                    setSaveState('Logo uploaded')
                  }}
                  onRemoved={() => {
                    setBusinessForm((current) => ({ ...current, logoUrl: '' }))
                    setBusiness((current) => current ? { ...current, logoUrl: null } : current)
                    setSaveState('Logo removed')
                  }}
                />
              </div>
              <div className="settings-section"><h3>Quote details</h3><p>Shown on customer facing documents</p><div className="settings-grid"><label className="span-two">Payment instructions<textarea className="input-control" rows={3} value={businessForm.paymentInstructions ?? ''} onChange={(event) => setBusinessForm((current) => ({ ...current, paymentInstructions: event.target.value }))} placeholder="Bank, account, or payment details" /></label><p className="field-hint span-two">Default terms and conditions are now edited in <button className="link-button" type="button" onClick={() => setSettingsGroup('documents')}>Documents</button>. New quotations start from them.</p></div></div>
              <div className="settings-footer"><span className="save-feedback">{saveState}</span><button className="button button-primary" type="submit" disabled={businessSaving}>{businessSaving ? 'Saving…' : 'Save settings'}</button></div>
            </form>
            </>}
            {settingsGroup === 'communications' && <>
            <form className="workspace-panel settings-form email-settings-panel" onSubmit={handleEmailSettingsSubmit}>
              <div className="settings-section"><h3>Email &amp; sending domain</h3><p>Choose the iQuote managed sender or connect your own Resend account and domain.</p>
                <div className="email-provider-options"><label className={`email-provider-option ${emailSettingsForm.provider === 'PLATFORM' ? 'selected' : ''}`}><input type="radio" name="emailProvider" checked={emailSettingsForm.provider === 'PLATFORM'} onChange={() => setEmailSettingsForm((current) => ({ ...current, provider: 'PLATFORM' }))} /><span><strong>iQuote managed sender</strong><small>{emailSettings?.platformSenderAvailable ? 'Available with your workspace' : 'Platform email is not configured yet'} · no domain setup</small></span></label><label className={`email-provider-option ${emailSettingsForm.provider === 'CUSTOM' ? 'selected' : ''}`}><input type="radio" name="emailProvider" checked={emailSettingsForm.provider === 'CUSTOM'} onChange={() => setEmailSettingsForm((current) => ({ ...current, provider: 'CUSTOM' }))} /><span><strong>Use my Resend account</strong><small>Your API key and verified sender domain belong to this workspace</small></span></label></div>
                {emailSettingsForm.provider === 'CUSTOM' && <div className="settings-grid email-settings-fields"><label>Sender name<input className="input-control" value={emailSettingsForm.senderName} onChange={(event) => setEmailSettingsForm((current) => ({ ...current, senderName: event.target.value }))} placeholder={business?.name || 'Your business'} /></label><label>Sender email<input className="input-control" type="email" value={emailSettingsForm.senderEmail} onChange={(event) => setEmailSettingsForm((current) => ({ ...current, senderEmail: event.target.value }))} placeholder="quotes@yourdomain.com" /></label><label className="span-two">Resend API key<input className="input-control" type="password" autoComplete="new-password" value={emailSettingsForm.apiKey} onChange={(event) => setEmailSettingsForm((current) => ({ ...current, apiKey: event.target.value }))} placeholder={emailSettings?.apiKeySet ? 'Key saved · enter a new key to replace' : 're_…'} /></label><label className="span-two">Custom sending domain<input className="input-control" value={emailSettingsForm.customDomain} onChange={(event) => setEmailSettingsForm((current) => ({ ...current, customDomain: event.target.value.toLowerCase() }))} placeholder="yourdomain.com" /><small className="field-hint">Optional. Must match the sender email domain. Resend will provide DNS records for verification.</small></label></div>}
                <div className="email-settings-status"><span className={`domain-status status-${(emailSettings?.domainStatus ?? 'not_configured').toLowerCase()}`}>Domain: {(emailSettings?.domainStatus ?? 'NOT_CONFIGURED').toLowerCase().replaceAll('_', ' ')}</span><span>{emailSettings?.apiKeySet ? 'Resend API key saved securely' : 'No tenant API key saved'}</span><span>{emailSettings?.encryptionReady ? 'Encrypted storage ready' : 'Tenant key encryption needs platform setup'}</span></div>
                {emailSettingsMessage && <p className="save-feedback" role="status">{emailSettingsMessage}</p>}
                {emailSettings?.domainRecords && <div className="dns-records"><h4>DNS records from Resend</h4><pre>{JSON.stringify(emailSettings.domainRecords, null, 2)}</pre></div>}
                <div className="settings-footer email-settings-footer"><button className="button button-secondary" type="button" onClick={() => void setupEmailDomain()} disabled={emailSettingsSaving || emailSettingsForm.provider !== 'CUSTOM' || !emailSettingsForm.customDomain}>Set up domain</button><button className="button button-secondary" type="button" onClick={() => void checkEmailDomain()} disabled={emailSettingsSaving || !emailSettings?.customDomain}>Check status</button><button className="button button-primary" type="submit" disabled={emailSettingsSaving}>{emailSettingsSaving ? 'Saving…' : 'Save email settings'}</button></div>
              </div>
            </form>
            <section className="workspace-panel settings-form whatsapp-settings-panel"><div className="settings-section"><h3>Connect {business?.name || 'this shop'}’s WhatsApp</h3><p>Each shop connects its own WhatsApp number here. Scan the QR code with that shop’s phone; quote links will then be sent from that number. The connection is saved securely for this shop only.</p>
              <div className="email-settings-status"><span>Status: {(whatsAppSettings?.status ?? 'DISCONNECTED').toLowerCase()}</span>{whatsAppSettings?.phoneNumber && <span>Connected number: +{whatsAppSettings.phoneNumber}</span>}<span>{whatsAppSettings?.encryptionReady ? 'Encrypted session storage ready' : 'Server encryption needs setup'}</span></div>
              {whatsAppSettings?.lastError && <p className="form-error" role="status">{whatsAppSettings.lastError}</p>}
              {whatsAppSettings?.status === 'CONNECTING' && !whatsAppSettings.qrImage && <p className="save-feedback" role="status">Preparing a secure QR code…</p>}
              {whatsAppSettings?.status === 'CONNECTING' && whatsAppSettings.qrImage && <p className="save-feedback" role="status">Waiting for the scan. If you already scanned, this will switch to “connected” within a few seconds.</p>}
              {whatsAppSettings?.status === 'RECONNECTING' && <p className="save-feedback" role="status">Reconnecting to WhatsApp… messages will flow again automatically.</p>}
              {whatsAppSettings?.qrImage && <div className="whatsapp-qr-pair"><img src={whatsAppSettings.qrImage} alt="WhatsApp device linking QR code" /><p>Using the number for <strong>{business?.name || 'this shop'}</strong>, open WhatsApp → <strong>Linked devices</strong> → <strong>Link a device</strong>, then scan this code. It expires quickly and refreshes automatically.</p></div>}
              {(user.teamRole === 'OWNER' || user.teamRole === 'ADMIN') && whatsAppSettings?.status === 'CONNECTED' && <label className="checkbox-field-label whatsapp-assistant-toggle"><input type="checkbox" checked={whatsAppSettings.assistantEnabled} disabled={whatsAppBusy} onChange={(event) => void setWhatsAppAssistantEnabled(event.target.checked)} /><span><strong>Suggest WhatsApp replies with AI</strong><small>AI can read supported photos and documents and draft a response in Operations Desk. A shop owner or admin must review and send every reply; customers never receive an automatic AI reply.</small></span></label>}
              {whatsAppMessage && <p className="save-feedback" role="status">{whatsAppMessage}</p>}
              {(user.teamRole === 'OWNER' || user.teamRole === 'ADMIN') && <div className="settings-footer"><span className="save-feedback" />{whatsAppSettings?.status === 'CONNECTED' ? <button className="button button-secondary" type="button" onClick={() => void disconnectWhatsApp()} disabled={whatsAppBusy}>Disconnect this shop’s WhatsApp</button> : <button className="button button-primary" type="button" onClick={() => void connectWhatsApp()} disabled={whatsAppBusy || !whatsAppSettings?.encryptionReady || whatsAppSettings?.status === 'CONNECTING'}>{whatsAppBusy ? 'Starting…' : whatsAppSettings?.status === 'CONNECTING' ? 'Waiting for scan…' : 'Connect this shop’s WhatsApp'}</button>}</div>}
            </div></section>
            </>}
            {settingsGroup === 'payments' && user.teamRole === 'OWNER' && <>
            {user.teamRole === 'OWNER' && <form className="workspace-panel settings-form" onSubmit={(event) => void savePaymentSettings(event)}>
              <div className="settings-section"><h3>Customer M-Pesa payments</h3><p>Send an STK Push from your NCBA enabled Till or Paybill to collect an invoice balance. Your merchant credentials remain encrypted in this workspace.</p>
                <div className="settings-grid">
                  <label>Merchant account<select className="input-control" value={paymentSettingsForm.merchantType} onChange={(event) => setPaymentSettingsForm((current) => ({ ...current, merchantType: event.target.value as 'TILL' | 'PAYBILL' }))}><option value="TILL">NCBA Till</option><option value="PAYBILL">NCBA Paybill</option></select></label>
                  {paymentSettingsForm.merchantType === 'TILL' ? <label>Till number<input className="input-control" required value={paymentSettingsForm.tillNumber} onChange={(event) => setPaymentSettingsForm((current) => ({ ...current, tillNumber: event.target.value }))} /></label> : <label>Paybill number<input className="input-control" required value={paymentSettingsForm.paybillNumber} onChange={(event) => setPaymentSettingsForm((current) => ({ ...current, paybillNumber: event.target.value }))} /></label>}
                  <label>NCBA STK username<input className="input-control" type="password" autoComplete="new-password" value={paymentSettingsForm.stkUsername} onChange={(event) => setPaymentSettingsForm((current) => ({ ...current, stkUsername: event.target.value }))} placeholder={paymentSettings?.stkCredentialsSet ? 'Saved · enter to replace' : 'Provided by NCBA'} /></label>
                  <label>NCBA STK secret<input className="input-control" type="password" autoComplete="new-password" value={paymentSettingsForm.stkSecret} onChange={(event) => setPaymentSettingsForm((current) => ({ ...current, stkSecret: event.target.value }))} placeholder={paymentSettings?.stkCredentialsSet ? 'Saved · enter to replace' : 'Provided by NCBA'} /></label>
                  <label className="span-two"><span><input type="checkbox" checked={paymentSettingsForm.enabled} onChange={(event) => setPaymentSettingsForm((current) => ({ ...current, enabled: event.target.checked }))} /> Enable customer STK Push</span></label>
                </div>
                <details className="payment-callback-details"><summary>Optional: NCBA payment notification credentials</summary><p>Use these if NCBA has activated Paybill push notifications for your merchant. Transaction status checks are also available.</p><div className="settings-grid"><label>Callback username<input className="input-control" type="password" autoComplete="new-password" value={paymentSettingsForm.notificationUsername} onChange={(event) => setPaymentSettingsForm((current) => ({ ...current, notificationUsername: event.target.value }))} placeholder={paymentSettings?.notificationCredentialsSet ? 'Saved · enter to replace' : 'Provided by NCBA'} /></label><label>Callback password<input className="input-control" type="password" autoComplete="new-password" value={paymentSettingsForm.notificationPassword} onChange={(event) => setPaymentSettingsForm((current) => ({ ...current, notificationPassword: event.target.value }))} placeholder={paymentSettings?.notificationCredentialsSet ? 'Saved · enter to replace' : 'Provided by NCBA'} /></label><label className="span-two">Callback secret key<input className="input-control" type="password" autoComplete="new-password" value={paymentSettingsForm.notificationSecret} onChange={(event) => setPaymentSettingsForm((current) => ({ ...current, notificationSecret: event.target.value }))} placeholder={paymentSettings?.notificationCredentialsSet ? 'Saved · enter to replace' : 'Provided by NCBA'} /></label><small className="field-hint span-two">Give NCBA this callback URL: {window.location.origin}/api/webhooks/ncba/customer-payment</small></div></details>
                <div className="email-settings-status"><span>{paymentSettings?.stkCredentialsSet ? 'STK credentials saved' : 'STK credentials not configured'}</span><span>{paymentSettings?.notificationCredentialsSet ? 'Push callback configured' : 'Status-query fallback'}</span><span>{paymentSettings?.encryptionReady ? 'Encrypted storage ready' : 'Platform encryption key required'}</span></div>
                {paymentSettingsMessage && <p className="save-feedback" role="status">{paymentSettingsMessage}</p>}
                <div className="settings-footer"><span className="save-feedback" /> <button className="button button-primary" type="submit" disabled={paymentSettingsSaving || !paymentSettings?.encryptionReady}>{paymentSettingsSaving ? 'Saving…' : 'Save M-Pesa settings'}</button></div>
              </div>
            </form>}
            </>}
            {settingsGroup === 'data' && user.teamRole !== 'MEMBER' && <>
            {user.teamRole !== 'MEMBER' && <section className="workspace-panel settings-form"><div className="settings-section"><h3>Workspace data</h3><p>Download a versioned JSON snapshot of core workspace records, including customers, quotes, jobs, invoices, payments, catalogue items, templates, and selected settings. This file is for reference and backup; it cannot currently be restored and does not include suppliers, price lists, product variants, restocking, procurement, or message histories. Use each module’s CSV export for operational spreadsheets.</p><a className="button button-secondary" href="/api/export/workspace.json">Download workspace JSON snapshot</a></div></section>}
            </>}
            {settingsGroup === 'about' && <>
            <section className="workspace-panel settings-form app-info-panel"><div className="settings-section"><h3>App</h3><div className="app-info-card"><div className="app-info-main"><span className="app-info-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="2" width="14" height="20" rx="2" ry="2" /><line x1="12" y1="18" x2="12.01" y2="18" /></svg></span><div className="app-info-text"><strong>We're on Google Play</strong><span>iQuote app</span></div></div><span className="app-info-badge">Coming soon</span></div><div className="app-info-note"><p>Get iQuote on your Android device once we launch on Google Play.</p><img src={googlePlayBadge} alt="Get it on Google Play" className="app-info-logo" /></div></div></section>
            </>}
              </div>
            </div>
          </section>
        )}

        {page === 'jobs' && business && <JobsPanel business={business} customers={customers} currency={business.currency} canManageJobs={user.teamRole === 'OWNER' || user.teamRole === 'ADMIN'} onInvoiceCreated={() => { setPage('invoices'); void apiRequest<TrialUsage>('/api/billing/status').then(setTrialUsage).catch(() => undefined) }} onNavigate={(p) => changePage(p as Page)} />}

        {(page === 'profit-loss' || page === 'expenses' || page === 'chart-of-accounts') && <FinancePanel view={page} onNavigate={(p) => changePage(p as Page)} />}

        {page === 'invoices' && business && <InvoicesPanel business={business} customers={customers} currency={business.currency} canManageFinancials={user.teamRole !== 'MEMBER'} onOpenQuotes={openApprovedQuotes} />}

        {page === 'delivery-notes' && <section className="workspace-content sales-document-page"><div className="list-toolbar"><div><p className="workspace-eyebrow">Sales documents</p><h2>Delivery notes</h2><p>Record and share what has been delivered to a customer.</p></div></div><div className="workspace-panel sales-document-empty"><span className="sales-document-icon">⇢</span><h3>Delivery notes are not set up yet</h3><p>Jobs can track work progress today. A dedicated delivery note flow that creates, numbers, and shares customer delivery records still needs to be built.</p><button className="button button-secondary" type="button" onClick={() => changePage('jobs')}>Open jobs</button></div></section>}

        {page === 'receipts' && business && <ReceiptsPanel business={business} canManageFinancials={user.teamRole !== 'MEMBER'} onOpenInvoices={() => changePage('invoices')} />}

        {page === 'reports' && business && <ReportsPanel onNavigate={(p) => changePage(p as Page)} />}

        {page === 'team' && business && <TeamPanel business={business} />}

        {page === 'suppliers' && business && <SuppliersPanel business={business} canManageTransfer={user.teamRole === 'OWNER' || user.teamRole === 'ADMIN'} />}

        {page === 'procurement' && modules.includes('procurement') && business && <ProcurementPanel user={user} currency={business.currency} />}
        {page === 'price-lists' && <><section className="workspace-content catalogue-price-list-header"><div className="list-toolbar"><div><p className="workspace-eyebrow">Catalogue & pricing</p><h2>Price lists</h2><p>Set reusable customer or channel discounts for your quote items.</p></div><label className="catalogue-view-control"><span>Inside this module</span><select className="input-control" value="price-lists" onChange={(event) => changeCatalogueView(event.target.value as 'ALL' | 'PRODUCT' | 'SERVICE' | 'price-lists')}><option value="ALL">All products &amp; services</option><option value="PRODUCT">Products</option><option value="SERVICE">Services</option><option value="price-lists">Price lists</option></select></label></div></section><PriceListsPanel currency={business?.currency ?? 'KES'} enabled={growthFeaturesEnabled} /> </>}
        {page === 'restocking' && <RestockingPanel currency={business?.currency ?? 'KES'} enabled={growthFeaturesEnabled} />}

        {page === 'editor' && editor && business && (
          <section className="editor-content">
            <div className="editor-toolbar"><button className="link-button" type="button" onClick={() => changePage('quotes')}>← All quotes</button><div className="editor-toolbar-actions"><span className="save-feedback" role="status">{editorReadOnly ? 'Read only · sent quote' : saveState || (editorDirty ? 'Unsaved changes' : 'Draft')}</span>{editorReadOnly ? <><button className="button button-primary" type="button" onClick={editFromPreview}>Edit this quote</button><button className="button button-secondary" type="button" onClick={() => { const current = quotes.find((item) => item.id === editorQuoteId); if (current) void reviseQuote(current) }}>Revise</button></> : <><button className="button button-secondary" type="button" onClick={() => { setTemplateName(''); setTemplateDescription(''); setTemplateModal(true) }}>Save as template</button><button className="button button-secondary mobile-preview-toggle" type="button" onClick={() => setShowMobilePreview(true)}>Preview</button>{editorQuoteId && !editorReadOnly && <button className="button button-secondary" type="button" onClick={() => void deleteDraft()}>Delete draft</button>}<QuotePdfDownloadLink className="button button-secondary" quoteId={editorQuoteId ?? undefined} useServer={!editorDirty} quote={documentFromDraft(editor, editorNumber, business, customers.find((customer) => customer.id === editor.customerId))} /><button className="button button-secondary" type="button" onClick={() => window.print()}>Print</button>{editorQuoteId && <button className="button button-primary" type="button" onClick={openSendModal} disabled={!editor.customerId}>{editorRevisionSource ? 'Send updated quote' : 'Send quote'}</button>}{!editorRevisionSource && <button className="button button-secondary" type="button" onClick={() => void shareQuote()} disabled={!editor.customerId}>Create share link</button>}</>}</div></div>
            {editorRevisionSource && <div className="workspace-alert" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}><span><strong>Updated quotation · Version {editorRevisionSource.version}</strong><br />Based on {editorRevisionSource.documentNumber}. {(() => { const changes = quoteRevisionChanges(editorRevisionSource.lines, editor.lines); return `${changes.added} added · ${changes.removed} removed · ${changes.changed} changed · ${formatMoney(editorRevisionSource.total, editorRevisionSource.lines.length ? business.currency : business.currency)} → ${formatMoney(quoteTotals(editor.lines).total, business.currency)}.` })()} Saving does not notify the customer; use “Send updated quote” to email the update.</span>{editorRevisionSource.publicToken && <a href={`/quote/${encodeURIComponent(editorRevisionSource.publicToken)}`} target="_blank" rel="noreferrer">View current customer copy</a>}</div>}
            {sharedUrl && <div className="share-callout"><div><strong>Quote link is ready</strong><span>{sharedUrl}</span></div><div className="share-actions"><button className="button button-secondary" type="button" onClick={() => { void navigator.clipboard.writeText(sharedUrl).then(() => setCopied(true)).catch(() => setError('Copy the quote link from the address shown.')) }}>{copied ? 'Copied' : 'Copy link'}</button><button className="button button-secondary" type="button" onClick={openSendModal}>Send on WhatsApp</button><button className="quiet-button danger-button" type="button" onClick={() => void revokeQuoteLink()} disabled={revoking}>{revoking ? 'Revoking…' : 'Revoke link'}</button></div></div>}
            {sendMessage && <div className={sendStatus === 'success' ? 'workspace-alert workspace-alert-success' : 'workspace-alert'} role="status"><span>{sendMessage}</span><button type="button" onClick={() => { setSendMessage(''); setSendStatus(null) }} aria-label="Dismiss">×</button></div>}
            {deliveries.length > 0 && (
              <section className="workspace-panel delivery-panel">
                <div className="panel-heading"><div><h2>Email delivery status</h2><p>Track when your quote email was sent, delivered, or bounced.</p></div>{deliveries.some((d) => d.status === 'PENDING' || d.status === 'SENT') && <button className="button button-secondary" type="button" onClick={() => void resendQuoteEmail()} disabled={sending}>Resend</button>}</div>
                <div className="table-scroll"><table className="data-table"><thead><tr><th>Recipient</th><th>Status</th><th>Sent</th><th>Delivered</th><th>Error</th></tr></thead><tbody>{deliveries.map((d) => <tr key={d.id}><td>{d.recipientEmail}</td><td><span className={`status-badge status-${d.status.toLowerCase()}`}>{d.status}</span></td><td>{d.sentAt ? new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(d.sentAt)) : '—'}</td><td>{d.deliveredAt ? new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(d.deliveredAt)) : '—'}</td><td>{d.errorMessage || '—'}</td></tr>)}</tbody></table></div>
              </section>
            )}
            {whatsAppDeliveries.length > 0 && (
              <section className="workspace-panel delivery-panel">
                <div className="panel-heading"><div><h2>WhatsApp delivery status</h2><p>Quote links sent over WhatsApp. Resend from the Send quote dialog.</p></div></div>
                <div className="table-scroll"><table className="data-table"><thead><tr><th>Recipient</th><th>Status</th><th>Sent</th><th>Error</th></tr></thead><tbody>{whatsAppDeliveries.map((d) => <tr key={d.id}><td>+{d.recipientPhone}</td><td><span className={`status-badge status-${d.status.toLowerCase()}`}>{d.status}</span></td><td>{d.sentAt ? new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(d.sentAt)) : '—'}</td><td>{d.errorMessage || '—'}</td></tr>)}</tbody></table></div>
              </section>
            )}
            {editorQuoteId && quotes.find((quote) => quote.id === editorQuoteId)?.status !== 'DRAFT' && <QuoteChatter quoteId={editorQuoteId} mode="business" readOnly={quotes.find((quote) => quote.id === editorQuoteId)?.status === 'EXPIRED'} />}
            <details className="quote-business-accordion">
              <summary>Business address and contact details, title, summary, and logo</summary>
              <div className="quote-business-details">
                {business.logoUrl && <img src={assetUrl(business.logoUrl) ?? undefined} alt="Business logo" />}
                <div><strong>{business.name || 'Business name not set'}</strong><span>{[business.email, business.phone, business.country, business.website].filter(Boolean).join(' · ') || 'Add your business address and contact details in Settings.'}</span></div>
                {business.paymentInstructions && <p><strong>Payment details</strong><span>{business.paymentInstructions}</span></p>}
                <button className="quiet-button" type="button" onClick={() => changePage('settings')}>Edit business details</button>
              </div>
            </details>
            <div className="editor-layout quote-composer-layout">
              <div className="editor-fields quote-composer-sheet">
                <div className="quote-composer-heading"><div className="quote-composer-heading-brand">{business.logoUrl ? <img src={assetUrl(business.logoUrl) ?? undefined} alt="" /> : <span className="quote-composer-logo-fallback">{business.name.slice(0, 1).toUpperCase() || 'iQ'}</span>}<div><p className="workspace-eyebrow">Quotation</p><h2>{editorNumber}</h2><span>Prepare a clear offer, then share it with your customer.</span></div></div><span className={statusClass(editorQuoteId ? quotes.find((quote) => quote.id === editorQuoteId)?.status ?? 'DRAFT' : 'DRAFT')}>{editorQuoteId ? statusNames[quotes.find((quote) => quote.id === editorQuoteId)?.status ?? 'DRAFT'] : 'Draft'}</span></div>
                <section className="workspace-panel editor-section">
                  <div className="panel-heading">
                    <div>
                      <h2>Quote details</h2>
                      <p>{editorNumber}</p>
                    </div>
                    <span className={statusClass(editorQuoteId ? quotes.find((quote) => quote.id === editorQuoteId)?.status ?? 'DRAFT' : 'DRAFT')}>
                      {editorQuoteId ? statusNames[quotes.find((quote) => quote.id === editorQuoteId)?.status ?? 'DRAFT'] : 'Draft'}
                    </span>
                  </div>
                  <label className="field-label">
                    Customer
                    {editorReadOnly ? <span className="readonly-value">{customers.find((c) => c.id === editor.customerId)?.name ?? '—'}</span> : <CustomerCombobox
                      customers={customers}
                      selectedId={editor.customerId}
                      onSelect={(c) => updateEditor({ customerId: c.id })}
                      onCreateQuick={createCustomerQuick}
                      onCreateAndEdit={openCustomerCreateAndEdit}
                    />}
                  </label>
                  <label className="field-label">
                    Valid until
                    <input
                      className="input-control"
                      type="date"
                      value={editor.validUntil}
                      readOnly={editorReadOnly}
                      disabled={editorReadOnly}
                      onChange={(event) => updateEditor({ validUntil: event.target.value })}
                    />
                  </label>
                  <div className="quote-currency-field">
                    <label className="field-label" htmlFor="quote-currency-select">Quote currency</label>
                    {editorReadOnly ? (
                      <span className="readonly-value">{editorCurrency}</span>
                    ) : (
                      <select
                        id="quote-currency-select"
                        className="input-control"
                        value={fxCurrency || editorCurrency}
                        disabled={fxBusy || editorReadOnly}
                        onChange={(event) => { setFxCurrency(event.target.value); setFxError(''); setFxNotice('') }}
                      >
                        {(currencies.length > 0 ? currencies : [{ code: editorCurrency, name: editorCurrency, symbol: editorCurrency, digits: 2 }]).map((item) => (
                          <option key={item.code} value={item.code}>
                            {item.code} · {item.name}{item.code === fxBaseCurrency ? ' (base)' : ''}
                          </option>
                        ))}
                      </select>
                    )}
                    {!editorReadOnly && (fxCurrency || editorCurrency) !== fxBaseCurrency && (
                      <div className="quote-fx-controls">
                        <label className="field-label" htmlFor="quote-fx-rate">Rate (1 {(fxCurrency || editorCurrency)} = ? {fxBaseCurrency})</label>
                        <div className="quote-fx-row">
                          <input
                            id="quote-fx-rate"
                            className="input-control"
                            type="number"
                            inputMode="decimal"
                            min="0"
                            step="any"
                            placeholder={fxRateInfo?.rate ? String(fxRateInfo.rate.rate) : 'e.g. 129.40'}
                            value={fxRateInput}
                            disabled={fxBusy}
                            onChange={(event) => { setFxRateInput(event.target.value); setFxError(''); setFxNotice('') }}
                          />
                          <label className="field-label quote-fx-margin" htmlFor="quote-fx-margin">Margin %</label>
                          <input
                            id="quote-fx-margin"
                            className="input-control quote-fx-margin-input"
                            type="number"
                            inputMode="decimal"
                            min="0"
                            max="50"
                            step="0.01"
                            value={fxMarginInput}
                            disabled={fxBusy}
                            onChange={(event) => { setFxMarginInput(event.target.value); setFxError(''); setFxNotice('') }}
                          />
                        </div>
                        {fxRateInfo?.rate && (
                          <p className="field-hint">
                            Saved rate: 1 {fxCurrency} = {fxRateInfo.rate.rate} {fxBaseCurrency} · {new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(fxRateInfo.rate.asOf))}
                            {fxRateInfo.rate.stale ? ' · older than 3 days: check before converting' : ''}
                          </p>
                        )}
                        {editorQuoteId && !fxRateInfo?.rate && fxRateInput.trim() !== '' && (
                          <p className="field-hint">This rate is used for this quote. {canManageRates ? 'Use “Save rate” to reuse it for future quotes.' : 'Ask an owner or admin to save it for future quotes.'}</p>
                        )}
                        {liveFxPreview() && <p className="field-hint">{liveFxPreview()}</p>}
                      </div>
                    )}
                    {!editorReadOnly && (
                      <div className="quote-fx-actions">
                        <button
                          type="button"
                          className="button button-primary"
                          disabled={fxBusy || !editorQuoteId || (fxCurrency === fxBaseCurrency && !(editor.baseCurrency && editor.baseCurrency !== editorCurrency))}
                          onClick={() => void applyQuoteCurrency()}
                        >
                          {fxBusy ? 'Converting…' : fxCurrency === fxBaseCurrency ? 'Revert to ' + fxBaseCurrency : 'Convert to ' + fxCurrency}
                        </button>
                        {canManageRates && (fxCurrency || editorCurrency) !== fxBaseCurrency && (
                          <button type="button" className="button button-secondary" disabled={fxBusy || fxRateInput.trim() === ''} onClick={() => void saveFxRate()}>
                            Save rate
                          </button>
                        )}
                        {!editorQuoteId && <span className="field-hint">Save this draft first, then change its currency.</span>}
                      </div>
                    )}
                    {editorCurrency !== fxBaseCurrency && (editor.fxLine || (editor.baseCurrency && editor.exchangeRate) || editorQuoteId) && (
                      <p className="field-hint quote-fx-current">
                        {editor.fxLine || (editor.baseCurrency && editor.exchangeRate ? describeExchangeRate(editor.baseCurrency, editorCurrency, Number(editor.exchangeRate), editor.exchangeRateAsOf ?? null) : '')}
                        {editor.fxMarginPercent ? ` · ${editor.fxMarginPercent}% margin` : ''}
                      </p>
                    )}
                    {fxError && <p className="form-error" role="alert">{fxError}</p>}
                    {fxNotice && <p className="field-hint" role="status">{fxNotice}</p>}
                  </div>
                </section>

                <section className="workspace-panel editor-section">
                  <div className="panel-heading">
                    <div>
                      <h2>Line items</h2>
                      <p>Describe the work or products in this quotation.</p>
                    </div>
                    <div className="quote-line-tools" hidden={editorReadOnly}>
                      {priceLists.length > 0 && (
                        <select
                          className="input-control template-select"
                          aria-label="Apply price list"
                          value={editor.priceListId ?? ''}
                          onChange={(event) => updateEditor({ priceListId: event.target.value || null })}
                        >
                          <option value="">Standard pricing</option>
                          {priceLists.map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.name} · {item.discountType === 'PERCENT' ? `${item.discountValue}%` : formatMoney(item.discountValue, item.currency)}
                            </option>
                          ))}
                        </select>
                      )}
                      <button className="button button-secondary" type="button" onClick={() => { setAiDraftText(''); setAiDraftResult(null); setAiDraftError(''); setAiDraftNeedsUpgrade(false); setAiDraftFromUpload(false); setDocumentWordCount(null); setAiDraftOpen(true) }}>
                        ✦ AI Draft
                      </button>
                      <button className="button button-secondary" type="button" disabled={documentUploading} onClick={() => documentFileInput.current?.click()}>
                        {documentUploading ? <><span className="loading-spinner" aria-hidden="true" /> Extracting…</> : 'Upload a list'}
                      </button>
                      <input ref={documentFileInput} type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp,.pdf,.xlsx,.xls,.csv" hidden onChange={(event) => void uploadDocumentForDraft(event)} />
                      {quoteTemplates.length > 0 && (
                        <select
                          className="input-control template-select"
                          aria-label="Start from a quote template"
                          defaultValue=""
                          onChange={(event) => {
                            applyQuoteTemplate(event.target.value)
                            event.target.value = ''
                          }}
                        >
                          <option value="">Use a template…</option>
                          {quoteTemplates.map((template) => (
                            <option key={template.id} value={template.id}>
                              {template.name}
                            </option>
                          ))}
                        </select>
                      )}
                      <select
                        className="input-control template-select"
                        aria-label="Add from service catalogue"
                        defaultValue=""
                        onChange={(event) => {
                          addServiceItemToQuote(event.target.value)
                          event.target.value = ''
                        }}
                      >
                        <option value="">Add from price book…</option>
                        {/* Grouped by kind then category (both already sorted that way), so a
                            service can be picked without wading through every product. */}
                        {(() => {
                          const groups: Array<{ key: string; label: string; items: ServiceItem[] }> = []
                          const ordered = [...serviceItems].sort((left, right) => (left.kind === right.kind ? 0 : left.kind === 'PRODUCT' ? -1 : 1) || left.category.localeCompare(right.category) || left.name.localeCompare(right.name))
                          for (const item of ordered) {
                            const key = `${item.kind}:${item.category}`
                            const last = groups[groups.length - 1]
                            if (last && last.key === key) last.items.push(item)
                            else groups.push({ key, label: `${item.kind === 'PRODUCT' ? 'Products' : 'Services'} · ${item.category}`, items: [item] })
                          }
                          return groups.map((group) => (
                            <optgroup key={group.key} label={group.label}>
                              {group.items.map((item) => (
                                <option key={item.id} value={item.id}>{item.name}</option>
                              ))}
                            </optgroup>
                          ))
                        })()}
                      </select>
                      <button className="quiet-button" type="button" onClick={addLine}>
                        + Add line
                      </button>
                    </div>
                  </div>
                  <div className="quote-lines-editor">
                    {editor.lines.map((line, index) => (
                      <div className="quote-line-editor" key={line.id ?? index}>
                        <label>
                          Description
                          <LineItemDescriptionField
                            index={index}
                            line={line}
                            serviceItems={serviceItems}
                            currency={business.currency}
                            businessTaxRate={Number(business.defaultTaxRate ?? 0)}
                            onUpdateLine={updateLine}
                            onUpdateFullLine={updateFullLine}
                            onSaveToCatalog={saveLineToCatalog}
                            disabled={editorReadOnly}
                          />
                        </label>
                        <label>
                          Qty
                          <input
                            className="input-control"
                            type="number"
                            min="0.001"
                            step="0.001"
                            value={line.quantity}
                            disabled={editorReadOnly}
                            onChange={(event) => updateLine(index, 'quantity', event.target.value)}
                          />
                        </label>
                        <label>
                          Unit
                          <input
                            className="input-control"
                            value={line.unit}
                            disabled={editorReadOnly}
                            onChange={(event) => updateLine(index, 'unit', event.target.value)}
                          />
                        </label>
                        <label>
                          Unit price
                          <input
                            className="input-control"
                            type="number"
                            min="0"
                            step="0.01"
                            value={line.unitPrice}
                            disabled={editorReadOnly}
                            onChange={(event) => updateLine(index, 'unitPrice', event.target.value)}
                          />
                        </label>
                        <label>
                          Tax %
                          <input
                            className="input-control"
                            type="number"
                            min="0"
                            max="100"
                            step="0.01"
                            value={line.taxRate ?? ''}
                            disabled={editorReadOnly}
                            onChange={(event) => updateLine(index, 'taxRate', event.target.value)}
                          />
                        </label>
                        <div className="line-amount">
                          {formatMoney(line.quantity * line.unitPrice, editorCurrency)}
                          <button
                            className="quiet-button danger-button"
                            type="button"
                            hidden={editorReadOnly}
                            aria-label="Remove line"
                            onClick={() =>
                              updateEditor({ lines: editor.lines.filter((_, rowIndex) => rowIndex !== index) })
                            }
                          >
                            ×
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                  {!editorReadOnly && <button className="add-line-button" type="button" onClick={addLine}>
                    + Add a line item
                  </button>}
                  <div className="totals-summary">
                    <div>
                      <span>Subtotal</span>
                      <strong>{formatMoney(quoteTotals(editor.lines).subtotal, editorCurrency)}</strong>
                    </div>
                    <div>
                      <span>Tax</span>
                      <strong>{formatMoney(quoteTotals(editor.lines).taxTotal, editorCurrency)}</strong>
                    </div>
                    <div className="summary-grand-total">
                      <span>Total</span>
                      <strong>{formatMoney(quoteTotals(editor.lines).total, editorCurrency)}</strong>
                    </div>
                  </div>
                </section>

                <section className="workspace-panel editor-section notes-section">
                  <label className="field-label">Notes<textarea className="input-control" rows={3} value={editor.notes} readOnly={editorReadOnly} disabled={editorReadOnly} onChange={(event) => updateEditor({ notes: event.target.value })} placeholder="Anything the customer should know" /></label>
                  <label className="field-label note-terms-field">Terms and conditions<textarea className="input-control" rows={4} value={editor.terms} readOnly={editorReadOnly} disabled={editorReadOnly} onChange={(event) => updateEditor({ terms: event.target.value })} placeholder="Payment, delivery, and validity terms" /></label>
                  <label className="field-label note-payment-field">Payment details<textarea className="input-control" rows={3} value={editor.paymentInstructions} readOnly={editorReadOnly} disabled={editorReadOnly} onChange={(event) => updateEditor({ paymentInstructions: event.target.value })} placeholder="Bank, M-Pesa Paybill/Till, or account details the customer should pay into" /></label>
                  {/* Terms and payment text are always editable on a draft, whatever the quote status line says. */}
                  {!editorReadOnly && <p className="field-hint notes-helper">Terms and conditions and payment details start from your <button className="link-button" type="button" onClick={() => changePage('settings')}>Settings</button>. They are carried onto this quotation as editable text: change them here for this quote without touching your defaults. {(business?.terms ?? '') !== editor.terms && <button className="link-button" type="button" onClick={() => updateEditor({ terms: business?.terms ?? '' })}>Reset terms to your default</button>}</p>}
                </section>
              </div>
              {showMobilePreview && <div className="document-preview preview-open"><div className="preview-label"><span>Approximate document preview · final PDF may paginate differently</span><span>A4</span><button className="mobile-preview-close" type="button" onClick={() => setShowMobilePreview(false)} aria-label="Close preview">×</button></div><QuoteDocument quote={documentFromDraft(editor, editorNumber, business, customers.find((customer) => customer.id === editor.customerId))} /></div>}
            </div>
          </section>
        )}
      </main>

      {aiDraftOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !aiDraftLoading) setAiDraftOpen(false) }}>
          <section className="customer-modal ai-draft-modal" role="dialog" aria-modal="true" aria-labelledby="ai-draft-title">
            <div className="modal-heading">
              <div><p className="workspace-eyebrow">Quote assistant</p><h2 id="ai-draft-title">{aiDraftFromUpload ? 'Review extracted text' : 'Draft from a work request'}</h2></div>
              <button className="quiet-button" type="button" onClick={() => setAiDraftOpen(false)} aria-label="Close" disabled={aiDraftLoading}>×</button>
            </div>
            <p className="field-hint">{aiDraftFromUpload ? 'Check and edit the extracted text before generating a quote. Your price book will be used where it matches.' : 'Describe the work in plain language. We’ll use your price book where it matches and leave unknown prices for you to review.'}</p>
            <form onSubmit={(event) => void requestAiDraft(event)}>
              <label className="field-label">{aiDraftFromUpload ? 'Extracted text' : 'Work request'}
                <textarea className="input-control" required rows={aiDraftFromUpload ? 9 : 5} maxLength={2000} value={aiDraftText} onChange={(event) => setAiDraftText(event.target.value)} placeholder="e.g. Clean 12 office windows, inside and outside. Include transport. Customer needs the work completed by Friday." />
              </label>
              {aiDraftFromUpload && documentWordCount !== null && <p className="field-hint">Extracted {documentWordCount} words.{documentTruncated ? ' The text was shortened to fit the 2,000-character AI drafting limit; review it before continuing.' : ''}</p>}
              <div className="ai-draft-submit-row"><small className="field-hint">{aiDraftText.length}/2000</small><button className="button button-primary" type="submit" disabled={aiDraftLoading || !aiDraftText.trim()}>{aiDraftLoading ? <><span className="loading-spinner" aria-hidden="true" /> Drafting…</> : aiDraftFromUpload ? 'Generate quote draft' : 'Create draft'}</button></div>
            </form>
            {aiDraftError && <div className="workspace-alert" role="alert">{aiDraftError}{aiDraftNeedsUpgrade && <button className="button button-primary" type="button" onClick={() => { setAiDraftOpen(false); onOpenBilling('manage') }}>View plans</button>}</div>}
            {aiDraftResult && <div className="ai-draft-result">
              <h3>Draft line items</h3>
              {aiDraftResult.customerName && <p>Customer mentioned: <strong>{aiDraftResult.customerName}</strong></p>}
              <div className="ai-draft-lines">{aiDraftResult.lines.map((line, index) => <div key={`${line.description}-${index}`} className={`ai-draft-line${line.needsPrice ? ' needs-price' : ''}`}><span><strong>{line.description}</strong><small>{line.quantity} {line.unit}</small></span><span>{line.needsPrice ? <strong>Price needed</strong> : formatMoney(line.unitPrice, business?.currency ?? 'KES')}</span></div>)}</div>
              {aiDraftResult.warnings.length > 0 && <div className="workspace-alert"><strong>Review these warnings</strong><ul>{aiDraftResult.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul></div>}
              {aiDraftResult.assumptions.length > 0 && <div><strong>Assumptions</strong><ul>{aiDraftResult.assumptions.map((item, index) => <li key={index}>{item}</li>)}</ul></div>}
              {aiDraftResult.questions.length > 0 && <div><strong>Questions to confirm</strong><ul>{aiDraftResult.questions.map((item, index) => <li key={index}>{item}</li>)}</ul></div>}
              {aiDraftResult.notes && <p><strong>Suggested notes:</strong> {aiDraftResult.notes}</p>}
              <div className="modal-actions"><button className="button button-secondary" type="button" onClick={() => setAiDraftResult(null)}>Try another description</button><button className="button button-primary" type="button" onClick={applyAiDraft}>Use this draft</button></div>
            </div>}
          </section>
        </div>
      )}
      {marketplaceSetupOpen && <MarketplaceSetup profile={marketplaceProfile} country={business?.country} onClose={() => setMarketplaceSetupOpen(false)} onSaved={handleMarketplaceProfileSaved} />}
      {customerModal && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setCustomerModal(false) }}><form className="customer-modal" onSubmit={(event) => void submitCustomer(event)}><div className="modal-heading"><div><p className="workspace-eyebrow">Address book</p><h2>{customerForm.id ? 'Edit customer' : 'Add a customer'}</h2></div><button className="quiet-button" type="button" onClick={() => setCustomerModal(false)} aria-label="Close">×</button></div><label className="field-label">Customer name<input className="input-control" required value={customerForm.name} onChange={(event) => setCustomerForm((current) => ({ ...current, name: event.target.value }))} /></label><label className="field-label">Phone<input className="input-control" type="tel" value={customerForm.phone} onChange={(event) => setCustomerForm((current) => ({ ...current, phone: event.target.value }))} /></label><label className="field-label">Email<input className="input-control" type="email" value={customerForm.email} onChange={(event) => setCustomerForm((current) => ({ ...current, email: event.target.value }))} /></label><p className="field-hint">Add a phone number or an email address.</p>{customerError && <p className="form-error" role="alert">{customerError}</p>}<div className="modal-actions"><button type="button" className="button button-secondary" onClick={() => setCustomerModal(false)}>Cancel</button><button type="submit" className="button button-primary">{customerForm.id ? 'Save changes' : 'Add customer'}</button></div></form></div>}
      {serviceModal && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setServiceModal(false) }}><form className="customer-modal service-modal" onSubmit={(event) => void saveServiceItem(event)}><div className="modal-heading"><div><p className="workspace-eyebrow">Your price book</p><h2>{serviceForm.id ? 'Edit item' : 'Add a service or product'}</h2></div><button className="quiet-button" type="button" onClick={() => setServiceModal(false)} aria-label="Close">×</button></div><div className="settings-section"><h3>Product identity</h3><div className="settings-grid"><label>Name<input className="input-control" required maxLength={100} value={serviceForm.name} onChange={(event) => setServiceForm((current) => ({ ...current, name: event.target.value }))} placeholder="e.g. Tap replacement" /></label><label>Category<CategoryPicker options={offeredCategoryChoices} value={serviceForm.category} onChange={(value) => { setCategoryError(''); setServiceForm((current) => ({ ...current, category: value })) }} placeholder={needsBusinessType ? 'Choose your business type first' : 'Select a category'} emptyLabel={needsBusinessType ? 'Choose your business type in Settings first, so we know which catalogue categories to offer.' : 'No categories available for this business type yet.'} error={categoryError} flagged={serviceCategoryIsStale ? [serviceForm.category] : undefined} hint={serviceCategoryIsStale ? staleCategoryHint : undefined} required />{needsBusinessType && <small className="field-hint">Your business type tells iQuote which catalogue categories to offer. <button className="link-button" type="button" onClick={() => { setServiceModal(false); changePage('settings') }}>Choose it in Settings</button></small>}</label><label>Subcategory<input className="input-control" maxLength={60} value={serviceForm.subcategory} onChange={(event) => setServiceForm((current) => ({ ...current, subcategory: event.target.value }))} placeholder="e.g. Exercise Books" /></label><label>Type<select className="input-control" value={serviceForm.kind} onChange={(event) => { const kind = event.target.value as ServiceForm['kind']; setCategoryError(''); setServiceForm((current) => ({ ...current, kind, category: catalogueCategories.some((category) => category.name === current.category && category.kinds.includes(kind) && !category.stale) ? current.category : firstCategoryFor(kind) })) }}><option value="SERVICE">Service</option><option value="PRODUCT">Product</option></select></label><label>Unit<input className="input-control" required maxLength={24} value={serviceForm.unit} onChange={(event) => setServiceForm((current) => ({ ...current, unit: event.target.value }))} placeholder="job, hour, visit, item" /></label><label>Variant<input className="input-control" maxLength={60} value={serviceForm.variant} onChange={(event) => setServiceForm((current) => ({ ...current, variant: event.target.value }))} placeholder="e.g. A4, Blue, 500ml" /></label><label>SKU<input className="input-control" maxLength={60} value={serviceForm.sku} onChange={(event) => setServiceForm((current) => ({ ...current, sku: event.target.value }))} placeholder="Internal stock code" /></label><label>ISBN<input className="input-control" maxLength={20} value={serviceForm.isbn} onChange={(event) => setServiceForm((current) => ({ ...current, isbn: event.target.value }))} placeholder="978-…" /></label><label>Barcode<input className="input-control" maxLength={60} value={serviceForm.barcode} onChange={(event) => setServiceForm((current) => ({ ...current, barcode: event.target.value }))} placeholder="EAN-13 or QR value" /></label><label>Grade level<input className="input-control" maxLength={40} value={serviceForm.gradeLevel} onChange={(event) => setServiceForm((current) => ({ ...current, gradeLevel: event.target.value }))} placeholder="e.g. Grade 7, Form 2" /></label><label className="span-two">Customer-facing description<textarea className="input-control" rows={3} maxLength={500} value={serviceForm.description} onChange={(event) => setServiceForm((current) => ({ ...current, description: event.target.value }))} /></label></div></div><div className="settings-section"><h3>Pricing</h3><div className="settings-grid"><label>Default price<input className="input-control" type="number" min="0" step="0.01" required value={serviceForm.defaultPrice} onChange={(event) => setServiceForm((current) => ({ ...current, defaultPrice: event.target.value }))} /></label><label>Tax rate (%)<input className="input-control" type="number" min="0" max="100" step="0.01" value={serviceForm.defaultTaxRate} onChange={(event) => setServiceForm((current) => ({ ...current, defaultTaxRate: event.target.value }))} placeholder={`Business default (${business?.defaultTaxRate ?? 0}%)`} /></label></div></div>{(user.teamRole === 'OWNER' || user.teamRole === 'ADMIN') && <div className="settings-section"><h3>Supplier &amp; cost</h3><div className="settings-grid"><label>Publisher<input className="input-control" maxLength={100} value={serviceForm.publisher} onChange={(event) => setServiceForm((current) => ({ ...current, publisher: event.target.value }))} placeholder="Publisher name" /></label><label>Supplier name<input className="input-control" maxLength={100} value={serviceForm.supplierName} onChange={(event) => setServiceForm((current) => ({ ...current, supplierName: event.target.value }))} /></label><label>Supplier SKU<input className="input-control" maxLength={60} value={serviceForm.supplierSku} onChange={(event) => setServiceForm((current) => ({ ...current, supplierSku: event.target.value }))} /></label><label>Cost price<input className="input-control" type="number" min="0" step="0.01" value={serviceForm.costPrice} onChange={(event) => setServiceForm((current) => ({ ...current, costPrice: event.target.value }))} placeholder="Your cost / buying price" /></label></div></div>}<div className="settings-section"><h3>Image</h3><div className="settings-grid"><label className="span-two">Image URL<input className="input-control" type="url" maxLength={500} value={serviceForm.imageUrl} onChange={(event) => setServiceForm((current) => ({ ...current, imageUrl: event.target.value }))} placeholder="https://…" /><small className="field-hint">Direct link to a product image. Shown as thumbnail in the catalogue list.</small></label></div>{serviceForm.imageUrl && <img src={serviceForm.imageUrl} alt="Preview" className="catalogue-thumb" style={{ marginTop: 8 }} />}</div>      {(marketplaceProfile?.role === 'SUPPLIER' || marketplaceProfile?.role === 'BOTH') && <section className="settings-section marketplace-listing-editor"><h3>Marketplace visibility</h3><label className="checkbox-field-label"><input type="checkbox" checked={serviceForm.marketplaceListed} disabled={marketplaceProfile.verificationStatus !== 'VERIFIED' && !serviceForm.marketplaceListed} onChange={(event) => setServiceForm((current) => ({ ...current, marketplaceListed: event.target.checked }))} /> List this item on my public supplier profile</label><p className="field-hint">{marketplaceProfile.verificationStatus === 'VERIFIED' ? 'Buyers can find this item on your verified public supplier profile.' : 'Your supplier profile must be verified before an item can be published.'}</p></section>}
      <div className="settings-section"><h3>Stock</h3><div className="settings-grid"><label className="span-two checkbox-field-label"><input type="checkbox" checked={serviceForm.trackStock} onChange={(event) => setServiceForm((current) => ({ ...current, trackStock: event.target.checked }))} /> Track stock quantity for this item</label><label>Stock quantity<input className="input-control" type="number" min="0" step="1" disabled={!serviceForm.trackStock} value={serviceForm.stockQty} onChange={(event) => setServiceForm((current) => ({ ...current, stockQty: event.target.value }))} placeholder="Current on-hand qty" /></label><label>Reorder level<input className="input-control" type="number" min="0" step="1" disabled={!serviceForm.trackStock} value={serviceForm.reorderLevel} onChange={(event) => setServiceForm((current) => ({ ...current, reorderLevel: event.target.value }))} placeholder="Alert threshold" /></label></div><p className="field-hint">Stock quantity and reorder level are managed by stock transactions. Enable tracking to record movements.</p></div>{serviceForm.kind === 'PRODUCT' && <section className="settings-section product-variants-section" aria-labelledby="product-variants-title"><div className="variant-section-heading"><div><h3 id="product-variants-title">Product variants</h3><p>Set distinct prices and specifications for sizes, colours, or packs.</p></div><span className="status-badge">{productVariants.length}</span></div>{!serviceForm.id ? <p className="field-hint">Save this product to start adding variants.</p> : variantsLoading ? <p className="field-hint" role="status">Loading variants…</p> : productVariants.length === 0 ? <p className="field-hint">No variants yet. Add the first option below.</p> : <div className="table-scroll"><table className="data-table"><thead><tr><th>Variant</th><th>SKU</th><th>Price</th><th /></tr></thead><tbody>{productVariants.map((variant) => <tr key={variant.id}><td><strong>{variant.name}</strong><small>{Object.keys(variant.attributes).length ? JSON.stringify(variant.attributes) : 'No specifications'}</small></td><td>{variant.sku || '—'}</td><td>{formatMoney(variant.defaultPrice, business?.currency ?? 'KES')}</td><td><div className="table-action-group"><button className="quiet-button" type="button" onClick={() => editProductVariant(variant)}>Edit</button><button className="quiet-button danger-button" type="button" onClick={() => void deleteProductVariant(variant)}>Remove</button></div></td></tr>)}</tbody></table></div>}<div className="variant-editor"><h4>{variantForm.id ? 'Edit variant' : 'Add a variant'}</h4><div className="settings-grid"><label>Variant name<input className="input-control" required maxLength={100} value={variantForm.name} onChange={(event) => setVariantForm((current) => ({ ...current, name: event.target.value }))} placeholder="e.g. Blue / A4 / 500 ml" /></label><label>SKU<input className="input-control" maxLength={100} value={variantForm.sku} onChange={(event) => setVariantForm((current) => ({ ...current, sku: event.target.value }))} /></label><label>Price<input className="input-control" type="number" min="0" step="0.01" required value={variantForm.defaultPrice} onChange={(event) => setVariantForm((current) => ({ ...current, defaultPrice: event.target.value }))} /></label><label className="span-two">Specifications (JSON)<textarea className="input-control" rows={3} value={variantForm.attributes} onChange={(event) => setVariantForm((current) => ({ ...current, attributes: event.target.value }))} /></label></div>{variantError && <p className="form-error" role="alert">{variantError}</p>}<div className="variant-actions"><button className="button button-primary" type="button" disabled={!serviceForm.id || variantsLoading} onClick={() => void saveProductVariant()}>{variantForm.id ? 'Save variant' : 'Add variant'}</button>{variantForm.id && <button className="button button-secondary" type="button" onClick={() => { setVariantForm(blankProductVariant); setVariantError('') }}>Cancel edit</button>}</div></div></section>}{serviceError && <p className="form-error" role="alert">{serviceError}</p>}<div className="modal-actions"><button type="button" className="button button-secondary" onClick={() => setServiceModal(false)}>{serviceForm.id ? 'Done' : 'Cancel'}</button><button type="submit" className="button button-primary">{serviceForm.id ? 'Save item' : 'Add item'}</button></div></form></div>}
      {templateModal && editor && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setTemplateModal(false) }}><form className="customer-modal" onSubmit={(event) => void saveQuoteTemplate(event)}><div className="modal-heading"><div><p className="workspace-eyebrow">Reusable workflow</p><h2>Save this quote as a template</h2></div><button className="quiet-button" type="button" onClick={() => setTemplateModal(false)} aria-label="Close">×</button></div><label className="field-label">Template name<input className="input-control" required maxLength={100} value={templateName} onChange={(event) => setTemplateName(event.target.value)} placeholder="e.g. Bathroom leak repair" /></label><label className="field-label">When do you use it?<textarea className="input-control" rows={3} maxLength={300} value={templateDescription} onChange={(event) => setTemplateDescription(event.target.value)} placeholder="Briefly describe the job flow" /></label><p className="field-hint">This saves the current quote lines, notes, and terms as a starter for your next quote.</p><div className="modal-actions"><button type="button" className="button button-secondary" onClick={() => setTemplateModal(false)}>Cancel</button><button type="submit" className="button button-primary">Save template</button></div></form></div>}
      {showSendModal && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setShowSendModal(false)
          }}
        >
          <div className="customer-modal send-quote-modal">
            <div className="modal-heading">
              <div>
                <p className="workspace-eyebrow">Quote delivery</p>
                <h2>{editorRevisionSource ? 'Send updated quote' : 'Send quote'}</h2>
                {(() => {
                  const activeCustomer = customers.find((c) => c.id === editor?.customerId)
                  return activeCustomer ? (
                    <p className="modal-subheading">
                      Client: <strong>{activeCustomer.name}</strong>
                    </p>
                  ) : null
                })()}
              </div>
              <button className="quiet-button" type="button" onClick={() => setShowSendModal(false)} aria-label="Close">
                ×
              </button>
            </div>

            {editorRevisionSource && editor && <div className="workspace-alert"><strong>Customer update</strong><br />This email tells the customer that {editorRevisionSource.documentNumber} has changed and links to the latest version. Previous total: {formatMoney(editorRevisionSource.total, business?.currency ?? 'KES')} · New total: {formatMoney(quoteTotals(editor.lines).total, business?.currency ?? 'KES')}.</div>}

            <div className="modal-fields-group">
              <label className="field-label">
                <div className="field-label-row">
                  <span>Recipient email</span>
                  {(() => {
                    const activeCustomer = customers.find((c) => c.id === editor?.customerId)
                    return activeCustomer?.email ? (
                      <span className="field-source-pill">✓ Saved in customer profile</span>
                    ) : (
                      <span className="field-source-pill warning-pill">! Missing from profile</span>
                    )
                  })()}
                </div>
                <input
                  className="input-control"
                  type="email"
                  value={sendEmail}
                  onChange={(event) => setSendEmail(event.target.value)}
                  placeholder="client@example.com"
                />
              </label>

              <label className="field-label">
                <div className="field-label-row"><span>WhatsApp number</span><span className="field-hint-inline">{whatsAppSettings?.status === 'CONNECTED' ? `Sent from +${whatsAppSettings.phoneNumber}` : 'Connect WhatsApp in Settings first'}</span></div>
                <input className="input-control" type="tel" value={sendPhone} onChange={(event) => setSendPhone(event.target.value)} placeholder="0712 345 678, or +27 81 458 2715 for other countries" />
              </label>

              <label className="field-label">
                <div className="field-label-row">
                  <span>CC (optional)</span>
                  <span className="field-hint-inline">Separate multiple with commas</span>
                </div>
                <input
                  className="input-control"
                  type="text"
                  value={sendCc}
                  onChange={(event) => setSendCc(event.target.value)}
                  placeholder="e.g. finance@company.com, boss@company.com"
                />
              </label>

              <label className="field-label">
                <span>Personal message or note (optional)</span>
                <textarea
                  className="input-control"
                  rows={2}
                  value={sendCustomMessage}
                  onChange={(event) => setSendCustomMessage(event.target.value)}
                  placeholder="Add a friendly note to include with the quote..."
                />
              </label>

              {(() => {
                const activeCustomer = customers.find((c) => c.id === editor?.customerId)
                const isDifferent =
                  activeCustomer &&
                  (!activeCustomer.email || activeCustomer.email.toLowerCase() !== sendEmail.trim().toLowerCase())
                if (!isDifferent || !sendEmail.trim()) return null
                return (
                  <label className="checkbox-field-label">
                    <input
                      type="checkbox"
                      checked={syncCustomerEmail}
                      onChange={(event) => setSyncCustomerEmail(event.target.checked)}
                    />
                    <span>
                      Save this email to <strong>{activeCustomer.name}</strong>'s profile for future quotes
                    </span>
                  </label>
                )
              })()}
            </div>

            <label className="checkbox-field-label"><input type="checkbox" checked={attachQuotePdf} onChange={(event) => setAttachQuotePdf(event.target.checked)} /><span>Attach a PDF copy. The secure review link is included either way.</span></label>

            {sendMessage && <p className={sendStatus === 'success' ? 'save-feedback' : 'form-error'} role={sendStatus === 'success' ? 'status' : 'alert'}>{sendMessage}</p>}

            {deliveries.length > 0 && (
              <div className="delivery-history">
                <h4>Recent deliveries</h4>
                {deliveries.slice(0, 3).map((d) => (
                  <div key={d.id} className="delivery-history-item">
                    <span className={`status-badge status-${d.status.toLowerCase()}`}>{d.status}</span>
                    <span>{d.recipientEmail}</span>
                    <small>
                      {d.sentAt
                        ? new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(d.sentAt))
                        : 'Pending'}
                    </small>
                    <small>{d.attachedPdf ? `PDF attached${d.pdfBytes ? ` · ${(d.pdfBytes / 1024).toFixed(0)} KB` : ''}` : d.attachmentError ? `Sent without PDF · ${d.attachmentError}` : 'No PDF attached'}</small>
                  </div>
                ))}
              </div>
            )}

            <div className="modal-actions">
              <button type="button" className="button button-secondary" onClick={() => setShowSendModal(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="button button-primary"
                onClick={() => void sendQuoteEmail()}
                disabled={sending || !sendEmail.trim()}
              >
                {sending ? 'Sending…' : editorRevisionSource ? 'Send update' : 'Send quote'}
              </button>
              <button type="button" className="button button-secondary" onClick={() => void sendQuoteWhatsApp()} disabled={sending || !sendPhone.trim() || whatsAppSettings?.status !== 'CONNECTED' || Boolean(editorRevisionSource)}>
                {sending ? 'Sending…' : 'Send link on WhatsApp'}
              </button>
            </div>
          </div>
        </div>
      )}
      <WorkspaceAssistant onUseDraft={startQuoteFromAssistant} open={assistantOpen} onOpenChange={setAssistantOpen} />
      <NotificationToasts
        toasts={liveToasts}
        onDismiss={(id) => setLiveToasts((current) => current.filter((entry) => entry.id !== id))}
        onOpen={(toast) => {
          setLiveToasts((current) => current.filter((entry) => entry.id !== toast.id))
          changePage('inbox')
        }}
      />
    </div>
  )
}

function QuoteTable({ quotes, currency, onOpen, onRevise, onConvert, onViewInvoices, convertingId, canConvert }: { quotes: Quote[]; currency: string; onOpen: (quote: Quote) => void; onRevise: (quote: Quote) => void; onConvert: (quote: Quote) => void; onViewInvoices: () => void; convertingId: string | null; canConvert: boolean }) {
  if (!quotes.length) return null
  return <div className="table-scroll"><table className="data-table"><thead><tr><th>Quote</th><th>Customer</th><th>Valid until</th><th>Total</th><th>Status</th><th /></tr></thead><tbody>{quotes.map((quote) => <tr key={quote.id} onClick={() => onOpen(quote)}><td><strong>{quote.documentNumber}</strong><small>{new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium' }).format(new Date(quote.updatedAt))}</small></td><td>{quote.customer.name}</td><td>{quote.validUntil ? new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium' }).format(new Date(quote.validUntil)) : '—'}</td><td>{formatMoney(quote.total, currency)}</td><td><span className={statusClass(quote.status)}>{statusNames[quote.status]}</span></td><td><div className="table-action-group"><button className="quiet-button" type="button" onClick={(event) => { event.stopPropagation(); onRevise(quote) }}>{quote.status === 'DRAFT' ? 'Edit' : 'Revise'}</button><span onClick={(event) => event.stopPropagation()}><QuotePdfDownloadLink quoteId={quote.id} quote={quote} className="quiet-button" /></span>{quote.invoice ? <button className="quiet-button" type="button" onClick={(event) => { event.stopPropagation(); onViewInvoices() }}>View invoice</button> : quote.status === 'APPROVED' && canConvert ? <button className="quiet-button" type="button" disabled={convertingId === quote.id} onClick={(event) => { event.stopPropagation(); onConvert(quote) }}>{convertingId === quote.id ? 'Converting…' : 'Convert to invoice'}</button> : null}</div></td></tr>)}</tbody></table></div>
}

function EmptyRows({ hasQuotes, label }: { hasQuotes: boolean; label: string }) {
  return hasQuotes ? null : <div className="panel-empty"><h3>{label}</h3><p>Try changing the search or status filter.</p></div>
}

function Pagination({ page, limit, total, onPageChange }: { page: number; limit: number; total: number; onPageChange: (page: number) => void }) {
  const totalPages = Math.ceil(total / limit)
  if (totalPages <= 1) return null
  return (
    <div className="pagination-controls">
      <button type="button" className="quiet-button" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>← Prev</button>
      <span className="pagination-info">Page {page} of {totalPages} · {total} total</span>
      <button type="button" className="quiet-button" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)}>Next →</button>
    </div>
  )
}

function DashboardQuoteTable({ quotes, currency, onOpen, onRevise }: { quotes: Quote[]; currency: string; onOpen: (quote: Quote) => void; onRevise: (quote: Quote) => void }) {
  return (
    <div className="table-scroll">
      <table className="data-table dashboard-table">
        <thead>
          <tr>
            <th>Quote #</th>
            <th>Customer</th>
            <th>Date</th>
            <th>Amount</th>
            <th>Status</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {quotes.map((quote) => (
            <tr key={quote.id} onClick={() => onOpen(quote)}>
              <td><strong>{quote.documentNumber}</strong></td>
              <td>{quote.customer.name}</td>
              <td className="muted-cell">{new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium' }).format(new Date(quote.updatedAt))}</td>
              <td className="amount-cell">{formatMoney(quote.total, currency)}</td>
              <td><span className={statusClass(quote.status)}>{statusNames[quote.status]}</span></td>
              <td><button className="quiet-button" type="button" onClick={(event) => { event.stopPropagation(); onRevise(quote) }}>{quote.status === 'DRAFT' ? 'Edit' : 'Revise'}</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function CustomerDashboard({ user, business, quotes, customers, chartRange, chartData, onRangeChange, onNewQuote, onViewQuotes, onViewCustomers, onViewServices, onViewSettings, onOpenQuote, onReviseQuote, bookshopOpenCount, bookshopNewCount, onViewBooklistRequests }: {
  user: User
  business: Business
  quotes: Quote[]
  customers: Customer[]
  chartRange: ChartRange
  chartData: { buckets: Array<{ label: string; value: number; count: number }>; maxValue: number; totalQuotes: number }
  onRangeChange: (range: ChartRange) => void
  onNewQuote: () => void
  onViewQuotes: () => void
  onViewCustomers: () => void
  onViewServices: () => void
  onViewSettings: () => void
  onOpenQuote: (quote: Quote) => void
  onReviseQuote: (quote: Quote) => void
  bookshopOpenCount: number
  bookshopNewCount: number
  onViewBooklistRequests: () => void
}) {
  const now = new Date()
  const totalQuotes = quotes.length
  const approvedQuotes = quotes.filter((quote) => quote.status === 'APPROVED')
  const approvedCount = approvedQuotes.length
  const totalRevenue = approvedQuotes.reduce((sum, quote) => sum + quote.total, 0)
  const pendingQuotes = quotes.filter((quote) => ['SENT', 'VIEWED'].includes(quote.status))
  const pendingCount = pendingQuotes.length
  const pendingValue = pendingQuotes.reduce((sum, quote) => sum + quote.total, 0)
  const draftCount = quotes.filter((quote) => quote.status === 'DRAFT').length
  const conversionRate = totalQuotes > 0 ? Math.round((approvedCount / totalQuotes) * 100) : 0

  const upcomingQuotes = [...quotes]
    .filter((quote) => quote.validUntil && ['SENT', 'VIEWED', 'DRAFT'].includes(quote.status))
    .map((quote) => ({ ...quote, validUntilDate: new Date(quote.validUntil!) }))
    .filter((quote) => quote.validUntilDate >= now)
    .sort((a, b) => a.validUntilDate.getTime() - b.validUntilDate.getTime())
    .slice(0, 5)

  const recentQuotes = [...quotes].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()).slice(0, 8)

  const statusCounts = {
    approved: approvedCount,
    awaiting: pendingCount,
    drafts: draftCount,
    other: quotes.filter((quote) => ['DECLINED', 'EXPIRED'].includes(quote.status)).length,
  }
  const pipelineTotal = Math.max(quotes.length, 1)
  const approvedStop = statusCounts.approved / pipelineTotal * 100
  const awaitingStop = approvedStop + statusCounts.awaiting / pipelineTotal * 100
  const draftStop = awaitingStop + statusCounts.drafts / pipelineTotal * 100
  const pipelineStyle = { background: `conic-gradient(#237b56 0 ${approvedStop}%, #e2b75d ${approvedStop}% ${awaitingStop}%, #7897ba ${awaitingStop}% ${draftStop}%, #e7ece8 ${draftStop}% 100%)` }
  const customerTotals = new Map<string, { customer: Customer; value: number; count: number }>()
  for (const quote of approvedQuotes) {
    const customer = customers.find((item) => item.id === quote.customer.id)
    if (!customer) continue
    const current = customerTotals.get(customer.id) ?? { customer, value: 0, count: 0 }
    current.value += quote.total
    current.count += 1
    customerTotals.set(customer.id, current)
  }
  const topCustomers = [...customerTotals.values()].sort((a, b) => b.value - a.value).slice(0, 4)
  const recentActivity = [...quotes].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()).slice(0, 4)
  const firstName = user.name.trim().split(/\s+/)[0] || 'there'
  const money = (value: number) => formatMoney(value, business.currency)

  return (
    <section className="workspace-content customer-dashboard-page">
      <div className="customer-dashboard-heading">
        <div>
          <h2>Welcome back, {firstName}! <span aria-hidden="true">👋</span></h2>
          <p>Here's what's happening with {business.name || 'your business'} today.</p>
        </div>
        <button className="button button-primary dashboard-create-button" type="button" onClick={onNewQuote}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
          New Quote
        </button>
      </div>

      <div className="customer-dashboard-metrics">
        <article className="customer-dashboard-metric metric-plain">
          <div className="metric-plain-top">
            <span className="dashboard-metric-icon metric-icon-blue"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /></svg></span>
            <span>Total Quotations</span>
          </div>
          <strong>{totalQuotes}</strong>
          <small>{draftCount} drafts · {totalQuotes - draftCount} sent</small>
        </article>
        <article className="customer-dashboard-metric metric-plain">
          <div className="metric-plain-top">
            <span className="dashboard-metric-icon metric-icon-green"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg></span>
            <span>Approved Quotes</span>
          </div>
          <strong>{approvedCount}</strong>
          <small>{conversionRate}% conversion rate</small>
        </article>
        <article className="customer-dashboard-metric metric-plain">
          <div className="metric-plain-top">
            <span className="dashboard-metric-icon metric-icon-amber"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="1" x2="12" y2="23" /><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" /></svg></span>
            <span>Total Revenue</span>
          </div>
          <strong>{money(totalRevenue)}</strong>
          <small>From approved quotes</small>
        </article>
        <article className="customer-dashboard-metric metric-plain">
          <div className="metric-plain-top">
            <span className="dashboard-metric-icon metric-icon-red"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" /></svg></span>
            <span>Pending Response</span>
          </div>
          <strong>{pendingCount}</strong>
          <small>{money(pendingValue)} awaiting reply</small>
        </article>
      </div>

      {scopeMetaForBusiness(business.businessType, business.requestScope).slug === 'bookshop' && <button type="button" className={`bookshop-new-banner${bookshopNewCount === 0 ? ' bookshop-new-banner-quiet' : ''}`} onClick={onViewBooklistRequests}>
        <span className="bookshop-new-banner-icon" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" /><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" /><line x1="8" y1="7" x2="16" y2="7" /></svg>
        </span>
        <span>
          {bookshopNewCount > 0
            ? <><strong>{bookshopNewCount} new booklist {bookshopNewCount === 1 ? 'request' : 'requests'} from parents</strong><span>Prepare a quote while it&rsquo;s still fresh.</span></>
            : <><strong>{bookshopOpenCount > 0 ? `${bookshopOpenCount} open booklist ${bookshopOpenCount === 1 ? 'request' : 'requests'}` : 'Booklist request inbox'}</strong><span>Share your request link or QR code — every parent list lands here.</span></>}
        </span>
        <span className="bookshop-new-banner-cta">{bookshopOpenCount > 0 ? 'Open inbox' : 'View inbox'} &rarr;</span>
      </button>}

      <div className="customer-dashboard-grid">
        <div className="customer-dashboard-main-column">
          <section className="customer-dashboard-panel customer-activity-chart">
            <div className="customer-panel-heading panel-heading-flex">
              <div><h3>Business Performance</h3><p>Quotation value over time</p></div>
              <div className="dashboard-range-picker">{(['7D', '30D', '90D', '1Y'] as ChartRange[]).map((range) => <button key={range} type="button" className={chartRange === range ? 'selected' : ''} onClick={() => onRangeChange(range)}>{range}</button>)}</div>
            </div>
            <div className="dashboard-bar-chart">
              <div className="bar-chart-y-axis">
                <span>{money(chartData.maxValue).replace(/\.\d+/, '')}</span>
                <span>{money(chartData.maxValue * 0.75).replace(/\.\d+/, '')}</span>
                <span>{money(chartData.maxValue * 0.5).replace(/\.\d+/, '')}</span>
                <span>{money(chartData.maxValue * 0.25).replace(/\.\d+/, '')}</span>
                <span>0</span>
              </div>
              <div className="bar-chart-bars">
                {chartData.buckets.map((bucket, index) => {
                  const heightPct = chartData.maxValue > 0 ? (bucket.value / chartData.maxValue) * 100 : 0
                  return (
                    <div key={index} className="bar-chart-bar-wrapper" title={`${bucket.label}: ${money(bucket.value)} (${bucket.count} quotes)`}>
                      <div className="bar-chart-track">
                        <div className="bar-chart-fill" style={{ height: `${Math.max(heightPct, bucket.value > 0 ? 3 : 0)}%` }}>
                          {bucket.value > 0 && <span className="bar-chart-value">{money(bucket.value).replace(/[^\d.]/g, '').length > 5 ? '•' : ''}</span>}
                        </div>
                      </div>
                      <span className="bar-chart-label">{bucket.label}</span>
                    </div>
                  )
                })}
              </div>
            </div>
            <div className="bar-chart-summary">
              <div><span>Total quotes in range</span><strong>{chartData.totalQuotes}</strong></div>
              <div><span>Avg per period</span><strong>{chartData.totalQuotes > 0 ? (chartData.totalQuotes / chartData.buckets.length).toFixed(1) : '0'}</strong></div>
            </div>
          </section>

          <section className="customer-dashboard-panel customer-recent-quotes">
            <div className="customer-panel-heading"><div><h3>Recent Quotations</h3><p>Your latest quotation activity</p></div><button type="button" className="dashboard-text-link" onClick={onViewQuotes}>View all quotes →</button></div>
            {quotes.length ? <DashboardQuoteTable quotes={recentQuotes} currency={business.currency} onOpen={onOpenQuote} onRevise={onReviseQuote}/> : <div className="customer-dashboard-empty"><strong>Your first quote is one step away.</strong><p>Create a quote and share a clear link with your customer.</p><button type="button" className="button button-primary" onClick={onNewQuote}>Create a quote</button></div>}
          </section>
        </div>

        <aside className="customer-dashboard-side-column">
          <section className="customer-dashboard-panel quick-actions-panel">
            <div className="customer-panel-heading"><div><h3>Quick Actions</h3></div></div>
            <div className="quick-actions-grid">
              <button type="button" className="quick-action-btn" onClick={onNewQuote}>
                <span className="quick-action-icon qa-blue"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg></span>
                <span>New Quote</span>
              </button>
              <button type="button" className="quick-action-btn" onClick={() => onViewCustomers()}>
                <span className="quick-action-icon qa-green"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><line x1="19" y1="8" x2="19" y2="14" /><line x1="22" y1="11" x2="16" y2="11" /></svg></span>
                <span>Add Customer</span>
              </button>
              <button type="button" className="quick-action-btn" onClick={onViewServices}>
                <span className="quick-action-icon qa-purple"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" /></svg></span>
                <span>Add Service</span>
              </button>
              <button type="button" className="quick-action-btn" onClick={onViewSettings}>
                <span className="quick-action-icon qa-amber"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg></span>
                <span>Settings</span>
              </button>
            </div>
          </section>

          {upcomingQuotes.length > 0 && (
            <section className="customer-dashboard-panel upcoming-panel">
              <div className="customer-panel-heading"><div><h3>Upcoming</h3><p>Quotes expiring soon</p></div></div>
              <div className="upcoming-list">
                {upcomingQuotes.map((quote) => {
                  const daysLeft = Math.ceil((quote.validUntilDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
                  const isUrgent = daysLeft <= 3
                  return (
                    <div key={quote.id} className="upcoming-item" onClick={() => onOpenQuote(quote)}>
                      <div className="upcoming-item-info">
                        <strong>{quote.documentNumber}</strong>
                        <small>{quote.customer.name}</small>
                      </div>
                      <div className={`upcoming-days ${isUrgent ? 'urgent' : ''}`}>
                        <span>{daysLeft}d</span>
                        <small>{isUrgent ? 'Urgent' : 'Left'}</small>
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>
          )}

          <section className="customer-dashboard-panel">
            <div className="customer-panel-heading"><div><h3>Quote pipeline</h3><p>Where your quotes stand</p></div></div>
            <div className="dashboard-pipeline"><div className="dashboard-donut" style={pipelineStyle}><div><strong>{quotes.length}</strong><small>total quotes</small></div></div><div className="dashboard-pipeline-legend"><span><i className="pipeline-approved"/>Approved<b>{statusCounts.approved}</b></span><span><i className="pipeline-awaiting"/>Awaiting reply<b>{statusCounts.awaiting}</b></span><span><i className="pipeline-draft"/>Draft<b>{statusCounts.drafts}</b></span><span><i className="pipeline-other"/>Other<b>{statusCounts.other}</b></span></div></div>
          </section>

          <section className="customer-dashboard-panel">
            <div className="customer-panel-heading"><div><h3>Latest activity</h3><p>A little movement in your workspace</p></div></div>
            {recentActivity.length ? <div className="dashboard-activity-list">{recentActivity.map((quote) => { const verb = quote.status === 'APPROVED' ? 'approved a quote' : quote.status === 'VIEWED' ? 'viewed a quote' : quote.status === 'SENT' ? 'received a quote' : quote.status === 'DECLINED' ? 'declined a quote' : quote.status === 'EXPIRED' ? 'quote expired' : 'draft was updated'; return <button type="button" key={quote.id} className="dashboard-activity-item" onClick={() => onOpenQuote(quote)}><span className={`dashboard-activity-icon activity-${quote.status.toLowerCase()}`}>{quote.status === 'APPROVED' ? '✓' : quote.status === 'VIEWED' ? '◉' : '↗'}</span><span><strong>{quote.customer.name}</strong> {verb}<small>{quote.documentNumber} · {money(quote.total)} · {new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium' }).format(new Date(quote.updatedAt))}</small></span></button> })}</div> : <div className="customer-dashboard-empty compact">Quote activity will appear here.</div>}
          </section>

          <section className="customer-dashboard-panel customer-top-customers">
            <div className="customer-panel-heading"><div><h3>Top customers</h3><p>By approved quote value</p></div><button type="button" className="dashboard-text-link" onClick={onViewCustomers}>View all →</button></div>
            {topCustomers.length ? <div className="dashboard-customer-list">{topCustomers.map(({ customer, value, count }) => <div className="dashboard-customer-row" key={customer.id}><span className="dashboard-customer-avatar">{customer.name.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase()}</span><span className="dashboard-customer-copy"><strong>{customer.name}</strong><small>{count} approved {count === 1 ? 'quote' : 'quotes'}</small></span><b>{money(value)}</b></div>)}</div> : <div className="customer-dashboard-empty compact">Approved customer totals will appear here.</div>}
          </section>
        </aside>
      </div>
    </section>
  )
}
