/**
 * The shop-branded chrome for a booklist request form.
 *
 * A parent who scans a bookshop's QR code is not an iQuote user and never
 * wants to look like one. The generic public navigation told them they were
 * on a marketplace — two bars of `Explore / Categories / Suppliers / China`
 * before they reached a form, with the shop's own name buried below it.
 *
 * So this page drops the iQuote navigation entirely and wears the shop's
 * identity instead:
 *
 * - `ShopFormHeader` is a single bar with the shop's logo (or the first
 *   letter of its name in a rounded tile), the shop's name, and a short
 *   line of context. It is the shop's app, not ours.
 * - `ShopFormActionBar` is a sticky bar at the bottom of the viewport
 *   holding the one action that matters. On a phone the submit button
 *   belongs in the thumb zone, not at the end of a scrolling column.
 *
 * The iQuote mark does not disappear entirely — it becomes a small
 * "Powered by iQuote" line at the very bottom, which is the honest
 * arrangement: the shop is the face, we are the plumbing.
 */

import { useEffect, useRef, useState, type ReactNode } from 'react'

type Shop = {
  orgId: string
  displayName: string
  logoUrl: string | null
  /** Used for the subline: coverage area, country or business type. */
  context?: string
}

/**
 * The first letter of the shop's name, used when the shop has no logo.
 *
 * Uppercase, because a single lowercase letter in a tile reads as a
 * typo rather than a brand mark.
 */
function shopInitial(name: string) {
  const trimmed = name.trim()
  if (!trimmed) return '?'
  // Skip common leading words so "The Book Shop" becomes "B" and not "T".
  const withoutArticle = trimmed.replace(/^(the|a|an)\s+/i, '')
  return (withoutArticle.charAt(0) || trimmed.charAt(0)).toUpperCase()
}

/**
 * The shop logo, or a letter tile when the shop has not uploaded one.
 *
 * The tile colour is derived from the shop's name so the same shop always
 * gets the same colour. A hash rather than a random pick, because a
 * random colour would change on every render and on every device.
 */
function tileColor(name: string) {
  let hash = 0
  for (let index = 0; index < name.length; index += 1) {
    hash = (hash * 31 + name.charCodeAt(index)) % 360
  }
  return `hsl(${hash}, 46%, 38%)`
}

export function ShopLogoTile({ shop, size = 44 }: { shop: Shop; size?: number }) {
  if (shop.logoUrl) {
    return (
      <img
        className="shop-tile shop-tile--image"
        src={shop.logoUrl}
        alt={`${shop.displayName} logo`}
        width={size}
        height={size}
        style={{ width: size, height: size }}
      />
    )
  }
  return (
    <span
      className="shop-tile shop-tile--letter"
      style={{ width: size, height: size, background: tileColor(shop.displayName) }}
      aria-hidden="true"
    >
      {shopInitial(shop.displayName)}
    </span>
  )
}

export function ShopFormHeader({ shop, backHref = '/marketplace/bookshops' }: { shop: Shop; backHref?: string }) {
  return (
    <header className="shop-bar">
      <a className="shop-bar-back" href={backHref} aria-label="Back to bookshops">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M15 18l-6-6 6-6" />
        </svg>
      </a>
      <ShopLogoTile shop={shop} />
      <div className="shop-bar-text">
        <strong className="shop-bar-name">{shop.displayName}</strong>
        {shop.context && <span className="shop-bar-context">{shop.context}</span>}
      </div>
    </header>
  )
}

/**
 * The sticky bottom action bar.
 *
 * Two things matter here:
 *
 * 1. The keyboard. When a parent types their phone number, the on-screen
 *    keyboard covers roughly half the screen. A submit button pinned to the
 *    bottom of the *document* ends up underneath it. So the bar tracks
 *    `visualViewport` and lifts by the amount the keyboard has eaten.
 * 2. The home indicator. On iOS the bottom of the screen is a gesture bar.
 *    The bar pads itself by the safe-area inset so the button never sits
 *    underneath it.
 */
