import { useEffect, useRef, useState } from 'react'
import './PageLoader.css'

/**
 * A page loader that never makes the site feel slower than it is.
 *
 * The problem this solves is not the load — it is the *transition*. Every
 * public page is a separate document: a link is a full page load, and the
 * browser shows the white document until the 2.2 MB bundle has parsed and
 * hydrated. On a fast connection that is a flash of blank then a jump. On a
 * slow one it is a long wait with no feedback. Neither reads as "a page
 * transition"; both read as "something flickered".
 *
 * Two rules keep this from becoming the usual decorative spinner that delays
 * everything:
 *
 * 1. **Delay before showing.** The overlay is not rendered until `delayMs`
 *    has passed. A page that is ready in 120 ms never shows a loader at all,
 *    so the common case — a warm cache, a fast link — is unchanged.
 * 2. **Minimum visible time.** Once shown, the overlay stays for at least
 *    `minMs`. A loader that appears and vanishes within 50 ms is worse than
 *    no loader; it reads as a glitch. Paying 250 ms to make the transition
 *    legible is the trade.
 *
 * Between those two numbers a slow load gets a calm, branded wait, and a fast
 * load gets nothing at all.
 */

type Props = {
  /** True while the page's data is still being fetched. */
  loading: boolean
  /** Nothing is drawn before this elapses, so fast loads show no loader. */
  delayMs?: number
  /** Once drawn, the overlay persists this long regardless of readiness. */
  minMs?: number
  /** What to say. Keep it about the page, not about the machinery. */
  label?: string
  /**
   * When `loading` is already true on mount and the page has nothing at all
   * to show yet, skipping the delay is correct — there is no flicker to
   * avoid because there is no content to flicker away from.
   */
  immediate?: boolean
}

export default function PageLoader({
  loading,
  delayMs = 140,
  minMs = 260,
  label = 'Loading',
  immediate = false,
}: Props) {
  const [visible, setVisible] = useState(immediate && loading)
  const shownAt = useRef<number | null>(immediate && loading ? Date.now() : null)
  const delayTimer = useRef<number | null>(null)
  const hideTimer = useRef<number | null>(null)

  useEffect(() => {
    if (loading) {
      // Clear any pending hide so a new load does not inherit the last one's
      // tail.
      if (hideTimer.current !== null) {
        window.clearTimeout(hideTimer.current)
        hideTimer.current = null
      }
      // Already on screen (either because `immediate` mounted it or because a
      // previous load showed it) — nothing to schedule.
      if (shownAt.current !== null) return
      if (delayTimer.current === null) {
        delayTimer.current = window.setTimeout(() => {
          delayTimer.current = null
          shownAt.current = Date.now()
          setVisible(true)
        }, delayMs)
      }
      return
    }

    // No longer loading, but the overlay was never shown: nothing to do.
    if (delayTimer.current !== null) {
      window.clearTimeout(delayTimer.current)
      delayTimer.current = null
    }
    if (shownAt.current === null) return

    const elapsed = Date.now() - shownAt.current
    const remaining = Math.max(0, minMs - elapsed)
    hideTimer.current = window.setTimeout(() => {
      hideTimer.current = null
      shownAt.current = null
      setVisible(false)
    }, remaining)
  }, [loading, delayMs, minMs])

  useEffect(() => () => {
    if (delayTimer.current !== null) window.clearTimeout(delayTimer.current)
    if (hideTimer.current !== null) window.clearTimeout(hideTimer.current)
  }, [])

  if (!visible) return null

  return (
    <div className="page-loader" role="status" aria-live="polite" aria-busy="true">
      <div className="page-loader-brand">
        <span className="page-loader-mark">iQ</span>
        <span className="page-loader-word">
          i<span className="page-loader-q">Q</span>uote
        </span>
      </div>
      <div className="page-loader-track" aria-hidden="true">
        <span className="page-loader-fill" />
      </div>
      <p className="page-loader-label">{label}</p>
    </div>
  )
}

/**
 * A page-level skeleton, shaped like the content it replaces.
 *
 * Used inside a page that already has its shell (nav, headings) painted, so
 * only the data region shimmers. The point is that the layout does not shift
 * when the data arrives — the skeleton occupies the same box.
 */
export function Skeleton({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return <span className={`skeleton${className ? ` ${className}` : ''}`} style={style} aria-hidden="true" />
}
