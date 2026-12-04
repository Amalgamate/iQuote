import type { Response } from 'express'

/**
 * Server-sent events hub for live workspace notifications.
 *
 * The workspace previously relied on polling: the bell refreshed every 30
 * seconds and the sidebar badge every 60. That is fine for a counter but it
 * means a customer message arriving at 09:00:05 is invisible until 09:00:30.
 *
 * SSE was chosen over a WebSocket because the traffic is one-way (server to
 * browser), it survives proxies that already handle HTTP, and it reconnects
 * on its own without any client library.
 */

type Subscriber = {
  id: string
  organisationId: string
  userId: string
  response: Response
}

const subscribers = new Map<string, Subscriber>()

/** Open a stream for one signed-in user. Returns the unsubscribe function. */
export function subscribeToNotifications(organisationId: string, userId: string, response: Response): () => void {
  const id = `${organisationId}:${userId}:${Math.random().toString(36).slice(2, 10)}`
  const subscriber: Subscriber = { id, organisationId, userId, response }

  response.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    // Nginx buffers proxied responses by default, which would hold events back
    // until the buffer filled. These headers stop that.
    'X-Accel-Buffering': 'no',
  })
  response.write(`retry: 5000\n\n`)
  response.write(`event: ready\ndata: {"ok":true}\n\n`)

  subscribers.set(id, subscriber)

  // Comment frames keep intermediaries from closing an idle connection.
  const heartbeat = setInterval(() => {
    if (!subscribers.has(id)) return
    try {
      response.write(`: ping\n\n`)
    } catch {
      cleanup()
    }
  }, 25_000)

  const cleanup = () => {
    clearInterval(heartbeat)
    subscribers.delete(id)
  }

  response.on('close', cleanup)
  response.on('error', cleanup)

  return cleanup
}

/**
 * Push an event to every signed-in member of an organisation.
 *
 * `excludeUserId` keeps the sender from being notified about their own
 * action, which matters for messages a user sends from the inbox.
 */
export function publishToOrganisation(
  organisationId: string,
  event: string,
  payload: Record<string, unknown>,
  excludeUserId?: string,
): void {
  const body = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`
  for (const subscriber of subscribers.values()) {
    if (subscriber.organisationId !== organisationId) continue
    if (excludeUserId && subscriber.userId === excludeUserId) continue
    try {
      subscriber.response.write(body)
    } catch {
      subscribers.delete(subscriber.id)
    }
  }
}

/** Number of live streams, used by the health endpoint. */
export function notificationSubscriberCount(): number {
  return subscribers.size
}
