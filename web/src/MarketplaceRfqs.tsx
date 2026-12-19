import { useEffect, useState } from 'react'
import './Marketplace.css'
import MarketplaceTopNav from './MarketplaceTopNav'
import PublicFooter from './PublicFooter'
import { Skeleton } from './PageLoader'
import { publicApiUrl } from './api'
import CountryFilter from './CountryFilter'
import type { CountryRegion } from './CountryFilter'

/**
 * Open requests for quotation at `/marketplace/rfqs`.
 *
 * Reads `GET /api/public/marketplace/rfqs`, which already returns only OPEN
 * RFQs and never the buyer's contact details. This page is the public face of
 * that feed: buyers can see their request is live, and suppliers can see what
 * is being solicited before signing in to respond.
 */

type PublicRfq = {
  id: string
  title: string
  description: string | null
  category: string | null
  location: string | null
  currency: string
  budgetAmount: number | null
  budgetVisible: boolean
  deadline: string | null
  createdAt: string
  buyerName: string
  lineItemCount: number
}

type RfqsResponse = {
  rfqs?: PublicRfq[]
  totalCount?: number
  page?: number
  pages?: number
  hasMore?: boolean
}

type IndustryType = { slug: string; name: string }

const PAGE_SIZE = 12

// Same markets the supplier directory uses, so "I'm buying from" means the same
// thing on both lists. The API matches `location` as a case-insensitive contains.
const buyerRegions: CountryRegion[] = [
  { label: 'East Africa', countries: ['Kenya', 'Uganda', 'Tanzania', 'Rwanda', 'Burundi', 'South Sudan', 'DR Congo', 'Somalia'] },
  { label: 'Other Africa', countries: ['South Africa', 'Nigeria', 'Ghana', 'Ethiopia'] },
  { label: 'Asia & Middle East', countries: ['China', 'India', 'United Arab Emirates', 'Malaysia', 'Japan', 'Turkey'] },
  { label: 'Europe', countries: ['Germany', 'United Kingdom', 'Italy'] },
]

function money(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: currency || 'KES',
      maximumFractionDigits: 0,
    }).format(amount)
  } catch {
    // An unknown currency code should not blank the budget line.
    return `${currency} ${Math.round(amount).toLocaleString()}`
  }
}

/** "Closes today", "Closes in 6 days", "Closed on 14 Dec" — short enough for a meta row. */
function deadlineLabel(iso: string | null): string {
  if (!iso) return ''
  const when = new Date(iso)
  if (Number.isNaN(when.getTime())) return ''
  const day = 24 * 60 * 60 * 1000
  const startOfToday = new Date()
  startOfToday.setHours(0, 0, 0, 0)
  const startOfDue = new Date(when)
  startOfDue.setHours(0, 0, 0, 0)
  const days = Math.round((startOfDue.getTime() - startOfToday.getTime()) / day)
  if (days <= 0) return 'Closes today'
  if (days === 1) return 'Closes tomorrow'
  if (days <= 14) return `Closes in ${days} days`
  return `Closes ${when.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`
}

function isUrgent(iso: string | null): boolean {
  if (!iso) return false
  const when = new Date(iso)
  if (Number.isNaN(when.getTime())) return false
  return when.getTime() - Date.now() < 3 * 24 * 60 * 60 * 1000
}

/**
 * The country named in `?country=`, so the market links can open the list
 * already filtered. `location` stores where the buyer sits, not which country
 * the goods ship from, so the names here are the buyer markets.
 */
function countryFromUrl(): string {
  const value = new URLSearchParams(window.location.search).get('country')
  if (!value) return ''
  const known = buyerRegions.flatMap((region) => region.countries)
  return known.find((country) => country.toLowerCase() === value.trim().toLowerCase()) ?? ''
}

