import { useEffect, useState } from 'react'
import './Marketplace.css'
import MarketplaceTopNav from './MarketplaceTopNav'
import PublicFooter from './PublicFooter'
import { Skeleton } from './PageLoader'
import { publicApiUrl } from './api'

/**
 * Full search results page at `/marketplace/search?q=...`.
 *
 * Reached when the user presses Enter without picking a suggestion. Three tabs,
 * each hitting `GET /api/public/marketplace/search-results?group=...` so a long
 * result list is paginated server-side rather than loaded all at once.
 */

type Tab = 'suppliers' | 'categories' | 'products'

type SupplierResult = {
  orgId: string
  displayName: string
  description: string | null
  categories: string[]
  country: string | null
  businessType: string | null
  logoUrl: string | null
}
type CategoryResult = { slug: string; name: string }
type ProductResult = {
  id: string
  supplierOrgId: string
  supplierName: string
  name: string
  category: string | null
  defaultPrice: number | null
}

const TABS: Array<{ key: Tab; label: string }> = [
  { key: 'suppliers', label: 'Suppliers' },
  { key: 'categories', label: 'Categories' },
  { key: 'products', label: 'Products' },
]

export default function MarketplaceSearchResults() {
  const initialQuery = new URLSearchParams(window.location.search).get('q') ?? ''
  const [query] = useState(initialQuery)
  const [tab, setTab] = useState<Tab>('suppliers')
  const [suppliers, setSuppliers] = useState<SupplierResult[]>([])
  const [categories, setCategories] = useState<CategoryResult[]>([])
  const [products, setProducts] = useState<ProductResult[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const trimmed = query.trim()
    if (trimmed.length < 2) {
      setSuppliers([]); setCategories([]); setProducts([])
      return
    }
    let cancelled = false
    setLoading(true)
    setError('')

    const load = async () => {
      try {
        const [supplierResponse, categoryResponse] = await Promise.all([
          fetch(publicApiUrl(`/api/public/marketplace/search-results?group=suppliers&limit=24&q=${encodeURIComponent(trimmed)}`)),
          fetch(publicApiUrl(`/api/public/marketplace/search-results?group=categories&q=${encodeURIComponent(trimmed)}`)),
        ])
        if (!supplierResponse.ok || !categoryResponse.ok) throw new Error('Search is unavailable right now.')
        const supplierData = await supplierResponse.json() as { results?: SupplierResult[] }
        const categoryData = await categoryResponse.json() as { results?: CategoryResult[] }
        if (cancelled) return
        setSuppliers(supplierData.results ?? [])
        setCategories(categoryData.results ?? [])

        // Products are only returned through the type-ahead endpoint, which is
        // already capped at 10 and cheap. Use it rather than a second paginated route.
        const productData = await fetch(publicApiUrl(`/api/public/marketplace/search?q=${encodeURIComponent(trimmed)}`)).then((response) => (response.ok ? response.json() : { products: [] })) as { products?: ProductResult[] }
        if (cancelled) return
        setProducts(productData.products ?? [])
      } catch (caught) {
        if (!cancelled) setError(caught instanceof Error ? caught.message : 'Search is unavailable right now.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void load()
    return () => { cancelled = true }
  }, [query])

  const counts: Record<Tab, number> = { suppliers: suppliers.length, categories: categories.length, products: products.length }

  return (
    <div className="mh-root">
      <MarketplaceTopNav />

      <main className="msr-main">
        <div className="msr-head">
          <h1 className="msr-title">
            {query.trim() ? <>Results for “{query.trim()}”</> : 'Search the marketplace'}
          </h1>
          {query.trim() && (
            <p className="msr-sub">
              {counts.suppliers + counts.categories + counts.products} matches · suppliers, categories and products
            </p>
          )}
        </div>

        <div className="msr-tabs" role="tablist">
          {TABS.map((entry) => (
            <button
              key={entry.key}
              type="button"
              role="tab"
              aria-selected={tab === entry.key}
              className={`msr-tab${tab === entry.key ? ' is-active' : ''}`}
              onClick={() => setTab(entry.key)}
            >
              {entry.label}
              <span className="msr-tab-count">{counts[entry.key]}</span>
            </button>
          ))}
        </div>

        {loading && (
          // Results appear in the same grid as the loaded list, so switching
          // tabs or querying again does not resize the page.
          <div className="msr-supplier-grid" aria-busy="true" aria-label="Searching">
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
        {error && <p className="msr-state msr-state--error" role="alert">{error}</p>}

        {!loading && !error && (
          <>
            {tab === 'suppliers' && (
              suppliers.length === 0
                ? <EmptyState tab="suppliers" />
                : (
                  <div className="msr-supplier-grid">
                    {suppliers.map((supplier) => (
                      <a key={supplier.orgId} className="msr-supplier" href={`/suppliers/${supplier.orgId}`}>
                        <span className="msr-supplier-logo">
                          {supplier.logoUrl ? <img src={supplier.logoUrl} alt="" /> : supplier.displayName.charAt(0)}
                        </span>
                        <span className="msr-supplier-body">
                          <span className="msr-supplier-name">{supplier.displayName}</span>
                          <span className="msr-supplier-type">{supplier.categories[0] ?? supplier.businessType ?? 'Verified supplier'}</span>
                          {supplier.country && <span className="msr-supplier-meta">{supplier.country}</span>}
                          {supplier.description && <span className="msr-supplier-desc">{supplier.description}</span>}
                        </span>
                      </a>
                    ))}
                  </div>
                )
            )}

            {tab === 'categories' && (
              categories.length === 0
                ? <EmptyState tab="categories" />
                : (
                  <div className="msr-chip-list">
                    {categories.map((category) => (
                      <a key={category.slug} className="msr-chip" href={`/marketplace/${category.slug}`}>{category.name}</a>
                    ))}
                  </div>
                )
            )}

            {tab === 'products' && (
              products.length === 0
                ? <EmptyState tab="products" />
                : (
                  <div className="msr-product-list">
                    {products.map((product) => (
                      <a key={product.id} className="msr-product" href={`/suppliers/${product.supplierOrgId}`}>
                        <span className="msr-product-name">{product.name}</span>
                        <span className="msr-product-supplier">{product.supplierName}</span>
                        <span className="msr-product-price">
                          {product.defaultPrice === null ? 'Request quote' : `KSh ${product.defaultPrice.toLocaleString()}`}
                        </span>
                      </a>
                    ))}
                  </div>
                )
            )}
          </>
        )}
      </main>

      <PublicFooter market />
    </div>
  )
}

function EmptyState({ tab }: { tab: Tab }) {
  const noun = tab === 'categories' ? 'categories' : tab
  return (
    <div className="msr-empty">
      <p>No {noun} matched that search.</p>
      <a href="/" className="msr-empty-link">Describe what you need instead →</a>
    </div>
  )
}
