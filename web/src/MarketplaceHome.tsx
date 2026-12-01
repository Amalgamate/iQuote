import { useState, useEffect, useRef } from 'react'
import './Marketplace.css'

/* ─── Types ────────────────────────────────────────────────────────── */
interface SupplierCard {
  orgId: string
  displayName: string
  businessType: string
  country: string
  logoUrl: string | null
  description: string | null
  serviceCategories: string[]
  verified?: boolean
}

type SourcingState = 'idle' | 'searching' | 'result'

interface AssistantMessage {
  role: 'agent' | 'user'
  text: string
}

/* ─── Demo suppliers (clearly not real businesses) ─────────────── */
const DEMO_SUPPLIERS: SupplierCard[] = [
  {
    orgId: 'demo-1',
    displayName: 'Greenleaf Office Supplies [Demo]',
    businessType: 'Office & Technology',
    country: 'Nairobi, Kenya',
    logoUrl: null,
    description: 'Example only — not a real listing.',
    serviceCategories: ['Office & Technology'],
    verified: false,
  },
  {
    orgId: 'demo-2',
    displayName: 'Buildright Hardware [Demo]',
    businessType: 'Construction',
    country: 'Mombasa, Kenya',
    logoUrl: null,
    description: 'Example only — not a real listing.',
    serviceCategories: ['Construction'],
    verified: false,
  },
  {
    orgId: 'demo-3',
    displayName: 'EduBooks Africa [Demo]',
    businessType: 'Education & Books',
    country: 'Kampala, Uganda',
    logoUrl: null,
    description: 'Example only — not a real listing.',
    serviceCategories: ['Education & Books'],
    verified: false,
  },
]

/* ─── Categories with inline SVG icons ─────────────────────────── */
const CATEGORIES = [
  {
    slug: 'bookshops',
    name: 'Education & Books',
    icon: (
      <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="10" height="14" rx="1" />
        <path d="M7 3v14M13 5h3M13 8h3M13 11h3" />
      </svg>
    ),
  },
  {
    slug: 'construction',
    name: 'Construction',
    icon: (
      <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="10" width="14" height="7" rx="1" />
        <rect x="6" y="6" width="8" height="4" />
        <path d="M8 6V4h4v2" />
      </svg>
    ),
  },
  {
    slug: 'medical',
    name: 'Medical Supplies',
    icon: (
      <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="14" height="14" rx="2" />
        <path d="M10 7v6M7 10h6" />
      </svg>
    ),
  },
  {
    slug: 'printing',
    name: 'Printing & Branding',
    icon: (
      <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <rect x="4" y="8" width="12" height="7" rx="1" />
        <path d="M6 8V5h8v3" />
        <path d="M6 13H4a1 1 0 01-1-1V9a1 1 0 011-1h12a1 1 0 011 1v3a1 1 0 01-1 1h-2" />
        <rect x="6" y="13" width="8" height="4" rx="0.5" />
      </svg>
    ),
  },
  {
    slug: 'hardware',
    name: 'Hardware',
    icon: (
      <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14.5 3.5a3 3 0 00-4.24 4.24L4 14l1.5 1.5 6.26-6.26A3 3 0 0014.5 3.5z" />
        <circle cx="4.5" cy="15.5" r="0.5" fill="currentColor" />
      </svg>
    ),
  },
  {
    slug: 'office',
    name: 'Office & Technology',
    icon: (
      <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <rect x="2" y="3" width="16" height="11" rx="1" />
        <path d="M7 17h6M10 14v3" />
      </svg>
    ),
  },
  {
    slug: 'food',
    name: 'Food & Hospitality',
    icon: (
      <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M7 3v5a3 3 0 006 0V3M10 11v6M13 3v14" />
      </svg>
    ),
  },
  {
    slug: 'automotive',
    name: 'Automotive',
    icon: (
      <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 10l1.5-4h11L17 10" />
        <rect x="2" y="10" width="16" height="5" rx="1" />
        <circle cx="5.5" cy="15.5" r="1.5" />
        <circle cx="14.5" cy="15.5" r="1.5" />
      </svg>
    ),
  },
  {
    slug: 'services',
    name: 'Professional Services',
    icon: (
      <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <rect x="2" y="7" width="16" height="11" rx="1" />
        <path d="M7 7V5a3 3 0 016 0v2" />
      </svg>
    ),
  },
  {
    slug: 'retail',
    name: 'Retail & Wholesale',
    icon: (
      <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 4h12l-1.5 7H5.5L4 4z" />
        <path d="M4 4H2" />
        <circle cx="8" cy="17" r="1" />
        <circle cx="13" cy="17" r="1" />
        <path d="M5.5 11v2a1 1 0 001 1h7a1 1 0 001-1v-2" />
      </svg>
    ),
  },
]

