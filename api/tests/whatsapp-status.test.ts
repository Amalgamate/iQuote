import { describe, expect, it } from 'vitest'
import { createWhatsAppService } from '../src/whatsapp-service.js'
import { phoneFromJid } from '../src/whatsapp-service.js'

// Regression: a shop scanned the QR, the device linked and sent messages, but the
// settings panel kept showing "scanning" because the stored status row never left
// CONNECTING. Stale rows must never win over a live socket, and must not be
// reported as a healthy link when this process holds no socket for them.

const ORG = 'org-whatsapp-status'

function makeDb(row: Record<string, unknown> | null) {
  return {
    whatsAppConnection: {
      findUnique: async () => row,
      findMany: async () => [],
      upsert: async () => row,
      update: async () => row,
      deleteMany: async () => ({ count: 0 }),
    },
  }
}

const cipher = { encrypt: (value: string) => value, decrypt: (value: string) => value }

describe('whatsapp status', () => {
  it('reports DISCONNECTED when the shop never paired', async () => {
    const service = createWhatsAppService(makeDb(null) as never, cipher)
    const state = await service.status(ORG)
    expect(state.status).toBe('DISCONNECTED')
    expect(state.phoneNumber).toBeNull()
    expect(state.qr).toBeNull()
  })

  it('does not report a stale CONNECTED row as a live link after a restart', async () => {
    // The row says CONNECTED but this process restored no socket, so messages are
    // not flowing. Showing CONNECTED would let the user send quotes that never go out.
    const service = createWhatsAppService(makeDb({
      status: 'CONNECTED',
      phoneNumber: '254700000000',
      connectedAt: new Date(),
      lastError: null,
      assistantEnabled: true,
    }) as never, cipher)
    const state = await service.status(ORG)
    expect(state.status).toBe('RECONNECTING')
    expect(state.phoneNumber).toBe('254700000000')
    expect(state.assistantEnabled).toBe(true)
  })
})

describe('phoneFromJid', () => {
  it('strips the server and device suffix from a WhatsApp user id', () => {
    // Regression: the linked number was stored as "254713612141:89" because only
    // the "@s.whatsapp.net" part was removed.
    expect(phoneFromJid('254713612141:89@s.whatsapp.net')).toBe('254713612141')
    expect(phoneFromJid('254713612141@s.whatsapp.net')).toBe('254713612141')
    expect(phoneFromJid('115909070999691:3@lid')).toBe('115909070999691')
  })

  it('returns null for missing ids', () => {
    expect(phoneFromJid(null)).toBeNull()
    expect(phoneFromJid(undefined)).toBeNull()
    expect(phoneFromJid('@s.whatsapp.net')).toBeNull()
  })
})
