import { useEffect, useRef, useState } from 'react'
import type { InboxConversationChannel } from './InboxNavigation'

export type LiveNotification = {
  id: string
  type: string
  title: string
  body: string
  quote?: { id: string; documentNumber: string } | null
  createdAt?: string
}

export type LiveMessage = {
  channel: InboxConversationChannel
  externalKey: string
  subject: string | null
  preview: string
}

/**
 * Live notifications over server-sent events.
 *
 * The workspace used to poll, so a customer message could sit unseen for up
 * to a minute. The stream pushes the event instead, which lets the bell, the
 * toast and the chime all react the moment a message lands.
 *
 * The browser blocks audio until the user interacts with the page, so the
 * chime is only armed once the user has clicked or typed something.
 */

const CHIME_ENABLED_KEY = 'iquote-notification-sound'

let audioContext: AudioContext | null = null
let audioUnlocked = false

/** Unlock the audio context on the first real user gesture. */
function unlockAudio() {
  if (audioUnlocked) return
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return
  try {
    audioContext = audioContext ?? new Ctor()
    if (audioContext.state === 'suspended') void audioContext.resume()
    audioUnlocked = true
  } catch {
    audioUnlocked = false
  }
}

/**
 * A short two-note chime.
 *
 * Synthesised with the Web Audio API rather than shipped as an audio file so
 * there is no asset to download, no codec to worry about and no extra request
 * on the critical path of a message arriving.
 */
function playChime() {
  if (!audioContext) return
  try {
    const now = audioContext.currentTime
    const gain = audioContext.createGain()
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(0.16, now + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.55)
    gain.connect(audioContext.destination)

    for (const [index, frequency] of [880, 1174.66].entries()) {
      const oscillator = audioContext.createOscillator()
      oscillator.type = 'sine'
      oscillator.frequency.setValueAtTime(frequency, now + index * 0.13)
      oscillator.connect(gain)
      oscillator.start(now + index * 0.13)
      oscillator.stop(now + 0.6)
    }
  } catch {
    // A blocked or missing audio context must never break the notification.
  }
}

export function notificationSoundEnabled(): boolean {
  try {
    return window.localStorage.getItem(CHIME_ENABLED_KEY) !== 'off'
  } catch {
    return true
  }
}

export function setNotificationSoundEnabled(enabled: boolean) {
  try {
    window.localStorage.setItem(CHIME_ENABLED_KEY, enabled ? 'on' : 'off')
  } catch {
    // Ignore storage failures; the setting simply does not persist.
  }
}

export function useLiveNotifications(handlers: {
  onNotification?: (notification: LiveNotification) => void
  onMessage?: (message: LiveMessage) => void
}) {
  const [connected, setConnected] = useState(false)
  const handlersRef = useRef(handlers)
  handlersRef.current = handlers

  useEffect(() => {
    let source: EventSource | null = null
    let closed = false
    let retry: number | undefined

    const connect = () => {
      if (closed) return
      source = new EventSource('/api/notifications/stream', { withCredentials: true })

      source.addEventListener('ready', () => setConnected(true))
      source.addEventListener('notification', (event) => {
        try {
          const payload = JSON.parse((event as MessageEvent).data) as LiveNotification
          handlersRef.current.onNotification?.(payload)
          if (notificationSoundEnabled()) playChime()
        } catch {
          // Ignore a malformed frame rather than breaking the stream.
        }
      })
      source.addEventListener('inbox-message', (event) => {
        try {
          const payload = JSON.parse((event as MessageEvent).data) as LiveMessage
          handlersRef.current.onMessage?.(payload)
        } catch {
          // Ignore a malformed frame.
        }
      })
      source.onerror = () => {
        setConnected(false)
        source?.close()
        if (closed) return
        // EventSource reconnects on its own, but a closed stream needs a
        // fresh one, so retry on a short delay.
        retry = window.setTimeout(connect, 5000)
      }
    }

    connect()
    const unlock = () => unlockAudio()
    window.addEventListener('pointerdown', unlock, { once: true })
    window.addEventListener('keydown', unlock, { once: true })

    return () => {
      closed = true
      if (retry) window.clearTimeout(retry)
      source?.close()
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
    }
  }, [])

  return { connected }
}

/** Play the chime on demand, e.g. from the sound toggle in the bell menu. */
export function previewChime() {
  unlockAudio()
  playChime()
}