export default function MarketplaceRfqs() {
  const [rfqs, setRfqs] = useState<PublicRfq[]>([])
  const [types, setTypes] = useState<IndustryType[]>([])
  const [category, setCategory] = useState('')
  const [country, setCountry] = useState(countryFromUrl)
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
    if (country) params.set('location', country)
    fetch(publicApiUrl(`/api/public/marketplace/rfqs?${params.toString()}`))
      .then(async (response) => {
        if (!response.ok) throw new Error('Could not load open requests.')
        return response.json() as Promise<RfqsResponse>
      })
      .then((data) => {
        if (cancelled) return
        setRfqs(data.rfqs ?? [])
        setTotal(data.totalCount ?? 0)
        const limit = data.pages ? data.pages : Math.max(1, Math.ceil((data.totalCount ?? 0) / PAGE_SIZE))
        setPages(limit)
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(caught instanceof Error ? caught.message : 'Could not load open requests.')
      })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [category, country, page])

  // Keep the filter in the address bar so a filtered view can be shared and
  // the back button returns to it. Changing a filter is not a history step.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (country) params.set('country', country)
    else params.delete('country')
    const query = params.toString()
    const next = `${window.location.pathname}${query ? `?${query}` : ''}`
    if (next !== `${window.location.pathname}${window.location.search}`) {
      window.history.replaceState(window.history.state, '', next)
      window.dispatchEvent(new Event('iquote:locationchange'))
    }
  }, [country])

  const hasFilter = Boolean(category || country)

  return (
    <div className="mh-root">
      <MarketplaceTopNav />
      <main className="msr-main rfq-main">
        <div className="msr-layout">
          <aside className="msr-sidebar" aria-label="Request filters">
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
            <CountryFilter
              id="rfq-country"
              label="Buyer based in"
              regions={buyerRegions}
              value={country}
              onChange={(value) => { setCountry(value); setPage(1) }}
            />
          </aside>

          <section className="msr-content" aria-label="Open RFQs">
            <div className="msr-head">
              <h1 className="msr-title">Open requests for quotation</h1>
              <p className="msr-sub">
                {loading ? 'Loading…' : `${total} open request${total === 1 ? '' : 's'} from buyers on iQuote Market`}
              </p>
            </div>

            {error && <p className="msr-state msr-state--error" role="alert">{error}</p>}

            {loading && (
              <div className="rfq-grid" aria-busy="true" aria-label="Loading open requests">
                {Array.from({ length: 4 }, (_, index) => (
                  <div className="rfq-card rfq-card--skeleton" key={index}>
                    <Skeleton className="rfq-skeleton-title" />
                    <Skeleton className="rfq-skeleton-line" />
                    <Skeleton className="rfq-skeleton-line rfq-skeleton-line--short" />
                    <Skeleton className="rfq-skeleton-line rfq-skeleton-line--short" />
                  </div>
                ))}
              </div>
            )}

            {!loading && !error && (rfqs.length === 0 ? (
              <div className="msr-empty">
                <p>{hasFilter ? `No open requests${category ? ` in ${category}` : ''}${country ? ` from ${country}` : ''} right now.` : 'No open requests right now.'}</p>
                <a href="/marketplace/source?mode=conversation" className="msr-empty-link">Post a request and verified suppliers respond →</a>
                {hasFilter && (
                  <a href="/marketplace/rfqs" className="msr-empty-link">See open requests in every market →</a>
                )}
              </div>
            ) : (
              <div className="rfq-grid">
                {rfqs.map((rfq) => (
                  <article key={rfq.id} className="rfq-card">
                    <div className="rfq-card-top">
                      <div className="rfq-card-tags">
                        <span className="rfq-status">Open</span>
                        {rfq.category && <span className="rfq-category">{rfq.category}</span>}
                      </div>
                      {rfq.deadline && (
                        <span className={`rfq-deadline${isUrgent(rfq.deadline) ? ' rfq-deadline--soon' : ''}`}>
                          {deadlineLabel(rfq.deadline)}
                        </span>
                      )}
                    </div>
                    <h2 className="rfq-card-title">{rfq.title}</h2>
                    {rfq.description && <p className="rfq-card-desc">{rfq.description}</p>}
                    <dl className="rfq-card-facts">
                      <div>
                        <dt>Budget</dt>
                        <dd>{rfq.budgetVisible && rfq.budgetAmount !== null ? money(rfq.budgetAmount, rfq.currency) : 'Not disclosed'}</dd>
                      </div>
                      <div>
                        <dt>Items</dt>
                        <dd>{rfq.lineItemCount > 0 ? `${rfq.lineItemCount} line${rfq.lineItemCount === 1 ? '' : 's'}` : 'See request'}</dd>
                      </div>
                      {rfq.location && (
                        <div>
                          <dt>Buyer in</dt>
                          <dd>{rfq.location}</dd>
                        </div>
                      )}
                    </dl>
                    <div className="rfq-card-foot">
                      <span className="rfq-buyer">{rfq.buyerName}</span>
                      <a className="rfq-respond" href="/?screen=login">Sign in to respond</a>
                    </div>
                  </article>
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
