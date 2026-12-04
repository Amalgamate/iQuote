import { useState, useEffect, useRef } from 'react'
import './Marketplace.css'
import { Icon } from './ScopeRequestForm'

/* ─── Types ─────────────────────────────────────────────────────── */
interface SupplierCard {
  orgId: string
  organisationId?: string
  displayName: string
  businessType: string
  country: string
  logoUrl: string | null
  description: string | null
  serviceCategories: string[]
  verified?: boolean
}

/** One tile per scope, read from /api/public/scopes so the server list is the single source of truth. */
interface ScopeTile {
  slug: string
  requestSlug: string
  label: string
  heroIcon: string
}

type SourcingState = 'idle' | 'searching'

interface AssistantMessage {
  role: 'agent' | 'user'
  text: string
}

/* ─── Demo suppliers ─────────────────────────────────────────────── */
const DEMO_SUPPLIERS: SupplierCard[] = [
  { orgId: 'demo-1', displayName: 'Greenleaf Office Supplies', businessType: 'Office & Technology', country: 'Nairobi, Kenya', logoUrl: null, description: 'Office furniture, stationery and ICT equipment.', serviceCategories: [], verified: false },
  { orgId: 'demo-2', displayName: 'Buildright Hardware', businessType: 'Construction', country: 'Mombasa, Kenya', logoUrl: null, description: 'Building materials, tools and hardware supplies.', serviceCategories: [], verified: false },
  { orgId: 'demo-3', displayName: 'Brightprint Studio', businessType: 'Printing & Branding', country: 'Kampala, Uganda', logoUrl: null, description: 'Printing, signage and branded merchandise.', serviceCategories: [], verified: false },
]


/* ─── Tiles load from /api/public/scopes ───────────────────────────────────────────── */

/* ─── Example prompts ────────────────────────────────────────────── */
const EXAMPLE_PROMPTS = [
  'Get quotations for printing and branding',
  'Compare a construction BOQ',
  'Find office equipment suppliers',
  'Get quotations for medical supplies',
]

/* ─── 4-step process ─────────────────────────────────────────────── */
const PROCESS_STEPS = [
  {
    num: '01',
    title: 'Tell us what you need',
    desc: 'Submit your procurement request in seconds.',
    icon: <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>,
  },
  {
    num: '02',
    title: 'We find the best suppliers',
    desc: 'AI matches you with verified and relevant suppliers.',
    icon: <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35M11 8v3l2 2"/></svg>,
  },
  {
    num: '03',
    title: 'Compare quotations',
    desc: 'We collect and organise quotations for you.',
    icon: <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="12" width="4" height="9"/><rect x="10" y="7" width="4" height="14"/><rect x="17" y="3" width="4" height="18"/></svg>,
  },
  {
    num: '04',
    title: 'Choose and connect',
    desc: 'Connect with your preferred supplier and move forward.',
    icon: <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>,
  },
]

/* ─── Assistant helpers ──────────────────────────────────────────── */


/* ─── Component ──────────────────────────────────────────────────── */
interface Props { onNavigateToAuth?: () => void }

