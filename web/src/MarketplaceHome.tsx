import { useState, useEffect } from 'react'
import './Marketplace.css'

interface SupplierCard {
  orgId: string
  displayName: string
  businessType: string
  country: string
  logoUrl: string | null
  description: string | null
  serviceCategories: string[]
}

const CATEGORIES = [
  { slug: 'bookshop-stationery', name: 'Bookshop / Stationery', icon: '📚' },
  { slug: 'hardware', name: 'Hardware Store', icon: '🔧' },
  { slug: 'printing', name: 'Printing Services', icon: '🖨️' },
  { slug: 'pharmacy', name: 'Pharmacy / Chemist', icon: '💊' },
  { slug: 'electronics', name: 'Electronics', icon: '💻' },
  { slug: 'clothing', name: 'Clothing / Fashion', icon: '👔' },
  { slug: 'food-beverage', name: 'Food & Beverage', icon: '🍽️' },
  { slug: 'construction', name: 'Construction', icon: '🏗️' },
  { slug: 'cleaning', name: 'Cleaning Services', icon: '🧹' },
  { slug: 'events', name: 'Events & Catering', icon: '🎉' },
  { slug: 'auto-repair', name: 'Auto Repair', icon: '🚗' },
]

const POPULAR_SEARCHES = ['School books', 'Stationery', 'Printing', 'Hardware', 'Uniforms']

const DEMO_SUPPLIERS: SupplierCard[] = [
  {
    orgId: 'demo-1',
    displayName: '[Example] Nairobi Book Centre',
    businessType: 'Bookshop / Stationery',
    country: 'Kenya',
    logoUrl: null,
    description: 'Example only — not a real listing.',
    serviceCategories: ['Bookshop / Stationery'],
  },
  {
    orgId: 'demo-2',
    displayName: '[Example] Text Book Centre',
    businessType: 'Bookshop / Stationery',
    country: 'Kenya',
    logoUrl: null,
    description: 'Example only — not a real listing.',
    serviceCategories: ['Bookshop / Stationery'],
  },
  {
    orgId: 'demo-3',
    displayName: '[Example] Prestige Bookshop',
    businessType: 'Bookshop / Stationery',
    country: 'Kenya',
    logoUrl: null,
    description: 'Example only — not a real listing.',
    serviceCategories: ['Bookshop / Stationery'],
  },
]

interface Props {
  onNavigateToAuth?: () => void
}