/* ─── Example prompts ───────────────────────────────────────────── */
const EXAMPLE_PROMPTS = [
  'Source school textbooks for Grade 5',
  'Compare a construction BOQ',
  'Find office equipment suppliers',
  'Get quotations for medical supplies',
]

/* ─── Assistant keyword responses ───────────────────────────────── */
function getAssistantReply(input: string): string {
  const lower = input.toLowerCase()
  if (lower.includes('textbook') || lower.includes('book') || lower.includes('school textbook')) {
    return "School textbooks are a great use case. You can upload your booklist directly from the sourcing panel above, or browse our verified bookshops. Want me to point you there?"
  }
  if (lower.includes('construction') || lower.includes('hardware') || lower.includes('boq')) {
    return "For construction supplies, I can help you find hardware suppliers and compare BOQ quotations. Try uploading your BOQ from the sourcing panel."
  }
  if (lower.includes('medical') || lower.includes('clinic') || lower.includes('health')) {
    return "Medical supplies can be sourced through our verified healthcare suppliers. Describe what you need or upload a requirements list."
  }
  return "That sounds like something our marketplace can help with. I'd suggest using the sourcing panel above — you can describe your requirements or upload a document to get started."
}

/* ─── Props ─────────────────────────────────────────────────────── */
interface Props {
  onNavigateToAuth?: () => void
}

