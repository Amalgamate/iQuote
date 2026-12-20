import { useEffect, useState } from 'react'
import type { LiveMessage, LiveNotification } from './useLiveNotifications'
import type { InboxOpenTarget } from './InboxNavigation'

export type Toast = {
  id: string
  title: string
  body: string
  kind: 'notification' | 'message'
  target?: InboxOpenTarget
}

type Props = {
  toasts: Toast[]
  onDismiss: (id: string) => void
  onOpen: (toast: Toast) => void
}

/**
 * Transient popups for live events.
 *
 * A new customer message should be visible without the user hunting for the
 * bell, so each event raises a card in the corner that fades on its own.
 */
export default function NotificationToasts({ toasts, onDismiss, onOpen }: Props) {
  if (toasts.length === 0) return null
  return (
    <div className="notification-toasts" role="region" aria-label="Live notifications">
      {toasts.map((toast) => (
        <ToastCard key={toast.id} toast={toast} onDismiss={onDismiss} onOpen={onOpen} />
      ))}
    </div>
  )
}

function ToastCard({ toast, onDismiss, onOpen }: { toast: Toast; onDismiss: (id: string) => void; onOpen: (toast: Toast) => void }) {
  const [leaving, setLeaving] = useState(false)

  useEffect(() => {
    // Leave the card up long enough to be read, then fade it out.
    const hide = window.setTimeout(() => setLeaving(true), 7000)
    const remove = window.setTimeout(() => onDismiss(toast.id), 7600)
    return () => { window.clearTimeout(hide); window.clearTimeout(remove) }
  }, [toast.id, onDismiss])

  return (
    <div className={`notification-toast ${toast.kind} ${leaving ? 'leaving' : ''}`} role="status" aria-live="polite">
      <button type="button" className="notification-toast-body" onClick={() => onOpen(toast)}>
        <span className="notification-toast-mark" aria-hidden="true">{toast.kind === 'message' ? '✉' : '🔔'}</span>
        <span className="notification-toast-copy">
          <strong>{toast.title}</strong>
          <span>{toast.body}</span>
        </span>
      </button>
      <button type="button" className="notification-toast-close" aria-label="Dismiss notification" onClick={() => { setLeaving(true); window.setTimeout(() => onDismiss(toast.id), 300) }}>×</button>
    </div>
  )
}

/** Turn a live event into the toast text. */
export function toastFromNotification(notification: LiveNotification): Toast {
  return { id: `notification-${notification.id}`, title: notification.title, body: notification.body, kind: 'notification', ...(notification.quote ? { target: { kind: 'quote', quoteId: notification.quote.id } } : {}) }
}

export function toastFromMessage(message: LiveMessage): Toast {
  return {
    id: `message-${message.channel}-${message.externalKey}-${message.preview.slice(0, 24)}`,
    title: `New ${message.channel === 'WHATSAPP' ? 'WhatsApp' : message.channel === 'ENQUIRY' ? 'request' : 'quote'} message`,
    body: message.subject ? `${message.subject}: ${message.preview}` : message.preview,
    kind: 'message',
    target: { kind: 'message', channel: message.channel, externalKey: message.externalKey },
  }
}