export default function MarketplaceHome({ onNavigateToAuth }: Props) {
  const [searchQuery, setSearchQuery] = useState('')
  const [suppliers, setSuppliers] = useState<SupplierCard[]>([])
  const [suppliersLoaded, setSuppliersLoaded] = useState(false)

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

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault()
    if (searchQuery.trim()) {
      window.location.href = '/marketplace/search?q=' + encodeURIComponent(searchQuery.trim())
    }
  }

  const displayedSuppliers = suppliersLoaded && suppliers.length === 0 ? DEMO_SUPPLIERS : suppliers
  const isDemo = suppliersLoaded && suppliers.length === 0

  return (
    <div className="profile-page">
      {/* Nav */}
      <nav className="mp-nav">
        <a href="/" className="mp-nav-brand">
          <span className="mp-nav-brand-mark">iQ</span>
          iQuote Market
        </a>
        <div className="mp-nav-search">
          <input
            type="search"
            placeholder="Search suppliers, products…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && searchQuery.trim()) {
                window.location.href = '/marketplace/search?q=' + encodeURIComponent(searchQuery.trim())
              }
            }}
          />
        </div>
        <div className="mp-nav-links">
          <a href="/marketplace">Browse</a>
          <a href="/marketplace/bookshops">Bookshops</a>
          <a href="#how-it-works">How it works</a>
          <a href="/business">For businesses</a>
        </div>
        {onNavigateToAuth ? (
          <button className="mp-nav-signin" onClick={onNavigateToAuth} type="button">
            Sign in
          </button>
        ) : (
          <a href="/" className="mp-nav-signin">Sign in</a>
        )}
      </nav>

      {/* Hero */}
      <section className="mp-hero">
        <h1>Find products, services and suppliers</h1>
        <p>Browse verified suppliers across Kenya and East Africa. Get quotes, compare, and do business with confidence.</p>
        <form className="mp-search-box" onSubmit={handleSearch}>
          <input
            type="text"
            placeholder="What are you looking for? e.g. school books, printing…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <button type="submit">Search</button>
        </form>
        <div className="mp-search-tags">
          {POPULAR_SEARCHES.map((term) => (
            <a
              key={term}
              className="mp-search-tag"
              href={'/marketplace/search?q=' + encodeURIComponent(term)}
            >
              {term}
            </a>
          ))}
        </div>
      </section>

      {/* Categories */}
      <section className="mp-section">
        <div className="mp-section-header">
          <h2 className="mp-section-title">Browse by category</h2>
          <a className="mp-section-link" href="/marketplace">View all →</a>
        </div>
        <div className="category-grid">
          {CATEGORIES.map((cat) => (
            <a
              key={cat.slug}
              className="category-card"
              href={'/marketplace/' + cat.slug}
            >
              <span className="category-icon">{cat.icon}</span>
              <span className="category-name">{cat.name}</span>
            </a>
          ))}
        </div>
      </section>

      {/* Featured suppliers */}
      <section className="mp-section" style={{ background: 'var(--blue-canvas-alt)', maxWidth: '100%', borderTop: '1px solid var(--blue-line)', borderBottom: '1px solid var(--blue-line)' }}>
        <div style={{ maxWidth: 1200, margin: '0 auto', paddingInline: 'clamp(20px, 5vw, 48px)' }}>
          <div className="mp-section-header">
            <h2 className="mp-section-title">
              Featured suppliers
              {isDemo && <span className="demo-badge" style={{ marginLeft: 12, verticalAlign: 'middle' }}>Example only</span>}
            </h2>
            <a className="mp-section-link" href="/marketplace">See all suppliers →</a>
          </div>
          {!suppliersLoaded && <div className="mp-loading">Loading suppliers…</div>}
          {suppliersLoaded && (
            <>
              {isDemo && (
                <p style={{ color: 'var(--blue-muted)', fontSize: 13, marginBottom: 20 }}>
                  No suppliers have joined yet. The cards below are examples only — not real businesses.
                </p>
              )}
              <div className="supplier-grid">
                {displayedSuppliers.map((s) => (
                  <div className="supplier-card" key={s.orgId}>
                    <div className="supplier-card-logo">
                      {s.logoUrl ? <img src={s.logoUrl} alt={s.displayName} /> : '🏪'}
                    </div>
                    <div>
                      <p className="supplier-card-name">{s.displayName}</p>
                      <p className="supplier-card-type">{s.businessType}</p>
                    </div>
                    {s.country && (
                      <p className="supplier-card-location">📍 {s.country}</p>
                    )}
                    {isDemo ? (
                      <span className="demo-badge">[Example] Not a real listing</span>
                    ) : (
                      <span className="verified-badge">✓ Verified</span>
                    )}
                    <div className="supplier-card-actions">
                      {!isDemo && (
                        <a
                          className="mp-btn mp-btn-outline mp-btn-sm"
                          href={'/suppliers/' + s.orgId}
                        >
                          View profile
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </section>

      {/* How it works */}
      <section className="mp-section how-it-works" id="how-it-works" style={{ maxWidth: '100%' }}>
        <div style={{ maxWidth: 1200, margin: '0 auto', paddingInline: 'clamp(20px, 5vw, 48px)' }}>
          <h2 className="mp-section-title" style={{ textAlign: 'center' }}>How it works</h2>
          <div className="how-steps">
            <div className="how-step">
              <span className="how-step-num">1</span>
              <h3>Find a supplier</h3>
              <p>Search or browse by category to find verified suppliers near you.</p>
            </div>
            <div className="how-step">
              <span className="how-step-num">2</span>
              <h3>Send your request</h3>
              <p>Fill in a short form with what you need. No account required.</p>
            </div>
            <div className="how-step">
              <span className="how-step-num">3</span>
              <h3>Get your quote</h3>
              <p>The supplier responds with a clear, itemised quote you can review and approve.</p>
            </div>
          </div>
        </div>
      </section>

      {/* CTA Split */}
      <div className="mp-cta-split">
        <div className="mp-cta-panel">
          <h2>I need something</h2>
          <p>Browse school bookshops, hardware stores, printers and more. Submit your request in minutes.</p>
          <a className="mp-btn mp-btn-primary" href="/marketplace/bookshops">Browse bookshops →</a>
        </div>
        <div className="mp-cta-panel" style={{ background: 'var(--blue-canvas-alt)' }}>
          <h2>I offer products or services</h2>
          <p>Join iQuote Market as a verified supplier. Receive customer requests and send professional quotes.</p>
          <a className="mp-btn mp-btn-outline" href="/business">List your business →</a>
        </div>
      </div>

      {/* Footer */}
      <footer className="mp-footer">
        <div className="mp-footer-inner">
          <div>
            <a href="/" className="mp-footer-brand">
              <span style={{ width: 28, height: 28, background: 'var(--blue-primary)', borderRadius: 7, display: 'grid', placeItems: 'center', color: '#fff', fontSize: 10, fontWeight: 800 }}>iQ</span>
              iQuote Market
            </a>
            <p className="mp-footer-copy" style={{ marginTop: 8 }}>Connecting buyers and suppliers across East Africa.</p>
          </div>
          <div className="mp-footer-links">
            <a href="/business">For businesses</a>
            <a href="/marketplace">Browse suppliers</a>
            <a href="/marketplace/bookshops">Bookshops</a>
          </div>
        </div>
      </footer>
    </div>
  )
}
