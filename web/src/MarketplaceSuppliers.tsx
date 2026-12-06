import { useEffect, useState } from 'react'
import './Marketplace.css'
import MarketplaceTopNav from './MarketplaceTopNav'
import PublicFooter from './PublicFooter'
import { Skeleton } from './PageLoader'
import { publicApiUrl } from './api'

/**
 * Verified supplier directory at `/marketplace/suppliers`.
 * Reads the existing `GET /api/public/marketplace/suppliers`, so it adds no API surface.
 */

type Supplier = {
  orgId: string
  displayName: string
  description: string | null
  serviceCategories: string[]
  coverageAreas: string[]
  logoUrl: string | null
  businessType: string | null
  country: string | null
  verified?: boolean
  pilotCohort?: boolean
}

type IndustryType = { slug: string; name: string }

const supplierRegions = [
  { label: 'East Africa', countries: ['Kenya', 'Uganda', 'Tanzania', 'Rwanda', 'Burundi', 'South Sudan', 'DR Congo', 'Somalia'] },
  { label: 'Other Africa', countries: ['South Africa', 'Nigeria', 'Ghana', 'Ethiopia'] },
  { label: 'Asia & Middle East', countries: ['China', 'India', 'United Arab Emirates', 'Malaysia', 'Japan'] },
  { label: 'Europe', countries: ['Germany', 'United Kingdom', 'Italy'] },
]

const PAGE_SIZE = 24

export default function MarketplaceSuppliers() {
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [types, setTypes] = useState<IndustryType[]>([])
  const [category, setCategory] = useState('')
  const [country, setCountry] = useState('')
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    fetch(publicApiUrl('/api/public/industry-types'))
      .then((response) => (response.ok ? response.json() : { types: [] }))
      .then((data: { types?: IndustryType[] }) => setTypes(data.types ?? []))
      .catch(() => setTypes([]))
  }, [])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')
    const params = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE) })
    if (category) params.set('category', category)
    if (country) params.set('country', country)
    fetch(publicApiUrl(`/api/public/marketplace/suppliers?${params.toString()}`))
      .then(async (response) => {
        if (!response.ok) throw new Error('Could not load suppliers.')
        return response.json() as Promise<{ suppliers?: Supplier[]; total?: number; pages?: number }>
      })
      .then((data) => {
        if (cancelled) return
        setSuppliers(data.suppliers ?? [])
        setTotal(data.total ?? 0)
        setPages(data.pages ?? 1)
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(caught instanceof Error ? caught.message : 'Could not load suppliers.')
      })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [category, country, page])

  return (
    <div className="mh-root">
      <MarketplaceTopNav />
      <main className="msr-main">
        <div className="msr-layout">
          <aside className="msr-sidebar" aria-label="Supplier filters">
            <h2 className="msr-sidebar-title">Categories</h2>
            <div className="msr-category-list" role="tablist" aria-label="Filter by category">
              <button
                type="button"
                role="tab"
                aria-selected={category === ''}
                className={`msr-category${category === '' ? ' is-active' : ''}`}
                onClick={() => { setCategory(''); setPage(1) }}
              >
                All
              </button>
              {types.map((type) => (
                <button
                  key={type.slug}
                  type="button"
                  role="tab"
                  aria-selected={category === type.name}
                  className={`msr-category${category === type.name ? ' is-active' : ''}`}
                  onClick={() => { setCategory(type.name); setPage(1) }}
                >
                  {type.name}
                </button>
              ))}
            </div>
            <label className="msr-country-label" htmlFor="msr-country">Supplier based in</label>
            <select id="msr-country" className="msr-country-select" value={country} onChange={(event) => { setCountry(event.target.value); setPage(1) }}>
              <option value="">All markets</option>
              {supplierRegions.map((region) => (
                <optgroup key={region.label} label={region.label}>
                  {region.countries.map((name) => <option key={name} value={name}>{name}</option>)}
                </optgroup>
              ))}
            </select>
            <p className="msr-country-note">Shows the supplier’s registered business country. Shipping availability is confirmed with each supplier.</p>
          </aside>

          <section className="msr-content" aria-label="Suppliers">
            <div className="msr-head">
              <h1 className="msr-title">Verified service providers</h1>
              <p className="msr-sub">
                {loading ? 'Loading…' : `${total} verified supplier${total === 1 ? '' : 's'} on iQuote Market`}
              </p>
            </div>

            {error && <p className="msr-state msr-state--error" role="alert">{error}</p>}
            {loading && (
              // Same grid and card dimensions as the real list, so the page
              // does not reflow when the data lands.
              <div className="msr-supplier-grid" aria-busy="true" aria-label="Loading suppliers">
                {Array.from({ length: 6 }, (_, index) => (
                  <div className="msr-supplier msr-supplier--skeleton" key={index}>
                    <Skeleton className="skeleton-circle msr-skeleton-logo" />
                    <span className="msr-supplier-body">
                      <Skeleton className="msr-skeleton-title" />
                      <Skeleton className="msr-skeleton-line" />
                      <Skeleton className="msr-skeleton-line msr-skeleton-line--short" />
                    </span>
                  </div>
                ))}
              </div>
            )}

            {!loading && !error && (suppliers.length === 0 ? (
              <div className="msr-empty">
                <p>{category || country ? `No verified suppliers${category ? ` in ${category}` : ''}${country ? ` based in ${country}` : ''} yet.` : 'No verified suppliers have joined yet.'}</p>
                <a href="/marketplace/source?mode=conversation" className="msr-empty-link">Describe what you need and we will find matches →</a>
              </div>
            ) : (
              <div className="msr-supplier-grid">
                {suppliers.map((supplier) => (
                  <a key={supplier.orgId} className="msr-supplier" href={`/suppliers/${supplier.orgId}`}>
                    <span className="msr-supplier-logo">
                      {supplier.logoUrl ? <img src={supplier.logoUrl} alt="" /> : supplier.displayName.charAt(0)}
                    </span>
                    <span className="msr-supplier-body">
                      <span className="msr-supplier-name">{supplier.displayName}</span>
                      <span className="msr-supplier-type">{supplier.serviceCategories[0] ?? supplier.businessType ?? 'Verified supplier'}</span>
                      {supplier.country && <span className="msr-supplier-meta">{supplier.country}</span>}
                      {supplier.description && <span className="msr-supplier-desc">{supplier.description}</span>}
                    </span>
                  </a>
                ))}
              </div>
            ))}

            {pages > 1 && (
              <div className="msr-pager">
                <button type="button" disabled={page <= 1} onClick={() => setPage((current) => Math.max(current - 1, 1))}>← Previous</button>
                <span>Page {page} of {pages}</span>
                <button type="button" disabled={page >= pages} onClick={() => setPage((current) => Math.min(current + 1, pages))}>Next →</button>
              </div>
            )}
          </section>
        </div>
      </main>

      <PublicFooter market />
    </div>
  )
}
