import { useEffect, useState } from 'react'

declare global {
  interface WindowEventMap {
    beforeinstallprompt: Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }> }
    'iquote-sw-update': CustomEvent<{ update: () => void }>
  }
}

/**
 * `workspace` is the original inline row that sits in the workspace topbar.
 * `floating` is the variant used everywhere else: the public/marketing pages and
 * the customer-facing quote and job pages, which have no topbar to put a row in.
 *
 * The difference is not cosmetic. Inside the workspace the user is already signed
 * in and the row is a quiet status line. On a public page the same markup would
 * either be clipped by a sticky header or land on top of the page's own CTA, so it
 * becomes a small box on the left edge, above the chat widget's teaser, and only
 * shows itself when it has something worth saying (offline, a queued draft, an
 * update, or install).
 */
type PwaVariant = 'workspace' | 'floating'

export default function PwaControls({ variant = 'workspace' }: { variant?: PwaVariant }) {
  const [online, setOnline] = useState(navigator.onLine)
  const [installPrompt, setInstallPrompt] = useState<WindowEventMap['beforeinstallprompt'] | null>(null)
  const [update, setUpdate] = useState<(() => void) | null>(null)
  const [installed, setInstalled] = useState(window.matchMedia('(display-mode: standalone)').matches)
  const [iosHelp, setIosHelp] = useState(false)
  const [pushEnabled, setPushEnabled] = useState(false)
  const [pushBusy, setPushBusy] = useState(false)
  const [pushError, setPushError] = useState('')
  const [queuedDraftCount, setQueuedDraftCount] = useState(0)
  const [queueError, setQueueError] = useState('')
  const vapidPublicKey = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined
  const isIosSafari = /iphone|ipad|ipod/i.test(navigator.userAgent) && !('standalone' in navigator && (navigator as Navigator & { standalone?: boolean }).standalone)

  useEffect(() => {
    const requestQueueSync = () => navigator.serviceWorker.controller?.postMessage({ type: 'SYNC_OFFLINE_QUEUE' })
    const onlineNow = () => { setOnline(true); requestQueueSync() }, offlineNow = () => setOnline(false)
    // Only hold the browser's install prompt when this variant can actually show
    // its own Install button. Calling preventDefault() and then never offering a
    // button makes Chrome log "Banner not shown: beforeinstallpromptevent.preventDefault()".
    const beforeInstall = (event: WindowEventMap['beforeinstallprompt']) => {
      if (variant === 'floating') { setInstallPrompt(event); return }
      event.preventDefault(); setInstallPrompt(event)
    }
    const installedNow = () => { setInstalled(true); setInstallPrompt(null) }
    const updateReady = (event: WindowEventMap['iquote-sw-update']) => setUpdate(() => event.detail.update)
    const serviceWorkerMessage = (event: MessageEvent<{ type?: string; count?: number }>) => {
      if (event.data.type === 'OFFLINE_QUEUE_SIZE') {
        setQueuedDraftCount(event.data.count ?? 0)
        if ((event.data.count ?? 0) > 0) setQueueError('')
      }
      if (event.data.type === 'OFFLINE_QUEUE_FAILED') setQueueError('A queued quote could not be saved. Reopen the draft and resolve the validation or sign-in issue.')
    }
    window.addEventListener('online', onlineNow); window.addEventListener('offline', offlineNow)
    window.addEventListener('beforeinstallprompt', beforeInstall); window.addEventListener('appinstalled', installedNow); window.addEventListener('iquote-sw-update', updateReady)
    navigator.serviceWorker?.addEventListener('message', serviceWorkerMessage)
    navigator.serviceWorker?.controller?.postMessage({ type: 'GET_OFFLINE_QUEUE_SIZE' })
    if (navigator.onLine) requestQueueSync()
    if ('serviceWorker' in navigator && 'PushManager' in window) {
      void navigator.serviceWorker.ready.then((registration) => registration.pushManager.getSubscription())
        .then((subscription) => setPushEnabled(Boolean(subscription)))
        .catch((error: unknown) => console.warn('Push subscription status could not be loaded.', error))
    }
    return () => { window.removeEventListener('online', onlineNow); window.removeEventListener('offline', offlineNow); window.removeEventListener('beforeinstallprompt', beforeInstall); window.removeEventListener('appinstalled', installedNow); window.removeEventListener('iquote-sw-update', updateReady); navigator.serviceWorker?.removeEventListener('message', serviceWorkerMessage) }
  }, [variant])

  const install = async () => {
    if (!installPrompt) return
    await installPrompt.prompt()
    const choice = await installPrompt.userChoice
    if (choice.outcome === 'accepted') setInstallPrompt(null)
  }

  const setPushNotifications = async (enabled: boolean) => {
    setPushBusy(true)
    setPushError('')
    try {
      if (!('serviceWorker' in navigator) || !('PushManager' in window)) throw new Error('Push notifications are not supported in this browser.')
      if (enabled) {
        if (!vapidPublicKey) throw new Error('Push notifications are not configured for this installation.')
        const permission = await Notification.requestPermission()
        if (permission !== 'granted') throw new Error('Allow notifications in your browser settings to enable push alerts.')
        const registration = await navigator.serviceWorker.ready
        const applicationServerKey = Uint8Array.from(atob(vapidPublicKey.replace(/-/g, '+').replace(/_/g, '/')), (character) => character.charCodeAt(0))
        const subscription = await registration.pushManager.getSubscription() ?? await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey,
        })
        const json = subscription.toJSON()
        if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) throw new Error('The browser returned an incomplete push subscription.')
        const response = await fetch('/api/notifications/push/subscribe', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint: json.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth }),
        })
        const data = await response.json() as { message?: string }
        if (!response.ok) throw new Error(data.message ?? 'Unable to enable push notifications.')
        setPushEnabled(true)
      } else {
        const registration = await navigator.serviceWorker.ready
        const subscription = await registration.pushManager.getSubscription()
        if (subscription) {
          const response = await fetch('/api/notifications/push/unsubscribe', {
            method: 'DELETE',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ endpoint: subscription.endpoint }),
          })
          const data = await response.json() as { message?: string }
          if (!response.ok) throw new Error(data.message ?? 'Unable to disable push notifications.')
          await subscription.unsubscribe()
        }
        setPushEnabled(false)
      }
    } catch (error) {
      setPushError(error instanceof Error ? error.message : 'Unable to update push notification settings.')
    } finally {
      setPushBusy(false)
    }
  }

  // The workspace row is always present — it is a status line that belongs in the
  // topbar even when empty, and hiding it would make the toolbar jump as the
  // connection changes. The floating variant is an overlay, so it must not occupy
  // the page at all when it has nothing to report.
  const showPushToggle = Boolean(vapidPublicKey) && 'PushManager' in window
  const canInstall = !installed && Boolean(installPrompt || isIosSafari)
  const hasFloatingContent = !online || queuedDraftCount > 0 || Boolean(queueError) || Boolean(update) || canInstall || Boolean(pushError)

  if (variant === 'floating' && !hasFloatingContent && !iosHelp) return null

  return <div className={`pwa-controls ${variant === 'floating' ? 'pwa-controls--floating' : ''}`} aria-live="polite">
    {!online && <span className="pwa-state pwa-offline"><i /> Offline · quote drafts will sync when reconnected</span>}
    {queuedDraftCount > 0 && <span className="pwa-state pwa-queued">{queuedDraftCount} draft{queuedDraftCount === 1 ? '' : 's'} waiting to sync</span>}
    {queueError && <span className="pwa-state" role="alert">{queueError}</span>}
    {showPushToggle && variant === 'workspace' && <label className="pwa-push-toggle"><input type="checkbox" checked={pushEnabled} disabled={pushBusy} onChange={(event) => void setPushNotifications(event.target.checked)} /> Push notifications</label>}
    {pushError && <span className="pwa-state" role="alert">{pushError}</span>}
    {update && <button type="button" className="pwa-update" onClick={update}>Update ready · Reload</button>}
    {canInstall && <button type="button" className="pwa-install" onClick={() => installPrompt ? void install() : setIosHelp(true)}>Install iQuote</button>}
    {iosHelp && <div className="pwa-help-backdrop" role="presentation" onClick={() => setIosHelp(false)}><section className="pwa-help-dialog" role="dialog" aria-modal="true" aria-labelledby="pwa-help-title" onClick={(event) => event.stopPropagation()}><button type="button" className="pwa-help-close" aria-label="Close" onClick={() => setIosHelp(false)}>×</button><p className="workspace-eyebrow">Install iQuote</p><h2 id="pwa-help-title">Add to your Home Screen</h2><p>In Safari, tap <strong>Share</strong>, then choose <strong>Add to Home Screen</strong>. iQuote will open like an app and keep your workspace one tap away.</p><button className="button button-primary" type="button" onClick={() => setIosHelp(false)}>Got it</button></section></div>}
  </div>
}
