import { useEffect } from 'react'
import { isMarketplacePage, type MarketplacePage } from './MarketplaceNavigation'
import { isInboxPage, type InboxPage } from './InboxNavigation'

/**
 * A workspace destination. Kept in sync with `Page` in `QuoteWorkspace.tsx` by
 * the type-checker: `QuoteWorkspace` passes its `Page` union in, so a new page
 * that is not listed here fails to compile rather than silently becoming
 * unreachable on mobile.
 */
export type NavKey =
  | 'dashboard' | 'quotes' | 'contacts' | InboxPage | 'services' | 'jobs'
  | 'invoices' | 'delivery-notes' | 'receipts' | 'profit-loss' | 'expenses'
  | 'chart-of-accounts' | 'reports' | 'team' | 'settings' | 'editor'
  | 'conversation' | 'suppliers' | MarketplacePage | 'procurement'
  | 'price-lists' | 'restocking'

export type NavItem = { key: NavKey; label: string; glyph: string; primary?: boolean; count?: number; isNew?: boolean }
export type NavGroup = { title: string; items: NavItem[] }

/** One of the four fixed destinations on the tab bar. */
export type PrimaryTab = { key: NavKey; label: string; glyph: string }

/**
 * The four destinations that sit on the mobile tab bar, in this order. "More" is
 * rendered separately because it opens a sheet rather than navigating.
 *
 * Anything not listed here is reachable through the More sheet, which is built
 * from the same `NavGroup[]` the desktop sidebar uses — so a nav item can never
 * exist on desktop but be unreachable on a phone.
 */
export const PRIMARY_TABS: PrimaryTab[] = [
  { key: 'dashboard', label: 'Home', glyph: '▦' },
  { key: 'quotes', label: 'Quotes', glyph: '▤' },
  { key: 'inbox', label: 'Inbox', glyph: '▣' },
  { key: 'contacts', label: 'Contacts', glyph: '♙' },
]

/**
 * Compile-time check that the `primary` flags on the sidebar's nav groups match
 * `PRIMARY_TABS`. The tab bar draws its labels from `PRIMARY_TABS`, while the
 * sheet hides items flagged `primary` — if the two disagreed, an item would be
 * either duplicated (on the bar *and* in the sheet) or missing from both.
 */
export function assertPrimaryMatchesGroups(groups: NavGroup[]): void {
  const flagged = groups.flatMap((g) => g.items.filter((i) => i.primary).map((i) => i.key))
  const tabbed = PRIMARY_TABS.map((t) => t.key)
  const missingFromGroups = tabbed.filter((k) => !flagged.includes(k))
  const missingFromTabs = flagged.filter((k) => !tabbed.includes(k))
  if (missingFromGroups.length || missingFromTabs.length) {
    throw new Error(
      `Mobile nav mismatch — on tab bar but not flagged primary: [${missingFromGroups.join(', ')}]; ` +
      `flagged primary but not on tab bar: [${missingFromTabs.join(', ')}]`,
    )
  }
}

/** A sidebar-only destination outside the regular navigation groups. */
export type ExtraNavItem = { key: NavKey; label: string; glyph: string; count?: number; isNew?: boolean }

export function WorkspaceTabBar({
  page,
  counts,
  newKeys,
  moreOpen,
  onNavigate,
  onToggleMore,
}: {
  page: NavKey
  /** Badge number per destination; 0 or missing hides the badge. */
  counts: Record<string, number>
  /** Destinations whose badge should use the "unread" treatment. */
  newKeys?: string[]
  moreOpen: boolean
  onNavigate: (key: NavKey) => void
  onToggleMore: () => void
}) {
  return (
    <nav className="workspace-tabbar" aria-label="Workspace primary navigation">
      {PRIMARY_TABS.map((tab) => {
        const active = page === tab.key || (tab.key === 'inbox' && isInboxPage(page))
        const count = counts[tab.key] ?? 0
        return (
          <button
            key={tab.key}
            type="button"
            className={`workspace-tab ${active ? 'active' : ''}`}
            aria-current={active ? 'page' : undefined}
            onClick={() => onNavigate(tab.key)}
          >
            <span className="workspace-tab-glyph" aria-hidden="true">{tab.glyph}</span>
            <span className="workspace-tab-label">{tab.label}</span>
            {count > 0 && (
              <span className={`workspace-tab-count ${newKeys?.includes(tab.key) ? 'is-new' : ''}`}>
                {count > 99 ? '99+' : count}
              </span>
            )}
          </button>
        )
      })}
      <button
        type="button"
        className={`workspace-tab workspace-tab-more ${moreOpen ? 'active' : ''}`}
        aria-expanded={moreOpen}
        aria-haspopup="dialog"
        onClick={onToggleMore}
      >
        <span className="workspace-tab-glyph" aria-hidden="true">⋯</span>
        <span className="workspace-tab-label">More</span>
      </button>
    </nav>
  )
}