export function ShopFormActionBar({ children, note }: { children: ReactNode; note?: string }) {
  const [lift, setLift] = useState(0)

  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return
    const update = () => {
      // How much of the visual viewport is hidden below the layout viewport.
      // On iOS this is the keyboard height; on desktop it is 0.
      const hidden = window.innerHeight - viewport.height - viewport.offsetTop
      setLift(hidden > 80 ? Math.round(hidden) : 0)
    }
    update()
    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    return () => {
      viewport.removeEventListener('resize', update)
      viewport.removeEventListener('scroll', update)
    }
  }, [])

  return (
    <div className="shop-actionbar" style={{ transform: lift ? `translateY(-${lift}px)` : undefined }}>
      <div className="shop-actionbar-inner">
        {note && <p className="shop-actionbar-note">{note}</p>}
        {children}
      </div>
    </div>
  )
}

/**
 * A small line acknowledging the platform without putting the iQuote brand
 * back in the parent's face.
 *
 * `onSwitchShop` adds the escape hatch. Once a device remembers its shop, an
 * installed app opens straight to that shop on every launch — which is right
 * for the parent who scanned that shop's QR, and wrong for the parent whose
 * child has moved school, or who borrowed a phone. Without a way out, the
 * only exit is to reinstall. So the link clears the memory and returns to the
 * bookshop directory, and it is deliberately quiet: a family with one
 * bookshop should never notice it.
 */
export function ShopPoweredBy({ onSwitchShop }: { onSwitchShop?: () => void }) {
  return (
    <p className="shop-poweredby">
      {onSwitchShop && (
        <>
          <button type="button" className="shop-switch-shop" onClick={onSwitchShop}>
            Not your bookshop?
          </button>
          <span className="shop-poweredby-sep" aria-hidden="true">·</span>
        </>
      )}
      <a href="/" className="shop-poweredby-link">Powered by iQuote</a>
    </p>
  )
}

/**
 * The install prompt, rendered inside the form's own action bar.
 *
 * The global floating row is a fixed overlay that lands on top of the
 * booklist textarea on this page, so the install affordance is brought into
 * the bar instead. It only appears when the browser actually offers the
 * prompt — `beforeinstallprompt` never fires on iOS, where the instruction is
 * "Share → Add to Home Screen", so the row is simply absent there rather
 * than showing a button that would do nothing.
 */
export function ShopInstallRow({ shopName }: { shopName: string }) {
  const [prompt, setPrompt] = useState<WindowEventMap['beforeinstallprompt'] | null>(null)
  const [installed, setInstalled] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(display-mode: standalone)').matches,
  )

  useEffect(() => {
    const onBeforeInstall = (event: WindowEventMap['beforeinstallprompt']) => {
      event.preventDefault()
      setPrompt(event)
    }
    const onInstalled = () => { setInstalled(true); setPrompt(null) }
    window.addEventListener('beforeinstallprompt', onBeforeInstall)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  if (installed || !prompt) return null

  return (
    <button
      type="button"
      className="shop-install"
      onClick={async () => {
        if (!prompt) return
        await prompt.prompt()
        const choice = await prompt.userChoice
        if (choice.outcome === 'accepted') setPrompt(null)
      }}
    >
      <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 3v12" /><path d="M7 10l5 5 5-5" /><path d="M5 21h14" />
      </svg>
      Add {shopName} to your home screen
    </button>
  )
}

/**
 * Holds the submit button's ref so the action bar can disable it while the
 * request is in flight. Kept here so the bar owns its own button state
 * rather than the parent having to thread it through.
 */
export function useSubmitGuard() {
  const [submitting, setSubmitting] = useState(false)
  const timer = useRef<number | null>(null)

  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current)
  }, [])

  return { submitting, setSubmitting }
}
