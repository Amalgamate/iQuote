import makeWASocket, { BufferJSON, DisconnectReason, downloadMediaMessage, initAuthCreds, proto, type WAMessage } from '@whiskeysockets/baileys'

type Db = {
  whatsAppConnection: {
    findUnique(args: unknown): Promise<any>
    findMany(args: unknown): Promise<any[]>
    upsert(args: unknown): Promise<any>
    update(args: unknown): Promise<any>
    deleteMany(args: unknown): Promise<any>
  }
  whatsAppAssistantThread: {
    findUnique(args: unknown): Promise<any>
    upsert(args: unknown): Promise<any>
  }
  contact: { findFirst(args: unknown): Promise<any>; create(args: unknown): Promise<any> }
  inboxConversation: { upsert(args: unknown): Promise<any>; update(args: unknown): Promise<any> }
  inboxMessage: { findFirst(args: unknown): Promise<any>; create(args: unknown): Promise<any>; upsert(args: unknown): Promise<any> }
}

type Cipher = { encrypt(value: string): string; decrypt(value: string): string }
type Session = { creds: any; keys: Record<string, Record<string, any>> }
type AssistantHistoryMessage = { role: 'user' | 'assistant'; content: string }
type AssistantMessage = { id: string; phone: string; displayName: string | null; text: string; attachment?: { buffer: Buffer; mimeType: string; filename: string } }
type IncomingAssistant = (organisationId: string, message: AssistantMessage, history: AssistantHistoryMessage[]) => Promise<string | { reply: string; historyContent?: string } | null>
type IncomingMessage = (organisationId: string, message: { id: string; phone: string; displayName: string | null; text: string }) => void

function isBlockedSender(phone: string, blockedPrefixes: string[]) {
  return blockedPrefixes.some((prefix) => phone.startsWith(prefix))
}

const sockets = new Map<string, ReturnType<typeof makeWASocket>>()
/** Live connection state per shop, kept in memory so the UI never depends on a DB write landing. */
type LinkStatus = 'DISCONNECTED' | 'CONNECTING' | 'CONNECTED' | 'RECONNECTING'
type LinkState = { status: LinkStatus; phoneNumber: string | null; connectedAt: Date | null; lastError: string | null }
const linkStates = new Map<string, LinkState>()
const pairingQrs = new Map<string, { value: string; expiresAt: number }>()
const saveChains = new Map<string, Promise<void>>()
const reconnectTimers = new Map<string, ReturnType<typeof setTimeout>>()
const assistantHistories = new Map<string, AssistantHistoryMessage[]>()
const handledMessageIds = new Set<string>()

function serialize(session: Session) {
  return JSON.stringify(session, BufferJSON.replacer)
}

function deserialize(value: string): Session {
  return JSON.parse(value, BufferJSON.reviver) as Session
}

/**
 * A WhatsApp user id looks like `254712345678:89@s.whatsapp.net`. The part after
 * the colon is the device slot, not part of the phone number, so strip both the
 * server suffix and the device suffix before storing or dialling the number.
 */
export function phoneFromJid(jid: string | null | undefined) {
  if (!jid) return null
  const user = jid.split('@')[0]?.split(':')[0] ?? ''
  return user || null
}

