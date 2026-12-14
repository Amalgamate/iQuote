/**
 * Which bookshop this device belongs to.
 *
 * A parent who scans a shop's QR code and installs the app expects the icon
 * on their home screen to open *that shop*, not the iQuote marketing site.
 * There is exactly one way to arrange that:
 *
 *   Remember the shop on the device, then redirect to it on launch.
 *
 * `start_url` in the manifest cannot do it. It is read once, at install time,
 * and it is a single static string for every shop — so a per-shop `start_url`
 * would mean a per-shop manifest, which means a per-shop origin, which the
 * browser does not allow. One install per origin is a hard rule.
 *
 * So the manifest keeps `/?installed=1` and this module does the remembering.
 *
 * ## What survives what
 *
 * | Signal            | Android install | iOS install | Data cleared |
 * |-------------------|-----------------|-------------|--------------|
 * | localStorage      | survives        | does NOT    | lost         |
 *
 * On Android the installed app shares the storage container with the browser,
 * so a shop remembered on the form page is still there when the app opens.
 * On iOS the installed app gets its own container and the value is not
 * carried across — the app opens to the marketplace and the parent rescans
 * the QR. That is a platform limit, not something this module can fix; a
 * phone-number lookup server-side is the only iOS-safe answer.
 *
 * ## Failure is not an error
 *
 * `localStorage` throws on access in some private-browsing modes and when a
 * site is blocked from storing data. Every call here is wrapped, because a
 * parent who cannot store a preference should still be able to send their
 * booklist.
 */

const STORAGE_KEY = 'iquote:shop'

export type RememberedShop = {
  orgId: string
  displayName: string
  /** Epoch ms, so a stale entry can be aged out later if that is ever wanted. */
  savedAt: number
}

/** The shop this device belongs to, or null when nothing is remembered. */
export function readRememberedShop(): RememberedShop | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<RememberedShop>
    // A half-written or hand-edited value must not break the redirect, so the
    // shape is checked rather than trusted.
    if (typeof parsed?.orgId !== 'string' || !parsed.orgId) return null
    return {
      orgId: parsed.orgId,
      displayName: typeof parsed.displayName === 'string' ? parsed.displayName : '',
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : 0,
    }
  } catch {
    return null
  }
}

/** Remembers `shop` as this device's bookshop. Silently does nothing on failure. */
export function rememberShop(shop: { orgId: string; displayName: string }) {
  if (!shop.orgId) return
  try {
    const value: RememberedShop = {
      orgId: shop.orgId,
      displayName: shop.displayName,
      savedAt: Date.now(),
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value))
  } catch {
    /* Private mode, or storage blocked. The form still works. */
  }
}

/** Forgets the remembered shop, so the next launch opens the marketplace. */
export function forgetShop() {
  try {
    window.localStorage.removeItem(STORAGE_KEY)
  } catch {
    /* Nothing to do. */
  }
}

/**
 * True when the app is running as an installed app rather than a browser tab.
 *
 * `display-mode: standalone` is what Android Chrome reports. The
 * `navigator.standalone` fallback covers older iOS Safari, and `minimal-ui`
 * covers a home-screen shortcut that was added without full standalone mode.
 */
export function isInstalledApp(): boolean {
  if (typeof window === 'undefined') return false
  const modes = ['standalone', 'minimal-ui', 'fullscreen', 'window-controls-overlay']
  if (modes.some((mode) => window.matchMedia(`(display-mode: ${mode})`).matches)) return true
  return Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
}

/** The path a shop's booklist form lives at. */
export function shopFormPath(orgId: string): string {
  return `/suppliers/${encodeURIComponent(orgId)}/request`
}

/**
 * The path to open on launch, or null when there is nothing to redirect to.
 *
 * Returns null in a browser tab: a parent who opens `iquote.trendscore.co.ke`
 * in Chrome and lands on a bookshop's form instead of the site would think
 * the site was broken. The redirect is for the installed app only.
 *
 * ## Only a launch redirects
 *
 * This is the second correction to this function, and both were the same
 * mistake in different clothes: treating "not the remembered shop's form" as
 * "must be redirected". A parent in the installed app who taps "Browse all
 * bookshops" is *choosing* the directory; sending them back to their shop's
 * form makes the link look broken, and it made the whole app feel like it had
 * one page. So the redirect now fires only for an actual launch — the paths
 * the app opens at from a home-screen tap (`/`, `/?installed=1`, `/about`) —
 * and every deliberate in-app navigation is left alone.
 *
 * ## Why the comparison is on the org id, not on the shape of the path
 *
 * An earlier version bailed out for *any* `/suppliers/:id/request`, so a
 * parent who deep-linked to a second shop was judged to be "already home",
 * nothing corrected the memory, and the next cold launch opened the old shop
 * again. Comparing the id fixes that without reintroducing the loop: landing
 * on the *remembered* shop is the only case that could loop.
 */
const LAUNCH_PATHS = new Set(['/', '/about'])

export function launchRedirectTarget(pathname: string): string | null {
  if (!isInstalledApp()) return null
  const normalised = pathname.replace(/\/+$/, '') || '/'
  if (!LAUNCH_PATHS.has(normalised)) return null
  const shop = readRememberedShop()
  if (!shop) return null
  return shopFormPath(shop.orgId)
}
