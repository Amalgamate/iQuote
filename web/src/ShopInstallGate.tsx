/**
 * The gate that makes the app the first thing a customer meets.
 *
 * A customer who scans a business's QR code should not be looking at a form —
 * they should be looking at "your app". The app is the reliable path:
 * installed, it has its own icon, its own storage, and it opens to the right
 * business. A form in a browser tab has none of that (iOS in particular drops
 * the tab's storage when installing), and a request is too much to type twice.
 *
 * So the form link opens onto this screen, *before* anything else, and the
 * form only appears once the app is installed.
 *
 * ## It is not bookshop-only
 *
 * The same gate serves every supplier profile and every industry pack. So it
 * takes only what is specific to one business: its name and logo, and the
 * noun its customers use for what they are sending ("booklist", "order",
 * "booking"…). Nothing here is written for one industry.
 *
 * ## What "installed" means here
 *
 * `display-mode: standalone` (Android Chrome) or `navigator.standalone`
 * (older iOS home-screen web apps). The installed app opens the same URL with
 * the same host, so the form route is already the one the app loads; the gate
 * simply steps aside there.
 *
 * ## Why every platform needs its own instruction
 *
 * - Android Chrome fires `beforeinstallprompt`, which lets us call
 *   `prompt()` from a button. That is the real install flow; if the event is
 *   not available yet, the manual menu path is shown instead.
 * - iOS Safari has no prompt API. The instruction is "Share → Add to Home
 *   Screen"; the screen says so plainly, with the Share glyph to look for.
 * - Desktop Chrome is the same as Android Chrome in practice; the prompt
 *   works. Desktop Firefox has no prompt and no "Add to Home Screen" — it
 *   stays on the explanation and never pretends to install.
 *
 * ## A way forward if installing is impossible
 *
 * A phone in private browsing, a browser with storage disabled, or a
 * desktop that cannot install would otherwise be stuck forever. A quiet
 * "Continue in this browser" link reveals the form. It is deliberately the
 * smallest thing on the screen: the install button is the path we want
 * everyone to take, and the escape hatch exists only for the device that
 * genuinely cannot take it.
 */

import { useEffect, useState } from 'react'
import { ShopLogoTile } from './ShopFormChrome'

type InstallPrompt = WindowEventMap['beforeinstallprompt']

/** The gate looks and reads for a business, whatever industry it is in. */

/** What the gate is about. Every word is chosen by the caller, never assumed. */
export type InstallGateContent = {
  /** The business's name, as its customers know it. */
  shopName: string
  /** Their logo, or null for the letter tile. */
  logoUrl?: string | null
  /** The singular request noun: "booklist", "order", "booking", "job". */
  noun?: string
}

type ResolvedContent = {
  shopName: string
  logoUrl: string | null
  noun: string
}

function resolve(content: InstallGateContent): ResolvedContent {
  const noun = (content.noun ?? 'request').trim() || 'request'
  return {
    shopName: (content.shopName || '').trim() || 'this business',
    logoUrl: content.logoUrl ?? null,
    noun,
  }
}

/** The app is already installed, so nothing needs to be asked. */
export function isInstalledNow() {
  return typeof window !== 'undefined' && window.matchMedia('(display-mode: standalone)').matches
}

function BookGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
    </svg>
  )
}

function ClockGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </svg>
  )
}

function LockGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  )
}

/** The share glyph, used in the iOS "Share → Add to Home Screen" instruction. */
function ShareGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 16V4" />
      <path d="M8 8l4-4 4 4" />
      <path d="M4 14v5a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-5" />
    </svg>
  )
}

/** A down-arrow into a tray, the install glyph on the primary button. */
function InstallGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3v12" />
      <path d="M7 10l5 5 5-5" />
      <path d="M5 21h14" />
    </svg>
  )
}

/** The three-dot menu glyph, for the Android "Install app" path. */
function MenuGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true">
      <circle cx="12" cy="5" r="1.7" />
      <circle cx="12" cy="12" r="1.7" />
      <circle cx="12" cy="19" r="1.7" />
    </svg>
  )
}

/** True for iPad/iPhone/iPod, including iPadOS which reports itself as a Mac. */
function isIos() {
  if (typeof navigator === 'undefined') return false
  if (/iPad|iPhone|iPod/.test(navigator.userAgent)) return true
  const touchPoints = (navigator as Navigator & { maxTouchPoints?: number }).maxTouchPoints ?? 0
  return navigator.platform === 'MacIntel' && touchPoints > 1
}

function isAndroid() {
  return typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent)
}

type Platform = 'ios' | 'android' | 'desktop'

function platform(): Platform {
  if (isIos()) return 'ios'
  if (isAndroid()) return 'android'
  return 'desktop'
}

/**
 * The platform-specific install steps, without the card around them.
 *
 * Shared by every surface that offers the install, so the wording ("Install
 * app" / "Add to home screen", the Share glyph, the three-dot menu) lives in
 * exactly one place.
 */
