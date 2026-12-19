import { useEffect, useState } from 'react'
import MarketplaceSearch from './MarketplaceSearch'
import './PublicNav.css'

/**
 * The one public navigation bar.
 *
 * Before this there were two headers that never appeared together: the
 * marketing header (`Industries | Features | How it works | iQuote Market |
 * Plans`) and the marketplace header (`Explore | Categories | Suppliers |
 * For businesses | Sign in`). Different logo, different type, different
 * items, and no shared search. Moving between the marketing site and the
 * marketplace felt like moving between two products.
 *
 * The bar is now a map of the product, not of a page:
 *
 * - `Quote · Invoice` is what iQuote does, `Marketplace` is where work is
 *   found, `Pricing` is what it costs. A visitor can see the whole shape of
 *   the site from any page without being on a page that mentions it.
 * - The first group keeps its own row (`pn-cluster-frame`): the functions
 *   live in `pn-cluster-links`, and the two ends of the business — `Sign in`
 *   and `Marketplace` — sit outside the frame.
 * - The brand never changes shape. On marketplace pages it gains a
 *   `Market` marker, so you can tell which side you are on while the
 *   wordmark still reads the same.
 * - Search is in the bar on every public page, because someone reading about
 *   quoting software often wants a supplier next, and should not have to
 *   navigate to the marketplace to get one.
 *
 * The marketplace's own links (Explore, Categories, Suppliers, China) are
 * `MarketplaceSubNav`, rendered under this bar on marketplace pages only, so
 * the primary menu can stay identical everywhere.
 */

/** The single menu, shared by every public page. */
const LINKS = [
  { label: 'Industries', href: '/industries' },
  { label: 'Features', href: '/features' },
  { label: 'How it works', href: '/how-it-works' },
  { label: 'Plans', href: '/about#plans' },
]

/**
 * The marketplace's own navigation, shown as a second strip on marketplace
 * pages only. These used to sit in the top bar next to the marketing links,
 * which meant one bar carrying nine items.
 */
export const MARKETPLACE_LINKS = [
  { label: 'Explore', href: '/marketplace' },
  { label: 'Categories', href: '/marketplace#categories' },
  { label: 'Suppliers', href: '/marketplace/suppliers' },
  { label: 'RFQs', href: '/marketplace/rfqs' },
  { label: 'China', href: '/marketplace/china' },
  // Country markets. These land on the suppliers list filtered to that country
  // rather than on a bespoke page: the list is the real inventory, so a market
  // with no suppliers yet says so plainly instead of describing a lane that
  // does not exist. China keeps its own page because that lane has a written
  // plan behind it and nothing to list yet.
  { label: 'UK', href: '/marketplace/suppliers?country=United%20Kingdom' },
  { label: 'Japan', href: '/marketplace/suppliers?country=Japan' },
  { label: 'Turkey', href: '/marketplace/suppliers?country=Turkey' },
]

type Props = {
  /**
   * When true the brand carries a `Market` marker and the nav is styled for
   * the marketplace palette. Both palettes already use the same green, so the
   * difference is the marker and the active link, not the colour.
   */
  market?: boolean
  /** Hides the search field. Used where the hero already has a large one. */
  hideSearch?: boolean
  /** Called instead of navigating to the sign-in page. */
  onSignIn?: () => void
  className?: string
}

/** True when `href` is the page currently being viewed. */
function isActive(pathname: string, href: string): boolean {
  const [rawPath, rawQuery] = href.split('?')
  const path = rawPath.split('#')[0]
  // `/` and `/about` are the same marketing page. Neither carries a nav item of
  // its own — the brand link does, and `aria-label` already says "home" — so
  // they never claim an active state here.
  if (!path || path === '/' || path === '/about') return false

  // Links that carry a query (`/marketplace/suppliers?country=Japan`) share a
  // path with their siblings, so the path alone would light all of them up.
  // Match the query too, and only the link whose filter is actually applied.
  if (rawQuery) {
    if (pathname !== path) return false
    const wanted = new URLSearchParams(rawQuery).get('country')
    const current = new URLSearchParams(window.location.search).get('country')
    return (wanted ?? '').toLowerCase() === (current ?? '').toLowerCase()
  }

  // A bare link under a path that a query-carrying sibling also owns should not
  // claim active state while that sibling's filter is applied.
  if (path === '/marketplace/suppliers' && new URLSearchParams(window.location.search).get('country')) return false

  // `/` is the marketing site now, not the marketplace, so it must not light up
  // the Marketplace link.
  if (path === '/marketplace') return pathname === '/marketplace'
  return pathname === path || pathname.startsWith(`${path}/`)
}

