import { useState } from 'react'
import MarketplaceSearch from './MarketplaceSearch'

/**
 * Public marketplace top bar, matching the screenshot in
 * docs/marketplace/MARKETPLACE_HOMEPAGE_PLAN.md §1:
 * `iQ` logo · Market · global search · Explore · Categories · Suppliers ·
 * For businesses · Sign in.
 *
 * Auth-agnostic: it renders the same for signed-in and anonymous visitors because
 * `/` is a public page. Sign in always routes to `/business`.
 */

type Props = {
  /** Called instead of navigating, when the host wants to handle sign-in itself. */
  onSignIn?: () => void
}

const LINKS: Array<{ label: string; href: string }> = [
  { label: 'Explore', href: '/marketplace/suppliers' },
  { label: 'Categories', href: '/marketplace#categories' },
  { label: 'Suppliers', href: '/marketplace/suppliers' },
  { label: 'For businesses', href: '/about' },
]

export default function MarketplaceTopNav({ onSignIn }: Props) {
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <header className="mh-topnav">
      <a href="/" className="mh-topnav-brand" aria-label="iQuote Market home">
        <span className="mh-topnav-mark">iQ</span>
        <span className="mh-topnav-word">Market</span>
      </a>

      <MarketplaceSearch variant="nav" className="mh-topnav-search" />

      <nav className="mh-topnav-links" aria-label="Primary">
        {LINKS.map((link) => (
          <a key={link.label} href={link.href}>{link.label}</a>
        ))}
      </nav>

      {onSignIn
        ? <button type="button" className="mh-topnav-signin" onClick={onSignIn}>Sign in</button>
        : <a className="mh-topnav-signin" href="/business?screen=login">Sign in</a>}

      <button
        type="button"
        className="mh-topnav-burger"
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
        <div className="mh-topnav-mobile">
          <MarketplaceSearch variant="nav" placeholder="Search..." />
          {LINKS.map((link) => (
            <a key={link.label} href={link.href} onClick={() => setMenuOpen(false)}>{link.label}</a>
          ))}
          <a href="/business?screen=login" onClick={() => setMenuOpen(false)}>Sign in</a>
        </div>
      )}
    </header>
  )
}