export function InstallSteps({
  shopName,
  platform: device = platform(),
}: {
  shopName: string
  platform?: Platform
}) {
  if (device === 'ios') {
    return (
      <ol className="shop-gate-steps">
        <li><span className="shop-gate-num">1</span><span>Tap the <strong>Share</strong> button <ShareGlyph /></span></li>
        <li><span className="shop-gate-num">2</span><span>Tap <strong>Add to Home Screen</strong></span></li>
        <li><span className="shop-gate-num">3</span><span>Open the new <strong>{shopName}</strong> icon on your home screen</span></li>
      </ol>
    )
  }
  if (device === 'android') {
    return (
      <ol className="shop-gate-steps">
        <li><span className="shop-gate-num">1</span><span>Tap the <strong>menu</strong> <MenuGlyph /></span></li>
        <li><span className="shop-gate-num">2</span><span>Tap <strong>Install app</strong> / <strong>Add to home screen</strong></span></li>
        <li><span className="shop-gate-num">3</span><span>Open the new <strong>{shopName}</strong> icon on your home screen</span></li>
      </ol>
    )
  }
  return (
    <ol className="shop-gate-steps">
      <li><span className="shop-gate-num">1</span><span>Look for the <strong>install</strong> icon in your browser’s address bar</span></li>
      <li><span className="shop-gate-num">2</span><span>Or open the browser <strong>menu</strong> <MenuGlyph /> and choose <strong>Install</strong></span></li>
      <li><span className="shop-gate-num">3</span><span>Open the new <strong>{shopName}</strong> icon on your desktop</span></li>
    </ol>
  )
}

/** Hook-free card: the full-screen gate. */
function InstallGateCard({
  content,
  prompt,
  started,
  onInstall,
  onContinue,
}: {
  content: InstallGateContent
  prompt: InstallPrompt | null
  started: boolean
  onInstall: () => void
  onContinue: () => void
}) {
  const c = resolve(content)
  const canPrompt = Boolean(prompt)
  const title = `Add ${c.shopName} to your home screen`
  const lead = `This form lives in ${c.shopName}’s app — it opens straight to ${c.shopName} next time, with no link to remember.`
  const tileShop = { orgId: '', displayName: c.shopName, logoUrl: c.logoUrl }

  const card = (
    <section
      className="shop-gate-pop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shop-gate-title"
    >
      <div className="shop-gate-pop-head">
        <span className="shop-gate-eyebrow">Your app</span>
        <h1 id="shop-gate-title" className="shop-gate-title">{title}</h1>
        <p className="shop-gate-lead">{lead}</p>
      </div>

      <ul className="shop-gate-benefits">
        <li>
          <span className="shop-gate-benefit-icon" aria-hidden="true"><BookGlyph /></span>
          <span>Opens straight to {c.shopName}</span>
        </li>
        <li>
          <span className="shop-gate-benefit-icon" aria-hidden="true"><ClockGlyph /></span>
          <span>One tap from your home screen, every time</span>
        </li>
        <li>
          <span className="shop-gate-benefit-icon" aria-hidden="true"><LockGlyph /></span>
          <span>Only {c.shopName} sees your {c.noun}</span>
        </li>
      </ul>

      {canPrompt && (
        <button
          type="button"
          className="shop-gate-install"
          onClick={onInstall}
          disabled={started}
        >
          <InstallGlyph />
          {started ? 'Waiting for the install prompt…' : 'Install the app'}
        </button>
      )}

      {!canPrompt && <InstallSteps shopName={c.shopName} />}

      <p className="shop-gate-continue">
        Can’t install the app?{' '}
        <button type="button" className="shop-gate-continue-link" onClick={onContinue}>
          Continue in this browser
        </button>
      </p>
    </section>
  )

  return (
    <div className="enquiry-page enquiry-page--shop gate-page">
      <div className="shop-gate-backdrop" aria-hidden="true">
        <div className="shop-gate-backdrop-shop">
          <ShopLogoTile shop={tileShop} size={64} />
        </div>
      </div>
      {card}
    </div>
  )
}

/**
 * The install gate shown before a request form, on every platform.
 *
 * Returns `null` when the app is installed or the customer chose to continue
 * in the browser — the caller passes `onContinueInBrowser` and stops rendering
 * this component.
 */
export default function ShopInstallGate({
  shopName,
  logoUrl = null,
  noun = 'request',
  onContinueInBrowser,
}: {
  shopName: string
  /** The business's logo, or null for the letter tile. */
  logoUrl?: string | null
  /** The singular request noun: "booklist", "order", "booking". */
  noun?: string
  /** Called when the customer taps "Continue in this browser". */
  onContinueInBrowser: () => void
}) {
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null)
  const [installed, setInstalled] = useState(isInstalledNow)
  const [started, setStarted] = useState(false)

  useEffect(() => {
    const onBeforeInstall = (event: WindowEventMap['beforeinstallprompt']) => {
      // Keep the event so the button can prompt. Chrome only prompts from a
      // user gesture, which the button click provides.
      event.preventDefault()
      setPrompt(event)
    }
    const onInstalled = () => {
      // The app is on the home screen. Its icon is now the way in, and that
      // context is `standalone` — so the gate can let go. The customer still
      // has the form open in this tab, so the form is revealed here too
      // rather than waiting for them to find the icon.
      setInstalled(true)
      setPrompt(null)
      onContinueInBrowser()
    }
    window.addEventListener('beforeinstallprompt', onBeforeInstall)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [onContinueInBrowser])

  if (installed) return null

  const handleInstall = async () => {
    if (!prompt) return
    setStarted(true)
    try {
      await prompt.prompt()
      const choice = await prompt.userChoice
      if (choice.outcome === 'accepted') {
        // The install was accepted. The customer is about to be sent to their
        // home screen to tap the new icon, but the form is still open in this
        // tab — so reveal it rather than making them come back for it. If
        // they use the icon instead, the app opens straight to the form.
        onContinueInBrowser()
        return
      }
      // Dismissed: leave the gate up so they can try again, or continue
      // without installing.
      setStarted(false)
    } catch {
      setStarted(false)
    }
  }

  return (
    <InstallGateCard
      content={{ shopName, logoUrl, noun }}
      prompt={prompt}
      started={started}
      onInstall={() => void handleInstall()}
      onContinue={onContinueInBrowser}
    />
  )
}
