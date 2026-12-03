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
  inboxMessage: { findFirst(args: unknown): Promise<any>; create(args: unknown): Promise<any> }
}

type Cipher = { encrypt(value: string): string; decrypt(value: string): string }
type Session = { creds: any; keys: Record<string, Record<string, any>> }
type AssistantHistoryMessage = { role: 'user' | 'assistant'; content: string }
type AssistantMessage = { id: string; phone: string; displayName: string | null; text: string; attachment?: { buffer: Buffer; mimeType: string; filename: string } }
type IncomingAssistant = (organisationId: string, message: AssistantMessage, history: AssistantHistoryMessage[]) => Promise<string | { reply: string; historyContent?: string } | null>

const sockets = new Map<string, ReturnType<typeof makeWASocket>>()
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

export function createWhatsAppService(db: Db, cipher: Cipher, onIncomingAssistant?: IncomingAssistant) {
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
    if (sockets.has(organisationId)) return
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
          const phone = jid.split('@')[0] ?? ''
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
          await socket.sendMessage(jid, { text: reply })
          const userContext = typeof assistantResult === 'object' && assistantResult?.historyContent
            ? assistantResult.historyContent
            : text + (attachment ? ` [Attached file: ${attachment.filename}]` : '')
          const updatedHistory: AssistantHistoryMessage[] = [...history, { role: 'user', content: userContext }, { role: 'assistant', content: reply }]
          assistantHistories.set(historyKey, updatedHistory.slice(-12))
          await db.whatsAppAssistantThread.upsert({
            where: { organisationId_phone: { organisationId, phone } },
            create: { organisationId, phone, messages: updatedHistory.slice(-12) },
            update: { messages: updatedHistory.slice(-12) },
          })
        })().catch((error) => console.error('[whatsapp-assistant] inbound message handling failed', error instanceof Error ? error.message : error))
      }
    })
    socket.ev.on('connection.update', (update) => {
      if (update.qr) pairingQrs.set(organisationId, { value: update.qr, expiresAt: Date.now() + 55_000 })
      if (update.connection === 'open') {
        pairingQrs.delete(organisationId)
        void db.whatsAppConnection.update({ where: { organisationId }, data: { status: 'CONNECTED', phoneNumber: socket.user?.id?.split('@')[0] ?? null, connectedAt: new Date(), lastError: null } })
      }
      if (update.connection === 'close') {
        sockets.delete(organisationId)
        pairingQrs.delete(organisationId)
        const code = (update.lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)?.output?.statusCode
        if (code === DisconnectReason.loggedOut) {
          void db.whatsAppConnection.update({ where: { organisationId }, data: { status: 'DISCONNECTED', authStateCiphertext: null, phoneNumber: null, connectedAt: null, lastError: 'WhatsApp unlinked this device. Connect again with a new QR code.' } })
        } else {
          void db.whatsAppConnection.update({ where: { organisationId }, data: { status: 'RECONNECTING' } })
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
      const rows = await db.whatsAppConnection.findMany({ where: { authStateCiphertext: { not: null } }, select: { organisationId: true } })
      await Promise.all(rows.map((row) => connect(row.organisationId).catch((error) => {
        console.error('[whatsapp] could not restore connection', row.organisationId, error instanceof Error ? error.message : error)
      })))
    },
    async begin(organisationId: string) {
      const current = await db.whatsAppConnection.findUnique({ where: { organisationId } })
      if (current?.status === 'CONNECTED') throw new Error('A WhatsApp number is already connected. Disconnect it before pairing another number.')
      const session: Session = { creds: initAuthCreds(), keys: {} }
      await db.whatsAppConnection.upsert({
        where: { organisationId },
        create: { organisationId, authStateCiphertext: cipher.encrypt(serialize(session)), status: 'CONNECTING' },
        update: { authStateCiphertext: cipher.encrypt(serialize(session)), status: 'CONNECTING', phoneNumber: null, connectedAt: null, lastError: null },
      })
      pairingQrs.delete(organisationId)
      await connect(organisationId, session)
    },
    async status(organisationId: string) {
      const row = await db.whatsAppConnection.findUnique({ where: { organisationId }, select: { status: true, phoneNumber: true, connectedAt: true, lastError: true, assistantEnabled: true } })
      const qr = pairingQrs.get(organisationId)
      if (qr && qr.expiresAt <= Date.now()) pairingQrs.delete(organisationId)
      return { status: row?.status ?? 'DISCONNECTED', phoneNumber: row?.phoneNumber ?? null, connectedAt: row?.connectedAt ?? null, lastError: row?.lastError ?? null, assistantEnabled: Boolean(row?.assistantEnabled), qr: pairingQrs.get(organisationId)?.value ?? null }
    },
    async disconnect(organisationId: string) {
      const socket = sockets.get(organisationId)
      sockets.delete(organisationId)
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
