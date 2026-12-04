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

interface SuppliersResponse {
  suppliers: SupplierCard[]
  total?: number
}

export default function MarketplaceCategoryPage() {
  const parts = window.location.pathname.split('/')
  const rawSlug = decodeURIComponent(parts[2] ?? '')

  // Map URL slugs to the category names stored in the DB
  const SLUG_MAP: Record<string, string> = {
    'bookshops': 'Bookshop / Stationery',
    'construction': 'Construction & contracting',
    'medical': 'Medical / Laboratory Supplies',
    'printing': 'Printing Services',
    'hardware': 'Hardware Store',
    'office': 'Office & Institutional Supplies',
    'food': 'Restaurant / Catering',
    'automotive': 'Auto Repair / Garage',
    'services': 'Consulting & professional services',
    'retail': 'Retail & product sales',
    'electronics': 'Electronics & ICT',
    'agriculture': 'Agrovet / Farm Supplies',
    'fashion': 'Tailoring / Fashion',
    'events': 'Event Planning',
    'photography': 'Photography',
    'salon': 'Salon / Barbershop',
  }

  const category = SLUG_MAP[rawSlug] ?? rawSlug.replace(/-/g, ' ')

  const [suppliers, setSuppliers] = useState<SupplierCard[]>([])
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const pageSize = 20

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    fetch(
      '/api/public/marketplace/suppliers?category=' +
        encodeURIComponent(category) +
        '&page=' +
        page +
        '&limit=' +
        pageSize,
    )
      .then((r) => r.json())
      .then((data: SuppliersResponse) => {
        if (!cancelled) {
          setSuppliers(data.suppliers ?? [])
          setTotal(data.total ?? (data.suppliers ?? []).length)
          setLoading(false)
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [category, page])

  const totalPages = Math.max(1, Math.ceil(total / pageSize))

  // Readable display name from slug
  const displayName = Object.entries(SLUG_MAP).find(([, v]) => v === category)?.[0]
    ?.replace(/-/g, ' ')
    .replace(/\b\w/g, c => c.toUpperCase())
    ?? category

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
          <a href="/marketplace#categories">Categories</a>
          <a href="/business">For businesses</a>
        </div>
        <a href="/" className="mp-nav-signin">Sign in</a>
      </nav>

      <section className="mp-section">
        {/* Breadcrumb */}
        <div className="mp-breadcrumb">
          <a href="/marketplace">Marketplace</a>
          <span aria-hidden="true">›</span>
          <span>{displayName}</span>
        </div>

        <div className="mp-section-header">
          <h1 className="mp-section-title">{displayName}</h1>
        </div>

        {loading && <div className="mp-loading">Loading suppliers…</div>}

        {!loading && suppliers.length === 0 && (
          <div className="mp-empty">
            <p>No verified suppliers in this category yet — check back soon.</p>
            <a className="mp-btn mp-btn-outline" href="/marketplace" style={{ marginTop: 20 }}>
              Back to Marketplace
            </a>
          </div>
        )}

        {!loading && suppliers.length > 0 && (
          <>
            <div className="supplier-grid">
              {suppliers.map((s) => (
                <a
                  key={s.orgId}
                  className="supplier-card"
                  href={'/suppliers/' + s.orgId}
                  style={{ textDecoration: 'none', cursor: 'pointer' }}
                >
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
                  <span className="verified-badge">✓ Verified</span>
                  <div className="supplier-card-actions">
                    <span className="mp-btn mp-btn-outline mp-btn-sm">View profile →</span>
                  </div>
                </a>
              ))}
            </div>

            {totalPages > 1 && (
              <div className="mp-pagination">
                <button
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  ← Previous
                </button>
                <span style={{ fontSize: 13, color: 'var(--blue-muted)', padding: '0 8px' }}>
                  Page {page} of {totalPages}
                </span>
                <button
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next →
                </button>
              </div>
            )}
          </>
        )}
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
            <a href="/marketplace#categories">Categories</a>
          </div>
        </div>
      </footer>
    </div>
  )
}