export function WorkspaceMoreSheet({
  open,
  page,
  groups,
  subgroups = [],
  extras,
  userName,
  businessName,
  onNavigate,
  onClose,
  onSignOut,
  onOpenAssistant,
}: {
  open: boolean
  page: NavKey
  /** The same groups the desktop sidebar renders. */
  groups: NavGroup[]
  /** Dynamic nested sections, such as role-specific Marketplace pages. */
  subgroups?: NavGroup[]
  /** Sidebar-only extras (request queues, Team, Suppliers). */
  extras: ExtraNavItem[]
  userName: string
  businessName: string
  onNavigate: (key: NavKey) => void
  onClose: () => void
  onSignOut: () => void
  /**
   * The assistant's floating launcher is hidden on a phone, so the sheet is the
   * only way to open it there. Omitted on surfaces with no assistant.
   */
  onOpenAssistant?: () => void
}) {
  /*
   * A modal surface on a phone has to behave like one: Escape closes it, and the
   * page behind it must not scroll while it is open — otherwise the sheet looks
   * pinned while the content slides underneath it.
   */
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKey)
    }
  }, [open, onClose])

  if (!open) return null

  const isActive = (key: NavKey) => page === key || (key === 'services' && page === 'price-lists') || (key === 'marketplace' && isMarketplacePage(page)) || (key === 'inbox' && isInboxPage(page))

  return (
    <div
      className="workspace-more-backdrop"
      role="presentation"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}
    >
      <section className="workspace-more-sheet" role="dialog" aria-modal="true" aria-labelledby="workspace-more-title">
        <header className="workspace-more-head">
          <span className="workspace-more-grabber" aria-hidden="true" />
          <h2 id="workspace-more-title">All sections</h2>
          <button type="button" className="workspace-more-close" onClick={onClose} aria-label="Close">×</button>
        </header>
        <div className="workspace-more-body">
          {groups.map((group) => {
            // Primary items already sit on the tab bar; repeating them here would
            // just be a second way to press the same button.
            const items = group.items.filter((item) => !item.primary)
            if (!items.length) return null
            return (
              <div className="workspace-more-group" key={group.title}>
                <span className="workspace-more-group-label">{group.title}</span>
                <div className="workspace-more-items">
                  {items.map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      className={`workspace-more-item ${isActive(item.key) ? 'active' : ''}`}
                      onClick={() => onNavigate(item.key)}
                    >
                      <span className="workspace-more-glyph" aria-hidden="true">{item.glyph}</span>
                      <span className="workspace-more-label">{item.label}</span>
                      {(item.count ?? 0) > 0 && (
                        <span className={`workspace-more-count ${item.isNew ? 'is-new' : ''}`}>{item.count}</span>
                      )}
                      <span className="workspace-more-chevron" aria-hidden="true">›</span>
                    </button>
                  ))}
                </div>
              </div>
            )
          })}
          {subgroups.map((group) => (
            <div className="workspace-more-group" key={group.title}>
              <span className="workspace-more-group-label">{group.title}</span>
              <div className="workspace-more-items">
                {group.items.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    className={`workspace-more-item ${isActive(item.key) ? 'active' : ''}`}
                    onClick={() => onNavigate(item.key)}
                  >
                    <span className="workspace-more-glyph" aria-hidden="true">{item.glyph}</span>
                    <span className="workspace-more-label">{item.label}</span>
                    <span className="workspace-more-chevron" aria-hidden="true">›</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
          {extras.length > 0 && (
            <div className="workspace-more-group">
              <span className="workspace-more-group-label">More</span>
              <div className="workspace-more-items">
                {extras.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    className={`workspace-more-item ${isActive(item.key) ? 'active' : ''}`}
                    onClick={() => onNavigate(item.key)}
                  >
                    <span className="workspace-more-glyph" aria-hidden="true">{item.glyph}</span>
                    <span className="workspace-more-label">{item.label}</span>
                    {(item.count ?? 0) > 0 && (
                      <span className={`workspace-more-count ${item.isNew ? 'is-new' : ''}`}>{item.count}</span>
                    )}
                    <span className="workspace-more-chevron" aria-hidden="true">›</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {onOpenAssistant && (
            <div className="workspace-more-group">
              <span className="workspace-more-group-label">Assistant</span>
              <div className="workspace-more-items">
                <button type="button" className="workspace-more-item" onClick={() => { onClose(); onOpenAssistant() }}>
                  <span className="workspace-more-glyph" aria-hidden="true">✦</span>
                  <span className="workspace-more-label">Ask iQuote AI</span>
                  <span className="workspace-more-chevron" aria-hidden="true">›</span>
                </button>
              </div>
            </div>
          )}
          <div className="workspace-more-account">
            <div className="workspace-more-account-info">
              <span className="user-avatar">{userName.slice(0, 1).toUpperCase() || 'U'}</span>
              <div>
                <strong>{userName}</strong>
                <small>{businessName}</small>
              </div>
            </div>
            <button type="button" className="workspace-more-signout" onClick={onSignOut}>Sign out</button>
          </div>
        </div>
      </section>
    </div>
  )
}
