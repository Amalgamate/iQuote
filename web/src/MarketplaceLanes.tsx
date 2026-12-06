/**
 * The four-card lane section that sits under the hero.
 *
 * Kept as its own file so the lane copy and destinations can change without
 * touching the hero. The China card is explicitly a waitlist until the
 * cross-border schema (origin fields) is live — see CROSS_BORDER_SOURCING_PLAN.md §3.
 */

type Lane = {
  key: string
  eyebrow: string
  title: string
  body: string
  cta: string
  href: string
  /** Renders a muted "Coming soon" badge instead of a live CTA. */
  soon?: boolean
  icon: React.ReactNode
}

const ICON_PROPS = {
  viewBox: '0 0 24 24',
  width: 22,
  height: 22,
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
}

const LANES: Lane[] = [
  {
    key: 'source',
    eyebrow: 'For buyers',
    title: 'Source anything',
    body: 'Describe what you need in plain words. iQuote structures it, then finds verified suppliers who can quote.',
    cta: 'Start a sourcing request',
    href: '/marketplace/source?mode=conversation',
    icon: (
      <svg {...ICON_PROPS}>
        <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7" />
        <path d="M18.5 2.5a2.12 2.12 0 013 3L12 15l-4 1 1-4 9.5-9.5z" />
      </svg>
    ),
  },
  {
    key: 'suppliers',
    eyebrow: 'Directory',
    title: 'Browse service providers',
    body: 'Cleaners, plumbers, printers, movers, couriers and more. Compare proposals and award the work.',
    cta: 'View suppliers',
    href: '/marketplace/suppliers',
    icon: (
      <svg {...ICON_PROPS}>
        <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13A4 4 0 0119 7a4 4 0 01-3 3.87" />
      </svg>
    ),
  },
  {
    key: 'china',
    eyebrow: 'Cross-border',
    title: 'Source from China',
    body: 'Get quotes from vetted Chinese suppliers through accountable local agents. Landed cost included, every assumption visible.',
    cta: 'Join the waitlist',
    href: '/marketplace/china',
    soon: true,
    icon: (
      <svg {...ICON_PROPS}>
        <circle cx="12" cy="12" r="10" />
        <path d="M2 12h20M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z" />
      </svg>
    ),
  },
  {
    key: 'compare',
    eyebrow: 'For businesses',
    title: 'Compare quotes side by side',
    body: 'Send one request to several suppliers, then compare price, lead time and terms in a single view.',
    cta: 'Sign in',
    href: '/business?screen=login',
    icon: (
      <svg {...ICON_PROPS}>
        <rect x="3" y="12" width="4" height="9" rx="1" />
        <rect x="10" y="7" width="4" height="14" rx="1" />
        <rect x="17" y="3" width="4" height="18" rx="1" />
      </svg>
    ),
  },
]

export default function MarketplaceLanes() {
  return (
    <section className="mh-lanes" aria-label="Ways to use iQuote Market">
      <div className="mh-lanes-inner">
        <div className="mh-lanes-grid">
          {LANES.map((lane) => (
            <a
              key={lane.key}
              href={lane.href}
              className={`mh-lane${lane.soon ? ' mh-lane--soon' : ''}`}
            >
              <span className="mh-lane-icon" aria-hidden="true">{lane.icon}</span>
              <span className="mh-lane-eyebrow">
                {lane.eyebrow}
                {lane.soon && <span className="mh-lane-badge">Coming soon</span>}
              </span>
              <h3 className="mh-lane-title">{lane.title}</h3>
              <p className="mh-lane-body">{lane.body}</p>
              <span className="mh-lane-cta">{lane.cta} →</span>
            </a>
          ))}
        </div>
      </div>
    </section>
  )
}
