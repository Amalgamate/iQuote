import { useState, useEffect } from 'react'
import './Marketplace.css'

interface ServiceItem {
  name: string
  description: string | null
  defaultPrice: number | null
  unit: string | null
  category: string | null
}

interface SupplierProfile {
  orgId: string
  displayName: string
  businessType: string
  country: string
  logoUrl: string | null
  description: string | null
  serviceCategories: string[]
  coverageAreas: string[]
  website: string | null
  items: ServiceItem[]
}

type LoadState = 'loading' | 'notfound' | 'error' | 'ready'

function groupByCategory(items: ServiceItem[]): Record<string, ServiceItem[]> {
  const groups: Record<string, ServiceItem[]> = {}
  for (const item of items) {
    const key = item.category ?? 'Other'
    if (!groups[key]) groups[key] = []
    groups[key].push(item)
  }
  return groups
}

function isBookshopCategory(cats: string[]): boolean {
  return cats.some((c) =>
    c.toLowerCase().includes('book') || c.toLowerCase().includes('stationery'),
  )
}

export default function SupplierPublicProfile() {
  const match = window.location.pathname.match(/^\/suppliers\/([^/]+)/)
  const orgId = match?.[1] ?? ''

  const [state, setState] = useState<LoadState>('loading')
  const [profile, setProfile] = useState<SupplierProfile | null>(null)

  useEffect(() => {
    if (!orgId) {
      setState('notfound')
      return
    }

    let cancelled = false
    fetch('/api/public/marketplace/suppliers/' + orgId)
      .then(async (r) => {
        if (r.status === 404) {
          if (!cancelled) setState('notfound')
          return
        }
        if (!r.ok) {
          if (!cancelled) setState('error')
          return
        }
        const data = (await r.json()) as SupplierProfile
        if (!cancelled) {
          setProfile(data)
          setState('ready')
        }
      })
      .catch(() => {
        if (!cancelled) setState('error')
      })

    return () => { cancelled = true }
  }, [orgId])

  const Nav = () => (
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
  )

  if (state === 'loading') {
    return (
      <div className="profile-page">
        <Nav />
        <div className="mp-loading" style={{ paddingTop: 80 }}>Loading supplier profile…</div>
      </div>
    )
  }

  if (state === 'notfound') {
    return (
      <div className="profile-page">
        <Nav />
        <div className="enquiry-confirmation" style={{ paddingTop: 80 }}>
          <span className="confirm-icon">🔍</span>
          <h2>Supplier not found</h2>
          <p>This supplier profile doesn't exist or may have been removed.</p>
          <a className="mp-btn mp-btn-primary" href="/marketplace">
            Back to Marketplace
          </a>
        </div>
      </div>
    )
  }

  if (state === 'error' || !profile) {
    return (
      <div className="profile-page">
        <Nav />
        <div className="enquiry-confirmation" style={{ paddingTop: 80 }}>
          <span className="confirm-icon">⚠️</span>
          <h2>Something went wrong</h2>
          <p>We couldn't load this supplier profile. Please try again later.</p>
          <a className="mp-btn mp-btn-outline" href="/marketplace">
            Back to Marketplace
          </a>
        </div>
      </div>
    )
  }

  const grouped = groupByCategory(profile.items ?? [])
  const showBooklistButton = isBookshopCategory(profile.serviceCategories)
  const enquirySource = new URLSearchParams(window.location.search).get('utm_source') || 'marketplace-profile'

  return (
    <div className="profile-page">
      <Nav />

      <div className="profile-layout">
        {/* Sidebar */}
        <aside className="profile-sidebar">
          <div className="profile-header">
            <div className="profile-logo">
              {profile.logoUrl ? (
                <img src={profile.logoUrl} alt={profile.displayName} />
              ) : (
                '🏪'
              )}
            </div>
            <div>
              <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '1.1rem', fontWeight: 800, letterSpacing: '-0.03em', margin: '0 0 4px', color: 'var(--blue-ink)' }}>
                {profile.displayName}
              </h1>
              <p style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--blue-muted)', margin: 0 }}>
                {profile.businessType}
              </p>
            </div>
            <span className="verified-badge">✓ Verified</span>
            {profile.country && (
              <p className="supplier-card-location">📍 {profile.country}</p>
            )}
          </div>

          {profile.serviceCategories.length > 0 && (
            <div className="profile-header" style={{ gap: 8 }}>
              <p style={{ fontFamily: 'var(--font-ui)', fontSize: 11, fontWeight: 700, color: 'var(--blue-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', margin: 0 }}>
                Categories
              </p>
              <div className="profile-chips">
                {profile.serviceCategories.map((cat) => (
                  <span className="profile-chip" key={cat}>{cat}</span>
                ))}
              </div>
            </div>
          )}

          {profile.coverageAreas.length > 0 && (
            <div className="profile-header" style={{ gap: 8 }}>
              <p style={{ fontFamily: 'var(--font-ui)', fontSize: 11, fontWeight: 700, color: 'var(--blue-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', margin: 0 }}>
                Coverage areas
              </p>
              <div className="profile-chips">
                {profile.coverageAreas.map((area) => (
                  <span className="profile-chip" key={area}>{area}</span>
                ))}
              </div>
            </div>
          )}

          <div className="profile-actions">
            {showBooklistButton && (
              <a
                className="mp-btn mp-btn-primary"
                href={'/suppliers/' + encodeURIComponent(profile.orgId) + '/request?source=' + encodeURIComponent(enquirySource)}
              >
                Submit your booklist
              </a>
            )}
            <a className="mp-btn mp-btn-outline" href="/marketplace">
              Get a quote
            </a>
            {profile.website && (
              <a
                className="mp-btn mp-btn-outline"
                href={profile.website}
                target="_blank"
                rel="noopener noreferrer"
              >
                Visit website ↗
              </a>
            )}
          </div>
        </aside>

        {/* Main content */}
        <main>
          {/* Breadcrumb */}
          <div className="mp-breadcrumb">
            <a href="/marketplace">Marketplace</a>
            <span aria-hidden="true">›</span>
            <span>{profile.displayName}</span>
          </div>

          {profile.description && (
            <div style={{ marginBottom: 32 }}>
              <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.2rem', fontWeight: 700, letterSpacing: '-0.03em', color: 'var(--blue-ink)', margin: '0 0 12px' }}>
                About
              </h2>
              <p style={{ fontFamily: 'var(--font-body)', fontSize: 14, color: 'var(--blue-muted)', lineHeight: 1.75, margin: 0 }}>
                {profile.description}
              </p>
            </div>
          )}

          {Object.keys(grouped).length > 0 && (
            <>
              <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.2rem', fontWeight: 700, letterSpacing: '-0.03em', color: 'var(--blue-ink)', margin: '0 0 20px' }}>
                Products &amp; Services
              </h2>
              <div className="product-list">
                {Object.entries(grouped).map(([cat, items]) => (
                  <div className="product-category" key={cat}>
                    <div className="product-category-name">{cat}</div>
                    {items.map((item) => (
                      <div className="product-item" key={item.name}>
                        <div>
                          <p className="product-item-name">{item.name}</p>
                          {item.description && (
                            <p style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--blue-muted)', margin: '2px 0 0' }}>
                              {item.description}
                            </p>
                          )}
                        </div>
                        {item.defaultPrice != null && (
                          <span className="product-item-price">
                            KSh {item.defaultPrice.toLocaleString('en-KE')}
                            {item.unit ? ' / ' + item.unit : ''}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </>
          )}

          {Object.keys(grouped).length === 0 && (
            <div className="mp-empty">
              <p>This supplier hasn't listed their products or services yet.</p>
            </div>
          )}
        </main>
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
