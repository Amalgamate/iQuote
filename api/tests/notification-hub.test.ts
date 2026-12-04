import { describe, expect, it, vi } from 'vitest'
import { publishToOrganisation, subscribeToNotifications } from '../src/notification-hub.js'

type FakeResponse = {
  writeHead: ReturnType<typeof vi.fn>
  write: ReturnType<typeof vi.fn>
  on: ReturnType<typeof vi.fn>
  headers: Record<string, unknown>
}

function fakeResponse(): FakeResponse {
  const response: FakeResponse = {
    writeHead: vi.fn(),
    write: vi.fn(),
    on: vi.fn(),
    headers: {},
  }
  return response
}

describe('notification hub', () => {
  it('writes the SSE preamble so the browser opens the stream', () => {
    const response = fakeResponse()
    subscribeToNotifications('org-1', 'user-1', response as never)

    expect(response.writeHead).toHaveBeenCalledWith(200, expect.objectContaining({
      'Content-Type': expect.stringContaining('text/event-stream'),
      'X-Accel-Buffering': 'no',
    }))
    const written = response.write.mock.calls.map((call) => String(call[0])).join('')
    expect(written).toContain('retry: 5000')
    expect(written).toContain('event: ready')
  })

  it('delivers an event to every member of the organisation', () => {
    const first = fakeResponse()
    const second = fakeResponse()
    subscribeToNotifications('org-1', 'user-1', first as never)
    subscribeToNotifications('org-1', 'user-2', second as never)

    publishToOrganisation('org-1', 'notification', { id: 'n-1', title: 'Hello' })

    for (const response of [first, second]) {
      const written = response.write.mock.calls.map((call) => String(call[0])).join('')
      expect(written).toContain('event: notification')
      expect(written).toContain('"title":"Hello"')
    }
  })

  it('does not leak events to another organisation', () => {
    const mine = fakeResponse()
    const theirs = fakeResponse()
    subscribeToNotifications('org-1', 'user-1', mine as never)
    subscribeToOrganisationGuard(theirs)

    publishToOrganisation('org-2', 'notification', { id: 'n-2' })

    const mineBody = mine.write.mock.calls.map((call) => String(call[0])).join('')
    expect(mineBody).not.toContain('n-2')
  })

  it('can exclude the user who caused the event', () => {
    const sender = fakeResponse()
    const other = fakeResponse()
    subscribeToNotifications('org-1', 'user-1', sender as never)
    subscribeToNotifications('org-1', 'user-2', other as never)

    publishToOrganisation('org-1', 'inbox-message', { preview: 'hi' }, 'user-1')

    const senderBody = sender.write.mock.calls.map((call) => String(call[0])).join('')
    const otherBody = other.write.mock.calls.map((call) => String(call[0])).join('')
    expect(senderBody).not.toContain('inbox-message')
    expect(otherBody).toContain('inbox-message')
  })
})

function subscribeToOrganisationGuard(response: FakeResponse) {
  subscribeToNotifications('org-2', 'user-9', response as never)
}