/* ─── Component ─────────────────────────────────────────────────── */
export default function MarketplaceHome({ onNavigateToAuth }: Props) {
  const [inputText, setInputText] = useState('')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [sourcingState, setSourcingState] = useState<SourcingState>('idle')
  const [assistantOpen, setAssistantOpen] = useState(false)
  const [assistantMessages, setAssistantMessages] = useState<AssistantMessage[]>([])
  const [assistantInput, setAssistantInput] = useState('')
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [suppliers, setSuppliers] = useState<SupplierCard[]>([])
  const [suppliersLoaded, setSuppliersLoaded] = useState(false)
  const [navSearchQuery, setNavSearchQuery] = useState('')

  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const photoInputRef = useRef<HTMLInputElement>(null)

  /* Inject Inter font if not already present */
  useEffect(() => {
    const existing = document.head.querySelector('link[data-mh-font]')
    if (!existing) {
      const link = document.createElement('link')
      link.rel = 'stylesheet'
      link.setAttribute('data-mh-font', 'inter')
      link.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap'
      document.head.appendChild(link)
    }
  }, [])

  /* Fetch suppliers */
  useEffect(() => {
    let cancelled = false
    fetch('/api/public/marketplace/suppliers?limit=6')
      .then((r) => r.json())
      .then((data: { suppliers?: SupplierCard[] }) => {
        if (!cancelled) {
          setSuppliers(data.suppliers ?? [])
          setSuppliersLoaded(true)
        }
      })
      .catch(() => {
        if (!cancelled) setSuppliersLoaded(true)
      })
    return () => { cancelled = true }
  }, [])

  /* Seed assistant messages on first open */
  useEffect(() => {
    if (assistantOpen && assistantMessages.length === 0) {
      setAssistantMessages([
        { role: 'agent', text: "Hello! I'm your iQuote sourcing assistant. 👋" },
        { role: 'agent', text: "What are you looking to source today? You can describe it, or I can help you get started." },
      ])
    }
  }, [assistantOpen, assistantMessages.length])

  const displayedSuppliers = suppliersLoaded && suppliers.length === 0 ? DEMO_SUPPLIERS : suppliers
  const isDemo = suppliersLoaded && suppliers.length === 0

  /* Handlers */
  const handleNavSearch = (e: React.FormEvent) => {
    e.preventDefault()
    if (navSearchQuery.trim()) {
      window.location.href = '/marketplace/search?q=' + encodeURIComponent(navSearchQuery.trim())
    }
  }

  const handleStartSourcing = () => {
    if (!inputText.trim()) {
      textareaRef.current?.focus()
      return
    }
    setSourcingState('searching')
    setTimeout(() => setSourcingState('result'), 2000)
  }

  const handlePasteList = () => {
    if (textareaRef.current) {
      textareaRef.current.focus()
      textareaRef.current.placeholder = 'Paste your item list here...'
    }
  }

  const handlePromptClick = (prompt: string) => {
    setInputText(prompt)
    setTimeout(() => textareaRef.current?.focus(), 50)
  }

  const handleAssistantSend = (text?: string) => {
    const msg = text ?? assistantInput
    if (!msg.trim()) return
    const userMsg: AssistantMessage = { role: 'user', text: msg }
    setAssistantMessages((prev) => [...prev, userMsg])
    setAssistantInput('')
    setTimeout(() => {
      const reply = getAssistantReply(msg)
      setAssistantMessages((prev) => [
        ...prev,
        { role: 'agent', text: reply },
        { role: 'agent', text: 'To get actual supplier quotations, use the sourcing panel above or create a free account at /business.' },
      ])
    }, 800)
  }

  const handleScrollToPanel = () => {
    document.getElementById('sourcing-panel')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    setTimeout(() => textareaRef.current?.focus(), 400)
  }

  /* ─── Render ─────────────────────────────────────────────────── */
  return (
    <div className="profile-page mh-root">

      {/* ── A. Header ── */}
      <nav className="mh-header" style={{ position: 'sticky' }}>
        <a href="/" className="mh-brand">
          <span className="mh-brand-mark">iQ</span>
          <span className="mh-brand-name">iQuote Market</span>
        </a>

        {/* Centre search — desktop only */}
        <form className="mh-search" onSubmit={handleNavSearch}>
          <span className="mh-search-icon">
            <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8">
              <circle cx="8.5" cy="8.5" r="5.5" />
              <path d="M17 17l-3.5-3.5" strokeLinecap="round" />
            </svg>
          </span>
          <input
            type="search"
            placeholder="Search suppliers, products, services..."
            value={navSearchQuery}
            onChange={(e) => setNavSearchQuery(e.target.value)}
          />
        </form>

        {/* Right nav links — desktop */}
        <nav className="mh-nav-links">
          <a href="/marketplace">Explore</a>
          <a href="/marketplace/bookshops">Categories</a>
          <a href="/marketplace">Suppliers</a>
          <a href="/business">For businesses</a>
        </nav>

        {/* Sign in */}
        {onNavigateToAuth ? (
          <button className="mh-nav-signin" onClick={onNavigateToAuth} type="button">
            Sign in
          </button>
        ) : (
          <a href="/" className="mh-nav-signin">Sign in</a>
        )}

        {/* Hamburger — mobile */}
        <button
          className="mh-hamburger"
          type="button"
          aria-label="Open menu"
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
        >
          <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            {mobileMenuOpen
              ? <><path d="M4 4l12 12M16 4L4 16" /></>
              : <><path d="M3 6h14M3 10h14M3 14h14" /></>
            }
          </svg>
        </button>

        {/* Mobile menu */}
        {mobileMenuOpen && (
          <div className="mh-mobile-menu">
            <div className="mh-mobile-search">
              <input
                type="search"
                placeholder="Search suppliers, products..."
                value={navSearchQuery}
                onChange={(e) => setNavSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && navSearchQuery.trim()) {
                    window.location.href = '/marketplace/search?q=' + encodeURIComponent(navSearchQuery.trim())
                  }
                }}
              />
            </div>
            <a href="/marketplace" onClick={() => setMobileMenuOpen(false)}>Explore</a>
            <a href="/marketplace/bookshops" onClick={() => setMobileMenuOpen(false)}>Categories</a>
            <a href="/marketplace" onClick={() => setMobileMenuOpen(false)}>Suppliers</a>
            <a href="/business" onClick={() => setMobileMenuOpen(false)}>For businesses</a>
            {onNavigateToAuth ? (
              <button
                className="mh-mobile-link"
                type="button"
                onClick={() => { setMobileMenuOpen(false); onNavigateToAuth() }}
              >
                Sign in
              </button>
            ) : (
              <a href="/" onClick={() => setMobileMenuOpen(false)}>Sign in</a>
            )}
          </div>
        )}
      </nav>

      {/* ── B. Hero ── */}
      <section className="mh-hero">
        <span className="mh-hero-eyebrow">AI-Powered Sourcing Network</span>
        <h1 className="mh-hero-headline">
          One request.<br />Multiple suppliers.<br />Better decisions.
        </h1>
        <p className="mh-hero-sub">
          The AI-powered sourcing network for Africa — and beyond. Upload a BOQ, share a photo or describe what you need. iQuote finds the suppliers, collects the quotations and helps you compare.
        </p>

        {/* Sourcing panel */}
        <div id="sourcing-panel" className="mh-sourcing-panel">

          {sourcingState === 'idle' && (
            <>
              <textarea
                ref={textareaRef}
                className="mh-sourcing-textarea"
                placeholder="Describe what you're looking to source..."
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
              />
              <div className="mh-sourcing-toolbar">
                {/* Upload document */}
                <button
                  type="button"
                  className="mh-sourcing-action"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M13 7l-3-3-3 3M10 4v9" />
                    <path d="M4 15v1a2 2 0 002 2h8a2 2 0 002-2v-1" />
                  </svg>
                  Upload document
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.xlsx,.xls,.docx,.doc,.csv"
                  style={{ display: 'none' }}
                  onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                />

                {/* Add photo */}
                <button
                  type="button"
                  className="mh-sourcing-action"
                  onClick={() => photoInputRef.current?.click()}
                >
                  <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="2" y="6" width="16" height="11" rx="1.5" />
                    <circle cx="10" cy="12" r="3" />
                    <path d="M7 6l1-2h4l1 2" />
                  </svg>
                  Add photo
                </button>
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                />

                {/* Paste list */}
                <button
                  type="button"
                  className="mh-sourcing-action"
                  onClick={handlePasteList}
                >
                  <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="5" y="4" width="10" height="13" rx="1" />
                    <path d="M8 4V3h4v1" />
                    <path d="M8 9h4M8 12h4M8 15h2" />
                  </svg>
                  Paste list
                </button>

                {/* Submit */}
                <button
                  type="button"
                  className="mh-sourcing-submit"
                  onClick={handleStartSourcing}
                >
                  Start sourcing →
                </button>
              </div>

              {/* Selected file indicator */}
              {selectedFile && (
                <div className="mh-sourcing-file-name">
                  📎 {selectedFile.name}
                </div>
              )}
            </>
          )}

          {sourcingState === 'searching' && (
            <div className="mh-sourcing-searching">
              <div className="mh-spinner" />
              <p>Finding relevant suppliers for your request...</p>
            </div>
          )}

          {sourcingState === 'result' && (
            <div className="mh-sourcing-result">
              <p>Your request has been prepared. Create a free account to send it to suppliers and receive quotations.</p>
              <div className="mh-result-actions">
                <a href="/business" className="mh-result-link-primary">Create account →</a>
                <a href="/marketplace" className="mh-result-link-outline">Browse suppliers →</a>
              </div>
            </div>
          )}
        </div>

        {/* Hint line */}
        <p className="mh-sourcing-hint">PDF, Excel, Word, images and more · Start without creating an account</p>

        {/* Example prompts */}
        <div className="mh-prompts">
          <span className="mh-prompts-label">Try:</span>
          {EXAMPLE_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              className="mh-prompt-item"
              onClick={() => handlePromptClick(prompt)}
            >
              {prompt} →
            </button>
          ))}
        </div>
      </section>

      {/* ── C. Process strip ── */}
      <section className="mh-process">
        <div className="mh-process-inner">
          {[
            { n: '1', title: 'Share your requirements', desc: 'Describe what you need, upload a document, or paste a list.' },
            { n: '2', title: 'We find relevant suppliers', desc: 'iQuote identifies verified suppliers who can fulfil your request.' },
            { n: '3', title: 'Compare quotations', desc: 'Review proposals side by side and select the best offer.' },
          ].map((step) => (
            <div key={step.n} className="mh-process-step">
              <span className="mh-process-num">{step.n}</span>
              <div>
                <h3>{step.title}</h3>
                <p>{step.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ── D. Categories ── */}
      <section className="mh-categories-section">
        <div className="mh-section-header">
          <h2 className="mh-section-title">Explore by category</h2>
          <a className="mh-section-link" href="/marketplace">View all →</a>
        </div>
        <div className="mh-category-grid">
          {CATEGORIES.map((cat) => (
            <a
              key={cat.slug}
              className="mh-category-card"
              href={'/marketplace/' + cat.slug}
            >
              <span className="mh-category-icon">{cat.icon}</span>
              <span className="mh-category-name">{cat.name}</span>
            </a>
          ))}
        </div>
      </section>

      {/* ── E. Supplier cards ── */}
      <section className="mh-suppliers-section">
        <div className="mh-suppliers-inner">
          <div className="mh-section-header">
            <h2 className="mh-section-title">
              Discover suppliers
              {isDemo && (
                <span className="mh-demo-badge" style={{ marginLeft: 10, verticalAlign: 'middle' }}>
                  Example only
                </span>
              )}
            </h2>
            <a className="mh-section-link" href="/marketplace">See all suppliers →</a>
          </div>

          {!suppliersLoaded && (
            <div style={{ padding: '32px', textAlign: 'center', color: '#9ca3af', fontSize: '0.875rem' }}>
              Loading suppliers…
            </div>
          )}

          {suppliersLoaded && isDemo && (
            <p style={{ color: '#9ca3af', fontSize: '0.82rem', marginBottom: 20 }}>
              No suppliers have joined yet. The cards below are examples only — not real businesses.
            </p>
          )}

          {suppliersLoaded && (
            <div className="mh-supplier-grid">
              {displayedSuppliers.map((s) => (
                <div className="mh-supplier-card" key={s.orgId}>
                  <div className="mh-supplier-card-top">
                    <div className="mh-supplier-logo">
                      {s.logoUrl
                        ? <img src={s.logoUrl} alt={s.displayName} />
                        : s.displayName.charAt(0)}
                    </div>
                    <div>
                      <p className="mh-supplier-name">{s.displayName}</p>
                      <p className="mh-supplier-type">{s.businessType}</p>
                    </div>
                  </div>

                  {s.country && (
                    <p className="mh-supplier-location">
                      <svg width="12" height="12" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M10 2a6 6 0 016 6c0 4-6 10-6 10S4 12 4 8a6 6 0 016-6z" />
                        <circle cx="10" cy="8" r="2" />
                      </svg>
                      {s.country}
                    </p>
                  )}

                  {s.description && (
                    <p className="mh-supplier-desc">{s.description}</p>
                  )}

                  <div className="mh-supplier-footer">
                    {s.verified === true && (
                      <span className="mh-verified-badge">✓ Verified</span>
                    )}
                    {isDemo && (
                      <span className="mh-demo-badge">[Demo]</span>
                    )}
                    {!isDemo && (
                      <a
                        className="mh-view-profile"
                        href={'/marketplace/suppliers/' + s.orgId}
                      >
                        View profile →
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ── F. From document to decision ── */}
      <section className="mh-how-section">
        <h2 className="mh-how-title">From a document to a decision</h2>
        <p className="mh-how-sub">See how iQuote turns your requirements into supplier quotations.</p>
        <div className="mh-how-steps">

          <div className="mh-how-step">
            <div className="mh-how-step-icon">
              <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M10 3v10M6 9l4-6 4 6" />
                <path d="M4 15v1a2 2 0 002 2h8a2 2 0 002-2v-1" />
              </svg>
            </div>
            <h4>Upload your requirements</h4>
            <p>Share a document, photo, or description of what you need.</p>
          </div>

          <div className="mh-how-step">
            <div className="mh-how-step-icon">
              <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 6h12M4 10h8M4 14h6" />
              </svg>
            </div>
            <h4>iQuote structures your list</h4>
            <p>Your request is turned into a structured item schedule.</p>
          </div>

          <div className="mh-how-step">
            <div className="mh-how-step-icon">
              <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M17 3L3 10l5 2 2 5 7-14z" />
              </svg>
            </div>
            <h4>Suppliers receive your request</h4>
            <p>Relevant verified suppliers are notified of your sourcing need.</p>
          </div>

          <div className="mh-how-step">
            <div className="mh-how-step-icon">
              <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="10" width="4" height="7" />
                <rect x="8" y="6" width="4" height="11" />
                <rect x="13" y="3" width="4" height="14" />
              </svg>
            </div>
            <h4>You compare and decide</h4>
            <p>Review quotations side by side and select your preferred offer.</p>
          </div>

        </div>
      </section>

      {/* ── G. Entry points ── */}
      <section className="mh-cta-section">
        <div className="mh-cta-grid">
          <div className="mh-cta-card mh-cta-card-primary">
            <span className="mh-cta-eyebrow">FOR BUYERS</span>
            <h3>I need to source</h3>
            <p>Let iQuote find the right suppliers and help you compare quotations.</p>
            <button
              type="button"
              className="mh-cta-btn-primary"
              onClick={handleScrollToPanel}
            >
              Start sourcing
            </button>
          </div>
          <div className="mh-cta-card">
            <span className="mh-cta-eyebrow">FOR SUPPLIERS</span>
            <h3>I supply products or services</h3>
            <p>Join iQuote Market and connect with customers actively looking for what you offer.</p>
            <a href="/business" className="mh-cta-btn-outline">List your business</a>
          </div>
        </div>
      </section>

      {/* ── H. Footer ── */}
      <footer className="mh-footer">
        <div className="mh-footer-inner">
          <a href="/" className="mh-footer-brand">iQ Market</a>
          <nav className="mh-footer-links">
            <a href="/marketplace">About</a>
            <a href="/marketplace">How it works</a>
            <a href="/business">For suppliers</a>
            <a href="/privacy">Privacy</a>
            <a href="/terms">Terms</a>
          </nav>
          <p className="mh-footer-copy">© {new Date().getFullYear()} iQuote Market. All rights reserved.</p>
        </div>
      </footer>

      {/* ── Floating assistant ── */}
      <button
        type="button"
        className="mh-assistant-fab"
        onClick={() => setAssistantOpen(!assistantOpen)}
        aria-label="Ask iQuote assistant"
      >
        ✦ Ask iQuote
      </button>

      {assistantOpen && (
        <div className="mh-assistant-panel" role="dialog" aria-label="iQuote Assistant">
          <div className="mh-assistant-header">
            <h4>iQuote Assistant</h4>
            <button
              type="button"
              className="mh-assistant-close"
              onClick={() => setAssistantOpen(false)}
              aria-label="Close assistant"
            >
              ×
            </button>
          </div>

          <div className="mh-assistant-messages">
            {assistantMessages.map((msg, i) => (
              <div
                key={i}
                className={msg.role === 'agent' ? 'mh-msg-agent' : 'mh-msg-user'}
              >
                {msg.text}
              </div>
            ))}
          </div>

          {/* Quick replies — only shown before user has sent a message */}
          {assistantMessages.every((m) => m.role === 'agent') && (
            <div className="mh-quick-replies">
              {['School textbooks', 'Construction materials', 'Medical supplies', 'Something else'].map((qr) => (
                <button
                  key={qr}
                  type="button"
                  className="mh-quick-reply"
                  onClick={() => handleAssistantSend(qr)}
                >
                  {qr}
                </button>
              ))}
            </div>
          )}

          <div className="mh-assistant-input-row">
            <input
              type="text"
              className="mh-assistant-input"
              placeholder="Ask about sourcing..."
              value={assistantInput}
              onChange={(e) => setAssistantInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleAssistantSend()
              }}
            />
            <button
              type="button"
              className="mh-assistant-send"
              onClick={() => handleAssistantSend()}
            >
              Send
            </button>
          </div>
        </div>
      )}

    </div>
  )
}
