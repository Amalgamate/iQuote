import { useEffect, useState } from 'react'
import './PublicFooter.css'

/**
 * The one public footer.
 *
 * Before this there were four different footers, none of which agreed:
 *
 * - Marketing pages rendered `site-footer` — a single 88px row with the
 *   wordmark, a tagline and a copyright.
 * - The marketing homepage rendered a different `site-footer` with a link
 *   back to the marketplace.
 * - The marketplace homepage rendered `mh-footer` — dark slate (#0f172a),
 *   different type, different links, a full-width copyright rule.
 * - Category, bookshop and supplier pages rendered `mp-footer` — dark green
 *   (#143d2c), a logo tile and a paragraph of copy.
 *
 * So the bottom of every page looked like it belonged to a different site,
 * and the links a visitor could reach from the bottom of a page changed
 * depending on which page they were on.
 *
 * This is now the same footer everywhere a public visitor can land. It is
 * built to the same rules as `PublicNav`: one palette pulled from the brand
 * tokens, one set of destinations, and the same collapsed behaviour on a
 * phone. Where `PublicNav` is the map of the product at the top of the page,
 * this is the same map at the bottom, plus the legal line and the support
 * address.
 */

/** Columns of destinations, shared by every public page. */
const COLUMNS: { title: string; links: { label: string; href: string }[] }[] = [
  {
    title: 'Product',
    links: [
      { label: 'How iQuote works', href: '/how-it-works' },
      { label: 'Features', href: '/features' },
      { label: 'Industries', href: '/industries' },
      { label: 'Plans', href: '/about#plans' },
    ],
  },
  {
    title: 'Marketplace',
    links: [
      { label: 'Browse suppliers', href: '/marketplace/suppliers' },
      { label: 'Categories', href: '/marketplace#categories' },
      { label: 'Bookshops', href: '/marketplace/bookshops' },
      { label: 'China sourcing', href: '/marketplace/china' },
    ],
  },
  {
    title: 'Get started',
    links: [
      { label: 'Start your free trial', href: '/business?screen=signup' },
      { label: 'Sign in', href: '/business?screen=login' },
      { label: 'List your business', href: '/business' },
      { label: 'Source with iQuote', href: '/marketplace/source' },
    ],
  },
]

type Props = {
  /**
   * Marketplace pages get the `Market` marker in the wordmark, the same way
   * `PublicNav` does, so the footer also tells you which side of the product
   * you are on.
   */
  market?: boolean
  /**
   * Extra class for a page that needs to pull the footer flush or pad it
   * differently. Avoid; the whole point is that it looks the same.
   */
  className?: string
}

export default function PublicFooter({ market = false, className }: Props) {
  // The year is read on the client so a statically built page does not
  // freeze on the year it was deployed.
  const [year, setYear] = useState(() => new Date().getFullYear())

  useEffect(() => {
    setYear(new Date().getFullYear())
  }, [])

  return (
    <footer className={`pf-footer${market ? ' pf-footer--market' : ''}${className ? ` ${className}` : ''}`}>
      <div className="pf-inner">
        <div className="pf-brand-col">
          <a href="/about" className="pf-brand" aria-label="iQuote home">
            <span className="pf-brand-mark">iQ</span>
            <span className="pf-brand-word">i<span className="pf-brand-q">Q</span>uote</span>
            {market && <span className="pf-brand-mode">Market</span>}
          </a>
          <p className="pf-tagline">
            Quoting, invoicing and sourcing for the work your business does — and the
            suppliers who do it.
          </p>
        </div>

        <nav className="pf-cols" aria-label="Footer">
          {COLUMNS.map((column) => (
            <div className="pf-col" key={column.title}>
              <h2 className="pf-col-title">{column.title}</h2>
              <ul>
                {column.links.map((link) => (
                  <li key={link.label}>
                    <a href={link.href}>{link.label}</a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>

      <div className="pf-rule">
        <div className="pf-legal">
          <span>&copy; {year} iQuote</span>
          <span className="pf-sep" aria-hidden="true">·</span>
          <a href="/about">About</a>
          <a href="mailto:hello@trendscore.co.ke">hello@trendscore.co.ke</a>
        </div>
        <span className="pf-made">Built for businesses across East Africa</span>
      </div>
    </footer>
  )
}