export function createWhatsAppService(db: Db, cipher: Cipher, onIncomingAssistant?: IncomingAssistant, onIncomingMessage?: IncomingMessage, blockedPrefixes: string[] = []) {
  /**
   * Record the live link state, then mirror it to the database.
   *
   * The database write is deliberately fire-and-forget: it used to be an
   * un-awaited call inside the socket's connection.update handler, and any
   * rejection there was swallowed. That left the row stuck on CONNECTING even
   * though the device was fully linked and sending messages, which showed the
   * owner a permanently "scanning" QR. The in-memory map is now the source of
   * truth for status and the row is only a restart-time cache.
   */
  const rememberLinkState = (organisationId: string, next: LinkState) => {
    linkStates.set(organisationId, next)
    const data: Record<string, unknown> = { status: next.status, phoneNumber: next.phoneNumber, connectedAt: next.connectedAt, lastError: next.lastError }
    return db.whatsAppConnection.update({ where: { organisationId }, data }).catch((error) => {
      console.error('[whatsapp] could not save connection status', organisationId, error instanceof Error ? error.message : error)
    })
  }

  const persist = (organisationId: string, session: Session) => {
    const previous = saveChains.get(organisationId) ?? Promise.resolve()
    const next = previous.catch(() => undefined).then(async () => {
      await db.whatsAppConnection.upsert({
        where: { organisationId },
        create: { organisationId, authStateCiphertext: cipher.encrypt(serialize(session)), status: 'CONNECTING' },
        update: { authStateCiphertext: cipher.encrypt(serialize(session)), lastError: null },
      })
    })
    saveChains.set(organisationId, next)
    return next
  }

  const connect = async (organisationId: string, firstSession?: Session) => {
    // Only reuse a socket this process owns AND that has not been logged out.
    // A socket left in the map by a failed pairing (no `user`) used to block
    // every later attempt, so "Connect" silently did nothing.
    const existing = sockets.get(organisationId)
    if (existing?.user) return
    if (existing) { sockets.delete(organisationId); try { existing.end(undefined) } catch { /* socket already gone */ } }
    const row = await db.whatsAppConnection.findUnique({ where: { organisationId } })
    const session = firstSession ?? (row?.authStateCiphertext ? deserialize(cipher.decrypt(row.authStateCiphertext)) : null)
    if (!session) throw new Error('Start a new WhatsApp connection first.')

    let reconnectQueued = false
    const keys = {
      get: async (type: string, ids: string[]) => {
        const bucket = session.keys[type] ?? {}
        return Object.fromEntries(ids.filter((id) => bucket[id] !== undefined).map((id) => [id, type === 'app-state-sync-key' ? proto.Message.AppStateSyncKeyData.fromObject(bucket[id]) : bucket[id]]))
      },
      set: async (data: Record<string, Record<string, any>>) => {
        for (const [type, values] of Object.entries(data)) {
          const bucket = session.keys[type] ?? (session.keys[type] = {})
          for (const [id, value] of Object.entries(values)) {
            if (value === null) delete bucket[id]
            else bucket[id] = value
          }
        }
        await persist(organisationId, session)
      },
    }

    const socket = makeWASocket({ auth: { creds: session.creds, keys: keys as never }, markOnlineOnConnect: false })
    sockets.set(organisationId, socket)
    socket.ev.on('creds.update', () => { void persist(organisationId, session) })
    socket.ev.on('messages.upsert', ({ messages, type }) => {
      if (type !== 'notify' || !onIncomingAssistant) return
      for (const incoming of messages) {
        const externalId = incoming.key.id
        const jid = incoming.key.remoteJid
        if (!externalId || !jid || incoming.key.fromMe || jid === 'status@broadcast' || jid.endsWith('@g.us') || jid.endsWith('@broadcast')) continue
        if (handledMessageIds.has(externalId)) continue
        handledMessageIds.add(externalId)
        if (handledMessageIds.size > 5000) handledMessageIds.clear()
        void (async () => {
          let content: proto.IMessage | null | undefined = incoming.message
          while (content?.ephemeralMessage?.message || content?.viewOnceMessage?.message || content?.viewOnceMessageV2?.message) {
            content = content.ephemeralMessage?.message ?? content.viewOnceMessage?.message ?? content.viewOnceMessageV2?.message
          }
          const media = content?.documentMessage ?? content?.imageMessage
          const body = content?.conversation ?? content?.extendedTextMessage?.text ?? content?.imageMessage?.caption ?? content?.documentMessage?.caption ?? ''
          let attachment: AssistantMessage['attachment']
          if (media) {
            try {
              const buffer = await downloadMediaMessage(incoming as WAMessage, 'buffer', {}, { logger: socket.logger, reuploadRequest: socket.updateMediaMessage })
              if (buffer.length <= 10 * 1024 * 1024) {
                const mimeType = media.mimetype ?? ''
                const guessedExt = mimeType === 'application/pdf' ? '.pdf'
                  : mimeType === 'image/png' ? '.png'
                    : mimeType === 'image/webp' ? '.webp'
                      : mimeType === 'image/jpeg' ? '.jpg'
                        : mimeType === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ? '.xlsx'
                          : mimeType === 'application/vnd.ms-excel' ? '.xls'
                            : mimeType === 'text/csv' || mimeType === 'application/csv' ? '.csv' : ''
                const filename = ('fileName' in media && typeof media.fileName === 'string' ? media.fileName : '') || `whatsapp-upload${guessedExt}`
                attachment = { buffer, mimeType, filename }
              }
            } catch (error) {
              console.warn('[whatsapp-assistant] could not download incoming attachment', error instanceof Error ? error.message : error)
            }
          }
          const phone = phoneFromJid(jid) ?? ''
          if (isBlockedSender(phone, blockedPrefixes)) {
            console.log('[whatsapp] ignored message from blocked sender', phone, externalId)
            return
          }
          const text = String(body).trim() || (attachment ? 'Please read the file I attached and help me with it.' : '')
          if (!text) return
          const historyKey = `${organisationId}:${phone}`
          const savedThread = await db.whatsAppAssistantThread.findUnique({ where: { organisationId_phone: { organisationId, phone } }, select: { messages: true } })
          const savedHistory = Array.isArray(savedThread?.messages)
            ? savedThread.messages.filter((entry: unknown): entry is AssistantHistoryMessage => Boolean(entry && typeof entry === 'object' && ((entry as AssistantHistoryMessage).role === 'user' || (entry as AssistantHistoryMessage).role === 'assistant') && typeof (entry as AssistantHistoryMessage).content === 'string'))
            : []
          const contact = await db.contact.findFirst({ where: { organisationId, phone, archivedAt: null }, select: { id: true } })
            ?? await db.contact.create({ data: { organisationId, name: incoming.pushName || phone, phone, source: 'WHATSAPP' }, select: { id: true } })
          const previousMessage = await db.inboxMessage.findFirst({ where: { conversation: { organisationId, channel: 'WHATSAPP', externalKey: phone }, externalId }, select: { id: true } })
          const conversation = await db.inboxConversation.upsert({
            where: { organisationId_channel_externalKey: { organisationId, channel: 'WHATSAPP', externalKey: phone } },
            create: { organisationId, channel: 'WHATSAPP', externalKey: phone, subject: incoming.pushName || phone, contactId: contact.id, unreadCount: 1, lastMessageAt: new Date() },
            update: { contactId: contact.id, ...(previousMessage ? {} : { unreadCount: { increment: 1 } }), lastMessageAt: new Date() },
          })
          if (!previousMessage) await db.inboxMessage.create({ data: { conversationId: conversation.id, externalId, direction: 'INBOUND', authorName: incoming.pushName || phone, content: text, deliveryStatus: 'RECEIVED' } }).catch(() => undefined)
          // Tell the workspace a customer message just arrived, so the bell,
          // the toast and the chime can react without waiting for a poll.
          if (!previousMessage) onIncomingMessage?.(organisationId, { id: externalId, phone, displayName: incoming.pushName ?? null, text })
          await db.whatsAppAssistantThread.upsert({
            where: { organisationId_phone: { organisationId, phone } },
            create: { organisationId, phone, messages: [{ role: 'user', content: text }] },
            update: { messages: [...savedHistory, { role: 'user', content: text }].slice(-12) },
          })
          const connection = await db.whatsAppConnection.findUnique({ where: { organisationId }, select: { assistantEnabled: true } })
          if (!connection?.assistantEnabled) return
          const history = savedHistory.length ? savedHistory.slice(-12) : assistantHistories.get(historyKey) ?? []
          const assistantResult = await onIncomingAssistant(organisationId, { id: externalId, phone, displayName: incoming.pushName ?? null, text, attachment }, history)
          const reply = typeof assistantResult === 'string' ? assistantResult : assistantResult?.reply
          if (!reply) return
          await db.inboxMessage.upsert({
            where: { conversationId_externalId: { conversationId: conversation.id, externalId: `ai-draft:${externalId}` } },
            create: { conversationId: conversation.id, externalId: `ai-draft:${externalId}`, direction: 'OUTBOUND', authorName: 'iQuote AI · suggested reply', content: reply.slice(0, 4000), deliveryStatus: 'DRAFT' },
            update: {},
          })
        })().catch((error) => console.error('[whatsapp-assistant] inbound message handling failed', error instanceof Error ? error.message : error))
      }
    })
    socket.ev.on('connection.update', (update) => {
      if (update.qr) pairingQrs.set(organisationId, { value: update.qr, expiresAt: Date.now() + 55_000 })
      // Baileys re-emits `connection.update` with `qr: undefined` the moment the
      // phone accepts the scan, just before the socket reports 'open'. Clearing
      // here stops the panel from showing a code that can no longer be used.
      if (update.isNewLogin) pairingQrs.delete(organisationId)
      if (update.connection === 'open') {
        pairingQrs.delete(organisationId)
        const previous = linkStates.get(organisationId)
        void rememberLinkState(organisationId, {
          status: 'CONNECTED',
          phoneNumber: phoneFromJid(socket.user?.id) ?? previous?.phoneNumber ?? null,
          connectedAt: previous?.status === 'CONNECTED' && previous.connectedAt ? previous.connectedAt : new Date(),
          lastError: null,
        })
        console.log('[whatsapp] linked', organisationId, socket.user?.id ?? 'unknown device')
      }
      if (update.connection === 'close') {
        sockets.delete(organisationId)
        pairingQrs.delete(organisationId)
        const code = (update.lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)?.output?.statusCode
        if (code === DisconnectReason.loggedOut) {
          void rememberLinkState(organisationId, { status: 'DISCONNECTED', phoneNumber: null, connectedAt: null, lastError: 'WhatsApp unlinked this device. Connect again with a new QR code.' })
          void db.whatsAppConnection.update({ where: { organisationId }, data: { authStateCiphertext: null } }).catch(() => undefined)
        } else {
          const previous = linkStates.get(organisationId)
          void rememberLinkState(organisationId, { status: 'RECONNECTING', phoneNumber: previous?.phoneNumber ?? null, connectedAt: previous?.connectedAt ?? null, lastError: previous?.lastError ?? null })
          if (!reconnectQueued) {
            reconnectQueued = true
            const timer = setTimeout(() => {
              reconnectTimers.delete(organisationId)
              void connect(organisationId).catch(() => undefined)
            }, 2500)
            reconnectTimers.set(organisationId, timer)
          }
        }
      }
    })
  }

  return {
    async startSavedConnections() {
      const rows = await db.whatsAppConnection.findMany({ where: { authStateCiphertext: { not: null } }, select: { organisationId: true, status: true } })
      await Promise.all(rows.map(async (row) => {
        linkStates.set(row.organisationId, { status: 'RECONNECTING', phoneNumber: null, connectedAt: null, lastError: null })
        await connect(row.organisationId).catch((error) => {
          console.error('[whatsapp] could not restore connection', row.organisationId, error instanceof Error ? error.message : error)
        })
      }))
    },
    async begin(organisationId: string) {
      const current = await db.whatsAppConnection.findUnique({ where: { organisationId } })
      if (linkStates.get(organisationId)?.status === 'CONNECTED' || sockets.get(organisationId)?.user) throw new Error('A WhatsApp number is already connected. Disconnect it before pairing another number.')
      // Drop any half-finished socket so this pairing always starts from clean creds.
      const stale = sockets.get(organisationId)
      if (stale) { sockets.delete(organisationId); try { stale.end(undefined) } catch { /* socket already gone */ } }
      const session: Session = { creds: initAuthCreds(), keys: {} }
      await db.whatsAppConnection.upsert({
        where: { organisationId },
        create: { organisationId, authStateCiphertext: cipher.encrypt(serialize(session)), status: 'CONNECTING' },
        update: { authStateCiphertext: cipher.encrypt(serialize(session)), status: 'CONNECTING', phoneNumber: null, connectedAt: null, lastError: null },
      })
      linkStates.set(organisationId, { status: 'CONNECTING', phoneNumber: null, connectedAt: null, lastError: null })
      pairingQrs.delete(organisationId)
      await connect(organisationId, session)
    },
    async status(organisationId: string) {
      const row = await db.whatsAppConnection.findUnique({ where: { organisationId }, select: { status: true, phoneNumber: true, connectedAt: true, lastError: true, assistantEnabled: true } })
      const qr = pairingQrs.get(organisationId)
      if (qr && qr.expiresAt <= Date.now()) pairingQrs.delete(organisationId)

      // The live socket is authoritative. Reading status straight from the row
      // once showed "scanning" for a device that was already linked and sending.
      const live = linkStates.get(organisationId)
      const socket = sockets.get(organisationId)
      let status = live?.status ?? (row?.status as LinkStatus | undefined) ?? 'DISCONNECTED'
      let phoneNumber = live?.phoneNumber ?? row?.phoneNumber ?? null
      let connectedAt: Date | null = live?.connectedAt ?? row?.connectedAt ?? null
      let lastError = live?.lastError ?? row?.lastError ?? null
      if (socket?.user) {
        status = 'CONNECTED'
        phoneNumber = phoneFromJid(socket.user.id) ?? phoneNumber
        connectedAt = connectedAt ?? new Date()
        lastError = null
      } else if (status === 'CONNECTED') {
        // Either the row survived a restart with no socket restored yet, or the
        // socket closed and its reconnect has not landed. Never claim a healthy
        // link, because quote links sent now would silently fail.
        status = 'RECONNECTING'
      }
      return { status, phoneNumber, connectedAt, lastError, assistantEnabled: Boolean(row?.assistantEnabled), qr: pairingQrs.get(organisationId)?.value ?? null }
    },
    async disconnect(organisationId: string) {
      const socket = sockets.get(organisationId)
      sockets.delete(organisationId)
      linkStates.delete(organisationId)
      pairingQrs.delete(organisationId)
      const timer = reconnectTimers.get(organisationId)
      if (timer) clearTimeout(timer)
      reconnectTimers.delete(organisationId)
      if (socket) await socket.logout().catch(() => socket.end(undefined))
      await db.whatsAppConnection.deleteMany({ where: { organisationId } })
    },
    async send(organisationId: string, phone: string, message: string) {
      const socket = sockets.get(organisationId)
      if (!socket || socket.user == null) throw new Error('Connect this business WhatsApp number in Settings first.')
      const sent = await socket.sendMessage(`${phone}@s.whatsapp.net`, { text: message })
      return sent?.key?.id ?? null
    },
  }
}

export type WhatsAppService = ReturnType<typeof createWhatsAppService>