export default function PublicNav({ market = false, hideSearch = false, onSignIn, className }: Props) {
  const [pathname, setPathname] = useState(() => window.location.pathname)
  const [menuOpen, setMenuOpen] = useState(false)

  // Navigation inside the app does not always remount the header, so the
  // active link follows the URL rather than the mount.
  useEffect(() => {
    setPathname(window.location.pathname)
    const onPop = () => setPathname(window.location.pathname)
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  // A menu left open while the viewport grows back to desktop would sit on top
  // of the wide bar, so close it as soon as the burger is no longer shown.
  useEffect(() => {
    const query = window.matchMedia('(min-width: 901px)')
    const onChange = () => { if (query.matches) setMenuOpen(false) }
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  return (
    <header className={`pn-bar${market ? ' pn-bar--market' : ''}${className ? ` ${className}` : ''}`}>
      <a href="/" className="pn-brand" aria-label="iQuote home">
        <span className="pn-brand-mark">iQ</span>
        <span className="pn-brand-word">i<span className="pn-brand-q">Q</span>uote</span>
        {market && <span className="pn-brand-mode">Market</span>}
      </a>

      {!hideSearch && (
        <MarketplaceSearch
          variant="nav"
          className="pn-search"
          placeholder={market ? 'Search suppliers, products, services…' : 'Search iQuote…'}
        />
      )}

      <nav className="pn-links" aria-label="Primary">
        {/* The functions of the product, framed apart from the two ends of the
            business that sit either side of them. */}
        <span className="pn-cluster-frame">
          <span className="pn-cluster-links">
            {LINKS.map((link) => (
              <a
                key={link.label}
                href={link.href}
                className={isActive(pathname, link.href) ? 'is-active' : undefined}
                aria-current={isActive(pathname, link.href) ? 'page' : undefined}
              >
                {link.label}
              </a>
            ))}
          </span>
        </span>

        {/* One entry point into the marketplace for the whole site. Its own
            links live in `MarketplaceSubNav`, so this stays a single item. */}
        <a
          href="/marketplace"
          className={`pn-market-link${market ? ' is-current' : ''}`}
          aria-current={market ? 'page' : undefined}
        >
          Marketplace
        </a>
      </nav>

      <div className="pn-actions">
        {onSignIn
          ? <button type="button" className="pn-signin" onClick={onSignIn}>Sign in</button>
          : <a className="pn-signin" href="/business?screen=login">Sign in</a>}
        <a className="pn-cta" href="/business?screen=signup">Start your trial <span aria-hidden="true">↗</span></a>
      </div>

      <button
        type="button"
        className="pn-burger"
        aria-label={menuOpen ? 'Close menu' : 'Open menu'}
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen((open) => !open)}
      >
        <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
          {menuOpen
            ? <><path d="M4 4l12 12" /><path d="M16 4L4 16" /></>
            : <><path d="M3 6h14" /><path d="M3 10h14" /><path d="M3 14h14" /></>}
        </svg>
      </button>

      {menuOpen && (
        <div className="pn-mobile">
          {!hideSearch && <MarketplaceSearch variant="nav" placeholder="Search iQuote…" />}
          {LINKS.map((link) => (
            <a
              key={link.label}
              href={link.href}
              className={isActive(pathname, link.href) ? 'is-active' : undefined}
              onClick={() => setMenuOpen(false)}
            >
              {link.label}
            </a>
          ))}
          <a href="/marketplace" className={market ? 'is-active' : undefined} onClick={() => setMenuOpen(false)}>Marketplace</a>
          {market && MARKETPLACE_LINKS.map((link) => (
            <a key={link.label} href={link.href} className="pn-mobile-sub" onClick={() => setMenuOpen(false)}>{link.label}</a>
          ))}
          <a href="/business?screen=login" onClick={() => setMenuOpen(false)}>Sign in</a>
          <a className="pn-mobile-cta" href="/business?screen=signup" onClick={() => setMenuOpen(false)}>Start your trial</a>
        </div>
      )}
    </header>
  )
}

/**
 * The marketplace's secondary navigation.
 *
 * Rendered under the main bar on marketplace pages so that "Explore",
 * "Categories", "Suppliers" and "China" stay one click away without crowding
 * the primary menu, which is shared with the marketing site.
 */
export function MarketplaceSubNav() {
  const [pathname, setPathname] = useState(() => window.location.pathname)
  // The active market link depends on `?country=`, which changes without a
  // pathname change. `iquote:locationchange` is fired by the supplier list when
  // it rewrites the query, so this strip follows it.
  const [, bump] = useState(0)

  useEffect(() => {
    setPathname(window.location.pathname)
    const sync = () => { setPathname(window.location.pathname); bump((n) => n + 1) }
    window.addEventListener('popstate', sync)
    window.addEventListener('iquote:locationchange', sync)
    return () => {
      window.removeEventListener('popstate', sync)
      window.removeEventListener('iquote:locationchange', sync)
    }
  }, [])

  return (
    <nav className="pn-subnav" aria-label="Marketplace">
      {MARKETPLACE_LINKS.map((link) => (
        <a
          key={link.label}
          href={link.href}
          className={isActive(pathname, link.href) ? 'is-active' : undefined}
          aria-current={isActive(pathname, link.href) ? 'page' : undefined}
        >
          {link.label}
        </a>
      ))}
    </nav>
  )
}
