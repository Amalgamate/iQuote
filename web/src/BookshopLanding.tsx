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

export default function BookshopLanding() {
  const [suppliers, setSuppliers] = useState<SupplierCard[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    fetch('/api/public/marketplace/suppliers?category=Bookshop%20%2F%20Stationery&limit=12')
      .then((r) => r.json())
      .then((data: { suppliers?: SupplierCard[] }) => {
        if (!cancelled) {
          setSuppliers(data.suppliers ?? [])
          setLoading(false)
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [])

  return (
    <div className="profile-page">
      {/* Nav */}
      <nav className="mp-nav">
        <a href="/" className="mp-nav-brand">
          <span className="mp-nav-brand-mark">iQ</span>
          iQuote Market
        </a>
        <div className="mp-nav-links">
          <a href="/marketplace">Browse</a>
          <a href="/marketplace/bookshops">Bookshops</a>
          <a href="/business">For businesses</a>
        </div>
        <a href="/" className="mp-nav-signin">Sign in</a>
      </nav>

      {/* Hero */}
      <section className="mp-hero">
        <h1>Find your school booklist supplier</h1>
        <p>Submit your child's booklist to a verified bookshop near you. Fast, easy, and no account required.</p>
        <a className="mp-btn mp-btn-primary" href="/marketplace/bookshops/request" style={{ display: 'inline-flex' }}>
          Submit your booklist →
        </a>
      </section>

      {/* 4-Step Explainer */}
      <section className="mp-section how-it-works" style={{ maxWidth: '100%', borderBottom: '1px solid var(--blue-line)' }}>
        <div style={{ maxWidth: 1200, margin: '0 auto', paddingInline: 'clamp(20px, 5vw, 48px)' }}>
          <h2 className="mp-section-title" style={{ textAlign: 'center' }}>How it works</h2>
          <div className="how-steps" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
            <div className="how-step">
              <span className="how-step-num">1</span>
              <h3>Find your bookshop</h3>
              <p>Browse verified bookshops and stationery suppliers in your area.</p>
            </div>
            <div className="how-step">
              <span className="how-step-num">2</span>
              <h3>Submit your request</h3>
              <p>Fill in a short form with your child's school and grade. No account needed.</p>
            </div>
            <div className="how-step">
              <span className="how-step-num">3</span>
              <h3>Bookshop prepares your list</h3>
              <p>The bookshop reviews your request and prepares an itemised quote for you.</p>
            </div>
            <div className="how-step">
              <span className="how-step-num">4</span>
              <h3>Collect or receive delivery</h3>
              <p>Approve the quote and collect in-store or arrange delivery at your convenience.</p>
            </div>
          </div>
        </div>
      </section>

      {/* Supplier listings */}
      <section className="mp-section">
        <div className="mp-section-header">
          <h2 className="mp-section-title">Verified bookshops</h2>
        </div>

        {loading && <div className="mp-loading">Loading bookshops…</div>}

        {!loading && suppliers.length === 0 && (
          <div className="mp-empty">
            <p>No bookshops have joined yet. Check back soon, or submit a general booklist request below.</p>
            <a className="mp-btn mp-btn-primary" href="/marketplace/bookshops/request" style={{ marginTop: 20, display: 'inline-flex' }}>
              Submit your booklist →
            </a>
          </div>
        )}

        {!loading && suppliers.length > 0 && (
          <div className="supplier-grid">
            {suppliers.map((s) => (
              <div className="supplier-card" key={s.orgId}>
                <div className="supplier-card-logo">
                  {s.logoUrl ? <img src={s.logoUrl} alt={s.displayName} /> : '📚'}
                </div>
                <div>
                  <p className="supplier-card-name">{s.displayName}</p>
                  <p className="supplier-card-type">{s.businessType}</p>
                </div>
                {s.country && (
                  <p className="supplier-card-location">📍 {s.country}</p>
                )}
                <span className="verified-badge">✓ Verified</span>
                <div className="supplier-card-actions">
                  <a
                    className="mp-btn mp-btn-primary mp-btn-sm"
                    href={'/marketplace/bookshops/request?shop=' + s.orgId}
                  >
                    Request quote
                  </a>
                  <a
                    className="mp-btn mp-btn-outline mp-btn-sm"
                    href={'/suppliers/' + s.orgId}
                  >
                    View profile
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* CTA */}
      <section className="mp-section" style={{ textAlign: 'center', borderTop: '1px solid var(--blue-line)' }}>
        <h2 className="mp-section-title">Ready to get your booklist?</h2>
        <p style={{ color: 'var(--blue-muted)', fontSize: 14, marginBottom: 24, maxWidth: 460, marginInline: 'auto' }}>
          Submit your request in under 2 minutes. We'll connect you with a verified bookshop.
        </p>
        <a className="mp-btn mp-btn-primary" href="/marketplace/bookshops/request" style={{ display: 'inline-flex' }}>
          Submit your booklist →
        </a>
      </section>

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