export default function MarketplaceHome({ onNavigateToAuth }: Props) {
  const [inputText, setInputText] = useState('')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [sourcingState, setSourcingState] = useState<SourcingState>('idle')
  const [sourcingError, setSourcingError] = useState('')
  const [assistantOpen, setAssistantOpen] = useState(false)
  const [assistantMessages, setAssistantMessages] = useState<AssistantMessage[]>([])
  const [assistantInput, setAssistantInput] = useState('')
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [suppliers, setSuppliers] = useState<SupplierCard[]>([])
  const [scopeTiles, setScopeTiles] = useState<ScopeTile[]>([])
  const [suppliersLoaded, setSuppliersLoaded] = useState(false)
  const [navSearchQuery, setNavSearchQuery] = useState('')

  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const photoInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let cancelled = false
    fetch('/api/public/marketplace/suppliers?limit=6')
      .then(r => r.json())
      .then((d: { suppliers?: SupplierCard[] }) => { if (!cancelled) { setSuppliers(d.suppliers ?? []); setSuppliersLoaded(true) } })
      .catch(() => { if (!cancelled) setSuppliersLoaded(true) })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    let cancelled = false
    fetch('/api/public/scopes')
      .then((response) => response.json())
      .then((data: { scopes?: ScopeTile[] }) => { if (!cancelled) setScopeTiles(data.scopes ?? []) })
      .catch(() => { if (!cancelled) setScopeTiles([]) })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (assistantOpen && assistantMessages.length === 0) {
      setAssistantMessages([
        { role: 'agent', text: "Hello! I'm your iQuote sourcing assistant. 👋" },
        { role: 'agent', text: "What are you looking to source today?" },
      ])
    }
  }, [assistantOpen, assistantMessages.length])

  const displayedSuppliers = suppliersLoaded && suppliers.length === 0 ? DEMO_SUPPLIERS : suppliers
  const isDemo = suppliersLoaded && suppliers.length === 0

  const handleNavSearch = (e: React.FormEvent) => {
    e.preventDefault()
    if (navSearchQuery.trim()) window.location.href = '/marketplace/search?q=' + encodeURIComponent(navSearchQuery.trim())
  }

  const handleStartSourcing = async () => {
    if (!inputText.trim() && !selectedFile) {
      textareaRef.current?.focus()
      return
    }
    setSourcingError('')
    setSourcingState('searching')
    try {
      const body = new FormData()
      if (inputText.trim()) body.append('text', inputText.trim())
      if (selectedFile) body.append('document', selectedFile)
      const response = await fetch('/api/public/marketplace/source-preview', { method: 'POST', body, credentials: 'include' })
      const result = await response.json().catch(() => ({})) as { message?: string }
      if (!response.ok) throw new Error(result.message || 'Could not read this sourcing request.')
      sessionStorage.setItem('iquote_pending_sourcing_request', JSON.stringify(result))
      window.location.href = '/marketplace/source'
    } catch (error) {
      setSourcingError(error instanceof Error ? error.message : 'Could not prepare this request. Try again or paste the list.')
      setSourcingState('idle')
    }
  }

  const handlePasteList = () => {
    if (textareaRef.current) { textareaRef.current.focus(); textareaRef.current.placeholder = 'Paste your item list here...' }
  }

  const handlePromptClick = (prompt: string) => {
    setInputText(prompt)
    setTimeout(() => textareaRef.current?.focus(), 50)
  }

  const handleAssistantSend = (text?: string) => {
    const msg = text ?? assistantInput
    if (!msg.trim()) return
    setAssistantMessages(prev => [...prev, { role: 'user', text: msg }])
    setAssistantInput('')
    setInputText(msg)
    setAssistantMessages(prev => [...prev, { role: 'agent', text: 'I’ve added that to your sourcing request. Start sourcing to have iQuote structure the details and find matching verified suppliers on the platform.' }])
  }

  const handleScrollToPanel = () => {
    document.getElementById('sourcing-panel')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    setTimeout(() => textareaRef.current?.focus(), 400)
  }

  /* ─── Render ─────────────────────────────────────────────────── */
  return (
    <div className="mh-root">

      {/* ══ NAVIGATION ══════════════════════════════════════════════ */}
      <header className="mh-header">
        <a href="/" className="mh-brand">
          <span className="mh-brand-mark">iQ</span>
          <span className="mh-brand-sep"> </span>
          <span className="mh-brand-name">Market</span>
        </a>

        <form className="mh-search" onSubmit={handleNavSearch}>
          <svg className="mh-search-icon-svg" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <circle cx="8.5" cy="8.5" r="5.5"/><path d="M17 17l-3.5-3.5"/>
          </svg>
          <input type="search" placeholder="Search suppliers, products, services..." value={navSearchQuery} onChange={e => setNavSearchQuery(e.target.value)} />
        </form>

        <nav className="mh-nav-links">
          <a href="/marketplace">Explore</a>
          <a href="/marketplace#categories">Categories</a>
          <a href="/marketplace">Suppliers</a>
          <a href="/business">For businesses</a>
        </nav>

        {onNavigateToAuth
          ? <button className="mh-nav-signin" onClick={onNavigateToAuth} type="button">Sign in</button>
          : <a href="/business?screen=login" className="mh-nav-signin">Sign in</a>}

        <button className="mh-hamburger" type="button" aria-label="Open menu" onClick={() => setMobileMenuOpen(o => !o)}>
          <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            {mobileMenuOpen
              ? <><path d="M4 4l12 12"/><path d="M16 4L4 16"/></>
              : <><path d="M3 6h14"/><path d="M3 10h14"/><path d="M3 14h14"/></>}
          </svg>
        </button>

        {mobileMenuOpen && (
          <div className="mh-mobile-menu">
            <div className="mh-mobile-search-row">
              <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <circle cx="8.5" cy="8.5" r="5.5"/><path d="M17 17l-3.5-3.5"/>
              </svg>
              <input type="search" placeholder="Search..." value={navSearchQuery} onChange={e => setNavSearchQuery(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && navSearchQuery.trim()) window.location.href = '/marketplace/search?q=' + encodeURIComponent(navSearchQuery.trim()) }} />
            </div>
            {['Explore|/marketplace','Categories|/marketplace#categories','Suppliers|/marketplace','For businesses|/business','Sign in|/business?screen=login'].map(item => {
              const [label, href] = item.split('|')
              return <a key={label} href={href} className="mh-mobile-link" onClick={() => setMobileMenuOpen(false)}>{label}</a>
            })}
          </div>
        )}
      </header>

      {/* ══ HERO — two-column ════════════════════════════════════════ */}
      <section className="mh-hero2">
        <div className="mh-hero2-left">
          <span className="mh-hero-eyebrow">AI-Powered Sourcing · Africa &amp; Beyond</span>
          <h1 className="mh-hero2-headline">
            We find the right suppliers.<br />
            <span className="mh-headline-accent">You make the best decision.</span>
          </h1>
          <p className="mh-hero2-sub">
            One request connects you to multiple verified suppliers. We collect, compare and help you choose with confidence.
          </p>
          <div className="mh-hero2-actions">
            <button className="mh-cta-btn-primary" type="button" onClick={handleScrollToPanel}>Start sourcing →</button>
            <a href="/marketplace" className="mh-hero2-browse">Browse suppliers</a>
          </div>
          <p className="mh-hero2-note">No account required to get started.</p>
        </div>
        <div className="mh-hero2-right">
          <div className="mh-hero2-img-wrap">
            <img src="/iq-bot.png" alt="iQ — AI-powered sourcing assistant" className="mh-hero2-img" />
          </div>
        </div>
      </section>

      {/* ══ SOURCING INPUT ════════════════════════════════════════════ */}
      <section className="mh-sourcing-section" id="sourcing-panel">
        <div className="mh-sourcing-container">
          <div className="mh-sourcing-header">
            <h2 className="mh-sourcing-title">What do you need to source?</h2>
            <p className="mh-sourcing-subtitle">Be specific for better matches.</p>
          </div>

          <div className="mh-sourcing-panel">
            {sourcingState === 'idle' && (<>
              <textarea
                ref={textareaRef}
                className="mh-sourcing-textarea"
                placeholder="Describe what you need (e.g. office chairs, building materials, clinic supplies, printing...)"
                value={inputText}
                onChange={e => setInputText(e.target.value)}
                rows={4}
              />
              <div className="mh-sourcing-toolbar">
                <button type="button" className="mh-sourcing-action" onClick={() => fileInputRef.current?.click()}>
                  <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M10 3v10M6 7l4-4 4 4"/><path d="M4 15v1a2 2 0 002 2h8a2 2 0 002-2v-1"/>
                  </svg>
                  Upload document
                </button>
                <input ref={fileInputRef} type="file" accept=".pdf,.xlsx,.xls,.docx,.doc,.csv" style={{ display: 'none' }} onChange={e => setSelectedFile(e.target.files?.[0] ?? null)} />

                <button type="button" className="mh-sourcing-action" onClick={() => photoInputRef.current?.click()}>
                  <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="2" y="6" width="16" height="11" rx="1.5"/><circle cx="10" cy="12" r="3"/><path d="M7 6l1-2h4l1 2"/>
                  </svg>
                  Add photo
                </button>
                <input ref={photoInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={e => setSelectedFile(e.target.files?.[0] ?? null)} />

                <button type="button" className="mh-sourcing-action" onClick={handlePasteList}>
                  <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="5" y="4" width="10" height="13" rx="1"/><path d="M8 4V3h4v1"/><path d="M8 9h4M8 12h4M8 15h2"/>
                  </svg>
                  Paste list
                </button>

                <button type="button" className="mh-sourcing-submit" onClick={handleStartSourcing}>
                  Start sourcing →
                </button>
              </div>
              {selectedFile && <div className="mh-sourcing-file-name">📎 {selectedFile.name}</div>}
              {sourcingError && <p className="mh-sourcing-error" role="alert" style={{ color: '#a33131', fontSize: 12 }}>{sourcingError}</p>}
            </>)}

            {sourcingState === 'searching' && (
              <div className="mh-sourcing-searching">
                <div className="mh-spinner" />
                <p>Finding relevant suppliers for your request...</p>
              </div>
            )}


          </div>

          <p className="mh-sourcing-hint">PDF, Excel, CSV, and clear photos · Preview suppliers before signing in.</p>

          <div className="mh-prompts">
            <span className="mh-prompts-label">Try:</span>
            {EXAMPLE_PROMPTS.map(prompt => (
              <button key={prompt} type="button" className="mh-prompt-item" onClick={() => handlePromptClick(prompt)}>{prompt}</button>
            ))}
          </div>
        </div>
      </section>

      {/* ══ 4-STEP PROCESS ═══════════════════════════════════════════ */}
      <section className="mh-steps-section">
        <div className="mh-steps-inner">
          <h2 className="mh-steps-title">How iQuote Market works</h2>
          <p className="mh-steps-sub">From requirement to quotation in four simple steps.</p>
          <div className="mh-steps-grid">
            {PROCESS_STEPS.map((step, i) => (
              <div key={step.num} className="mh-step">
                {i < PROCESS_STEPS.length - 1 && <span className="mh-step-arrow">→</span>}
                <div className="mh-step-icon-wrap">{step.icon}</div>
                <span className="mh-step-num">{step.num}</span>
                <h3 className="mh-step-title">{step.title}</h3>
                <p className="mh-step-desc">{step.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ══ TRUST / INDUSTRIES ═══════════════════════════════════════ */}
      <section className="mh-trust-section">
        <div className="mh-trust-inner">
          <p className="mh-trust-headline">Trusted by businesses and organisations across Africa and beyond.</p>
          <div className="mh-trust-grid">
            {scopeTiles.slice(0, 6).map((scope) => (
              <div key={scope.slug} className="mh-trust-item">
                <span className="mh-trust-icon"><Icon path={scope.heroIcon} size={26} /></span>
                <span className="mh-trust-name">{scope.label}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ══ CATEGORY GRID ════════════════════════════════════════════ */}
      <section className="mh-categories-section" id="categories">
        <div className="mh-section-header">
          <h2 className="mh-section-title">Explore by industry</h2>
          <a className="mh-section-link" href="/marketplace">View all →</a>
        </div>
        <div className="mh-category-grid">
          {scopeTiles.map((scope) => (
            <a key={scope.slug} className="mh-category-card" href={'/marketplace/' + scope.slug}>
              <span className="mh-category-icon"><Icon path={scope.heroIcon} size={22} /></span>
              <span className="mh-category-name">{scope.label}</span>
            </a>
          ))}
        </div>
      </section>

      {/* ══ SUPPLIERS ════════════════════════════════════════════════ */}
      <section className="mh-suppliers-section">
        <div className="mh-suppliers-inner">
          <div className="mh-section-header">
            <h2 className="mh-section-title">
              Discover suppliers
              {isDemo && <span className="mh-demo-badge" style={{ marginLeft: 8 }}>Examples only</span>}
            </h2>
            <a className="mh-section-link" href="/marketplace">See all →</a>
          </div>
          {!suppliersLoaded && <p className="mh-loading">Loading suppliers…</p>}
          {suppliersLoaded && isDemo && <p className="mh-demo-notice">No suppliers have joined yet. The cards below are examples — not real businesses.</p>}
          {suppliersLoaded && (
            <div className="mh-supplier-grid">
              {displayedSuppliers.map(s => {
                const orgId = s.orgId || s.organisationId || ''
                return (
                  <div className="mh-supplier-card" key={orgId || s.displayName}>
                    <div className="mh-supplier-card-top">
                      <div className="mh-supplier-logo">
                        {s.logoUrl ? <img src={s.logoUrl} alt={s.displayName} /> : s.displayName.charAt(0)}
                      </div>
                      <div className="mh-supplier-info">
                        <p className="mh-supplier-name">{s.displayName}</p>
                        <p className="mh-supplier-type">{s.businessType}</p>
                      </div>
                    </div>
                    {s.country && (
                      <p className="mh-supplier-location">
                        <svg viewBox="0 0 20 20" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M10 2a6 6 0 016 6c0 4-6 10-6 10S4 12 4 8a6 6 0 016-6z"/><circle cx="10" cy="8" r="2"/></svg>
                        {s.country}
                      </p>
                    )}
                    {s.description && <p className="mh-supplier-desc">{s.description}</p>}
                    <div className="mh-supplier-footer">
                      {s.verified === true && !isDemo && <span className="mh-verified-badge">✓ Verified</span>}
                      {isDemo && <span className="mh-demo-badge">[Demo]</span>}
                      {!isDemo && orgId && <a className="mh-view-profile" href={'/suppliers/' + orgId}>View profile →</a>}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </section>

      {/* ══ CTA SPLIT ════════════════════════════════════════════════ */}
      <section className="mh-cta-section">
        <div className="mh-cta-grid">
          <div className="mh-cta-card mh-cta-card-primary">
            <span className="mh-cta-eyebrow">FOR BUYERS</span>
            <h3>I need to source</h3>
            <p>Let iQuote find the right suppliers and help you compare quotations.</p>
            <button type="button" className="mh-cta-btn-primary" onClick={handleScrollToPanel}>Start sourcing</button>
          </div>
          <div className="mh-cta-card">
            <span className="mh-cta-eyebrow">FOR SUPPLIERS</span>
            <h3>I supply products or services</h3>
            <p>Join iQuote Market and connect with customers actively looking for what you offer.</p>
            <a href="/business" className="mh-cta-btn-outline">List your business</a>
          </div>
        </div>
      </section>

      {/* ══ FOOTER ═══════════════════════════════════════════════════ */}
      <footer className="mh-footer">
        <div className="mh-footer-inner">
          <a href="/" className="mh-footer-brand">iQuote Market</a>
          <nav className="mh-footer-links">
            <a href="/marketplace">How it works</a>
            <a href="/business">For suppliers</a>
            <a href="/business?screen=login">Sign in</a>
          </nav>
          <p className="mh-footer-copy">© {new Date().getFullYear()} iQuote Market</p>
        </div>
      </footer>

      {/* ══ FLOATING ASSISTANT ═══════════════════════════════════════ */}
      <button type="button" className="mh-assistant-fab" onClick={() => setAssistantOpen(o => !o)} aria-label="Ask iQuote assistant">
        <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 10c0 3.866-3.582 7-8 7a8.996 8.996 0 01-3.286-.62L2 18l1.306-3.496A6.76 6.76 0 012 10c0-3.866 3.582-7 8-7s8 3.134 8 7z"/>
        </svg>
        Ask iQuote
      </button>

      {assistantOpen && (
        <div className="mh-assistant-panel" role="dialog" aria-label="iQuote Assistant">
          <div className="mh-assistant-header">
            <h4>iQuote Assistant</h4>
            <button type="button" className="mh-assistant-close" onClick={() => setAssistantOpen(false)} aria-label="Close">×</button>
          </div>
          <div className="mh-assistant-messages">
            {assistantMessages.map((msg, i) => (
              <div key={i} className={msg.role === 'agent' ? 'mh-msg-agent' : 'mh-msg-user'}>{msg.text}</div>
            ))}
          </div>
          {assistantMessages.every(m => m.role === 'agent') && (
            <div className="mh-quick-replies">
              {['Office equipment', 'Construction materials', 'Medical supplies', 'Something else'].map(qr => (
                <button key={qr} type="button" className="mh-quick-reply" onClick={() => handleAssistantSend(qr)}>{qr}</button>
              ))}
            </div>
          )}
          <div className="mh-assistant-input-row">
            <input
              className="mh-assistant-input"
              placeholder="Type your question..."
              value={assistantInput}
              onChange={e => setAssistantInput(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') handleAssistantSend() }}
            />
            <button type="button" className="mh-assistant-send" onClick={() => handleAssistantSend()} aria-label="Send">
              <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M19 10H1M13 4l6 6-6 6"/>
              </svg>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
