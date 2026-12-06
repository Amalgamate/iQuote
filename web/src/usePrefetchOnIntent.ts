import { useEffect } from 'react'

/**
 * Starts fetching the next page before the link is clicked.
 *
 * The public site navigates with plain links, so every move between pages is
 * a full document request. That is the right choice — it keeps the workspace
 * bundle out of the public pages — but it means the browser does nothing
 * until the click is committed, and the click is what shows the loader.
 *
 * Warming the document on hover and on focus costs one small HTML request
 * (the JS it references is already cached after the first page), and turns
 * the "click then wait" into "wait starts while the pointer is still moving".
 * On a fast connection the navigation is then instant enough that the loader
 * is never shown at all, which is the outcome we want.
 *
 * Deliberately narrow:
 *
 * - Only same-origin `http(s)` links, so no prefetching of mail or external.
 * - Only on hover/focus, never for every link on the page: prefetching
 *   everything fights with the images the page is already loading.
 * - `data-no-prefetch` opts a link out, for destructive or one-shot URLs.
 * - Skipped on save-data and on a 2G-class connection, where the extra
 *   request is the thing that hurts.
 */

const PREFETCHED = new Set<string>()

function shouldSkip(): boolean {
  const connection = (navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string }
  }).connection
  if (connection?.saveData) return true
  // `slow-2g` and `2g` are not going to benefit from a speculative document.
  return connection?.effectiveType === 'slow-2g' || connection?.effectiveType === '2g'
}

function prefetch(url: string) {
  if (PREFETCHED.has(url)) return
  PREFETCHED.add(url)
  const link = document.createElement('link')
  link.rel = 'prefetch'
  link.href = url
  link.as = 'document'
  document.head.appendChild(link)
}

/** The navigation target of an event's nearest anchor, or null. */
function hrefFrom(event: Event): string | null {
  const target = event.target
  if (!(target instanceof Element)) return null
  const anchor = target.closest('a[href]')
  if (!(anchor instanceof HTMLAnchorElement)) return null
  if (anchor.dataset.noPrefetch !== undefined) return null
  if (anchor.target && anchor.target !== '_self') return null
  if (anchor.hasAttribute('download')) return null

  const url = new URL(anchor.href, window.location.href)
  if (url.origin !== window.location.origin) return null
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  // Same page with only a hash change is not a document navigation.
  if (url.pathname === window.location.pathname && url.search === window.location.search) return null

  return url.href
}

export default function usePrefetchOnIntent() {
  useEffect(() => {
    if (shouldSkip()) return

    const onIntent = (event: Event) => {
      const href = hrefFrom(event)
      if (href) prefetch(href)
    }

    document.addEventListener('mouseover', onIntent, { passive: true })
    document.addEventListener('focusin', onIntent, { passive: true })
    // Touch devices never hover, so the first tap is the earliest signal.
    document.addEventListener('touchstart', onIntent, { passive: true })

    return () => {
      document.removeEventListener('mouseover', onIntent)
      document.removeEventListener('focusin', onIntent)
      document.removeEventListener('touchstart', onIntent)
    }
  }, [])
}
