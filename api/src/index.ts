import 'dotenv/config'
import pkg from '@prisma/client'
import type { Prisma as PrismaTypes } from '@prisma/client'
const { PrismaClient, Prisma } = pkg
import bcrypt from 'bcryptjs'
import cookieParser from 'cookie-parser'
import cors from 'cors'
import express, { type NextFunction, type Request, type Response } from 'express'
import { OAuth2Client } from 'google-auth-library'
import multer from 'multer'
import QRCode from 'qrcode'
import { generateSecret, generateURI, verifySync } from 'otplib'
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
import { basename, join, extname, resolve, sep } from 'node:path'
import sizeOf from 'image-size'
import { catalogueCategoryOptions, checkCatalogueCategory, genericIndustryPack, getIndustryPack, seedableIndustryPack, setIndustryPackResolver } from './industry-packs.js'
import { matchIndustryPack, suggestIndustryPacks } from './industry-match.js'
import { initiateNcbaStkPush, ncbaPlanPrice, ncbaStkConfigured, normalizeKenyanPhone, queryNcbaStkPush, setPlatformNcbaConfig } from './ncba-client.js'
import { initiateMerchantStkPush, NcbaMerchantRequestError, normalizeCustomerPhone, normalizeKenyanMobile, normalizeMerchantCode, queryMerchantStkPush, verifyNotificationHash } from './customer-mpesa.js'
import { normalizeWhatsAppNumber } from './phone.js'
import { verificationEmailHtml, passwordResetEmailHtml, welcomeEmailHtml, quoteDecisionEmailHtml, quoteDeliveryEmailHtml, invoiceDeliveryEmailHtml, receiptDeliveryEmailHtml, trialLimitEmailHtml, trialEndedEmailHtml, emailSubjects } from './email-templates.js'
import { entitlementsFor, featureAllowed, featureUnavailableMessage, limitReachedMessage, quotaState, startOfMonthEAT, supplierEntitlementsFor, SUPPLIER_PLAN_PRICES_KES, SUPPLIER_PLAN_NAMES, templateAllowed, trialLimitReachedMessage, PLAN_ENTITLEMENTS, PLAN_FEATURE_CODE, PLAN_LIMIT_CODE, TRIAL_LIMITS, type DocumentTemplateKey, type SupplierPlanName } from './plans.js'
import { canonicalInstitutionType, INSTITUTION_TYPES, modulesForInstitutionType } from './institution-types.js'
import { applyPlanLimits, defaultDesignFor, resolveDesign, validateDocumentDesign, TEMPLATE_KEYS, DEFAULT_TEMPLATE, type DocumentDesign } from './document-design.js'
import { documentFlags } from './feature-flags.js'
import { MAX_INPUT_CHARS, PROPOSE_QUOTE_TOOL, validateProposal } from './ai-quote.js'
import { callOllamaTool, OllamaClientError } from './ollama-client.js'
import { DocumentIntakeError, documentWordCount, extractTextFromDocument, ocrConfigured } from './document-intake.js'
import { ocrEnvironmentStatus } from './ocr-service.js'
import { freezePdfSnapshot, freezeReceiptBalance, loadPdfLogo, pdfFilename, quotePdfLineAmounts, readReceiptBalance, renderDocumentPdf, resolveEffectiveDesign, resolvePdfSnapshot, withLogo } from './pdf-service.js'
import { pdfRenderClient } from './pdf-worker-client.js'
import { preparePdfEmailAttachment } from './pdf-email-attachment.js'
import type { PdfBusiness, PdfData, PdfLine } from './document-pdf.js'
import { createWhatsAppService } from './whatsapp-service.js'
import { runPublicAssistant, runWorkspaceAssistant, type PublicAssistantWorkspace } from './assistant-engine.js'
import { draftBookshopQuote, type BookshopAiDraft } from './bookshop-ai.js'
import { draftScopeQuote, type ScopeAiDraft } from './scope-ai.js'
import { SCOPES, publicScopeSummary, resolveScopeForBusiness, scopeByRequestSlug, scopeBySlug } from './scope-forms.js'
import { LEGACY_INDUSTRY_SLUGS, publicScopeCatalogue } from './scope-marketing.js'
import { prepareSourcingRequest, NoUsableItemsError } from './marketplace-sourcing-ai.js'
import { currencyDigits, currencyForCountry, isKnownCurrency, listCurrencies, normalizeCurrencyCode, taxLabelForCountry } from './currencies.js'
import { convertQuote, describeRate, isStaleRate, validateMargin, validateRate, type PriorConversion } from './fx.js'
import { normaliseCriteria, parseDeliveryDays, scoreProposals, type ScorableProposal } from './proposal-scoring.js'
import { explainComparison } from './proposal-ai.js'
import { ENQUIRY_CHANNEL, enquiryDraftExternalId, enquiryDraftMessage, enquiryExternalKey, enquiryRequestExternalId, enquiryRequestMessage, enquirySubject, parseEnquiryExternalKey, type EnquiryConversationRow, type EnquiryKind } from './enquiry-inbox.js'
import { publishToOrganisation, subscribeToNotifications } from './notification-hub.js'

const prisma = new PrismaClient()
const googleOAuthClient = new OAuth2Client()

async function verifyGoogleIdentityToken(idToken: string, clientId: string) {
  const ticket = await googleOAuthClient.verifyIdToken({ idToken, audience: clientId })
  const identity = ticket.getPayload()
  if (!identity?.sub || !identity.email || identity.email_verified !== true) {
    throw new Error('Use a Google account with a verified email address.')
  }
  return identity
}
setIndustryPackResolver(async (businessType) => {
  const value = (businessType ?? '').trim()
  if (!value) return null
  const packs = await prisma.industryPack.findMany({
    where: { active: true },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    select: { id: true, slug: true, name: true, matchKeywords: true },
  })
  const totalPacks = await prisma.industryPack.count()
  if (!totalPacks) return undefined
  // Score every pack instead of taking the first substring hit, so "event transport"
  // resolves to Transport rather than Event Planning. Returns null (generic pack) when
  // nothing scores — the setup form then offers the closest partial matches.
  const match = matchIndustryPack(value, packs)
  if (!match) return null
  const fullPack = await prisma.industryPack.findUnique({ where: { id: match.pack.id }, include: { items: { orderBy: { sortOrder: 'asc' } }, templates: { orderBy: { createdAt: 'asc' } } } })
  if (!fullPack) return null
  return {
    services: fullPack.items.map((item) => ({ name: item.name, category: item.category, subcategory: item.subcategory ?? undefined, kind: item.kind === 'PRODUCT' ? 'PRODUCT' as const : 'SERVICE' as const, description: item.description ?? '', unit: item.unit, publisher: item.publisher ?? undefined, gradeLevel: item.gradeLevel ?? undefined, defaultPrice: Number(item.defaultPrice) })),
    templates: fullPack.templates.map((template) => ({ name: template.name, description: template.description, workflow: template.workflow, lineItems: Array.isArray(template.lineItems) ? template.lineItems as Array<{ description: string; unit: string }> : [], defaultNotes: template.defaultNotes ?? '', defaultTerms: template.defaultTerms ?? '' })),
  }
})
const app = express()

// ---- Async error safety ----
// Express 4 does not catch rejected promises from async handlers: a database error
// would leave the request hanging and, on Node 15+, terminate the process. Wrap every
// route handler registered below so a rejection is forwarded to the global error handler.
function forwardAsyncErrors(handler: unknown): unknown {
  if (typeof handler !== 'function' || handler.length >= 4) return handler // leave error middleware alone
  return (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = (handler as (req: Request, res: Response, next: NextFunction) => unknown)(req, res, next)
      if (result && typeof (result as Promise<unknown>).catch === 'function') (result as Promise<unknown>).catch(next)
    } catch (error) {
      next(error)
    }
  }
}
for (const method of ['get', 'post', 'put', 'patch', 'delete'] as const) {
  const register = (app[method] as (...args: unknown[]) => unknown).bind(app)
  ;(app as unknown as Record<string, unknown>)[method] = (path: unknown, ...handlers: unknown[]) =>
    handlers.length === 0 ? register(path) : register(path, ...handlers.flat().map(forwardAsyncErrors))
}
process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', reason instanceof Error ? reason.stack ?? reason.message : reason)
})

// ---- Login rate limiting (database-backed, works across multiple instances) ----
const MAX_LOGIN_ATTEMPTS = 5
const LOGIN_LOCK_MS = 15 * 60 * 1000 // 15 minutes

async function checkLoginRateLimit(key: string): Promise<{ allowed: boolean; retryAfterMs: number }> {
  const entry = await prisma.loginAttempt.findUnique({ where: { key } })
  if (entry && entry.lockedUntil && entry.lockedUntil.getTime() > Date.now()) {
    return { allowed: false, retryAfterMs: entry.lockedUntil.getTime() - Date.now() }
  }
  return { allowed: true, retryAfterMs: 0 }
}

async function recordFailedLogin(key: string) {
  const entry = await prisma.loginAttempt.findUnique({ where: { key } })
  const count = (entry?.count ?? 0) + 1
  const isLocked = count >= MAX_LOGIN_ATTEMPTS
  const lockedUntil = isLocked ? new Date(Date.now() + LOGIN_LOCK_MS) : null
  await prisma.loginAttempt.upsert({
    where: { key },
    update: { count: isLocked ? 0 : count, lockedUntil, updatedAt: new Date() },
    create: { key, count: isLocked ? 0 : count, lockedUntil },
  })
}

async function clearLoginAttempts(key: string) {
  await prisma.loginAttempt.deleteMany({ where: { key } }).catch(() => {})
}

// ---- Public endpoint rate limiting (in-memory, per-IP) ----
// Public quote endpoints (view, decide) are unauthenticated, so we limit
// by IP to prevent scraping and brute-force token guessing.
// Budget: 60 requests per 5 minutes per IP (generous — a human viewing
// a quote makes 1-2 requests; a scraper hitting thousands gets blocked).
const PUBLIC_WINDOW_MS = 5 * 60 * 1000
const PUBLIC_MAX_REQUESTS = 60
const publicHits = new Map<string, { count: number; resetAt: number }>()

// AI assistant endpoints get their own bucket. Each turn is a full model call
// (tens of seconds on the shared CPU gateway), so it must not draw on the
// general public budget: one busy marketplace page behind a carrier NAT would
// otherwise starve the assistant for every other user sharing that address.
// The limit is per-IP and deliberately tighter than the general pool.
const ASSISTANT_MAX_REQUESTS = Number(process.env.ASSISTANT_MAX_REQUESTS ?? 12)
const assistantHits = new Map<string, { count: number; resetAt: number }>()

function checkRateLimit(hits: Map<string, { count: number; resetAt: number }>, ip: string, max: number): boolean {
  const now = Date.now()
  const entry = hits.get(ip)
  if (!entry || entry.resetAt < now) {
    hits.set(ip, { count: 1, resetAt: now + PUBLIC_WINDOW_MS })
    return true
  }
  entry.count += 1
  return entry.count <= max
}

function checkPublicRateLimit(ip: string): boolean {
  return checkRateLimit(publicHits, ip, PUBLIC_MAX_REQUESTS)
}

// Clean up expired rate limit entries every 10 minutes
setInterval(() => {
  const now = Date.now()
  for (const hits of [publicHits, assistantHits]) {
    for (const [ip, entry] of hits.entries()) {
      if (entry.resetAt < now) hits.delete(ip)
    }
  }
}, 10 * 60 * 1000)

const publicRateLimit = (req: Request, res: Response, next: NextFunction) => {
  const ip = req.ip ?? req.socket.remoteAddress ?? 'unknown'
  if (!checkPublicRateLimit(ip)) {
    return res.status(429).json({ message: 'Too many requests. Please try again later.' })
  }
  next()
}

const assistantRateLimit = (req: Request, res: Response, next: NextFunction) => {
  const ip = req.ip ?? req.socket.remoteAddress ?? 'unknown'
  if (!checkRateLimit(assistantHits, ip, ASSISTANT_MAX_REQUESTS)) {
    return res.status(429).json({ message: 'You have asked the assistant a lot in a short time. Please try again in a few minutes.' })
  }
  next()
}

const port = Number(process.env.PORT ?? 4000)
const isProduction = process.env.NODE_ENV === 'production'

// ---- App secret: used for HMAC digests (OTP verification, email keys) ----
// In development a default is used for convenience. In production the app
// refuses to start if JWT_SECRET is missing or shorter than 32 characters.
// To rotate: set a new JWT_SECRET, restart the API (existing sessions become
// invalid — users will need to log in again), and optionally delete old
// Session rows: DELETE FROM "Session" WHERE "expiresAt" < NOW();
// Note: the env var is named JWT_SECRET for backwards compatibility, but
// session tokens are now opaque random tokens (not JWTs).
const appSecret = process.env.JWT_SECRET ?? (isProduction ? '' : 'dev-secret-change-me')
if (isProduction && (!appSecret || appSecret.length < 32)) {
  console.error('FATAL: JWT_SECRET must be set to a random string of at least 32 characters in production.')
  console.error('Generate one with: openssl rand -hex 32')
  process.exit(1)
}

const sessionCookieName = 'iquote_session'
const emailEncryptionKey = process.env.EMAIL_SETTINGS_ENCRYPTION_KEY

// WhatsApp sessions use a key derived from the required app secret, so shops
// can pair without separately configuring email credentials.
const whatsappEncryptionKey = appSecret ? createHmac('sha256', 'iquote-whatsapp-sessions').update(appSecret).digest() : null
function encryptWhatsAppSession(value: string) {
  if (!whatsappEncryptionKey) throw new Error('WhatsApp session encryption is not configured on the server.')
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', whatsappEncryptionKey, iv)
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  return `${iv.toString('base64')}.${cipher.getAuthTag().toString('base64')}.${encrypted.toString('base64')}`
}

function decryptWhatsAppSession(value: string) {
  if (!whatsappEncryptionKey) throw new Error('WhatsApp session encryption is not configured on the server.')
  const [ivText, tagText, encryptedText] = value.split('.')
  if (!ivText || !tagText || !encryptedText) throw new Error('Stored WhatsApp session is invalid.')
  const decipher = createDecipheriv('aes-256-gcm', whatsappEncryptionKey, Buffer.from(ivText, 'base64'))
  decipher.setAuthTag(Buffer.from(tagText, 'base64'))
  return Buffer.concat([decipher.update(Buffer.from(encryptedText, 'base64')), decipher.final()]).toString('utf8')
}

function encryptEmailSecret(value: string) {
  if (!emailEncryptionKey || emailEncryptionKey.length < 32) throw new Error('Email settings encryption is not configured on the server.')
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', createHmac('sha256', 'iquote-email-settings').update(emailEncryptionKey).digest(), iv)
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  return `${iv.toString('base64')}.${cipher.getAuthTag().toString('base64')}.${encrypted.toString('base64')}`
}

function decryptEmailSecret(value: string) {
  if (!emailEncryptionKey || emailEncryptionKey.length < 32) throw new Error('Email settings encryption is not configured on the server.')
  const [ivText, tagText, encryptedText] = value.split('.')
  if (!ivText || !tagText || !encryptedText) throw new Error('Stored email credential is invalid.')
  const decipher = createDecipheriv('aes-256-gcm', createHmac('sha256', 'iquote-email-settings').update(emailEncryptionKey).digest(), Buffer.from(ivText, 'base64'))
  decipher.setAuthTag(Buffer.from(tagText, 'base64'))
  return Buffer.concat([decipher.update(Buffer.from(encryptedText, 'base64')), decipher.final()]).toString('utf8')
}

const whatsapp = createWhatsAppService(prisma as never, { encrypt: encryptWhatsAppSession, decrypt: decryptWhatsAppSession }, async (organisationId, inbound, history) => {
  const phone = normalizeKenyanMobile(inbound.phone)
  if (!phone) return 'Thanks for contacting the shop. Please send a Kenyan mobile number so the team can follow up.'
  const organisation = await prisma.organisation.findUnique({ where: { id: organisationId }, select: { id: true, ownerId: true, name: true, businessType: true, currency: true, defaultTaxRate: true, quotePrefix: true } })
  if (!organisation) return null
  const entitlements = await getEntitlements(organisationId)
  if (!featureAllowed(entitlements, 'aiDraft')) return `Thanks for messaging ${organisation.name}. The team has received your message and will respond shortly.`
  const customerText = inbound.text.slice(0, 2000)

  let attachmentText = ''
  if (inbound.attachment) {
    try {
      attachmentText = (await extractTextFromDocument(inbound.attachment.buffer, inbound.attachment.mimeType, inbound.attachment.filename)).slice(0, 4000)
    } catch (error) {
      const message = error instanceof Error ? error.message : ''
      return message || 'I could not read that file. Please resend a clear photo or PDF, or type the items and quantities here.'
    }
  }

  const [serviceItems, existingCustomer, usedDrafts] = await Promise.all([
    prisma.serviceItem.findMany({ where: { organisationId, active: true }, select: { id: true, name: true, unit: true, defaultPrice: true, defaultTaxRate: true }, orderBy: [{ category: 'asc' }, { name: 'asc' }], take: 500 }),
    prisma.customer.findFirst({ where: { organisationId, phone, archivedAt: null }, select: { id: true, name: true } }),
    prisma.aiDraftLog.count({ where: { organisationId, createdAt: { gte: startOfMonthEAT() } } }),
  ])
  if (usedDrafts >= 100) return `Thanks for your message. ${organisation.name}'s AI assistant has reached its monthly limit, but the shop team will follow up with you.`
  const catalogue = serviceItems.map((item) => ({ id: item.id, name: item.name, unit: item.unit, defaultPrice: Number(item.defaultPrice), defaultTaxRate: item.defaultTaxRate === null ? null : Number(item.defaultTaxRate) }))
  const extracted = attachmentText ? `\n\n[Attached file ${inbound.attachment?.filename}]\n${attachmentText}` : ''
  const requestText = `${customerText}${extracted}`.slice(0, 6000)
  try {
    const result = await runWorkspaceAssistant({
      audience: 'customer',
      text: customerText || 'Please review the file I attached and help me with a quote.',
      attachmentText,
      conversation: history,
      catalogue,
      defaultTaxRate: Number(organisation.defaultTaxRate ?? 0),
      businessContext: JSON.stringify({ businessName: organisation.name, businessType: organisation.businessType, currency: organisation.currency, publicCatalogue: catalogue.map(({ name, unit, defaultPrice }) => ({ name, unit, price: defaultPrice })) }),
    })

    let createdQuote: { id: string; documentNumber: string } | null = null
    if (result.proposal) {
      const amounts = normalizeQuoteLines(result.proposal.lines, Number(organisation.defaultTaxRate ?? 0))
      const planLimits = await getEntitlements(organisationId)
      const withinPlan = quotaState(await countQuotesThisMonth(organisationId), planLimits.quotesPerMonth).allowed
      if (amounts && withinPlan) {
        createdQuote = await prisma.$transaction(async (tx) => {
          await reserveTrialSlot(tx, organisationId, 'quotes')
          const customer = existingCustomer ? { id: existingCustomer.id } : await tx.customer.create({
            data: { name: inbound.displayName?.trim().slice(0, 200) || `WhatsApp customer +${phone}`, phone, organisation: { connect: { id: organisationId } }, owner: { connect: { id: organisation.ownerId } }, contact: { create: { organisation: { connect: { id: organisationId } }, name: inbound.displayName?.trim().slice(0, 200) || `WhatsApp customer +${phone}`, phone, source: 'WHATSAPP' } } },
            select: { id: true },
          })
          const year = new Date().getFullYear()
          const sequence = await tx.quoteSequence.upsert({ where: { organisationId_year: { organisationId, year } }, update: { nextNumber: { increment: 1 } }, create: { organisationId, year, nextNumber: 1 } })
          const documentNumber = `${organisation.quotePrefix || 'QT'}-${year}-${String(sequence.nextNumber).padStart(4, '0')}`
          const quote = await tx.quote.create({
            data: {
              organisationId, ownerId: organisation.ownerId, customerId: customer.id, documentNumber, currency: organisation.currency,
              notes: result.proposal?.notes || null, subtotal: amounts.subtotal, taxTotal: amounts.taxTotal, total: amounts.total,
              lines: { create: amounts.lines },
            },
            select: { id: true, documentNumber: true },
          })
          await tx.notification.create({ data: { recipientUserId: organisation.ownerId, organisationId, quoteId: quote.id, type: 'WHATSAPP_AI_DRAFT', title: 'WhatsApp quote draft ready', body: `A quote draft was prepared for ${inbound.displayName || `+${phone}`}. Review it before sending.`, sourceKey: `whatsapp-ai-draft:${quote.id}` } })
          return quote
        })
      }
    }

    await prisma.aiDraftLog.create({ data: { organisationId, userId: organisation.ownerId, userText: requestText, rawResponse: { channel: 'WHATSAPP', reply: result.reply, proposal: result.proposal } as PrismaTypes.InputJsonValue, validatedOk: true, tokensUsed: result.tokensUsed } }).catch(() => undefined)
    if (createdQuote) return `${result.reply}\n\nI’ve sent a draft request to ${organisation.name}. The shop team will review the details and send you a confirmed quote here.`
    return result.reply
  } catch (error) {
    console.error('[whatsapp-assistant] assistant run failed', error instanceof Error ? error.message : error)
    return `Thanks for contacting ${organisation.name}. I couldn't finish that request just now, but the shop team will follow up shortly.`
  }
}, async (organisationId, inbound) => {
  // A customer sent a WhatsApp message. Record it and push it to the live
  // workspace tabs so the inbox badge, the toast and the chime react at once.
  try {
    const organisation = await prisma.organisation.findUnique({ where: { id: organisationId }, select: { ownerId: true, name: true } })
    if (!organisation) return
    const senderName = inbound.displayName || inbound.phone
    await createAndBroadcastNotification({
      recipientUserId: organisation.ownerId,
      organisationId,
      type: 'WHATSAPP_MESSAGE',
      title: `New WhatsApp message from ${senderName}`,
      body: inbound.text.slice(0, 300),
      sourceKey: `whatsapp-message:${inbound.id}`,
    })
    publishToOrganisation(organisationId, 'inbox-message', {
      channel: 'WHATSAPP',
      externalKey: inbound.phone,
      subject: senderName,
      preview: inbound.text.slice(0, 160),
    })
  } catch (error) {
    console.error('[whatsapp] could not publish incoming message', error instanceof Error ? error.message : error)
  }
}, process.env.WHATSAPP_BLOCKED_SENDERS?.split(',').map((s) => s.trim()).filter(Boolean) ?? [])

// Platform signup codes use a separate WhatsApp session and never share a
// tenant's connected number or assistant conversations.
const platformWhatsApp = createWhatsAppService({ ...prisma, whatsAppConnection: prisma.platformWhatsAppConnection } as never, { encrypt: encryptWhatsAppSession, decrypt: decryptWhatsAppSession })
let platformOtpQueue: Promise<unknown> = Promise.resolve()
let platformOtpLastSentAt = 0
const platformOtpPendingPhones = new Set<string>()

function queuePlatformOtp(phone: string, code: string, persist: () => Promise<unknown>, message?: string) {
  if (platformOtpPendingPhones.has(phone)) throw new Error('A verification code is already being sent to this number. Please wait.')
  platformOtpPendingPhones.add(phone)
  const task = platformOtpQueue.then(async () => {
    const waitMs = Math.max(0, 2000 - (Date.now() - platformOtpLastSentAt))
    if (waitMs) await new Promise((resolve) => setTimeout(resolve, waitMs))
    await platformWhatsApp.send('platform', phone, message ?? `Your iQuote sign-up verification code is ${code}. It expires in 10 minutes. If you did not request this code, ignore this message.`)
    platformOtpLastSentAt = Date.now()
    await persist()
  }).finally(() => { platformOtpPendingPhones.delete(phone) })
  platformOtpQueue = task.catch(() => undefined)
  return task
}

function normalizeInternationalWhatsAppPhone(input: unknown) {
  const raw = String(input ?? '').trim()
  if (!raw) return null
  const digits = raw.replace(/[\s().-]/g, '').replace(/^00/, '+')
  const normalized = digits.startsWith('+') ? digits.slice(1) : digits
  return /^[1-9]\d{7,14}$/.test(normalized) ? normalized : null
}

function normalizeBusinessWhatsAppRecipient(input: unknown) {
  const raw = String(input ?? '').trim()
  const digits = raw.replace(/\D/g, '')
  if (/^0[17]\d{8}$/.test(digits)) return `254${digits.slice(1)}`
  if (/^[17]\d{8}$/.test(digits)) return `254${digits}`
  if (/^00[1-9]\d{7,13}$/.test(digits)) return digits.slice(2)
  if (/^[1-9]\d{7,14}$/.test(digits)) return digits
  return null
}

async function sendBusinessWhatsAppMessage(organisationId: string, rawPhone: unknown, content: string, displayName?: string) {
  const phone = normalizeBusinessWhatsAppRecipient(rawPhone)
  if (!phone) throw new Error('Enter a valid WhatsApp number with country code.')
  const state = await whatsapp.status(organisationId)
  if (state.status !== 'CONNECTED') throw new Error('Connect this business WhatsApp number in Settings before sending with Baileys.')
  const priorConversation = await prisma.inboxConversation.findUnique({ where: { organisationId_channel_externalKey: { organisationId, channel: 'WHATSAPP', externalKey: phone } }, select: { id: true } })
  if (priorConversation) {
    const recent = await prisma.inboxMessage.findFirst({ where: { conversationId: priorConversation.id, direction: 'OUTBOUND', createdAt: { gte: new Date(Date.now() - 30_000) } }, select: { id: true } })
    if (recent) throw new Error('A WhatsApp message was just sent to this number. Wait a moment before sending again.')
  }
  const providerId = await whatsapp.send(organisationId, phone, content)
  const contact = await prisma.contact.findFirst({ where: { organisationId, phone, archivedAt: null }, select: { id: true } })
    ?? await prisma.contact.create({ data: { organisationId, name: displayName || phone, phone, source: 'WHATSAPP' }, select: { id: true } })
  const conversation = await prisma.inboxConversation.upsert({
    where: { organisationId_channel_externalKey: { organisationId, channel: 'WHATSAPP', externalKey: phone } },
    create: { organisationId, channel: 'WHATSAPP', externalKey: phone, subject: displayName || phone, contactId: contact.id, lastMessageAt: new Date() },
    update: { contactId: contact.id, lastMessageAt: new Date() },
  })
  const message = await prisma.inboxMessage.create({ data: { conversationId: conversation.id, externalId: providerId, direction: 'OUTBOUND', authorName: 'You', content, deliveryStatus: 'SENT' } })
  return { phone, providerId, conversationId: conversation.id, messageId: message.id }
}

function encryptPlatformNcbaSecret(value: string) {
  if (!emailEncryptionKey || emailEncryptionKey.length < 32) throw new Error('Platform credential encryption is not configured on the server.')
  const iv = randomBytes(12)
  const key = createHmac('sha256', 'iquote-platform-ncba').update(emailEncryptionKey).digest()
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  return `${iv.toString('base64')}.${cipher.getAuthTag().toString('base64')}.${encrypted.toString('base64')}`
}

function decryptPlatformNcbaSecret(value: string) {
  if (!emailEncryptionKey || emailEncryptionKey.length < 32) throw new Error('Platform credential encryption is not configured on the server.')
  const [ivText, tagText, encryptedText] = value.split('.')
  if (!ivText || !tagText || !encryptedText) throw new Error('Stored NCBA credential is invalid.')
  const key = createHmac('sha256', 'iquote-platform-ncba').update(emailEncryptionKey).digest()
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivText, 'base64'))
  decipher.setAuthTag(Buffer.from(tagText, 'base64'))
  return Buffer.concat([decipher.update(Buffer.from(encryptedText, 'base64')), decipher.final()]).toString('utf8')
}

async function hydratePlatformNcbaConfig() {
  const row = await prisma.platformNcbaConfig.findUnique({ where: { id: 'platform' } })
  if (row?.stkUsernameCiphertext && row.stkSecretCiphertext && row.paybillNumber && row.tillAccountNumber) {
    setPlatformNcbaConfig({ username: decryptPlatformNcbaSecret(row.stkUsernameCiphertext), secret: decryptPlatformNcbaSecret(row.stkSecretCiphertext), paybill: row.paybillNumber, tillAccount: row.tillAccountNumber })
  } else {
    setPlatformNcbaConfig(null)
  }
}

function encryptMfaSecret(value: string) {
  const iv = randomBytes(12)
  const key = createHmac('sha256', appSecret).update('iquote-superadmin-mfa').digest()
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  return `enc:v1:${iv.toString('base64')}:${cipher.getAuthTag().toString('base64')}:${encrypted.toString('base64')}`
}

function decryptMfaSecret(value: string) {
  if (!value.startsWith('enc:v1:')) return value // Upgrade legacy plaintext records on successful verification.
  const [, , ivText, tagText, encryptedText] = value.split(':')
  if (!ivText || !tagText || !encryptedText) throw new Error('Stored authenticator secret is invalid.')
  const key = createHmac('sha256', appSecret).update('iquote-superadmin-mfa').digest()
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivText, 'base64'))
  decipher.setAuthTag(Buffer.from(tagText, 'base64'))
  return Buffer.concat([decipher.update(Buffer.from(encryptedText, 'base64')), decipher.final()]).toString('utf8')
}

// ---- CORS: explicit trusted origins only ----
// TRUSTED_ORIGINS is a comma-separated list of exact URLs allowed to make
// credentialed requests (e.g. "https://iquote.trendscore.co.ke").
// In development, localhost origins are auto-allowed.
const trustedOrigins: string[] = (process.env.TRUSTED_ORIGINS ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)

const devOrigins = [
  'http://localhost:5173',
  'http://localhost:5174',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:5174',
]

function isOriginAllowed(origin: string | undefined): boolean {
  if (!origin) return false
  // Exact match against trusted list
  if (trustedOrigins.includes(origin)) return true
  // Dev origins only in non-production
  if (!isProduction && devOrigins.includes(origin)) return true
  // Tenant subdomains: https://*.trendscore.co.ke (wildcard from TENANT_BASE_DOMAIN)
  const baseDomain = process.env.TENANT_BASE_DOMAIN
  if (baseDomain) {
    const subdomainPrefix = `https://*.${baseDomain}`
    // Match https://anything.trendscore.co.ke
    const wildcardRegex = new RegExp(`^https://[a-z0-9-]+\\.${baseDomain.replace(/\./g, '\\.')}$`, 'i')
    if (wildcardRegex.test(origin)) return true
    void subdomainPrefix // kept for documentation
  }
  return false
}

app.use(
  cors({
    origin: (origin, callback) => {
      if (isOriginAllowed(origin)) callback(null, true)
      else callback(null, false) // reject silently — don't echo the origin
    },
    credentials: true,
  }),
)

// ---- CSRF protection: reject non-safe methods without trusted Origin ----
// For cookie-authenticated requests, the browser automatically sends the
// Origin header on cross-site requests. We reject POST/PUT/DELETE/PATCH
// if the Origin is missing or not trusted. GET/HEAD/OPTIONS are allowed.
const SAFE_METHODS = ['GET', 'HEAD', 'OPTIONS']
app.use((req, res, next) => {
  if (SAFE_METHODS.includes(req.method)) return next()
  // NCBA posts provider-signed payment notifications from its servers without a browser Origin.
  // The callback handler validates its per-merchant credentials and signed hash before applying money.
  if (req.method === 'POST' && req.path === '/api/webhooks/ncba/customer-payment') return next()
  // Resend posts delivery events from its servers without a browser Origin too. The
  // handler verifies the Svix signature against the raw body before touching any
  // delivery record, so the request cannot be forged.
  if (req.method === 'POST' && req.path === '/api/webhooks/resend') return next()
  const origin = req.headers.origin
  // If no Origin header, check Referer as fallback
  const referer = req.headers.referer
  const checkUrl = origin ?? (referer ? new URL(referer).origin : undefined)
  if (!checkUrl) {
    // No Origin/Referer at all — could be a direct API call (e.g. curl).
    // Allow in development, reject in production for cookie-authenticated writes.
    if (!isProduction) return next()
    return res.status(403).json({ message: 'Missing Origin header.' })
  }
  if (!isOriginAllowed(checkUrl)) {
    return res.status(403).json({ message: 'Origin not allowed.' })
  }
  next()
})

// ---- Trust proxy: needed behind Nginx for correct req.ip, secure cookies ----
app.set('trust proxy', isProduction ? 1 : false)

// ---- Webhook raw body capture for signature verification ----
// The webhook endpoint needs the raw body to verify the Svix/Resend signature.
// We store it on the request object for later use.
//
// This parser must be registered BEFORE the generic express.json() below. The
// generic parser consumes the request stream, so by the time a later parser
// runs the body is already drained and `rawBody` is never captured. That made
// every webhook fail with "Missing request body" and no delivery event was
// ever processed.
app.use('/api/webhooks/resend', express.json({
  limit: '1mb',
  verify: (req: Request & { rawBody?: Buffer }, _res, buf) => {
    req.rawBody = buf
  },
}))

app.use(express.json({ limit: '10mb' }))
app.use(cookieParser())

// ---- Logo uploads: static serving ----
const uploadsDir = process.env.UPLOADS_DIR ?? join(process.cwd(), 'uploads')
app.use('/uploads/job-attachments', (_req, res) => res.status(404).end())
app.use('/uploads/marketplace-private', (_req, res) => res.status(404).end())
app.use('/uploads', express.static(uploadsDir, { maxAge: '7d', immutable: true }))

function readTokenFromRequest(req: Request) {
  const cookieToken = req.cookies?.[sessionCookieName]
  if (cookieToken) return cookieToken

  const headerToken = req.headers.authorization
  if (headerToken && headerToken.startsWith('Bearer ')) {
    return headerToken.slice('Bearer '.length)
  }

  return null
}

function sendSessionCookie(res: Response, token: string) {
  res.cookie(sessionCookieName, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  })
}

function clearSessionCookie(res: Response) {
  res.clearCookie(sessionCookieName, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
  })
}

// ---- Session token hashing ----
// We store SHA-256 hashes of opaque session tokens in the database, never
// raw tokens. This way a database leak does not expose valid session tokens.
// The raw token is only ever sent to the user via the httpOnly cookie.
function hashToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex')
}

type SessionRequest = Pick<Request, 'headers' | 'ip'>

function identifyDevice(request?: SessionRequest) {
  const agent = String(request?.headers['user-agent'] ?? '')
  const mobile = /android|iphone|ipod|ipad|mobile|tablet|windows phone/i.test(agent)
  const deviceType = mobile ? 'MOBILE' : 'DESKTOP'
  const deviceLabel = /iphone/i.test(agent) ? 'iPhone' : /ipad/i.test(agent) ? 'iPad' : /android/i.test(agent) ? 'Android device' : /windows/i.test(agent) ? 'Windows desktop' : /macintosh|mac os/i.test(agent) ? 'Mac desktop' : /cros/i.test(agent) ? 'Chromebook' : mobile ? 'Mobile device' : 'Desktop device'
  return { deviceType, deviceLabel, ipAddress: request?.ip?.slice(0, 64) ?? null }
}

async function issueSession(userId: string, mfaVerified = false, request?: SessionRequest): Promise<string> {
  const rawToken = randomBytes(32).toString('hex')
  const tokenHash = hashToken(rawToken)
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
  const device = identifyDevice(request)

  await prisma.$transaction(async (transaction) => {
    // Serialize sign-ins per user and replace the previous same-category session. This keeps one
    // mobile and one desktop slot active without silently evicting the other device category.
    // The lock returns PostgreSQL `void`, which Prisma cannot deserialize, so cast it to text.
    await transaction.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 0))::text AS locked`
    await transaction.session.deleteMany({ where: { userId, deviceType: device.deviceType } })
    const remainingSessions = await transaction.session.findMany({ where: { userId, expiresAt: { gt: new Date() } }, orderBy: { lastSeenAt: 'desc' }, select: { id: true } })
    if (remainingSessions.length > 1) await transaction.session.deleteMany({ where: { id: { in: remainingSessions.slice(1).map((session) => session.id) } } })
    await transaction.session.create({
      data: { token: tokenHash, userId, expiresAt, ...device, lastSeenAt: new Date(), ...(mfaVerified ? { mfaVerifiedAt: new Date() } : {}) },
    })
  })

  return rawToken
}

function toPublicUser(user: { id: string; name: string; email: string; role?: string; teamRole?: string }) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role ?? 'USER',
    teamRole: user.teamRole ?? 'OWNER',
  }
}

function getRequestUser(req: Request) {
  return (req as Request & { user?: { id: string; name: string; email: string; role?: string; teamRole?: string } }).user
}

async function writeSuperadminAudit(req: Request, actor: { id: string; email: string }, action: string, targetType: string, targetId: string | null, summary: string, metadata?: PrismaTypes.InputJsonValue, db: PrismaTypes.TransactionClient | typeof prisma = prisma) {
  return (db as any).superadminAuditEvent.create({
    data: {
      actorId: actor.id,
      actorEmail: actor.email,
      action,
      targetType,
      targetId,
      summary,
      ...(metadata ? { metadata } : {}),
      ipAddress: req.ip ?? req.socket.remoteAddress ?? null,
      userAgent: String(req.headers['user-agent'] ?? '').slice(0, 300) || null,
    },
  })
}

function verificationDigest(email: string, code: string) {
  return createHmac('sha256', appSecret).update(`${email}:${code}`).digest('hex')
}

function phoneVerificationDigest(email: string, phone: string, code: string) {
  return createHmac('sha256', appSecret).update(`${email}:${phone}:${code}`).digest('hex')
}

function createdEmailKey(email: string) {
  return createHmac('sha256', appSecret).update(email).digest('hex')
}

function platformSenderEmail() {
  return process.env.RESEND_FROM_EMAIL || process.env.BILLING_FROM_EMAIL || process.env.EMAIL_FROM || process.env.SMTP_FROM || ''
}

function platformSenderName() {
  return process.env.RESEND_FROM_NAME || process.env.BILLING_FROM_NAME || process.env.EMAIL_FROM_NAME || process.env.PLATFORM_NAME || 'iQuote'
}

function platformEmailReady() {
  return Boolean(process.env.RESEND_API_KEY && platformSenderEmail())
}

/**
 * Work out the delivery status for a failed send. A suppressed recipient is
 * reported as SUPPRESSED so the user can see that the address itself is the
 * problem, which is a different fix from a generic send failure.
 */
function deliveryFailureStatus(error: unknown): { status: 'SUPPRESSED' | 'FAILED'; message: string } {
  const message = error instanceof Error ? error.message : 'Email delivery failed.'
  if (error instanceof SuppressedRecipientError) return { status: 'SUPPRESSED', message }
  return { status: 'FAILED', message }
}

async function checkResendProviderHealth(): Promise<string> {
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) return 'NOT_CONFIGURED'
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 5000)
  try {
    const response = await fetch('https://api.resend.com/domains', {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: controller.signal,
    })
    if (response.ok) return 'HEALTHY'
    if (response.status === 401 || response.status === 403) return 'INVALID_CREDENTIALS'
    return `HTTP_${response.status}`
  } catch {
    return 'UNAVAILABLE'
  } finally {
    clearTimeout(timeout)
  }
}

/**
 * Check whether the provider has an address on its suppression list.
 *
 * Resend accepts a send request for a suppressed address, returns a message id,
 * and then never actually sends the message. The delivery looks "Sent" in our
 * records while the customer never receives anything, and the only sign is the
 * `email.suppressed` webhook, which may not be configured. Checking before the
 * send turns a silent no-op into a clear error the user can act on.
 *
 * Returns the suppression reason when the address is suppressed, or null when
 * the address is fine or the check could not be completed (never block a send
 * on a lookup failure).
 */
async function findProviderSuppression(email: string, apiKey: string): Promise<string | null> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 5000)
  try {
    const response = await fetch(`https://api.resend.com/suppressions?email=${encodeURIComponent(email)}&limit=10`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: controller.signal,
    })
    if (!response.ok) return null
    const body = await response.json().catch(() => ({})) as { data?: Array<{ email?: string; origin?: string; created_at?: string }> }
    const match = body.data?.find((row) => row.email?.toLowerCase() === email.toLowerCase())
    if (!match) return null
    const origin = match.origin ?? 'unknown'
    return origin === 'bounce'
      ? 'This address bounced on an earlier email and the provider has blocked further sends to it. Check the address, then remove it from the provider suppression list before resending.'
      : 'The email provider has blocked sends to this address. Verify the address before resending.'
  } catch {
    // A lookup failure must never stop a legitimate send.
    return null
  } finally {
    clearTimeout(timeout)
  }
}

type SendEmailResult = { success: true; messageId: string | null }

/**
 * Raised when the provider accepted the request but will not actually deliver
 * the message because the recipient address is on its suppression list.
 * Carries a distinct marker so delivery records can show SUPPRESSED rather than
 * a generic failure.
 */
class SuppressedRecipientError extends Error {
  readonly suppressed = true
  constructor(message: string) {
    super(message)
    this.name = 'SuppressedRecipientError'
  }
}

async function sendEmail(
  to: string,
  subject: string,
  html: string,
  idempotencyKey: string,
  organisationId?: string,
  attachments?: Array<{ filename: string; content: string }>,
  cc?: string[] | string,
  replyToOverride?: string,
): Promise<SendEmailResult | false> {
  const tenantSettings = organisationId ? await prisma.tenantEmailSettings.findUnique({ where: { organisationId } }) : null
  const tenantKey = tenantSettings?.provider === 'CUSTOM' && tenantSettings.resendApiKeyCiphertext ? decryptEmailSecret(tenantSettings.resendApiKeyCiphertext) : null
  const apiKey = tenantKey ?? process.env.RESEND_API_KEY
  const senderEmail = platformSenderEmail()
  const from = tenantKey && tenantSettings?.senderEmail
    ? `${tenantSettings.senderName || 'iQuote'} <${tenantSettings.senderEmail}>`
    : senderEmail ? `${platformSenderName()} <${senderEmail}>` : ''
  if (!apiKey || !from) return false

  // The provider accepts sends to a suppressed address and returns a message id,
  // but never delivers the message. Fail here so the user sees the real reason
  // instead of a delivery that silently shows "Sent".
  const suppression = await findProviderSuppression(to, apiKey)
  if (suppression) throw new SuppressedRecipientError(suppression)

  // Replies go to the sending business when one is supplied, otherwise to platform support.
  const replyTo = (replyToOverride && isValidEmail(replyToOverride) ? replyToOverride : process.env.SUPPORT_EMAIL) || undefined

  const ccList = Array.isArray(cc)
    ? cc.map((item) => String(item).trim()).filter(Boolean)
    : (cc ? String(cc).split(',').map((item) => item.trim()).filter(Boolean) : [])

  const body: Record<string, unknown> = {
    from,
    to: [to],
    subject,
    html,
    ...(ccList.length > 0 ? { cc: ccList } : {}),
    ...(replyTo ? { reply_to: replyTo } : {}),
  }
  if (attachments && attachments.length > 0) {
    body.attachments = attachments
  }

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey,
    },
    body: JSON.stringify(body),
  })
  if (!response.ok) {
    console.error(`Resend email failed (${response.status}).`)
    throw new Error('Email delivery failed. Check the Resend API key and verified sender address.')
  }
  const responseBody = await response.json().catch(() => ({})) as { id?: string }
  if (tenantSettings?.provider === 'CUSTOM' && tenantSettings.customDomain && tenantSettings.domainStatus !== 'VERIFIED') {
    const domainResponse = await fetch(`https://api.resend.com/domains`, { headers: { Authorization: `Bearer ${tenantKey}` } })
    if (domainResponse.ok) {
      const domains = await domainResponse.json() as { data?: Array<{ name?: string; status?: string; records?: unknown[] }> }
      const domain = domains.data?.find((item) => item.name?.toLowerCase() === tenantSettings.customDomain?.toLowerCase())
      if (domain?.status === 'verified') {
        await prisma.tenantEmailSettings.update({ where: { organisationId: tenantSettings.organisationId }, data: { domainStatus: 'VERIFIED', verifiedAt: new Date(), domainRecords: domain.records as object[] | undefined } })
      }
    }
  }
  return { success: true as const, messageId: responseBody.id ?? null }
}

async function getOrganisationId(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { activeOrganisationId: true }
  })
  if (user?.activeOrganisationId) return user.activeOrganisationId
  const owned = await prisma.organisation.findFirst({
    where: { ownerId: userId },
    select: { id: true }
  })
  if (owned?.id) return owned.id
  // Tier 3: fall back to any membership, preferring higher roles joined earlier
  const membership = await prisma.organisationMembership.findFirst({
    where: { userId },
    orderBy: [{ role: 'desc' }, { joinedAt: 'asc' }, { id: 'asc' }],
  })
  return membership?.organisationId ?? null
}

async function getWorkspaceSuspension(userId: string) {
  const organisationId = await getOrganisationId(userId)
  if (!organisationId) return null
  return prisma.organisation.findUnique({ where: { id: organisationId }, select: { status: true, suspensionReason: true } })
}

function workspaceAccessError(status: string, suspensionReason?: string | null) {
  if (status === 'SUSPENDED') return { message: `This workspace is suspended. ${suspensionReason ?? 'Contact iQuote support for assistance.'}`, code: 'WORKSPACE_SUSPENDED' }
  if (status === 'ARCHIVED') return { message: 'This workspace has been archived. Contact iQuote support if you need access restored.', code: 'WORKSPACE_ARCHIVED' }
  return null
}

async function workspaceIsActive(organisationId: string) {
  const organisation = await prisma.organisation.findUnique({ where: { id: organisationId }, select: { status: true } })
  return organisation?.status === 'ACTIVE'
}

function makeSubdomainBase(name: string) {
  let slug = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '')
  slug ||= 'business'
  if (['admin', 'api', 'iquote', 'www'].includes(slug)) slug = `${slug}-workspace`
  return slug
}

async function allocateSubdomain(transaction: PrismaTypes.TransactionClient, businessName: string) {
  const base = makeSubdomainBase(businessName)
  // pg_advisory_xact_lock returns void; cast to text so Prisma can deserialize it.
  await transaction.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${base}))::text`
  let candidate = base
  let suffix = 2
  while (await transaction.organisation.findUnique({ where: { subdomain: candidate }, select: { id: true } })) {
    candidate = `${base.slice(0, 44)}-${suffix++}`
  }
  return candidate
}

function tenantSubdomainFromHost(host: string) {
  const hostname = host.toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '')
  const baseDomain = (process.env.TENANT_BASE_DOMAIN ?? 'trendscore.co.ke').toLowerCase().replace(/^\.+|\.+$/g, '')
  const suffix = `.${baseDomain}`
  if (!hostname.endsWith(suffix)) return null
  const label = hostname.slice(0, -suffix.length)
  if (!label || label.includes('.') || ['www', 'iquote', 'api'].includes(label)) return null
  return label
}

async function ensureIndustryDefaults(organisationId: string) {
  const organisation = await prisma.organisation.findUnique({ where: { id: organisationId }, select: { businessType: true } })
  if (!organisation) return
  const pack = await getIndustryPack(organisation.businessType)
  await prisma.serviceItem.createMany({
    data: seedableIndustryPack(pack).services.map((item) => ({ organisationId, ...item, isStarter: true })),
    skipDuplicates: true,
  })
  await prisma.quoteTemplate.createMany({
    data: pack.templates.map((template) => ({ organisationId, ...template, isStarter: true })),
    skipDuplicates: true,
  })
}

/**
 * The catalogue (services and products) a business may file items under. Driven by the
 * industry pack for the business type, so a bookshop only ever offers bookshop categories
 * and a cleaner only cleaning categories. Categories the business already uses are kept
 * on the list so older items stay editable after a business-type change.
 */
async function catalogueCategoryContext(organisationId: string) {
  const organisation = await prisma.organisation.findUnique({ where: { id: organisationId }, select: { businessType: true } })
  const businessType = (organisation?.businessType ?? '').trim()
  const pack = await getIndustryPack(organisation?.businessType)
  const existing = await existingCatalogueCategories(organisationId)
  return {
    pack,
    // True when the business never chose a business type (the generic pack is only a stand-in).
    businessTypeMissing: !businessType,
    // The one list every endpoint returns: own-pack categories plus the ones already in use.
    categories: catalogueCategoryOptions(pack, existing),
    existing,
  }
}

async function existingCatalogueCategories(organisationId: string): Promise<string[]> {
  const rows = await prisma.serviceItem.findMany({ where: { organisationId, active: true }, distinct: ['category'], select: { category: true } })
  return rows.map((row) => row.category)
}

function roundMoney(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

function quoteLineRevisionSummary(previous: Array<{ description: string; quantity: unknown; unit: string; unitPrice: unknown; taxRate: unknown }>, current: Array<{ description: string; quantity: unknown; unit: string; unitPrice: unknown; taxRate: unknown }>): string[] {
  const shared = Math.min(previous.length, current.length)
  let changed = 0
  for (let index = 0; index < shared; index += 1) {
    const before = previous[index]
    const after = current[index]
    if (before.description !== after.description || Number(before.quantity) !== Number(after.quantity) || before.unit !== after.unit || Number(before.unitPrice) !== Number(after.unitPrice) || Number(before.taxRate ?? 0) !== Number(after.taxRate ?? 0)) changed += 1
  }
  const summary: string[] = []
  const added = current.length - shared
  const removed = previous.length - shared
  if (added) summary.push(`${added} line item${added === 1 ? '' : 's'} added`)
  if (removed) summary.push(`${removed} line item${removed === 1 ? '' : 's'} removed`)
  if (changed) summary.push(`${changed} existing line item${changed === 1 ? '' : 's'} changed`)
  return summary.length ? summary : ['Quotation details reviewed']
}

async function getNetInvoiceAllocations(db: any, invoiceId: string, organisationId: string) {
  const [allocated, reversed] = await Promise.all([
    db.paymentAllocation.aggregate({ where: { invoiceId, organisationId, eventType: 'ALLOCATE' }, _sum: { amount: true } }),
    db.paymentAllocation.aggregate({ where: { invoiceId, organisationId, eventType: 'REVERSE' }, _sum: { amount: true } }),
  ])
  return roundMoney(Number(allocated._sum.amount ?? 0) - Number(reversed._sum.amount ?? 0))
}

async function updateInvoiceFromLedger(tx: any, invoice: any, organisationId: string) {
  const [allocated, reversed, refunds] = await Promise.all([
    tx.paymentAllocation.aggregate({ where: { invoiceId: invoice.id, organisationId, eventType: 'ALLOCATE' }, _sum: { amount: true } }),
    tx.paymentAllocation.aggregate({ where: { invoiceId: invoice.id, organisationId, eventType: 'REVERSE' }, _sum: { amount: true } }),
    tx.paymentRefund.aggregate({ where: { invoiceId: invoice.id, organisationId }, _sum: { amount: true } }),
  ])
  const netPaid = roundMoney(Number(allocated._sum.amount ?? 0) - Number(reversed._sum.amount ?? 0) - Number(refunds._sum.amount ?? 0))
  const balanceDue = roundMoney(Number(invoice.total) - netPaid)
  const status = invoice.status === 'CANCELLED' || invoice.status === 'DRAFT' ? invoice.status : balanceDue <= 0.001 ? 'PAID' : netPaid > 0 ? 'PARTIALLY_PAID' : invoice.dueDate && invoice.dueDate < new Date() ? 'OVERDUE' : 'SENT'
  return tx.invoice.update({ where: { id: invoice.id }, data: { amountPaid: netPaid, balanceDue, status } })
}

async function listInvoiceAllocatedPayments(db: any, invoiceId: string, organisationId: string) {
  const events = await db.paymentAllocation.findMany({
    where: { invoiceId, organisationId },
    orderBy: { createdAt: 'asc' },
    include: { payment: { include: { invoice: { select: { invoiceNumber: true } } } } },
  })
  const byPayment = new Map<string, { amount: number; payment: any }>()
  for (const event of events) {
    const current = byPayment.get(event.paymentId) ?? { amount: 0, payment: event.payment }
    current.amount += event.eventType === 'ALLOCATE' ? Number(event.amount) : -Number(event.amount)
    byPayment.set(event.paymentId, current)
  }
  const entries = [...byPayment.values()].filter((entry) => entry.amount > 0.001)
  if (!entries.length) return []
  const paymentIds = entries.map((entry) => entry.payment.id)
  const refunds = await db.paymentRefund.findMany({ where: { invoiceId, organisationId, paymentId: { in: paymentIds } }, orderBy: { createdAt: 'asc' } })
  const deliveries = await db.receiptDelivery.findMany({ where: { paymentId: { in: paymentIds } }, orderBy: { createdAt: 'desc' } })
  return entries.map(({ amount, payment }) => ({
    id: payment.id,
    receiptNumber: payment.receiptNumber || `RCP-${payment.id.toUpperCase()}`,
    amount: roundMoney(amount),
    sourceAmount: Number(payment.amount),
    currency: payment.currency,
    method: payment.method,
    reference: payment.reference,
    isDeposit: payment.isDeposit ?? false,
    paymentDate: payment.paymentDate,
    receivedBy: payment.receivedBy,
    createdAt: payment.createdAt,
    invoiceNumber: payment.invoice.invoiceNumber,
    refunds: refunds.filter((refund: any) => refund.paymentId === payment.id).map((refund: any) => ({ ...refund, amount: Number(refund.amount) })),
    receiptDeliveries: deliveries.filter((delivery: any) => delivery.paymentId === payment.id).map((delivery: any) => ({
      id: delivery.id,
      recipientEmail: delivery.recipientEmail,
      recipientName: delivery.recipientName,
      status: delivery.status,
      errorMessage: delivery.errorMessage,
      attachedPdf: delivery.attachedPdf,
      pdfBytes: delivery.pdfBytes,
      attachmentError: delivery.attachmentError,
      sentAt: delivery.sentAt,
      createdAt: delivery.createdAt,
    })),
  }))
}

async function listInvoiceAllocationHistory(db: any, invoiceId: string, organisationId: string) {
  const events = await db.paymentAllocation.findMany({
    where: { invoiceId, organisationId },
    orderBy: { createdAt: 'desc' },
    include: { payment: { select: { receiptNumber: true } }, invoice: { select: { invoiceNumber: true } } },
  })
  return events.map((event: any) => ({ ...event, amount: Number(event.amount), receiptNumber: event.payment.receiptNumber || `RCP-${event.paymentId.toUpperCase()}`, invoiceNumber: event.invoice.invoiceNumber }))
}

function normalizeQuoteLines(input: unknown, defaultTaxRate: number) {
  if (!Array.isArray(input)) return null
  const lines: Array<{ description: string; quantity: number; unit: string; unitPrice: number; baseUnitPrice: number | null; fxSourceUnitPrice: number | null; taxRate: number | null; position: number }> = []

  for (const [position, value] of input.entries()) {
    if (!value || typeof value !== 'object') return null
    const line = value as Record<string, unknown>
    const description = String(line.description ?? '').trim()
    if (!description) continue
    const quantity = Number(line.quantity)
    const unitPrice = Number(line.unitPrice)
    const hasBaseUnitPrice = line.baseUnitPrice !== undefined && line.baseUnitPrice !== null
    const baseUnitPrice = hasBaseUnitPrice ? Number(line.baseUnitPrice) : null
    const fxSourceUnitPrice = line.fxSourceUnitPrice === undefined || line.fxSourceUnitPrice === null || line.fxSourceUnitPrice === '' ? null : Number(line.fxSourceUnitPrice)
    const rawTax = line.taxRate === '' || line.taxRate === undefined ? defaultTaxRate : line.taxRate
    const taxRate = rawTax === null ? null : Number(rawTax)
    const unit = String(line.unit ?? 'unit').trim() || 'unit'

    if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitPrice) || unitPrice < 0 || (baseUnitPrice !== null && (!Number.isFinite(baseUnitPrice) || baseUnitPrice < 0))) return null
    if (fxSourceUnitPrice !== null && (!Number.isFinite(fxSourceUnitPrice) || fxSourceUnitPrice < 0)) return null
    if (taxRate !== null && (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100)) return null
    lines.push({ description, quantity, unit, unitPrice, baseUnitPrice, fxSourceUnitPrice, taxRate, position })
  }

  const subtotal = roundMoney(lines.reduce((sum, line) => sum + line.quantity * (line.baseUnitPrice ?? line.unitPrice), 0))
  const taxTotal = roundMoney(lines.reduce((sum, line) => sum + line.quantity * line.unitPrice * (line.taxRate ?? 0) / 100, 0))
  return { lines, subtotal, taxTotal, total: roundMoney(subtotal + taxTotal) }
}

function priceQuoteAmounts(
  amounts: NonNullable<ReturnType<typeof normalizeQuoteLines>>,
  priceList: { discountType: string; discountValue: unknown } | null,
) {
  const lines = amounts.lines.map((line) => {
    const baseUnitPrice = Number(line.baseUnitPrice ?? line.unitPrice)
    // A price list re-prices the line from its list figure (expressed in the quote currency), so the
    // line is no longer a converted foreign-currency price and its FX source is dropped.
    const priorFxSourceUnitPrice = line.fxSourceUnitPrice
    const unitPrice = priceList
      ? roundMoney(priceList.discountType === 'PERCENT'
        ? baseUnitPrice * (1 - Number(priceList.discountValue) / 100)
        : Math.max(0, baseUnitPrice - Number(priceList.discountValue)))
      : (line.baseUnitPrice ?? line.unitPrice)
    return { ...line, unitPrice, baseUnitPrice: priceList ? baseUnitPrice : null, fxSourceUnitPrice: priceList ? null : priorFxSourceUnitPrice }
  })
  const subtotal = roundMoney(lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0))
  const taxTotal = roundMoney(lines.reduce((sum, line) => sum + line.quantity * line.unitPrice * (line.taxRate ?? 0) / 100, 0))
  return { lines, subtotal, taxTotal, total: roundMoney(subtotal + taxTotal) }
}

function serializeQuote<T extends { subtotal: unknown; taxTotal: unknown; total: unknown; lines?: Array<{ quantity: unknown; unitPrice: unknown; taxRate: unknown }> }>(quote: T) {
  const record = quote as T & { exchangeRate?: unknown; fxMarginPercent?: unknown; fxLine?: unknown }
  return {
    ...quote,
    subtotal: Number(quote.subtotal),
    taxTotal: Number(quote.taxTotal),
    total: Number(quote.total),
    exchangeRate: record.exchangeRate == null ? null : Number(record.exchangeRate),
    fxMarginPercent: record.fxMarginPercent == null ? null : Number(record.fxMarginPercent),
    lines: quote.lines?.map((line) => {
      const amounts = line as typeof line & { baseUnitPrice?: unknown; fxSourceUnitPrice?: unknown }
      return {
        ...line,
        quantity: Number(line.quantity),
        unitPrice: Number(line.unitPrice),
        // Prisma Decimal columns serialize as strings: the editor expects numbers for these two.
        ...(amounts.baseUnitPrice === undefined ? {} : { baseUnitPrice: amounts.baseUnitPrice == null ? null : Number(amounts.baseUnitPrice) }),
        ...(amounts.fxSourceUnitPrice === undefined ? {} : { fxSourceUnitPrice: amounts.fxSourceUnitPrice == null ? null : Number(amounts.fxSourceUnitPrice) }),
        taxRate: line.taxRate === null ? null : Number(line.taxRate),
      }
    }),
  }
}

// ---- Multi-currency quotes (Phase A) ----

/** The organisation's base currency: the currency catalogue prices and drafts are held in. */
function baseCurrencyOf(organisation: { currency?: string | null }) {
  return normalizeCurrencyCode(organisation.currency) ?? 'KES'
}

/**
 * The "1 ZAR = 7.12 KES, 18 Dec 2026" line for a converted quote, or null for a quote in the
 * base currency. Both PDF renderers print it so the converted figure can be reproduced.
 */
function quoteFxLine(quote: { currency: string; baseCurrency?: string | null; exchangeRate?: unknown; exchangeRateAsOf?: Date | string | null }) {
  if (!quote.baseCurrency || quote.baseCurrency === quote.currency || quote.exchangeRate == null || !quote.exchangeRateAsOf) return null
  const rate = Number(quote.exchangeRate)
  if (!Number.isFinite(rate) || rate <= 0) return null
  return describeRate(quote.baseCurrency, quote.currency, rate, new Date(quote.exchangeRateAsOf))
}

function serializeExchangeRate(row: { id: string; baseCurrency: string; quoteCurrency: string; rate: unknown; asOf: Date; source: string; note: string | null; createdBy: string | null; createdAt: Date }) {
  return {
    id: row.id,
    baseCurrency: row.baseCurrency,
    quoteCurrency: row.quoteCurrency,
    rate: Number(row.rate),
    asOf: row.asOf.toISOString(),
    source: row.source,
    note: row.note,
    stale: isStaleRate(row.asOf),
  }
}

async function loadUserFromToken(token: string) {
  try {
    const tokenHash = hashToken(token)
    const session = await prisma.session.findFirst({ where: { token: tokenHash, expiresAt: { gt: new Date() } } })
    if (!session) return null
    if (Date.now() - session.lastSeenAt.getTime() > 5 * 60 * 1000) {
      void prisma.session.updateMany({ where: { id: session.id }, data: { lastSeenAt: new Date() } }).catch(() => undefined)
    }
    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      select: { id: true, name: true, email: true, role: true, teamRole: true },
    })

    return user ? toPublicUser(user) : null
  } catch {
    return null
  }
}

async function markSessionMfaVerified(token: string) {
  await prisma.session.updateMany({ where: { token: hashToken(token), expiresAt: { gt: new Date() } }, data: { mfaVerifiedAt: new Date() } })
}

async function hasVerifiedSuperadminSession(token: string, userId: string) {
  const account = await prisma.user.findUnique({ where: { id: userId }, select: { mfaEnabled: true, mfaEnabledAt: true } })
  if (!account?.mfaEnabled) return true
  if (!account.mfaEnabledAt) return false
  const session = await prisma.session.findFirst({ where: { token: hashToken(token), expiresAt: { gt: new Date() } }, select: { mfaVerifiedAt: true } })
  return Boolean(session?.mfaVerifiedAt && session.mfaVerifiedAt >= account.mfaEnabledAt)
}

async function refreshSubscriptionState(organisationId: string) {
  const subscription = await prisma.subscription.findUnique({ where: { organisationId } })
  if (!subscription) return null
  const now = new Date()
  const expiredTrial = subscription.status === 'TRIALING' && subscription.trialEndsAt <= now
  const expiredPaidPeriod = subscription.status === 'ACTIVE' && subscription.currentPeriodEndsAt !== null && subscription.currentPeriodEndsAt <= now
  if (expiredTrial || expiredPaidPeriod) {
    return prisma.subscription.update({ where: { organisationId }, data: { status: 'EXPIRED' } })
  }
  return subscription
}

const BILLING_PLANS = ['STARTER', 'GROWTH', 'TEAM'] as const

function isActiveSupplierSubscription(subscription: { plan: string; status: string; currentPeriodEnd: Date | null } | null, now = new Date()) {
  return Boolean(subscription && subscription.status === 'ACTIVE' && (!subscription.currentPeriodEnd || subscription.currentPeriodEnd > now))
}

function isActiveEnterpriseAccount(account: { status: string; contractStart: Date; contractEnd: Date } | null, now = new Date()) {
  return Boolean(account && account.status === 'ACTIVE' && account.contractStart <= now && account.contractEnd >= now)
}

async function platformPlanPrices() {
  const saved = await prisma.platformPlanPrice.findMany({ where: { plan: { in: [...BILLING_PLANS] } } })
  const savedByPlan = new Map(saved.map((row) => [row.plan, row]))
  return BILLING_PLANS.map((plan) => {
    const row = savedByPlan.get(plan)
    const amount = row ? (row.amount === null ? null : Number(row.amount)) : ncbaPlanPrice(plan)
    return { plan, amount, currency: 'KES', source: row ? 'ADMIN' : amount === null ? 'UNSET' : 'ENVIRONMENT' }
  })
}

async function platformPlanPrice(plan: string) {
  if (!BILLING_PLANS.includes(plan as typeof BILLING_PLANS[number])) return null
  const saved = await prisma.platformPlanPrice.findUnique({ where: { plan } })
  if (saved) return saved.amount === null ? null : Number(saved.amount)
  return ncbaPlanPrice(plan)
}

async function workspaceBillingIsCurrent(userId: string) {
  const organisationId = await getOrganisationId(userId)
  if (!organisationId) return true
  const subscription = await refreshSubscriptionState(organisationId)
  if (!subscription) return true
  return subscription.status === 'TRIALING' || subscription.status === 'ACTIVE'
}

// ---- Plan entitlements and usage (see docs/PLANS.md) ----
// Limits only block creating NEW things; existing data always stays readable.
async function getEntitlements(organisationId: string) {
  const subscription = await refreshSubscriptionState(organisationId)
  return entitlementsFor(subscription?.plan, subscription?.status)
}

// Quotes created this calendar month (East Africa Time), counting revisions too: a revision is a
// new Quote row and costs a slot, so a workspace cannot revise its way past the monthly limit.
async function countQuotesThisMonth(organisationId: string) {
  return prisma.quote.count({ where: { organisationId, createdAt: { gte: startOfMonthEAT() } } })
}

// Returns the plan's daily email limit when it has been reached, otherwise null.
async function dailyEmailLimitReached(organisationId: string): Promise<number | null> {
  const entitlements = await getEntitlements(organisationId)
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000)
  const [quotes, invoices, receipts] = await Promise.all([
    prisma.quoteDelivery.count({ where: { quote: { organisationId }, status: { not: 'FAILED' }, createdAt: { gte: since } } }),
    prisma.invoiceDelivery.count({ where: { organisationId, status: { not: 'FAILED' }, createdAt: { gte: since } } }),
    prisma.receiptDelivery.count({ where: { organisationId, status: { not: 'FAILED' }, createdAt: { gte: since } } }),
  ])
  const sent = quotes + invoices + receipts
  return quotaState(sent, entitlements.emailsPerDay).allowed ? null : entitlements.emailsPerDay
}

class TrialLimitReachedError extends Error {
  constructor(readonly kind: 'quotes' | 'invoices') {
    super(trialLimitReachedMessage(kind, TRIAL_LIMITS[kind]))
    this.name = 'TrialLimitReachedError'
  }
}

// Cap emails must go out once per workspace per document kind, no matter how
// many concurrent creates trip the limit. The marker row rides in the same
// transaction that raises the error, so the loser of the race inserts nothing
// and only the winner's marker survives the rollback of the throw itself.
const TRIAL_CAP_NOTIFICATION = (kind: 'quotes' | 'invoices') => `trial-cap:${kind}`

/**
 * Id for rows written with raw SQL. Prisma's @default(cuid()) only applies to
 * its own inserts, so the marker needs an id up front. The column is plain
 * TEXT, so any unique value works; this keeps the shape of a cuid.
 */
function notificationRowId() {
  return `c${Date.now().toString(36)}${randomBytes(12).toString('hex')}`
}

// Claim the trial slot in the same transaction as document creation. Locking
// the subscription row serializes concurrent creates, while the monotonic
// counter keeps deletions and cancellations from restoring trial capacity.
async function reserveTrialSlot(tx: PrismaTypes.TransactionClient, organisationId: string, kind: 'quotes' | 'invoices') {
  const rows = kind === 'quotes'
    ? await tx.$queryRaw<Array<{ status: string; used: number }>>`SELECT "status", "trialQuotesUsed" AS used FROM "Subscription" WHERE "organisationId" = ${organisationId} FOR UPDATE`
    : await tx.$queryRaw<Array<{ status: string; used: number }>>`SELECT "status", "trialInvoicesUsed" AS used FROM "Subscription" WHERE "organisationId" = ${organisationId} FOR UPDATE`
  const subscription = rows[0]
  if (subscription?.status !== 'TRIALING') return
  if (!quotaState(Number(subscription.used), TRIAL_LIMITS[kind]).allowed) throw new TrialLimitReachedError(kind)
  await tx.subscription.update({
    where: { organisationId },
    data: kind === 'quotes' ? { trialQuotesUsed: { increment: 1 } } : { trialInvoicesUsed: { increment: 1 } },
  })
}

/**
 * Give the owner a clean trial slot after their workspace is permanently deleted.
 *
 * Counters live on the Subscription, which cascades away with the organisation, so a
 * new workspace already starts at zero. This covers the gap that leaves behind: a
 * deleted workspace whose owner still has a surviving subscription row keyed to the
 * same organisation (a re-created workspace), where stale usage would otherwise carry
 * over. TRIALING subscriptions only — a paid customer keeps their billing history.
 */
async function resetOwnerTrialAfterDeletion(
  tx: PrismaTypes.TransactionClient,
  ownerId: string,
  subscription: { plan: string; status: string; trialEndsAt: Date | null },
) {
  if (subscription.status !== 'TRIALING') return
  const surviving = await tx.subscription.findFirst({
    where: { organisation: { ownerId }, status: 'TRIALING' },
    select: { id: true },
  })
  if (!surviving) return
  await tx.subscription.update({
    where: { id: surviving.id },
    data: { trialQuotesUsed: 0, trialInvoicesUsed: 0 },
  })
}

/**
 * Create the once-only marker for a trial cap or expiry notice.
 * Returns true when this call created the marker (so the caller owns the email).
 *
 * The marker is written with ON CONFLICT DO NOTHING rather than a caught unique
 * violation: inside a PostgreSQL transaction a failed statement aborts the whole
 * transaction, which would take the caller's quota claim down with it.
 */
async function claimTrialNoticeMarker(
  tx: PrismaTypes.TransactionClient,
  organisationId: string,
  kind: 'quotes' | 'invoices' | 'expired',
): Promise<boolean> {
  const owner = await tx.organisation.findUnique({ where: { id: organisationId }, select: { ownerId: true } })
  if (!owner) return false
  const sourceKey = `${kind === 'expired' ? 'trial-expired' : TRIAL_CAP_NOTIFICATION(kind)}:${organisationId}`
  const title = kind === 'expired' ? 'Trial ended' : `Trial ${kind} allowance used`
  const body = kind === 'expired'
    ? 'Your trial has ended. Choose a package to reopen the workspace.'
    : `You have used all ${TRIAL_LIMITS[kind]} trial ${kind}. Choose a package to keep creating them.`
  const inserted = await tx.$queryRaw<Array<{ id: string }>>`
    INSERT INTO "Notification" ("id", "recipientUserId", "organisationId", "type", "title", "body", "sourceKey", "createdAt")
    VALUES (${notificationRowId()}, ${owner.ownerId}, ${organisationId}, ${kind === 'expired' ? 'TRIAL_EXPIRED' : 'TRIAL_LIMIT'}, ${title}, ${body}, ${sourceKey}, ${new Date()})
    ON CONFLICT ("sourceKey") DO NOTHING
    RETURNING "id"
  `
  return inserted.length > 0
}

/** Who receives trial notices: the workspace owner. */
async function trialNoticeRecipient(organisationId: string) {
  const organisation = await prisma.organisation.findUnique({
    where: { id: organisationId },
    select: { name: true, owner: { select: { id: true, name: true, email: true } } },
  })
  if (!organisation?.owner) return null
  return { businessName: organisation.name ?? 'your business', ...organisation.owner }
}

async function trialBillingContext(organisationId: string) {
  const subscription = await prisma.subscription.findUnique({ where: { organisationId }, select: { plan: true } })
  const plan = subscription?.plan ?? 'STARTER'
  const price = await platformPlanPrice(plan)
  return { plan, planPrice: price }
}

/** Absolute URL owners land on to pay. Billing lives in the main app, not the tenant subdomain. */
function billingUrl() {
  const platformUrl = (process.env.PLATFORM_URL ?? 'http://localhost:5174').replace(/\/$/, '')
  return `${platformUrl}/`
}

// Trial expiry is normally applied lazily when someone next touches the
// subscription. That means an abandoned trial never flips to EXPIRED and its
// owner never hears about it, so a sweep closes that gap.
async function expireDueTrials(now = new Date()) {
  const due = await prisma.subscription.findMany({
    where: { status: 'TRIALING', trialEndsAt: { lte: now } },
    select: { organisationId: true },
    take: 200,
  })
  let notified = 0
  for (const { organisationId } of due) {
    const claimed = await prisma.$transaction(async (tx) => {
      const updated = await tx.subscription.updateMany({
        where: { organisationId, status: 'TRIALING', trialEndsAt: { lte: now } },
        data: { status: 'EXPIRED' },
      })
      if (updated.count === 0) return false
      return claimTrialNoticeMarker(tx, organisationId, 'expired')
    })
    if (!claimed) continue
    const recipient = await trialNoticeRecipient(organisationId)
    if (!recipient) continue
    await sendTrialExpiryEmail(organisationId, recipient)
    notified += 1
  }
  return { due: due.length, notified }
}

async function sendTrialExpiryEmail(organisationId: string, recipient: { businessName: string; name: string; email: string }) {
  if (!platformEmailReady()) return false
  const subscription = await prisma.subscription.findUnique({ where: { organisationId }, select: { trialEndsAt: true } })
  const { plan, planPrice } = await trialBillingContext(organisationId)
  return sendEmail(
    recipient.email,
    emailSubjects.trialEnded(recipient.businessName),
    trialEndedEmailHtml({
      ownerName: recipient.name,
      businessName: recipient.businessName,
      trialEndsAt: subscription?.trialEndsAt ?? new Date(),
      plan,
      planPrice,
      currency: 'KES',
      billingUrl: billingUrl(),
    }),
    `trial-expired/${organisationId}`,
    organisationId,
  ).then(() => true).catch(() => false)
}

async function sendTrialLimitEmail(organisationId: string, kind: 'quotes' | 'invoices') {
  if (!platformEmailReady()) return false
  const recipient = await trialNoticeRecipient(organisationId)
  if (!recipient) return false
  const { plan, planPrice } = await trialBillingContext(organisationId)
  return sendEmail(
    recipient.email,
    emailSubjects.trialLimit(recipient.businessName, kind),
    trialLimitEmailHtml({
      ownerName: recipient.name,
      businessName: recipient.businessName,
      kind,
      limit: TRIAL_LIMITS[kind],
      plan,
      planPrice,
      currency: 'KES',
      billingUrl: billingUrl(),
    }),
    `trial-cap/${organisationId}/${kind}`,
    organisationId,
  ).then(() => true).catch(() => false)
}

/**
 * Called after a failed create rolls back, so nothing from that transaction is
 * visible. The notice is claimed by sending it first and recording the marker
 * only when delivery succeeds: the notice is worth more than perfect
 * deduplication, and a Resend idempotency key plus the marker keep duplicates
 * rare. Read-only work happens before the write so a missing Resend key cannot
 * leave a marker for an email that was never sent.
 * Never throws — a missing email must not turn a 403 into a 500.
 */
async function notifyTrialCap(organisationId: string, kind: 'quotes' | 'invoices') {
  try {
    const alreadySent = await prisma.notification.findUnique({
      where: { sourceKey: `${TRIAL_CAP_NOTIFICATION(kind)}:${organisationId}` },
      select: { id: true },
    })
    if (alreadySent) return
    const delivered = await sendTrialLimitEmail(organisationId, kind)
    if (!delivered) return
    await prisma.$executeRaw`
      INSERT INTO "Notification" ("id", "recipientUserId", "organisationId", "type", "title", "body", "sourceKey", "createdAt")
      SELECT ${notificationRowId()}, "ownerId", "id", 'TRIAL_LIMIT', ${`Trial ${kind} allowance used`},
             ${`You have used all ${TRIAL_LIMITS[kind]} trial ${kind}.`}, ${`${TRIAL_CAP_NOTIFICATION(kind)}:${organisationId}`}, ${new Date()}
      FROM "Organisation" WHERE "id" = ${organisationId}
      ON CONFLICT ("sourceKey") DO NOTHING
    `
  } catch (error) {
    console.error('[trial] cap notice failed', error)
  }
}

const requireAuth = async (req: Request, res: Response, next: NextFunction) => {
  const token = readTokenFromRequest(req)
  if (!token) {
    return res.status(401).json({ message: 'Unauthorized' })
  }

  const user = await loadUserFromToken(token)
  if (!user) {
    return res.status(401).json({ message: 'Unauthorized' })
  }

  if (user.role === 'SUPERADMIN' && !(await hasVerifiedSuperadminSession(token, user.id))) {
    return res.status(403).json({ message: 'Verify your authenticator code to continue.', code: 'MFA_REQUIRED' })
  }

  if (user.role !== 'SUPERADMIN') {
    const workspace = await getWorkspaceSuspension(user.id)
    if (workspace && workspace.status !== 'ACTIVE') return res.status(403).json(workspaceAccessError(workspace.status, workspace.suspensionReason))
    if (!req.path.startsWith('/api/billing/') && !await workspaceBillingIsCurrent(user.id)) {
      return res.status(402).json({ message: 'Your trial or subscription has ended. Complete payment to reopen this workspace.', code: 'SUBSCRIPTION_PAYMENT_REQUIRED' })
    }
  }

  ;(req as Request & { user?: typeof user }).user = user
  next()
}

const requireSuperadmin = async (req: Request, res: Response, next: NextFunction) => {
  const token = readTokenFromRequest(req)
  if (!token) {
    return res.status(401).json({ message: 'Unauthorized' })
  }

  const user = await loadUserFromToken(token)
  if (!user) {
    return res.status(401).json({ message: 'Unauthorized' })
  }

  if (user.role !== 'SUPERADMIN') {
    return res.status(403).json({ message: 'Superadmin access required.' })
  }

  if (!(await hasVerifiedSuperadminSession(token, user.id))) {
    return res.status(403).json({ message: 'Verify your authenticator code to continue.', code: 'MFA_REQUIRED' })
  }

  ;(req as Request & { user?: typeof user }).user = user
  next()
}

type TeamRoleName = 'OWNER' | 'ADMIN' | 'MEMBER'

async function loadUserWithTeamRole(userId: string): Promise<{ id: string; name: string; email: string; role: string; teamRole: TeamRoleName; activeOrganisationId: string | null } | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, email: true, role: true, teamRole: true, activeOrganisationId: true },
  })
  if (!user) return null
  return { ...user, teamRole: user.teamRole as TeamRoleName }
}

function requireTeamRole(...allowed: TeamRoleName[]) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const token = readTokenFromRequest(req)
    if (!token) return res.status(401).json({ message: 'Unauthorized' })

    const sessionUser = await loadUserFromToken(token)
    if (!sessionUser) return res.status(401).json({ message: 'Unauthorized' })

    const fullUser = await loadUserWithTeamRole(sessionUser.id)
    if (!fullUser) return res.status(401).json({ message: 'Unauthorized' })

    if (fullUser.role === 'SUPERADMIN' && !(await hasVerifiedSuperadminSession(token, fullUser.id))) {
      return res.status(403).json({ message: 'Verify your authenticator code to continue.', code: 'MFA_REQUIRED' })
    }

    if (fullUser.role !== 'SUPERADMIN') {
      const workspace = await getWorkspaceSuspension(fullUser.id)
      if (workspace && workspace.status !== 'ACTIVE') return res.status(403).json(workspaceAccessError(workspace.status, workspace.suspensionReason))
      if (!req.path.startsWith('/api/billing/') && !await workspaceBillingIsCurrent(fullUser.id)) {
        return res.status(402).json({ message: 'Your trial or subscription has ended. Complete payment to reopen this workspace.', code: 'SUBSCRIPTION_PAYMENT_REQUIRED' })
      }
    }

    if (fullUser.role === 'SUPERADMIN' || allowed.includes(fullUser.teamRole)) {
      ;(req as Request & { user?: typeof sessionUser }).user = sessionUser
      ;(req as Request & { teamRole?: TeamRoleName }).teamRole = fullUser.teamRole
      return next()
    }

    return res.status(403).json({ message: 'You do not have permission to perform this action.' })
  }
}

app.get('/health', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`
    res.json({ status: 'ok', database: 'connected' })
  } catch {
    res.status(503).json({ status: 'degraded', database: 'disconnected' })
  }
})

app.get('/api/ping', (_req, res) => {
  res.json({ ok: true, service: 'iQuote API' })
})

// Deployed commit identification — set by Docker build or deploy script
app.get('/api/version', (_req, res) => {
  res.json({
    version: process.env.APP_VERSION ?? 'unknown',
    commit: process.env.GIT_COMMIT ?? 'unknown',
    buildTime: process.env.BUILD_TIME ?? 'unknown',
    node: process.version,
  })
})

// Wildcard DNS/Nginx sends tenant hostnames to the same shared application.
// Hostname resolution is for public workspace branding only; authentication
// and every private data query continue to use the signed-in user's workspace.
app.get('/api/tenant/current', async (req, res) => {
  const subdomain = tenantSubdomainFromHost(req.get('host') ?? '')
  if (!subdomain) return res.json({ tenant: null })
  const organisation = await prisma.organisation.findUnique({
    where: { subdomain },
    select: { name: true, subdomain: true, logoUrl: true, logoWidth: true, logoHeight: true, country: true, currency: true },
  })
  if (!organisation) return res.status(404).json({ tenant: null })
  res.json({ tenant: organisation })
})

// Email template preview — renders HTML in browser for design review.
// Disabled in production; requires superadmin auth otherwise.
app.get('/api/email-preview/:template', requireSuperadmin, (req, res) => {
  if (isProduction) {
    return res.status(404).json({ message: 'This endpoint does not exist.' })
  }
  const template = String(req.params.template ?? '')
  if (template === 'verification') {
    return res.set('Content-Type', 'text/html').send(verificationEmailHtml({ email: 'user@example.com', code: '483920' }))
  }
  if (template === 'welcome') {
    return res.set('Content-Type', 'text/html').send(welcomeEmailHtml({
      name: 'Jane Wanjiru',
      businessName: 'Wanjiru & Sons Plumbing',
      businessType: 'Plumbing',
      country: 'Kenya',
      plan: 'STARTER',
      trialEndsAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
      phone: '+254 712 345 678',
      loginUrl: 'http://localhost:5174',
    }))
  }
  if (template === 'quote-approved') {
    return res.set('Content-Type', 'text/html').send(quoteDecisionEmailHtml({
      ownerName: 'Jane Wanjiru',
      documentNumber: 'QT-2026-0042',
      customerName: 'Acme Construction Ltd',
      total: 185000,
      currency: 'KES',
      decision: 'APPROVED',
      comment: 'Looks good, please proceed.',
      quoteUrl: 'http://localhost:5174/quote/abc123',
    }))
  }
  if (template === 'quote-declined') {
    return res.set('Content-Type', 'text/html').send(quoteDecisionEmailHtml({
      ownerName: 'Jane Wanjiru',
      documentNumber: 'QT-2026-0042',
      customerName: 'Acme Construction Ltd',
      total: 185000,
      currency: 'KES',
      decision: 'DECLINED',
      comment: 'The total is above our budget. Can you offer a discount?',
      quoteUrl: 'http://localhost:5174/quote/abc123',
    }))
  }
  res.status(404).json({ message: 'Unknown template. Use: verification, welcome, quote-approved, quote-declined' })
})

app.get('/api/auth/google/config', (_req, res) => {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() ?? ''
  res.set('Cache-Control', 'no-store').json({ enabled: Boolean(clientId), clientId })
})

app.post('/api/auth/google', publicRateLimit, async (req, res) => {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim()
  if (!clientId) return res.status(503).json({ message: 'Google sign-in is not configured yet.' })
  const idToken = String(req.body?.credential ?? '')
  if (!idToken || idToken.length > 10_000) return res.status(400).json({ message: 'Google sign-in could not be completed. Please try again.' })

  let identity
  try {
    identity = await verifyGoogleIdentityToken(idToken, clientId)
  } catch {
    return res.status(401).json({ message: 'Google could not verify this sign-in. Please try again.' })
  }

  const email = identity.email!.trim().toLowerCase()
  const ip = req.ip ?? req.socket.remoteAddress ?? 'unknown'
  const rateLimitKey = `${email}:${ip}`
  const rateCheck = await checkLoginRateLimit(rateLimitKey)
  if (!rateCheck.allowed) {
    const minutes = Math.ceil(rateCheck.retryAfterMs / 60000)
    return res.status(429).json({ message: `Too many sign-in attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.` })
  }

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, name: true, email: true, role: true, googleSubject: true, mfaEnabled: true },
  })
  if (!user) {
    await recordFailedLogin(rateLimitKey)
    return res.status(404).json({ code: 'ACCOUNT_NOT_FOUND', message: 'No iQuote account uses this Google email yet. Create an account with this email first.' })
  }
  if (user.googleSubject && user.googleSubject !== identity.sub) {
    await recordFailedLogin(rateLimitKey)
    return res.status(403).json({ message: 'This Google account is not linked to the iQuote account.' })
  }

  if (user.role !== 'SUPERADMIN') {
    const workspace = await getWorkspaceSuspension(user.id)
    if (workspace && workspace.status !== 'ACTIVE') return res.status(403).json(workspaceAccessError(workspace.status, workspace.suspensionReason))
  }

  try {
    await prisma.user.update({
      where: { id: user.id },
      data: { googleSubject: identity.sub, ...(!user.googleSubject ? { emailVerifiedAt: new Date() } : {}) },
    })
  } catch {
    return res.status(409).json({ message: 'This Google account is already linked to another iQuote account.' })
  }

  await clearLoginAttempts(rateLimitKey)
  const token = await issueSession(user.id, user.role !== 'SUPERADMIN', req)
  sendSessionCookie(res, token)
  res.json({
    user: toPublicUser(user),
    mfaRequired: user.role === 'SUPERADMIN' && user.mfaEnabled,
    mfaSetupRequired: false,
  })
})

app.post('/api/auth/google/signup/start', publicRateLimit, async (req, res) => {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim()
  if (!clientId) return res.status(503).json({ message: 'Google sign-up is not configured yet.' })
  const idToken = String(req.body?.credential ?? '')
  if (!idToken || idToken.length > 10_000) return res.status(400).json({ message: 'Google sign-up could not be completed. Please try again.' })

  let identity
  try {
    identity = await verifyGoogleIdentityToken(idToken, clientId)
  } catch {
    return res.status(401).json({ message: 'Google could not verify this sign-up. Please try again.' })
  }
  const email = identity.email!.trim().toLowerCase()
  if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) {
    return res.status(409).json({ code: 'ACCOUNT_EXISTS', message: 'An iQuote account already uses this Google email. Sign in instead.' })
  }
  await prisma.signupVerification.upsert({
    where: { email },
    update: { verifiedAt: new Date() },
    create: { email, codeHash: verificationDigest(email, randomBytes(32).toString('hex')), expiresAt: new Date(Date.now() + 15 * 60 * 1000), verifiedAt: new Date() },
  })
  res.json({ name: identity.name?.trim() || email.split('@')[0], email })
})

app.post('/api/auth/google/signup', publicRateLimit, async (req, res) => {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim()
  if (!clientId) return res.status(503).json({ message: 'Google sign-up is not configured yet.' })
  const idToken = String(req.body?.credential ?? '')
  if (!idToken || idToken.length > 10_000) return res.status(400).json({ message: 'Google sign-up could not be completed. Please try again.' })

  let identity
  try {
    identity = await verifyGoogleIdentityToken(idToken, clientId)
  } catch {
    return res.status(401).json({ message: 'Google could not verify this sign-up. Please try again.' })
  }

  const name = identity.name?.trim() || identity.email!.split('@')[0]
  const email = identity.email!.trim().toLowerCase()
  const businessName = String(req.body?.businessName ?? '').trim()
  const businessType = String(req.body?.businessType ?? '').trim() || null
  const country = String(req.body?.country ?? '').trim()
  const phone = String(req.body?.phone ?? '').trim() || null
  const whatsappPhone = normalizeInternationalWhatsAppPhone(req.body?.whatsappPhone)
  const plan = String(req.body?.plan ?? 'STARTER').toUpperCase()
  if (!businessName || !country || !whatsappPhone) return res.status(400).json({ message: 'Business name, country and a valid WhatsApp number with country code are required.' })
  if (!['STARTER', 'GROWTH', 'TEAM'].includes(plan)) return res.status(400).json({ message: 'Choose an available plan.' })
  const verification = await prisma.signupVerification.findUnique({ where: { email } })
  if (!verification?.verifiedAt || verification.verifiedAt < new Date(Date.now() - 15 * 60 * 1000) || verification.phone !== whatsappPhone || !verification.phoneVerifiedAt || verification.phoneVerifiedAt < new Date(Date.now() - 15 * 60 * 1000)) {
    return res.status(403).json({ message: 'Verify your WhatsApp number before creating your workspace.' })
  }
  if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) {
    return res.status(409).json({ code: 'ACCOUNT_EXISTS', message: 'An iQuote account already uses this Google email. Sign in instead.' })
  }
  if (await prisma.user.findUnique({ where: { phone: whatsappPhone }, select: { id: true } })) {
    return res.status(409).json({ message: 'This WhatsApp number is already linked to an account.' })
  }

  const trialEndsAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000)
  const industryPack = await getIndustryPack(businessType)
  let user
  try {
    user = await prisma.$transaction(async (transaction) => {
      const created = await transaction.user.create({
        data: {
          name, email, googleSubject: identity.sub,
          passwordHash: await bcrypt.hash(randomBytes(32).toString('base64url'), 10),
          emailVerifiedAt: verification.verifiedAt, phone: whatsappPhone, phoneVerifiedAt: verification.phoneVerifiedAt,
        },
        select: { id: true, name: true, email: true, role: true },
      })
      const subdomain = await allocateSubdomain(transaction, businessName)
      const organisation = await transaction.organisation.create({
        data: {
          name: businessName, subdomain, email, phone, country, businessType,
          defaultTaxRate: country === 'Kenya' ? 16 : 0, ownerId: created.id,
          currency: ({
            Kenya: 'KES', Uganda: 'UGX', Tanzania: 'TZS', Rwanda: 'RWF', Nigeria: 'NGN', Ghana: 'GHS',
            'South Africa': 'ZAR', Egypt: 'EGP', Morocco: 'MAD', Ethiopia: 'ETB', Algeria: 'DZD', Angola: 'AOA',
            Botswana: 'BWP', Zambia: 'ZMW', Malawi: 'MWK', Mozambique: 'MZN', Namibia: 'NAD', Mauritius: 'MUR',
            Madagascar: 'MGA', Senegal: 'XOF', 'Côte d’Ivoire': 'XOF', Cameroon: 'XAF', 'DR Congo': 'CDF',
            Tunisia: 'TND', Zimbabwe: 'ZWG', Eswatini: 'SZL', Burundi: 'BIF', 'South Sudan': 'SSP', Somalia: 'SOS',
            China: 'USD', India: 'INR', 'United Arab Emirates': 'AED', Malaysia: 'MYR', Japan: 'JPY', Germany: 'EUR', Italy: 'EUR',
            'United Kingdom': 'GBP', 'United States': 'USD',
          } as Record<string, string>)[country] ?? 'USD',
          quotePrefix: 'QT',
          serviceItems: { create: seedableIndustryPack(industryPack).services.map((item) => ({ ...item, isStarter: true })) },
          quoteTemplates: { create: industryPack.templates.map((template) => ({ ...template, isStarter: true })) },
          activeUsers: { connect: { id: created.id } },
          subscription: { create: { plan, status: 'TRIALING', trialEndsAt, simulated: true } },
        },
      })
      await transaction.user.update({ where: { id: created.id }, data: { activeOrganisationId: organisation.id } })
      return { ...created, activeOrganisationId: organisation.id, subdomain }
    })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return res.status(409).json({ code: 'ACCOUNT_EXISTS', message: 'An iQuote account already uses this Google email. Sign in instead.' })
    }
    throw error
  }

  const platformUrl = process.env.PLATFORM_URL ?? 'http://localhost:5174'
  const baseDomain = (process.env.TENANT_BASE_DOMAIN ?? 'trendscore.co.ke').replace(/^\.+|\.+$/g, '')
  const workspaceUrl = process.env.NODE_ENV === 'production' ? `https://${user.subdomain}.${baseDomain}` : platformUrl
  const welcomeEmailSent = await sendEmail(
    email,
    emailSubjects.welcome(businessName),
    welcomeEmailHtml({ name, businessName, businessType, country, plan, trialEndsAt, phone, loginUrl: workspaceUrl }),
    `welcome/${createdEmailKey(email)}`,
    user.activeOrganisationId,
  ).catch(() => false)

  const token = await issueSession(user.id, false, req)
  sendSessionCookie(res, token)
  res.status(201).json({ user: toPublicUser(user), welcomeEmailSent, subdomain: user.subdomain })
})

app.post('/api/auth/register', async (req, res) => {
  const name = String(req.body?.name ?? '').trim()
  const email = String(req.body?.email ?? '').trim().toLowerCase()
  const password = String(req.body?.password ?? '')
  const businessName = String(req.body?.businessName ?? '').trim()
  const businessType = String(req.body?.businessType ?? '').trim() || null
  const country = String(req.body?.country ?? '').trim()
  const phone = String(req.body?.phone ?? '').trim() || null
  const whatsappPhone = normalizeInternationalWhatsAppPhone(req.body?.whatsappPhone)
  const plan = String(req.body?.plan ?? 'STARTER').toUpperCase()

  if (!name || !email || password.length < 8 || !businessName || !country || !whatsappPhone) {
    return res.status(400).json({ message: 'Name, email, password, business name, country and a valid WhatsApp number with country code are required.' })
  }
  if (!['STARTER', 'GROWTH', 'TEAM'].includes(plan)) return res.status(400).json({ message: 'Choose an available plan.' })

  const verification = await prisma.signupVerification.findUnique({ where: { email } })
  if (!verification?.verifiedAt || verification.verifiedAt < new Date(Date.now() - 15 * 60 * 1000)) {
    return res.status(403).json({ message: 'Verify your email before creating your workspace.' })
  }
  if (verification.phone !== whatsappPhone || !verification.phoneVerifiedAt || verification.phoneVerifiedAt < new Date(Date.now() - 15 * 60 * 1000)) {
    return res.status(403).json({ message: 'Verify your WhatsApp number before creating your workspace.' })
  }

  const existingUser = await prisma.user.findUnique({ where: { email } })
  if (existingUser) {
    return res.status(409).json({ message: 'An account with that email already exists.' })
  }
  if (await prisma.user.findUnique({ where: { phone: whatsappPhone }, select: { id: true } })) {
    return res.status(409).json({ message: 'This WhatsApp number is already linked to an account.' })
  }

  const passwordHash = await bcrypt.hash(password, 10)
  const trialEndsAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000)
  const industryPack = await getIndustryPack(businessType)
  const user = await prisma.$transaction(async (transaction) => {
    const created = await transaction.user.create({
      data: { name, email, passwordHash, emailVerifiedAt: verification.verifiedAt, phone: whatsappPhone, phoneVerifiedAt: verification.phoneVerifiedAt },
      select: { id: true, name: true, email: true, role: true },
    })
    const subdomain = await allocateSubdomain(transaction, businessName)
    const organisation = await transaction.organisation.create({
      data: {
        name: businessName,
        subdomain,
        email,
        phone,
        country,
        businessType,
        defaultTaxRate: country === 'Kenya' ? 16 : 0,
        ownerId: created.id,
        currency: ({
          Kenya: 'KES', Uganda: 'UGX', Tanzania: 'TZS', Rwanda: 'RWF', Nigeria: 'NGN', Ghana: 'GHS',
          'South Africa': 'ZAR', Egypt: 'EGP', Morocco: 'MAD', Ethiopia: 'ETB', Algeria: 'DZD', Angola: 'AOA',
          Botswana: 'BWP', Zambia: 'ZMW', Malawi: 'MWK', Mozambique: 'MZN', Namibia: 'NAD', Mauritius: 'MUR',
          Madagascar: 'MGA', Senegal: 'XOF', 'Côte d’Ivoire': 'XOF', Cameroon: 'XAF', 'DR Congo': 'CDF',
          Tunisia: 'TND', Zimbabwe: 'ZWG', Eswatini: 'SZL', 'United Kingdom': 'GBP', 'United States': 'USD',
        } as Record<string, string>)[country] ?? 'USD',
        quotePrefix: 'QT',
        serviceItems: { create: seedableIndustryPack(industryPack).services.map((item) => ({ ...item, isStarter: true })) },
        quoteTemplates: { create: industryPack.templates.map((template) => ({ ...template, isStarter: true })) },
        activeUsers: { connect: { id: created.id } },
        subscription: { create: { plan, status: 'TRIALING', trialEndsAt, simulated: true } },
      },
    })
    await transaction.user.update({ where: { id: created.id }, data: { activeOrganisationId: organisation.id } })
    return { ...created, activeOrganisationId: organisation.id, subdomain }
  })

  const platformUrl = process.env.PLATFORM_URL ?? 'http://localhost:5174'
  const baseDomain = (process.env.TENANT_BASE_DOMAIN ?? 'trendscore.co.ke').replace(/^\.+|\.+$/g, '')
  const workspaceUrl = process.env.NODE_ENV === 'production' ? `https://${user.subdomain}.${baseDomain}` : platformUrl
  const welcomeEmailSent = await sendEmail(
    email,
    emailSubjects.welcome(businessName),
    welcomeEmailHtml({ name, businessName, businessType, country, plan, trialEndsAt, phone, loginUrl: workspaceUrl }),
    `welcome/${createdEmailKey(email)}`,
    user.activeOrganisationId,
  ).catch(() => false)

  const token = await issueSession(user.id, false, req)
  await prisma.signupVerification.deleteMany({ where: { email } })
  sendSessionCookie(res, token)

  res.status(201).json({ user: toPublicUser(user), welcomeEmailSent, subdomain: user.subdomain })
})

app.post('/api/auth/verification/send', publicRateLimit, async (req, res) => {
  const email = String(req.body?.email ?? '').trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ message: 'Enter a valid email address.' })
  if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) {
    return res.status(409).json({ message: 'An account with that email already exists. Sign in instead.' })
  }

  const existing = await prisma.signupVerification.findUnique({ where: { email } })
  if (existing && Date.now() - existing.lastSentAt.getTime() < 30_000) {
    return res.status(429).json({ message: 'Please wait before requesting another code.' })
  }

  const code = String(randomInt(100_000, 1_000_000))
  const apiKey = process.env.RESEND_API_KEY
  const from = platformSenderEmail()
  if (!apiKey && process.env.NODE_ENV === 'production') return res.status(503).json({ message: 'Email verification is not configured. Add a Resend API key and verified sender address.' })
  if (apiKey && !from) return res.status(503).json({ message: 'Set a verified Resend sender address before sending email.' })
  let emailSent: false | { success: true; messageId: string | null } = false
  try {
    if (apiKey && from) {
      emailSent = await sendEmail(
        email,
        emailSubjects.verification,
        verificationEmailHtml({ email, code }),
        `verification/${email}/${code}`,
      )
    }
  } catch (error) {
    return res.status(502).json({ message: error instanceof Error ? error.message : 'Unable to send the verification email.' })
  }
  await prisma.signupVerification.upsert({
    where: { email },
    update: { codeHash: verificationDigest(email, code), expiresAt: new Date(Date.now() + 10 * 60 * 1000), verifiedAt: null, attempts: 0, lastSentAt: new Date() },
    create: { email, codeHash: verificationDigest(email, code), expiresAt: new Date(Date.now() + 10 * 60 * 1000) },
  })
  const localSimulation = !apiKey && process.env.NODE_ENV !== 'production'
  res.json({ delivery: emailSent ? 'sent' : 'simulation', ...(localSimulation ? { devCode: code } : {}) })
})

app.post('/api/auth/phone-verification/send', publicRateLimit, async (req, res) => {
  const email = String(req.body?.email ?? '').trim().toLowerCase()
  const phone = normalizeInternationalWhatsAppPhone(req.body?.phone)
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ message: 'Enter a valid email address.' })
  if (!phone) return res.status(400).json({ message: 'Enter a valid WhatsApp number with its country code, for example +254700000000.' })
  if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) return res.status(409).json({ message: 'An account with that email already exists. Sign in instead.' })
  const verification = await prisma.signupVerification.findUnique({ where: { email } })
  if (!verification?.verifiedAt || verification.verifiedAt < new Date(Date.now() - 15 * 60 * 1000)) return res.status(403).json({ message: 'Verify your email before requesting a WhatsApp code.' })
  if (verification.phoneLastSentAt && Date.now() - verification.phoneLastSentAt.getTime() < 60_000) return res.status(429).json({ message: 'Please wait a minute before requesting another WhatsApp code.' })
  const recentPhoneRequest = await prisma.signupVerification.findFirst({ where: { phone, phoneLastSentAt: { gt: new Date(Date.now() - 60_000) } }, select: { email: true } })
  if (recentPhoneRequest || platformOtpPendingPhones.has(phone)) return res.status(429).json({ message: 'A code was recently requested for this WhatsApp number. Please wait a minute before trying again.' })
  if (await prisma.user.findUnique({ where: { phone }, select: { id: true } })) return res.status(409).json({ message: 'This WhatsApp number is already linked to an account.' })
  const code = String(randomInt(100_000, 1_000_000))
  try {
    await queuePlatformOtp(phone, code, () => prisma.signupVerification.update({ where: { email }, data: {
      phone, phoneCodeHash: phoneVerificationDigest(email, phone, code), phoneExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
      phoneVerifiedAt: null, phoneAttempts: 0, phoneLastSentAt: new Date(),
    } }))
  } catch (error) {
    const busy = error instanceof Error && error.message.includes('already being sent')
    return res.status(busy ? 429 : 503).json({ message: error instanceof Error ? error.message : 'The iQuote verification WhatsApp is not connected. Please try again later.' })
  }
  return res.json({ delivery: 'sent' })
})

app.post('/api/auth/phone-verification/verify', publicRateLimit, async (req, res) => {
  const email = String(req.body?.email ?? '').trim().toLowerCase()
  const phone = normalizeInternationalWhatsAppPhone(req.body?.phone)
  const code = String(req.body?.code ?? '').replace(/\s/g, '')
  if (!phone || !/^\d{6}$/.test(code)) return res.status(400).json({ message: 'Enter the six-digit code sent to your WhatsApp.' })
  const verification = await prisma.signupVerification.findUnique({ where: { email } })
  if (!verification?.verifiedAt || verification.verifiedAt < new Date(Date.now() - 15 * 60 * 1000) || verification.phone !== phone || !verification.phoneCodeHash || !verification.phoneExpiresAt || verification.phoneExpiresAt < new Date() || verification.phoneAttempts >= 5 || verification.phoneCodeHash !== phoneVerificationDigest(email, phone, code)) {
    if (verification && verification.phoneAttempts < 5) await prisma.signupVerification.update({ where: { email }, data: { phoneAttempts: { increment: 1 } } })
    return res.status(400).json({ message: 'That WhatsApp code is invalid or expired. Request a new code and try again.' })
  }
  await prisma.signupVerification.update({ where: { email }, data: { phoneVerifiedAt: new Date(), phoneCodeHash: null, phoneExpiresAt: null } })
  return res.json({ verified: true })
})

// ---- "My requests": a customer finds the booklists and requests they sent, by phone ----
//
// No account is involved: the customer enters the same phone number they used
// on the shop's form, gets a one-time code on WhatsApp (the same platform
// sender that delivers sign-up codes), and the verified number unlocks the
// request list for that number only. This is the one thing that survives an
// iOS home-screen install, where the installed app does not share cookies or
// local storage with the browser tab that sent the request.

const REQUEST_LOOKUP_TTL_MS = 10 * 60 * 1000
const REQUEST_LOOKUP_TOKEN_TTL_MS = 12 * 60 * 60 * 1000
const REQUEST_LOOKUP_MAX_ATTEMPTS = 5
const REQUEST_LOOKUP_COOLDOWN_MS = 60 * 1000

function requestLookupCodeDigest(phone: string, code: string) {
  return createHmac('sha256', appSecret).update(`request-lookup:${phone}:${code}`).digest('hex')
}

function requestLookupTokenDigest(token: string) {
  return createHmac('sha256', appSecret).update(`request-lookup-token:${token}`).digest('hex')
}

/** The customer-facing label for an enquiry's internal status. */
function requestStatusLabel(status: string) {
  switch (status) {
    case 'NEW': return 'Received by the shop'
    case 'REVIEWING': return 'Being prepared'
    case 'QUOTED': return 'Quote ready'
    case 'CLOSED': return 'Closed'
    default: return 'In progress'
  }
}

/** The shop-facing form of a request status, for the public lookup. */
function publicRequestStatus(status: string): 'RECEIVED' | 'PREPARING' | 'QUOTED' | 'CLOSED' {
  if (status === 'QUOTED') return 'QUOTED'
  if (status === 'REVIEWING') return 'PREPARING'
  if (status === 'CLOSED') return 'CLOSED'
  return 'RECEIVED'
}

/**
 * The quote this request became, when the shop has already made one, so the
 * lookup can link straight to it. Read from the AI draft the shop's inbox
 * stores on the enquiry: `aiDraft.quoteId` (or `publicToken`) is written when
 * drafting creates a quote. Null until then.
 */
function quoteForEnquiryDraft(aiDraft: unknown): { quoteId: string | null; publicToken: string | null } {
  if (!aiDraft || typeof aiDraft !== 'object') return { quoteId: null, publicToken: null }
  const draft = aiDraft as Record<string, unknown>
  const quoteId = typeof draft.quoteId === 'string' && draft.quoteId ? draft.quoteId : null
  const token = typeof draft.publicToken === 'string' && draft.publicToken ? draft.publicToken : null
  return { quoteId, publicToken: token }
}

/** Every request row whose stored phone is the same number, however it was typed on the form. */
async function requestsForPhone(phone: string) {
  // Forms store what the customer typed (e.g. "0712 345 678" or "+254 712 345 678"),
  // so the raw column cannot be matched reliably. Select the phone and compare the
  // normalised value instead. A personal phone number is not involved in enough rows
  // for this to be expensive, and the query is bounded to recent requests.
  const recent = { createdAt: { gte: new Date(Date.now() - 365 * 24 * 60 * 60 * 1000) } }
  const [bookshop, scope] = await Promise.all([
    prisma.bookshopEnquiry.findMany({
      where: recent,
      orderBy: { createdAt: 'desc' },
      take: 500,
      select: { id: true, reference: true, parentName: true, phone: true, schoolName: true, grade: true, location: true, status: true, createdAt: true, bookshopOrgId: true, aiDraft: true },
    }),
    prisma.scopeEnquiry.findMany({
      where: recent,
      orderBy: { createdAt: 'desc' },
      take: 500,
      select: { id: true, reference: true, contactName: true, phone: true, scope: true, location: true, detail: true, status: true, createdAt: true, organisationId: true, aiDraft: true },
    }),
  ])
  const exact = (stored: string) => normalizeWhatsAppNumber(stored) === phone
  const bookshopIds = [...new Set(bookshop.map((item) => item.bookshopOrgId))]
  const orgIds = [...new Set([...scope.map((item) => item.organisationId), ...bookshopIds])]
  const [shops, orgs] = await Promise.all([
    prisma.marketplaceProfile.findMany({ where: { organisationId: { in: bookshopIds } }, select: { organisationId: true, displayName: true, logoUrl: true } }),
    prisma.organisation.findMany({ where: { id: { in: orgIds } }, select: { id: true, name: true, logoUrl: true } }),
  ])
  const shopByOrg = new Map(shops.map((shop) => [shop.organisationId, shop]))
  const orgById = new Map(orgs.map((org) => [org.id, org]))
  // A quote draft holds its own link; if it only holds the id, fetch the token from the quote row.
  const draftQuoteIds = [...bookshop, ...scope]
    .map((item) => quoteForEnquiryDraft(item.aiDraft))
    .filter((quote) => quote.quoteId && !quote.publicToken)
    .map((quote) => quote.quoteId as string)
  const quoteTokens = draftQuoteIds.length
    ? new Map((await prisma.quote.findMany({ where: { id: { in: draftQuoteIds } }, select: { id: true, publicToken: true } })).map((quote) => [quote.id, quote.publicToken]))
    : new Map<string, string | null>()
  const quoteLink = (aiDraft: unknown) => {
    const draft = quoteForEnquiryDraft(aiDraft)
    const token = draft.publicToken ?? (draft.quoteId ? quoteTokens.get(draft.quoteId) ?? null : null)
    return { quoteId: draft.quoteId, quoteToken: token }
  }
  return [
    ...bookshop.filter((item) => exact(item.phone)).map((item) => ({
      id: item.id,
      reference: item.reference,
      kind: 'BOOKLIST' as const,
      label: 'Booklist request',
      shopName: shopByOrg.get(item.bookshopOrgId)?.displayName ?? orgById.get(item.bookshopOrgId)?.name ?? 'Shop',
      shopLogoUrl: shopByOrg.get(item.bookshopOrgId)?.logoUrl ?? orgById.get(item.bookshopOrgId)?.logoUrl ?? null,
      summary: [item.schoolName, item.grade].filter(Boolean).join(' · ') || item.location || 'Booklist',
      location: item.location,
      status: publicRequestStatus(item.status),
      statusLabel: requestStatusLabel(item.status),
      createdAt: item.createdAt,
      ...quoteLink(item.aiDraft),
    })),
    ...scope.filter((item) => exact(item.phone)).map((item) => {
      const definition = scopeBySlug(item.scope)
      const detail = item.detail?.trim() ?? ''
      return {
        id: item.id,
        reference: item.reference,
        kind: 'SCOPE' as const,
        label: definition ? `${definition.label} request` : 'Request',
        shopName: orgById.get(item.organisationId)?.name ?? 'Business',
        shopLogoUrl: orgById.get(item.organisationId)?.logoUrl ?? null,
        summary: detail ? detail.slice(0, 140) : item.location || (definition?.requestNoun ?? 'Request'),
        location: item.location,
        status: publicRequestStatus(item.status),
        statusLabel: requestStatusLabel(item.status),
        createdAt: item.createdAt,
        ...quoteLink(item.aiDraft),
      }
    }),
  ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
}

app.post('/api/public/request-lookup/start', publicRateLimit, async (req, res) => {
  const phone = normalizeWhatsAppNumber(req.body?.phone)
  if (!phone) return res.status(400).json({ message: 'Enter the phone number you used on the request form, with the country code if outside Kenya.' })
  const now = new Date()
  const existing = await prisma.requestLookup.findUnique({ where: { phone } })
  if (existing?.lastSentAt && now.getTime() - existing.lastSentAt.getTime() < REQUEST_LOOKUP_COOLDOWN_MS) {
    const retryAfterSeconds = Math.ceil((REQUEST_LOOKUP_COOLDOWN_MS - (now.getTime() - existing.lastSentAt.getTime())) / 1000)
    res.setHeader('Retry-After', String(retryAfterSeconds))
    return res.status(429).json({ message: `A code was just sent to this number. Try again in ${retryAfterSeconds} seconds.`, retryAfterSeconds })
  }
  if (platformOtpPendingPhones.has(phone)) {
    return res.status(429).json({ message: 'A code is already being sent to this number. Please wait a moment.' })
  }
  const code = String(randomInt(100_000, 1_000_000))
  try {
    await queuePlatformOtp(phone, code, async () => {
      const data = { codeHash: requestLookupCodeDigest(phone, code), expiresAt: new Date(Date.now() + REQUEST_LOOKUP_TTL_MS), attempts: 0, lastSentAt: new Date() }
      await prisma.requestLookup.upsert({ where: { phone }, update: data, create: { phone, ...data } })
    }, `Your iQuote code is ${code}. Enter it to see the requests you sent to shops. It expires in 10 minutes. If you did not ask for this code, ignore this message.`)
  } catch (error) {
    const busy = error instanceof Error && error.message.includes('already being sent')
    return res.status(busy ? 429 : 503).json({ message: error instanceof Error ? error.message : 'The iQuote verification WhatsApp is not connected. Please try again later.' })
  }
  return res.json({ delivery: 'sent', phone })
})

app.post('/api/public/request-lookup/verify', publicRateLimit, async (req, res) => {
  const phone = normalizeWhatsAppNumber(req.body?.phone)
  const code = String(req.body?.code ?? '').replace(/\s/g, '')
  if (!phone || !/^\d{6}$/.test(code)) return res.status(400).json({ message: 'Enter the six-digit code sent to your WhatsApp.' })
  const lookup = await prisma.requestLookup.findUnique({ where: { phone } })
  const now = new Date()
  if (!lookup?.codeHash || !lookup.expiresAt || lookup.expiresAt < now || lookup.attempts >= REQUEST_LOOKUP_MAX_ATTEMPTS) {
    return res.status(400).json({ code: 'CODE_EXPIRED', message: 'That code is invalid or has expired. Request a new code and try again.' })
  }
  const expected = Buffer.from(lookup.codeHash, 'hex')
  const supplied = Buffer.from(requestLookupCodeDigest(phone, code), 'hex')
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) {
    const updated = await prisma.requestLookup.update({ where: { phone }, data: { attempts: { increment: 1 } }, select: { attempts: true } })
    const attemptsLeft = Math.max(0, REQUEST_LOOKUP_MAX_ATTEMPTS - updated.attempts)
    if (attemptsLeft === 0) {
      return res.status(400).json({ code: 'CODE_EXPIRED', message: 'Too many wrong codes. Request a new code and try again.' })
    }
    return res.status(400).json({ code: 'CODE_WRONG', attemptsLeft, message: `That code is not right. Check the WhatsApp message and try again (${attemptsLeft} ${attemptsLeft === 1 ? 'try' : 'tries'} left).` })
  }
  const token = randomBytes(32).toString('base64url')
  const tokenExpiresAt = new Date(now.getTime() + REQUEST_LOOKUP_TOKEN_TTL_MS)
  await prisma.requestLookup.update({ where: { phone }, data: { codeHash: null, expiresAt: null, attempts: 0, tokenHash: requestLookupTokenDigest(token), tokenExpiresAt } })
  return res.json({ token, expiresAt: tokenExpiresAt.toISOString(), phone, requests: await requestsForPhone(phone) })
})

app.get('/api/public/request-lookup/requests', publicRateLimit, async (req, res) => {
  const header = String(req.headers.authorization ?? '')
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : ''
  if (!token) return res.status(401).json({ message: 'Enter your phone number to see your requests.' })
  const lookup = await prisma.requestLookup.findFirst({ where: { tokenHash: requestLookupTokenDigest(token), tokenExpiresAt: { gt: new Date() } }, select: { phone: true } })
  if (!lookup) return res.status(401).json({ message: 'Your session has expired. Enter your phone number again to see your requests.' })
  return res.json({ requests: await requestsForPhone(lookup.phone) })
})

app.post('/api/auth/password/forgot', publicRateLimit, async (req, res) => {
  const genericMessage = 'If an account exists for that email, we’ll send a password reset link shortly.'
  const email = String(req.body?.email ?? '').trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ message: 'Enter a valid email address.' })
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true } })
  if (user) {
    const recent = await prisma.passwordResetToken.findFirst({ where: { userId: user.id, createdAt: { gt: new Date(Date.now() - 60_000) } }, select: { id: true } })
    if (!recent) {
      const rawToken = randomBytes(32).toString('base64url')
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000)
      await prisma.passwordResetToken.deleteMany({ where: { userId: user.id, usedAt: null } })
      await prisma.passwordResetToken.create({ data: { userId: user.id, tokenHash: hashToken(rawToken), expiresAt } })
      const platformUrl = (process.env.PLATFORM_URL ?? 'http://localhost:5174').replace(/\/$/, '')
      const resetUrl = `${platformUrl}/business?screen=reset-password&token=${encodeURIComponent(rawToken)}`
      try {
        const sent = await sendEmail(email, emailSubjects.passwordReset, passwordResetEmailHtml({ resetUrl }), `password-reset/${user.id}/${hashToken(rawToken)}`)
        if (!sent && process.env.NODE_ENV !== 'production') {
          res.json({ message: genericMessage, ...(process.env.NODE_ENV === 'development' ? { devResetUrl: resetUrl } : {}) })
          return
        }
      } catch (sendError) {
        await prisma.passwordResetToken.deleteMany({ where: { tokenHash: hashToken(rawToken) } })
        console.error('Password reset email could not be sent:', sendError)
      }
    }
  }
  res.json({ message: genericMessage })
})

app.post('/api/auth/password/reset', publicRateLimit, async (req, res) => {
  const token = String(req.body?.token ?? '')
  const password = String(req.body?.password ?? '')
  if (password.length < 8 || password.length > 200) return res.status(400).json({ message: 'Choose a password between 8 and 200 characters.' })
  if (token.length < 32 || token.length > 200) return res.status(400).json({ message: 'This reset link is invalid or has expired. Request a new one.' })
  const now = new Date()
  const reset = await prisma.passwordResetToken.findFirst({ where: { tokenHash: hashToken(token), usedAt: null, expiresAt: { gt: now } }, select: { id: true, userId: true } })
  if (!reset) return res.status(400).json({ message: 'This reset link is invalid or has expired. Request a new one.' })
  const passwordHash = await bcrypt.hash(password, 10)
  const completed = await prisma.$transaction(async (transaction) => {
    const claimed = await transaction.passwordResetToken.updateMany({ where: { id: reset.id, usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } })
    if (claimed.count !== 1) return false
    await transaction.user.update({ where: { id: reset.userId }, data: { passwordHash } })
    await transaction.passwordResetToken.updateMany({ where: { userId: reset.userId, id: { not: reset.id }, usedAt: null }, data: { usedAt: now } })
    await transaction.session.deleteMany({ where: { userId: reset.userId } })
    return true
  })
  if (!completed) return res.status(400).json({ message: 'This reset link is invalid or has expired. Request a new one.' })
  clearSessionCookie(res)
  res.json({ message: 'Your password has been changed. Sign in with your new password.' })
})

app.get('/api/settings/email', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  const organisationId = user ? await getOrganisationId(user.id) : null
  if (!organisationId) return res.status(404).json({ message: 'Business workspace not found.' })
  const settings = await prisma.tenantEmailSettings.findUnique({ where: { organisationId } })
  res.json({
    provider: settings?.provider ?? 'PLATFORM',
    senderName: settings?.senderName ?? '',
    senderEmail: settings?.senderEmail ?? '',
    customDomain: settings?.customDomain ?? '',
    domainStatus: settings?.domainStatus ?? 'NOT_CONFIGURED',
    domainRecords: settings?.domainRecords ?? null,
    apiKeySet: Boolean(settings?.resendApiKeyCiphertext),
    encryptionReady: Boolean(emailEncryptionKey && emailEncryptionKey.length >= 32),
    platformSenderAvailable: platformEmailReady(),
  })
})

app.get('/api/settings/whatsapp', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  const organisationId = user ? await getOrganisationId(user.id) : null
  if (!organisationId) return res.status(404).json({ message: 'Business workspace not found.' })
  const state = await whatsapp.status(organisationId)
  const canManage = ['OWNER', 'ADMIN'].includes(user?.teamRole ?? '')
  // The QR is only meaningful while pairing. Once the device is linked the
  // status endpoint reports CONNECTED plus the linked number, so the panel
  // stops showing a "scanning" code for a number that already sends messages.
  const pairing = state.status === 'CONNECTING' || state.status === 'RECONNECTING'
  return res.json({ status: state.status, phoneNumber: state.phoneNumber, connectedAt: state.connectedAt, lastError: state.lastError, qrImage: canManage && pairing && state.qr ? await QRCode.toDataURL(state.qr, { width: 240, margin: 1 }) : null, encryptionReady: Boolean(whatsappEncryptionKey), assistantEnabled: state.assistantEnabled })
})

app.post('/api/settings/whatsapp/connect', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  const organisationId = user ? await getOrganisationId(user.id) : null
  if (!user || !organisationId) return res.status(404).json({ message: 'Business workspace not found.' })
  if (!['OWNER', 'ADMIN'].includes(user.teamRole ?? '')) return res.status(403).json({ message: 'Only a workspace owner or admin can connect WhatsApp.' })
  if (!whatsappEncryptionKey) return res.status(503).json({ message: 'WhatsApp session encryption is not configured on the server.' })
  try {
    await whatsapp.begin(organisationId)
    const state = await whatsapp.status(organisationId)
    return res.status(202).json({ ...state, qrImage: state.qr ? await QRCode.toDataURL(state.qr, { width: 240, margin: 1 }) : null, encryptionReady: true })
  } catch (error) {
    return res.status(409).json({ message: error instanceof Error ? error.message : 'Could not start WhatsApp pairing.' })
  }
})

app.delete('/api/settings/whatsapp', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  const organisationId = user ? await getOrganisationId(user.id) : null
  if (!user || !organisationId) return res.status(404).json({ message: 'Business workspace not found.' })
  if (!['OWNER', 'ADMIN'].includes(user.teamRole ?? '')) return res.status(403).json({ message: 'Only a workspace owner or admin can disconnect WhatsApp.' })
  await whatsapp.disconnect(organisationId)
  return res.json({ status: 'DISCONNECTED' })
})

app.get('/api/superadmin/whatsapp', requireSuperadmin, async (_req, res) => {
  const state = await platformWhatsApp.status('platform')
  const pairing = state.status === 'CONNECTING' || state.status === 'RECONNECTING'
  return res.json({
    status: state.status, phoneNumber: state.phoneNumber, connectedAt: state.connectedAt,
    lastError: state.lastError,
    qrImage: pairing && state.qr ? await QRCode.toDataURL(state.qr, { width: 260, margin: 1 }) : null,
    encryptionReady: Boolean(whatsappEncryptionKey),
  })
})

app.post('/api/superadmin/whatsapp/connect', requireSuperadmin, async (req, res) => {
  if (!whatsappEncryptionKey) return res.status(503).json({ message: 'WhatsApp session encryption is not configured on the server.' })
  try {
    await platformWhatsApp.begin('platform')
    const state = await platformWhatsApp.status('platform')
    const actor = getRequestUser(req)
    if (actor) await writeSuperadminAudit(req, actor, 'PLATFORM_WHATSAPP_PAIRING_STARTED', 'PLATFORM_WHATSAPP', 'platform', 'Started pairing the iQuote signup verification WhatsApp number.')
    return res.status(202).json({ ...state, qrImage: state.qr ? await QRCode.toDataURL(state.qr, { width: 260, margin: 1 }) : null, encryptionReady: true })
  } catch (error) {
    return res.status(409).json({ message: error instanceof Error ? error.message : 'Could not start platform WhatsApp pairing.' })
  }
})

app.delete('/api/superadmin/whatsapp', requireSuperadmin, async (req, res) => {
  await platformWhatsApp.disconnect('platform')
  const actor = getRequestUser(req)
  if (actor) await writeSuperadminAudit(req, actor, 'PLATFORM_WHATSAPP_DISCONNECTED', 'PLATFORM_WHATSAPP', 'platform', 'Disconnected the iQuote signup verification WhatsApp number.')
  return res.json({ status: 'DISCONNECTED' })
})

app.post('/api/settings/whatsapp/assistant', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  const organisationId = user ? await getOrganisationId(user.id) : null
  if (!user || !organisationId) return res.status(404).json({ message: 'Business workspace not found.' })
  if (!['OWNER', 'ADMIN'].includes(user.teamRole ?? '')) return res.status(403).json({ message: 'Only a workspace owner or admin can manage the WhatsApp assistant.' })
  if (typeof req.body?.enabled !== 'boolean') return res.status(400).json({ message: 'Choose whether the WhatsApp assistant is enabled.' })
  if (req.body.enabled && !featureAllowed(await getEntitlements(organisationId), 'aiDraft')) return res.status(403).json({ message: featureUnavailableMessage('aiDraft', 'The WhatsApp AI assistant'), code: PLAN_FEATURE_CODE })
  const connection = await prisma.whatsAppConnection.findUnique({ where: { organisationId }, select: { status: true } })
  if (!connection || connection.status !== 'CONNECTED') return res.status(409).json({ message: 'Connect this shop’s WhatsApp number before enabling its assistant.' })
  const updated = await prisma.whatsAppConnection.update({ where: { organisationId }, data: { assistantEnabled: req.body.enabled }, select: { assistantEnabled: true } })
  return res.json(updated)
})

app.post('/api/settings/email/domain', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  const organisationId = user ? await getOrganisationId(user.id) : null
  if (!organisationId) return res.status(404).json({ message: 'Business workspace not found.' })
  const settings = await prisma.tenantEmailSettings.findUnique({ where: { organisationId } })
  if (!settings || settings.provider !== 'CUSTOM' || !settings.customDomain || !settings.resendApiKeyCiphertext) return res.status(400).json({ message: 'Save custom Resend delivery and a sender domain first.' })
  try {
    const response = await fetch('https://api.resend.com/domains', {
      method: 'POST',
      headers: { Authorization: `Bearer ${decryptEmailSecret(settings.resendApiKeyCiphertext)}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: settings.customDomain }),
    })
    const result = await response.json() as { id?: string; records?: Array<{ record?: string; name?: string; type?: string; value?: string; ttl?: string; status?: string }> ; message?: string }
    if (!response.ok && response.status !== 422) return res.status(502).json({ message: 'Resend could not create the domain. Check the key and try again.' })
    const records = result.records ?? []
    const updated = await prisma.tenantEmailSettings.update({ where: { organisationId }, data: { domainRecords: records, domainStatus: 'PENDING' } })
    return res.json({ domainStatus: updated.domainStatus, domainRecords: updated.domainRecords })
  } catch {
    return res.status(502).json({ message: 'Could not reach Resend to set up the domain.' })
  }
})

app.post('/api/settings/email/domain/check', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  const organisationId = user ? await getOrganisationId(user.id) : null
  if (!organisationId) return res.status(404).json({ message: 'Business workspace not found.' })
  const settings = await prisma.tenantEmailSettings.findUnique({ where: { organisationId } })
  if (!settings?.customDomain || !settings.resendApiKeyCiphertext) return res.status(400).json({ message: 'Configure a custom domain and Resend API key first.' })
  try {
    const response = await fetch('https://api.resend.com/domains', { headers: { Authorization: `Bearer ${decryptEmailSecret(settings.resendApiKeyCiphertext)}` } })
    if (!response.ok) return res.status(502).json({ message: 'Resend could not check the domain right now.' })
    const result = await response.json() as { data?: Array<{ name?: string; status?: string; records?: unknown[] }> }
    const domain = result.data?.find((item) => item.name?.toLowerCase() === settings.customDomain?.toLowerCase())
    if (!domain) return res.status(404).json({ message: 'Domain is not in this Resend account yet. Use Set up domain first.' })
    const verified = domain.status === 'verified'
    const updated = await prisma.tenantEmailSettings.update({ where: { organisationId }, data: { domainStatus: verified ? 'VERIFIED' : 'PENDING', verifiedAt: verified ? new Date() : null, domainRecords: domain.records as object[] | undefined } })
    return res.json({ domainStatus: updated.domainStatus, domainRecords: updated.domainRecords })
  } catch {
    return res.status(502).json({ message: 'Could not reach Resend to check the domain.' })
  }
})

app.put('/api/settings/email', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  const organisationId = user ? await getOrganisationId(user.id) : null
  if (!organisationId) return res.status(404).json({ message: 'Business workspace not found.' })
  if (!emailEncryptionKey || emailEncryptionKey.length < 32) return res.status(503).json({ message: 'Tenant email encryption is not configured by the platform yet.' })
  const provider = req.body?.provider === 'CUSTOM' ? 'CUSTOM' : 'PLATFORM'
  const senderName = String(req.body?.senderName ?? '').trim().slice(0, 100)
  const senderEmail = String(req.body?.senderEmail ?? '').trim().toLowerCase()
  const customDomain = String(req.body?.customDomain ?? '').trim().toLowerCase()
  const apiKey = String(req.body?.apiKey ?? '').trim()
  if (provider === 'CUSTOM') {
    if (!senderEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(senderEmail)) return res.status(400).json({ message: 'Enter a valid sender email address.' })
    if (customDomain && (!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(customDomain) || customDomain !== senderEmail.split('@')[1])) {
      return res.status(400).json({ message: 'Use a valid domain that matches the sender email address.' })
    }
    if (apiKey && !apiKey.startsWith('re_')) return res.status(400).json({ message: 'That does not look like a Resend API key.' })
    if (!apiKey) {
      const existing = await prisma.tenantEmailSettings.findUnique({ where: { organisationId }, select: { resendApiKeyCiphertext: true } })
      if (!existing?.resendApiKeyCiphertext) return res.status(400).json({ message: 'Enter your Resend API key to use custom delivery.' })
    }
  }
  const existing = await prisma.tenantEmailSettings.findUnique({ where: { organisationId } })
  const encryptedKey = apiKey ? encryptEmailSecret(apiKey) : existing?.resendApiKeyCiphertext ?? null
  const domainChanged = customDomain !== (existing?.customDomain ?? '')
  const next = await prisma.tenantEmailSettings.upsert({
    where: { organisationId },
    create: {
      organisationId, provider, senderName: senderName || null, senderEmail: senderEmail || null,
      customDomain: customDomain || null, resendApiKeyCiphertext: encryptedKey,
      domainStatus: provider === 'CUSTOM' && customDomain ? 'PENDING' : 'NOT_CONFIGURED',
    },
    update: {
      provider, senderName: senderName || null, senderEmail: senderEmail || null,
      customDomain: customDomain || null, resendApiKeyCiphertext: encryptedKey,
      ...(domainChanged || provider !== 'CUSTOM' ? { domainStatus: provider === 'CUSTOM' && customDomain ? 'PENDING' : 'NOT_CONFIGURED', domainRecords: Prisma.DbNull, verifiedAt: null } : {}),
    },
  })
  res.json({ provider: next.provider, senderName: next.senderName ?? '', senderEmail: next.senderEmail ?? '', customDomain: next.customDomain ?? '', domainStatus: next.domainStatus, apiKeySet: Boolean(next.resendApiKeyCiphertext) })
})

function decryptPaymentSecret(value: string | null | undefined) {
  if (!value) return null
  return decryptEmailSecret(value)
}

app.get('/api/settings/payments', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  const organisationId = user ? await getOrganisationId(user.id) : null
  if (!organisationId) return res.status(404).json({ message: 'Business workspace not found.' })
  const settings = await prisma.tenantPaymentSettings.findUnique({ where: { organisationId } })
  return res.json({
    provider: settings?.provider ?? 'NCBA', merchantType: settings?.merchantType ?? 'TILL',
    tillNumber: settings?.tillNumber ?? '', paybillNumber: settings?.paybillNumber ?? '', enabled: Boolean(settings?.enabled),
    stkCredentialsSet: Boolean(settings?.stkUsernameCiphertext && settings.stkSecretCiphertext),
    notificationCredentialsSet: Boolean(settings?.notificationUsernameCiphertext && settings.notificationPasswordCiphertext && settings.notificationSecretCiphertext),
    encryptionReady: Boolean(emailEncryptionKey && emailEncryptionKey.length >= 32),
  })
})

app.put('/api/settings/payments', requireTeamRole('OWNER'), async (req, res) => {
  const user = getRequestUser(req)
  const organisationId = user ? await getOrganisationId(user.id) : null
  if (!organisationId) return res.status(404).json({ message: 'Business workspace not found.' })
  if (!emailEncryptionKey || emailEncryptionKey.length < 32) return res.status(503).json({ message: 'Secure payment credential storage is not configured by the platform.' })
  const merchantType = String(req.body?.merchantType ?? 'TILL').toUpperCase()
  if (!['TILL', 'PAYBILL'].includes(merchantType)) return res.status(400).json({ message: 'Choose a Till or Paybill merchant account.' })
  const tillNumber = normalizeMerchantCode(req.body?.tillNumber)
  const paybillNumber = normalizeMerchantCode(req.body?.paybillNumber)
  const stkUsername = String(req.body?.stkUsername ?? '').trim()
  const stkSecret = String(req.body?.stkSecret ?? '').trim()
  const notificationUsername = String(req.body?.notificationUsername ?? '').trim()
  const notificationPassword = String(req.body?.notificationPassword ?? '').trim()
  const notificationSecret = String(req.body?.notificationSecret ?? '').trim()
  const requestedEnabled = Boolean(req.body?.enabled)
  if (merchantType === 'TILL' && !tillNumber) return res.status(400).json({ message: 'Enter the NCBA Till number.' })
  if (merchantType === 'PAYBILL' && !paybillNumber) return res.status(400).json({ message: 'Enter the Paybill number.' })
  if ((notificationUsername || notificationPassword || notificationSecret) && !(notificationUsername && notificationPassword && notificationSecret)) return res.status(400).json({ message: 'Enter all three NCBA notification credentials, or leave them blank to use transaction-status checks.' })
  const existing = await prisma.tenantPaymentSettings.findUnique({ where: { organisationId } })
  const nextStkUsername = stkUsername ? encryptEmailSecret(stkUsername) : existing?.stkUsernameCiphertext ?? null
  const nextStkSecret = stkSecret ? encryptEmailSecret(stkSecret) : existing?.stkSecretCiphertext ?? null
  const enabled = requestedEnabled && Boolean(nextStkUsername && nextStkSecret)
  if (requestedEnabled && !enabled) return res.status(400).json({ message: 'Enter and save the NCBA STK username and secret before enabling customer payments.' })
  const next = await prisma.tenantPaymentSettings.upsert({
    where: { organisationId },
    create: {
      organisationId, merchantType, tillNumber: merchantType === 'TILL' ? tillNumber : null,
      paybillNumber: merchantType === 'PAYBILL' ? paybillNumber : null,
      stkUsernameCiphertext: nextStkUsername, stkSecretCiphertext: nextStkSecret, enabled,
      notificationUsernameCiphertext: notificationUsername ? encryptEmailSecret(notificationUsername) : existing?.notificationUsernameCiphertext ?? null,
      notificationPasswordCiphertext: notificationPassword ? encryptEmailSecret(notificationPassword) : existing?.notificationPasswordCiphertext ?? null,
      notificationSecretCiphertext: notificationSecret ? encryptEmailSecret(notificationSecret) : existing?.notificationSecretCiphertext ?? null,
    },
    update: {
      merchantType, tillNumber: merchantType === 'TILL' ? tillNumber : null,
      paybillNumber: merchantType === 'PAYBILL' ? paybillNumber : null,
      stkUsernameCiphertext: nextStkUsername, stkSecretCiphertext: nextStkSecret, enabled,
      notificationUsernameCiphertext: notificationUsername ? encryptEmailSecret(notificationUsername) : existing?.notificationUsernameCiphertext ?? null,
      notificationPasswordCiphertext: notificationPassword ? encryptEmailSecret(notificationPassword) : existing?.notificationPasswordCiphertext ?? null,
      notificationSecretCiphertext: notificationSecret ? encryptEmailSecret(notificationSecret) : existing?.notificationSecretCiphertext ?? null,
    },
  })
  return res.json({ merchantType: next.merchantType, tillNumber: next.tillNumber ?? '', paybillNumber: next.paybillNumber ?? '', enabled: next.enabled, stkCredentialsSet: Boolean(next.stkUsernameCiphertext && next.stkSecretCiphertext), notificationCredentialsSet: Boolean(next.notificationUsernameCiphertext && next.notificationPasswordCiphertext && next.notificationSecretCiphertext), encryptionReady: true })
})

// ---- Document design settings (docs/DOCUMENT_DESIGN_PLAN.md, Phase 1) ----
// The stored design is the workspace's saved choice. Plan limits are applied when it is read, not
// when it is written: a workspace that downgrades keeps its saved design and its colours, and its
// documents fall back to Modern (with templateLocked true) instead of losing the data. Writing a
// template the plan does not include is refused outright, so the picker and the API agree.

const DOCUMENT_FLAG_STATE_CODE = 'DOCUMENT_DESIGN_UNAVAILABLE'

function documentDesignAvailable(res: Response): boolean {
  if (documentFlags().documentDesign) return true
  res.status(404).json({ message: 'Document design is not available on this deployment.' })
  return false
}

function serverPdfAvailable(res: Response): boolean {
  if (documentFlags().serverPdf) return true
  res.status(404).json({ message: 'Server PDF rendering is not available on this deployment.' })
  return false
}

async function currentDocumentDesign(organisationId: string) {
  const [organisation, subscription] = await Promise.all([
    prisma.organisation.findUnique({ where: { id: organisationId }, select: { documentDesign: true } }),
    prisma.subscription.findUnique({ where: { organisationId }, select: { plan: true, status: true } }),
  ])
  return resolveEffectiveDesign(organisation?.documentDesign, subscription?.plan, subscription?.status)
}

function pdfBusiness(organisation: { name?: string | null; email?: string | null; phone?: string | null; country?: string | null; website?: string | null; logoUrl?: string | null; address?: string | null; kraPin?: string | null; vatNumber?: string | null; paymentInstructions?: string | null }): PdfBusiness {
  return { name: organisation.name || 'Business', email: organisation.email, phone: organisation.phone, country: organisation.country, website: organisation.website, logoData: null, address: organisation.address, kraPin: organisation.kraPin, vatNumber: organisation.vatNumber, paymentInstructions: organisation.paymentInstructions ?? null }
}

async function currentDocumentSnapshot(organisationId: string) {
  const [organisation, subscription] = await Promise.all([
    prisma.organisation.findUnique({ where: { id: organisationId }, select: { documentDesign: true, name: true, email: true, phone: true, country: true, website: true, logoUrl: true, address: true, kraPin: true, vatNumber: true, paymentInstructions: true } }),
    prisma.subscription.findUnique({ where: { organisationId }, select: { plan: true, status: true } }),
  ])
  if (!organisation) throw new Error('Business workspace not found.')
  const design = resolveEffectiveDesign(organisation.documentDesign, subscription?.plan, subscription?.status)
  return freezePdfSnapshot(design, pdfBusiness(organisation), organisation.logoUrl)
}

async function normalizedDocumentSnapshot(organisationId: string, sourceSnapshot: unknown) {
  const current = await currentDocumentSnapshot(organisationId)
  const resolved = resolvePdfSnapshot(sourceSnapshot ?? current, current.business, current.business.logoUrl)
  return freezePdfSnapshot(resolved.design, resolved.business, resolved.logoUrl)
}

/**
 * A quote's own payment details and terms. Both are copied from the business settings when
 * a quote is drafted, then stay editable on the quote (the settings can change later without
 * rewriting a quote that was already prepared). Undefined means "leave as stored" so callers
 * that never send these fields keep the current values.
 */
function quoteTemplateDetails(raw: unknown): string | null | undefined {
  return raw === undefined ? undefined : String(raw ?? '').trim().slice(0, 10000) || null
}

function emailDeliveryHistory(snapshot: unknown): Array<Record<string, unknown>> {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return []
  const rows = (snapshot as Record<string, unknown>).emailDeliveries
  return Array.isArray(rows) ? rows.filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === 'object' && !Array.isArray(row)) : []
}

function withEmailDeliveryHistory(snapshot: unknown, entry: Record<string, unknown>) {
  const base = snapshot && typeof snapshot === 'object' && !Array.isArray(snapshot) ? snapshot as Record<string, unknown> : {}
  return { ...base, emailDeliveries: [entry, ...emailDeliveryHistory(snapshot)].slice(0, 50) }
}

function invoicePdfData(invoice: any, snapshot: ReturnType<typeof resolvePdfSnapshot>, publicUrl?: string | null): PdfData {
  const rawLines = Array.isArray(invoice.lineItems) ? invoice.lineItems as Array<Record<string, unknown>> : []
  const lines: PdfLine[] = rawLines.map((line) => ({
    description: String(line.description ?? 'Work item'), quantity: Number(line.quantity ?? 0), unit: String(line.unit ?? 'unit'),
    unitPrice: Number(line.unitPrice ?? 0), taxRate: line.taxRate === null || line.taxRate === undefined ? null : Number(line.taxRate),
    amount: roundMoney(Number(line.quantity ?? 0) * Number(line.unitPrice ?? 0)),
  }))
  const adjustedLines = quotePdfLineAmounts(lines.map(({ amount: _amount, ...line }) => line), Number(invoice.subtotal))
  return {
    kind: 'invoice', documentNumber: invoice.invoiceNumber, quoteNumber: invoice.sourceQuote?.documentNumber ?? null,
    issueDate: new Date(invoice.issueDate).toISOString(), dueDate: invoice.dueDate ? new Date(invoice.dueDate).toISOString() : null,
    currency: invoice.currency, subtotal: Number(invoice.subtotal), taxTotal: Number(invoice.taxTotal), total: Number(invoice.total),
    amountPaid: Number(invoice.amountPaid), balanceDue: Number(invoice.balanceDue),
    depositRequired: invoice.depositRequired === null ? null : Number(invoice.depositRequired), notes: invoice.notes,
    lines: adjustedLines, customer: { name: invoice.customer.name, email: invoice.customer.email, phone: invoice.customer.phone },
    business: snapshot.business, publicUrl: publicUrl ?? null,
  }
}

function sendPdf(res: Response, result: Awaited<ReturnType<typeof renderDocumentPdf>>, filename: string) {
  res.setHeader('Content-Type', 'application/pdf')
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('X-iQuote-PDF-Cache', result.cacheHit ? 'HIT' : 'MISS')
  if (result.usedFallback) res.setHeader('X-iQuote-PDF-Fallback', 'modern')
  res.send(result.buffer)
}

async function renderAndSendPdf(res: Response, data: PdfData, design: DocumentDesign, logoUrl: string | null | undefined, filename: string) {
  const logoData = await loadPdfLogo(logoUrl, uploadsDir)
  const result = await pdfRenderClient().render(withLogo(data, logoData), design)
  sendPdf(res, result, filename)
}

/** Everything the settings screen needs to render the editor. */
function documentDesignPayload(stored: unknown, entitlements: ReturnType<typeof entitlementsFor>) {
  const saved = resolveDesign(stored)
  const { design, templateLocked } = applyPlanLimits(saved, entitlements)
  return {
    design,
    saved,
    templateLocked,
    templates: TEMPLATE_KEYS.map((key) => ({ key, allowed: templateAllowed(entitlements, key) })),
  }
}

function templateUpgradeMessage(template: DocumentTemplateKey) {
  const plan = PLAN_REACHING_TEMPLATE.find((candidate) => PLAN_ENTITLEMENTS[candidate].templates.includes(template))
  const label = TEMPLATE_LABELS[template]
  return plan
    ? `The ${label} template is available on the ${PLAN_DISPLAY[plan]} plan and above. Upgrade to use it.`
    : `The ${label} template is not available on your plan.`
}

const PLAN_REACHING_TEMPLATE = ['STARTER', 'GROWTH', 'TEAM'] as const
const PLAN_DISPLAY: Record<(typeof PLAN_REACHING_TEMPLATE)[number], string> = { STARTER: 'Starter', GROWTH: 'Growth', TEAM: 'Team' }
const TEMPLATE_LABELS: Record<DocumentTemplateKey, string> = {
  classic: 'Classic',
  modern: 'Modern',
  minimal: 'Minimal',
  bold: 'Bold',
  compact: 'Compact',
}

app.get('/api/settings/document-design', requireTeamRole('OWNER', 'ADMIN'), async (req, res) => {
  if (!documentDesignAvailable(res)) return
  const user = getRequestUser(req)
  const organisationId = user ? await getOrganisationId(user.id) : null
  if (!organisationId) return res.status(404).json({ message: 'Business workspace not found.' })
  const organisation = await prisma.organisation.findUnique({
    where: { id: organisationId },
    select: { documentDesign: true, kraPin: true, vatNumber: true, address: true },
  })
  if (!organisation) return res.status(404).json({ message: 'Business workspace not found.' })
  const entitlements = await getEntitlements(organisationId)
  return res.json({
    ...documentDesignPayload(organisation.documentDesign, entitlements),
    identity: {
      kraPin: organisation.kraPin ?? '',
      vatNumber: organisation.vatNumber ?? '',
      address: organisation.address ?? '',
    },
  })
})

app.post('/api/settings/document-design/preview', requireTeamRole('OWNER', 'ADMIN'), async (req, res) => {
  if (!documentDesignAvailable(res) || !serverPdfAvailable(res)) return
  const user = getRequestUser(req)
  const organisationId = user ? await getOrganisationId(user.id) : null
  if (!organisationId) return res.status(404).json({ message: 'Business workspace not found.' })
  const parsed = validateDocumentDesign(req.body?.design)
  if (!parsed.ok) return res.status(400).json({ message: parsed.errors[0], errors: parsed.errors })
  const entitlements = await getEntitlements(organisationId)
  if (!templateAllowed(entitlements, parsed.design.template)) return res.status(403).json({ message: templateUpgradeMessage(parsed.design.template), code: PLAN_FEATURE_CODE, template: parsed.design.template })
  const kind = String(req.body?.kind ?? 'quote').toLowerCase()
  if (!['quote', 'invoice', 'receipt'].includes(kind)) return res.status(400).json({ message: 'Choose a quote, invoice, or receipt preview.' })
  const organisation = await prisma.organisation.findUnique({ where: { id: organisationId }, select: { name: true, email: true, phone: true, country: true, website: true, logoUrl: true, address: true, kraPin: true, vatNumber: true, currency: true, paymentInstructions: true } })
  if (!organisation) return res.status(404).json({ message: 'Business workspace not found.' })
  const identityResult = req.body?.identity === undefined ? null : validateDocumentIdentity(req.body.identity)
  if (identityResult && !identityResult.ok) return res.status(400).json({ message: identityResult.errors[0], errors: identityResult.errors })
  const customer = await prisma.customer.findFirst({ where: { organisationId }, orderBy: { createdAt: 'asc' }, select: { name: true, email: true, phone: true } })
  const business = pdfBusiness({ ...organisation, ...(identityResult?.ok ? identityResult.values : {}) })
  const recipient = customer ?? { name: 'Sample customer', email: 'customer@example.com', phone: null }
  const now = new Date()
  const data: PdfData = kind === 'invoice'
    ? { kind: 'invoice', documentNumber: 'INV-PREVIEW-001', quoteNumber: 'QT-PREVIEW-001', issueDate: now.toISOString(), dueDate: null, currency: organisation.currency, subtotal: 12500, taxTotal: 2000, total: 14500, amountPaid: 3000, balanceDue: 11500, depositRequired: 3000, notes: parsed.design.text.terms, lines: [{ description: 'Professional service', quantity: 1, unit: 'job', unitPrice: 12500, taxRate: 16, amount: 12500 }], customer: recipient, business }
    : kind === 'receipt'
      ? { kind: 'receipt', documentNumber: 'RCP-PREVIEW-001', invoiceNumber: 'INV-PREVIEW-001', paymentDate: now.toISOString(), currency: organisation.currency, amount: 3000, balanceDue: 11500, method: 'MOBILE_MONEY', reference: 'PREVIEW123', customer: recipient, business }
      : { kind: 'quote', documentNumber: 'QT-PREVIEW-001', createdAt: now.toISOString(), validUntil: null, currency: organisation.currency, subtotal: 12500, taxTotal: 2000, total: 14500, notes: null, terms: parsed.design.text.terms, paymentInstructions: organisation.paymentInstructions || null, lines: [{ description: 'Professional service', quantity: 1, unit: 'job', unitPrice: 12500, taxRate: 16, amount: 12500 }], customer: recipient, business, publicUrl: `${(process.env.PLATFORM_URL ?? 'http://localhost:5174').replace(/\/$/, '')}/quote/preview` }
  try {
    const logo = await loadPdfLogo(organisation.logoUrl, uploadsDir)
    const result = await pdfRenderClient().render(withLogo(data, logo), parsed.design)
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `inline; filename="${kind}-design-preview.pdf"`)
    res.setHeader('Cache-Control', 'private, no-store')
    if (result.usedFallback) res.setHeader('X-iQuote-PDF-Fallback', 'modern')
    return res.send(result.buffer)
  } catch (error) { return res.status(503).json({ message: error instanceof Error ? error.message : 'Could not render preview.' }) }
})

app.put('/api/settings/document-design', requireTeamRole('OWNER', 'ADMIN'), async (req, res) => {
  if (!documentDesignAvailable(res)) return
  const user = getRequestUser(req)
  const organisationId = user ? await getOrganisationId(user.id) : null
  if (!organisationId) return res.status(404).json({ message: 'Business workspace not found.' })

  const result = validateDocumentDesign(req.body?.design)
  if (!result.ok) return res.status(400).json({ message: result.errors[0], errors: result.errors })

  const entitlements = await getEntitlements(organisationId)
  if (!templateAllowed(entitlements, result.design.template)) {
    return res.status(403).json({
      message: templateUpgradeMessage(result.design.template),
      code: PLAN_FEATURE_CODE,
      template: result.design.template,
    })
  }

  // Identity fields travel with the design because they appear on the same screen. They are optional
  // on the request: a design-only save leaves them untouched.
  const identityInput = req.body?.identity
  const identity = identityInput === undefined ? undefined : validateDocumentIdentity(identityInput)
  if (identity && !identity.ok) return res.status(400).json({ message: identity.errors[0], errors: identity.errors })

  const existingOrganisation = await prisma.organisation.findUnique({ where: { id: organisationId }, select: { documentDesign: true } })
  if (!existingOrganisation) return res.status(404).json({ message: 'Business workspace not found.' })
  const existingDesign = resolveDesign(existingOrganisation.documentDesign)
  const existingTemplateLocked = !templateAllowed(entitlements, existingDesign.template)
  const designToSave = existingTemplateLocked && result.design.template === DEFAULT_TEMPLATE
    ? { ...result.design, template: existingDesign.template, typeface: existingDesign.typeface, header: existingDesign.header, table: existingDesign.table, total: existingDesign.total, spacing: existingDesign.spacing }
    : result.design
  const design = designToSave as unknown as PrismaTypes.InputJsonValue
  const updated = await prisma.organisation.update({
    where: { id: organisationId },
    data: { documentDesign: design, terms: designToSave.text.terms || null, ...(identity?.ok ? identity.values : {}) },
    select: { documentDesign: true, kraPin: true, vatNumber: true, address: true },
  })
  return res.json({
    ...documentDesignPayload(updated.documentDesign, entitlements),
    identity: {
      kraPin: updated.kraPin ?? '',
      vatNumber: updated.vatNumber ?? '',
      address: updated.address ?? '',
    },
  })
})

// Restore the stored design to the template's preset defaults, keeping nothing. Used by the
// "reset to template" control. The template argument is validated against the plan like a save.
app.post('/api/settings/document-design/reset', requireTeamRole('OWNER', 'ADMIN'), async (req, res) => {
  if (!documentDesignAvailable(res)) return
  const user = getRequestUser(req)
  const organisationId = user ? await getOrganisationId(user.id) : null
  if (!organisationId) return res.status(404).json({ message: 'Business workspace not found.' })

  const requested = req.body?.template ?? defaultDesignFor().template
  const result = validateDocumentDesign({ ...defaultDesignFor(), template: requested })
  if (!result.ok) return res.status(400).json({ message: result.errors[0], errors: result.errors })

  const entitlements = await getEntitlements(organisationId)
  if (!templateAllowed(entitlements, result.design.template)) {
    return res.status(403).json({ message: templateUpgradeMessage(result.design.template), code: PLAN_FEATURE_CODE, template: result.design.template })
  }

  const updated = await prisma.organisation.update({
    where: { id: organisationId },
    data: { documentDesign: { ...defaultDesignFor(result.design.template), text: { ...defaultDesignFor(result.design.template).text, terms: (await prisma.organisation.findUnique({ where: { id: organisationId }, select: { terms: true } }))?.terms?.slice(0, 2000) ?? '' } } as unknown as PrismaTypes.InputJsonValue },
    select: { documentDesign: true, kraPin: true, vatNumber: true, address: true },
  })
  return res.json({
    ...documentDesignPayload(updated.documentDesign, entitlements),
    identity: { kraPin: updated.kraPin ?? '', vatNumber: updated.vatNumber ?? '', address: updated.address ?? '' },
  })
})

const IDENTITY_LIMITS = { kraPin: 20, vatNumber: 20, address: 200 } as const
// KRA PINs are one letter, nine digits, one letter (A123456789Z). VAT numbers are free-form because
// the format has changed over time, so they are length-checked only.
const KRA_PIN_FORMAT = /^[A-Z]\d{9}[A-Z]$/i

type IdentityValues = { kraPin?: string; vatNumber?: string; address?: string }
type IdentityResult = { ok: true; values: IdentityValues } | { ok: false; errors: string[] }

/** Validate the tax and identity fields shown on the same settings screen as the design. */
function validateDocumentIdentity(input: unknown): IdentityResult {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return { ok: false, errors: ['identity must be an object.'] }
  const record = input as Record<string, unknown>
  const errors: string[] = []
  const values: IdentityValues = {}

  const read = (key: keyof typeof IDENTITY_LIMITS, label: string) => {
    const raw = record[key]
    if (raw === undefined) return
    if (typeof raw !== 'string') {
      errors.push(`${label} must be text.`)
      return
    }
    const text = raw.trim()
    if (text.length > IDENTITY_LIMITS[key]) {
      errors.push(`${label} must be at most ${IDENTITY_LIMITS[key]} characters.`)
      return
    }
    values[key] = text
  }

  read('kraPin', 'KRA PIN')
  read('vatNumber', 'VAT number')
  read('address', 'Address')
  if (values.kraPin && !KRA_PIN_FORMAT.test(values.kraPin)) errors.push('KRA PIN should look like A123456789Z.')

  return errors.length ? { ok: false, errors } : { ok: true, values }
}

function safeSecretMatch(received: unknown, expected: string | null) {
  if (typeof received !== 'string' || !expected) return false
  const left = Buffer.from(received)
  const right = Buffer.from(expected)
  return left.length === right.length && timingSafeEqual(left, right)
}

function callbackField(payload: Record<string, unknown>, ...names: string[]) {
  for (const name of names) if (payload[name] !== undefined && payload[name] !== null) return String(payload[name]).trim()
  return ''
}

function parseNcbaXmlCallback(xml: string): Record<string, unknown> {
  const payload: Record<string, unknown> = {}
  for (const match of xml.matchAll(/<(?:\w+:)?([A-Za-z][\w.-]*)\b[^>]*>([^<>]*)<\/(?:\w+:)?\1\s*>/g)) {
    const key = match[1]
    const value = match[2].replace(/<[^>]+>/g, '').replaceAll('&amp;', '&').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&apos;', "'").trim()
    if (value) payload[key] = value
  }
  return payload
}

app.post('/api/webhooks/ncba/customer-payment', express.text({ type: ['application/xml', 'text/xml', 'application/soap+xml'], limit: '32kb' }), async (req, res) => {
  const xmlRequest = typeof req.body === 'string' || String(req.header('content-type') ?? '').includes('xml')
  const reply = (ok: boolean) => {
    if (xmlRequest) return res.status(200).type('application/xml').send(`<Result>${ok ? 'OK' : 'FAIL'}</Result>`)
    return res.status(ok ? 200 : 400).json({ ResultCode: ok ? '0' : '1', ResultDesc: ok ? 'Accepted' : 'Invalid payment notification' })
  }
  const payload = typeof req.body === 'string' ? parseNcbaXmlCallback(req.body) : req.body && typeof req.body === 'object' ? req.body as Record<string, unknown> : {}
  const transactionId = callbackField(payload, 'TransID', 'TransactionID')
  if (!transactionId) return reply(false)
  const attempt = await prisma.invoicePaymentAttempt.findUnique({ where: { transactionId } })
  if (!attempt) return reply(false)
  if (attempt.status === 'PAID') return reply(true)
  const settings = await prisma.tenantPaymentSettings.findUnique({ where: { organisationId: attempt.organisationId } })
  if (!settings?.notificationUsernameCiphertext || !settings.notificationPasswordCiphertext || !settings.notificationSecretCiphertext) return reply(false)
  const username = decryptPaymentSecret(settings.notificationUsernameCiphertext)
  const password = decryptPaymentSecret(settings.notificationPasswordCiphertext)
  const secret = decryptPaymentSecret(settings.notificationSecretCiphertext)
  if (!safeSecretMatch(callbackField(payload, 'Username', 'UserName'), username) || !safeSecretMatch(callbackField(payload, 'Password'), password) || !verifyNotificationHash(payload, secret ?? '')) return reply(false)
  const amount = Number(callbackField(payload, 'TransAmount', 'amount'))
  if (!Number.isFinite(amount) || Math.abs(amount - Number(attempt.amount)) > 0.001) return reply(false)
  const transactionType = callbackField(payload, 'TransType').toUpperCase()
  if (transactionType && !transactionType.includes('PAY')) return reply(false)
  const shortcode = callbackField(payload, 'BusinessShortCode')
  const receivingAccount = callbackField(payload, 'AccountNr', 'CreditAccount')
  const billReference = callbackField(payload, 'BillRefNumber', 'Narrative')
  const merchantMatches = attempt.merchantType === 'TILL'
    ? shortcode === '880100' && [receivingAccount, billReference].some((value) => value.toUpperCase().includes(attempt.merchantCode.toUpperCase()))
    : shortcode === attempt.merchantCode && billReference.toUpperCase() === attempt.invoiceNumber.toUpperCase()
  if (!merchantMatches) return reply(false)
  const result = await applyCustomerMpesaPayment(attempt.id, transactionId)
  return reply(result.ok)
})

app.post('/api/auth/verification/verify', async (req, res) => {
  const email = String(req.body?.email ?? '').trim().toLowerCase()
  const code = String(req.body?.code ?? '').replace(/\s/g, '')
  if (!/^\d{6}$/.test(code)) return res.status(400).json({ message: 'Enter the six-digit code.' })
  const verification = await prisma.signupVerification.findUnique({ where: { email } })
  if (!verification || verification.expiresAt < new Date() || verification.attempts >= 5 || verification.codeHash !== verificationDigest(email, code)) {
    if (verification && verification.attempts < 5) await prisma.signupVerification.update({ where: { email }, data: { attempts: { increment: 1 } } })
    return res.status(400).json({ message: 'That code is invalid or has expired. Request a new code and try again.' })
  }
  await prisma.signupVerification.update({ where: { email }, data: { verifiedAt: new Date() } })
  res.json({ verified: true })
})

app.post('/api/auth/login', async (req, res) => {
  const email = String(req.body?.email ?? '').trim().toLowerCase()
  const password = String(req.body?.password ?? '')

  if (!email || !password) {
    return res.status(400).json({ message: 'Email and password are required.' })
  }

  // Rate limit by email and IP — prevents brute-force attacks
  const ip = req.ip ?? req.socket.remoteAddress ?? 'unknown'
  const rateLimitKey = `${email}:${ip}`
  const rateCheck = await checkLoginRateLimit(rateLimitKey)
  if (!rateCheck.allowed) {
    const minutes = Math.ceil(rateCheck.retryAfterMs / 60000)
    return res.status(429).json({ message: `Too many failed attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.` })
  }

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, name: true, email: true, role: true, passwordHash: true, mfaEnabled: true },
  })

  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    await recordFailedLogin(rateLimitKey)
    return res.status(401).json({ message: 'Invalid email or password.' })
  }

  if (user.role !== 'SUPERADMIN') {
    const workspace = await getWorkspaceSuspension(user.id)
    if (workspace && workspace.status !== 'ACTIVE') return res.status(403).json(workspaceAccessError(workspace.status, workspace.suspensionReason))
  }

  await clearLoginAttempts(rateLimitKey)
  const token = await issueSession(user.id, user.role !== 'SUPERADMIN', req)
  sendSessionCookie(res, token)

  res.json({ user: toPublicUser(user), mfaRequired: user.role === 'SUPERADMIN' && user.mfaEnabled, mfaSetupRequired: false })
})

app.post('/api/auth/superadmin-mfa/verify', async (req, res) => {
  const token = readTokenFromRequest(req)
  if (!token) return res.status(401).json({ message: 'Unauthorized' })
  const user = await loadUserFromToken(token)
  if (!user || user.role !== 'SUPERADMIN') return res.status(403).json({ message: 'Superadmin access required.' })
  const code = String(req.body?.code ?? '').trim()
  if (!token || !/^\d{6}$/.test(code)) return res.status(400).json({ message: 'Enter your six-digit authenticator code.' })
  const account = await prisma.user.findUnique({ where: { id: user.id }, select: { mfaSecret: true, mfaEnabled: true } })
  if (!account?.mfaEnabled || !account.mfaSecret) return res.status(409).json({ message: 'MFA is not configured for this account.' })
  const ip = req.ip ?? req.socket.remoteAddress ?? 'unknown'
  const rateLimitKey = `admin-mfa:${user.email}:${ip}`
  const rateCheck = await checkLoginRateLimit(rateLimitKey)
  if (!rateCheck.allowed) return res.status(429).json({ message: 'Too many incorrect authenticator codes. Try again later.' })
  const mfaSecret = decryptMfaSecret(account.mfaSecret)
  if (!verifySync({ token: code, secret: mfaSecret })) {
    await recordFailedLogin(rateLimitKey)
    await writeSuperadminAudit(req, user, 'SUPERADMIN_MFA_LOGIN_FAILED', 'USER', user.id, 'A super-admin authenticator code was rejected.')
    return res.status(401).json({ message: 'That authenticator code is invalid. Try again.' })
  }
  await clearLoginAttempts(rateLimitKey)
  if (!account.mfaSecret.startsWith('enc:v1:')) await prisma.user.update({ where: { id: user.id }, data: { mfaSecret: encryptMfaSecret(mfaSecret) } })
  await markSessionMfaVerified(token)
  await writeSuperadminAudit(req, user, 'SUPERADMIN_MFA_LOGIN_VERIFIED', 'USER', user.id, 'Super-admin sign-in completed with authenticator verification.')
  res.json({ verified: true })
})

app.post('/api/auth/logout', async (req, res) => {
  const token = readTokenFromRequest(req)

  if (token) {
    const tokenHash = hashToken(token)
    await prisma.session.deleteMany({ where: { token: tokenHash } }).catch(() => undefined)
  }

  clearSessionCookie(res)
  res.json({ success: true })
})

app.get('/api/auth/me', async (req, res) => {
  const token = readTokenFromRequest(req)
  if (!token) {
    return res.status(401).json({ message: 'Unauthorized' })
  }

  const user = await loadUserFromToken(token)
  if (!user) {
    return res.status(401).json({ message: 'Unauthorized' })
  }

  if (user.role !== 'SUPERADMIN') {
    const workspace = await getWorkspaceSuspension(user.id)
    if (workspace && workspace.status !== 'ACTIVE') return res.status(403).json(workspaceAccessError(workspace.status, workspace.suspensionReason))
  }

  if (user.role === 'SUPERADMIN' && !(await hasVerifiedSuperadminSession(token, user.id))) {
    const account = await prisma.user.findUnique({ where: { id: user.id }, select: { mfaEnabled: true } })
    return res.json({ user, mfaRequired: Boolean(account?.mfaEnabled), mfaSetupRequired: false })
  }

  // A superadmin who is looking inside a workspace keeps their platform role, but the UI
  // needs to know which business is open so it can render the workspace and offer a way back.
  // Only a workspace explicitly pinned through /api/superadmin/act-as counts — a superadmin
  // who happens to own a business must still land on the admin dashboard.
  if (user.role === 'SUPERADMIN') {
    const pinned = await prisma.user.findUnique({ where: { id: user.id }, select: { activeOrganisationId: true } })
    const actingOrganisation = pinned?.activeOrganisationId
      ? await prisma.organisation.findUnique({ where: { id: pinned.activeOrganisationId }, select: { id: true, name: true, status: true } })
      : null
    if (actingOrganisation) {
      return res.json({ user: { ...user, teamRole: 'OWNER' }, actingOrganisation })
    }
  }

  res.json({ user })
})

app.get('/api/auth/memberships', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const memberships = await prisma.organisationMembership.findMany({
    where: { userId: user.id },
    include: {
      organisation: {
        select: { id: true, name: true, businessType: true, logoUrl: true, status: true },
      },
    },
    orderBy: [{ role: 'desc' }, { joinedAt: 'asc' }],
  })
  res.json(memberships.map((m) => ({
    organisationId: m.organisationId,
    role: m.role,
    joinedAt: m.joinedAt,
    organisation: m.organisation,
  })))
})

app.post('/api/auth/switch-org', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = String(req.body?.organisationId ?? '').trim()
  if (!organisationId) return res.status(400).json({ message: 'organisationId is required.' })
  const membership = await prisma.organisationMembership.findUnique({
    where: { userId_organisationId: { userId: user.id, organisationId } },
  })
  if (!membership) return res.status(403).json({ message: 'You are not a member of this organisation.' })
  await prisma.user.update({ where: { id: user.id }, data: { activeOrganisationId: organisationId } })
  res.json({ ok: true, organisationId })
})

// A superadmin is not a member of any workspace, so /api/auth/switch-org cannot be used to
// look inside one. These two endpoints let a superadmin pin a workspace as the active
// organisation for support work, and step back out to the platform dashboard afterwards.
app.get('/api/superadmin/act-as', requireSuperadmin, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const pinned = await prisma.user.findUnique({ where: { id: user.id }, select: { activeOrganisationId: true } })
  if (!pinned?.activeOrganisationId) return res.json({ organisation: null })
  const organisation = await prisma.organisation.findUnique({
    where: { id: pinned.activeOrganisationId },
    select: { id: true, name: true, status: true },
  })
  if (!organisation) return res.json({ organisation: null })
  res.json({ organisation })
})

app.post('/api/superadmin/act-as', requireSuperadmin, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = String(req.body?.organisationId ?? '').trim()
  const reason = String(req.body?.reason ?? '').trim().slice(0, 500)
  if (!organisationId) return res.status(400).json({ message: 'organisationId is required.' })

  const organisation = await prisma.organisation.findUnique({
    where: { id: organisationId },
    select: { id: true, name: true, status: true },
  })
  if (!organisation) return res.status(404).json({ message: 'Workspace not found.' })

  await prisma.$transaction(async (transaction) => {
    await transaction.user.update({ where: { id: user.id }, data: { activeOrganisationId: organisation.id } })
    await writeSuperadminAudit(req, user, 'WORKSPACE_ACT_AS_STARTED', 'WORKSPACE', organisation.id, `Opened ${organisation.name ?? organisation.id} to troubleshoot it as the business.`, { reason: reason || null, requestedAt: new Date().toISOString() }, transaction)
  })

  res.json({ ok: true, organisation })
})

app.delete('/api/superadmin/act-as', requireSuperadmin, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const pinned = await prisma.user.findUnique({ where: { id: user.id }, select: { activeOrganisationId: true } })
  const previous = pinned?.activeOrganisationId
    ? await prisma.organisation.findUnique({ where: { id: pinned.activeOrganisationId }, select: { id: true, name: true } })
    : null

  await prisma.$transaction(async (transaction) => {
    await transaction.user.update({ where: { id: user.id }, data: { activeOrganisationId: null } })
    await writeSuperadminAudit(req, user, 'WORKSPACE_ACT_AS_ENDED', 'WORKSPACE', previous?.id ?? null, previous ? `Returned to the platform dashboard from ${previous.name ?? previous.id}.` : 'Returned to the platform dashboard.', { organisationId: previous?.id ?? null }, transaction)
  })

  res.json({ ok: true })
})

function addOneMonth(from: Date) {
  const result = new Date(from)
  const day = result.getDate()
  result.setDate(1)
  result.setMonth(result.getMonth() + 1)
  const lastDay = new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate()
  result.setDate(Math.min(day, lastDay))
  return result
}

/**
 * Reopen a workspace that billing, not policy, put on hold.
 *
 * A confirmed payment means the customer is current again, so a suspension or an
 * archive that happened for non-payment should not survive it. A workspace held
 * for any other reason (policy review, abuse, manual hold) stays closed until a
 * super-admin clears it, and a PENDING workspace still needs approval.
 */
async function reopenWorkspaceAfterPayment(
  tx: PrismaTypes.TransactionClient,
  organisationId: string,
  source: 'PAYMENT' | 'SUPERADMIN',
): Promise<{ reopenedFrom: 'SUSPENDED' | 'ARCHIVED' | null }> {
  const organisation = await tx.organisation.findUnique({
    where: { id: organisationId },
    select: { status: true, suspensionCode: true, statusBeforeArchive: true },
  })
  if (!organisation) return { reopenedFrom: null }
  const billingHold = organisation.suspensionCode === 'BILLING'
  if (organisation.status === 'SUSPENDED' && billingHold) {
    await tx.organisation.update({
      where: { id: organisationId },
      data: {
        status: 'ACTIVE',
        suspensionCode: null,
        restoredAt: new Date(),
        restoredByEmail: source === 'PAYMENT' ? 'billing@system' : null,
      },
    })
    return { reopenedFrom: 'SUSPENDED' }
  }
  // Archiving clears statusBeforeArchive only through unarchive, so a BILLING
  // marker there is the same signal as suspensionCode.
  if (organisation.status === 'ARCHIVED' && organisation.statusBeforeArchive === 'SUSPENDED' && billingHold) {
    await tx.organisation.update({
      where: { id: organisationId },
      data: { status: 'ACTIVE', statusBeforeArchive: null, suspensionCode: null, unarchivedAt: new Date(), unarchivedByEmail: source === 'PAYMENT' ? 'billing@system' : null },
    })
    return { reopenedFrom: 'ARCHIVED' }
  }
  return { reopenedFrom: null }
}

async function activateSubscriptionFromPayment(paymentId: string, providerStatus: string, description: string | null) {
  return prisma.$transaction(async (tx) => {
    const payment = await tx.billingPayment.findUnique({ where: { id: paymentId } })
    if (!payment) return null
    if (payment.status !== 'PENDING') return payment

    const normalizedStatus = providerStatus.trim().toUpperCase()
    if (normalizedStatus === 'FAILED' || normalizedStatus === 'CANCELLED') {
      return tx.billingPayment.update({ where: { id: payment.id }, data: { status: 'FAILED', statusDescription: description || 'The payment was not completed.' } })
    }
    if (normalizedStatus !== 'SUCCESS') {
      return tx.billingPayment.update({ where: { id: payment.id }, data: { statusDescription: description || 'Waiting for payment confirmation.' } })
    }

    const now = new Date()
    const subscription = await tx.subscription.findUnique({ where: { organisationId: payment.organisationId } })
    if (!subscription) return tx.billingPayment.update({ where: { id: payment.id }, data: { status: 'FAILED', statusDescription: 'The workspace subscription record is missing.' } })
    const startFrom = [now, subscription.currentPeriodEndsAt, subscription.trialEndsAt].filter((date): date is Date => Boolean(date)).reduce((latest, date) => date > latest ? date : latest, now)
    const periodEndsAt = addOneMonth(startFrom)
    const updated = await tx.billingPayment.update({
      where: { id: payment.id },
      data: { status: 'PAID', statusDescription: description || 'Payment confirmed by NCBA.', paidAt: now, periodEndsAt },
    })
    await tx.subscription.update({
      where: { organisationId: payment.organisationId },
      data: { plan: payment.plan, status: 'ACTIVE', simulated: false, currentPeriodEndsAt: periodEndsAt },
    })
    await reopenWorkspaceAfterPayment(tx, payment.organisationId, 'PAYMENT')
    return updated
  })
}

async function applySupplierBillingPayment(paymentId: string, providerStatus: string, description: string | null) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "SupplierBillingPayment" WHERE "id" = ${paymentId} FOR UPDATE`
    const payment = await tx.supplierBillingPayment.findUnique({ where: { id: paymentId } })
    if (!payment || payment.status !== 'PENDING') return payment

    const normalizedStatus = providerStatus.trim().toUpperCase()
    if (normalizedStatus === 'FAILED' || normalizedStatus === 'CANCELLED') {
      return tx.supplierBillingPayment.update({
        where: { id: payment.id },
        data: { status: 'FAILED', statusDescription: description || 'The payment was not completed.' },
      })
    }
    if (normalizedStatus !== 'SUCCESS') {
      return tx.supplierBillingPayment.update({
        where: { id: payment.id },
        data: { statusDescription: description || 'Waiting for payment confirmation.' },
      })
    }

    await tx.$queryRaw`SELECT "id" FROM "Organisation" WHERE "id" = ${payment.organisationId} FOR UPDATE`
    const now = new Date()
    if (payment.plan === 'CREDIT_PACK') {
      const pack = payment.leadCreditPackId
        ? await tx.leadCreditPack.findUnique({ where: { id: payment.leadCreditPackId } })
        : null
      if (!pack) {
        return tx.supplierBillingPayment.update({
          where: { id: payment.id },
          data: { status: 'FAILED', statusDescription: 'The purchased credit pack is no longer available.' },
        })
      }
      const credit = await tx.leadCredit.upsert({
        where: { organisationId: payment.organisationId },
        create: { organisationId: payment.organisationId, balance: pack.credits },
        update: { balance: { increment: pack.credits } },
      })
      await tx.leadCreditTransaction.create({
        data: {
          organisationId: payment.organisationId,
          leadCreditId: credit.id,
          type: 'PURCHASE',
          amount: pack.credits,
          description: `Purchased ${pack.credits} lead credits.`,
          billingRef: payment.idempotencyKey,
        },
      })
      return tx.supplierBillingPayment.update({
        where: { id: payment.id },
        data: { status: 'COMPLETED', statusDescription: description || 'Payment confirmed by NCBA.', paidAt: now },
      })
    }

    const plan = payment.plan as SupplierPlanName
    if (plan !== 'PRO' && plan !== 'ENTERPRISE') {
      return tx.supplierBillingPayment.update({
        where: { id: payment.id },
        data: { status: 'FAILED', statusDescription: 'The supplier plan in this payment is invalid.' },
      })
    }
    const periodEndsAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)
    await tx.supplierSubscription.update({
      where: { organisationId: payment.organisationId },
      data: {
        plan,
        status: 'ACTIVE',
        billingInterval: 'MONTHLY',
        currentPeriodStart: now,
        currentPeriodEnd: periodEndsAt,
      },
    })
    return tx.supplierBillingPayment.update({
      where: { id: payment.id },
      data: { status: 'COMPLETED', statusDescription: description || 'Payment confirmed by NCBA.', paidAt: now, periodEndsAt },
    })
  })
}

/**
 * Finish Flow A (platform revenue) payments that were abandoned mid-flight.
 *
 * Subscription and supplier payments are confirmed by polling, and the poll only
 * runs while the customer keeps the tab open. If they pay the M-Pesa prompt and
 * then close the browser, the money is taken but the payment stays PENDING — and
 * after fifteen minutes a later request expires it. The customer has paid for a
 * plan they do not have.
 *
 * This sweep closes that window by asking NCBA directly. Two rules make it safe:
 *
 *  - Only rows with a transactionId are queried. A row without one never reached
 *    NCBA, so there is nothing to ask about and it stays on the normal expiry path.
 *  - Both ledgers are re-read through the same activation function the poll uses,
 *    which returns immediately unless the row is still PENDING. A sweep racing a
 *    poll therefore cannot activate the same payment twice.
 *
 * A failed or timed-out query is not a failed payment. Unreachable NCBA leaves the
 * row alone; only an explicit FAILED or CANCELLED from the provider moves it.
 */
async function reconcilePendingBillingPayments() {
  const now = Date.now()
  // A payment can only be confirmed once NCBA has had time to process it.
  const confirmAfter = new Date(now - 30 * 1000)
  // Old rows are left to the expiry path rather than resurrected as paid.
  const ignoreBefore = new Date(now - 24 * 60 * 60 * 1000)
  const where = {
    status: 'PENDING',
    transactionId: { not: null },
    updatedAt: { lte: confirmAfter, gte: ignoreBefore },
  } as const
  const select = { id: true, transactionId: true } as const

  const [platformPayments, supplierPayments] = await Promise.all([
    prisma.billingPayment.findMany({ where, select, orderBy: { updatedAt: 'asc' }, take: 50 }),
    prisma.supplierBillingPayment.findMany({ where, select, orderBy: { updatedAt: 'asc' }, take: 50 }),
  ])
  if (platformPayments.length === 0 && supplierPayments.length === 0) {
    return { checked: 0, completed: 0, failed: 0, unreachable: 0 }
  }

  await hydratePlatformNcbaConfig()
  if (!ncbaStkConfigured()) return { checked: 0, completed: 0, failed: 0, unreachable: 0 }

  let checked = 0
  let completed = 0
  let failed = 0
  let unreachable = 0

  const settle = async (
    payment: { id: string; transactionId: string | null },
    activate: (id: string, status: string, description: string | null) => Promise<{ status: string } | null>,
    label: string,
  ) => {
    if (!payment.transactionId) return
    checked += 1
    let result: { status?: string; description?: string }
    try {
      result = await queryNcbaStkPush(payment.transactionId)
    } catch (error) {
      // NCBA being unreachable says nothing about the payment. Leave it pending.
      unreachable += 1
      console.error(`[billing] ${label} reconciliation could not reach NCBA for ${payment.id}:`, error instanceof Error ? error.message : 'unknown error')
      return
    }
    const providerStatus = String(result.status ?? 'PENDING')
    const before = providerStatus.trim().toUpperCase()
    const updated = await activate(payment.id, providerStatus, result.description ?? null)
    const after = updated?.status ?? 'PENDING'
    if (before === 'SUCCESS' && after === 'PAID') {
      completed += 1
      console.log(`[billing] ${label} payment ${payment.id} completed by reconciliation sweep`)
    } else if ((before === 'FAILED' || before === 'CANCELLED') && after === 'FAILED') {
      failed += 1
    }
  }

  for (const payment of platformPayments) {
    await settle(payment, activateSubscriptionFromPayment, 'subscription')
  }
  for (const payment of supplierPayments) {
    await settle(payment, applySupplierBillingPayment, 'supplier')
  }

  return { checked, completed, failed, unreachable }
}

app.get('/api/billing/status', requireAuth, async (req, res) => {
  await hydratePlatformNcbaConfig()
  const user = (req as Request & { user?: { id: string } }).user
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace before managing billing.' })
  const [subscription, latestPayment] = await Promise.all([
    refreshSubscriptionState(organisationId),
    prisma.billingPayment.findFirst({ where: { organisationId }, orderBy: { createdAt: 'desc' }, select: { id: true, plan: true, amount: true, currency: true, phone: true, status: true, statusDescription: true, createdAt: true } }),
  ])
  const plans = await platformPlanPrices()
  const state = subscription?.status ?? 'NO_SUBSCRIPTION'
  const quotesThisMonth = await countQuotesThisMonth(organisationId)
  const trialUsage = state === 'TRIALING'
    ? { quotes: subscription?.trialQuotesUsed ?? 0, invoices: subscription?.trialInvoicesUsed ?? 0 }
    : null
  return res.json({
    plan: subscription?.plan ?? 'STARTER', status: state, trialEndsAt: subscription?.trialEndsAt ?? null,
    currentPeriodEndsAt: subscription?.currentPeriodEndsAt ?? null,
    locked: Boolean(subscription && state !== 'TRIALING' && state !== 'ACTIVE'),
    providerConfigured: ncbaStkConfigured(), pricesConfigured: plans.some((item) => item.amount !== null),
    plans,
    entitlements: entitlementsFor(subscription?.plan, subscription?.status),
    usage: { quotesThisMonth, monthStartedAt: startOfMonthEAT().toISOString() },
    trialLimits: state === 'TRIALING' ? TRIAL_LIMITS : null,
    trialUsage,
    latestPayment: latestPayment ? { ...latestPayment, amount: Number(latestPayment.amount), phone: `${latestPayment.phone.slice(0, 5)}••••${latestPayment.phone.slice(-2)}` } : null,
  })
})

app.post('/api/billing/stk', requireTeamRole('OWNER'), async (req, res) => {
  await hydratePlatformNcbaConfig()
  const user = (req as Request & { user?: { id: string } }).user
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace before paying.' })
  const plan = String(req.body?.plan ?? '').toUpperCase()
  const amount = await platformPlanPrice(plan)
  const phone = normalizeKenyanPhone(req.body?.phone)
  const idempotencyKey = String(req.header('Idempotency-Key') ?? '').trim()
  if (!['STARTER', 'GROWTH', 'TEAM'].includes(plan) || amount === null) return res.status(400).json({ message: 'That plan is not configured for billing.' })
  if (!phone) return res.status(400).json({ message: 'Enter a valid Kenyan Safaricom number, for example 0712345678.' })
  if (!/^[\w:-]{12,120}$/.test(idempotencyKey)) return res.status(400).json({ message: 'Refresh the payment form and try again.' })
  if (!ncbaStkConfigured()) return res.status(503).json({ message: 'NCBA STK credentials and merchant Till details are not configured yet.' })

  const repeated = await prisma.billingPayment.findUnique({ where: { idempotencyKey } })
  if (repeated) {
    if (repeated.organisationId !== organisationId) return res.status(409).json({ message: 'This payment request has already been used.' })
    return res.json({ payment: { id: repeated.id, plan: repeated.plan, amount: Number(repeated.amount), currency: repeated.currency, status: repeated.status, statusDescription: repeated.statusDescription } })
  }
  await prisma.billingPayment.updateMany({ where: { organisationId, status: 'PENDING', createdAt: { lte: new Date(Date.now() - 15 * 60 * 1000) } }, data: { status: 'EXPIRED', statusDescription: 'Payment request expired. Start a new request to try again.' } })
  const openPayment = await prisma.billingPayment.findFirst({ where: { organisationId, status: 'PENDING', createdAt: { gt: new Date(Date.now() - 15 * 60 * 1000) } }, orderBy: { createdAt: 'desc' } })
  if (openPayment) return res.status(409).json({ message: 'A payment request is already waiting. Confirm it or wait for it to expire before retrying.' })

  let payment: Awaited<ReturnType<typeof prisma.billingPayment.create>>
  try {
    payment = await prisma.billingPayment.create({ data: { organisationId, plan, amount, currency: 'KES', phone, idempotencyKey, status: 'PENDING', statusDescription: 'Starting secure payment request.' } })
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') return res.status(409).json({ message: 'A payment request is already waiting. Confirm it or wait for it to expire before retrying.' })
    throw error
  }
  try {
    const provider = await initiateNcbaStkPush({ telephone: phone, amount })
    const updated = await prisma.billingPayment.update({ where: { id: payment.id }, data: { transactionId: provider.TransactionID, providerReference: provider.ReferenceID, statusDescription: provider.StatusDescription || 'Approve the M-Pesa prompt on your phone.' } })
    return res.status(201).json({ payment: { id: updated.id, plan: updated.plan, amount: Number(updated.amount), currency: updated.currency, status: updated.status, statusDescription: updated.statusDescription } })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'NCBA could not start this payment.'
    await prisma.billingPayment.update({ where: { id: payment.id }, data: { status: 'FAILED', statusDescription: message } })
    return res.status(502).json({ message })
  }
})

app.get('/api/billing/payments/:id', requireAuth, async (req, res) => {
  await hydratePlatformNcbaConfig()
  const user = (req as Request & { user?: { id: string } }).user
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(404).json({ message: 'Payment was not found.' })
  let payment = await prisma.billingPayment.findFirst({ where: { id: String(req.params.id), organisationId } })
  if (!payment) return res.status(404).json({ message: 'Payment was not found.' })
  if (payment.status === 'PENDING' && payment.transactionId && Date.now() - payment.updatedAt.getTime() >= 5_000) {
    try {
      const result = await queryNcbaStkPush(payment.transactionId)
      payment = await activateSubscriptionFromPayment(payment.id, String(result.status ?? 'PENDING'), String(result.description ?? '')) ?? payment
    } catch {
      // Keep the payment pending when NCBA is temporarily unavailable; the customer can check again.
    }
  }
  return res.json({ payment: { id: payment.id, plan: payment.plan, amount: Number(payment.amount), currency: payment.currency, status: payment.status, statusDescription: payment.statusDescription, paidAt: payment.paidAt, periodEndsAt: payment.periodEndsAt } })
})

// Public plan catalogue for the marketing and signup pages. Prices come from the admin price table
// (or the environment) and limits from plans.ts, so the website cannot drift from what the app enforces.
app.get('/api/public/industry-types', publicRateLimit, async (_req, res) => {
  const packs = await prisma.industryPack.findMany({ where: { active: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], select: { slug: true, name: true } })
  res.json({ types: packs })
})

// The website's industry tiles and /industries pages. The list is the live set of
// active packs (so the admin controls it); scope-marketing.ts only adds the words.
app.get('/api/public/scopes', publicRateLimit, async (_req, res) => {
  const packs = await prisma.industryPack.findMany({ where: { active: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], select: { slug: true, name: true } })
  res.set('Cache-Control', 'public, max-age=300')
  res.json({ scopes: publicScopeCatalogue(packs), legacySlugs: LEGACY_INDUSTRY_SLUGS })
})

app.get('/api/public/plans', publicRateLimit, async (_req, res) => {
  const prices = await platformPlanPrices()
  res.json({
    trialLimits: TRIAL_LIMITS,
    plans: prices.map((price) => ({
      plan: price.plan,
      amount: price.amount,
      currency: price.currency,
      entitlements: PLAN_ENTITLEMENTS[price.plan as keyof typeof PLAN_ENTITLEMENTS],
    })),
  })
})

// ---- Public marketplace endpoints ----

app.get('/api/public/marketplace/suppliers', publicRateLimit, async (req, res) => {
  const category = req.query?.category ? String(req.query.category).trim() : undefined
  const location = req.query?.location ? String(req.query.location).trim() : undefined
  const country = req.query?.country ? String(req.query.country).trim() : undefined
  const page = Math.max(Number(req.query?.page ?? 1), 1)
  const limit = Math.min(Math.max(Number(req.query?.limit ?? 20), 1), 50)
  const offset = (page - 1) * limit

  const where: PrismaTypes.MarketplaceProfileWhereInput = {
    verificationStatus: 'VERIFIED',
    role: { in: ['SUPPLIER', 'BOTH'] },
  }
  if (category) {
    where.serviceCategories = { array_contains: category }
  }
  if (location) {
    where.coverageAreas = { array_contains: location }
  }
  if (country) {
    where.organisation = { country }
  }

  const [profiles, total] = await Promise.all([
    prisma.marketplaceProfile.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: offset,
      take: limit,
      select: {
        id: true,
        organisationId: true,
        role: true,
        displayName: true,
        description: true,
        serviceCategories: true,
        coverageAreas: true,
        website: true,
        logoUrl: true,
        verifiedAt: true,
        pilotCohort: true,
        organisation: {
          select: {
            name: true,
            logoUrl: true,
            businessType: true,
            country: true,
          },
        },
      },
    }),
    prisma.marketplaceProfile.count({ where }),
  ])

  const suppliers = profiles.map((p) => ({
    orgId: p.organisationId,
    displayName: p.displayName,
    role: p.role,
    description: p.description,
    serviceCategories: p.serviceCategories,
    coverageAreas: p.coverageAreas,
    website: p.website,
    logoUrl: p.logoUrl ?? p.organisation.logoUrl,
    businessType: p.organisation.businessType,
    country: p.organisation.country,
    name: p.organisation.name,
    verifiedAt: p.verifiedAt,
    pilotCohort: p.pilotCohort,
  }))

  res.json({ suppliers, total, page, pages: Math.ceil(total / limit) })
})

// Public list of open RFQs. This is a buyer-directory view: suppliers can see
// what work is being solicited without seeing the buyer's contact details.
app.get('/api/public/marketplace/rfqs', publicRateLimit, async (req, res) => {
  const category = req.query?.category ? String(req.query.category).trim() : undefined
  const location = req.query?.location ? String(req.query.location).trim() : undefined
  const page = Math.max(Number(req.query?.page ?? 1), 1)
  const limit = Math.min(Math.max(Number(req.query?.limit ?? 20), 1), 50)

  const where: PrismaTypes.RFQWhereInput = {
    status: 'OPEN',
    ...(category ? { category: { equals: category, mode: 'insensitive' } } : {}),
    ...(location ? { location: { contains: location, mode: 'insensitive' } } : {}),
  }

  const [rows, totalCount] = await Promise.all([
    prisma.rFQ.findMany({
      where,
      orderBy: [{ deadline: 'asc' }, { createdAt: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true,
        title: true,
        description: true,
        category: true,
        location: true,
        currency: true,
        budgetAmount: true,
        budgetVisible: true,
        deadline: true,
        createdAt: true,
        organisation: { select: { name: true } },
        _count: { select: { lineItems: true, invitations: true } },
      },
    }),
    prisma.rFQ.count({ where }),
  ])

  const rfqs = rows.map((rfq) => ({
    id: rfq.id,
    title: rfq.title,
    description: rfq.description,
    category: rfq.category,
    location: rfq.location,
    currency: rfq.currency,
    budgetAmount: rfq.budgetVisible && rfq.budgetAmount !== null ? Number(rfq.budgetAmount) : null,
    budgetVisible: rfq.budgetVisible,
    deadline: rfq.deadline,
    createdAt: rfq.createdAt,
    buyerName: rfq.organisation.name,
    lineItemCount: rfq._count.lineItems,
    invitationCount: rfq._count.invitations,
  }))

  res.json({ rfqs, totalCount, page, limit, hasMore: page * limit < totalCount })
})

app.get('/api/public/marketplace/suppliers/:orgId', publicRateLimit, async (req, res) => {
  const orgId = String(req.params.orgId ?? '').trim()
  if (!orgId) return res.status(400).json({ message: 'orgId is required.' })

  const profile = await prisma.marketplaceProfile.findFirst({
    where: { organisationId: orgId, role: { in: ['SUPPLIER', 'BOTH'] }, verificationStatus: 'VERIFIED' },
    select: {
      organisationId: true,
      role: true,
      displayName: true,
      description: true,
      serviceCategories: true,
      coverageAreas: true,
      website: true,
      logoUrl: true,
      verifiedAt: true,
      pilotCohort: true,
      organisation: {
        select: {
          name: true,
          logoUrl: true,
          businessType: true,
          country: true,
        },
      },
    },
  })

  if (!profile) return res.status(404).json({ message: 'Supplier not found.' })

  const serviceItems = await prisma.serviceItem.findMany({
    where: { organisationId: orgId, active: true, marketplaceListed: true },
    select: {
      name: true,
      category: true,
      unit: true,
      defaultPrice: true,
      description: true,
      imageUrl: true,
      gradeLevel: true,
      publisher: true,
    },
    orderBy: [{ category: 'asc' }, { name: 'asc' }],
  })

  res.json({
    orgId: profile.organisationId,
    displayName: profile.displayName,
    role: profile.role,
    businessType: profile.organisation.businessType,
    country: profile.organisation.country,
    logoUrl: profile.logoUrl ?? profile.organisation.logoUrl,
    name: profile.organisation.name,
    description: profile.description,
    serviceCategories: profile.serviceCategories,
    coverageAreas: profile.coverageAreas,
    verifiedAt: profile.verifiedAt,
    website: profile.website,
    pilotCohort: profile.pilotCohort,
    items: serviceItems.map((item) => ({
      name: item.name,
      category: item.category,
      unit: item.unit,
      defaultPrice: item.defaultPrice,
      description: item.description,
      imageUrl: item.imageUrl,
      gradeLevel: item.gradeLevel,
      publisher: item.publisher,
    })),
  })
})

// ---- Public marketplace search ----
// Type-ahead across verified suppliers, live industry packs, and their products.
// Bounded on every axis: query capped at 80 chars, at most 120 profiles and 2000
// catalogue rows read, and a hard cap of 10 results returned. Prisma parameterises
// every value, so the query string is never interpolated into SQL.

const MARKETPLACE_SEARCH_LIMITS = { suppliers: 4, categories: 3, products: 3, total: 10, profiles: 120, items: 2000 }

function marketplaceSearchQuery(raw: unknown): string {
  return String(raw ?? '').trim().toLowerCase().slice(0, 80)
}

app.get('/api/public/marketplace/search', publicRateLimit, async (req, res) => {
  const q = marketplaceSearchQuery(req.query?.q)
  res.set('Cache-Control', 'public, max-age=30')
  if (q.length < 2) return res.json({ query: q, suppliers: [], categories: [], products: [] })

  // Each group is searched independently. Gating products behind a supplier match
  // meant "banner printing" returned no products at all, because no supplier's name
  // contains that phrase — which is exactly the query a buyer types.
  const supplierMatch: PrismaTypes.MarketplaceProfileWhereInput = {
    verificationStatus: 'VERIFIED',
    role: { in: ['SUPPLIER', 'BOTH'] },
    OR: [
      { displayName: { contains: q, mode: 'insensitive' } },
      { description: { contains: q, mode: 'insensitive' } },
      { serviceCategories: { array_contains: [q] } },
      { coverageAreas: { array_contains: [q] } },
      { organisation: { businessType: { contains: q, mode: 'insensitive' } } },
    ],
  }

  const [matchedProfiles, allPacks] = await Promise.all([
    prisma.marketplaceProfile.findMany({
      where: supplierMatch,
      orderBy: [{ verifiedAt: 'desc' }, { displayName: 'asc' }],
      take: MARKETPLACE_SEARCH_LIMITS.profiles,
      select: {
        organisationId: true,
        displayName: true,
        description: true,
        serviceCategories: true,
        coverageAreas: true,
        logoUrl: true,
        organisation: { select: { businessType: true, country: true, logoUrl: true } },
      },
    }),
    prisma.industryPack.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select: { slug: true, name: true, matchKeywords: true },
    }),
  ])

  // Categories come from the same scoring matcher the setup form uses, so the
  // search cannot disagree with the pack a workspace actually gets.
  const categoryMatches = suggestIndustryPacks(q, allPacks, MARKETPLACE_SEARCH_LIMITS.categories)
    .filter((entry) => entry.score >= 40)

  // Products are matched directly, then their verified suppliers are folded into the
  // supplier list so a product hit always shows who sells it.
  const productRows = await prisma.serviceItem.findMany({
    where: {
      active: true,
      marketplaceListed: true,
      organisation: {
        marketplaceProfile: { is: { verificationStatus: 'VERIFIED', role: { in: ['SUPPLIER', 'BOTH'] } } },
      },
      OR: [
        { name: { contains: q, mode: 'insensitive' } },
        { category: { contains: q, mode: 'insensitive' } },
        { description: { contains: q, mode: 'insensitive' } },
        { sku: { contains: q, mode: 'insensitive' } },
        { isbn: { contains: q, mode: 'insensitive' } },
      ],
    },
    orderBy: [{ name: 'asc' }],
    take: MARKETPLACE_SEARCH_LIMITS.items,
    select: { id: true, organisationId: true, name: true, category: true, defaultPrice: true },
  })

  const seen = new Set(matchedProfiles.map((profile) => profile.organisationId))
  const missingSupplierIds = [...new Set(productRows.map((row) => row.organisationId))].filter((id) => !seen.has(id))
  const productSuppliers = missingSupplierIds.length
    ? await prisma.marketplaceProfile.findMany({
        where: { organisationId: { in: missingSupplierIds }, verificationStatus: 'VERIFIED' },
        select: {
          organisationId: true, displayName: true, description: true, serviceCategories: true, coverageAreas: true, logoUrl: true,
          organisation: { select: { businessType: true, country: true, logoUrl: true } },
        },
      })
    : []

  const profiles = [...matchedProfiles, ...productSuppliers]
  const supplierNameById = new Map(profiles.map((profile) => [profile.organisationId, profile.displayName]))
  const mapSupplier = (profile: (typeof profiles)[number]) => ({
    orgId: profile.organisationId,
    displayName: profile.displayName,
    description: profile.description,
    categories: marketplaceStringArray(profile.serviceCategories),
    businessType: profile.organisation.businessType,
    country: profile.organisation.country,
    logoUrl: profile.logoUrl ?? profile.organisation.logoUrl,
  })

  const categories = categoryMatches.map((entry) => ({ slug: entry.pack.slug, name: entry.pack.name }))

  const products = productRows.slice(0, MARKETPLACE_SEARCH_LIMITS.products).map((item) => ({
    id: item.id,
    supplierOrgId: item.organisationId,
    supplierName: supplierNameById.get(item.organisationId) ?? 'Verified supplier',
    name: item.name,
    category: item.category,
    defaultPrice: item.defaultPrice === null ? null : Number(item.defaultPrice),
  }))

  // Everything is capped at 10 in total. Spare slots after categories and products
  // go to further suppliers rather than being left empty.
  const suppliers = profiles.slice(0, MARKETPLACE_SEARCH_LIMITS.suppliers).map(mapSupplier)
  const remaining = Math.max(MARKETPLACE_SEARCH_LIMITS.total - suppliers.length - categories.length - products.length, 0)
  const extraSuppliers = remaining > 0
    ? profiles.slice(MARKETPLACE_SEARCH_LIMITS.suppliers, MARKETPLACE_SEARCH_LIMITS.suppliers + remaining).map(mapSupplier)
    : []

  res.json({ query: q, suppliers: [...suppliers, ...extraSuppliers].slice(0, MARKETPLACE_SEARCH_LIMITS.total), categories, products })
})

// Full results page search: same matching as the type-ahead, but grouped and paginated.
app.get('/api/public/marketplace/search-results', publicRateLimit, async (req, res) => {
  const q = marketplaceSearchQuery(req.query?.q)
  const group = String(req.query?.group ?? 'suppliers')
  const page = Math.max(Number(req.query?.page ?? 1), 1)
  const limit = Math.min(Math.max(Number(req.query?.limit ?? 20), 1), 50)
  if (q.length < 2) return res.json({ query: q, group, results: [], total: 0, page, pages: 0 })

  if (group === 'categories') {
    const packs = await prisma.industryPack.findMany({ where: { active: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], select: { slug: true, name: true, matchKeywords: true } })
    const matches = suggestIndustryPacks(q, packs, limit)
    return res.json({ query: q, group, results: matches.map((entry) => ({ slug: entry.pack.slug, name: entry.pack.name, score: entry.score })), total: matches.length, page: 1, pages: 1 })
  }

  const where: PrismaTypes.MarketplaceProfileWhereInput = {
    verificationStatus: 'VERIFIED',
    role: { in: ['SUPPLIER', 'BOTH'] },
    OR: [
      { displayName: { contains: q, mode: 'insensitive' } },
      { description: { contains: q, mode: 'insensitive' } },
      { serviceCategories: { array_contains: [q] } },
      { coverageAreas: { array_contains: [q] } },
      { organisation: { businessType: { contains: q, mode: 'insensitive' } } },
    ],
  }
  const [profiles, total] = await Promise.all([
    prisma.marketplaceProfile.findMany({
      where,
      orderBy: [{ verifiedAt: 'desc' }, { displayName: 'asc' }],
      skip: (page - 1) * limit,
      take: limit,
      select: {
        organisationId: true,
        displayName: true,
        description: true,
        serviceCategories: true,
        coverageAreas: true,
        logoUrl: true,
        organisation: { select: { businessType: true, country: true, logoUrl: true } },
      },
    }),
    prisma.marketplaceProfile.count({ where }),
  ])

  // A supplier who sells a matching product is a match for that product.
  //
  // The type-ahead already folds these in, so "banner" offers Signura Kenya
  // because she sells "Banner Printing". The results page only searched
  // profile fields, so it answered the same query with "no suppliers matched"
  // and the buyer lost the result they had just been shown. Both endpoints now
  // agree: a product hit always surfaces its supplier.
  const productSupplierIds = await prisma.serviceItem.findMany({
    where: {
      active: true,
      marketplaceListed: true,
      organisation: {
        marketplaceProfile: { is: { verificationStatus: 'VERIFIED', role: { in: ['SUPPLIER', 'BOTH'] } } },
      },
      OR: [
        { name: { contains: q, mode: 'insensitive' } },
        { category: { contains: q, mode: 'insensitive' } },
        { description: { contains: q, mode: 'insensitive' } },
        { sku: { contains: q, mode: 'insensitive' } },
        { isbn: { contains: q, mode: 'insensitive' } },
      ],
    },
    orderBy: [{ name: 'asc' }],
    take: MARKETPLACE_SEARCH_LIMITS.items,
    select: { organisationId: true },
    distinct: ['organisationId'],
  })
  const productSupplierIdList = productSupplierIds.map((row) => row.organisationId)

  // Only look up the suppliers the page still has room for, and only when the
  // profile search did not already return them.
  const alreadyListed = new Set(profiles.map((profile) => profile.organisationId))
  const extraSupplierIds = productSupplierIdList.filter((id) => !alreadyListed.has(id)).slice(0, limit)
  const extraSuppliers = extraSupplierIds.length
    ? await prisma.marketplaceProfile.findMany({
        where: { organisationId: { in: extraSupplierIds }, verificationStatus: 'VERIFIED' },
        orderBy: [{ verifiedAt: 'desc' }, { displayName: 'asc' }],
        select: {
          organisationId: true,
          displayName: true,
          description: true,
          serviceCategories: true,
          coverageAreas: true,
          logoUrl: true,
          organisation: { select: { businessType: true, country: true, logoUrl: true } },
        },
      })
    : []

  const combined = [...profiles, ...extraSuppliers]
  const combinedTotal = total + Math.max(productSupplierIdList.length - alreadyListed.size, 0)

  res.json({
    query: q,
    group,
    results: combined.map((profile) => ({
      orgId: profile.organisationId,
      displayName: profile.displayName,
      description: profile.description,
      categories: marketplaceStringArray(profile.serviceCategories),
      country: profile.organisation.country,
      businessType: profile.organisation.businessType,
      logoUrl: profile.logoUrl ?? profile.organisation.logoUrl,
    })),
    total: combinedTotal,
    page,
    pages: Math.ceil(combinedTotal / limit),
  })
})

app.post('/api/public/bookshop-enquiry', publicRateLimit, async (req, res) => {
  const parentName = String(req.body?.parentName ?? '').trim()
  const phone = String(req.body?.phone ?? '').trim()
  const schoolName = String(req.body?.schoolName ?? '').trim()
  const grade = String(req.body?.grade ?? '').trim()
  const location = String(req.body?.location ?? '').trim()
  const bookshopOrgId = String(req.body?.bookshopOrgId ?? '').trim()
  const instructions = req.body?.instructions ? String(req.body.instructions).trim() : undefined
  const parsedAttachment = req.body?.attachment ? parseMarketplaceAttachment(req.body.attachment) : null
  if (parsedAttachment && 'error' in parsedAttachment) return res.status(parsedAttachment.status).json({ message: parsedAttachment.error })
  const source = String(req.body?.source ?? 'DIRECT').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40) || 'DIRECT'

  const missing: string[] = []
  if (!parentName) missing.push('parentName')
  if (!phone) missing.push('phone')
  if (!location) missing.push('location')
  if (!bookshopOrgId) missing.push('bookshopOrgId')
  if (missing.length > 0) {
    return res.status(400).json({ message: `Missing required fields: ${missing.join(', ')}.` })
  }

  const profile = await prisma.marketplaceProfile.findFirst({
    where: { organisationId: bookshopOrgId, verificationStatus: 'VERIFIED', role: { in: ['SUPPLIER', 'BOTH'] } },
    select: { organisationId: true, organisation: { select: { ownerId: true } } },
  })
  if (!profile) return res.status(404).json({ message: 'Bookshop not found.' })

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000)
  const recentCount = await prisma.bookshopEnquiry.count({
    where: { phone, createdAt: { gte: since } },
  })
  if (recentCount >= 10) {
    return res.status(429).json({ message: 'Too many enquiries from this phone number. Please try again tomorrow.' })
  }

  const today = new Date()
  const yyyymmdd = `${today.getFullYear()}${String(today.getMonth() + 1).padStart(2, '0')}${String(today.getDate()).padStart(2, '0')}`
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'

  const makeReference = () => {
    let suffix = ''
    const bytes = randomBytes(4)
    for (let i = 0; i < 4; i++) {
      suffix += chars[bytes[i] % chars.length]
    }
    return `BQ-${yyyymmdd}-${suffix}`
  }

  let reference: string | null = null
  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = makeReference()
    const existing = await prisma.bookshopEnquiry.findUnique({ where: { reference: candidate }, select: { reference: true } })
    if (!existing) { reference = candidate; break }
  }
  if (!reference) {
    return res.status(500).json({ message: 'Could not generate a unique reference. Please try again.' })
  }
  const ownerUserId = profile.organisation.ownerId

  let attachmentStorageKey: string | null = null
  try {
    if (parsedAttachment && 'value' in parsedAttachment) attachmentStorageKey = await saveMarketplaceAttachmentFile(parsedAttachment.value)
    await prisma.$transaction(async (tx) => {
      const existingCustomer = await tx.customer.findFirst({ where: { organisationId: bookshopOrgId, phone }, select: { id: true, contactId: true } })
      const existingContact = await tx.contact.findFirst({ where: { organisationId: bookshopOrgId, phone, archivedAt: null }, select: { id: true } })
      if (!existingCustomer) {
        const customerCategory = await tx.contactCategory.findFirst({ where: { organisationId: bookshopOrgId, name: { equals: 'Customer', mode: 'insensitive' } }, select: { id: true } })
        await tx.customer.create({ data: { name: parentName, phone, organisation: { connect: { id: bookshopOrgId } }, owner: { connect: { id: ownerUserId } }, contact: existingContact ? { connect: { id: existingContact.id } } : { create: { organisation: { connect: { id: bookshopOrgId } }, name: parentName, company: schoolName, phone, source: 'BOOKSHOP_ENQUIRY', notes: instructions ?? null, ...(customerCategory ? { categories: { create: { categoryId: customerCategory.id } } } : {}) } } } })
      } else if (!existingCustomer.contactId) {
        const customerCategory = await tx.contactCategory.findFirst({ where: { organisationId: bookshopOrgId, name: { equals: 'Customer', mode: 'insensitive' } }, select: { id: true } })
        await tx.customer.update({ where: { id: existingCustomer.id }, data: { contact: existingContact ? { connect: { id: existingContact.id } } : { create: { organisation: { connect: { id: bookshopOrgId } }, name: parentName, company: schoolName, phone, source: 'BOOKSHOP_ENQUIRY', notes: instructions ?? null, ...(customerCategory ? { categories: { create: { categoryId: customerCategory.id } } } : {}) } } } })
      }
      await tx.bookshopEnquiry.create({ data: { bookshopOrgId, reference, parentName, phone, schoolName: schoolName || '', grade: grade || '', location, instructions: instructions ?? null, attachmentUrl: attachmentStorageKey, source: source.toUpperCase() } })
    })
  } catch {
    if (attachmentStorageKey) await unlink(join(marketplacePrivateUploadsDir, attachmentStorageKey)).catch(() => {})
    return res.status(500).json({ message: 'Could not save the booklist request and attachment.' })
  }

  await prisma.notification.create({
    data: {
      recipientUserId: ownerUserId,
      organisationId: bookshopOrgId,
      type: 'BOOKSHOP_ENQUIRY',
      title: 'New booklist request',
      body: schoolName ? `New booklist request from ${parentName} for ${schoolName}` : `New booklist request from ${parentName}`,
      sourceKey: `bookshop-enquiry:${reference}`,
    },
  })

  // Draft the quote in the background so it is waiting when the shop opens the
  // request. Deliberately not awaited: the parent must not wait on the model,
  // and a drafting failure must never fail the submission.
  const created = await prisma.bookshopEnquiry.findUnique({ where: { reference }, select: { id: true } })
  if (created) {
    void generateBookshopAiDraft(created.id, bookshopOrgId).catch(() => undefined)
  }

  // Push the new request to the shop's open tabs straight away.
  await createAndBroadcastNotification({
    recipientUserId: ownerUserId,
    organisationId: bookshopOrgId,
    type: 'BOOKSHOP_ENQUIRY',
    title: 'New booklist request',
    body: schoolName ? `New booklist request from ${parentName} for ${schoolName}` : `New booklist request from ${parentName}`,
    sourceKey: `bookshop-enquiry:${reference}`,
  })
  publishToOrganisation(bookshopOrgId, 'inbox-message', {
    channel: 'ENQUIRY',
    externalKey: `bookshop:${created?.id ?? reference}`,
    subject: schoolName || parentName,
    preview: 'New booklist request',
  })

  return res.status(201).json({
    reference,
    message: `Your request has been received. Reference: ${reference}. The bookshop will contact you within 24 hours.`,
  })
})

// Shared by the auto-kick after an enquiry lands and the manual regenerate
// button. Reserves a slot against the workspace's monthly AI allowance, drafts,
// and stores the result on the enquiry. Never throws: every failure is written
// to the row as a friendly message so the panel can show what happened.
async function generateBookshopAiDraft(enquiryId: string, organisationId: string) {
  const enquiry = await prisma.bookshopEnquiry.findFirst({
    where: { id: enquiryId, bookshopOrgId: organisationId },
    select: {
      id: true, reference: true, parentName: true, phone: true, schoolName: true, grade: true,
      location: true, instructions: true, attachmentUrl: true,
    },
  })
  if (!enquiry) return { ok: false as const, message: 'Request not found.' }

  const organisation = await prisma.organisation.findUnique({
    where: { id: organisationId },
    select: { name: true, businessType: true, currency: true, defaultTaxRate: true, ownerId: true },
  })
  if (!organisation) return { ok: false as const, message: 'Business workspace not found.' }

  await prisma.bookshopEnquiry.update({
    where: { id: enquiry.id },
    data: { aiStatus: 'DRAFTING', aiDraftError: null },
  })

  // Read the parent's photo or PDF first; a booklist photo is often the only
  // copy of the list the shop receives.
  let attachmentText = ''
  if (enquiry.attachmentUrl) {
    try {
      const safeKey = basename(enquiry.attachmentUrl)
      if (safeKey === enquiry.attachmentUrl) {
        const buffer = await readFile(join(marketplacePrivateUploadsDir, safeKey))
        const mimeType = safeKey.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'
        attachmentText = (await extractTextFromDocument(buffer, mimeType, safeKey)).slice(0, 4000)
      }
    } catch {
      // An unreadable photo is not fatal: the typed list may still be enough.
      attachmentText = ''
    }
  }

  const monthStart = startOfMonthEAT()
  const reservation = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Organisation" WHERE "id" = ${organisationId} FOR UPDATE`
    const used = await tx.aiDraftLog.count({ where: { organisationId, createdAt: { gte: monthStart } } })
    if (used >= 100) return null
    return tx.aiDraftLog.create({
      data: {
        organisationId,
        userId: organisation.ownerId,
        userText: `Booklist request ${enquiry.reference}`.slice(0, 2000),
        rawResponse: { channel: 'BOOKSHOP_ENQUIRY', state: 'PENDING' },
        validatedOk: false,
      },
      select: { id: true },
    })
  })
  if (!reservation) {
    const message = 'This workspace has used its 100 AI drafts for this month. The allowance resets next month.'
    await prisma.bookshopEnquiry.update({ where: { id: enquiry.id }, data: { aiStatus: 'FAILED', aiDraftError: message } })
    return { ok: false as const, message }
  }

  const [serviceItems, contact] = await Promise.all([
    prisma.serviceItem.findMany({
      where: { organisationId, active: true },
      select: { id: true, name: true, unit: true, defaultPrice: true, defaultTaxRate: true, sku: true, isbn: true, gradeLevel: true, publisher: true },
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
      take: 400,
    }),
    prisma.organisation.findUnique({ where: { id: organisationId }, select: { terms: true, phone: true, email: true } }),
  ])

  try {
    const result = await draftBookshopQuote({
      enquiry: {
        reference: enquiry.reference,
        parentName: enquiry.parentName,
        phone: enquiry.phone,
        schoolName: enquiry.schoolName,
        grade: enquiry.grade,
        location: enquiry.location,
        instructions: enquiry.instructions,
        attachmentText,
      },
      catalogue: serviceItems.map((item) => ({
        id: item.id,
        name: item.name,
        unit: item.unit,
        defaultPrice: Number(item.defaultPrice),
        defaultTaxRate: item.defaultTaxRate === null ? null : Number(item.defaultTaxRate),
        sku: item.sku,
        isbn: item.isbn,
        gradeLevel: item.gradeLevel,
        publisher: item.publisher,
      })),
      context: {
        businessName: organisation.name ?? 'the bookshop',
        businessType: organisation.businessType,
        currency: organisation.currency,
        defaultTaxRate: Number(organisation.defaultTaxRate ?? 0),
        deliveryNote: contact?.terms ? String(contact.terms).slice(0, 400) : null,
        contactNote: contact?.phone ? `Reply on ${contact.phone}` : contact?.email ? `Reply by email to ${contact.email}` : null,
      },
    })

    await prisma.aiDraftLog.update({
      where: { id: reservation.id },
      data: {
        rawResponse: (result.rawResponse ?? {}) as PrismaTypes.InputJsonValue,
        validatedOk: result.ok,
        tokensUsed: result.ok ? result.tokensUsed : null,
      },
    }).catch(() => undefined)

    if (!result.ok) {
      await prisma.bookshopEnquiry.update({
        where: { id: enquiry.id },
        data: { aiStatus: 'FAILED', aiDraftError: result.message.slice(0, 500), aiDraftLogId: reservation.id },
      })
      return { ok: false as const, message: result.message }
    }

    await prisma.bookshopEnquiry.update({
      where: { id: enquiry.id },
      data: {
        aiStatus: 'READY',
        aiDraft: result.draft as unknown as PrismaTypes.InputJsonValue,
        aiDraftError: null,
        aiDraftLogId: reservation.id,
        aiDraftedAt: new Date(),
        aiDraftTokens: result.tokensUsed,
      },
    })
    return { ok: true as const, draft: result.draft }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'AI drafting failed.'
    const code = error instanceof OllamaClientError ? error.code : 'REQUEST_FAILED'
    await prisma.aiDraftLog.update({
      where: { id: reservation.id },
      data: { rawResponse: { error: { code, message } }, validatedOk: false },
    }).catch(() => undefined)
    const friendly = code === 'OFFLINE' || code === 'MODEL_NOT_FOUND'
      ? 'The AI drafting service is unavailable right now. You can still prepare this quote by hand.'
      : message.slice(0, 500)
    await prisma.bookshopEnquiry.update({
      where: { id: enquiry.id },
      data: { aiStatus: 'FAILED', aiDraftError: friendly, aiDraftLogId: reservation.id },
    }).catch(() => undefined)
    return { ok: false as const, message: friendly }
  }
}

app.get('/api/bookshop-enquiries', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  const organisationId = user ? await getOrganisationId(user.id) : null
  if (!organisationId) return res.status(404).json({ message: 'Business workspace not found.' })
  const enquiries = await prisma.bookshopEnquiry.findMany({ where: { bookshopOrgId: organisationId }, orderBy: { createdAt: 'desc' }, take: 100 })
  return res.json({
    enquiries: enquiries.map((item) => ({
      ...item,
      attachmentUrl: item.attachmentUrl ? `/api/bookshop-enquiries/${encodeURIComponent(item.id)}/attachment` : null,
    })),
  })
})

app.get('/api/bookshop-enquiries/:id/attachment', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  const organisationId = user ? await getOrganisationId(user.id) : null
  if (!organisationId) return res.status(404).json({ message: 'Business workspace not found.' })
  const item = await prisma.bookshopEnquiry.findFirst({ where: { id: String(req.params.id ?? ''), bookshopOrgId: organisationId }, select: { attachmentUrl: true, reference: true } })
  if (!item?.attachmentUrl) return res.status(404).json({ message: 'No attachment is available for this request.' })
  const safeKey = basename(item.attachmentUrl)
  if (safeKey !== item.attachmentUrl) return res.status(404).json({ message: 'Attachment is not available.' })
  return res.download(join(marketplacePrivateUploadsDir, safeKey), `${item.reference}-booklist${extname(safeKey)}`)
})

app.patch('/api/bookshop-enquiries/:id', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  const organisationId = user ? await getOrganisationId(user.id) : null
  if (!organisationId) return res.status(404).json({ message: 'Business workspace not found.' })
  const status = String(req.body?.status ?? '').toUpperCase()
  if (!['NEW', 'REVIEWING', 'QUOTED', 'CLOSED'].includes(status)) return res.status(400).json({ message: 'Choose a valid request status.' })
  const updated = await prisma.bookshopEnquiry.updateMany({ where: { id: String(req.params.id ?? ''), bookshopOrgId: organisationId }, data: { status } })
  if (!updated.count) return res.status(404).json({ message: 'Request not found.' })
  return res.json({ success: true, status })
})

// Generate (or regenerate) the AI draft for one booklist request.
app.post('/api/bookshop-enquiries/:id/ai-draft', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(404).json({ message: 'Business workspace not found.' })
  const entitlements = await getEntitlements(organisationId)
  if (!featureAllowed(entitlements, 'aiDraft')) {
    return res.status(403).json({ message: featureUnavailableMessage('aiDraft', 'AI quote drafting'), code: PLAN_FEATURE_CODE })
  }
  const enquiry = await prisma.bookshopEnquiry.findFirst({
    where: { id: String(req.params.id ?? ''), bookshopOrgId: organisationId },
    select: { id: true },
  })
  if (!enquiry) return res.status(404).json({ message: 'Request not found.' })

  const result = await generateBookshopAiDraft(enquiry.id, organisationId)
  if (!result.ok) return res.status(422).json({ ok: false, message: result.message })
  const stored = await prisma.bookshopEnquiry.findUnique({
    where: { id: enquiry.id },
    select: { aiStatus: true, aiDraft: true, aiDraftedAt: true },
  })
  return res.json({ ok: true, aiStatus: stored?.aiStatus ?? 'READY', aiDraft: stored?.aiDraft ?? result.draft, aiDraftedAt: stored?.aiDraftedAt ?? null })
})

// Accept the shop's edits to the suggested reply, and optionally mark the
// request as quoted once they have sent the quote.
app.patch('/api/bookshop-enquiries/:id/ai-draft', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(404).json({ message: 'Business workspace not found.' })
  const enquiry = await prisma.bookshopEnquiry.findFirst({
    where: { id: String(req.params.id ?? ''), bookshopOrgId: organisationId },
    select: { id: true, aiDraft: true },
  })
  if (!enquiry) return res.status(404).json({ message: 'Request not found.' })
  const draft = enquiry.aiDraft as unknown as BookshopAiDraft | null
  if (!draft) return res.status(400).json({ message: 'This request has no AI draft yet.' })
  const reply = typeof req.body?.reply === 'string' ? req.body.reply.trim().slice(0, 1500) : draft.reply
  const nextDraft: BookshopAiDraft = { ...draft, reply }
  await prisma.bookshopEnquiry.update({
    where: { id: enquiry.id },
    data: { aiDraft: nextDraft as unknown as PrismaTypes.InputJsonValue },
  })
  return res.json({ ok: true, aiDraft: nextDraft })
})

// ---------------------------------------------------------------------------
// Scope requests: one public form and one drafting pipeline for every industry
// pack. The scope registry decides the fields, the parser and the reply tone.
// ---------------------------------------------------------------------------

/** The form's own configuration, so the web app can render any scope. */
app.get('/api/public/scope-request/:requestSlug', publicRateLimit, async (req, res) => {
  const requested = String(req.params.requestSlug ?? '')
  // A business can point any of its links at its own scope by passing `business`.
  const orgId = String(req.query.business ?? '').trim()
  const business = orgId
    ? await prisma.marketplaceProfile.findFirst({
        where: { organisationId: orgId, verificationStatus: 'VERIFIED' },
        select: {
          organisationId: true,
          displayName: true,
          organisation: { select: { name: true, logoUrl: true, businessType: true, requestScope: true } },
        },
      })
    : null

  const scope = business
    ? resolveScopeForBusiness({
        requestScope: business.organisation.requestScope,
        businessType: business.organisation.businessType,
        serviceCategories: [requested],
      })
    : scopeByRequestSlug(requested)
  if (!scope) return res.status(404).json({ message: 'That request form does not exist.' })

  return res.json({
    scope: publicScopeSummary(scope),
    business: business
      ? { orgId: business.organisationId, name: business.displayName || business.organisation.name, logoUrl: business.organisation.logoUrl }
      : null,
    attachmentReadable: await ocrConfigured(),
  })
})

/** Every scope, for the directory and the workspace picker. */
app.get('/api/public/scopes', publicRateLimit, (_req, res) => {
  return res.json({ scopes: SCOPES.map((scope) => ({ slug: scope.slug, requestSlug: scope.requestSlug, label: scope.label, requestNoun: scope.requestNoun, promise: scope.promise, heroIcon: scope.heroIcon })) })
})

app.post('/api/public/scope-enquiry', publicRateLimit, async (req, res) => {
  const scopeSlug = String(req.body?.scope ?? '').trim()
  const scope = scopeBySlug(scopeSlug)
  if (!scope) return res.status(400).json({ message: 'Choose a valid request type.' })

  // Read the scope's own field definitions rather than a hard-coded shape, so a
  // new scope needs no endpoint changes.
  const values: Record<string, string> = {}
  for (const field of scope.fields) {
    values[field.key] = String(req.body?.[field.key] ?? '').trim().slice(0, 500)
  }
  const organisationId = String(req.body?.organisationId ?? '').trim()
  const detail = req.body?.detail ? String(req.body.detail).trim().slice(0, 6000) : ''
  const extra = req.body?.extra ? String(req.body.extra).trim().slice(0, 500) : ''

  const missing: string[] = []
  for (const field of scope.fields) {
    if (field.required && !values[field.key]) missing.push(field.label)
  }
  if (!organisationId) missing.push('business')
  if (scope.detailRequired && !detail) missing.push(scope.detailLabel)
  if (missing.length > 0) {
    return res.status(400).json({ message: `Please fill in: ${missing.join(', ')}.` })
  }

  const parsedAttachment = req.body?.attachment ? parseMarketplaceAttachment(req.body.attachment) : null
  if (parsedAttachment && 'error' in parsedAttachment) return res.status(parsedAttachment.status).json({ message: parsedAttachment.error })

  // The detail box is optional so the form stays short, but an enquiry still
  // has to say *something*: typed detail or an attachment, never neither.
  if (!detail && !parsedAttachment) {
    return res.status(400).json({ message: scope.emptyRequestMessage })
  }

  const profile = await prisma.marketplaceProfile.findFirst({
    where: { organisationId, verificationStatus: 'VERIFIED' },
    select: { organisationId: true, organisation: { select: { ownerId: true } } },
  })
  if (!profile) return res.status(404).json({ message: 'This business could not be found.' })

  const phone = values.phone ?? ''
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000)
  const recentCount = await prisma.scopeEnquiry.count({ where: { phone, createdAt: { gte: since } } })
  if (recentCount >= 10) {
    return res.status(429).json({ message: 'Too many requests from this phone number. Please try again tomorrow.' })
  }

  const today = new Date()
  const yyyymmdd = `${today.getFullYear()}${String(today.getMonth() + 1).padStart(2, '0')}${String(today.getDate()).padStart(2, '0')}`
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
  const prefix = scope.slug.slice(0, 2).toUpperCase()
  const makeReference = () => {
    let suffix = ''
    const bytes = randomBytes(4)
    for (let i = 0; i < 4; i++) suffix += chars[bytes[i] % chars.length]
    return `${prefix}-${yyyymmdd}-${suffix}`
  }
  let reference: string | null = null
  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = makeReference()
    const existing = await prisma.scopeEnquiry.findUnique({ where: { reference: candidate }, select: { reference: true } })
    if (!existing) { reference = candidate; break }
  }
  if (!reference) return res.status(500).json({ message: 'Could not generate a unique reference. Please try again.' })

  const source = String(req.body?.source ?? 'DIRECT').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40) || 'DIRECT'
  const contactName = values.contactName ?? ''
  const ownerUserId = profile.organisation.ownerId

  let attachmentStorageKey: string | null = null
  try {
    if (parsedAttachment && 'value' in parsedAttachment) attachmentStorageKey = await saveMarketplaceAttachmentFile(parsedAttachment.value)
    await prisma.scopeEnquiry.create({
      data: {
        organisationId,
        scope: scope.slug,
        reference,
        contactName,
        phone,
        location: values.location ?? '',
        eventDate: values.eventDate || null,
        detail: detail || null,
        extra: extra || null,
        attachmentUrl: attachmentStorageKey,
        source: source.toUpperCase(),
      },
    })
    // Keep the customer directory in step, the same way bookshop enquiries do.
    const existingContact = await prisma.contact.findFirst({ where: { organisationId, phone, archivedAt: null }, select: { id: true } })
    if (!existingContact) {
      const customerCategory = await prisma.contactCategory.findFirst({ where: { organisationId, name: { equals: 'Customer', mode: 'insensitive' } }, select: { id: true } })
      await prisma.contact.create({
        data: {
          organisationId,
          name: contactName,
          phone,
          source: 'SCOPE_ENQUIRY',
          notes: detail ? detail.slice(0, 1000) : null,
          ...(customerCategory ? { categories: { create: { categoryId: customerCategory.id } } } : {}),
        },
      }).catch(() => undefined)
    }
  } catch {
    if (attachmentStorageKey) await unlink(join(marketplacePrivateUploadsDir, attachmentStorageKey)).catch(() => undefined)
    return res.status(500).json({ message: 'Could not save the request and attachment.' })
  }

  await prisma.notification.create({
    data: {
      recipientUserId: ownerUserId,
      organisationId,
      type: 'SCOPE_ENQUIRY',
      title: `New ${scope.requestNoun}`,
      body: `New ${scope.requestNoun} from ${contactName}${values.location ? ` in ${values.location}` : ''}`,
      sourceKey: `scope-enquiry:${reference}`,
    },
  }).catch(() => undefined)

  const created = await prisma.scopeEnquiry.findUnique({ where: { reference }, select: { id: true } })
  if (created) void generateScopeAiDraft(created.id, organisationId).catch(() => undefined)

  // Push the new request to the business's open tabs straight away.
  await createAndBroadcastNotification({
    recipientUserId: ownerUserId,
    organisationId,
    type: 'SCOPE_ENQUIRY',
    title: `New ${scope.requestNoun}`,
    body: `New ${scope.requestNoun} from ${contactName}${values.location ? ` in ${values.location}` : ''}`,
    sourceKey: `scope-enquiry:${reference}`,
  })
  publishToOrganisation(organisationId, 'inbox-message', {
    channel: 'ENQUIRY',
    externalKey: `scope:${created?.id ?? reference}`,
    subject: contactName,
    preview: `New ${scope.requestNoun}`,
  })

  return res.status(201).json({
    reference,
    scope: scope.slug,
    message: `Your ${scope.requestNoun} has been received. Reference: ${reference}. The business will contact you shortly.`,
  })
})

// Shared by the auto-kick after a request lands and the manual regenerate
// button. Never throws: failures are written to the row so the panel can show
// exactly what happened.
async function generateScopeAiDraft(enquiryId: string, organisationId: string) {
  const enquiry = await prisma.scopeEnquiry.findFirst({
    where: { id: enquiryId, organisationId },
    select: { id: true, scope: true, reference: true, contactName: true, phone: true, location: true, eventDate: true, detail: true, extra: true, attachmentUrl: true },
  })
  if (!enquiry) return { ok: false as const, message: 'Request not found.' }

  const scope = scopeBySlug(enquiry.scope)
  if (!scope) return { ok: false as const, message: 'This request type is no longer available.' }

  const organisation = await prisma.organisation.findUnique({
    where: { id: organisationId },
    select: { name: true, businessType: true, currency: true, defaultTaxRate: true, ownerId: true },
  })
  if (!organisation) return { ok: false as const, message: 'Business workspace not found.' }

  await prisma.scopeEnquiry.update({ where: { id: enquiry.id }, data: { aiStatus: 'DRAFTING', aiDraftError: null } })

  // Read the attachment first: a photo of a list is often the only copy.
  let attachmentText = ''
  let attachmentNote: string | null = null
  if (enquiry.attachmentUrl) {
    try {
      const safeKey = basename(enquiry.attachmentUrl)
      if (safeKey === enquiry.attachmentUrl) {
        const buffer = await readFile(join(marketplacePrivateUploadsDir, safeKey))
        const lower = safeKey.toLowerCase()
        const mimeType = lower.endsWith('.pdf') ? 'application/pdf' : lower.endsWith('.png') ? 'image/png' : lower.endsWith('.webp') ? 'image/webp' : 'image/jpeg'
        attachmentText = (await extractTextFromDocument(buffer, mimeType, safeKey)).slice(0, 4000)
      }
    } catch (error) {
      // An unreadable attachment is not fatal: the typed detail may be enough.
      attachmentNote = error instanceof DocumentIntakeError ? error.message : 'the file could not be read'
      attachmentText = ''
    }
  }

  const monthStart = startOfMonthEAT()
  const reservation = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Organisation" WHERE "id" = ${organisationId} FOR UPDATE`
    const used = await tx.aiDraftLog.count({ where: { organisationId, createdAt: { gte: monthStart } } })
    if (used >= 100) return null
    return tx.aiDraftLog.create({
      data: {
        organisationId,
        userId: organisation.ownerId,
        userText: `${scope.label} request ${enquiry.reference}`.slice(0, 2000),
        rawResponse: { channel: 'SCOPE_ENQUIRY', scope: scope.slug, state: 'PENDING' },
        validatedOk: false,
      },
      select: { id: true },
    })
  })
  if (!reservation) {
    const message = 'This workspace has used its 100 AI drafts for this month. The allowance resets next month.'
    await prisma.scopeEnquiry.update({ where: { id: enquiry.id }, data: { aiStatus: 'FAILED', aiDraftError: message } })
    return { ok: false as const, message }
  }

  const [serviceItems, contact] = await Promise.all([
    prisma.serviceItem.findMany({
      where: { organisationId, active: true },
      select: { id: true, name: true, unit: true, defaultPrice: true, defaultTaxRate: true, sku: true, isbn: true, gradeLevel: true, publisher: true, barcode: true, variant: true },
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
      take: 400,
    }),
    prisma.organisation.findUnique({ where: { id: organisationId }, select: { terms: true, phone: true, email: true } }),
  ])

  try {
    const result = await draftScopeQuote({
      scope,
      enquiry: {
        reference: enquiry.reference,
        contactName: enquiry.contactName,
        phone: enquiry.phone,
        location: enquiry.location,
        detail: enquiry.detail,
        eventDate: enquiry.eventDate,
        extra: enquiry.extra,
        attachmentText,
        attachmentNote,
      },
      catalogue: serviceItems.map((item) => ({
        id: item.id,
        name: item.name,
        unit: item.unit,
        defaultPrice: Number(item.defaultPrice),
        defaultTaxRate: item.defaultTaxRate === null ? null : Number(item.defaultTaxRate),
        sku: item.sku,
        isbn: item.isbn,
        gradeLevel: item.gradeLevel,
        publisher: item.publisher,
        barcode: item.barcode,
        variant: item.variant,
      })),
      context: {
        businessName: organisation.name ?? `the ${scope.label.toLowerCase()} business`,
        businessType: organisation.businessType,
        currency: organisation.currency,
        defaultTaxRate: Number(organisation.defaultTaxRate ?? 0),
        deliveryNote: contact?.terms ? String(contact.terms).slice(0, 400) : null,
        contactNote: contact?.phone ? `Reply on ${contact.phone}` : contact?.email ? `Reply by email to ${contact.email}` : null,
      },
    })

    await prisma.aiDraftLog.update({
      where: { id: reservation.id },
      data: {
        rawResponse: (result.rawResponse ?? {}) as PrismaTypes.InputJsonValue,
        validatedOk: result.ok,
        tokensUsed: result.ok ? result.tokensUsed : null,
      },
    }).catch(() => undefined)

    if (!result.ok) {
      await prisma.scopeEnquiry.update({
        where: { id: enquiry.id },
        data: { aiStatus: 'FAILED', aiDraftError: result.message.slice(0, 500), aiDraftLogId: reservation.id },
      })
      return { ok: false as const, message: result.message }
    }

    await prisma.scopeEnquiry.update({
      where: { id: enquiry.id },
      data: {
        aiStatus: 'READY',
        aiDraft: result.draft as unknown as PrismaTypes.InputJsonValue,
        aiDraftError: null,
        aiDraftLogId: reservation.id,
        aiDraftedAt: new Date(),
        aiDraftTokens: result.tokensUsed,
      },
    })
    return { ok: true as const, draft: result.draft }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'AI drafting failed.'
    const code = error instanceof OllamaClientError ? error.code : 'REQUEST_FAILED'
    await prisma.aiDraftLog.update({
      where: { id: reservation.id },
      data: { rawResponse: { error: { code, message } }, validatedOk: false },
    }).catch(() => undefined)
    const friendly = code === 'OFFLINE' || code === 'MODEL_NOT_FOUND'
      ? 'The AI drafting service is unavailable right now. You can still prepare this quote by hand.'
      : message.slice(0, 500)
    await prisma.scopeEnquiry.update({
      where: { id: enquiry.id },
      data: { aiStatus: 'FAILED', aiDraftError: friendly, aiDraftLogId: reservation.id },
    }).catch(() => undefined)
    return { ok: false as const, message: friendly }
  }
}

app.get('/api/scope-enquiries', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  const organisationId = user ? await getOrganisationId(user.id) : null
  if (!organisationId) return res.status(404).json({ message: 'Business workspace not found.' })
  const scopeFilter = String(req.query.scope ?? '').trim()
  const enquiries = await prisma.scopeEnquiry.findMany({
    where: { organisationId, ...(scopeFilter ? { scope: scopeFilter } : {}) },
    orderBy: { createdAt: 'desc' },
    take: 100,
  })
  return res.json({
    enquiries: enquiries.map((item) => ({
      ...item,
      attachmentUrl: item.attachmentUrl ? `/api/scope-enquiries/${encodeURIComponent(item.id)}/attachment` : null,
    })),
  })
})

app.get('/api/scope-enquiries/:id/attachment', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  const organisationId = user ? await getOrganisationId(user.id) : null
  if (!organisationId) return res.status(404).json({ message: 'Business workspace not found.' })
  const item = await prisma.scopeEnquiry.findFirst({ where: { id: String(req.params.id ?? ''), organisationId }, select: { attachmentUrl: true, reference: true } })
  if (!item?.attachmentUrl) return res.status(404).json({ message: 'No attachment is available for this request.' })
  const safeKey = basename(item.attachmentUrl)
  if (safeKey !== item.attachmentUrl) return res.status(404).json({ message: 'Attachment is not available.' })
  return res.download(join(marketplacePrivateUploadsDir, safeKey), `${item.reference}-request${extname(safeKey)}`)
})

app.patch('/api/scope-enquiries/:id', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  const organisationId = user ? await getOrganisationId(user.id) : null
  if (!organisationId) return res.status(404).json({ message: 'Business workspace not found.' })
  const status = String(req.body?.status ?? '').toUpperCase()
  if (!['NEW', 'REVIEWING', 'QUOTED', 'CLOSED'].includes(status)) return res.status(400).json({ message: 'Choose a valid request status.' })
  const updated = await prisma.scopeEnquiry.updateMany({ where: { id: String(req.params.id ?? ''), organisationId }, data: { status } })
  if (!updated.count) return res.status(404).json({ message: 'Request not found.' })
  return res.json({ success: true, status })
})

app.post('/api/scope-enquiries/:id/ai-draft', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(404).json({ message: 'Business workspace not found.' })
  const entitlements = await getEntitlements(organisationId)
  if (!featureAllowed(entitlements, 'aiDraft')) {
    return res.status(403).json({ message: featureUnavailableMessage('aiDraft', 'AI quote drafting'), code: PLAN_FEATURE_CODE })
  }
  const enquiry = await prisma.scopeEnquiry.findFirst({ where: { id: String(req.params.id ?? ''), organisationId }, select: { id: true } })
  if (!enquiry) return res.status(404).json({ message: 'Request not found.' })

  const result = await generateScopeAiDraft(enquiry.id, organisationId)
  if (!result.ok) return res.status(422).json({ ok: false, message: result.message })
  const stored = await prisma.scopeEnquiry.findUnique({ where: { id: enquiry.id }, select: { aiStatus: true, aiDraft: true, aiDraftedAt: true } })
  return res.json({ ok: true, aiStatus: stored?.aiStatus ?? 'READY', aiDraft: stored?.aiDraft ?? result.draft, aiDraftedAt: stored?.aiDraftedAt ?? null })
})

app.patch('/api/scope-enquiries/:id/ai-draft', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(404).json({ message: 'Business workspace not found.' })
  const enquiry = await prisma.scopeEnquiry.findFirst({ where: { id: String(req.params.id ?? ''), organisationId }, select: { id: true, aiDraft: true } })
  if (!enquiry) return res.status(404).json({ message: 'Request not found.' })
  const draft = enquiry.aiDraft as unknown as ScopeAiDraft | null
  if (!draft) return res.status(400).json({ message: 'This request has no AI draft yet.' })
  const reply = typeof req.body?.reply === 'string' ? req.body.reply.trim().slice(0, 1500) : draft.reply
  const nextDraft: ScopeAiDraft = { ...draft, reply }
  await prisma.scopeEnquiry.update({ where: { id: enquiry.id }, data: { aiDraft: nextDraft as unknown as PrismaTypes.InputJsonValue } })
  return res.json({ ok: true, aiDraft: nextDraft })
})

app.get('/api/app', requireAuth, (req, res) => {
  const user = (req as Request & { user?: { id: string; name: string; email: string } }).user
  res.json({ ok: true, user })
})

// ---- Contacts directory ----
app.get('/api/contacts', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const search = String(req.query.search ?? '').trim()
  const categoryId = String(req.query.categoryId ?? '').trim()
  const role = String(req.query.role ?? '').trim().toUpperCase()
  const archived = req.query.archived === 'true'
  const page = Math.max(1, Number(req.query.page ?? 1) || 1)
  const limit = Math.min(200, Math.max(1, Number(req.query.limit ?? 100) || 100))
  const where: PrismaTypes.ContactWhereInput = { organisationId, ...(archived ? {} : { archivedAt: null }) }
  if (role === 'CUSTOMER') where.customer = { isNot: null }
  if (role === 'SUPPLIER') where.supplier = { isNot: null }
  if (search) where.OR = [{ name: { contains: search, mode: 'insensitive' } }, { company: { contains: search, mode: 'insensitive' } }, { email: { contains: search, mode: 'insensitive' } }, { phone: { contains: search, mode: 'insensitive' } }]
  if (categoryId) where.categories = { some: { categoryId } }
  const [contacts, categories, totalCount] = await Promise.all([
    prisma.contact.findMany({ where, orderBy: { updatedAt: 'desc' }, skip: (page - 1) * limit, take: limit, include: { customer: { select: { id: true, archivedAt: true } }, supplier: { select: { id: true, archivedAt: true } }, categories: { include: { category: { select: { id: true, name: true, color: true } } } }, _count: { select: { conversations: true } } } }),
    prisma.contactCategory.findMany({ where: { organisationId }, orderBy: { name: 'asc' } }),
    prisma.contact.count({ where }),
  ])
  return res.json({ contacts: contacts.map((contact) => ({ ...contact, roles: [contact.customer && 'CUSTOMER', contact.supplier && 'SUPPLIER'].filter(Boolean), categories: contact.categories.map((entry) => entry.category), conversationCount: contact._count.conversations })), categories, totalCount, page, limit, hasMore: page * limit < totalCount })
})
app.post('/api/contact-categories', requireTeamRole('OWNER', 'ADMIN'), async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const name = String(req.body?.name ?? '').trim()
  const color = /^#[0-9a-f]{6}$/i.test(String(req.body?.color ?? '')) ? String(req.body.color) : '#21845f'
  if (!name || name.length > 60) return res.status(400).json({ message: 'Category name is required and must be 60 characters or fewer.' })
  try { const category = await prisma.contactCategory.create({ data: { organisationId, name, color } }); return res.status(201).json({ category }) }
  catch (error) { if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return res.status(409).json({ message: 'That contact category already exists.' }); throw error }
})
app.post('/api/contacts', requireTeamRole('OWNER', 'ADMIN'), async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const name = String(req.body?.name ?? '').trim(), email = String(req.body?.email ?? '').trim().toLowerCase() || null
  const phone = String(req.body?.phone ?? '').trim() || null, company = String(req.body?.company ?? '').trim() || null
  const source = String(req.body?.source ?? '').trim() || null, notes = String(req.body?.notes ?? '').trim() || null
  const categoryIds = Array.isArray(req.body?.categoryIds) ? req.body.categoryIds.map(String) : []
  const roles = Array.isArray(req.body?.roles) ? [...new Set((req.body.roles as unknown[]).map(String))] : []
  if (roles.some((role) => !['CUSTOMER', 'SUPPLIER'].includes(role))) return res.status(400).json({ message: 'Contact roles can only be CUSTOMER or SUPPLIER.' })
  if (!name || name.length > 200) return res.status(400).json({ message: 'Contact name is required and must be 200 characters or fewer.' })
  if (email && !isValidEmail(email)) return res.status(400).json({ message: 'Enter a valid email address.' })
  const roleCategoryNames = roles.map((role) => role === 'CUSTOMER' ? 'Customer' : 'Supplier')
  const [selectedCategories, roleCategories] = await Promise.all([prisma.contactCategory.findMany({ where: { id: { in: categoryIds }, organisationId }, select: { id: true } }), prisma.contactCategory.findMany({ where: { organisationId, name: { in: roleCategoryNames, mode: 'insensitive' } }, select: { id: true } })])
  if (selectedCategories.length !== new Set(categoryIds).size) return res.status(400).json({ message: 'Choose contact categories from this workspace.' })
  const categories = [...new Map([...selectedCategories, ...roleCategories].map((category) => [category.id, category])).values()]
  const contact = await prisma.contact.create({ data: { organisationId, name, email, phone, company, source, notes, categories: { create: categories.map((category) => ({ categoryId: category.id })) }, ...(roles.includes('CUSTOMER') ? { customer: { create: { organisationId, ownerId: user.id, name, email, phone } } } : {}), ...(roles.includes('SUPPLIER') ? { supplier: { create: { organisationId, name: company || name, contactName: company ? name : null, email, phone, notes } } } : {}) }, include: { customer: { select: { id: true } }, supplier: { select: { id: true } }, categories: { include: { category: true } } } })
  return res.status(201).json({ contact: { ...contact, categories: contact.categories.map((entry) => entry.category), roles: [contact.customer && 'CUSTOMER', contact.supplier && 'SUPPLIER'].filter(Boolean) } })
})
app.put('/api/contacts/:id', requireTeamRole('OWNER', 'ADMIN'), async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const id = String(req.params.id), existing = await prisma.contact.findFirst({ where: { id, organisationId }, include: { customer: { select: { id: true } }, supplier: { select: { id: true } } } })
  if (!existing) return res.status(404).json({ message: 'Contact not found.' })
  const name = String(req.body?.name ?? '').trim(), email = String(req.body?.email ?? '').trim().toLowerCase() || null
  if (!name || name.length > 200) return res.status(400).json({ message: 'Contact name is required and must be 200 characters or fewer.' })
  if (email && !isValidEmail(email)) return res.status(400).json({ message: 'Enter a valid email address.' })
  const categoryIds: string[] = Array.isArray(req.body?.categoryIds) ? [...new Set((req.body.categoryIds as unknown[]).map((value) => String(value)))] : []
  const requestedRoles = Array.isArray(req.body?.roles) ? [...new Set((req.body.roles as unknown[]).map(String))] : []
  if (requestedRoles.some((role) => !['CUSTOMER', 'SUPPLIER'].includes(role))) return res.status(400).json({ message: 'Contact roles can only be CUSTOMER or SUPPLIER.' })
  const roles = [...new Set([...requestedRoles, ...(existing.customer ? ['CUSTOMER'] : []), ...(existing.supplier ? ['SUPPLIER'] : [])])]
  const roleCategoryNames = roles.map((role) => role === 'CUSTOMER' ? 'Customer' : 'Supplier')
  const [selectedCategories, roleCategories] = await Promise.all([prisma.contactCategory.findMany({ where: { id: { in: categoryIds }, organisationId }, select: { id: true } }), prisma.contactCategory.findMany({ where: { organisationId, name: { in: roleCategoryNames, mode: 'insensitive' } }, select: { id: true } })])
  if (selectedCategories.length !== categoryIds.length) return res.status(400).json({ message: 'Choose contact categories from this workspace.' })
  const categories = [...new Map([...selectedCategories, ...roleCategories].map((category) => [category.id, category])).values()]
  const contact = await prisma.$transaction(async (tx) => {
    await tx.contactCategoryMembership.deleteMany({ where: { contactId: id } })
    const phone = String(req.body?.phone ?? '').trim() || null, company = String(req.body?.company ?? '').trim() || null, notes = String(req.body?.notes ?? '').trim() || null
    return tx.contact.update({ where: { id }, data: { name, email, phone, company, source: String(req.body?.source ?? '').trim() || null, notes, categories: { create: categories.map((category) => ({ categoryId: category.id })) }, ...(!existing.customer && roles.includes('CUSTOMER') ? { customer: { create: { organisationId, ownerId: user.id, name, email, phone } } } : existing.customer ? { customer: { update: { name, email, phone } } } : {}), ...(!existing.supplier && roles.includes('SUPPLIER') ? { supplier: { create: { organisationId, name: company || name, contactName: company ? name : null, email, phone, notes } } } : existing.supplier ? { supplier: { update: { name: company || name, contactName: company ? name : null, email, phone, notes } } } : {}) }, include: { customer: { select: { id: true } }, supplier: { select: { id: true } }, categories: { include: { category: true } } } })
  })
  return res.json({ contact: { ...contact, roles: [contact.customer && 'CUSTOMER', contact.supplier && 'SUPPLIER'].filter(Boolean), categories: contact.categories.map((entry) => entry.category) } })
})
app.post('/api/contacts/:id/archive', requireTeamRole('OWNER', 'ADMIN'), async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  const id = String(req.params.id), contact = await prisma.contact.findFirst({ where: { id, organisationId: organisationId ?? '__none__' }, include: { customer: { select: { id: true } }, supplier: { select: { id: true } } } })
  if (!contact) return res.status(404).json({ message: 'Contact not found.' })
  const archivedAt = new Date()
  await prisma.$transaction(async (tx) => {
    await tx.contact.update({ where: { id }, data: { archivedAt } })
    if (contact.customer) await tx.customer.update({ where: { id: contact.customer.id }, data: { archivedAt } })
    if (contact.supplier) await tx.supplier.update({ where: { id: contact.supplier.id }, data: { archivedAt } })
  })
  return res.json({ ok: true })
})
app.post('/api/contacts/:id/restore', requireTeamRole('OWNER', 'ADMIN'), async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  const id = String(req.params.id), contact = await prisma.contact.findFirst({ where: { id, organisationId: organisationId ?? '__none__' }, include: { customer: { select: { id: true } }, supplier: { select: { id: true } } } })
  if (!contact) return res.status(404).json({ message: 'Contact not found.' })
  await prisma.$transaction(async (tx) => {
    await tx.contact.update({ where: { id }, data: { archivedAt: null } })
    if (contact.customer) await tx.customer.update({ where: { id: contact.customer.id }, data: { archivedAt: null } })
    if (contact.supplier) await tx.supplier.update({ where: { id: contact.supplier.id }, data: { archivedAt: null } })
  })
  return res.json({ ok: true })
})

app.get('/api/customers', requireAuth, async (req, res) => {
  const user = (req as Request & { user?: { id: string; name: string; email: string } }).user
  if (!user) {
    return res.status(401).json({ message: 'Unauthorized' })
  }

  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace before managing customers.' })

  const includeArchived = req.query?.includeArchived === 'true'
  const page = Math.max(Number(req.query?.page ?? 1), 1)
  const limit = Math.min(Math.max(Number(req.query?.limit ?? 50), 1), 200)
  const offset = (page - 1) * limit
  const searchQuery = String(req.query?.search ?? '').trim().toLowerCase()

  const where: PrismaTypes.CustomerWhereInput = { organisationId }
  if (!includeArchived) {
    where.archivedAt = null
  }
  if (searchQuery) {
    where.OR = [
      { name: { contains: searchQuery, mode: 'insensitive' } },
      { email: { contains: searchQuery, mode: 'insensitive' } },
      { phone: { contains: searchQuery, mode: 'insensitive' } },
    ]
  }

  const [customers, totalCount] = await Promise.all([
    prisma.customer.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      skip: offset,
      take: limit,
      select: { id: true, name: true, phone: true, email: true, country: true, preferredCurrency: true, archivedAt: true },
    }),
    prisma.customer.count({ where }),
  ])

  res.json({ customers, totalCount, page, limit, hasMore: offset + customers.length < totalCount })
})

app.post('/api/customers', requireAuth, async (req, res) => {
  const user = (req as Request & { user?: { id: string; name: string; email: string } }).user
  if (!user) {
    return res.status(401).json({ message: 'Unauthorized' })
  }

  const name = String(req.body?.name ?? '').trim()
  const phone = String(req.body?.phone ?? '').trim() || null
  const email = String(req.body?.email ?? '').trim().toLowerCase() || null
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace before managing customers.' })

  if (!name) {
    return res.status(400).json({ message: 'Customer name is required.' })
  }
  if (email && !isValidEmail(email)) {
    return res.status(400).json({ message: 'Enter a valid email address.' })
  }
  const country = String(req.body?.country ?? '').trim().slice(0, 80) || null
  const requestedCurrency = req.body?.preferredCurrency === undefined || req.body?.preferredCurrency === null || req.body?.preferredCurrency === ''
    ? null
    : normalizeCurrencyCode(req.body.preferredCurrency)
  if (req.body?.preferredCurrency && !requestedCurrency) return res.status(400).json({ message: 'That is not a currency we recognise.' })
  if (requestedCurrency && !isKnownCurrency(requestedCurrency)) return res.status(400).json({ message: 'That is not a currency we recognise.' })
  // The preferred currency defaults from the customer's country when one isn't chosen explicitly.
  const preferredCurrency = requestedCurrency ?? currencyForCountry(country)

  const customer = await prisma.customer.create({
    data: {
      name,
      phone,
      email,
      country,
      preferredCurrency,
      organisation: { connect: { id: organisationId } },
      owner: { connect: { id: user.id } },
      contact: { create: { organisation: { connect: { id: organisationId } }, name, phone, email, source: 'CUSTOMER' } },
    },
    select: { id: true, name: true, phone: true, email: true, country: true, preferredCurrency: true },
  })

  res.status(201).json({ customer })
})

app.put('/api/customers/:id', requireAuth, async (req, res) => {
  const user = (req as Request & { user?: { id: string; name: string; email: string } }).user
  if (!user) {
    return res.status(401).json({ message: 'Unauthorized' })
  }

  const customerId = String(req.params.id ?? '')
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace before managing customers.' })
  const name = String(req.body?.name ?? '').trim()
  const phone = String(req.body?.phone ?? '').trim() || null
  const email = String(req.body?.email ?? '').trim().toLowerCase() || null

  if (!name) {
    return res.status(400).json({ message: 'Customer name is required.' })
  }
  if (email && !isValidEmail(email)) {
    return res.status(400).json({ message: 'Enter a valid email address.' })
  }

  const existingCustomer = await prisma.customer.findFirst({
    where: { id: customerId, organisationId },
  })

  if (!existingCustomer) {
    return res.status(404).json({ message: 'Customer not found.' })
  }

  const hasCountry = Object.prototype.hasOwnProperty.call(req.body ?? {}, 'country')
  const hasPreferred = Object.prototype.hasOwnProperty.call(req.body ?? {}, 'preferredCurrency')
  const country = hasCountry ? (String(req.body?.country ?? '').trim().slice(0, 80) || null) : existingCustomer.country
  let preferredCurrency = existingCustomer.preferredCurrency
  if (hasPreferred) {
    if (req.body?.preferredCurrency === null || req.body?.preferredCurrency === '') preferredCurrency = null
    else {
      const code = normalizeCurrencyCode(req.body.preferredCurrency)
      if (!code || !isKnownCurrency(code)) return res.status(400).json({ message: 'That is not a currency we recognise.' })
      preferredCurrency = code
    }
  }
  // Moving the customer to a new country re-derives their currency unless one was chosen explicitly.
  if (hasCountry && country !== existingCustomer.country && !hasPreferred) preferredCurrency = currencyForCountry(country)

  const customer = await prisma.customer.update({
    where: { id: customerId },
    data: {
      name,
      phone,
      email,
      country,
      preferredCurrency,
      contact: existingCustomer.contactId ? { update: { name, phone, email } } : { create: { organisationId, name, phone, email, source: 'CUSTOMER' } },
    },
    select: { id: true, name: true, phone: true, email: true, country: true, preferredCurrency: true },
  })

  res.json({ customer })
})

app.delete('/api/customers/:id', requireAuth, async (req, res) => {
  const user = (req as Request & { user?: { id: string; name: string; email: string } }).user
  if (!user) {
    return res.status(401).json({ message: 'Unauthorized' })
  }

  const customerId = String(req.params.id ?? '')
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace before managing customers.' })

  const existing = await prisma.customer.findFirst({ where: { id: customerId, organisationId } })
  if (!existing) return res.status(404).json({ message: 'Customer not found.' })

  const hasQuotes = await prisma.quote.count({ where: { customerId, organisationId } })
  if (hasQuotes) return res.status(409).json({ message: 'This customer has quotes and cannot be deleted.' })

  await prisma.customer.delete({ where: { id: customerId } })

  res.json({ success: true })
})

app.post('/api/customers/:id/archive', requireAuth, async (req, res) => {
  const user = (req as Request & { user?: { id: string; name: string; email: string } }).user
  if (!user) return res.status(401).json({ message: 'Unauthorized' })

  const customerId = String(req.params.id ?? '')
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace before managing customers.' })

  const existing = await prisma.customer.findFirst({ where: { id: customerId, organisationId } })
  if (!existing) return res.status(404).json({ message: 'Customer not found.' })

  const customer = await prisma.customer.update({
    where: { id: customerId },
    data: { archivedAt: new Date(), contact: existing.contactId ? { update: { archivedAt: new Date() } } : undefined },
    select: { id: true, name: true, phone: true, email: true, archivedAt: true },
  })

  res.json({ customer })
})

app.post('/api/customers/:id/restore', requireAuth, async (req, res) => {
  const user = (req as Request & { user?: { id: string; name: string; email: string } }).user
  if (!user) return res.status(401).json({ message: 'Unauthorized' })

  const customerId = String(req.params.id ?? '')
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace before managing customers.' })

  const existing = await prisma.customer.findFirst({ where: { id: customerId, organisationId } })
  if (!existing) return res.status(404).json({ message: 'Customer not found.' })

  const customer = await prisma.customer.update({
    where: { id: customerId },
    data: { archivedAt: null, contact: existing.contactId ? { update: { archivedAt: null } } : undefined },
    select: { id: true, name: true, phone: true, email: true, archivedAt: true },
  })

  res.json({ customer })
})

// ---- Supplier routes ----

app.get('/api/suppliers', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace before managing suppliers.' })

  const page = Math.max(Number(req.query?.page ?? 1), 1)
  const limit = Math.min(Math.max(Number(req.query?.limit ?? 20), 1), 200)
  const offset = (page - 1) * limit
  const searchQuery = String(req.query?.search ?? '').trim()
  const archived = req.query?.archived === 'true'

  const where: PrismaTypes.SupplierWhereInput = { organisationId }
  if (!archived) {
    where.archivedAt = null
  }
  if (searchQuery) {
    where.OR = [
      { name: { contains: searchQuery, mode: 'insensitive' } },
      { contactName: { contains: searchQuery, mode: 'insensitive' } },
      { email: { contains: searchQuery, mode: 'insensitive' } },
      { phone: { contains: searchQuery, mode: 'insensitive' } },
    ]
  }

  const [suppliers, totalCount] = await Promise.all([
    prisma.supplier.findMany({
      where,
      orderBy: { name: 'asc' },
      skip: offset,
      take: limit,
      select: { id: true, name: true, contactName: true, email: true, phone: true, address: true, website: true, notes: true, active: true, archivedAt: true, createdAt: true, updatedAt: true },
    }),
    prisma.supplier.count({ where }),
  ])

  res.json({ suppliers, totalCount, page, limit, hasMore: offset + suppliers.length < totalCount })
})

app.post('/api/suppliers', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace before managing suppliers.' })

  const name = String(req.body?.name ?? '').trim()
  if (!name) return res.status(400).json({ message: 'Supplier name is required.' })
  if (name.length > 200) return res.status(400).json({ message: 'Supplier name must be 200 characters or fewer.' })

  const contactName = String(req.body?.contactName ?? '').trim() || null
  const email = String(req.body?.email ?? '').trim().toLowerCase() || null
  const phone = String(req.body?.phone ?? '').trim() || null
  const address = String(req.body?.address ?? '').trim() || null
  const website = String(req.body?.website ?? '').trim() || null
  const notes = String(req.body?.notes ?? '').trim() || null

  if (email && !isValidEmail(email)) return res.status(400).json({ message: 'Enter a valid email address.' })

  try {
    const supplier = await prisma.supplier.create({
      data: { name, contactName, email, phone, address, website, notes, organisation: { connect: { id: organisationId } }, contact: { create: { organisation: { connect: { id: organisationId } }, name: contactName || name, company: name, email, phone, notes, source: 'SUPPLIER_DIRECTORY' } } },
      select: { id: true, name: true, contactName: true, email: true, phone: true, address: true, website: true, notes: true, active: true, archivedAt: true, createdAt: true, updatedAt: true },
    })
    return res.status(201).json({ supplier })
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') {
      return res.status(409).json({ message: 'A supplier with this name already exists.' })
    }
    throw error
  }
})

app.get('/api/suppliers/:id', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace before managing suppliers.' })

  const supplierId = String(req.params.id ?? '')
  const supplier = await prisma.supplier.findFirst({
    where: { id: supplierId, organisationId },
    select: { id: true, name: true, contactName: true, email: true, phone: true, address: true, website: true, notes: true, active: true, archivedAt: true, createdAt: true, updatedAt: true },
  })
  if (!supplier) return res.status(404).json({ message: 'Supplier not found.' })

  res.json({ supplier })
})

app.put('/api/suppliers/:id', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace before managing suppliers.' })

  const supplierId = String(req.params.id ?? '')
  const existing = await prisma.supplier.findFirst({ where: { id: supplierId, organisationId } })
  if (!existing) return res.status(404).json({ message: 'Supplier not found.' })

  const name = String(req.body?.name ?? '').trim()
  if (!name) return res.status(400).json({ message: 'Supplier name is required.' })
  if (name.length > 200) return res.status(400).json({ message: 'Supplier name must be 200 characters or fewer.' })

  const contactName = String(req.body?.contactName ?? '').trim() || null
  const email = String(req.body?.email ?? '').trim().toLowerCase() || null
  const phone = String(req.body?.phone ?? '').trim() || null
  const address = String(req.body?.address ?? '').trim() || null
  const website = String(req.body?.website ?? '').trim() || null
  const notes = String(req.body?.notes ?? '').trim() || null

  if (email && !isValidEmail(email)) return res.status(400).json({ message: 'Enter a valid email address.' })

  try {
    const supplier = await prisma.supplier.update({
      where: { id: supplierId },
      data: { name, contactName, email, phone, address, website, notes, contact: existing.contactId ? { update: { name: contactName || name, company: name, email, phone, notes } } : { create: { organisationId, name: contactName || name, company: name, email, phone, notes, source: 'SUPPLIER_DIRECTORY' } } },
      select: { id: true, name: true, contactName: true, email: true, phone: true, address: true, website: true, notes: true, active: true, archivedAt: true, createdAt: true, updatedAt: true },
    })
    return res.json({ supplier })
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') {
      return res.status(409).json({ message: 'A supplier with this name already exists.' })
    }
    throw error
  }
})

app.post('/api/suppliers/:id/archive', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace before managing suppliers.' })

  const supplierId = String(req.params.id ?? '')
  const existing = await prisma.supplier.findFirst({ where: { id: supplierId, organisationId } })
  if (!existing) return res.status(404).json({ message: 'Supplier not found.' })
  if (existing.archivedAt !== null) return res.status(409).json({ message: 'This supplier is already archived.' })

  const linkedItems = await prisma.serviceItem.count({ where: { organisationId, supplierName: existing.name, active: true } })
  if (linkedItems > 0) {
    return res.status(409).json({ message: 'This supplier has linked service items and cannot be archived. Update or remove those items first.' })
  }

  const supplier = await prisma.supplier.update({
    where: { id: supplierId },
    data: { archivedAt: new Date(), contact: existing.contactId ? { update: { archivedAt: new Date() } } : undefined },
    select: { id: true, name: true, contactName: true, email: true, phone: true, address: true, website: true, notes: true, active: true, archivedAt: true, createdAt: true, updatedAt: true },
  })

  res.json({ supplier })
})

app.post('/api/suppliers/:id/restore', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace before managing suppliers.' })

  const supplierId = String(req.params.id ?? '')
  const existing = await prisma.supplier.findFirst({ where: { id: supplierId, organisationId } })
  if (!existing) return res.status(404).json({ message: 'Supplier not found.' })

  const supplier = await prisma.supplier.update({
    where: { id: supplierId },
    data: { archivedAt: null, contact: existing.contactId ? { update: { archivedAt: null } } : undefined },
    select: { id: true, name: true, contactName: true, email: true, phone: true, address: true, website: true, notes: true, active: true, archivedAt: true, createdAt: true, updatedAt: true },
  })

  res.json({ supplier })
})

app.get('/api/price-lists', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const priceLists = await prisma.priceList.findMany({
    where: { organisationId },
    orderBy: [{ active: 'desc' }, { name: 'asc' }],
  })
  res.json({ priceLists: priceLists.map((item) => ({
    ...item,
    discountValue: Number(item.discountValue),
    minOrderValue: item.minOrderValue === null ? null : Number(item.minOrderValue),
  })) })
})

app.post('/api/price-lists', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const entitlements = await getEntitlements(organisationId)
  if (!featureAllowed(entitlements, 'priceLists')) return res.status(403).json({ message: featureUnavailableMessage('priceLists', 'Wholesale price lists'), code: PLAN_FEATURE_CODE })

  const name = String(req.body?.name ?? '').trim()
  const discountType = String(req.body?.discountType ?? '').toUpperCase()
  const discountValue = Number(req.body?.discountValue)
  const minOrderValue = req.body?.minOrderValue === '' || req.body?.minOrderValue === null || req.body?.minOrderValue === undefined
    ? null
    : Number(req.body.minOrderValue)
  const organisation = await prisma.organisation.findUnique({ where: { id: organisationId }, select: { currency: true } })
  const currency = String(req.body?.currency ?? organisation?.currency ?? 'KES').trim().toUpperCase()
  if (!name || name.length > 100) return res.status(400).json({ message: 'Enter a price list name (up to 100 characters).' })
  if (!['PERCENT', 'FIXED'].includes(discountType) || !Number.isFinite(discountValue) || discountValue <= 0 || (discountType === 'PERCENT' && discountValue > 100)) {
    return res.status(400).json({ message: 'Enter a valid discount type and value.' })
  }
  if (minOrderValue !== null && (!Number.isFinite(minOrderValue) || minOrderValue < 0)) return res.status(400).json({ message: 'Minimum order value must be a non-negative number.' })
  if (!/^[A-Z]{3}$/.test(currency)) return res.status(400).json({ message: 'Enter a valid three-letter currency code.' })
  try {
    const priceList = await prisma.priceList.create({
      data: {
        organisationId,
        name,
        description: String(req.body?.description ?? '').trim().slice(0, 1000) || null,
        currency,
        discountType,
        discountValue,
        minOrderValue,
        active: req.body?.active !== false,
      },
    })
    res.status(201).json({ priceList: { ...priceList, discountValue: Number(priceList.discountValue), minOrderValue: priceList.minOrderValue === null ? null : Number(priceList.minOrderValue) } })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return res.status(409).json({ message: 'A price list with that name already exists.' })
    throw error
  }
})

app.put('/api/price-lists/:id', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const entitlements = await getEntitlements(organisationId)
  if (!featureAllowed(entitlements, 'priceLists')) return res.status(403).json({ message: featureUnavailableMessage('priceLists', 'Wholesale price lists'), code: PLAN_FEATURE_CODE })
  const existing = await prisma.priceList.findFirst({ where: { id: String(req.params.id), organisationId } })
  if (!existing) return res.status(404).json({ message: 'Price list not found.' })
  const name = String(req.body?.name ?? existing.name).trim()
  const discountType = String(req.body?.discountType ?? existing.discountType).toUpperCase()
  const discountValue = Number(req.body?.discountValue ?? existing.discountValue)
  const minOrderValue = req.body?.minOrderValue === undefined
    ? (existing.minOrderValue === null ? null : Number(existing.minOrderValue))
    : req.body.minOrderValue === null || req.body.minOrderValue === '' ? null : Number(req.body.minOrderValue)
  const currency = String(req.body?.currency ?? existing.currency).trim().toUpperCase()
  if (!name || name.length > 100) return res.status(400).json({ message: 'Enter a price list name (up to 100 characters).' })
  if (!['PERCENT', 'FIXED'].includes(discountType) || !Number.isFinite(discountValue) || discountValue <= 0 || (discountType === 'PERCENT' && discountValue > 100)) {
    return res.status(400).json({ message: 'Enter a valid discount type and value.' })
  }
  if (minOrderValue !== null && (!Number.isFinite(minOrderValue) || minOrderValue < 0)) return res.status(400).json({ message: 'Minimum order value must be a non-negative number.' })
  if (!/^[A-Z]{3}$/.test(currency)) return res.status(400).json({ message: 'Enter a valid three-letter currency code.' })
  try {
    const priceList = await prisma.priceList.update({
      where: { id: existing.id },
      data: {
        name,
        description: req.body?.description === undefined ? existing.description : String(req.body.description).trim().slice(0, 1000) || null,
        currency,
        discountType,
        discountValue,
        minOrderValue,
        active: req.body?.active === undefined ? existing.active : req.body.active === true,
      },
    })
    res.json({ priceList: { ...priceList, discountValue: Number(priceList.discountValue), minOrderValue: priceList.minOrderValue === null ? null : Number(priceList.minOrderValue) } })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return res.status(409).json({ message: 'A price list with that name already exists.' })
    throw error
  }
})

app.delete('/api/price-lists/:id', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const priceList = await prisma.priceList.findFirst({ where: { id: String(req.params.id), organisationId } })
  if (!priceList) return res.status(404).json({ message: 'Price list not found.' })
  const inUse = await prisma.quote.count({ where: { organisationId, priceListId: priceList.id, status: { not: 'DRAFT' } } })
  if (inUse > 0) return res.status(409).json({ message: 'This price list is used by an active quote and cannot be deleted.' })
  await prisma.priceList.delete({ where: { id: priceList.id } })
  res.json({ success: true })
})

async function verifiedSupplierProfileForOrganisation(organisationId: string) {
  return prisma.marketplaceProfile.findFirst({
    where: { organisationId, role: { in: ['SUPPLIER', 'BOTH'] }, verificationStatus: 'VERIFIED' },
    select: { id: true },
  })
}

app.get('/api/service-items', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  await ensureIndustryDefaults(organisationId)
  const items = await prisma.serviceItem.findMany({ where: { organisationId, active: true }, orderBy: [{ category: 'asc' }, { name: 'asc' }] })
  // Allowed categories travel with the list so the editor can offer them as a choice.
  // The context already includes categories the business uses but its pack does not
  // (legacy items), and never includes a category that belongs to another pack.
  const { categories } = await catalogueCategoryContext(organisationId)
  res.json({
    items: items.map((item) => ({ ...item, defaultPrice: Number(item.defaultPrice), defaultTaxRate: item.defaultTaxRate === null ? null : Number(item.defaultTaxRate), costPrice: item.costPrice === null ? null : Number(item.costPrice) })),
    categories,
  })
})

app.post('/api/service-items', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const name = String(req.body?.name ?? '').trim()
  const rawCategory = String(req.body?.category ?? '').trim()
  const kind = String(req.body?.kind ?? 'SERVICE').toUpperCase()
  const description = String(req.body?.description ?? '').trim() || null
  const unit = String(req.body?.unit ?? 'job').trim() || 'job'
  const defaultPrice = Number(req.body?.defaultPrice ?? 0)
  const rawTaxRate = req.body?.defaultTaxRate
  const defaultTaxRate = rawTaxRate === '' || rawTaxRate === null || rawTaxRate === undefined ? null : Number(rawTaxRate)
  const sku = req.body?.sku ? String(req.body.sku).trim() || null : null
  const isbn = req.body?.isbn ? String(req.body.isbn).trim() || null : null
  const publisher = req.body?.publisher ? String(req.body.publisher).trim() || null : null
  const subcategory = req.body?.subcategory ? String(req.body.subcategory).trim() || null : null
  const supplierName = req.body?.supplierName ? String(req.body.supplierName).trim() || null : null
  const supplierSku = req.body?.supplierSku ? String(req.body.supplierSku).trim() || null : null
  const costPrice = req.body?.costPrice !== undefined && req.body.costPrice !== null && req.body.costPrice !== '' ? Number(req.body.costPrice) : null
  const imageUrl = req.body?.imageUrl ? String(req.body.imageUrl).trim() || null : null
  const gradeLevel = req.body?.gradeLevel ? String(req.body.gradeLevel).trim() || null : null
  const variant = req.body?.variant ? String(req.body.variant).trim() || null : null
  const barcode = req.body?.barcode ? String(req.body.barcode).trim() || null : null
  const trackStock = req.body?.trackStock === true
  const stockQty = req.body?.stockQty !== undefined && req.body.stockQty !== null && req.body.stockQty !== '' ? Number(req.body.stockQty) : null
  const reorderLevel = req.body?.reorderLevel !== undefined && req.body.reorderLevel !== null && req.body.reorderLevel !== '' ? Number(req.body.reorderLevel) : null
  const rawMarketplaceListed = req.body?.marketplaceListed
  if (rawMarketplaceListed !== undefined && typeof rawMarketplaceListed !== 'boolean') return res.status(400).json({ message: 'Marketplace listing visibility must be true or false.' })
  const marketplaceListed = rawMarketplaceListed === true
  if (!name || !['SERVICE', 'PRODUCT'].includes(kind)) return res.status(400).json({ message: 'Enter a valid name and service or product type.' })
  if (marketplaceListed && !(await verifiedSupplierProfileForOrganisation(organisationId))) {
    return res.status(403).json({ message: 'A verified supplier profile is required before publishing marketplace listings.' })
  }
  // A new item may only go into a category that belongs to this business's industry.
  const categoryContext = await catalogueCategoryContext(organisationId)
  const categoryCheck = checkCatalogueCategory(categoryContext.pack, rawCategory, { kind, businessTypeMissing: categoryContext.businessTypeMissing })
  if (!categoryCheck.ok) return res.status(400).json({ message: categoryCheck.message })
  const category = categoryCheck.category
  if (!Number.isFinite(defaultPrice) || defaultPrice < 0) return res.status(400).json({ message: 'Enter a valid non-negative price.' })
  if (defaultTaxRate !== null && (!Number.isFinite(defaultTaxRate) || defaultTaxRate < 0 || defaultTaxRate > 100)) return res.status(400).json({ message: 'Tax rate must be between 0 and 100.' })
  if (costPrice !== null && (!Number.isFinite(costPrice) || costPrice < 0)) return res.status(400).json({ message: 'Cost price must be a valid non-negative number.' })
  if (stockQty !== null && (!Number.isFinite(stockQty) || stockQty < 0 || !Number.isInteger(stockQty))) return res.status(400).json({ message: 'Stock quantity must be a valid non-negative integer.' })
  if (reorderLevel !== null && (!Number.isFinite(reorderLevel) || reorderLevel < 0 || !Number.isInteger(reorderLevel))) return res.status(400).json({ message: 'Reorder level must be a valid non-negative integer.' })
  try {
    const item = await prisma.serviceItem.create({ data: { organisationId, name, category, kind, description, unit, defaultPrice, defaultTaxRate, sku, isbn, publisher, subcategory, supplierName, supplierSku, costPrice, imageUrl, gradeLevel, variant, barcode, trackStock, stockQty, reorderLevel, marketplaceListed, isStarter: false } })
    res.status(201).json({ item: { ...item, defaultPrice: Number(item.defaultPrice), defaultTaxRate: item.defaultTaxRate === null ? null : Number(item.defaultTaxRate), costPrice: item.costPrice === null ? null : Number(item.costPrice) } })
  } catch {
    res.status(409).json({ message: 'A service or product with that name already exists in this category.' })
  }
})

app.put('/api/service-items/:id', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const itemId = String(req.params.id ?? '')
  const existing = await prisma.serviceItem.findFirst({ where: { id: itemId, organisationId } })
  if (!existing) return res.status(404).json({ message: 'Service or product not found.' })
  const name = String(req.body?.name ?? '').trim()
  const category = String(req.body?.category ?? '').trim()
  const kind = String(req.body?.kind ?? '').toUpperCase()
  const description = String(req.body?.description ?? '').trim() || null
  const unit = String(req.body?.unit ?? 'job').trim() || 'job'
  const defaultPrice = Number(req.body?.defaultPrice ?? 0)
  const rawTaxRate = req.body?.defaultTaxRate
  const defaultTaxRate = rawTaxRate === '' || rawTaxRate === null || rawTaxRate === undefined ? null : Number(rawTaxRate)
  const sku = req.body?.sku ? String(req.body.sku).trim() || null : null
  const isbn = req.body?.isbn ? String(req.body.isbn).trim() || null : null
  const publisher = req.body?.publisher ? String(req.body.publisher).trim() || null : null
  const subcategory = req.body?.subcategory ? String(req.body.subcategory).trim() || null : null
  const supplierName = req.body?.supplierName ? String(req.body.supplierName).trim() || null : null
  const supplierSku = req.body?.supplierSku ? String(req.body.supplierSku).trim() || null : null
  const costPrice = req.body?.costPrice !== undefined && req.body.costPrice !== null && req.body.costPrice !== '' ? Number(req.body.costPrice) : null
  const imageUrl = req.body?.imageUrl ? String(req.body.imageUrl).trim() || null : null
  const gradeLevel = req.body?.gradeLevel ? String(req.body.gradeLevel).trim() || null : null
  const variant = req.body?.variant ? String(req.body.variant).trim() || null : null
  const barcode = req.body?.barcode ? String(req.body.barcode).trim() || null : null
  const trackStock = req.body?.trackStock === true
  const stockQty = req.body?.stockQty !== undefined && req.body.stockQty !== null && req.body.stockQty !== '' ? Number(req.body.stockQty) : null
  const reorderLevel = req.body?.reorderLevel !== undefined && req.body.reorderLevel !== null && req.body.reorderLevel !== '' ? Number(req.body.reorderLevel) : null
  const rawMarketplaceListed = req.body?.marketplaceListed
  if (rawMarketplaceListed !== undefined && typeof rawMarketplaceListed !== 'boolean') return res.status(400).json({ message: 'Marketplace listing visibility must be true or false.' })
  const marketplaceListed = rawMarketplaceListed === undefined ? existing.marketplaceListed : rawMarketplaceListed
  if (!name || !category || !['SERVICE', 'PRODUCT'].includes(kind)) return res.status(400).json({ message: 'Enter a name, category, and valid service or product type.' })
  if (marketplaceListed && !existing.marketplaceListed && !(await verifiedSupplierProfileForOrganisation(organisationId))) {
    return res.status(403).json({ message: 'A verified supplier profile is required before publishing marketplace listings.' })
  }
  // The category must belong to this business's industry, or be one the business already uses.
  const categoryContext = await catalogueCategoryContext(organisationId)
  const categoryCheck = checkCatalogueCategory(categoryContext.pack, category, { kind, existingCategories: categoryContext.existing, businessTypeMissing: categoryContext.businessTypeMissing })
  if (!categoryCheck.ok) return res.status(400).json({ message: categoryCheck.message })
  if (!Number.isFinite(defaultPrice) || defaultPrice < 0) return res.status(400).json({ message: 'Enter a valid non-negative price.' })
  if (defaultTaxRate !== null && (!Number.isFinite(defaultTaxRate) || defaultTaxRate < 0 || defaultTaxRate > 100)) return res.status(400).json({ message: 'Tax rate must be between 0 and 100.' })
  if (costPrice !== null && (!Number.isFinite(costPrice) || costPrice < 0)) return res.status(400).json({ message: 'Cost price must be a valid non-negative number.' })
  if (stockQty !== null && (!Number.isFinite(stockQty) || stockQty < 0 || !Number.isInteger(stockQty))) return res.status(400).json({ message: 'Stock quantity must be a valid non-negative integer.' })
  if (reorderLevel !== null && (!Number.isFinite(reorderLevel) || reorderLevel < 0 || !Number.isInteger(reorderLevel))) return res.status(400).json({ message: 'Reorder level must be a valid non-negative integer.' })
  try {
    const item = await prisma.serviceItem.update({ where: { id: itemId }, data: { name, category: categoryCheck.category, kind, description, unit, defaultPrice, defaultTaxRate, sku, isbn, publisher, subcategory, supplierName, supplierSku, costPrice, imageUrl, gradeLevel, variant, barcode, trackStock, stockQty, reorderLevel, marketplaceListed, isStarter: existing.isStarter } })
    res.json({ item: { ...item, defaultPrice: Number(item.defaultPrice), defaultTaxRate: item.defaultTaxRate === null ? null : Number(item.defaultTaxRate), costPrice: item.costPrice === null ? null : Number(item.costPrice) } })
  } catch {
    res.status(409).json({ message: 'A service or product with that name already exists in this category.' })
  }
})

app.delete('/api/service-items/:id', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const result = await prisma.serviceItem.updateMany({ where: { id: String(req.params.id ?? ''), organisationId }, data: { active: false } })
  if (!result.count) return res.status(404).json({ message: 'Service or product not found.' })
  res.json({ success: true })
})

app.get('/api/service-items/:id/variants', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const item = await prisma.serviceItem.findFirst({ where: { id: String(req.params.id), organisationId } })
  if (!item) return res.status(404).json({ message: 'Service or product not found.' })
  if (item.kind !== 'PRODUCT') return res.status(400).json({ message: 'Variants can only be managed for products.' })
  const variants = await prisma.productVariant.findMany({ where: { serviceItemId: item.id }, orderBy: { name: 'asc' } })
  res.json({ variants: variants.map((variant) => ({ ...variant, defaultPrice: Number(variant.defaultPrice) })) })
})

app.post('/api/service-items/:id/variants', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const item = await prisma.serviceItem.findFirst({ where: { id: String(req.params.id), organisationId } })
  if (!item) return res.status(404).json({ message: 'Service or product not found.' })
  if (item.kind !== 'PRODUCT') return res.status(400).json({ message: 'Variants can only be managed for products.' })
  const name = String(req.body?.name ?? '').trim()
  const defaultPrice = Number(req.body?.defaultPrice)
  if (!name || name.length > 100 || !Number.isFinite(defaultPrice) || defaultPrice < 0) return res.status(400).json({ message: 'Enter a variant name and a valid non-negative price.' })
  const attributes = req.body?.attributes === undefined ? {} : req.body.attributes
  if (!attributes || typeof attributes !== 'object' || Array.isArray(attributes)) return res.status(400).json({ message: 'Variant attributes must be a JSON object.' })
  try {
    const variant = await prisma.productVariant.create({
      data: { serviceItemId: item.id, name, sku: String(req.body?.sku ?? '').trim() || null, defaultPrice, attributes },
    })
    res.status(201).json({ variant: { ...variant, defaultPrice: Number(variant.defaultPrice) } })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return res.status(409).json({ message: 'A variant with that name already exists for this item.' })
    throw error
  }
})

app.put('/api/service-items/:id/variants/:variantId', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const variant = await prisma.productVariant.findFirst({
    where: { id: String(req.params.variantId), serviceItemId: String(req.params.id), serviceItem: { organisationId } },
  })
  if (!variant) return res.status(404).json({ message: 'Variant not found.' })
  const name = String(req.body?.name ?? variant.name).trim()
  const defaultPrice = Number(req.body?.defaultPrice ?? variant.defaultPrice)
  if (!name || name.length > 100 || !Number.isFinite(defaultPrice) || defaultPrice < 0) return res.status(400).json({ message: 'Enter a variant name and a valid non-negative price.' })
  const attributes = req.body?.attributes === undefined ? variant.attributes : req.body.attributes
  if (!attributes || typeof attributes !== 'object' || Array.isArray(attributes)) return res.status(400).json({ message: 'Variant attributes must be a JSON object.' })
  try {
    const updated = await prisma.productVariant.update({
      where: { id: variant.id },
      data: { name, sku: req.body?.sku === undefined ? variant.sku : String(req.body.sku).trim() || null, defaultPrice, attributes },
    })
    res.json({ variant: { ...updated, defaultPrice: Number(updated.defaultPrice) } })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return res.status(409).json({ message: 'A variant with that name already exists for this item.' })
    throw error
  }
})

app.delete('/api/service-items/:id/variants/:variantId', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const variant = await prisma.productVariant.findFirst({
    where: { id: String(req.params.variantId), serviceItemId: String(req.params.id), serviceItem: { organisationId } },
    select: { id: true },
  })
  if (!variant) return res.status(404).json({ message: 'Variant not found.' })
  await prisma.productVariant.delete({ where: { id: variant.id } })
  res.json({ success: true })
})

// ---- Structured CSV imports and exports (contacts, suppliers, catalogue) ----
type TransferKind = 'customers' | 'suppliers' | 'catalogue'
type TransferRecord = Record<string, unknown>
type TransferRow = { row: number; action: 'CREATE' | 'UPDATE' | 'SKIP' | 'ERROR'; match?: string; changes?: string[]; errors: string[]; data?: Record<string, unknown>; existingId?: string; rejectedCategory?: string; allowedCategories?: string[] }
const transferColumns: Record<TransferKind, string[]> = {
  customers: ['name', 'email', 'phone'],
  suppliers: ['name', 'contact_name', 'email', 'phone', 'address', 'website', 'notes'],
  catalogue: ['name', 'kind', 'category', 'subcategory', 'description', 'unit', 'sku', 'isbn', 'barcode', 'default_price', 'tax_rate', 'cost_price', 'supplier_name', 'supplier_sku', 'track_stock', 'reorder_level'],
}
const transferText = (row: TransferRecord, key: string) => String(row[key] ?? '').trim()
const transferOptional = (row: TransferRecord, key: string) => transferText(row, key) || null
const transferNumber = (row: TransferRecord, key: string) => {
  const value = transferText(row, key)
  if (!value) return null
  const number = Number(value)
  return Number.isFinite(number) ? number : Number.NaN
}
const transferEmail = (row: TransferRecord) => transferOptional(row, 'email')?.toLowerCase() ?? null
const transferKey = (value: string | null | undefined) => (value ?? '').trim().toLocaleLowerCase()
// The allowed categories travel with the catalogue rows so the importer validates rows the
// same way the item form does. `businessTypeMissing` asks the business for its type first.
type CatalogueCategoryRules = { pack: ReturnType<typeof genericIndustryPack>; existing: string[]; businessTypeMissing: boolean; categories: string[] }
// A category the file used but the business's pack does not define. The importer shows
// each one once so the owner can map it to one of their own categories.
type CatalogueCategoryIssue = { category: string; count: number; kinds: Array<'SERVICE' | 'PRODUCT'>; reason: string; suggested: string | null }
// One line of an import error file: enough of the original row to be re-uploaded after fixing.
type TransferIssue = { row: number; errors: string[]; data: Record<string, unknown>; rejectedCategory?: string; allowedCategories?: string[] }
// Columns the error file adds beside the original row. They are ignored if the corrected file is uploaded again.
const transferIssueColumns = ['row', 'rejected_category', 'allowed_categories', 'errors']
const transferMaxText = 100
const transferMaxMapEntries = 200
// Mapping keys are the category text exactly as a person would type it: trimmed, lower case, single spaces.
const transferCategoryKey = (value: unknown) => String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ')
function transferCategoryMap(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const map: Record<string, string> = {}
  for (const [from, to] of Object.entries(raw as Record<string, unknown>).slice(0, transferMaxMapEntries)) {
    const key = transferCategoryKey(from)
    const value = typeof to === 'string' ? to.trim().slice(0, transferMaxText) : ''
    if (key && value) map[key] = value
  }
  return map
}
function transferRows(kind: TransferKind, records: TransferRecord[], existing: Array<Record<string, any>>, catalogueRules: CatalogueCategoryRules | null, categoryMap: Record<string, string> = {}): TransferRow[] {
  const seen = new Set<string>()
  return records.map((row, index) => {
    const errors: string[] = []
    const name = transferText(row, 'name')
    if (!name) errors.push('Name is required.')
    if (name.length > 200) errors.push('Name must be 200 characters or fewer.')
    if (Object.values(row).some((value) => String(value ?? '').length > 5000)) errors.push('A cell exceeds the 5,000 character limit.')
    const email = transferEmail(row)
    if (email && !isValidEmail(email)) errors.push('Email is invalid.')
    const data: Record<string, unknown> = { name }
    let key = ''
    let match: Record<string, any> | undefined
    let rejectedCategory: string | undefined
    let allowedCategories: string[] | undefined
    if (kind === 'customers') {
      data.email = email; data.phone = transferOptional(row, 'phone')
      key = email ? `email:${email}` : data.phone ? `phone:${transferKey(String(data.phone))}` : ''
      match = existing.find((item) => email ? transferKey(item.email) === email : data.phone && transferKey(item.phone) === transferKey(String(data.phone)))
    } else if (kind === 'suppliers') {
      data.contactName = transferOptional(row, 'contact_name'); data.email = email; data.phone = transferOptional(row, 'phone'); data.address = transferOptional(row, 'address'); data.website = transferOptional(row, 'website'); data.notes = transferOptional(row, 'notes')
      key = `name:${transferKey(name)}`; match = existing.find((item) => transferKey(item.name) === transferKey(name))
    } else {
      const itemKind = (transferText(row, 'kind') || 'PRODUCT').toUpperCase()
      // May be replaced below by the pack's own spelling of the category.
      let category = transferText(row, 'category')
      const price = transferNumber(row, 'default_price'), tax = transferNumber(row, 'tax_rate'), cost = transferNumber(row, 'cost_price'), reorder = transferNumber(row, 'reorder_level')
      if (!category) errors.push('Category is required.')
      if (category.length > 100) errors.push('Category must be 100 characters or fewer.')
      if (!['PRODUCT', 'SERVICE'].includes(itemKind)) errors.push('Kind must be PRODUCT or SERVICE.')
      // The category has to belong to this business's industry (or be one it already uses).
      // When it does, the pack's own spelling is saved, so "textbooks" lands on "Textbooks"
      // and a re-imported file matches the rows it originally came from.
      // A category the owner mapped to one of their own (in the mapping step, or by editing
      // the row in the error file) is checked as if the file had used that category all along.
      if (category && category.length <= 100 && kind === 'catalogue') {
        const originalCategory = category
        const mapped = categoryMap[transferCategoryKey(category)]
        const allowed = catalogueRules?.businessTypeMissing ? [] : (catalogueRules?.categories ?? [])
        const categoryCheck = checkCatalogueCategory(catalogueRules?.pack, mapped ?? category, { kind: itemKind, existingCategories: catalogueRules?.existing ?? [], businessTypeMissing: catalogueRules?.businessTypeMissing })
        if (categoryCheck.ok) category = categoryCheck.category
        else {
          errors.push(mapped ? `The category “${mapped}” is not one of your categories either. ${categoryCheck.message}` : categoryCheck.message)
          rejectedCategory = mapped ?? originalCategory
          allowedCategories = allowed
        }
      }
      if (price === null || Number.isNaN(price) || price < 0) errors.push('Default price must be a non-negative number.')
      if (tax !== null && (Number.isNaN(tax) || tax < 0 || tax > 100)) errors.push('Tax rate must be between 0 and 100.')
      if (cost !== null && (Number.isNaN(cost) || cost < 0)) errors.push('Cost price must be a non-negative number.')
      if (reorder !== null && (Number.isNaN(reorder) || reorder < 0 || !Number.isInteger(reorder))) errors.push('Reorder level must be a non-negative whole number.')
      const trackStockText = transferText(row, 'track_stock').toLowerCase()
      if (trackStockText && !['true', 'false', 'yes', 'no', '1', '0'].includes(trackStockText)) errors.push('Track stock must be true or false.')
      Object.assign(data, { kind: itemKind, category, subcategory: transferOptional(row, 'subcategory'), description: transferOptional(row, 'description'), unit: transferText(row, 'unit') || (itemKind === 'PRODUCT' ? 'each' : 'job'), defaultPrice: price ?? 0, defaultTaxRate: tax, costPrice: cost, sku: transferOptional(row, 'sku'), isbn: transferOptional(row, 'isbn'), barcode: transferOptional(row, 'barcode'), supplierName: transferOptional(row, 'supplier_name'), supplierSku: transferOptional(row, 'supplier_sku'), trackStock: ['true', 'yes', '1'].includes(trackStockText), reorderLevel: reorder, stockQty: null, isStarter: false })
      key = data.sku ? `sku:${transferKey(String(data.sku))}` : `item:${transferKey(category)}:${transferKey(name)}`
      match = existing.find((item) => data.sku ? transferKey(item.sku) === transferKey(String(data.sku)) : transferKey(item.category) === transferKey(category) && transferKey(item.name) === transferKey(name))
    }
    const matches = key ? existing.filter((item) => {
      if (kind === 'customers') return key.startsWith('email:') ? transferKey(item.email) === email : key.startsWith('phone:') && transferKey(item.phone) === transferKey(String(data.phone ?? ''))
      if (kind === 'suppliers') return transferKey(item.name) === transferKey(name)
      return data.sku ? transferKey(item.sku) === transferKey(String(data.sku)) : transferKey(item.category) === transferKey(String(data.category)) && transferKey(item.name) === transferKey(name)
    }) : []
    if (matches.length > 1) errors.push('More than one existing record matches this key. Resolve duplicates in the list before importing this row.')
    else if (matches.length === 1) match = matches[0]
    if (key && seen.has(key)) errors.push('This row repeats an import match key used earlier in the file.')
    if (key) seen.add(key)
    if (errors.length) return { row: index + 2, action: 'ERROR', errors, data: { ...row }, ...(rejectedCategory !== undefined ? { rejectedCategory, allowedCategories } : {}) }
    if (match) {
      const changes = Object.entries(data).filter(([field, next]) => field !== 'stockQty' && String(next ?? '') !== String(match[field] ?? '') && !(typeof next === 'number' && match[field] !== null && Number(match[field]) === next))
        .map(([field, next]) => `${field}: ${String(match[field] ?? 'empty')} → ${String(next ?? 'empty')}`)
      return { row: index + 2, action: 'SKIP', match: match.name, changes, errors: [], data, existingId: match.id }
    }
    return { row: index + 2, action: 'CREATE', errors: [], data }
  })
}
function transferCsv(columns: string[], rows: Array<Record<string, unknown>>) {
  const cell = (value: unknown) => {
    let text = value === null || value === undefined ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value)
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
    return `"${text.replaceAll('"', '""')}"`
  }
  return [columns.map(cell).join(','), ...rows.map((row) => columns.map((column) => cell(row[column])).join(','))].join('\r\n')
}
// Shared by the transfer endpoint that reads its rows from the JSON body and the error-file
// download, where the same rows travel in ?records= (GET downloads cannot carry a body).
function transferSource(req: Request, field: 'records' | 'categoryMap'): unknown {
  if (req.body && typeof req.body === 'object' && !Array.isArray(req.body) && (req.body as Record<string, unknown>)[field] !== undefined) return (req.body as Record<string, unknown>)[field]
  const raw = req.query?.[field]
  if (typeof raw !== 'string' || !raw) return undefined
  try { return JSON.parse(raw) } catch { return undefined }
}
async function prepareTransfer(req: Request, res: Response, kind: TransferKind) {
  const user = getRequestUser(req)
  if (!user) { res.status(401).json({ message: 'Unauthorized' }); return null }
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) { res.status(409).json({ message: 'Set up a business workspace first.' }); return null }
  const source = transferSource(req, 'records')
  if (!Array.isArray(source) || source.length < 1 || source.length > 1000 || source.some((record) => !record || typeof record !== 'object' || Array.isArray(record))) { res.status(400).json({ message: 'Upload between 1 and 1,000 CSV data rows.' }); return null }
  const records = source as TransferRecord[]
  const submitted = new Set(Object.keys(records[0]).map((field) => field.trim().toLowerCase()))
  const required = kind === 'customers' ? ['name'] : kind === 'suppliers' ? ['name'] : ['name', 'category', 'default_price']
  const missing = required.filter((column) => !submitted.has(column))
  if (missing.length) { res.status(400).json({ message: `CSV is missing required columns: ${missing.join(', ')}.` }); return null }
  // A corrected error file re-uploaded here carries its extra report columns; they are not record data.
  if (kind === 'catalogue') for (const record of records) for (const column of transferIssueColumns) delete record[column]
  const categoryMap = kind === 'catalogue' ? transferCategoryMap(transferSource(req, 'categoryMap')) : {}
  const mappedCategory = (row: TransferRecord) => {
    const mapped = categoryMap[transferCategoryKey(transferOptional(row, 'category'))]
    return mapped && mapped.length <= transferMaxText ? mapped : transferOptional(row, 'category')
  }
  const catalogueMatchWhere: PrismaTypes.ServiceItemWhereInput[] = records.map((row) => {
    const sku = transferOptional(row, 'sku')
    return sku ? { sku } : { name: { equals: transferText(row, 'name'), mode: 'insensitive' as const }, category: { equals: mappedCategory(row) ?? '', mode: 'insensitive' as const } }
  })
  const existing = kind === 'customers'
    ? await prisma.customer.findMany({ where: { organisationId, OR: records.flatMap((row) => [transferEmail(row) ? { email: { equals: transferEmail(row), mode: 'insensitive' as const } } : null, transferOptional(row, 'phone') ? { phone: transferOptional(row, 'phone')! } : null].filter((item): item is NonNullable<typeof item> => item !== null)) } })
    : kind === 'suppliers'
      ? await prisma.supplier.findMany({ where: { organisationId, OR: records.map((row) => ({ name: { equals: transferText(row, 'name'), mode: 'insensitive' as const } })) } })
      : await prisma.serviceItem.findMany({ where: { organisationId, OR: catalogueMatchWhere } })
  let catalogueRules: CatalogueCategoryRules | null = null
  let categories: Array<{ name: string; kinds: Array<'SERVICE' | 'PRODUCT'>; stale?: true }> = []
  if (kind === 'catalogue') {
    const context = await catalogueCategoryContext(organisationId)
    // Rows already filed under a category this business uses stay importable, so an exported file can be re-imported unchanged.
    // A category from another pack that an old item still uses is listed for the editor but refused on save, so it is not offerable here.
    categories = context.categories.filter((option) => !option.stale)
    catalogueRules = { pack: context.pack, existing: context.existing, businessTypeMissing: context.businessTypeMissing, categories: categories.map((option) => option.name) }
  }
  // First pass with only the mapping the owner chose.
  let rows = transferRows(kind, records, existing, catalogueRules, categoryMap)
  if (kind === 'catalogue' && catalogueRules) {
    // A row whose only problem is its category can be fixed in one click: offer the category as a mapping target.
    const categoryKey = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ')
    const offered = new Set(categories.map((option) => categoryKey(option.name)))
    const kindById = new Map(categories.flatMap((option) => option.kinds.map((optionKind) => [`${categoryKey(option.name)}:${optionKind}`, option.name] as const)))
    for (const row of rows) {
      if (row.action !== 'ERROR' || row.rejectedCategory === undefined || !row.data) continue
      const raw = transferText(row.data, 'category')
      const rowKind = (transferText(row.data, 'kind') || 'PRODUCT').toUpperCase() === 'SERVICE' ? 'SERVICE' : 'PRODUCT'
      if (!raw || raw.length > transferMaxText || offered.has(categoryKey(raw)) || categoryMap[transferCategoryKey(raw)]) continue
      const ownName = kindById.get(`${categoryKey(raw)}:${rowKind}`)
      if (!ownName) continue
      categoryMap[transferCategoryKey(raw)] = ownName
      rows = transferRows(kind, records, existing, catalogueRules, categoryMap)
    }
  }
  return { user, organisationId, rows, kind, categories, categoryMap }
}
// One grouping of file categories that the business's pack does not recognise, with the
// rows it affects and — when the file uses it for one kind only — a category of the
// business's own that fits that kind, offered as a pre-selected mapping when the names
// differ only in spelling ("Cleaning Services" -> "Cleaning services", "Cleaning service" -> "Cleaning services").
function transferCategoryIssues(rows: TransferRow[], categories: Array<{ name: string; kinds: Array<'SERVICE' | 'PRODUCT'> }>, categoryMap: Record<string, string>): CatalogueCategoryIssue[] {
  const issues = new Map<string, CatalogueCategoryIssue>()
  const kindSet = new Map<string, Set<'SERVICE' | 'PRODUCT'>>()
  const mappedHere = new Set<string>()
  for (const row of rows) {
    if (row.action !== 'ERROR' || row.rejectedCategory === undefined || !row.data) continue
    // The category the file tried to use: an unmapped row names it directly; a mapped row that still
    // failed names its mapping target as rejected, and the file's own text is in data.category.
    const key = transferCategoryKey(transferText(row.data, 'category'))
    // The owner already chose a target for this category and the rows still fail: the problem is
    // the target, so it is not offered for picking again (the error on each row says why).
    if (categoryMap[key]) { mappedHere.add(key); continue }
    if (transferCategoryKey(row.rejectedCategory) !== key) continue
    const raw = transferText(row.data, 'category')
    if (!raw || raw.length > transferMaxText) continue
    const rowKind = (transferText(row.data, 'kind') || 'PRODUCT').toUpperCase() === 'SERVICE' ? 'SERVICE' : 'PRODUCT'
    const existing = issues.get(key)
    if (existing) { existing.count += 1; kindSet.get(key)!.add(rowKind); continue }
    issues.set(key, { category: raw, count: 1, kinds: [rowKind], reason: row.errors.find((message) => message.toLowerCase().includes('category')) ?? row.errors[0] ?? '', suggested: null })
    kindSet.set(key, new Set([rowKind]))
  }
  const fold = (value: string) => transferCategoryKey(value).replace(/s$/, '')
  return [...issues.values()].filter((issue) => !mappedHere.has(transferCategoryKey(issue.category))).map((issue) => {
    const kinds = [...kindSet.get(transferCategoryKey(issue.category))!]
    const fitting = categories.filter((option) => kinds.every((kind) => option.kinds.includes(kind)))
    const suggested = fitting.find((option) => fold(option.name) === fold(issue.category)) ?? null
    return { ...issue, kinds, suggested: suggested?.name ?? null }
  })
}
app.get('/api/data-transfer/history', requireTeamRole('OWNER', 'ADMIN'), async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const history = await prisma.dataTransferAudit.findMany({ where: { organisationId }, orderBy: { createdAt: 'desc' }, take: 10, select: { id: true, actorName: true, module: true, operation: true, fileName: true, duplicateMode: true, createdCount: true, updatedCount: true, skippedCount: true, errorCount: true, recordCount: true, createdAt: true } })
  return res.json({ history })
})
for (const kind of ['customers', 'suppliers', 'catalogue'] as const) {
  app.post(`/api/data-transfer/${kind}/preview`, requireTeamRole('OWNER', 'ADMIN'), async (req, res) => {
    const prepared = await prepareTransfer(req, res, kind)
    if (!prepared) return
    const results = prepared.rows.map(({ row, action, match, changes, errors }) => ({ row, action, match, changes, errors }))
    return res.json({
      results,
      summary: { create: results.filter((row) => row.action === 'CREATE').length, update: results.filter((row) => row.action === 'SKIP').length, skip: 0, error: results.filter((row) => row.action === 'ERROR').length },
      // Catalogue only: the categories the owner can map unknown ones to, and the ones the file used that they cannot.
      ...(kind === 'catalogue' ? { categories: prepared.categories, categoryIssues: transferCategoryIssues(prepared.rows, prepared.categories, prepared.categoryMap), categoryMap: prepared.categoryMap } : {}),
    })
  })
  app.post(`/api/data-transfer/${kind}/apply`, requireTeamRole('OWNER', 'ADMIN'), async (req, res) => {
    const prepared = await prepareTransfer(req, res, kind)
    if (!prepared) return
    const duplicateMode = req.body?.duplicateMode === 'update' ? 'update' : 'skip'
    const applicable = prepared.rows.filter((row) => row.action !== 'ERROR' && (row.action === 'CREATE' || duplicateMode === 'update'))
    const skipped = prepared.rows.filter((row) => row.action === 'ERROR' || (row.action === 'SKIP' && duplicateMode === 'skip')).length
    const fileName = basename(String(req.body?.fileName ?? 'upload.csv')).slice(0, 160) || 'upload.csv'
    let created = 0, updated = 0
    await prisma.$transaction(async (tx) => {
      for (const row of applicable) {
        if (!row.data) continue
        if (kind === 'customers') {
          const data = { name: String(row.data.name), email: row.data.email as string | null, phone: row.data.phone as string | null }
          if (row.action === 'SKIP' && row.existingId && duplicateMode === 'update') { await tx.customer.update({ where: { id: row.existingId }, data: { ...data, contact: { update: { name: data.name, email: data.email, phone: data.phone } } } }); updated += 1 }
          else { await tx.customer.create({ data: { ...data, organisation: { connect: { id: prepared.organisationId } }, owner: { connect: { id: prepared.user.id } }, contact: { create: { organisation: { connect: { id: prepared.organisationId } }, name: data.name, email: data.email, phone: data.phone, source: 'IMPORT' } } } }); created += 1 }
        } else if (kind === 'suppliers') {
          const data = { name: String(row.data.name), contactName: row.data.contactName as string | null, email: row.data.email as string | null, phone: row.data.phone as string | null, address: row.data.address as string | null, website: row.data.website as string | null, notes: row.data.notes as string | null }
          if (row.action === 'SKIP' && row.existingId && duplicateMode === 'update') { await tx.supplier.update({ where: { id: row.existingId }, data: { ...data, contact: { update: { name: data.contactName || data.name, company: data.name, email: data.email, phone: data.phone, notes: data.notes } } } }); updated += 1 }
          else { await tx.supplier.create({ data: { ...data, organisation: { connect: { id: prepared.organisationId } }, contact: { create: { organisation: { connect: { id: prepared.organisationId } }, name: data.contactName || data.name, company: data.name, email: data.email, phone: data.phone, notes: data.notes, source: 'SUPPLIER_IMPORT' } } } }); created += 1 }
        } else {
          const data = row.data as any
          if (row.action === 'SKIP' && row.existingId && duplicateMode === 'update') { const updateData = Object.fromEntries(Object.entries(data).filter(([key]) => key !== 'stockQty')); await tx.serviceItem.update({ where: { id: row.existingId }, data: updateData as any }); updated += 1 }
          else { await tx.serviceItem.create({ data: { ...data, organisationId: prepared.organisationId, stockQty: null } }); created += 1 }
        }
      }
      await tx.dataTransferAudit.create({ data: { organisationId: prepared.organisationId, actorId: prepared.user.id, actorName: prepared.user.name, module: kind, operation: 'IMPORT', fileName, duplicateMode, createdCount: created, updatedCount: updated, skippedCount: skipped, errorCount: prepared.rows.filter((row) => row.action === 'ERROR').length } })
    })
    return res.json({ created, updated, skipped, errors: prepared.rows.filter((row) => row.action === 'ERROR').map(({ row, errors, data, rejectedCategory }) => ({ row, errors, rejectedCategory: rejectedCategory ?? null, data: data ?? {} })) })
  })
  app.get(`/api/data-transfer/${kind}/errors.csv`, requireTeamRole('OWNER', 'ADMIN'), async (req, res) => {
    // Built from the same validation the preview uses, so the file is exactly what a second upload would see.
    const prepared = await prepareTransfer(req, res, kind)
    if (!prepared) return
    const issues: TransferIssue[] = prepared.rows.filter((row) => row.action === 'ERROR').map(({ row, errors, data, rejectedCategory, allowedCategories }) => ({ row, errors, data: data ?? {}, ...(rejectedCategory !== undefined ? { rejectedCategory, allowedCategories } : {}) }))
    const issueColumns = ['row', 'rejected_category', 'allowed_categories', 'errors']
    // The report columns come first so the row number and reason sit next to each other in a spreadsheet;
    // the record's own columns follow unchanged, which is what makes the file re-uploadable.
    const csv = transferCsv([...issueColumns, ...transferColumns[kind]], issues.map((issue) => ({
      row: issue.row,
      rejected_category: issue.rejectedCategory ?? '',
      allowed_categories: (issue.allowedCategories ?? []).join('; '),
      errors: issue.errors.join('; '),
      ...Object.fromEntries(transferColumns[kind].map((column) => [column, issue.data[column] ?? ''])),
    })))
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', `attachment; filename="iquote-${kind}-import-errors.csv"`)
    return res.send(`\uFEFF${csv}`)
  })
  app.get(`/api/data-transfer/${kind}/template.csv`, requireTeamRole('OWNER', 'ADMIN'), async (req, res) => {
    const user = getRequestUser(req)
    if (!user) return res.status(401).json({ message: 'Unauthorized' })
    const organisationId = await getOrganisationId(user.id)
    if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
    const rows: Array<Record<string, unknown>> = []
    if (kind === 'catalogue') {
      // One sample line per category this business may use, so the template itself answers
      // "which categories can I put in the category column?". Replace the sample names.
      const context = await catalogueCategoryContext(organisationId)
      const sample = new Map<string, { kind: 'SERVICE' | 'PRODUCT'; unit: string }>()
      for (const option of context.categories) {
        if (option.stale || sample.has(option.name)) continue
        const kindFor = option.kinds.includes('SERVICE') ? 'SERVICE' : 'PRODUCT'
        sample.set(option.name, { kind: kindFor, unit: kindFor === 'SERVICE' ? 'job' : 'each' })
      }
      for (const [category, { kind: itemKind, unit }] of sample) rows.push({ name: [itemKind === 'SERVICE' ? 'Example service' : 'Example product', category].join(' — '), kind: itemKind, category, unit, default_price: 0 })
    } else {
      // Contacts: one example line in the first row with every column filled.
      rows.push({ name: kind === 'customers' ? 'Amina Otieno' : 'Textbook House', ...(kind === 'customers' ? { email: 'amina@example.com', phone: '+254700000000' } : { contact_name: 'Peter', email: 'orders@example.com', phone: '+254700000001', address: 'Nairobi', website: 'https://example.com', notes: 'Main supplier' }) })
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', `attachment; filename="iquote-${kind}-template.csv"`)
    return res.send(`\uFEFF${transferCsv(transferColumns[kind], rows)}`)
  })
  app.get(`/api/data-transfer/${kind}/export.csv`, requireTeamRole('OWNER', 'ADMIN'), async (req, res) => {
    const user = getRequestUser(req)
    if (!user) return res.status(401).json({ message: 'Unauthorized' })
    const organisationId = await getOrganisationId(user.id)
    if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
    const search = String(req.query.search ?? '').trim()
    const includeCosts = req.query.includeCosts === 'true'
    let rows: Array<Record<string, unknown>>
    if (kind === 'customers') {
      const archived = req.query.archived === 'true'
      const records = await prisma.customer.findMany({ where: { organisationId, ...(archived ? {} : { archivedAt: null }), ...(search ? { OR: [{ name: { contains: search, mode: 'insensitive' as const } }, { email: { contains: search, mode: 'insensitive' as const } }, { phone: { contains: search, mode: 'insensitive' as const } }] } : {}) }, orderBy: { name: 'asc' }, select: { name: true, email: true, phone: true, archivedAt: true } })
      rows = records.map((item) => ({ name: item.name, email: item.email, phone: item.phone, status: item.archivedAt ? 'ARCHIVED' : 'ACTIVE' }))
    } else if (kind === 'suppliers') {
      const archived = req.query.archived === 'true'
      const records = await prisma.supplier.findMany({ where: { organisationId, ...(archived ? {} : { archivedAt: null }), ...(search ? { OR: [{ name: { contains: search, mode: 'insensitive' as const } }, { contactName: { contains: search, mode: 'insensitive' as const } }, { email: { contains: search, mode: 'insensitive' as const } }, { phone: { contains: search, mode: 'insensitive' as const } }] } : {}) }, orderBy: { name: 'asc' }, select: { name: true, contactName: true, email: true, phone: true, address: true, website: true, notes: true, active: true, archivedAt: true } })
      rows = records.map((item) => ({ name: item.name, contact_name: item.contactName, email: item.email, phone: item.phone, address: item.address, website: item.website, notes: item.notes, active: item.active, archived_at: item.archivedAt?.toISOString() ?? null }))
    } else {
      const records = await prisma.serviceItem.findMany({ where: { organisationId, active: true, ...(search ? { OR: [{ name: { contains: search, mode: 'insensitive' as const } }, { category: { contains: search, mode: 'insensitive' as const } }, { sku: { contains: search, mode: 'insensitive' as const } }] } : {}) }, orderBy: [{ category: 'asc' }, { name: 'asc' }], select: { name: true, kind: true, category: true, subcategory: true, description: true, unit: true, sku: true, isbn: true, barcode: true, defaultPrice: true, defaultTaxRate: true, costPrice: true, supplierName: true, supplierSku: true, trackStock: true, stockQty: true, reorderLevel: true } })
      rows = records.map((item) => ({ name: item.name, kind: item.kind, category: item.category, subcategory: item.subcategory, description: item.description, unit: item.unit, sku: item.sku, isbn: item.isbn, barcode: item.barcode, default_price: Number(item.defaultPrice), tax_rate: item.defaultTaxRate === null ? null : Number(item.defaultTaxRate), ...(includeCosts ? { cost_price: item.costPrice === null ? null : Number(item.costPrice) } : {}), supplier_name: item.supplierName, supplier_sku: item.supplierSku, track_stock: item.trackStock, stock_qty: item.stockQty, reorder_level: item.reorderLevel }))
    }
    const columns = kind === 'customers' ? ['name', 'email', 'phone', 'status'] : kind === 'suppliers' ? transferColumns[kind].concat(['active', 'archived_at']) : [...transferColumns[kind].filter((column) => includeCosts || column !== 'cost_price'), 'stock_qty']
    await prisma.dataTransferAudit.create({ data: { organisationId, actorId: user.id, actorName: user.name, module: kind, operation: 'EXPORT', fileName: `iquote-${kind}-export-${new Date().toISOString().slice(0, 10)}.csv`, recordCount: rows.length } })
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', `attachment; filename="iquote-${kind}-export-${new Date().toISOString().slice(0, 10)}.csv"`)
    return res.send(`\uFEFF${transferCsv(columns, rows)}`)
  })
}

app.get('/api/quote-templates', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  await ensureIndustryDefaults(organisationId)
  const templates = await prisma.quoteTemplate.findMany({ where: { organisationId }, orderBy: [{ isStarter: 'desc' }, { name: 'asc' }] })
  res.json({ templates })
})

app.post('/api/quote-templates', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const name = String(req.body?.name ?? '').trim()
  const description = String(req.body?.description ?? '').trim()
  const inputLines = req.body?.lineItems
  if (!name || !description || !Array.isArray(inputLines) || inputLines.length === 0) return res.status(400).json({ message: 'Enter a name, a short workflow description, and at least one quote line.' })
  const lineItems = inputLines.slice(0, 40).map((value: unknown) => {
    const line = value && typeof value === 'object' ? value as Record<string, unknown> : {}
    return { description: String(line.description ?? '').trim().slice(0, 250), unit: String(line.unit ?? 'job').trim().slice(0, 24) || 'job' }
  }).filter((line: { description: string; unit: string }) => line.description)
  if (lineItems.length === 0) return res.status(400).json({ message: 'Add at least one line with a description.' })
  try {
    const template = await prisma.quoteTemplate.create({
      data: {
        organisationId,
        name: name.slice(0, 100),
        description: description.slice(0, 300),
        workflow: 'CUSTOM',
        lineItems,
        defaultNotes: String(req.body?.defaultNotes ?? '').trim().slice(0, 2000) || null,
        defaultTerms: String(req.body?.defaultTerms ?? '').trim().slice(0, 4000) || null,
        isStarter: false,
      },
    })
    res.status(201).json({ template })
  } catch {
    res.status(409).json({ message: 'A template with that name already exists.' })
  }
})

app.put('/api/quote-templates/:id', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const templateId = String(req.params.id ?? '')
  const existing = await prisma.quoteTemplate.findFirst({ where: { id: templateId, organisationId } })
  if (!existing) return res.status(404).json({ message: 'Template not found.' })
  if (existing.isStarter) return res.status(403).json({ message: 'Starter templates cannot be edited.' })
  const name = String(req.body?.name ?? '').trim()
  const description = String(req.body?.description ?? '').trim()
  const inputLines = req.body?.lineItems
  if (!name || !description || !Array.isArray(inputLines) || inputLines.length === 0) return res.status(400).json({ message: 'Enter a name, a short workflow description, and at least one quote line.' })
  const lineItems = inputLines.slice(0, 40).map((value: unknown) => {
    const line = value && typeof value === 'object' ? value as Record<string, unknown> : {}
    return { description: String(line.description ?? '').trim().slice(0, 250), unit: String(line.unit ?? 'job').trim().slice(0, 24) || 'job' }
  }).filter((line: { description: string; unit: string }) => line.description)
  if (lineItems.length === 0) return res.status(400).json({ message: 'Add at least one line with a description.' })
  try {
    const template = await prisma.quoteTemplate.update({
      where: { id: templateId },
      data: {
        name: name.slice(0, 100),
        description: description.slice(0, 300),
        lineItems,
        defaultNotes: String(req.body?.defaultNotes ?? '').trim().slice(0, 2000) || null,
        defaultTerms: String(req.body?.defaultTerms ?? '').trim().slice(0, 4000) || null,
      },
    })
    res.json({ template })
  } catch {
    res.status(409).json({ message: 'A template with that name already exists.' })
  }
})

app.delete('/api/quote-templates/:id', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const templateId = String(req.params.id ?? '')
  const existing = await prisma.quoteTemplate.findFirst({ where: { id: templateId, organisationId } })
  if (!existing) return res.status(404).json({ message: 'Template not found.' })
  if (existing.isStarter) return res.status(403).json({ message: 'Starter templates cannot be deleted.' })
  await prisma.quoteTemplate.delete({ where: { id: templateId } })
  res.json({ success: true })
})

app.get('/api/quotes', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })

  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace before managing quotes.' })
  await prisma.quote.updateMany({
    where: { organisationId, status: { in: ['SENT', 'VIEWED'] }, validUntil: { lt: new Date() } },
    data: { status: 'EXPIRED' },
  })

  const page = Math.max(Number(req.query?.page ?? 1), 1)
  const limit = Math.min(Math.max(Number(req.query?.limit ?? 50), 1), 200)
  const offset = (page - 1) * limit
  const statusFilter = String(req.query?.status ?? '').toUpperCase()
  const searchQuery = String(req.query?.search ?? '').trim().toLowerCase()

  const where: PrismaTypes.QuoteWhereInput = { organisationId }
  if (statusFilter && ['DRAFT', 'SENT', 'VIEWED', 'APPROVED', 'DECLINED', 'EXPIRED'].includes(statusFilter)) {
    where.status = statusFilter as never
  }
  if (searchQuery) {
    where.OR = [
      { documentNumber: { contains: searchQuery, mode: 'insensitive' } },
      { customer: { name: { contains: searchQuery, mode: 'insensitive' } } },
    ]
  }

  const [quotes, totalCount] = await Promise.all([
    prisma.quote.findMany({
      where,
      include: { customer: { select: { id: true, name: true, phone: true, email: true } }, lines: { orderBy: { position: 'asc' } }, invoice: { select: { id: true, invoiceNumber: true, status: true } }, jobs: { select: { id: true } } },
      orderBy: { updatedAt: 'desc' },
      skip: offset,
      take: limit,
    }),
    prisma.quote.count({ where }),
  ])
  res.json({ quotes: quotes.map(serializeQuote), totalCount, page, limit, hasMore: offset + quotes.length < totalCount })
})

const requireAiDraftEntitlement = async (req: Request, res: Response, next: NextFunction) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace before using quote drafting.' })
  const entitlements = await getEntitlements(organisationId)
  if (!featureAllowed(entitlements, 'aiDraft')) {
    return res.status(403).json({ message: featureUnavailableMessage('aiDraft', 'AI quote drafting'), code: PLAN_FEATURE_CODE })
  }
  next()
}

/**
 * Aggregate workspace facts for the public assistant.
 *
 * Read from the session's own organisation, never from the request body: the
 * route is unauthenticated, so an id sent by the client would let anyone read
 * another business's counts. Only aggregate numbers leave this function.
 */
async function publicAssistantWorkspaceFacts(organisationId: string): Promise<PublicAssistantWorkspace | null> {
  const [organisation, customerCount, catalogueItemCount, quoteStats, invoiceStats, subscription] = await Promise.all([
    prisma.organisation.findUnique({ where: { id: organisationId }, select: { name: true, businessType: true, currency: true } }),
    prisma.customer.count({ where: { organisationId, archivedAt: null } }),
    prisma.serviceItem.count({ where: { organisationId, active: true } }),
    prisma.quote.groupBy({ by: ['status'], where: { organisationId }, _count: { _all: true }, _sum: { total: true } }),
    prisma.invoice.groupBy({ by: ['status'], where: { organisationId }, _count: { _all: true }, _sum: { balanceDue: true } }),
    prisma.subscription.findUnique({ where: { organisationId }, select: { plan: true } }).catch(() => null),
  ])
  if (!organisation) return null
  return {
    // A workspace row exists before setup finishes, so both of these can be
    // null. Send a readable placeholder rather than null to the model.
    businessName: organisation.name ?? 'your workspace',
    businessType: organisation.businessType,
    currency: organisation.currency,
    planName: subscription?.plan ?? null,
    activeCustomerCount: customerCount,
    catalogueItemCount,
    quotesByStatus: quoteStats.map((row) => ({ status: row.status, count: row._count._all, value: Number(row._sum.total ?? 0) })),
    invoicesByStatus: invoiceStats.map((row) => ({ status: row.status, count: row._count._all, outstandingBalance: Number(row._sum.balanceDue ?? 0) })),
  }
}

app.post('/api/assistant/public-chat', assistantRateLimit, async (req, res) => {
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : ''
  if (!text) return res.status(400).json({ message: 'Write a message for the assistant first.' })
  if (text.length > 1000) return res.status(400).json({ message: 'Keep your message under 1,000 characters.' })
  const conversation = Array.isArray(req.body?.conversation)
    ? req.body.conversation.slice(-6).flatMap((entry: unknown) => {
        if (!entry || typeof entry !== 'object') return []
        const value = entry as Record<string, unknown>
        return (value.role === 'user' || value.role === 'assistant') && typeof value.content === 'string'
          ? [{ role: value.role, content: value.content.slice(0, 1000) }]
          : []
      })
    : []
  // Optional session: a signed-in user gets answers about their own workspace,
  // a visitor gets the product guide only. A missing or expired session is not
  // an error here — it simply means there are no facts to share. A suspended or
  // unpaid workspace also falls back to the visitor prompt rather than leaking
  // its numbers, so this stays consistent with requireAuth's own gates.
  let workspace: PublicAssistantWorkspace | null = null
  const token = readTokenFromRequest(req)
  if (token) {
    const user = await loadUserFromToken(token)
    if (user && user.role !== 'SUPERADMIN') {
      const organisationId = await getOrganisationId(user.id)
      // A suspended or archived workspace gets the visitor prompt, not its own
      // numbers — this matches requireAuth's own gates without throwing 403 at
      // an anonymous page.
      const suspension = organisationId
        ? await prisma.organisation.findUnique({ where: { id: organisationId }, select: { status: true } }).catch(() => null)
        : null
      if (organisationId && (!suspension || suspension.status === 'ACTIVE')) {
        workspace = await publicAssistantWorkspaceFacts(organisationId).catch(() => null)
      }
    }
  }
  try {
    return res.json({ ok: true, ...(await runPublicAssistant(text, conversation, workspace)) })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'The assistant could not answer. Please try again.'
    const code = error instanceof OllamaClientError ? error.code : 'REQUEST_FAILED'
    return res.status(code === 'OFFLINE' || code === 'MODEL_NOT_FOUND' ? 503 : 502).json({ message, code: `OLLAMA_${code}` })
  }
})

app.post('/api/assistant/chat', requireAuth, requireAiDraftEntitlement, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace before using the assistant.' })
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : ''
  const attachmentText = typeof req.body?.attachmentText === 'string' ? req.body.attachmentText.slice(0, 4000) : ''
  if (!text) return res.status(400).json({ message: 'Write a message for the assistant first.' })
  if (text.length > 2000) return res.status(400).json({ message: 'Keep your message under 2,000 characters.' })

  const conversation = Array.isArray(req.body?.conversation)
    ? req.body.conversation.slice(-8).flatMap((entry: unknown) => {
        if (!entry || typeof entry !== 'object') return []
        const value = entry as Record<string, unknown>
        return (value.role === 'user' || value.role === 'assistant') && typeof value.content === 'string'
          ? [{ role: value.role, content: value.content.slice(0, 1200) }]
          : []
      })
    : []

  const [organisation, serviceItems, customerCount, quoteStats, invoiceStats] = await Promise.all([
    prisma.organisation.findUnique({ where: { id: organisationId }, select: { name: true, businessType: true, currency: true, defaultTaxRate: true } }),
    prisma.serviceItem.findMany({ where: { organisationId, active: true }, select: { id: true, name: true, unit: true, defaultPrice: true, defaultTaxRate: true }, orderBy: [{ category: 'asc' }, { name: 'asc' }], take: 500 }),
    prisma.customer.count({ where: { organisationId, archivedAt: null } }),
    prisma.quote.groupBy({ by: ['status'], where: { organisationId }, _count: { _all: true }, _sum: { total: true } }),
    prisma.invoice.groupBy({ by: ['status'], where: { organisationId }, _count: { _all: true }, _sum: { balanceDue: true } }),
  ])
  if (!organisation) return res.status(404).json({ message: 'Business workspace not found.' })

  try {
    const result = await runWorkspaceAssistant({
      text,
      attachmentText,
      conversation,
      catalogue: serviceItems.map((item) => ({ id: item.id, name: item.name, unit: item.unit, defaultPrice: Number(item.defaultPrice), defaultTaxRate: item.defaultTaxRate === null ? null : Number(item.defaultTaxRate) })),
      defaultTaxRate: Number(organisation.defaultTaxRate ?? 0),
      businessContext: JSON.stringify({
        businessName: organisation.name,
        businessType: organisation.businessType,
        currency: organisation.currency,
        defaultTaxRate: Number(organisation.defaultTaxRate ?? 0),
        activeCustomerCount: customerCount,
        quotesByStatus: quoteStats.map((row) => ({ status: row.status, count: row._count._all, value: Number(row._sum.total ?? 0) })),
        invoicesByStatus: invoiceStats.map((row) => ({ status: row.status, count: row._count._all, outstandingBalance: Number(row._sum.balanceDue ?? 0) })),
        catalogueItemCount: serviceItems.length,
      }),
    })
    return res.json({ ok: true, ...result })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'The assistant could not complete that request.'
    const code = error instanceof OllamaClientError ? error.code : 'REQUEST_FAILED'
    // Log the real cause. Without this the panel only ever shows a generic
    // message and the underlying timeout or upstream error is invisible.
    console.error('[assistant] chat failed', { code, message, stack: error instanceof Error ? error.stack : undefined })
    return res.status(code === 'OFFLINE' || code === 'MODEL_NOT_FOUND' ? 503 : 502).json({ message, code: `OLLAMA_${code}` })
  }
})

const acceptedDocumentTypes: Record<string, string[]> = {
  '.jpg': ['image/jpeg', 'application/octet-stream'],
  '.jpeg': ['image/jpeg', 'application/octet-stream'],
  '.png': ['image/png', 'application/octet-stream'],
  '.webp': ['image/webp', 'application/octet-stream'],
  '.pdf': ['application/pdf', 'application/octet-stream'],
  '.xlsx': ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/octet-stream'],
  '.xls': ['application/vnd.ms-excel', 'application/octet-stream', 'application/xls'],
  '.csv': ['text/csv', 'application/csv', 'text/plain', 'application/vnd.ms-excel', 'application/octet-stream'],
}

const documentUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    const extension = extname(file.originalname).toLowerCase()
    if (!acceptedDocumentTypes[extension]?.includes(file.mimetype.toLowerCase())) {
      callback(new Error('UNSUPPORTED_DOCUMENT_TYPE'))
      return
    }
    callback(null, true)
  },
})

const parseDocumentUpload = (req: Request, res: Response, next: NextFunction) => {
  documentUpload.single('document')(req, res, (error: unknown) => {
    if (!error) return next()
    if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ message: 'Choose a file smaller than 10 MB.', code: 'DOCUMENT_TOO_LARGE' })
    }
    if (error instanceof multer.MulterError) return res.status(400).json({ message: 'Upload one document using the document field.', code: 'DOCUMENT_UPLOAD_INVALID' })
    return res.status(415).json({ message: 'Choose a JPEG, PNG, WebP, PDF, Excel, or CSV file.', code: 'UNSUPPORTED_DOCUMENT_TYPE' })
  })
}

function currentMonthKeyEAT(now = new Date()) {
  const eat = new Date(now.getTime() + 3 * 60 * 60 * 1000)
  return `${eat.getUTCFullYear()}-${String(eat.getUTCMonth() + 1).padStart(2, '0')}`
}

app.post('/api/quotes/document-draft', requireAuth, requireAiDraftEntitlement, parseDocumentUpload, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace before uploading a document.' })
  if (!req.file) return res.status(400).json({ message: 'Choose a document to upload.', code: 'DOCUMENT_REQUIRED' })

  const monthKey = currentMonthKeyEAT()
  const reserved = await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<Array<{ id: string; documentUploadsUsed: number; documentUploadsMonth: string | null }>>`
      SELECT "id", "documentUploadsUsed", "documentUploadsMonth" FROM "Subscription"
      WHERE "organisationId" = ${organisationId} FOR UPDATE
    `
    const subscription = rows[0]
    if (!subscription) return 'NO_SUBSCRIPTION' as const
    const used = subscription.documentUploadsMonth === monthKey ? subscription.documentUploadsUsed : 0
    if (used >= 50) return 'LIMIT_REACHED' as const
    await tx.subscription.update({
      where: { organisationId },
      data: { documentUploadsMonth: monthKey, documentUploadsUsed: used + 1 },
    })
    return 'RESERVED' as const
  })
  if (reserved === 'NO_SUBSCRIPTION') return res.status(409).json({ message: 'Subscription usage is unavailable for this workspace.' })
  if (reserved === 'LIMIT_REACHED') return res.status(429).json({ message: 'This workspace has used its 50 document uploads for this month. The allowance resets next month.', code: 'DOCUMENT_UPLOAD_LIMIT_REACHED', limit: 50 })

  try {
    const extractedText = await extractTextFromDocument(req.file.buffer, req.file.mimetype, req.file.originalname)
    const wordCount = documentWordCount(extractedText)
    return res.json({ extractedText: extractedText.slice(0, MAX_INPUT_CHARS), wordCount, truncated: extractedText.length > MAX_INPUT_CHARS })
  } catch (error) {
    await prisma.subscription.updateMany({
      where: { organisationId, documentUploadsMonth: monthKey, documentUploadsUsed: { gt: 0 } },
      data: { documentUploadsUsed: { decrement: 1 } },
    }).catch(() => undefined)
    if (error instanceof DocumentIntakeError) {
      const status = error.code === 'OCR_UNAVAILABLE' ? 503 : error.code === 'UNSUPPORTED_TYPE' ? 415 : 422
      return res.status(status).json({ message: error.message, code: `DOCUMENT_${error.code}` })
    }
    return res.status(422).json({ message: 'Could not extract enough text from document', code: 'DOCUMENT_EXTRACTION_FAILED' })
  }
})

app.post('/api/public/marketplace/source-preview', publicRateLimit, parseDocumentUpload, async (req, res) => {
  const typedText = typeof req.body?.text === 'string' ? req.body.text.trim() : ''
  if (typedText.length > 12000) return res.status(400).json({ message: 'Keep the typed request under 12,000 characters.' })
  if (!typedText && !req.file) return res.status(400).json({ message: 'Describe what you need or add a document.' })
  let attachmentText = ''
  if (req.file) {
    try {
      attachmentText = await extractTextFromDocument(req.file.buffer, req.file.mimetype, req.file.originalname)
    } catch (error) {
      if (error instanceof DocumentIntakeError) {
        const status = error.code === 'OCR_UNAVAILABLE' ? 503 : error.code === 'UNSUPPORTED_TYPE' ? 415 : 422
        return res.status(status).json({ message: error.message, code: `DOCUMENT_${error.code}` })
      }
      return res.status(422).json({ message: 'Could not read this document. Try a clearer image or paste the list.' })
    }
  }
  const sourceText = [typedText, attachmentText ? `Text extracted from ${req.file?.originalname ?? 'the attached document'}:\n${attachmentText}` : ''].filter(Boolean).join('\n\n')
  if (sourceText.length > 12000) return res.status(400).json({ message: 'This request is too long to process. Shorten the list and try again.' })

  const profiles = await prisma.marketplaceProfile.findMany({
    where: { verificationStatus: 'VERIFIED', role: { in: ['SUPPLIER', 'BOTH'] }, pilotCohort: true },
    orderBy: [{ verifiedAt: 'desc' }, { createdAt: 'asc' }],
    take: 120,
    select: {
      organisationId: true, displayName: true, description: true, serviceCategories: true, coverageAreas: true,
      rfqEmailOptIn: true, rfqWhatsAppOptIn: true, contactEmail: true, contactPhone: true,
    },
  })
  // Suppliers' existing products are what make a sourcing request recognisable:
  // without them the AI cannot tell that "Kenya Primary Atlas" is something a
  // verified supplier already sells. One query for all pilot suppliers.
  const supplierIds = profiles.map((profile) => profile.organisationId)
  const catalogueRows = supplierIds.length
    ? await prisma.serviceItem.findMany({
        where: { organisationId: { in: supplierIds }, active: true, marketplaceListed: true, kind: 'PRODUCT' },
        select: { organisationId: true, name: true, category: true, defaultPrice: true },
        orderBy: [{ category: 'asc' }, { name: 'asc' }],
        take: 4000,
      })
    : []
  const catalogueBySupplier = new Map<string, Array<{ name: string; category: string | null; defaultPrice: number | null }>>()
  for (const row of catalogueRows) {
    const list = catalogueBySupplier.get(row.organisationId) ?? []
    list.push({ name: row.name, category: row.category, defaultPrice: row.defaultPrice === null ? null : Number(row.defaultPrice) })
    catalogueBySupplier.set(row.organisationId, list)
  }
  const candidates = profiles.map((profile) => ({
    supplierOrgId: profile.organisationId,
    displayName: profile.displayName || 'Verified iQuote supplier',
    description: profile.description,
    serviceCategories: marketplaceStringArray(profile.serviceCategories),
    coverageAreas: marketplaceStringArray(profile.coverageAreas),
    emailEnabled: profile.rfqEmailOptIn && Boolean(profile.contactEmail),
    whatsAppEnabled: profile.rfqWhatsAppOptIn && Boolean(profile.contactPhone),
    catalogue: catalogueBySupplier.get(profile.organisationId) ?? [],
  }))
  try {
    const result = await prepareSourcingRequest(sourceText, candidates)
    return res.json({ request: result.request, suppliers: result.suppliers, tokensUsed: result.tokensUsed })
  } catch (error) {
    // Nothing quotable in the text is the buyer's problem, not the model's.
    // Reporting it as an AI failure made every greeting look like an outage
    // in the error rate and told the buyer the assistant had broken.
    if (error instanceof NoUsableItemsError) {
      return res.status(400).json({ message: error.message, code: error.code })
    }
    const message = error instanceof Error ? error.message : 'The sourcing assistant could not prepare this request.'
    const code = error instanceof OllamaClientError ? error.code : 'REQUEST_FAILED'
    return res.status(code === 'OFFLINE' || code === 'MODEL_NOT_FOUND' ? 503 : 502).json({ message, code: `OLLAMA_${code}` })
  }
})

const GUEST_BUYER_EMAIL = 'guest-buyer@iquote.internal'
const GUEST_BUYER_NAME = 'iQuote Guest Buyers'

/**
 * The workspace that owns every guest-sourced RFQ.
 *
 * RFQs are relational to an Organisation and the invitation/proposal flow is
 * built around that, so a visitor without an account still needs a real owner.
 * One shared buyer org is created on first use; the visitor's own contact
 * details are kept on GuestSourcingRequest, never on this workspace.
 *
 * `upsert` rather than find-then-create: two visitors can submit at the same
 * moment on a cold start, and the unique constraint on User.email would make
 * the loser throw.
 */
async function getOrCreateGuestBuyerContext(): Promise<{ userId: string; organisationId: string }> {
  const existingUser = await prisma.user.findUnique({ where: { email: GUEST_BUYER_EMAIL }, select: { id: true } })
  const user = existingUser ?? await prisma.user.upsert({
    where: { email: GUEST_BUYER_EMAIL },
    update: {},
    create: {
      name: 'iQuote Guest Buyer',
      email: GUEST_BUYER_EMAIL,
      passwordHash: await bcrypt.hash(randomBytes(32).toString('hex'), 10),
    },
    select: { id: true },
  })

  // Organisation.ownerId is unique, so at most one workspace belongs to this user.
  const organisation = await prisma.organisation.upsert({
    where: { ownerId: user.id },
    update: {},
    create: { name: GUEST_BUYER_NAME, ownerId: user.id, currency: 'KES' },
    select: { id: true },
  })

  await prisma.marketplaceProfile.upsert({
    where: { organisationId: organisation.id },
    update: {},
    create: {
      organisationId: organisation.id,
      role: 'BUYER',
      verificationStatus: 'VERIFIED',
      displayName: GUEST_BUYER_NAME,
      serviceCategories: [],
      coverageAreas: [],
    },
  })

  return { userId: user.id, organisationId: organisation.id }
}

function looksLikeEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}

/**
 * A WhatsApp number a supplier can actually message.
 *
 * Digits, spaces and the usual separators, 7 to 15 digits, optionally with a
 * country code. A number that is only a local 9-digit Kenyan one is still
 * usable — that is how most people type it — so the country code is not
 * required, only permitted.
 */
function looksLikePhone(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed) return false
  if (!/^[+()\d\s-]+$/.test(trimmed)) return false
  const digits = trimmed.replace(/\D/g, '')
  return digits.length >= 7 && digits.length <= 15
}

app.post('/api/public/marketplace/guest-rfqs', publicRateLimit, async (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 120) : ''
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 254) : ''
  const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim().slice(0, 40) : ''
  // The WhatsApp number is what a supplier sends the quote to, so it is the
  // one contact that has to be there. Email is optional on top of it. This
  // used to accept either one, and a request sent with only an email left the
  // supplier with no way to reach the buyer directly.
  if (!phone) {
    return res.status(400).json({ message: 'Please add your WhatsApp number so suppliers can send you quotes.' })
  }
  if (!looksLikePhone(phone)) {
    return res.status(400).json({ message: 'Please enter a valid WhatsApp number, for example 0712345678.' })
  }
  if (email && !looksLikeEmail(email)) {
    return res.status(400).json({ message: 'Please enter a valid email address.' })
  }

  const parsed = parseRfqInput(req.body)
  if ('error' in parsed) return res.status(400).json({ message: parsed.error })

  const rawSupplierIds = req.body?.supplierOrgIds ?? []
  if (!Array.isArray(rawSupplierIds) || rawSupplierIds.some((id: unknown) => typeof id !== 'string')) {
    return res.status(400).json({ message: 'Supplier selections are invalid.' })
  }
  const supplierOrgIds = (rawSupplierIds as string[]).map((id) => id.trim()).filter(Boolean)
  if (supplierOrgIds.length > 10) {
    return res.status(400).json({ message: 'A request can be sent to no more than 10 suppliers.' })
  }
  if (new Set(supplierOrgIds).size !== supplierOrgIds.length) {
    return res.status(400).json({ message: 'Each supplier can only be selected once.' })
  }
  const rawEmailIds = req.body?.emailSupplierOrgIds ?? []
  if (!Array.isArray(rawEmailIds) || rawEmailIds.some((id: unknown) => typeof id !== 'string')) {
    return res.status(400).json({ message: 'Contact channel selections are invalid.' })
  }
  // Trim before the membership test. Comparing raw ids let a padded value pass
  // the allow-list check here and then fail the match below, which invited the
  // supplier without ever sending them the email the visitor had ticked.
  const emailSupplierOrgIds = (rawEmailIds as string[]).map((id) => id.trim()).filter(Boolean)
  if (emailSupplierOrgIds.some((id) => !supplierOrgIds.includes(id))) {
    return res.status(400).json({ message: 'Contact channels can only be selected for invited suppliers.' })
  }

  const { lineItems, ...fields } = parsed.value

  // Validate the supplier selection BEFORE creating anything. Creating the RFQ
  // first and only then discovering that one id is unknown left an empty,
  // permanently unquotable request sitting in the marketplace.
  const profiles = supplierOrgIds.length
    ? await prisma.marketplaceProfile.findMany({
        where: {
          organisationId: { in: supplierOrgIds },
          role: { in: ['SUPPLIER', 'BOTH'] },
          verificationStatus: 'VERIFIED',
          pilotCohort: true,
        },
        select: { id: true, organisationId: true, displayName: true, contactEmail: true, rfqEmailOptIn: true },
      })
    : []
  if (profiles.length !== supplierOrgIds.length) {
    return res.status(400).json({ message: 'One or more selected suppliers are not available for this request. Refresh the matches and choose again.' })
  }

  // Only now touch the shared guest workspace, so a rejected request does not
  // create it as a side effect.
  const { userId, organisationId } = await getOrCreateGuestBuyerContext()

  const { rfq } = await prisma.$transaction(async (tx) => {
    const created = await tx.rFQ.create({
      data: {
        organisationId,
        ...fields,
        buyerEmailNotifications: true,
        priorityMatching: false,
        // Open immediately: a guest cannot come back to publish a draft, and
        // every write for this request happens inside this transaction anyway.
        status: 'OPEN',
        lineItems: { create: lineItems },
      },
      include: { lineItems: { orderBy: { sortPosition: 'asc' } } },
    })
    await tx.guestSourcingRequest.create({
      data: {
        email: email || null,
        phone: phone || null,
        name: name || null,
        rfqId: created.id,
        status: 'PENDING',
        source: 'MARKETPLACE',
      },
    })
    if (profiles.length) {
      await tx.rFQInvitation.createMany({
        data: profiles.map((profile) => ({
          rfqId: created.id,
          supplierOrgId: profile.organisationId,
          supplierProfileId: profile.id,
          createdBy: userId,
        })),
      })
    }
    return { rfq: created }
  })

  const invited = profiles.length
  const escapeEmail = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!)
  const platformUrl = (process.env.PLATFORM_URL ?? 'https://iquote.app').replace(/\/$/, '')

  // Email delivery is best effort and deliberately outside the transaction: a
  // slow SMTP server must not roll back a request that is already valid.
  const messageText = typeof req.body?.message === 'string' ? req.body.message.trim().slice(0, 1500) : ''
  const emailOutcomes = await Promise.all(profiles.filter((profile) => emailSupplierOrgIds.includes(profile.organisationId) && profile.rfqEmailOptIn && profile.contactEmail).map(async (profile) => {
    if (!profile.contactEmail) return false
    const lines = rfq.lineItems.map((line) => `<li>${escapeEmail(line.description)} — ${escapeEmail(line.quantity.toString())} ${escapeEmail(line.unit)}${line.specification ? ` (${escapeEmail(line.specification)})` : ''}</li>`).join('')
    const html = `<h2>New request for quotation on iQuote</h2><p>You were invited to quote on <strong>${escapeEmail(rfq.title)}</strong>.</p><p>Category: ${escapeEmail(rfq.category)}${rfq.location ? ` · Location: ${escapeEmail(rfq.location)}` : ''}</p><p>${escapeEmail(rfq.description ?? messageText)}</p><ul>${lines}</ul><p>Sign in to your iQuote supplier workspace to review the request and submit your quotation.</p><p><a href="${escapeEmail(platformUrl + '/business?screen=login')}">Open iQuote</a></p>`
    try { return Boolean(await sendEmail(profile.contactEmail, `iQuote RFQ invitation: ${rfq.title}`, html, `rfq-invitation/${rfq.id}/${profile.organisationId}`, undefined, undefined, undefined, email || undefined)) } catch { return false }
  }))
  const emailSent = emailOutcomes.filter(Boolean).length

  if (email && platformEmailReady()) {
    const lines = rfq.lineItems.map((line) => `<li>${escapeEmail(line.description)} — ${escapeEmail(line.quantity.toString())} ${escapeEmail(line.unit)}</li>`).join('')
    const html = `<h2>Your iQuote request is live</h2><p>Reference: <strong>${escapeEmail(rfq.id.slice(0, 8))}</strong></p><p>We have invited ${invited} supplier${invited === 1 ? '' : 's'} to quote on <strong>${escapeEmail(rfq.title)}</strong>. Replies will be sent to this email address.</p><ul>${lines}</ul><p><a href="${escapeEmail(platformUrl)}">Open iQuote</a></p>`
    void sendEmail(email, `iQuote request received: ${rfq.title}`, html, `guest-rfq-confirmation/${rfq.id}`).catch(() => undefined)
  }

  res.status(201).json({
    rfqId: rfq.id,
    reference: rfq.id.slice(0, 8),
    invited,
    emailSent,
    emailSkipped: Math.max(0, emailSupplierOrgIds.length - emailSent),
    message: invited
      ? 'Your request has been sent to verified suppliers. You will receive quotes by email or WhatsApp.'
      : 'Your request is live. No verified suppliers matched, so our team will route it manually.',
  })
})

app.post('/api/quotes/ai-draft', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })

  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : ''
  if (!text) return res.status(400).json({ message: 'Describe the work you want to quote.' })
  if (text.length > MAX_INPUT_CHARS) return res.status(400).json({ message: `Keep the request under ${MAX_INPUT_CHARS} characters.` })

  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace before drafting a quote.' })
  const entitlements = await getEntitlements(organisationId)
  if (!featureAllowed(entitlements, 'aiDraft')) {
    return res.status(403).json({ message: featureUnavailableMessage('aiDraft', 'AI quote drafting'), code: PLAN_FEATURE_CODE })
  }

  const customerId = typeof req.body?.customerId === 'string' ? req.body.customerId : null
  const customer = customerId
    ? await prisma.customer.findFirst({ where: { id: customerId, organisationId }, select: { name: true } })
    : null
  if (customerId && !customer) return res.status(400).json({ message: 'The selected customer is not in this workspace.' })

  const [organisation, serviceItems] = await Promise.all([
    prisma.organisation.findUnique({ where: { id: organisationId }, select: { defaultTaxRate: true } }),
    prisma.serviceItem.findMany({
      where: { organisationId, active: true },
      select: { id: true, name: true, unit: true, defaultPrice: true, defaultTaxRate: true },
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
      take: 500,
    }),
  ])
  if (!organisation) return res.status(404).json({ message: 'Business workspace not found.' })

  const monthStart = startOfMonthEAT()
  // Lock the workspace row while reserving an attempt so concurrent requests
  // cannot exceed the organisation's monthly allowance.
  const log = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Organisation" WHERE "id" = ${organisationId} FOR UPDATE`
    const used = await tx.aiDraftLog.count({ where: { organisationId, createdAt: { gte: monthStart } } })
    if (used >= 100) return null
    return tx.aiDraftLog.create({
      data: { organisationId, userId: user.id, userText: text, rawResponse: { state: 'PENDING' }, validatedOk: false },
      select: { id: true },
    })
  })
  if (!log) return res.status(429).json({ message: 'This workspace has used its 100 AI drafts for this month. The allowance resets next month.', code: 'AI_DRAFT_LIMIT_REACHED', limit: 100 })

  const catalogue = serviceItems.map((item) => ({
    id: item.id,
    name: item.name,
    unit: item.unit,
    defaultPrice: Number(item.defaultPrice),
    defaultTaxRate: item.defaultTaxRate === null ? null : Number(item.defaultTaxRate),
  }))
  const systemPrompt = [
    'You help a business owner prepare a quotation draft. Return exactly one propose_quote tool call.',
    'Never invent prices. Use a catalogue item id only for an item that is a genuine match. Mark all other prices unknown.',
    'Do not claim a customer, quantity, timeline, or term unless the request supports it. Put assumptions and questions in their respective fields.',
    `Business catalogue (use exact IDs and names only when matched): ${JSON.stringify(catalogue)}`,
    customer ? `Selected customer for this quote: ${customer.name}.` : 'No customer has been selected.',
  ].join('\n')

  try {
    const modelResponse = await callOllamaTool<unknown>({
      model: process.env.OLLAMA_MODEL || 'llama3',
      messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: text }],
      tools: [PROPOSE_QUOTE_TOOL],
      toolName: PROPOSE_QUOTE_TOOL.name,
      // A quote proposal carries every line the model matched.
      maxTokens: 3000,
    })
    const candidate = modelResponse.result && typeof modelResponse.result === 'object'
      ? modelResponse.result as Record<string, unknown>
      : null
    // Do not allow a plausible but mismatched catalogue ID to set a price.
    const safeProposal = candidate && Array.isArray(candidate.lines)
      ? {
          ...candidate,
          lines: candidate.lines.map((value) => {
            if (!value || typeof value !== 'object') return value
            const line = value as Record<string, unknown>
            if (typeof line.catalogueItemId !== 'string') return line
            const matched = catalogue.find((item) => item.id === line.catalogueItemId)
            const normalize = (value: unknown) => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').toLowerCase() : ''
            return matched && normalize(line.description) === normalize(matched.name)
              ? line
              : { ...line, catalogueItemId: null, priceSource: line.priceSource === 'user' ? 'user' : 'unknown', unitPrice: line.priceSource === 'user' ? line.unitPrice : null }
          }),
        }
      : modelResponse.result
    const validated = validateProposal(safeProposal, {
      userText: text,
      catalogue,
      defaultTaxRate: Number(organisation.defaultTaxRate ?? 0),
    })
    await prisma.aiDraftLog.update({
      where: { id: log.id },
      data: {
        rawResponse: modelResponse.rawResponse as PrismaTypes.InputJsonValue,
        validatedOk: validated.ok,
        tokensUsed: modelResponse.tokensUsed,
      },
    })
    if (!validated.ok) return res.status(422).json({ ok: false, message: validated.message })
    return res.json({ ok: true, lines: validated.lines, customerName: validated.customerName, notes: validated.notes, validDays: validated.validDays, assumptions: validated.assumptions, questions: validated.questions, warnings: validated.warnings })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'AI quote drafting failed.'
    const code = error instanceof OllamaClientError ? error.code : 'REQUEST_FAILED'
    await prisma.aiDraftLog.update({
      where: { id: log.id },
      data: { rawResponse: { error: { code, message } }, validatedOk: false },
    }).catch(() => undefined)
    const unavailable = code === 'OFFLINE' || code === 'MODEL_NOT_FOUND'
    return res.status(unavailable ? 503 : 502).json({ ok: false, code: `OLLAMA_${code}`, message })
  }
})

// ---- Multi-currency quotes (Phase A): currency list, exchange rates, convert a quote ----

app.get('/api/currencies', requireAuth, (_req, res) => {
  res.json({ currencies: listCurrencies() })
})

app.get('/api/exchange-rates', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  const organisation = organisationId ? await prisma.organisation.findUnique({ where: { id: organisationId }, select: { currency: true } }) : null
  if (!organisation) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const baseCurrency = baseCurrencyOf(organisation)
  const quoteCurrency = normalizeCurrencyCode(req.query.quoteCurrency)
  if (!quoteCurrency) return res.status(400).json({ message: 'Choose a currency to look up a rate for.' })

  const where = { organisationId: organisationId!, baseCurrency, quoteCurrency }
  const [latest, rates] = await Promise.all([
    prisma.exchangeRate.findFirst({ where, orderBy: [{ asOf: 'desc' }, { createdAt: 'desc' }] }),
    prisma.exchangeRate.findMany({ where, orderBy: [{ asOf: 'desc' }, { createdAt: 'desc' }], take: 20 }),
  ])
  res.json({ baseCurrency, quoteCurrency, rate: latest ? serializeExchangeRate(latest) : null, rates: rates.map(serializeExchangeRate) })
})

app.put('/api/exchange-rates', requireTeamRole('OWNER', 'ADMIN'), async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  const organisation = organisationId ? await prisma.organisation.findUnique({ where: { id: organisationId }, select: { currency: true } }) : null
  if (!organisation) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const baseCurrency = baseCurrencyOf(organisation)

  const quoteCurrency = normalizeCurrencyCode(req.body?.quoteCurrency ?? req.body?.currency)
  if (!quoteCurrency) return res.status(400).json({ message: 'Choose the currency this rate is for.' })
  if (!isKnownCurrency(quoteCurrency)) return res.status(400).json({ message: 'That is not a currency we recognise.' })
  if (quoteCurrency === baseCurrency) return res.status(400).json({ message: `Quotes in ${baseCurrency} need no exchange rate: it is your base currency.` })
  const checkedRate = validateRate(req.body?.rate)
  if (!checkedRate.ok) return res.status(400).json({ message: checkedRate.message })
  let asOf = new Date()
  if (req.body?.asOf !== undefined && req.body?.asOf !== null && req.body?.asOf !== '') {
    asOf = new Date(String(req.body.asOf))
    if (Number.isNaN(asOf.getTime())) return res.status(400).json({ message: 'Enter a valid date for this rate.' })
  }
  const note = String(req.body?.note ?? '').trim().slice(0, 200) || null
  const effectiveAsOf = asOf.getTime() > Date.now() ? new Date() : asOf

  // Append-only: a new rate is a new row; old rows are never edited so history is never rewritten.
  const created = await prisma.exchangeRate.create({
    data: {
      organisationId: organisationId!,
      baseCurrency,
      quoteCurrency,
      rate: checkedRate.value,
      asOf: effectiveAsOf,
      source: 'MANUAL',
      note,
      createdBy: user.id,
    },
  })
  res.status(201).json({ rate: serializeExchangeRate(created) })
})

app.post('/api/quotes/:id/currency', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const quote = await prisma.quote.findFirst({
    where: { id: String(req.params.id ?? ''), organisationId },
    include: { lines: { orderBy: { position: 'asc' } } },
  })
  if (!quote) return res.status(404).json({ message: 'Quote not found.' })
  if (quote.status !== 'DRAFT') return res.status(409).json({ message: 'Only draft quotes can change currency. Revise this quote to edit it.' })

  const organisation = await prisma.organisation.findUnique({ where: { id: organisationId }, select: { currency: true } })
  const baseCurrency = baseCurrencyOf(organisation ?? {})
  const currency = normalizeCurrencyCode(req.body?.currency)
  if (!currency) return res.status(400).json({ message: 'Choose a currency for this quote.' })
  if (!isKnownCurrency(currency)) return res.status(400).json({ message: 'That is not a currency we recognise.' })

  const prior: PriorConversion = quote.exchangeRate != null && quote.baseCurrency !== quote.currency
    ? { rate: Number(quote.exchangeRate), marginPercent: Number(quote.fxMarginPercent ?? 0) }
    : null

  let rate: number | null = null
  let marginPercent = 0
  let rateAsOf: Date | null = null
  let rateSource: string | null = null

  if (currency !== baseCurrency) {
    // A rate given with the request wins; otherwise fall back to the latest saved rate for the pair.
    if (req.body?.rate !== undefined && req.body?.rate !== null && req.body?.rate !== '') {
      const checkedRate = validateRate(req.body.rate)
      if (!checkedRate.ok) return res.status(400).json({ message: checkedRate.message })
      rate = checkedRate.value
      rateAsOf = new Date()
      rateSource = 'MANUAL'
    } else {
      const saved = await prisma.exchangeRate.findFirst({
        where: { organisationId, baseCurrency, quoteCurrency: currency },
        orderBy: [{ asOf: 'desc' }, { createdAt: 'desc' }],
      })
      if (!saved) return res.status(400).json({ message: `No exchange rate for ${currency} yet. Enter a rate to convert this quote.` })
      rate = Number(saved.rate)
      rateAsOf = saved.asOf
      rateSource = saved.source
    }
    // Keep the existing margin when the quote is already in this currency; a caller may override it.
    const previousMargin = quote.exchangeRate != null && quote.currency === currency ? Number(quote.fxMarginPercent ?? 0) : 0
    const marginInput = req.body?.marginPercent !== undefined && req.body?.marginPercent !== null && req.body?.marginPercent !== ''
      ? req.body.marginPercent
      : previousMargin
    const checkedMargin = validateMargin(marginInput)
    if (!checkedMargin.ok) return res.status(400).json({ message: checkedMargin.message })
    marginPercent = checkedMargin.value
  }

  const converted = convertQuote(
    quote.lines.map((line) => ({
      id: line.id,
      quantity: Number(line.quantity),
      unitPrice: Number(line.unitPrice),
      fxSourceUnitPrice: line.fxSourceUnitPrice === null ? null : Number(line.fxSourceUnitPrice),
      taxRate: line.taxRate === null ? null : Number(line.taxRate),
    })),
    {
      rate,
      marginPercent,
      targetDigits: currencyDigits(currency),
      baseDigits: currencyDigits(baseCurrency),
      prior,
    },
  )

  const included: { customer: { select: { id: true; name: true; phone: true; email: true } }; lines: { orderBy: { position: 'asc' } } } = {
    customer: { select: { id: true, name: true, phone: true, email: true } },
    lines: { orderBy: { position: 'asc' } },
  }
  try {
    const updated = await prisma.$transaction(async (tx) => {
      for (const line of converted.lines) {
        await tx.quoteLine.update({
          where: { id: line.id },
          data: { unitPrice: line.unitPrice, fxSourceUnitPrice: line.fxSourceUnitPrice, baseUnitPrice: null },
        })
      }
      return tx.quote.update({
        where: { id: quote.id },
        data: {
          currency,
          subtotal: converted.subtotal,
          taxTotal: converted.taxTotal,
          total: converted.total,
          baseCurrency: currency === baseCurrency ? null : baseCurrency,
          exchangeRate: rate,
          exchangeRateAsOf: rateAsOf,
          exchangeRateSource: rateSource,
          fxMarginPercent: rate == null ? null : marginPercent,
        },
        include: included,
      })
    })
    res.json({ quote: serializeQuote(updated), rate: rate == null ? null : { rate, marginPercent, asOf: rateAsOf?.toISOString() ?? null, source: rateSource, stale: rateAsOf ? isStaleRate(rateAsOf) : false }, rateLine: quoteFxLine(updated) })
  } catch {
    res.status(500).json({ message: 'Unable to change this quote’s currency.' })
  }
})

// ---- Receipts register: every payment receipt for the workspace, with its email delivery status ----
// A receipt is the Payment row. Until now the only way to see one was to open its invoice; the Receipts page was a placeholder.
app.get('/api/receipts', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const limit = Math.min(200, Math.max(1, Math.floor(Number(req.query.limit)) || 50))
  const offset = Math.max(0, Math.floor(Number(req.query.offset)) || 0)
  const search = String(req.query.search ?? '').trim().slice(0, 100)
  const where: PrismaTypes.PaymentWhereInput = { organisationId }
  if (search) {
    where.OR = [
      { receiptNumber: { contains: search, mode: 'insensitive' } },
      { reference: { contains: search, mode: 'insensitive' } },
      { invoice: { invoiceNumber: { contains: search, mode: 'insensitive' } } },
      { invoice: { customer: { name: { contains: search, mode: 'insensitive' } } } },
    ]
  }
  const [payments, totalCount] = await Promise.all([
    prisma.payment.findMany({
      where,
      orderBy: [{ paymentDate: 'desc' }, { createdAt: 'desc' }],
      skip: offset,
      take: limit,
      include: {
        invoice: { select: { id: true, invoiceNumber: true, customer: { select: { id: true, name: true, email: true, phone: true } } } },
        refunds: { select: { amount: true } },
        receiptDeliveries: { orderBy: { createdAt: 'desc' }, take: 5, select: { id: true, recipientEmail: true, recipientName: true, status: true, errorMessage: true, attachedPdf: true, pdfBytes: true, attachmentError: true, sentAt: true, createdAt: true } },
      },
    }),
    prisma.payment.count({ where }),
  ])
  const now = Date.now()
  res.json({
    receipts: payments.map((payment) => ({
      id: payment.id,
      receiptNumber: payment.receiptNumber,
      invoiceId: payment.invoice.id,
      invoiceNumber: payment.invoice.invoiceNumber,
      customer: payment.invoice.customer,
      amount: Number(payment.amount),
      refunded: roundMoney(payment.refunds.reduce((sum, refund) => sum + Number(refund.amount), 0)),
      currency: payment.currency,
      method: payment.method,
      reference: payment.reference,
      isDeposit: payment.isDeposit ?? false,
      paymentDate: payment.paymentDate,
      deliveries: payment.receiptDeliveries.map((delivery) => ({
        ...delivery,
        // A send that has been PENDING for minutes did not finish; show it as failed rather than "Sending" forever.
        status: delivery.status === 'PENDING' && now - delivery.createdAt.getTime() > 2 * 60_000 ? 'FAILED' : delivery.status,
        errorMessage: delivery.status === 'PENDING' && now - delivery.createdAt.getTime() > 2 * 60_000 ? 'This send did not finish. You can send the receipt again.' : delivery.errorMessage,
      })),
    })),
    totalCount,
    hasMore: offset + limit < totalCount,
  })
})

app.post('/api/quotes', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  const organisation = organisationId ? await prisma.organisation.findUnique({ where: { id: organisationId } }) : null
  if (!organisation?.name) return res.status(409).json({ message: 'Complete your business profile before creating a quote.' })

  const customerId = String(req.body?.customerId ?? '')
  const customer = await prisma.customer.findFirst({ where: { id: customerId, organisationId: organisationId ?? '__none__' } })
  if (!customer) return res.status(400).json({ message: 'Choose a customer for this quote.' })

  const planLimits = await getEntitlements(organisation.id)
  if (!quotaState(await countQuotesThisMonth(organisation.id), planLimits.quotesPerMonth).allowed) {
    return res.status(403).json({ message: limitReachedMessage('quotes', planLimits.quotesPerMonth), code: PLAN_LIMIT_CODE })
  }

  const amountsInput = normalizeQuoteLines(req.body?.lines ?? [], Number(organisation.defaultTaxRate ?? 0))
  if (!amountsInput) return res.status(400).json({ message: 'Quote lines are invalid.' })
  const priceListId = req.body?.priceListId ? String(req.body.priceListId) : null
  let priceList: { id: string; currency: string; discountType: string; discountValue: unknown; minOrderValue: unknown } | null = null
  if (priceListId) {
    const entitlements = await getEntitlements(organisation.id)
    if (!featureAllowed(entitlements, 'priceLists')) return res.status(403).json({ message: featureUnavailableMessage('priceLists', 'Wholesale price lists'), code: PLAN_FEATURE_CODE })
    priceList = await prisma.priceList.findFirst({ where: { id: priceListId, organisationId: organisation.id, active: true } })
    if (!priceList) return res.status(400).json({ message: 'Choose an active price list from this workspace.' })
    if (priceList.currency !== organisation.currency) return res.status(400).json({ message: 'The price list currency must match the workspace currency.' })
    if (priceList.minOrderValue !== null && amountsInput.subtotal < Number(priceList.minOrderValue)) {
      return res.status(400).json({ message: `This price list requires a minimum order of ${Number(priceList.minOrderValue).toFixed(2)} ${priceList.currency}.` })
    }
  }
  const amounts = priceQuoteAmounts(amountsInput, priceList)
  const validUntil = req.body?.validUntil ? new Date(req.body.validUntil) : null
  if (validUntil && Number.isNaN(validUntil.getTime())) return res.status(400).json({ message: 'Enter a valid expiry date.' })

  try {
    const quote = await prisma.$transaction(async (transaction) => {
      await reserveTrialSlot(transaction, organisation.id, 'quotes')
      const year = new Date().getFullYear()
      const sequence = await transaction.quoteSequence.upsert({
        where: { organisationId_year: { organisationId: organisation.id, year } },
        update: { nextNumber: { increment: 1 } },
        create: { organisationId: organisation.id, year, nextNumber: 1 },
      })
      const documentNumber = `${organisation.quotePrefix || 'QT'}-${year}-${String(sequence.nextNumber).padStart(4, '0')}`
      return transaction.quote.create({
        data: {
          organisationId: organisation.id,
          ownerId: user.id,
          customerId,
          documentNumber,
          currency: organisation.currency,
          priceListId: priceList?.id ?? null,
          validUntil,
          notes: String(req.body?.notes ?? '').trim() || null,
          // A new quote starts with the business's payment details and terms from Settings; the
          // client sends them already prefilled and editable, so only fall back to the settings.
          terms: String(req.body?.terms ?? organisation.terms ?? '').trim() || null,
          paymentInstructions: String(req.body?.paymentInstructions ?? organisation.paymentInstructions ?? '').trim() || null,
          subtotal: amounts.subtotal,
          taxTotal: amounts.taxTotal,
          total: amounts.total,
          lines: { create: amounts.lines },
        },
        include: { customer: { select: { id: true, name: true, phone: true, email: true } }, lines: { orderBy: { position: 'asc' } } },
      })
    })
    res.status(201).json({ quote: serializeQuote(quote) })
  } catch (error) {
    if (error instanceof TrialLimitReachedError) {
      await notifyTrialCap(organisation.id, error.kind)
      return res.status(403).json({ message: error.message, code: PLAN_LIMIT_CODE, kind: error.kind, limit: TRIAL_LIMITS[error.kind] })
    }
    res.status(500).json({ message: 'Unable to create this quote.' })
  }
})

app.post('/api/quotes/:id/revisions', requireTeamRole('OWNER', 'ADMIN'), async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const source = await prisma.quote.findFirst({
    where: { id: String(req.params.id ?? ''), organisationId },
    include: { lines: { orderBy: { position: 'asc' } }, customer: { select: { id: true, name: true, phone: true, email: true } } },
  })
  if (!source) return res.status(404).json({ message: 'Quote not found.' })
  if (source.status === 'DRAFT') return res.status(409).json({ message: 'This quote is already a draft. Open it directly to edit.' })

  let root = source
  while (root.parentQuoteId) {
    const parent = await prisma.quote.findFirst({ where: { id: root.parentQuoteId, organisationId }, select: { id: true, parentQuoteId: true } })
    if (!parent) break
    root = { ...root, ...parent } as typeof source
  }
  const rootPublication = await prisma.quote.findFirst({ where: { id: root.id, organisationId }, select: { publishedVersionId: true, publicToken: true } })
  const publishedSourceId = rootPublication?.publishedVersionId
  const revisionBase = publishedSourceId
    ? await prisma.quote.findFirst({ where: { id: publishedSourceId, organisationId }, include: { lines: { orderBy: { position: 'asc' } }, customer: { select: { id: true, name: true, phone: true, email: true } } } }) ?? source
    : source
  const existingDraft = await prisma.quote.findFirst({
    where: { organisationId, parentQuoteId: revisionBase.id, status: 'DRAFT' },
    include: { customer: { select: { id: true, name: true, phone: true, email: true } }, lines: { orderBy: { position: 'asc' } } },
    orderBy: { version: 'desc' },
  })
  const revisedFrom = serializeQuote({ ...revisionBase, publicToken: rootPublication?.publicToken ?? revisionBase.publicToken })
  if (existingDraft) return res.json({ quote: serializeQuote(existingDraft), revisedFrom })

  const organisation = await prisma.organisation.findUnique({ where: { id: organisationId } })
  if (!organisation) return res.status(404).json({ message: 'Business workspace not found.' })

  // A revision is a new document, so it counts against the monthly plan limit as well as the trial cap.
  const revisionLimits = await getEntitlements(organisationId)
  if (!quotaState(await countQuotesThisMonth(organisationId), revisionLimits.quotesPerMonth).allowed) {
    return res.status(403).json({ message: limitReachedMessage('quotes', revisionLimits.quotesPerMonth), code: PLAN_LIMIT_CODE })
  }
  let revision
  try {
    revision = await prisma.$transaction(async (tx) => {
    await reserveTrialSlot(tx, organisationId, 'quotes')
    const year = new Date().getFullYear()
    const sequence = await tx.quoteSequence.upsert({
      where: { organisationId_year: { organisationId, year } },
      update: { nextNumber: { increment: 1 } },
      create: { organisationId, year, nextNumber: 1 },
    })
    const documentNumber = `${organisation.quotePrefix || 'QT'}-${year}-${String(sequence.nextNumber).padStart(4, '0')}`
    return tx.quote.create({
      data: {
        organisationId,
        ownerId: user.id,
        customerId: revisionBase.customerId,
        documentNumber,
        parentQuoteId: revisionBase.id,
        version: revisionBase.version + 1,
        currency: revisionBase.currency,
        baseCurrency: revisionBase.baseCurrency,
        exchangeRate: revisionBase.exchangeRate,
        exchangeRateAsOf: revisionBase.exchangeRateAsOf,
        exchangeRateSource: revisionBase.exchangeRateSource,
        fxMarginPercent: revisionBase.fxMarginPercent,
        validUntil: revisionBase.validUntil,
        notes: revisionBase.notes,
        terms: revisionBase.terms,
        paymentInstructions: revisionBase.paymentInstructions,
        subtotal: revisionBase.subtotal,
        taxTotal: revisionBase.taxTotal,
        total: revisionBase.total,
        lines: { create: revisionBase.lines.map((line) => ({ description: line.description, quantity: line.quantity, unit: line.unit, unitPrice: line.unitPrice, taxRate: line.taxRate, position: line.position, baseUnitPrice: line.baseUnitPrice, fxSourceUnitPrice: line.fxSourceUnitPrice })) },
      },
      include: { customer: { select: { id: true, name: true, phone: true, email: true } }, lines: { orderBy: { position: 'asc' } } },
    })
    })
  } catch (error) {
    if (error instanceof TrialLimitReachedError) {
      await notifyTrialCap(organisationId, error.kind)
      return res.status(403).json({ message: error.message, code: PLAN_LIMIT_CODE, kind: error.kind, limit: TRIAL_LIMITS[error.kind] })
    }
    throw error
  }
  return res.status(201).json({ quote: serializeQuote(revision), revisedFrom })
})

app.get('/api/quotes/:id', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const quoteId = String(req.params.id ?? '')
  const quote = await prisma.quote.findFirst({
    where: { id: quoteId, organisationId: await getOrganisationId(user.id) ?? '__none__' },
    include: { customer: { select: { id: true, name: true, phone: true, email: true } }, organisation: true, lines: { orderBy: { position: 'asc' } } },
  })
  if (!quote) return res.status(404).json({ message: 'Quote not found.' })
  res.json({ quote: { ...serializeQuote(quote), fxLine: quoteFxLine(quote) } })
})

app.get('/api/quotes/:id/pdf', requireAuth, async (req, res) => {
  if (!serverPdfAvailable(res)) return
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(404).json({ message: 'Business workspace not found.' })
  const quote = await prisma.quote.findFirst({
    where: { id: String(req.params.id ?? ''), organisationId },
    include: {
      customer: true,
      organisation: { select: { name: true, email: true, phone: true, country: true, website: true, logoUrl: true, address: true, kraPin: true, vatNumber: true, paymentInstructions: true } },
      lines: { orderBy: { position: 'asc' } },
    },
  })
  if (!quote) return res.status(404).json({ message: 'Quote not found.' })
  const snapshot = resolvePdfSnapshot(quote.designSnapshot, pdfBusiness(quote.organisation), quote.organisation.logoUrl)
  const design = quote.designSnapshot ? snapshot.design : await currentDocumentDesign(organisationId)
  const business = snapshot.business
  const data: PdfData = {
    kind: 'quote', documentNumber: quote.documentNumber, createdAt: quote.createdAt.toISOString(), validUntil: quote.validUntil?.toISOString() ?? null,
    currency: quote.currency, subtotal: Number(quote.subtotal), taxTotal: Number(quote.taxTotal), total: Number(quote.total), notes: quote.notes, paymentInstructions: quote.paymentInstructions, terms: quote.terms, lines: quotePdfLineAmounts(quote.lines.map((line) => ({ description: line.description, quantity: Number(line.quantity), unit: line.unit, unitPrice: Number(line.unitPrice), taxRate: line.taxRate === null ? null : Number(line.taxRate) })), Number(quote.subtotal)),
    fxLine: quoteFxLine(quote),
    customer: { name: quote.customer.name, email: quote.customer.email, phone: quote.customer.phone }, business,
    publicUrl: quote.publicToken ? `${(process.env.PLATFORM_URL ?? 'http://localhost:5174').replace(/\/$/, '')}/quote/${encodeURIComponent(quote.publicToken)}` : null,
  }
  try { await renderAndSendPdf(res, data, design, snapshot.logoUrl, pdfFilename(quote.documentNumber, 'quotation')) }
  catch (error) { return res.status(503).json({ message: error instanceof Error ? error.message : 'Could not render this quotation.' }) }
})

app.get('/api/invoices/:id/pdf', requireAuth, async (req, res) => {
  if (!serverPdfAvailable(res)) return
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(404).json({ message: 'Business workspace not found.' })
  const invoice = await prisma.invoice.findFirst({
    where: { id: String(req.params.id ?? ''), organisationId },
    include: {
      customer: true,
      organisation: { select: { name: true, email: true, phone: true, country: true, website: true, logoUrl: true, address: true, kraPin: true, vatNumber: true } },
      sourceQuote: { select: { documentNumber: true, publicToken: true } },
    },
  })
  if (!invoice) return res.status(404).json({ message: 'Invoice not found.' })
  const snapshot = resolvePdfSnapshot(invoice.designSnapshot, pdfBusiness(invoice.organisation), invoice.organisation.logoUrl)
  const design = invoice.designSnapshot ? snapshot.design : await currentDocumentDesign(organisationId)
  const rawLines = Array.isArray(invoice.lineItems) ? invoice.lineItems as Array<Record<string, unknown>> : []
  const lines: PdfLine[] = rawLines.map((line) => {
    const quantity = Number(line.quantity ?? 0)
    const unitPrice = Number(line.unitPrice ?? 0)
    return { description: String(line.description ?? 'Work item'), quantity, unit: String(line.unit ?? 'unit'), unitPrice, taxRate: line.taxRate === null || line.taxRate === undefined ? null : Number(line.taxRate), amount: roundMoney(quantity * unitPrice) }
  })
  const subtotal = Number(invoice.subtotal)
  const reconciledLines = quotePdfLineAmounts(lines.map(({ amount: _amount, ...line }) => line), subtotal)
  const data: PdfData = {
    kind: 'invoice', documentNumber: invoice.invoiceNumber, quoteNumber: invoice.sourceQuote?.documentNumber ?? null,
    issueDate: invoice.issueDate.toISOString(), dueDate: invoice.dueDate?.toISOString() ?? null, currency: invoice.currency,
    subtotal, taxTotal: Number(invoice.taxTotal), total: Number(invoice.total), amountPaid: Number(invoice.amountPaid), balanceDue: Number(invoice.balanceDue),
    depositRequired: invoice.depositRequired === null ? null : Number(invoice.depositRequired), notes: invoice.notes,
    lines: reconciledLines, customer: { name: invoice.customer.name, email: invoice.customer.email, phone: invoice.customer.phone }, business: snapshot.business,
    publicUrl: invoice.sourceQuote?.publicToken ? `${(process.env.PLATFORM_URL ?? 'http://localhost:5174').replace(/\/$/, '')}/quote/${encodeURIComponent(invoice.sourceQuote.publicToken)}` : null,
  }
  try { await renderAndSendPdf(res, data, design, snapshot.logoUrl, pdfFilename(invoice.invoiceNumber, 'invoice')) }
  catch (error) { return res.status(503).json({ message: error instanceof Error ? error.message : 'Could not render this invoice.' }) }
})

app.get('/api/payments/:paymentId/receipt.pdf', requireAuth, async (req, res) => {
  if (!serverPdfAvailable(res)) return
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(404).json({ message: 'Business workspace not found.' })
  const payment = await prisma.payment.findFirst({
    where: { id: String(req.params.paymentId ?? ''), organisationId },
    include: {
      invoice: { include: { customer: true, sourceQuote: { select: { designSnapshot: true } } } },
      organisation: { select: { name: true, email: true, phone: true, country: true, website: true, logoUrl: true, address: true, kraPin: true, vatNumber: true } },
    },
  })
  if (!payment) return res.status(404).json({ message: 'Payment not found.' })
  const fallbackBusiness = pdfBusiness(payment.organisation)
  const sourceSnapshot = payment.designSnapshot ?? payment.invoice.designSnapshot
  const snapshot = resolvePdfSnapshot(sourceSnapshot, fallbackBusiness, payment.organisation.logoUrl)
  const design = sourceSnapshot ? snapshot.design : await currentDocumentDesign(organisationId)
  const data: PdfData = {
    kind: 'receipt', documentNumber: payment.receiptNumber, invoiceNumber: payment.invoice.invoiceNumber,
    paymentDate: payment.paymentDate.toISOString(), currency: payment.currency, amount: Number(payment.amount),
    balanceDue: readReceiptBalance(payment.designSnapshot, Number(payment.invoice.balanceDue)), method: payment.method, reference: payment.reference,
    customer: { name: payment.invoice.customer.name, email: payment.invoice.customer.email, phone: payment.invoice.customer.phone },
    business: snapshot.business,
  }
  try { await renderAndSendPdf(res, data, design, snapshot.logoUrl, pdfFilename(payment.receiptNumber, 'receipt')) }
  catch (error) { return res.status(503).json({ message: error instanceof Error ? error.message : 'Could not render this receipt.' }) }
})

async function ensureQuoteInbox(organisationId: string) {
  const rows = await prisma.quoteMessage.findMany({ where: { organisationId }, orderBy: { createdAt: 'asc' }, take: 2000, include: { quote: { select: { id: true, documentNumber: true, status: true, customerId: true, customer: { select: { name: true, contactId: true } } } } } })
  const groups = new Map<string, typeof rows>()
  for (const row of rows) groups.set(row.quoteId, [...(groups.get(row.quoteId) ?? []), row])
  for (const [quoteId, messages] of groups) {
    const first = messages[0]
    if (!first) continue
    const conversation = await prisma.inboxConversation.upsert({ where: { organisationId_channel_externalKey: { organisationId, channel: 'QUOTE', externalKey: quoteId } }, create: { organisationId, channel: 'QUOTE', externalKey: quoteId, quoteId, subject: first.quote.documentNumber, contactId: first.quote.customer.contactId, lastMessageAt: messages[messages.length - 1]?.createdAt ?? first.createdAt }, update: { lastMessageAt: messages[messages.length - 1]?.createdAt ?? first.createdAt } })
    const existing = await prisma.inboxMessage.findMany({ where: { conversationId: conversation.id, externalId: { in: messages.map((message) => message.id) } }, select: { externalId: true } })
    const known = new Set(existing.map((message) => message.externalId))
    const fresh = messages.filter((message) => !known.has(message.id))
    if (fresh.length) {
      await prisma.inboxMessage.createMany({ data: fresh.map((message) => ({ conversationId: conversation.id, externalId: message.id, direction: message.authorType === 'CUSTOMER' ? 'INBOUND' : 'OUTBOUND', authorName: message.authorName, content: message.content, createdAt: message.createdAt, deliveryStatus: 'SENT' })), skipDuplicates: true })
      const unread = fresh.filter((message) => message.authorType === 'CUSTOMER').length
      if (unread) await prisma.inboxConversation.update({ where: { id: conversation.id }, data: { unreadCount: { increment: unread } } })
    }
  }
}
// Project public requests into the Inbox as ENQUIRY conversations.
//
// The enquiry row stays the source of truth. Each sync rebuilds the thread's
// synthetic messages (the request itself, plus the AI-drafted reply) from that
// row, so the inbox view can never drift from the request the customer sent.
// Messages the business actually sent are ordinary OUTBOUND rows and are left
// alone — only the synthetic ones are refreshed.
async function ensureEnquiryInbox(organisationId: string) {
  const bookshopRows = await prisma.bookshopEnquiry.findMany({ where: { bookshopOrgId: organisationId }, orderBy: { createdAt: 'desc' }, take: 200 })
  const scopeRows = await prisma.scopeEnquiry.findMany({ where: { organisationId }, orderBy: { createdAt: 'desc' }, take: 200 })

  const rows: EnquiryConversationRow[] = [
    ...bookshopRows.map((item) => ({
      id: item.id,
      kind: 'BOOKSHOP' as EnquiryKind,
      reference: item.reference,
      requester: item.parentName,
      phone: item.phone,
      headline: item.schoolName ? `Booklist request for ${item.schoolName}` : 'Booklist request',
      detail: null,
      location: item.location,
      extra: null,
      attachmentUrl: item.attachmentUrl,
      source: item.source,
      status: item.status,
      createdAt: item.createdAt,
      schoolName: item.schoolName,
      grade: item.grade,
      instructions: item.instructions,
      aiStatus: item.aiStatus,
      aiDraft: item.aiDraft,
      aiDraftError: item.aiDraftError,
      aiDraftedAt: item.aiDraftedAt,
    })),
    ...scopeRows.map((item) => ({
      id: item.id,
      kind: 'SCOPE' as EnquiryKind,
      reference: item.reference,
      requester: item.contactName,
      phone: item.phone,
      headline: scopeEnquiryHeadline(item.scope),
      detail: item.detail,
      location: item.location,
      extra: item.extra,
      attachmentUrl: item.attachmentUrl,
      source: item.source,
      status: item.status,
      createdAt: item.createdAt,
      scope: item.scope,
      eventDate: item.eventDate,
      aiStatus: item.aiStatus,
      aiDraft: item.aiDraft,
      aiDraftError: item.aiDraftError,
      aiDraftedAt: item.aiDraftedAt,
    })),
  ]

  for (const row of rows) {
    const externalKey = enquiryExternalKey(row.kind, row.id)
    // Link the thread to the customer when we can find them by phone, so the
    // inbox shows a name and the contact is one click away. Contacts store
    // WhatsApp-normalised digits, while a web form keeps whatever the customer
    // typed, so try both forms before giving up.
    const phoneForms = row.phone
      ? [...new Set([row.phone, normalizeBusinessWhatsAppRecipient(row.phone)].filter((value): value is string => Boolean(value)))]
      : []
    const contact = phoneForms.length
      ? await prisma.contact.findFirst({ where: { organisationId, phone: { in: phoneForms }, archivedAt: null }, select: { id: true } })
      : null

    const conversation = await prisma.inboxConversation.upsert({
      where: { organisationId_channel_externalKey: { organisationId, channel: ENQUIRY_CHANNEL, externalKey } },
      create: {
        organisationId,
        channel: ENQUIRY_CHANNEL,
        externalKey,
        subject: enquirySubject(row),
        contactId: contact?.id ?? null,
        lastMessageAt: row.createdAt,
      },
      update: {
        subject: enquirySubject(row),
        ...(contact?.id ? { contactId: contact.id } : {}),
        // A closed request should leave the "Open conversations" inbox filter,
        // so mirror the enquiry's own status onto the thread. This runs both
        // ways: reopening the request reopens the thread.
        status: row.status === 'CLOSED' ? 'CLOSED' : 'OPEN',
      },
    })

    // The request itself: one inbound message, always in sync with the row.
    const requestExternalId = enquiryRequestExternalId(row)
    await prisma.inboxMessage.upsert({
      where: { conversationId_externalId: { conversationId: conversation.id, externalId: requestExternalId } },
      create: {
        conversationId: conversation.id,
        externalId: requestExternalId,
        direction: 'INBOUND',
        authorName: row.requester || 'Customer',
        content: enquiryRequestMessage(row),
        deliveryStatus: 'RECEIVED',
        createdAt: row.createdAt,
      },
      update: { content: enquiryRequestMessage(row), authorName: row.requester || 'Customer' },
    })

    // The AI-drafted reply: an outbound DRAFT the business can send or edit.
    //
    // Once the draft is sent its externalId is replaced with the provider's
    // message id, so the stable draft key no longer matches. Look the message
    // up by its stable id *or* by the sent marker before deciding to create
    // one — otherwise every inbox reload would re-add a draft that has
    // already gone out.
    const draft = enquiryDraftMessage(row)
    const draftExternalId = enquiryDraftExternalId(row)
    const existingDraft = await prisma.inboxMessage.findFirst({
      where: {
        conversationId: conversation.id,
        direction: 'OUTBOUND',
        OR: [
          { externalId: draftExternalId },
          { externalId: `sent-${draftExternalId}` },
        ],
      },
      select: { id: true, externalId: true, deliveryStatus: true },
    })
    if (existingDraft) {
      // Already sent — leave the record alone. Still pending — refresh its text
      // so an edited AI draft shows the new wording.
      if (existingDraft.deliveryStatus === 'DRAFT' && draft) {
        await prisma.inboxMessage.update({ where: { id: existingDraft.id }, data: { content: draft.content } })
      }
    } else if (draft) {
      await prisma.inboxMessage.create({
        data: {
          conversationId: conversation.id,
          externalId: draftExternalId,
          direction: 'OUTBOUND',
          authorName: 'iQuote assistant',
          content: draft.content,
          deliveryStatus: 'DRAFT',
          createdAt: row.aiDraftedAt ?? row.createdAt,
        },
      })
    } else {
      // The draft was removed or failed: drop the stale suggestion so the
      // thread never shows a reply that no longer exists.
      await prisma.inboxMessage.deleteMany({ where: { conversationId: conversation.id, externalId: draftExternalId } })
    }
  }
}

/** A human-readable headline for a scope enquiry, using the scope registry. */
function scopeEnquiryHeadline(scope: string) {
  const definition = scopeBySlug(scope)
  return definition ? `${definition.requestNoun} request` : 'Request'
}

async function ensureWhatsAppInbox(organisationId: string) {
  const threads = await prisma.whatsAppAssistantThread.findMany({ where: { organisationId }, orderBy: { updatedAt: 'desc' }, take: 500 })
  for (const thread of threads) {
    const contact = await prisma.contact.findFirst({ where: { organisationId, phone: thread.phone, archivedAt: null }, select: { id: true } }) ?? await prisma.contact.create({ data: { organisationId, name: `WhatsApp ${thread.phone}`, phone: thread.phone, source: 'WHATSAPP' }, select: { id: true } })
    const conversation = await prisma.inboxConversation.upsert({ where: { organisationId_channel_externalKey: { organisationId, channel: 'WHATSAPP', externalKey: thread.phone } }, create: { organisationId, channel: 'WHATSAPP', externalKey: thread.phone, subject: thread.phone, contactId: contact?.id ?? null, lastMessageAt: thread.updatedAt }, update: { lastMessageAt: thread.updatedAt, ...(contact ? { contactId: contact.id } : {}) } })
    const history = Array.isArray(thread.messages) ? thread.messages.filter((entry: unknown): entry is { role: string; content: string } => Boolean(entry && typeof entry === 'object' && ['user', 'assistant'].includes(String((entry as { role?: unknown }).role)) && typeof (entry as { content?: unknown }).content === 'string')) : []
    for (const [index, entry] of history.entries()) {
      const externalId = `history-${createHash('sha1').update(`${index}:${entry.role}:${entry.content}`).digest('hex').slice(0, 20)}`
      await prisma.inboxMessage.upsert({ where: { conversationId_externalId: { conversationId: conversation.id, externalId } }, create: { conversationId: conversation.id, externalId, direction: entry.role === 'user' ? 'INBOUND' : 'OUTBOUND', authorName: entry.role === 'user' ? contact ? 'Customer' : thread.phone : 'iQuote assistant', content: entry.content, createdAt: thread.updatedAt }, update: {} })
    }
  }
}
app.get('/api/inbox/unread-count', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  // The sidebar badge and the Inbox header must agree, so both read the same
  // source of truth: the unread counter on the conversations themselves.
  // The projections are not run here on purpose — this endpoint is polled
  // often and must stay cheap. The Inbox page runs them when it opens.
  const rows = await prisma.inboxConversation.groupBy({ by: ['channel'], where: { organisationId, status: 'OPEN' }, _sum: { unreadCount: true } })
  const unreadCount = rows.reduce((sum, row) => sum + (row._sum.unreadCount ?? 0), 0)
  return res.json({ unreadCount })
})

app.get('/api/inbox', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  await Promise.all([ensureQuoteInbox(organisationId), ensureWhatsAppInbox(organisationId), ensureEnquiryInbox(organisationId)])
  const channel = String(req.query.channel ?? 'ALL').toUpperCase()
  const status = String(req.query.status ?? 'OPEN').toUpperCase()
  const search = String(req.query.search ?? '').trim()
  const conversations = await prisma.inboxConversation.findMany({ where: { organisationId, ...(channel !== 'ALL' ? { channel } : {}), ...(status !== 'ALL' ? { status } : {}), ...(search ? { OR: [{ subject: { contains: search, mode: 'insensitive' as const } }, { contact: { name: { contains: search, mode: 'insensitive' as const } } }, { contact: { phone: { contains: search, mode: 'insensitive' as const } } }] } : {}) }, include: { contact: { select: { id: true, name: true, company: true, phone: true, email: true } }, messages: { orderBy: { createdAt: 'desc' }, take: 1 } }, orderBy: { lastMessageAt: 'desc' }, take: 200 })
  const counts = await prisma.inboxConversation.groupBy({ by: ['channel'], where: { organisationId, status: 'OPEN' }, _count: { _all: true }, _sum: { unreadCount: true } })
  const members = await prisma.user.findMany({ where: { activeOrganisationId: organisationId }, orderBy: { name: 'asc' }, select: { id: true, name: true } })
  const whatsapp = await prisma.whatsAppConnection.findUnique({ where: { organisationId }, select: { status: true, assistantEnabled: true, phoneNumber: true } })
  // Enquiry threads need the request details the inbox list cannot show:
  // the reference, the status, the AI draft and where to find the attachment.
  const enquiryKeys = conversations.filter((conversation) => conversation.channel === ENQUIRY_CHANNEL).map((conversation) => parseEnquiryExternalKey(conversation.externalKey)).filter((value): value is { kind: EnquiryKind; enquiryId: string } => Boolean(value))
  const bookshopEnquiryIds = enquiryKeys.filter((key) => key.kind === 'BOOKSHOP').map((key) => key.enquiryId)
  const scopeEnquiryIds = enquiryKeys.filter((key) => key.kind === 'SCOPE').map((key) => key.enquiryId)
  const [bookshopEnquiries, scopeEnquiries] = await Promise.all([
    bookshopEnquiryIds.length ? prisma.bookshopEnquiry.findMany({ where: { id: { in: bookshopEnquiryIds }, bookshopOrgId: organisationId } }) : [],
    scopeEnquiryIds.length ? prisma.scopeEnquiry.findMany({ where: { id: { in: scopeEnquiryIds }, organisationId } }) : [],
  ])
  const enquiryPayloads: Record<string, unknown> = {}
  for (const item of bookshopEnquiries) {
    enquiryPayloads[enquiryExternalKey('BOOKSHOP', item.id)] = {
      kind: 'BOOKSHOP',
      reference: item.reference,
      requester: item.parentName,
      phone: item.phone,
      schoolName: item.schoolName,
      grade: item.grade,
      location: item.location,
      instructions: item.instructions,
      attachmentUrl: item.attachmentUrl ? `/api/bookshop-enquiries/${encodeURIComponent(item.id)}/attachment` : null,
      source: item.source,
      status: item.status,
      aiStatus: item.aiStatus,
      aiDraft: item.aiDraft,
      aiDraftError: item.aiDraftError,
      aiDraftedAt: item.aiDraftedAt,
      createdAt: item.createdAt,
    }
  }
  for (const item of scopeEnquiries) {
    enquiryPayloads[enquiryExternalKey('SCOPE', item.id)] = {
      kind: 'SCOPE',
      reference: item.reference,
      requester: item.contactName,
      phone: item.phone,
      scope: item.scope,
      location: item.location,
      eventDate: item.eventDate,
      detail: item.detail,
      extra: item.extra,
      attachmentUrl: item.attachmentUrl ? `/api/scope-enquiries/${encodeURIComponent(item.id)}/attachment` : null,
      source: item.source,
      status: item.status,
      aiStatus: item.aiStatus,
      aiDraft: item.aiDraft,
      aiDraftError: item.aiDraftError,
      aiDraftedAt: item.aiDraftedAt,
      createdAt: item.createdAt,
    }
  }
  return res.json({ conversations: conversations.map((conversation) => ({ ...conversation, latestMessage: conversation.messages[0] ?? null, messages: undefined, enquiry: conversation.channel === ENQUIRY_CHANNEL ? (enquiryPayloads[conversation.externalKey] ?? null) : null })), counts: counts.map((row) => ({ channel: row.channel, total: row._count._all, unread: row._sum.unreadCount ?? 0 })), members, channels: { QUOTE: 'CONNECTED', WHATSAPP: whatsapp?.status ?? 'DISCONNECTED', FACEBOOK: 'NOT_CONNECTED', INSTAGRAM: 'NOT_CONNECTED' }, whatsappAssistantEnabled: Boolean(whatsapp?.assistantEnabled) })
})
app.get('/api/inbox/:id/messages', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  const conversation = await prisma.inboxConversation.findFirst({ where: { id: String(req.params.id), organisationId: organisationId ?? '__none__' }, select: { id: true } })
  if (!conversation) return res.status(404).json({ message: 'Conversation not found.' })
  await prisma.inboxConversation.update({ where: { id: conversation.id }, data: { unreadCount: 0 } })
  return res.json({ messages: await prisma.inboxMessage.findMany({ where: { conversationId: conversation.id }, orderBy: { createdAt: 'asc' }, take: 500 }) })
})
app.post('/api/inbox/:id/reply', requireTeamRole('OWNER', 'ADMIN'), async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  const conversation = await prisma.inboxConversation.findFirst({ where: { id: String(req.params.id), organisationId: organisationId ?? '__none__' } })
  if (!conversation) return res.status(404).json({ message: 'Conversation not found.' })
  const content = String(req.body?.content ?? '').trim()
  if (!content || content.length > 4000) return res.status(400).json({ message: 'Write a reply up to 4,000 characters.' })
  if (conversation.status === 'CLOSED') return res.status(409).json({ message: 'Reopen this conversation before replying.' })
  const draftMessageId = typeof req.body?.draftMessageId === 'string' ? req.body.draftMessageId : ''
  const draftMessage = draftMessageId ? await prisma.inboxMessage.findFirst({ where: { id: draftMessageId, conversationId: conversation.id, direction: 'OUTBOUND', deliveryStatus: 'DRAFT' } }) : null
  if (draftMessageId && !draftMessage) return res.status(409).json({ message: 'This AI suggestion is no longer available. Refresh the conversation and try again.' })
  if (conversation.channel === 'QUOTE' && conversation.quoteId) {
    const quote = await prisma.quote.findFirst({ where: { id: conversation.quoteId, organisationId: organisationId ?? '__none__' }, include: { owner: { select: { name: true } } } })
    if (!quote || quote.status === 'DRAFT') return res.status(409).json({ message: 'This quote conversation is unavailable.' })
    if (quote.status === 'EXPIRED') return res.status(409).json({ message: 'This quote has expired; messaging is closed.' })
    const message = await prisma.quoteMessage.create({ data: { quoteId: quote.id, organisationId: quote.organisationId, authorUserId: user.id, authorType: 'BUSINESS', authorName: user.name, content } })
    if (draftMessage) await prisma.inboxMessage.update({ where: { id: draftMessage.id }, data: { externalId: message.id, authorName: user.name, content, deliveryStatus: 'SENT', createdAt: message.createdAt } })
    else await prisma.inboxMessage.create({ data: { conversationId: conversation.id, externalId: message.id, direction: 'OUTBOUND', authorName: user.name, content, deliveryStatus: 'SENT', createdAt: message.createdAt } })
    await prisma.inboxConversation.update({ where: { id: conversation.id }, data: { lastMessageAt: message.createdAt } })
    return res.status(201).json({ message })
  }
  if (conversation.channel === 'WHATSAPP') {
    try {
      const providerId = await whatsapp.send(organisationId!, conversation.externalKey, content)
      const message = draftMessage
        ? await prisma.inboxMessage.update({ where: { id: draftMessage.id }, data: { externalId: providerId, authorName: user.name, content, deliveryStatus: 'SENT' } })
        : await prisma.inboxMessage.create({ data: { conversationId: conversation.id, externalId: providerId, direction: 'OUTBOUND', authorName: user.name, content, deliveryStatus: 'SENT' } })
      await prisma.inboxConversation.update({ where: { id: conversation.id }, data: { lastMessageAt: message.createdAt } })
      const thread = await prisma.whatsAppAssistantThread.findUnique({ where: { organisationId_phone: { organisationId: organisationId!, phone: conversation.externalKey } }, select: { messages: true } })
      const history = Array.isArray(thread?.messages) ? thread.messages : []
      await prisma.whatsAppAssistantThread.upsert({ where: { organisationId_phone: { organisationId: organisationId!, phone: conversation.externalKey } }, create: { organisationId: organisationId!, phone: conversation.externalKey, messages: [...history, { role: 'assistant', content }].slice(-12) }, update: { messages: [...history, { role: 'assistant', content }].slice(-12) } })
      return res.status(201).json({ message })
    } catch (sendError) { return res.status(409).json({ message: sendError instanceof Error ? sendError.message : 'Could not send WhatsApp message.' }) }
  }
  if (conversation.channel === 'ENQUIRY') {
    // An enquiry thread is a request that arrived over the web. The reply goes
    // back the way the customer expects a reply: on WhatsApp, to the phone
    // number they left. The thread itself stays as the written record.
    const key = parseEnquiryExternalKey(conversation.externalKey)
    const phone = key
      ? await prisma.bookshopEnquiry.findFirst({ where: { id: key.enquiryId, bookshopOrgId: organisationId! }, select: { phone: true } })
        ?? await prisma.scopeEnquiry.findFirst({ where: { id: key.enquiryId, organisationId: organisationId! }, select: { phone: true } })
      : null
    if (!phone?.phone) return res.status(400).json({ message: 'This request has no phone number to reply to.' })
    // Web forms accept the number the customer typed ("0712 345 678"), so put
    // it in the same international form the rest of WhatsApp sending expects.
    const recipient = normalizeBusinessWhatsAppRecipient(phone.phone)
    if (!recipient) return res.status(400).json({ message: 'This request has a phone number WhatsApp cannot use. Ask the customer for a number with a country code.' })
    try {
      const providerId = await whatsapp.send(organisationId!, recipient, content)
      // Keep the stable draft id so a later inbox reload recognises this reply
      // as already sent instead of re-adding the suggestion.
      const sentExternalId = draftMessage?.externalId?.startsWith('enquiry-draft-') ? `sent-${draftMessage.externalId}` : providerId
      const message = draftMessage
        ? await prisma.inboxMessage.update({ where: { id: draftMessage.id }, data: { externalId: sentExternalId, authorName: user.name, content, deliveryStatus: 'SENT' } })
        : await prisma.inboxMessage.create({ data: { conversationId: conversation.id, externalId: providerId, direction: 'OUTBOUND', authorName: user.name, content, deliveryStatus: 'SENT' } })
      await prisma.inboxConversation.update({ where: { id: conversation.id }, data: { lastMessageAt: message.createdAt } })
      // Replying to a new request means the business has picked it up.
      if (key) {
        if (key.kind === 'BOOKSHOP') await prisma.bookshopEnquiry.updateMany({ where: { id: key.enquiryId, bookshopOrgId: organisationId!, status: 'NEW' }, data: { status: 'REVIEWING' } })
        else await prisma.scopeEnquiry.updateMany({ where: { id: key.enquiryId, organisationId: organisationId!, status: 'NEW' }, data: { status: 'REVIEWING' } })
      }
      return res.status(201).json({ message })
    } catch (sendError) { return res.status(409).json({ message: sendError instanceof Error ? sendError.message : 'Could not send this reply.' }) }
  }
  return res.status(400).json({ message: 'This channel does not support replies yet.' })
})
app.post('/api/whatsapp/send-message', requireTeamRole('OWNER', 'ADMIN'), async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const content = typeof req.body?.content === 'string' ? req.body.content.trim() : ''
  if (!content || content.length > 4000) return res.status(400).json({ message: 'Write a WhatsApp message up to 4,000 characters.' })
  try {
    const sent = await sendBusinessWhatsAppMessage(organisationId, req.body?.phone, content)
    return res.status(201).json({ message: 'WhatsApp message sent with Baileys.', phone: sent.phone })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Baileys could not send this WhatsApp message.'
    return res.status(message.includes('wait a moment') ? 429 : message.startsWith('Connect this business') ? 409 : message.startsWith('Enter a valid') ? 400 : 502).json({ message })
  }
})

app.patch('/api/inbox/:id', requireTeamRole('OWNER', 'ADMIN'), async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  const conversation = await prisma.inboxConversation.findFirst({ where: { id: String(req.params.id), organisationId: organisationId ?? '__none__' } })
  if (!conversation) return res.status(404).json({ message: 'Conversation not found.' })
  const status = req.body?.status === undefined ? conversation.status : String(req.body.status).toUpperCase()
  const assignedToId = req.body?.assignedToId === undefined ? conversation.assignedToId : req.body.assignedToId ? String(req.body.assignedToId) : null
  if (!['OPEN', 'CLOSED', 'SNOOZED'].includes(status)) return res.status(400).json({ message: 'Choose open, closed, or snoozed.' })
  if (assignedToId && !await prisma.user.findFirst({ where: { id: assignedToId, activeOrganisationId: organisationId } })) return res.status(400).json({ message: 'Choose a team member in this workspace.' })
  const updated = await prisma.inboxConversation.update({ where: { id: conversation.id }, data: { status, assignedToId } })
  // Closing an enquiry thread closes the request it came from, so the request
  // list and the inbox never disagree about what is still outstanding.
  if (conversation.channel === ENQUIRY_CHANNEL) {
    const key = parseEnquiryExternalKey(conversation.externalKey)
    if (key) {
      const enquiryStatus = status === 'CLOSED' ? 'CLOSED' : status === 'OPEN' ? 'NEW' : undefined
      if (enquiryStatus) {
        if (key.kind === 'BOOKSHOP') await prisma.bookshopEnquiry.updateMany({ where: { id: key.enquiryId, bookshopOrgId: organisationId! }, data: { status: enquiryStatus } })
        else await prisma.scopeEnquiry.updateMany({ where: { id: key.enquiryId, organisationId: organisationId! }, data: { status: enquiryStatus } })
      }
    }
  }
  return res.json({ conversation: updated })
})

app.get('/api/notifications/stream', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  subscribeToNotifications(organisationId, user.id, res)
})

/**
 * Create a notification and push it to the organisation's live streams.
 *
 * Every notification in the app should go through here so the bell, the
 * toast and the chime all react to the same event.
 */
async function createAndBroadcastNotification(input: {
  recipientUserId: string
  organisationId: string
  type: string
  title: string
  body: string
  sourceKey: string
  quoteId?: string | null
  quoteMessageId?: string | null
}) {
  const notification = await prisma.notification.upsert({
    where: { sourceKey: input.sourceKey },
    update: {},
    create: {
      recipientUserId: input.recipientUserId,
      organisationId: input.organisationId,
      type: input.type,
      title: input.title,
      body: input.body,
      sourceKey: input.sourceKey,
      quoteId: input.quoteId ?? null,
      quoteMessageId: input.quoteMessageId ?? null,
    },
    include: { quote: { select: { id: true, documentNumber: true } } },
  }).catch(() => null)
  if (!notification) return null
  publishToOrganisation(input.organisationId, 'notification', {
    id: notification.id,
    type: notification.type,
    title: notification.title,
    body: notification.body,
    quote: notification.quote,
    createdAt: notification.createdAt,
  })
  return notification
}

app.get('/api/notifications', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const where = { recipientUserId: user.id, type: { not: 'PRODUCT_UPDATE' } }
  const notifications = await prisma.notification.findMany({ where, include: { quote: { select: { id: true, documentNumber: true } } }, orderBy: { createdAt: 'desc' }, take: 30 })
  const unreadCount = await prisma.notification.count({ where: { ...where, readAt: null } })
  res.json({ notifications, unreadCount })
})

app.get('/api/product-updates', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const where = { recipientUserId: user.id, type: 'PRODUCT_UPDATE' }
  const [updates, unreadCount] = await Promise.all([
    prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, take: 30, select: { id: true, title: true, body: true, readAt: true, createdAt: true } }),
    prisma.notification.count({ where: { ...where, readAt: null } }),
  ])
  res.json({ updates, unreadCount })
})

app.post('/api/notifications/read-all', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  await prisma.notification.updateMany({ where: { recipientUserId: user.id, readAt: null, type: { not: 'PRODUCT_UPDATE' } }, data: { readAt: new Date() } })
  res.json({ ok: true })
})

app.post('/api/product-updates/read-all', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  await prisma.notification.updateMany({ where: { recipientUserId: user.id, type: 'PRODUCT_UPDATE', readAt: null }, data: { readAt: new Date() } })
  res.json({ ok: true })
})

app.post('/api/notifications/:id/read', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  await prisma.notification.updateMany({ where: { id: String(req.params.id), recipientUserId: user.id, readAt: null }, data: { readAt: new Date() } })
  res.json({ ok: true })
})

// ---- Quote conversation attachments ----
// Files shared in a quote thread are stored outside the public uploads folder
// and served only through an authorised endpoint. The customer side reaches
// them with the quote's public token, the business side with their session.
const QUOTE_ATTACHMENT_MAX_BYTES = 6 * 1024 * 1024
const QUOTE_ATTACHMENT_TYPES: Record<string, string> = {
  'application/pdf': '.pdf',
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'text/plain': '.txt',
  'text/csv': '.csv',
}
const quotePrivateUploadsDir = join(uploadsDir, 'quote-private')
app.use('/uploads/quote-private', (_req, res) => res.status(404).end())

function parseQuoteAttachment(body: unknown):
  | { value: { buffer: Buffer; mimeType: string; originalFilename: string; extension: string } }
  | { error: string; status: number } {
  const input = body && typeof body === 'object' ? body as Record<string, unknown> : {}
  const mimeType = typeof input.mimeType === 'string' ? input.mimeType.toLowerCase() : ''
  const extension = QUOTE_ATTACHMENT_TYPES[mimeType]
  const encoded = typeof input.contentBase64 === 'string' ? input.contentBase64 : ''
  if (!extension || !encoded || encoded.length > Math.ceil(QUOTE_ATTACHMENT_MAX_BYTES * 4 / 3) + 8 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
    return { error: 'Attach a PDF, PNG, JPEG, WebP, GIF, TXT, or CSV file no larger than 6 MB.', status: 400 }
  }
  const buffer = Buffer.from(encoded, 'base64')
  if (!buffer.length || buffer.length > QUOTE_ATTACHMENT_MAX_BYTES) {
    return { error: 'Conversation attachments are limited to 6 MB.', status: 413 }
  }
  // The declared type must match the actual bytes, so a renamed executable
  // cannot pass as an image.
  const validContent = mimeType === 'application/pdf'
    ? buffer.subarray(0, 5).toString('ascii') === '%PDF-'
    : mimeType.startsWith('image/')
      ? detectImageType(buffer)?.mime === mimeType
      : true
  if (!validContent) return { error: 'File content does not match its supported type.', status: 400 }

  const originalFilename = String(input.filename ?? 'attachment')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .trim()
    .slice(0, 160) || 'attachment'
  return { value: { buffer, mimeType, originalFilename, extension } }
}

async function saveQuoteAttachmentFile(file: { buffer: Buffer; extension: string }): Promise<string> {
  const storageKey = `${randomBytes(24).toString('hex')}${file.extension}`
  await mkdir(quotePrivateUploadsDir, { recursive: true })
  await writeFile(join(quotePrivateUploadsDir, storageKey), file.buffer, { flag: 'wx' })
  return storageKey
}

function quoteMessageInclude() {
  return {
    attachments: {
      orderBy: { createdAt: 'asc' as const },
      select: { id: true, originalFilename: true, mimeType: true, sizeBytes: true, uploaderName: true, createdAt: true },
    },
  }
}

/** Walk up the revision chain to the quote that owns the shared thread. */
async function quoteConversationRoot(quote: { id: string; organisationId: string; parentQuoteId?: string | null }): Promise<string | null> {
  let rootId = quote.id
  let parentId = quote.parentQuoteId ?? null
  while (parentId) {
    rootId = parentId
    const parent = await prisma.quote.findFirst({ where: { id: parentId, organisationId: quote.organisationId }, select: { parentQuoteId: true } })
    parentId = parent?.parentQuoteId ?? null
  }
  return rootId
}

/** Every quote id in the same thread, so a revision keeps the same history. */
async function quoteConversationLineage(quote: { id: string; organisationId: string; parentQuoteId?: string | null }): Promise<string[]> {
  const rows = await prisma.quote.findMany({ where: { organisationId: quote.organisationId }, select: { id: true, parentQuoteId: true } })
  const rootId = await quoteConversationRoot(quote)
  if (!rootId) return []
  const lineageIds = new Set([rootId])
  let grew = true
  while (grew) {
    grew = false
    for (const row of rows) {
      if (row.parentQuoteId && lineageIds.has(row.parentQuoteId) && !lineageIds.has(row.id)) {
        lineageIds.add(row.id)
        grew = true
      }
    }
  }
  return [...lineageIds]
}

app.get('/api/quotes/:id/messages', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const quote = await prisma.quote.findFirst({ where: { id: String(req.params.id), organisationId: await getOrganisationId(user.id) ?? '__none__' } })
  if (!quote || quote.status === 'DRAFT') return res.status(404).json({ message: 'Conversation is not available.' })
  const rootId = await quoteConversationRoot(quote)
  if (!rootId) return res.status(404).json({ message: 'Conversation is not available.' })
  const root = await prisma.quote.findFirst({ where: { id: rootId, organisationId: quote.organisationId }, select: { publicToken: true } })
  if (!root?.publicToken) return res.status(404).json({ message: 'Conversation is not available.' })
  const lineageIds = await quoteConversationLineage(quote)
  const messages = await prisma.quoteMessage.findMany({ where: { quoteId: { in: lineageIds } }, orderBy: { createdAt: 'asc' }, take: 100, include: quoteMessageInclude() })
  res.json({ messages })
})

app.post('/api/quotes/:id/messages', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const quote = await prisma.quote.findFirst({ where: { id: String(req.params.id), organisationId: await getOrganisationId(user.id) ?? '__none__' }, include: { owner: { select: { name: true } }, customer: { select: { name: true } } } })
  if (!quote || quote.status === 'DRAFT') return res.status(404).json({ message: 'Conversation is not available.' })
  if (quote.status === 'EXPIRED') return res.status(409).json({ message: 'This quote has expired; messaging is closed.' })
  const content = String(req.body?.content ?? '').trim()
  if (!content || content.length > 4000) return res.status(400).json({ message: 'Write a message up to 4,000 characters.' })
  const rootId = await quoteConversationRoot(quote)
  if (!rootId) return res.status(404).json({ message: 'Conversation is not available.' })
  const root = await prisma.quote.findFirst({ where: { id: rootId, organisationId: quote.organisationId }, select: { publicToken: true } })
  if (!root?.publicToken) return res.status(404).json({ message: 'Conversation is not available.' })
  const message = await prisma.quoteMessage.create({ data: { quoteId: rootId, organisationId: quote.organisationId, authorUserId: user.id, authorType: 'BUSINESS', authorName: user.name, content }, include: quoteMessageInclude() })
  res.status(201).json({ message })
})

// Upload a file into the quote conversation. The bytes are written first and
// the row is created afterwards; a failure removes the file so nothing is
// orphaned on disk.
app.post('/api/quotes/:id/messages/attachments', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const quote = await prisma.quote.findFirst({ where: { id: String(req.params.id), organisationId: await getOrganisationId(user.id) ?? '__none__' } })
  if (!quote || quote.status === 'DRAFT') return res.status(404).json({ message: 'Conversation is not available.' })
  if (quote.status === 'EXPIRED') return res.status(409).json({ message: 'This quote has expired; messaging is closed.' })
  const rootId = await quoteConversationRoot(quote)
  if (!rootId) return res.status(404).json({ message: 'Conversation is not available.' })

  const parsed = parseQuoteAttachment(req.body)
  if ('error' in parsed) return res.status(parsed.status).json({ message: parsed.error })
  const messageContent = String(req.body?.content ?? '').trim()
  if (!messageContent || messageContent.length > 4000) return res.status(400).json({ message: 'Write a message up to 4,000 characters.' })

  let storageKey: string | null = null
  try {
    storageKey = await saveQuoteAttachmentFile(parsed.value)
    const message = await prisma.$transaction(async (tx) => {
      const created = await tx.quoteMessage.create({
        data: { quoteId: rootId, organisationId: quote.organisationId, authorUserId: user.id, authorType: 'BUSINESS', authorName: user.name, content: messageContent },
        include: quoteMessageInclude(),
      })
      await tx.quoteMessageAttachment.create({
        data: {
          quoteMessageId: created.id,
          storageKey: storageKey as string,
          originalFilename: parsed.value.originalFilename,
          mimeType: parsed.value.mimeType,
          sizeBytes: parsed.value.buffer.length,
          uploadedBy: user.id,
          uploaderName: user.name,
        },
      })
      return created
    })
    return res.status(201).json({ message })
  } catch {
    if (storageKey) await unlink(join(quotePrivateUploadsDir, storageKey)).catch(() => {})
    return res.status(500).json({ message: 'Could not share that file.' })
  }
})

app.get('/api/quotes/:id/messages/attachments/:attachmentId', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  const attachment = await prisma.quoteMessageAttachment.findFirst({
    where: {
      id: String(req.params.attachmentId),
      quoteMessage: { quote: { organisationId: organisationId ?? '__none__' } },
    },
  })
  if (!attachment) return res.status(404).json({ message: 'Attachment not found.' })
  return res.download(join(quotePrivateUploadsDir, attachment.storageKey), attachment.originalFilename, (error) => {
    if (error && !res.headersSent) res.status(404).json({ message: 'Attachment file is unavailable.' })
  })
})

app.put('/api/quotes/:id', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const quoteId = String(req.params.id ?? '')
  const organisationId = await getOrganisationId(user.id)
  const quote = await prisma.quote.findFirst({ where: { id: quoteId, organisationId: organisationId ?? '__none__' } })
  if (!quote) return res.status(404).json({ message: 'Quote not found.' })
  if (quote.status !== 'DRAFT') return res.status(409).json({ message: 'Only draft quotes can be edited.' })

  const customerId = String(req.body?.customerId ?? quote.customerId)
  const customer = await prisma.customer.findFirst({ where: { id: customerId, organisationId: quote.organisationId } })
  if (!customer) return res.status(400).json({ message: 'Choose a customer for this quote.' })
  const organisation = await prisma.organisation.findUnique({ where: { id: quote.organisationId } })
  const amountsInput = normalizeQuoteLines(req.body?.lines, Number(organisation?.defaultTaxRate ?? 0))
  if (!amountsInput) return res.status(400).json({ message: 'Quote lines are invalid. Each line needs a description and positive quantity.' })
  const hasPriceListId = Object.prototype.hasOwnProperty.call(req.body ?? {}, 'priceListId')
  const priceListId = hasPriceListId
    ? (req.body.priceListId ? String(req.body.priceListId) : null)
    : quote.priceListId
  let priceList: { id: string; currency: string; discountType: string; discountValue: unknown; minOrderValue: unknown } | null = null
  if (priceListId) {
    const entitlements = await getEntitlements(quote.organisationId)
    if (!featureAllowed(entitlements, 'priceLists')) return res.status(403).json({ message: featureUnavailableMessage('priceLists', 'Wholesale price lists'), code: PLAN_FEATURE_CODE })
    priceList = await prisma.priceList.findFirst({
      where: { id: priceListId, organisationId: quote.organisationId, OR: [{ active: true }, { id: quote.priceListId ?? '__none__' }] },
    })
    if (!priceList) return res.status(400).json({ message: 'Choose an active price list from this workspace.' })
    if (priceList.currency !== quote.currency) return res.status(400).json({ message: 'The price list currency must match the quote currency.' })
    if (priceList.minOrderValue !== null && amountsInput.subtotal < Number(priceList.minOrderValue)) {
      return res.status(400).json({ message: `This price list requires a minimum order of ${Number(priceList.minOrderValue).toFixed(2)} ${priceList.currency}.` })
    }
  }
  const amounts = priceQuoteAmounts(amountsInput, priceList)
  const validUntil = req.body?.validUntil ? new Date(req.body.validUntil) : null
  if (validUntil && Number.isNaN(validUntil.getTime())) return res.status(400).json({ message: 'Enter a valid expiry date.' })

  try {
    const updated = await prisma.$transaction(async (transaction) => {
      await transaction.quoteLine.deleteMany({ where: { quoteId: quote.id } })
      return transaction.quote.update({
        where: { id: quote.id },
        data: {
          customerId,
          priceListId: priceList?.id ?? null,
          validUntil,
          notes: String(req.body?.notes ?? '').trim() || null,
          terms: String(req.body?.terms ?? '').trim() || null,
          paymentInstructions: quoteTemplateDetails(req.body?.paymentInstructions),
          subtotal: amounts.subtotal,
          taxTotal: amounts.taxTotal,
          total: amounts.total,
          lines: { create: amounts.lines },
        },
        include: { customer: { select: { id: true, name: true, phone: true, email: true } }, lines: { orderBy: { position: 'asc' } } },
      })
    })
    res.json({ quote: serializeQuote(updated) })
  } catch {
    res.status(500).json({ message: 'Unable to save this quote.' })
  }
})

app.delete('/api/quotes/:id', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const quoteId = String(req.params.id ?? '')
  const deleted = await prisma.quote.deleteMany({ where: { id: quoteId, organisationId: await getOrganisationId(user.id) ?? '__none__', status: 'DRAFT' } })
  if (!deleted.count) return res.status(404).json({ message: 'Draft quote not found.' })
  res.json({ success: true })
})

app.post('/api/quotes/:id/share', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const quoteId = String(req.params.id ?? '')
  const quote = await prisma.quote.findFirst({ where: { id: quoteId, organisationId: await getOrganisationId(user.id) ?? '__none__' } })
  if (!quote) return res.status(404).json({ message: 'Quote not found.' })
  if (quote.parentQuoteId) return res.status(409).json({ message: 'Email the updated quote so the customer is notified.' })
  if (quote.status !== 'DRAFT') return res.status(409).json({ message: 'This quote has already been shared.' })
  const lineCount = await prisma.quoteLine.count({ where: { quoteId: quote.id } })
  if (!lineCount) return res.status(400).json({ message: 'Add at least one line item before sharing this quote.' })

  let root = quote
  while (root.parentQuoteId) {
    const parent = await prisma.quote.findFirst({ where: { id: root.parentQuoteId, organisationId: root.organisationId } })
    if (!parent) break
    root = parent
  }
  const publicToken = root.publicToken ?? randomBytes(24).toString('base64url')
  const designSnapshot = await normalizedDocumentSnapshot(quote.organisationId, quote.designSnapshot) as unknown as PrismaTypes.InputJsonValue
  const shared = await prisma.$transaction(async (tx) => {
    const updated = await tx.quote.update({ where: { id: quote.id }, data: { status: 'SENT', publicToken: quote.publicToken ?? null, designSnapshot }, select: { id: true, documentNumber: true, status: true } })
    await tx.quote.update({ where: { id: root.id }, data: { publicToken, publishedVersionId: quote.id, tokenRevokedAt: null, tokenRevokedBy: null } })
    if (quote.id === root.id) await tx.quote.update({ where: { id: quote.id }, data: { publicToken } })
    return { ...updated, publicToken }
  })
  res.json({ quote: shared })
})

// ---- Quote delivery by email ----

/** Validate email format */
function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

/** Check for a PENDING delivery in the last N milliseconds */
async function hasRecentPendingDelivery(quoteId: string, recipientEmail: string, withinMs: number): Promise<boolean> {
  const cutoff = new Date(Date.now() - withinMs)
  const count = await prisma.quoteDelivery.count({
    where: {
      quoteId,
      recipientEmail: recipientEmail.toLowerCase(),
      status: 'PENDING',
      createdAt: { gte: cutoff },
    },
  })
  return count > 0
}

/** Check for any delivery to this recipient within N milliseconds (any status) */
async function hasRecentDeliveryToRecipient(quoteId: string, recipientEmail: string, withinMs: number): Promise<boolean> {
  const cutoff = new Date(Date.now() - withinMs)
  const count = await prisma.quoteDelivery.count({
    where: {
      quoteId,
      recipientEmail: recipientEmail.toLowerCase(),
      createdAt: { gte: cutoff },
    },
  })
  return count > 0
}

app.post('/api/quotes/:id/send', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const quoteId = String(req.params.id ?? '')
  const organisationId = await getOrganisationId(user.id)

  const quote = await prisma.quote.findFirst({
    where: { id: quoteId, organisationId: organisationId ?? '__none__' },
    include: {
      customer: { select: { id: true, name: true, email: true, phone: true } },
      organisation: { select: { id: true, name: true, email: true, currency: true, logoUrl: true, logoWidth: true, logoHeight: true } },
      lines: { orderBy: { position: 'asc' } },
    },
  })
  if (!quote) return res.status(404).json({ message: 'Quote not found.' })

  const isRevision = Boolean(quote.parentQuoteId)
  // Allow first delivery from DRAFT, or explicit updates to a revision draft.
  if (quote.status !== 'DRAFT' && !(isRevision && quote.status === 'SENT')) {
    return res.status(409).json({ message: 'This quote cannot be sent in its current state.' })
  }

  let rootId = quote.id
  let parentId = quote.parentQuoteId
  while (parentId) { rootId = parentId; const parent = await prisma.quote.findFirst({ where: { id: parentId, organisationId: quote.organisationId }, select: { parentQuoteId: true } }); parentId = parent?.parentQuoteId ?? null }
  const root = await prisma.quote.findFirst({ where: { id: rootId, organisationId: quote.organisationId } })
  if (!root) return res.status(409).json({ message: 'The original quote thread could not be found.' })
  const lineageRows = await prisma.quote.findMany({ where: { organisationId: quote.organisationId }, select: { id: true, parentQuoteId: true } })
  const lineageIds = new Set<string>([root.id])
  let grew = true
  while (grew) {
    grew = false
    for (const row of lineageRows) if (row.parentQuoteId && lineageIds.has(row.parentQuoteId) && !lineageIds.has(row.id)) { lineageIds.add(row.id); grew = true }
  }
  const previousPublished = await prisma.quote.findFirst({ where: { id: root.publishedVersionId ?? root.id, organisationId: quote.organisationId }, include: { lines: { orderBy: { position: 'asc' } } } })
  if (isRevision && previousPublished && previousPublished.id !== quote.id) {
    const [committedInvoice, committedJob] = await Promise.all([
      prisma.invoice.findFirst({ where: { organisationId: quote.organisationId, sourceQuoteId: { in: [...lineageIds] } }, select: { invoiceNumber: true } }),
      prisma.job.findFirst({ where: { organisationId: quote.organisationId, quoteId: { in: [...lineageIds] } }, select: { title: true } }),
    ])
    if (committedInvoice || committedJob) return res.status(409).json({ message: 'This quotation already has a linked invoice or job. Send a change order for any new work so the approved terms stay intact.' })
  }

  const recipientEmail = String(req.body?.recipientEmail ?? '').trim().toLowerCase()
  const recipientName = String(req.body?.recipientName ?? '').trim() || null
  const message = String(req.body?.message ?? '').trim() || null

  if (!recipientEmail) return res.status(400).json({ message: 'Recipient email is required.' })
  if (!isValidEmail(recipientEmail)) return res.status(400).json({ message: 'Enter a valid email address.' })

  const rawCc = req.body?.ccEmails
  let ccList: string[] = []
  if (Array.isArray(rawCc)) {
    ccList = rawCc.map((item) => String(item).trim().toLowerCase()).filter(Boolean)
  } else if (typeof rawCc === 'string' && rawCc.trim()) {
    ccList = rawCc.split(',').map((item) => item.trim().toLowerCase()).filter(Boolean)
  }

  for (const cc of ccList) {
    if (!isValidEmail(cc)) {
      return res.status(400).json({ message: `Invalid CC email: "${cc}". Please verify the address.` })
    }
  }

  // Plan email cap first, so a blocked send has no side effects (such as syncing the customer email).
  const emailLimit = await dailyEmailLimitReached(quote.organisationId)
  if (emailLimit !== null) return res.status(403).json({ message: limitReachedMessage('emails', emailLimit), code: PLAN_LIMIT_CODE })

  const syncCustomerEmail = Boolean(req.body?.syncCustomerEmail)
  if (syncCustomerEmail && quote.customerId) {
    await prisma.customer.update({
      where: { id: quote.customerId },
      data: { email: recipientEmail },
    }).catch((err) => console.error('Failed to auto-sync customer email:', err))
  }

  // Idempotent: check for PENDING delivery in last 60 seconds
  if (await hasRecentPendingDelivery(quoteId, recipientEmail, 60_000)) {
    return res.status(409).json({ message: 'A send is already in progress. Wait a moment and try again.' })
  }

  // Prevent duplicate sends to same recipient within 5 minutes
  if (await hasRecentDeliveryToRecipient(quoteId, recipientEmail, 5 * 60_000)) {
    return res.status(409).json({ message: 'This quote was recently sent to this recipient. Wait 5 minutes before resending.' })
  }

  // Validate line items exist
  if (!quote.lines.length) {
    return res.status(400).json({ message: 'Add at least one line item before sending this quote.' })
  }

  // Keep the root token stable so every previously shared customer link resolves
  // to the latest version. A revision token is never used as the emailed URL.
  const publicToken = root.publicToken ?? randomBytes(24).toString('base64url')
  const designSnapshot = await normalizedDocumentSnapshot(quote.organisationId, quote.designSnapshot) as unknown as PrismaTypes.InputJsonValue
  const frozenPdf = resolvePdfSnapshot(designSnapshot, pdfBusiness(quote.organisation), quote.organisation.logoUrl)
  const attachPdfRequested = typeof req.body?.attachPdf === 'boolean' ? req.body.attachPdf : frozenPdf.design.email.attachPdf
  const now = new Date()

  const deliveryMessage = ccList.length > 0
    ? (message ? `${message}\n[CC: ${ccList.join(', ')}]` : `[CC: ${ccList.join(', ')}]`)
    : message

  // Create the delivery record
  const delivery = await prisma.quoteDelivery.create({
    data: {
      quoteId: quote.id,
      recipientEmail,
      recipientName,
      message: deliveryMessage,
      status: 'PENDING',
    },
  })

  // Build the public quote URL
  const platformUrl = process.env.PLATFORM_URL ?? 'http://localhost:5174'
  const quoteUrl = `${platformUrl}/quote/${encodeURIComponent(publicToken)}`

  // Build line items for email summary
  const lineItems = quote.lines.map((line) => ({
    description: line.description,
    quantity: Number(line.quantity),
    unitPrice: Number(line.unitPrice),
    total: roundMoney(Number(line.quantity) * Number(line.unitPrice)),
  }))

  const attachment = await preparePdfEmailAttachment(attachPdfRequested, documentFlags().emailPdfAttach, {
    kind: 'quote', documentNumber: quote.documentNumber, createdAt: quote.createdAt.toISOString(), validUntil: quote.validUntil?.toISOString() ?? null,
    currency: quote.currency, subtotal: Number(quote.subtotal), taxTotal: Number(quote.taxTotal), total: Number(quote.total), notes: quote.notes, paymentInstructions: quote.paymentInstructions, terms: quote.terms, lines: quotePdfLineAmounts(quote.lines.map((line) => ({ description: line.description, quantity: Number(line.quantity), unit: line.unit, unitPrice: Number(line.unitPrice), taxRate: line.taxRate === null ? null : Number(line.taxRate) })), Number(quote.subtotal)),
    fxLine: quoteFxLine(quote),
    customer: { name: quote.customer.name, email: quote.customer.email, phone: quote.customer.phone }, business: frozenPdf.business,
    publicUrl: quoteUrl,
  }, frozenPdf.design, frozenPdf.logoUrl, uploadsDir, pdfRenderClient())

  // Send the email
  try {
    const result = await sendEmail(
      recipientEmail,
      isRevision ? emailSubjects.quoteUpdated(quote.organisation.name ?? 'iQuote', quote.documentNumber) : emailSubjects.quoteDelivery(quote.organisation.name ?? 'iQuote', quote.documentNumber),
      quoteDeliveryEmailHtml({
        recipientName: recipientName ?? quote.customer.name,
        businessName: quote.organisation.name ?? 'iQuote',
        documentNumber: quote.documentNumber,
        total: Number(quote.total),
        currency: quote.currency,
        validUntil: quote.validUntil ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium' }).format(quote.validUntil) : null,
        lineItems,
        customMessage: message,
        quoteUrl,
        pdfAttached: attachment.attachedPdf,
        revision: isRevision ? { previousDocumentNumber: previousPublished?.documentNumber ?? root.documentNumber, previousTotal: Number(previousPublished?.total ?? root.total), version: quote.version, changes: quoteLineRevisionSummary(previousPublished?.lines ?? [], quote.lines) } : null,
      }),
      `quote-delivery/${delivery.id}`,
      quote.organisationId,
      attachment.attachments,
      ccList,
      quote.organisation.email ?? undefined,
    )

    if (result === false) throw new Error('Email provider is not configured. The quotation was not marked as sent.')

    await prisma.quoteDelivery.update({
      where: { id: delivery.id },
      data: {
        status: 'SENT',
        providerMessageId: result.messageId,
        sentAt: now,
        attachedPdf: attachment.attachedPdf,
        pdfBytes: attachment.pdfBytes,
        attachmentError: attachment.attachmentError,
      },
    })

    if (isRevision) {
      await prisma.$transaction([
        prisma.quote.update({ where: { id: quote.id }, data: { status: 'SENT', publicToken: quote.publicToken, tokenRevokedAt: null, tokenRevokedBy: null, designSnapshot } }),
        prisma.quote.update({ where: { id: root.id }, data: { publicToken, publishedVersionId: quote.id, tokenRevokedAt: null, tokenRevokedBy: null } }),
      ])
    } else await prisma.quote.update({ where: { id: quote.id }, data: { status: 'SENT', publicToken, publishedVersionId: quote.id, tokenRevokedAt: null, tokenRevokedBy: null, designSnapshot } })

    res.json({
      delivery: {
        id: delivery.id,
        recipientEmail,
        recipientName,
        status: 'SENT',
        providerMessageId: result.messageId,
        sentAt: now.toISOString(),
        attachedPdf: attachment.attachedPdf,
        pdfBytes: attachment.pdfBytes,
        attachmentError: attachment.attachmentError,
      },
      quote: { id: quote.id, status: 'SENT', publicToken, updated: isRevision },
      customerUpdated: syncCustomerEmail,
    })
  } catch (error) {
    const failure = deliveryFailureStatus(error)
    await prisma.quoteDelivery.update({
      where: { id: delivery.id },
      data: { status: failure.status, errorMessage: failure.message, attachedPdf: false, pdfBytes: null, attachmentError: attachment.attachmentError, suppressedAt: failure.status === 'SUPPRESSED' ? new Date() : null },
    })
    res.status(502).json({ message: failure.message, deliveryId: delivery.id })
  }
})

app.post('/api/quotes/:id/resend', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const quoteId = String(req.params.id ?? '')
  const organisationId = await getOrganisationId(user.id)

  const quote = await prisma.quote.findFirst({
    where: { id: quoteId, organisationId: organisationId ?? '__none__' },
    include: {
      customer: { select: { id: true, name: true, email: true, phone: true } },
      organisation: { select: { id: true, name: true, email: true, currency: true, logoUrl: true } },
      lines: { orderBy: { position: 'asc' } },
    },
  })
  if (!quote) return res.status(404).json({ message: 'Quote not found.' })

  const requestedRecipientEmail = String(req.body?.recipientEmail ?? '').trim().toLowerCase()
  const latestDelivery = requestedRecipientEmail ? null : await prisma.quoteDelivery.findFirst({ where: { quoteId: quote.id }, orderBy: { createdAt: 'desc' }, select: { recipientEmail: true, recipientName: true } })
  const recipientEmail = requestedRecipientEmail || quote.customer.email?.toLowerCase() || latestDelivery?.recipientEmail || ''
  const recipientName = String(req.body?.recipientName ?? '').trim() || null
  const message = String(req.body?.message ?? '').trim() || null

  if (!recipientEmail) return res.status(400).json({ message: 'Add an email address before resending this quote.' })
  if (!isValidEmail(recipientEmail)) return res.status(400).json({ message: 'Enter a valid email address.' })

  // Drafts have no live public link (the public page returns 404 for them), so they cannot be resent.
  if (quote.status === 'DRAFT') return res.status(409).json({ message: 'Send this quote first. Drafts cannot be resent.' })

  let rootId = quote.id
  let parentId = quote.parentQuoteId
  while (parentId) { rootId = parentId; const parent = await prisma.quote.findFirst({ where: { id: parentId, organisationId: quote.organisationId }, select: { parentQuoteId: true } }); parentId = parent?.parentQuoteId ?? null }
  const root = await prisma.quote.findFirst({ where: { id: rootId, organisationId: quote.organisationId } })
  if (!root) return res.status(409).json({ message: 'The original quote thread could not be found.' })
  const previousPublished = await prisma.quote.findFirst({ where: { id: root.publishedVersionId ?? root.id, organisationId: quote.organisationId }, include: { lines: { orderBy: { position: 'asc' } } } })
  const isRevision = Boolean(quote.parentQuoteId)
  const designSnapshot = await normalizedDocumentSnapshot(quote.organisationId, quote.designSnapshot) as unknown as PrismaTypes.InputJsonValue
  const frozenPdf = resolvePdfSnapshot(designSnapshot, pdfBusiness(quote.organisation), quote.organisation.logoUrl)
  const attachPdfRequested = typeof req.body?.attachPdf === 'boolean' ? req.body.attachPdf : frozenPdf.design.email.attachPdf
  const publicToken = root.publicToken ?? randomBytes(24).toString('base64url')
  const now = new Date()

  const emailLimit = await dailyEmailLimitReached(quote.organisationId)
  if (emailLimit !== null) return res.status(403).json({ message: limitReachedMessage('emails', emailLimit), code: PLAN_LIMIT_CODE })

  // Create a new delivery record (explicit resend bypasses the 5-min dedup)
  const delivery = await prisma.quoteDelivery.create({
    data: {
      quoteId: quote.id,
      recipientEmail,
      recipientName,
      message,
      status: 'PENDING',
    },
  })

  if (!isRevision) await prisma.quote.update({ where: { id: quote.id }, data: { publicToken, publishedVersionId: quote.id, tokenRevokedAt: null, tokenRevokedBy: null, designSnapshot } })

  const platformUrl = process.env.PLATFORM_URL ?? 'http://localhost:5174'
  const quoteUrl = `${platformUrl}/quote/${encodeURIComponent(publicToken)}`

  const lineItems = quote.lines.map((line) => ({
    description: line.description,
    quantity: Number(line.quantity),
    unitPrice: Number(line.unitPrice),
    total: roundMoney(Number(line.quantity) * Number(line.unitPrice)),
  }))

  const attachment = await preparePdfEmailAttachment(attachPdfRequested, documentFlags().emailPdfAttach, {
    kind: 'quote', documentNumber: quote.documentNumber, createdAt: quote.createdAt.toISOString(), validUntil: quote.validUntil?.toISOString() ?? null,
    currency: quote.currency, subtotal: Number(quote.subtotal), taxTotal: Number(quote.taxTotal), total: Number(quote.total), notes: quote.notes, paymentInstructions: quote.paymentInstructions, terms: quote.terms, lines: quotePdfLineAmounts(quote.lines.map((line) => ({ description: line.description, quantity: Number(line.quantity), unit: line.unit, unitPrice: Number(line.unitPrice), taxRate: line.taxRate === null ? null : Number(line.taxRate) })), Number(quote.subtotal)),
    fxLine: quoteFxLine(quote),
    customer: { name: quote.customer.name, email: quote.customer.email, phone: quote.customer.phone }, business: frozenPdf.business,
    publicUrl: quoteUrl,
  }, frozenPdf.design, frozenPdf.logoUrl, uploadsDir, pdfRenderClient())

  try {
    const result = await sendEmail(
      recipientEmail,
      isRevision ? emailSubjects.quoteUpdated(quote.organisation.name ?? 'iQuote', quote.documentNumber) : emailSubjects.quoteDelivery(quote.organisation.name ?? 'iQuote', quote.documentNumber),
      quoteDeliveryEmailHtml({
        recipientName: recipientName ?? quote.customer.name,
        businessName: quote.organisation.name ?? 'iQuote',
        documentNumber: quote.documentNumber,
        total: Number(quote.total),
        currency: quote.currency,
        validUntil: quote.validUntil ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium' }).format(quote.validUntil) : null,
        lineItems,
        customMessage: message,
        quoteUrl,
        pdfAttached: attachment.attachedPdf,
        revision: isRevision ? { previousDocumentNumber: previousPublished?.documentNumber ?? root.documentNumber, previousTotal: Number(previousPublished?.total ?? root.total), version: quote.version, changes: quoteLineRevisionSummary(previousPublished?.lines ?? [], quote.lines) } : null,
      }),
      `quote-delivery/${delivery.id}`,
      quote.organisationId,
      attachment.attachments,
      undefined,
      quote.organisation.email ?? undefined,
    )

    if (result === false) throw new Error('Email provider is not configured. The quotation was not sent again.')

    await prisma.quoteDelivery.update({
      where: { id: delivery.id },
      data: {
        status: 'SENT',
        providerMessageId: result.messageId,
        sentAt: now,
        attachedPdf: attachment.attachedPdf,
        pdfBytes: attachment.pdfBytes,
        attachmentError: attachment.attachmentError,
      },
    })

    if (isRevision) {
      await prisma.$transaction([
        prisma.quote.update({ where: { id: quote.id }, data: { publicToken: quote.publicToken, tokenRevokedAt: null, tokenRevokedBy: null, designSnapshot } }),
        prisma.quote.update({ where: { id: root.id }, data: { publicToken, publishedVersionId: quote.id, tokenRevokedAt: null, tokenRevokedBy: null } }),
      ])
    }

    res.json({
      delivery: {
        id: delivery.id,
        recipientEmail,
        recipientName,
        status: 'SENT',
        providerMessageId: result.messageId,
        sentAt: now.toISOString(),
        attachedPdf: attachment.attachedPdf,
        pdfBytes: attachment.pdfBytes,
        attachmentError: attachment.attachmentError,
      },
      quote: { id: quote.id, publicToken },
    })
  } catch (error) {
    const failure = deliveryFailureStatus(error)
    await prisma.quoteDelivery.update({
      where: { id: delivery.id },
      data: { status: failure.status, errorMessage: failure.message, attachmentError: attachment.attachmentError, suppressedAt: failure.status === 'SUPPRESSED' ? new Date() : null },
    })
    res.status(502).json({ message: failure.message, deliveryId: delivery.id })
  }
})

app.get('/api/quotes/:id/deliveries', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const quoteId = String(req.params.id ?? '')
  const organisationId = await getOrganisationId(user.id)

  const quote = await prisma.quote.findFirst({
    where: { id: quoteId, organisationId: organisationId ?? '__none__' },
    select: { id: true },
  })
  if (!quote) return res.status(404).json({ message: 'Quote not found.' })

  const deliveries = await prisma.quoteDelivery.findMany({
    where: { quoteId: quote.id },
    orderBy: { createdAt: 'desc' },
    take: 50,
  })

  // Email sends show under "Email delivery status"; WhatsApp sends show under
  // "WhatsApp delivery status" so a WhatsApp-sent quote no longer looks unsent.
  const whatsAppDeliveries = await prisma.whatsAppDelivery.findMany({
    where: { quoteId: quote.id },
    orderBy: { createdAt: 'desc' },
    take: 50,
  })

  res.json({
    whatsAppDeliveries: whatsAppDeliveries.map((d) => ({
      id: d.id,
      recipientPhone: d.recipientPhone,
      status: d.status,
      sentAt: d.sentAt,
      errorMessage: d.errorMessage,
      createdAt: d.createdAt,
    })),
    deliveries: deliveries.map((d) => ({
      id: d.id,
      recipientEmail: d.recipientEmail,
      recipientName: d.recipientName,
      status: d.status,
      providerMessageId: d.providerMessageId,
      errorMessage: d.errorMessage,
      sentAt: d.sentAt,
      deliveredAt: d.deliveredAt,
      bouncedAt: d.bouncedAt,
      suppressedAt: d.suppressedAt,
      attachedPdf: d.attachedPdf,
      pdfBytes: d.pdfBytes,
      attachmentError: d.attachmentError,
      createdAt: d.createdAt,
    })),
  })
})

app.post('/api/quotes/:id/send-whatsapp', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  const phone = normalizeWhatsAppNumber(req.body?.phone)
  if (!phone) return res.status(400).json({ message: 'Enter a valid WhatsApp number with its country code, such as +27 81 458 2715. Kenyan numbers can start with 0, such as 0712345678.' })
  const quote = await prisma.quote.findFirst({ where: { id: String(req.params.id ?? ''), organisationId: organisationId ?? '__none__' }, select: { id: true, documentNumber: true, status: true, publicToken: true, parentQuoteId: true, tokenRevokedAt: true, validUntil: true, customer: { select: { name: true } }, organisation: { select: { name: true } } } })
  if (!quote) return res.status(404).json({ message: 'Quote not found.' })
  if (quote.status === 'DRAFT') return res.status(409).json({ message: 'Send or publish the quote before sharing it with a customer.' })
  if (quote.status === 'EXPIRED' || (quote.validUntil && quote.validUntil < new Date())) return res.status(409).json({ message: 'This quote has expired. Revise it before sending a new link.' })
  let root = quote
  while (root.parentQuoteId) {
    const parent = await prisma.quote.findFirst({ where: { id: root.parentQuoteId, organisationId: organisationId ?? '__none__' }, select: { id: true, publicToken: true, parentQuoteId: true, tokenRevokedAt: true } })
    if (!parent) return res.status(404).json({ message: 'Quote link is not available.' })
    root = { ...root, ...parent }
  }
  if (!root.publicToken || root.tokenRevokedAt) return res.status(409).json({ message: 'Create or restore a public quote link before sharing it.' })
  const recent = await prisma.whatsAppDelivery.findFirst({ where: { quoteId: quote.id, recipientPhone: phone, createdAt: { gte: new Date(Date.now() - 30_000) } }, select: { id: true } })
  if (recent) return res.status(429).json({ message: 'A WhatsApp message was just sent to this number. Wait a moment before sending again.' })
  const delivery = await prisma.whatsAppDelivery.create({ data: { organisationId: organisationId!, quoteId: quote.id, recipientPhone: phone, status: 'PENDING' } })
  const quoteUrl = `${(process.env.PLATFORM_URL ?? 'http://localhost:5174').replace(/\/$/, '')}/quote/${encodeURIComponent(root.publicToken)}`
  const message = `Hi ${quote.customer.name}, ${quote.organisation.name || 'Your bookshop'} has prepared quotation ${quote.documentNumber} for you. Review it here: ${quoteUrl}`
  try {
    const providerId = await whatsapp.send(organisationId!, phone, message)
    const updated = await prisma.whatsAppDelivery.update({ where: { id: delivery.id }, data: { status: 'SENT', providerId, sentAt: new Date() } })
    return res.status(201).json({ delivery: updated, message: `Quote link sent to ${phone}.` })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'WhatsApp could not send this quote link.'
    await prisma.whatsAppDelivery.update({ where: { id: delivery.id }, data: { status: 'FAILED', errorMessage: message } })
    return res.status(502).json({ message })
  }
})

app.post('/api/quotes/:id/revoke-link', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const quoteId = String(req.params.id ?? '')
  const organisationId = await getOrganisationId(user.id)

  const quote = await prisma.quote.findFirst({
    where: { id: quoteId, organisationId: organisationId ?? '__none__' },
    select: { id: true, organisationId: true, parentQuoteId: true },
  })
  if (!quote) return res.status(404).json({ message: 'Quote not found.' })
  let rootId = quote.id
  let parentId = quote.parentQuoteId
  while (parentId) { rootId = parentId; const parent = await prisma.quote.findFirst({ where: { id: parentId, organisationId: quote.organisationId }, select: { parentQuoteId: true } }); parentId = parent?.parentQuoteId ?? null }
  const root = await prisma.quote.findFirst({ where: { id: rootId, organisationId: quote.organisationId } })
  if (!root?.publicToken) return res.status(409).json({ message: 'This quote has no active public link.' })

  const generateNew = Boolean(req.body?.generateNew)
  const newToken = generateNew ? randomBytes(24).toString('base64url') : null

  const lineageRows = await prisma.quote.findMany({ where: { organisationId: quote.organisationId }, select: { id: true, parentQuoteId: true } })
  const lineageIds = new Set([rootId])
  let grew = true
  while (grew) { grew = false; for (const row of lineageRows) if (row.parentQuoteId && lineageIds.has(row.parentQuoteId) && !lineageIds.has(row.id)) { lineageIds.add(row.id); grew = true } }
  await prisma.quote.updateMany({ where: { id: { in: [...lineageIds] }, organisationId: quote.organisationId }, data: { publicToken: null, tokenRevokedAt: new Date(), tokenRevokedBy: user.id } })
  if (newToken) await prisma.quote.update({ where: { id: rootId }, data: { publicToken: newToken, tokenRevokedAt: null, tokenRevokedBy: null } })

  res.json({
    revoked: true,
    revokedAt: new Date().toISOString(),
    revokedBy: user.id,
    newToken: generateNew ? newToken : null,
  })
})

app.get('/api/public/quotes/:token', publicRateLimit, async (req, res) => {
  const publicToken = String(req.params.token ?? '')
  const tokenQuote = await prisma.quote.findUnique({ where: { publicToken }, select: { id: true, organisationId: true, parentQuoteId: true, publishedVersionId: true } })
  if (!tokenQuote) return res.status(404).json({ message: 'This quote link is not available.' })
  if (!await workspaceIsActive(tokenQuote.organisationId)) return res.status(404).json({ message: 'This quote link is not available.' })
  let rootId = tokenQuote.id
  let parentId = tokenQuote.parentQuoteId
  while (parentId) {
    rootId = parentId
    const parent = await prisma.quote.findFirst({ where: { id: parentId, organisationId: tokenQuote.organisationId }, select: { parentQuoteId: true } })
    parentId = parent?.parentQuoteId ?? null
  }
  const root = await prisma.quote.findFirst({ where: { id: rootId, organisationId: tokenQuote.organisationId }, select: { publishedVersionId: true } })
  const quote = await prisma.quote.findFirst({
    where: { id: root?.publishedVersionId ?? rootId, organisationId: tokenQuote.organisationId },
    include: {
      customer: { select: { name: true } },
      organisation: { select: { name: true, email: true, phone: true, country: true, currency: true, logoUrl: true, logoWidth: true, logoHeight: true, website: true, paymentInstructions: true } },
      lines: { orderBy: { position: 'asc' } },
      jobs: { orderBy: { createdAt: 'desc' }, take: 1, select: { title: true, status: true, updatedAt: true, milestones: { where: { customerVisible: true }, orderBy: { position: 'asc' }, select: { id: true, title: true, dueDate: true, completedAt: true } } } },
      invoice: { select: { invoiceNumber: true, status: true, currency: true, subtotal: true, taxTotal: true, total: true, amountPaid: true, balanceDue: true, issueDate: true, dueDate: true, lineItems: true } },
    },
  })
  if (!quote || quote.status === 'DRAFT') return res.status(404).json({ message: 'This quote link is not available.' })

  const expired = quote.validUntil && quote.validUntil < new Date() && ['SENT', 'VIEWED'].includes(quote.status)
  if (expired) {
    quote.status = 'EXPIRED'
    await prisma.quote.update({ where: { id: quote.id }, data: { status: 'EXPIRED' } })
  } else if (quote.status === 'SENT') {
    quote.status = 'VIEWED'
    quote.viewedAt = new Date()
    await prisma.quote.update({ where: { id: quote.id }, data: { status: 'VIEWED', viewedAt: quote.viewedAt } })
  }
  if (quote.status === 'VIEWED' && quote.viewedAt) {
    await prisma.notification.upsert({ where: { sourceKey: `quote-viewed:${quote.id}` }, update: {}, create: { recipientUserId: quote.ownerId, organisationId: quote.organisationId, quoteId: quote.id, type: 'QUOTE_VIEWED', title: 'Quote viewed', body: `${quote.customer.name} viewed ${quote.documentNumber}.`, sourceKey: `quote-viewed:${quote.id}` } }).catch(() => {})
    await createAndBroadcastNotification({
      recipientUserId: quote.ownerId,
      organisationId: quote.organisationId,
      type: 'QUOTE_VIEWED',
      title: 'Quote viewed',
      body: `${quote.customer.name} viewed ${quote.documentNumber}.`,
      sourceKey: `quote-viewed:${quote.id}`,
      quoteId: quote.id,
    }).catch(() => null)
  }
  res.json({
    quote: {
      documentNumber: quote.documentNumber,
      version: quote.version,
      updatedFrom: quote.parentQuoteId ? (await prisma.quote.findFirst({ where: { id: quote.parentQuoteId }, select: { documentNumber: true } }))?.documentNumber ?? null : null,
      status: quote.status,
      currency: quote.currency,
      baseCurrency: quote.baseCurrency,
      exchangeRate: quote.exchangeRate == null ? null : Number(quote.exchangeRate),
      exchangeRateAsOf: quote.exchangeRateAsOf,
      fxLine: quoteFxLine(quote),
      validUntil: quote.validUntil,
      notes: quote.notes,
      terms: quote.terms,
      paymentInstructions: quote.paymentInstructions,
      subtotal: Number(quote.subtotal),
      taxTotal: Number(quote.taxTotal),
      total: Number(quote.total),
      createdAt: quote.createdAt,
      viewedAt: quote.viewedAt,
      decisionComment: quote.decisionComment,
      decidedAt: quote.decidedAt,
      lines: quote.lines.map((line) => ({ description: line.description, quantity: Number(line.quantity), unit: line.unit, unitPrice: Number(line.unitPrice), taxRate: line.taxRate === null ? null : Number(line.taxRate) })),
      customer: quote.customer,
      organisation: quote.organisation,
      project: quote.jobs[0] ?? null,
      invoice: serializePublicInvoice(quote.invoice),
    },
  })
})

app.get('/api/public/quotes/:token/pdf', publicRateLimit, async (req, res) => {
  if (!serverPdfAvailable(res)) return
  const publicToken = String(req.params.token ?? '')
  const tokenQuote = await prisma.quote.findUnique({ where: { publicToken }, select: { id: true, organisationId: true, parentQuoteId: true } })
  if (!tokenQuote || !await workspaceIsActive(tokenQuote.organisationId)) return res.status(404).json({ message: 'This quote link is not available.' })
  let rootId = tokenQuote.id
  let parentId = tokenQuote.parentQuoteId
  while (parentId) {
    rootId = parentId
    const parent = await prisma.quote.findFirst({ where: { id: parentId, organisationId: tokenQuote.organisationId }, select: { parentQuoteId: true } })
    parentId = parent?.parentQuoteId ?? null
  }
  const root = await prisma.quote.findFirst({ where: { id: rootId, organisationId: tokenQuote.organisationId }, select: { publishedVersionId: true, tokenRevokedAt: true } })
  if (!root || root.tokenRevokedAt) return res.status(404).json({ message: 'This quote link is not available.' })
  const quote = await prisma.quote.findFirst({
    where: { id: root.publishedVersionId ?? rootId, organisationId: tokenQuote.organisationId, status: { not: 'DRAFT' } },
    include: {
      customer: { select: { name: true, email: true, phone: true } },
      organisation: { select: { name: true, email: true, phone: true, country: true, website: true, logoUrl: true, address: true, kraPin: true, vatNumber: true, paymentInstructions: true } },
      lines: { orderBy: { position: 'asc' } },
    },
  })
  if (!quote || (quote.validUntil && quote.validUntil < new Date() && ['SENT', 'VIEWED'].includes(quote.status))) return res.status(404).json({ message: 'This quote link is not available.' })
  const snapshot = resolvePdfSnapshot(quote.designSnapshot, pdfBusiness(quote.organisation), quote.organisation.logoUrl)
  const design = quote.designSnapshot ? snapshot.design : await currentDocumentDesign(quote.organisationId)
  const data: PdfData = {
    kind: 'quote', documentNumber: quote.documentNumber, createdAt: quote.createdAt.toISOString(), validUntil: quote.validUntil?.toISOString() ?? null,
    currency: quote.currency, subtotal: Number(quote.subtotal), taxTotal: Number(quote.taxTotal), total: Number(quote.total), notes: quote.notes, terms: quote.terms, paymentInstructions: quote.paymentInstructions,
    lines: quotePdfLineAmounts(quote.lines.map((line) => ({ description: line.description, quantity: Number(line.quantity), unit: line.unit, unitPrice: Number(line.unitPrice), taxRate: line.taxRate === null ? null : Number(line.taxRate) })), Number(quote.subtotal)),
    fxLine: quoteFxLine(quote),
    customer: quote.customer, business: snapshot.business,
    publicUrl: `${(process.env.PLATFORM_URL ?? 'http://localhost:5174').replace(/\/$/, '')}/quote/${encodeURIComponent(publicToken)}`,
  }
  try { await renderAndSendPdf(res, data, design, snapshot.logoUrl, pdfFilename(quote.documentNumber, 'quotation')) }
  catch (error) { return res.status(503).json({ message: error instanceof Error ? error.message : 'Could not render this quotation.' }) }
})

app.post('/api/public/quotes/:token/decision', publicRateLimit, async (req, res) => {
  const decision = String(req.body?.decision ?? '').toUpperCase()
  if (!['APPROVED', 'DECLINED'].includes(decision)) return res.status(400).json({ message: 'Choose approve or decline.' })
  const publicToken = String(req.params.token ?? '')
  const tokenQuote = await prisma.quote.findUnique({ where: { publicToken }, select: { id: true, organisationId: true, parentQuoteId: true } })
  if (!tokenQuote) return res.status(404).json({ message: 'This quote link is not available.' })
  if (!await workspaceIsActive(tokenQuote.organisationId)) return res.status(404).json({ message: 'This quote link is not available.' })
  let rootId = tokenQuote.id
  let parentId = tokenQuote.parentQuoteId
  while (parentId) { rootId = parentId; const parent = await prisma.quote.findFirst({ where: { id: parentId, organisationId: tokenQuote.organisationId }, select: { parentQuoteId: true } }); parentId = parent?.parentQuoteId ?? null }
  const root = await prisma.quote.findFirst({ where: { id: rootId, organisationId: tokenQuote.organisationId }, select: { publishedVersionId: true } })
  const quote = await prisma.quote.findFirst({ where: { id: root?.publishedVersionId ?? rootId, organisationId: tokenQuote.organisationId } })
  if (!quote) return res.status(404).json({ message: 'This quote link is not available.' })
  if (!['SENT', 'VIEWED'].includes(quote.status)) return res.status(409).json({ message: 'This quote can no longer be changed.' })
  if (quote.validUntil && quote.validUntil < new Date()) {
    await prisma.quote.update({ where: { id: quote.id }, data: { status: 'EXPIRED' } })
    return res.status(409).json({ message: 'This quote has expired.' })
  }

  const nextStatus = decision === 'APPROVED' ? 'APPROVED' : 'DECLINED'
  const decidedAt = new Date()
  const result = await prisma.quote.updateMany({
    where: { id: quote.id, status: { in: ['SENT', 'VIEWED'] } },
    data: { status: nextStatus, decisionComment: String(req.body?.comment ?? '').trim().slice(0, 4000) || null, decidedAt },
  })
  if (!result.count) return res.status(409).json({ message: 'This quote can no longer be changed.' })

  // Send decision notification email to the business owner
  const fullQuote = await prisma.quote.findUnique({
    where: { id: quote.id },
    select: {
      documentNumber: true,
      total: true,
      currency: true,
      customer: { select: { name: true } },
      decisionComment: true,
      publicToken: true,
      owner: { select: { id: true, name: true, email: true } },
      organisationId: true,
    },
  })
  if (fullQuote) {
    if (fullQuote.decisionComment) {
      await prisma.quoteMessage.create({ data: { quoteId: quote.id, organisationId: fullQuote.organisationId, authorType: 'CUSTOMER', authorName: fullQuote.customer.name, content: fullQuote.decisionComment } }).catch(() => {})
    }
    await prisma.notification.upsert({ where: { sourceKey: `quote-decision:${quote.id}` }, update: {}, create: { recipientUserId: fullQuote.owner.id, organisationId: fullQuote.organisationId, quoteId: quote.id, type: 'QUOTE_DECISION', title: decision === 'APPROVED' ? 'Quote approved' : 'Quote declined', body: `${fullQuote.customer.name} ${decision === 'APPROVED' ? 'approved' : 'declined'} ${fullQuote.documentNumber}.`, sourceKey: `quote-decision:${quote.id}` } }).catch(() => {})
    await createAndBroadcastNotification({
      recipientUserId: fullQuote.owner.id,
      organisationId: fullQuote.organisationId,
      type: 'QUOTE_DECISION',
      title: decision === 'APPROVED' ? 'Quote approved' : 'Quote declined',
      body: `${fullQuote.customer.name} ${decision === 'APPROVED' ? 'approved' : 'declined'} ${fullQuote.documentNumber}.`,
      sourceKey: `quote-decision:${quote.id}`,
      quoteId: quote.id,
    }).catch(() => null)
    const platformUrl = process.env.PLATFORM_URL ?? 'http://localhost:5174'
    let quoteRoot = quote
    while (quoteRoot.parentQuoteId) { const parent = await prisma.quote.findFirst({ where: { id: quoteRoot.parentQuoteId, organisationId: quote.organisationId } }); if (!parent) break; quoteRoot = parent }
    const quoteRootToken = await prisma.quote.findFirst({ where: { id: quoteRoot.id, organisationId: quote.organisationId }, select: { publicToken: true } })
    const quoteUrl = `${platformUrl}/quote/${encodeURIComponent(quoteRootToken?.publicToken ?? fullQuote.publicToken ?? '')}`
    sendEmail(
      fullQuote.owner.email,
      decision === 'APPROVED' ? emailSubjects.quoteApproved(fullQuote.documentNumber) : emailSubjects.quoteDeclined(fullQuote.documentNumber),
      quoteDecisionEmailHtml({
        ownerName: fullQuote.owner.name,
        documentNumber: fullQuote.documentNumber,
        customerName: fullQuote.customer.name,
        total: Number(fullQuote.total),
        currency: fullQuote.currency,
        decision: decision as 'APPROVED' | 'DECLINED',
        comment: fullQuote.decisionComment,
        quoteUrl,
      }),
      `decision/${fullQuote.owner.id}/${quote.id}/${decision}`,
      fullQuote.organisationId ?? undefined,
    ).catch(() => false) // non-blocking — the decision is already recorded
  }

  const updated = { status: nextStatus, decidedAt }
  res.json({ quote: updated })
})

app.get('/api/public/quotes/:token/messages', publicRateLimit, async (req, res) => {
  const quote = await prisma.quote.findUnique({ where: { publicToken: String(req.params.token ?? '') } })
  if (!quote || quote.status === 'DRAFT') return res.status(404).json({ message: 'Conversation is not available.' })
  if (!await workspaceIsActive(quote.organisationId)) return res.status(404).json({ message: 'Conversation is not available.' })
  const lineageIds = await quoteConversationLineage(quote)
  const messages = await prisma.quoteMessage.findMany({ where: { quoteId: { in: lineageIds } }, orderBy: { createdAt: 'asc' }, take: 100, include: quoteMessageInclude() })
  res.json({ messages })
})

/** Tell the business side a customer replied, and wake the open tabs. */
async function announceCustomerQuoteMessage(quote: { ownerId: string; organisationId: string; documentNumber: string; publicToken: string | null; customer: { name: string } }, message: { id: string }, content: string, rootId: string) {
  // Push it to the open workspace tabs so the bell, the toast and the chime
  // react straight away instead of waiting for the next poll.
  await createAndBroadcastNotification({
    recipientUserId: quote.ownerId,
    organisationId: quote.organisationId,
    type: 'QUOTE_MESSAGE',
    title: 'New quote message',
    body: `${quote.customer.name} sent a message about ${quote.documentNumber}.`,
    sourceKey: `quote-message:${message.id}`,
    quoteId: rootId,
    quoteMessageId: message.id,
  })
  publishToOrganisation(quote.organisationId, 'inbox-message', {
    channel: 'QUOTE',
    externalKey: quote.publicToken,
    subject: quote.customer.name,
    preview: content.slice(0, 160),
  })
}

app.post('/api/public/quotes/:token/messages', publicRateLimit, async (req, res) => {
  const quote = await prisma.quote.findUnique({ where: { publicToken: String(req.params.token ?? '') }, include: { customer: { select: { id: true, name: true } } } })
  if (!quote || quote.status === 'DRAFT') return res.status(404).json({ message: 'Conversation is not available.' })
  if (!await workspaceIsActive(quote.organisationId)) return res.status(404).json({ message: 'Conversation is not available.' })
  if (quote.status === 'EXPIRED' || (quote.validUntil && quote.validUntil < new Date() && ['SENT', 'VIEWED'].includes(quote.status))) return res.status(409).json({ message: 'This quote has expired; messaging is closed.' })
  const content = String(req.body?.content ?? '').trim()
  if (!content || content.length > 4000) return res.status(400).json({ message: 'Write a message up to 4,000 characters.' })
  const rootId = await quoteConversationRoot(quote)
  if (!rootId) return res.status(404).json({ message: 'Conversation is not available.' })
  const message = await prisma.$transaction(async (tx) => {
    const created = await tx.quoteMessage.create({ data: { quoteId: rootId, organisationId: quote.organisationId, authorType: 'CUSTOMER', authorName: quote.customer.name, content }, include: quoteMessageInclude() })
    await tx.notification.create({ data: { recipientUserId: quote.ownerId, organisationId: quote.organisationId, quoteId: rootId, quoteMessageId: created.id, type: 'QUOTE_MESSAGE', title: 'New quote message', body: `${quote.customer.name} sent a message about ${quote.documentNumber}.`, sourceKey: `quote-message:${created.id}` } })
    return created
  })
  await announceCustomerQuoteMessage(quote, message, content, rootId)
  res.status(201).json({ message })
})

// The customer side of the shared thread: attach a file to a new message.
app.post('/api/public/quotes/:token/messages/attachments', publicRateLimit, async (req, res) => {
  const quote = await prisma.quote.findUnique({ where: { publicToken: String(req.params.token ?? '') }, include: { customer: { select: { id: true, name: true } } } })
  if (!quote || quote.status === 'DRAFT') return res.status(404).json({ message: 'Conversation is not available.' })
  if (!await workspaceIsActive(quote.organisationId)) return res.status(404).json({ message: 'Conversation is not available.' })
  if (quote.status === 'EXPIRED' || (quote.validUntil && quote.validUntil < new Date() && ['SENT', 'VIEWED'].includes(quote.status))) return res.status(409).json({ message: 'This quote has expired; messaging is closed.' })
  const rootId = await quoteConversationRoot(quote)
  if (!rootId) return res.status(404).json({ message: 'Conversation is not available.' })

  const parsed = parseQuoteAttachment(req.body)
  if ('error' in parsed) return res.status(parsed.status).json({ message: parsed.error })
  const content = String(req.body?.content ?? '').trim()
  if (!content || content.length > 4000) return res.status(400).json({ message: 'Write a message up to 4,000 characters.' })

  let storageKey: string | null = null
  try {
    storageKey = await saveQuoteAttachmentFile(parsed.value)
    const message = await prisma.$transaction(async (tx) => {
      const created = await tx.quoteMessage.create({
        data: { quoteId: rootId, organisationId: quote.organisationId, authorType: 'CUSTOMER', authorName: quote.customer.name, content },
        include: quoteMessageInclude(),
      })
      await tx.quoteMessageAttachment.create({
        data: {
          quoteMessageId: created.id,
          storageKey: storageKey as string,
          originalFilename: parsed.value.originalFilename,
          mimeType: parsed.value.mimeType,
          sizeBytes: parsed.value.buffer.length,
          uploadedBy: quote.customer.id,
          uploaderName: quote.customer.name,
        },
      })
      return created
    })
    await announceCustomerQuoteMessage(quote, message, content, rootId)
    return res.status(201).json({ message })
  } catch {
    if (storageKey) await unlink(join(quotePrivateUploadsDir, storageKey)).catch(() => {})
    return res.status(500).json({ message: 'Could not share that file.' })
  }
})

// Customers read a shared file with the quote's public token; the business
// side uses the session-scoped route above.
app.get('/api/public/quotes/:token/messages/attachments/:attachmentId', publicRateLimit, async (req, res) => {
  const quote = await prisma.quote.findUnique({ where: { publicToken: String(req.params.token ?? '') }, select: { id: true, organisationId: true, status: true } })
  if (!quote || quote.status === 'DRAFT') return res.status(404).json({ message: 'Attachment not found.' })
  if (!await workspaceIsActive(quote.organisationId)) return res.status(404).json({ message: 'Attachment not found.' })
  const attachment = await prisma.quoteMessageAttachment.findFirst({
    where: { id: String(req.params.attachmentId), quoteMessage: { quote: { organisationId: quote.organisationId } } },
  })
  if (!attachment) return res.status(404).json({ message: 'Attachment not found.' })
  return res.download(join(quotePrivateUploadsDir, attachment.storageKey), attachment.originalFilename, (error) => {
    if (error && !res.headersSent) res.status(404).json({ message: 'Attachment file is unavailable.' })
  })
})

app.get('/api/business/me', requireAuth, async (req, res) => {
  const user = (req as Request & { user?: { id: string; name: string; email: string } }).user
  if (!user) {
    return res.status(401).json({ message: 'Unauthorized' })
  }

  const organisationId = await getOrganisationId(user.id)
  const organisation = organisationId ? await prisma.organisation.findUnique({
    where: { id: organisationId },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      country: true,
      businessType: true,
      requestScope: true,
      currency: true,
      defaultTaxRate: true,
      quotePrefix: true,
      logoUrl: true,
      logoWidth: true,
      logoHeight: true,
      website: true,
      paymentInstructions: true,
      terms: true,
      subdomain: true,
      documentDesign: true,
      kraPin: true,
      vatNumber: true,
      address: true,
      subscription: { select: { plan: true, status: true, trialEndsAt: true, simulated: true } },
    },
  }) : null
  const institutionProfile = organisationId ? await prisma.institutionProfile.findUnique({ where: { organisationId }, select: { institutionType: true } }) : null
  const institutionType = institutionProfile?.institutionType ?? null

  // The design is returned read-only so the settings screen and any document preview can render
  // without a second request. Plan limits are applied here, so a downgraded workspace sees the
  // template it will actually get on its next document. Null when the feature is off.
  const flags = documentFlags()
  const documentDesign = organisation && flags.documentDesign
    ? documentDesignPayload(organisation.documentDesign, entitlementsFor(organisation.subscription?.plan, organisation.subscription?.status))
    : null

  // The same list GET /api/service-items returns: own-pack categories plus ones already in use.
  // `businessTypeMissing` asks the business for its type first.
  const catalogueCategories = organisation ? catalogueCategoryOptions(await getIndustryPack(organisation.businessType), await existingCatalogueCategories(organisation.id)) : []
  res.json({ organisation, documentDesign, institutionType, modules: modulesForInstitutionType(institutionType ?? canonicalInstitutionType(organisation?.businessType)), catalogueCategories })
})

app.post('/api/business/setup', requireAuth, async (req, res) => {
  const user = (req as Request & { user?: { id: string; name: string; email: string } }).user
  if (!user) {
    return res.status(401).json({ message: 'Unauthorized' })
  }

  const name = String(req.body?.name ?? '').trim().slice(0, 200)
  const email = String(req.body?.email ?? '').trim().toLowerCase().slice(0, 254) || null
  const phone = String(req.body?.phone ?? '').trim().slice(0, 50) || null
  const country = String(req.body?.country ?? '').trim().slice(0, 100) || null
  const businessType = String(req.body?.businessType ?? '').trim().slice(0, 100) || null
  const currency = String(req.body?.currency ?? 'KES').trim().toUpperCase().slice(0, 3) || 'KES'
  const quotePrefix = String(req.body?.quotePrefix ?? 'QT').trim().toUpperCase().slice(0, 8).replace(/[^A-Z0-9]/g, '') || 'QT'
  const paymentInstructions = String(req.body?.paymentInstructions ?? '').trim().slice(0, 5000) || null
  // Default terms are edited in Settings > Documents. Only change them here when the request sends them.
  const terms = req.body?.terms === undefined ? undefined : String(req.body.terms ?? '').trim().slice(0, 10000) || null

  // logoUrl is now only set via the file upload endpoint — reject arbitrary URLs from the form
  // undefined = leave the stored logo untouched; null = explicitly remove it.
  const rawLogoUrl = String(req.body?.logoUrl ?? '').trim()
  const logoUrl: string | null | undefined = rawLogoUrl.startsWith('/uploads/')
    ? rawLogoUrl.slice(0, 200)
    : req.body?.logoUrl === null || (typeof req.body?.logoUrl === 'string' && rawLogoUrl === '')
      ? null
      : undefined
  const website = String(req.body?.website ?? '').trim().slice(0, 200) || null
  // Pinning the request form to a specific scope. An empty value means "infer it
  // from the business type", which is the default for every existing workspace.
  const rawRequestScope = String(req.body?.requestScope ?? '').trim().toLowerCase()
  if (rawRequestScope && !scopeBySlug(rawRequestScope)) {
    return res.status(400).json({ message: 'Choose a valid request form type.' })
  }
  const requestScope: string | null = rawRequestScope || null

  const rawTaxRate = req.body?.defaultTaxRate
  let defaultTaxRate: number | null = null
  if (rawTaxRate !== undefined && rawTaxRate !== null && rawTaxRate !== '') {
    defaultTaxRate = Number(rawTaxRate)
    if (Number.isNaN(defaultTaxRate) || defaultTaxRate < 0 || defaultTaxRate > 100) {
      return res.status(400).json({ message: 'Default tax rate must be between 0 and 100.' })
    }
  }

  if (!name) {
    return res.status(400).json({ message: 'Business name is required.' })
  }

  // Validate currency is a plausible ISO 4217 code (3 letters)
  if (!/^[A-Z]{3}$/.test(currency)) {
    return res.status(400).json({ message: 'Currency must be a 3-letter code (e.g. KES, USD, GBP).' })
  }
  const organisationId = await getOrganisationId(user.id)
  const trialEndsAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000)
  const select = {
    id: true,
    name: true,
    email: true,
    phone: true,
    country: true,
    businessType: true,
    requestScope: true,
    currency: true,
    defaultTaxRate: true,
    quotePrefix: true,
    logoUrl: true,
    logoWidth: true,
    logoHeight: true,
    website: true,
    paymentInstructions: true,
    terms: true,
    subdomain: true,
    subscription: { select: { plan: true, status: true, trialEndsAt: true, simulated: true } },
  } as const

  let organisation
  let createdWorkspace = false
  if (organisationId) {
    const existing = await prisma.organisation.findUnique({ where: { id: organisationId }, select: { ownerId: true, subdomain: true } })
    if (!existing) return res.status(404).json({ message: 'Business workspace not found.' })
    if (existing.ownerId !== user.id) return res.status(403).json({ message: 'Only the workspace owner can change business settings.' })
    organisation = await prisma.$transaction(async (transaction) => {
      const subdomain = existing.subdomain ?? await allocateSubdomain(transaction, name)
      return transaction.organisation.update({
        where: { id: organisationId },
        data: { subdomain, name, email, phone, country, businessType, requestScope, currency, defaultTaxRate, quotePrefix, logoUrl, website, paymentInstructions, terms },
        select,
      })
    })
  } else {
    const industryPack = await getIndustryPack(businessType)
    organisation = await prisma.$transaction(async (transaction) => {
      const subdomain = await allocateSubdomain(transaction, name)
      const created = await transaction.organisation.create({
        data: {
          ownerId: user.id,
          subdomain,
          name,
          email: email ?? user.email,
          phone,
          country,
          businessType,
          requestScope,
          currency,
          defaultTaxRate: defaultTaxRate === null ? undefined : defaultTaxRate,
          quotePrefix,
          logoUrl,
          website,
          paymentInstructions,
          terms,
          activeUsers: { connect: { id: user.id } },
          serviceItems: { create: seedableIndustryPack(industryPack).services.map((item) => ({ ...item, isStarter: true })) },
          quoteTemplates: { create: industryPack.templates.map((template) => ({ ...template, isStarter: true })) },
          subscription: { create: { plan: 'STARTER', status: 'TRIALING', trialEndsAt, simulated: true } },
        },
        select,
      })
      await transaction.user.update({ where: { id: user.id }, data: { activeOrganisationId: created.id } })
      return created
    })
    createdWorkspace = true
  }

  let welcomeEmailSent: boolean = false
  if (createdWorkspace) {
    const platformUrl = process.env.PLATFORM_URL ?? 'http://localhost:5174'
    const baseDomain = (process.env.TENANT_BASE_DOMAIN ?? 'trendscore.co.ke').replace(/^\.+|\.+$/g, '')
    const workspaceUrl = process.env.NODE_ENV === 'production'
      ? `https://${organisation.subdomain}.${baseDomain}`
      : platformUrl
    welcomeEmailSent = !!(await sendEmail(
      user.email,
      emailSubjects.welcome(name),
      welcomeEmailHtml({ name: user.name, businessName: name, businessType, country: country ?? '', plan: 'STARTER', trialEndsAt, phone, loginUrl: workspaceUrl }),
      `welcome/${createdEmailKey(user.email)}`,
      organisation.id,
    ).catch(() => false))
  }

  res.status(createdWorkspace ? 201 : 200).json({ organisation, welcomeEmailSent })
})

// ---- Logo file upload ----
const ALLOWED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']
const MAX_LOGO_SIZE = 5 * 1024 * 1024 // 5 MB

// Magic bytes signatures for real image validation (not just Content-Type)
const IMAGE_SIGNATURES: Array<{ bytes: number[]; ext: string; mime: string }> = [
  { bytes: [0x89, 0x50, 0x4E, 0x47], ext: '.png', mime: 'image/png' },       // PNG
  { bytes: [0xFF, 0xD8, 0xFF], ext: '.jpg', mime: 'image/jpeg' },              // JPEG
  { bytes: [0x47, 0x49, 0x46, 0x38], ext: '.gif', mime: 'image/gif' },         // GIF (GIF8)
  { bytes: [0x52, 0x49, 0x46, 0x46], ext: '.webp', mime: 'image/webp' },       // WebP (RIFF....WEBP)
]

function detectImageType(buffer: Buffer): { ext: string; mime: string } | null {
  // Binary formats: match by magic bytes
  for (const sig of IMAGE_SIGNATURES) {
    if (sig.bytes.every((byte, i) => buffer[i] === byte)) {
      // WebP needs extra check: bytes 8-11 should be 'WEBP'
      if (sig.ext === '.webp') {
        const vp8 = buffer.subarray(8, 12).toString('ascii')
        if (vp8 !== 'WEBP') continue
      }
      return sig
    }
  }
  return null
}

app.post('/api/settings/logo', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace before uploading a logo.' })

  const contentType = req.headers['content-type'] ?? ''
  if (!ALLOWED_IMAGE_TYPES.some((type) => contentType.includes(type))) {
    return res.status(400).json({ message: 'Logo must be a PNG, JPEG, WebP, or GIF image.' })
  }

  const chunks: Buffer[] = []
  let totalSize = 0
  req.on('data', (chunk: Buffer) => {
    totalSize += chunk.length
    if (totalSize > MAX_LOGO_SIZE) {
      req.destroy()
      return
    }
    chunks.push(chunk)
  })

  req.on('end', async () => {
    if (totalSize === 0) return res.status(400).json({ message: 'No file received.' })
    if (totalSize > MAX_LOGO_SIZE) return res.status(413).json({ message: 'Logo file is too large. Maximum 5 MB.' })

    const buffer = Buffer.concat(chunks)

    // Validate actual file content via magic bytes — prevents spoofed Content-Type attacks
    const detected = detectImageType(buffer)
    if (!detected) {
      return res.status(400).json({ message: 'The file does not appear to be a valid image. The content could not be verified.' })
    }

    const filename = `logo-${organisationId}-${Date.now()}${detected.ext}`

    try {
      await mkdir(uploadsDir, { recursive: true })
      await writeFile(join(uploadsDir, filename), buffer)

      const logoUrl = `/uploads/${filename}`
      
      // Extract logo dimensions
      let logoWidth: number | undefined
      let logoHeight: number | undefined
      try {
        const dimensions = sizeOf(buffer)
        logoWidth = dimensions.width
        logoHeight = dimensions.height
      } catch {
        // If dimension extraction fails (e.g., unsupported SVG variant), leave dimensions undefined
      }

      await prisma.organisation.update({ 
        where: { id: organisationId }, 
        data: { logoUrl, logoWidth, logoHeight } 
      })

      res.json({ logoUrl })
    } catch {
      res.status(500).json({ message: 'Could not save the logo file.' })
    }
  })

  req.on('error', () => {
    if (!res.headersSent) res.status(500).json({ message: 'Logo upload failed.' })
  })
})

app.delete('/api/settings/logo', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'No workspace found.' })

  await prisma.organisation.update({ where: { id: organisationId }, data: { logoUrl: null, logoWidth: null, logoHeight: null } })
  res.json({ success: true })
})

type MarketplaceRole = 'BUYER' | 'SUPPLIER' | 'BOTH'
type MarketplaceProfileInput = {
  role: MarketplaceRole
  displayName: string | null
  description: string | null
  serviceCategories: string[]
  coverageAreas: string[]
  contactEmail: string | null
  contactPhone: string | null
  rfqEmailOptIn: boolean
  rfqWhatsAppOptIn: boolean
  website: string | null
}

function parseMarketplaceProfileInput(body: unknown): { value: MarketplaceProfileInput } | { error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'Provide a marketplace profile.' }
  const input = body as Record<string, unknown>
  const role = input.role
  if (role !== 'BUYER' && role !== 'SUPPLIER' && role !== 'BOTH') {
    return { error: 'Role must be BUYER, SUPPLIER, or BOTH.' }
  }

  const readText = (key: string, maximum: number): string | null | undefined => {
    const raw = input[key]
    if (raw === undefined || raw === null || raw === '') return null
    if (typeof raw !== 'string') return undefined
    const value = raw.trim()
    return value.length <= maximum ? value || null : undefined
  }
  const displayName = readText('displayName', 120)
  const description = readText('description', 2000)
  const contactEmail = readText('contactEmail', 254)
  const contactPhone = readText('contactPhone', 40)
  const website = readText('website', 500)
  const rfqEmailOptIn = role !== 'BUYER' && input.rfqEmailOptIn === true
  const rfqWhatsAppOptIn = role !== 'BUYER' && input.rfqWhatsAppOptIn === true
  if (
    displayName === undefined ||
    description === undefined ||
    contactEmail === undefined ||
    contactPhone === undefined ||
    website === undefined
  ) {
    return { error: 'One or more profile fields are invalid or too long.' }
  }
  if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
    return { error: 'Enter a valid contact email address.' }
  }
  if (rfqEmailOptIn && !contactEmail) return { error: 'Add a contact email before opting in to marketplace RFQ emails.' }
  if (rfqWhatsAppOptIn && !contactPhone) return { error: 'Add a contact phone before opting in to WhatsApp RFQ contact.' }
  if (website) {
    try {
      const parsedWebsite = new URL(website)
      if (!['http:', 'https:'].includes(parsedWebsite.protocol)) return { error: 'Website must use HTTP or HTTPS.' }
    } catch {
      return { error: 'Enter a valid website URL.' }
    }
  }

  const readStringList = (key: string): string[] | null => {
    const raw = input[key]
    if (raw === undefined) return []
    if (!Array.isArray(raw) || raw.length > 30 || raw.some((item) => typeof item !== 'string')) return null
    const values = raw.map((item) => (item as string).trim()).filter(Boolean)
    if (values.some((item) => item.length > 80)) return null
    return [...new Set(values)]
  }
  const serviceCategories = readStringList('serviceCategories')
  const coverageAreas = readStringList('coverageAreas')
  if (!serviceCategories || !coverageAreas) {
    return { error: 'Categories and coverage areas must each contain up to 30 strings of at most 80 characters.' }
  }

  return {
    value: {
      role,
      displayName,
      description,
      serviceCategories: role === 'BUYER' ? [] : serviceCategories,
      coverageAreas,
      contactEmail,
      contactPhone,
      rfqEmailOptIn,
      rfqWhatsAppOptIn,
      website,
    },
  }
}

async function marketplaceServiceCategoriesAllowed(categories: string[], previouslySaved: unknown = []) {
  const packs = await prisma.industryPack.findMany({
    where: { active: true },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    select: { slug: true, name: true },
  })
  const activeNames = publicScopeCatalogue(packs)
    .filter((scope) => scope.audience === 'supplier')
    .map((scope) => scope.name.trim().toLocaleLowerCase())
  const previouslySavedNames = marketplaceStringArray(previouslySaved).map((category) => category.trim().toLocaleLowerCase())
  const allowed = new Set([...activeNames, ...previouslySavedNames])
  return categories.every((category) => allowed.has(category.trim().toLocaleLowerCase()))
}

type RfqInput = {
  title: string
  description: string | null
  category: string
  location: string | null
  currency: string
  budgetAmount: string | null
  budgetVisible: boolean
  buyerEmailNotifications: boolean | null
  deadline: Date | null
  lineItems: Array<{ description: string; quantity: string; unit: string; specification: string | null; sortPosition: number }>
}

function parseRfqInput(body: unknown): { value: RfqInput } | { error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'Provide RFQ details.' }
  const input = body as Record<string, unknown>
  const readText = (key: string, maximum: number, defaultValue: string | null = null): string | null | undefined => {
    const raw = input[key]
    if (raw === undefined || raw === null) return defaultValue
    if (typeof raw !== 'string') return undefined
    const value = raw.trim()
    return value.length <= maximum ? value || defaultValue : undefined
  }

  const title = readText('title', 160, '')
  const description = readText('description', 4000)
  const category = readText('category', 120, '')
  const location = readText('location', 160)
  if (title === undefined || title === null || description === undefined || category === undefined || category === null || location === undefined) {
    return { error: 'Title, description, category, or location is invalid or too long.' }
  }

  const rawCurrency = input.currency ?? 'KES'
  if (typeof rawCurrency !== 'string' || !/^[A-Za-z]{3}$/.test(rawCurrency.trim())) {
    return { error: 'Currency must be a three-letter currency code.' }
  }
  const currency = rawCurrency.trim().toUpperCase()

  const budgetVisible = input.budgetVisible === undefined ? false : input.budgetVisible
  if (typeof budgetVisible !== 'boolean') return { error: 'Budget visibility must be true or false.' }
  const buyerEmailNotifications = input.buyerEmailNotifications === undefined ? null : input.buyerEmailNotifications
  if (buyerEmailNotifications !== null && typeof buyerEmailNotifications !== 'boolean') return { error: 'Buyer email notifications must be true or false.' }

  let budgetAmount: string | null = null
  if (input.budgetAmount !== undefined && input.budgetAmount !== null && input.budgetAmount !== '') {
    const rawAmount = String(input.budgetAmount)
    if (!/^\d{1,12}(?:\.\d{1,2})?$/.test(rawAmount) || Number(rawAmount) < 0) {
      return { error: 'Budget must be a non-negative amount with up to two decimal places.' }
    }
    budgetAmount = rawAmount
  }

  let deadline: Date | null = null
  if (input.deadline !== undefined && input.deadline !== null && input.deadline !== '') {
    if (typeof input.deadline !== 'string') return { error: 'Deadline must be a valid date.' }
    deadline = new Date(input.deadline)
    if (Number.isNaN(deadline.getTime())) return { error: 'Deadline must be a valid date.' }
  }

  const rawLineItems = input.lineItems === undefined ? [] : input.lineItems
  if (!Array.isArray(rawLineItems) || rawLineItems.length > 100) {
    return { error: 'Line items must be a list of no more than 100 items.' }
  }
  const lineItems: RfqInput['lineItems'] = []
  for (const [sortPosition, rawItem] of rawLineItems.entries()) {
    if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) {
      return { error: 'Each line item must include a description and positive quantity.' }
    }
    const item = rawItem as Record<string, unknown>
    const itemDescription = typeof item.description === 'string' ? item.description.trim() : ''
    const rawQuantity = String(item.quantity ?? '')
    const quantity = Number(rawQuantity)
    const rawUnit = item.unit === undefined || item.unit === null || item.unit === '' ? 'unit' : item.unit
    const unit = typeof rawUnit === 'string' ? rawUnit.trim() : ''
    const specification = item.specification === undefined || item.specification === null || item.specification === ''
      ? null
      : typeof item.specification === 'string' ? item.specification.trim() : undefined
    if (
      !itemDescription ||
      itemDescription.length > 500 ||
      !/^\d{1,9}(?:\.\d{1,3})?$/.test(rawQuantity) ||
      !Number.isFinite(quantity) ||
      quantity <= 0 ||
      !unit ||
      unit.length > 40 ||
      specification === undefined ||
      (specification !== null && specification.length > 1000)
    ) {
      return { error: 'Each line item needs a description, positive quantity, valid unit, and specification of at most 1,000 characters.' }
    }
    lineItems.push({ description: itemDescription, quantity: rawQuantity, unit, specification, sortPosition })
  }

  return { value: { title, description, category, location, currency, budgetAmount, budgetVisible, buyerEmailNotifications, deadline, lineItems } }
}

const rfqStatuses = ['DRAFT', 'OPEN', 'CLOSED', 'AWARDED', 'EXPIRED']

async function getMarketplaceOrganisationForRoles(userId: string, roles: readonly string[], requireVerifiedSupplier = false) {
  const organisationId = await getOrganisationId(userId)
  if (!organisationId) {
    return { organisationId: null, errorStatus: 409, errorMessage: 'No workspace found.' } as const
  }
  const profile = await prisma.marketplaceProfile.findUnique({
    where: { organisationId },
    select: { role: true, verificationStatus: true },
  })
  if (!profile || !roles.includes(profile.role)) {
    return { organisationId: null, errorStatus: 403, errorMessage: 'Your marketplace profile does not have the required role.' } as const
  }
  if (requireVerifiedSupplier && ['SUPPLIER', 'BOTH'].includes(profile.role) && profile.verificationStatus !== 'VERIFIED') {
    return { organisationId: null, errorStatus: 403, errorMessage: 'A verified supplier profile is required for this marketplace action.' } as const
  }
  return { organisationId, errorStatus: null, errorMessage: null } as const
}

function marketplaceStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === 'string')
}

async function generatePoNumber(tx: PrismaTypes.TransactionClient, organisationId: string): Promise<string> {
  const year = new Date().getFullYear()
  const seq = await tx.pOSequence.upsert({
    where: { organisationId_year: { organisationId, year } },
    update: { nextNumber: { increment: 1 } },
    create: { organisationId, year, nextNumber: 1 },
  })
  return `PO-${year}-${String(seq.nextNumber).padStart(4, '0')}`
}

function parseDeliveryText(value: unknown, label: string, maxLength: number): { value?: string | null; error?: string } {
  if (value === undefined) return {}
  if (value === null) return { value: null }
  if (typeof value !== 'string') return { error: `${label} must be text.` }
  const normalized = value.trim()
  if (normalized.length > maxLength) return { error: `${label} must be ${maxLength} characters or fewer.` }
  return { value: normalized || null }
}

const MARKETPLACE_ATTACHMENT_MAX_BYTES = 6 * 1024 * 1024
const MARKETPLACE_ATTACHMENT_TYPES: Record<string, string> = {
  'application/pdf': '.pdf',
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
}
const marketplacePrivateUploadsDir = join(uploadsDir, 'marketplace-private')

function parseMarketplaceAttachment(body: unknown):
  | { value: { buffer: Buffer; mimeType: string; originalFilename: string; extension: string } }
  | { error: string; status: number } {
  const input = body && typeof body === 'object' ? body as Record<string, unknown> : {}
  const mimeType = typeof input.mimeType === 'string' ? input.mimeType.toLowerCase() : ''
  const extension = MARKETPLACE_ATTACHMENT_TYPES[mimeType]
  const encoded = typeof input.contentBase64 === 'string' ? input.contentBase64 : ''
  if (!extension || !encoded || encoded.length > Math.ceil(MARKETPLACE_ATTACHMENT_MAX_BYTES * 4 / 3) + 8 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
    return { error: 'Attach a PDF, PNG, JPEG, or WebP file no larger than 6 MB.', status: 400 }
  }
  const buffer = Buffer.from(encoded, 'base64')
  if (!buffer.length || buffer.length > MARKETPLACE_ATTACHMENT_MAX_BYTES) {
    return { error: 'Marketplace attachments are limited to 6 MB.', status: 413 }
  }
  const validContent = mimeType === 'application/pdf'
    ? buffer.subarray(0, 5).toString('ascii') === '%PDF-'
    : detectImageType(buffer)?.mime === mimeType
  if (!validContent) return { error: 'File content does not match its supported type.', status: 400 }

  const originalFilename = String(input.filename ?? 'attachment')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .trim()
    .slice(0, 160) || 'attachment'
  return { value: { buffer, mimeType, originalFilename, extension } }
}

async function saveMarketplaceAttachmentFile(file: { buffer: Buffer; extension: string }): Promise<string> {
  const storageKey = `${randomBytes(24).toString('hex')}${file.extension}`
  await mkdir(marketplacePrivateUploadsDir, { recursive: true })
  await writeFile(join(marketplacePrivateUploadsDir, storageKey), file.buffer, { flag: 'wx' })
  return storageKey
}

function marketplaceDisputeInclude() {
  return {
    messages: { orderBy: { createdAt: 'asc' as const } },
    attachments: { orderBy: { createdAt: 'asc' as const }, select: { id: true, originalFilename: true, mimeType: true, sizeBytes: true, uploaderName: true, createdAt: true } },
    purchaseOrder: { select: { id: true, poNumber: true, status: true, currency: true, total: true, supplierOrgId: true, organisation: { select: { id: true, name: true } } } },
  }
}

function isMarketplaceDisputeStatusTransitionAllowed(current: string, next: string): boolean {
  const transitions: Record<string, string[]> = {
    OPEN: ['UNDER_REVIEW', 'ESCALATED'],
    UNDER_REVIEW: ['RESOLVED', 'ESCALATED'],
    ESCALATED: ['UNDER_REVIEW', 'RESOLVED'],
    RESOLVED: [],
  }
  return transitions[current]?.includes(next) ?? false
}

app.get('/api/marketplace/profile', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'No workspace found.' })

  const profile = await prisma.marketplaceProfile.findUnique({ where: { organisationId } })
  res.json({ profile })
})

type MarketplaceShortLinkKind = 'CATALOGUE' | 'BOOKLIST_REQUEST'

async function getOrCreateMarketplaceShortLinkCode(organisationId: string, kind: MarketplaceShortLinkKind): Promise<string> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const shortLink = await prisma.marketplaceShortLink.upsert({
        where: { organisationId_kind: { organisationId, kind } },
        update: {},
        create: { organisationId, kind, code: randomBytes(6).toString('base64url') },
      })
      return shortLink.code
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') throw error
      const existing = await prisma.marketplaceShortLink.findUnique({
        where: { organisationId_kind: { organisationId, kind } },
        select: { code: true },
      })
      if (existing) return existing.code
    }
  }
  throw new Error('Could not allocate a unique marketplace short link.')
}

app.get('/api/s/:code', publicRateLimit, async (req, res) => {
  const rawCode = req.params.code
  const code = Array.isArray(rawCode) ? rawCode[0] : rawCode
  if (!code || !/^[A-Za-z0-9_-]{8}$/.test(code)) return res.status(404).send('This iQuote link is unavailable.')

  const shortLink = await prisma.marketplaceShortLink.findUnique({
    where: { code },
    include: { organisation: { select: { marketplaceProfile: { select: { role: true, verificationStatus: true } } } } },
  })
  const profile = shortLink?.organisation.marketplaceProfile
  if (!shortLink || !profile || !['SUPPLIER', 'BOTH'].includes(profile.role) || profile.verificationStatus !== 'VERIFIED') {
    return res.status(404).send('This iQuote link is unavailable.')
  }

  const baseUrl = (process.env.PLATFORM_URL ?? 'http://localhost:5174').replace(/\/$/, '')
  const organisationPath = `/suppliers/${encodeURIComponent(shortLink.organisationId)}`
  const destination = shortLink.kind === 'BOOKLIST_REQUEST'
    ? `${organisationPath}/request?utm_source=shop-qr`
    : `${organisationPath}?utm_source=shop-qr`
  res.setHeader('Cache-Control', 'no-store')
  return res.redirect(302, `${baseUrl}${destination}`)
})

app.get('/api/marketplace/profile/catalogue-qr', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'No workspace found.' })
  const profile = await prisma.marketplaceProfile.findUnique({
    where: { organisationId },
    select: { role: true, verificationStatus: true },
  })
  if (!profile || !['SUPPLIER', 'BOTH'].includes(profile.role)) return res.status(409).json({ message: 'Set up a supplier marketplace profile to create a public catalogue QR.' })
  if (profile.verificationStatus !== 'VERIFIED') return res.status(409).json({ message: 'Your public catalogue QR will be available once your supplier profile is verified.' })

  const baseUrl = (process.env.PLATFORM_URL ?? 'http://localhost:5174').replace(/\/$/, '')
  const code = await getOrCreateMarketplaceShortLinkCode(organisationId, 'CATALOGUE')
  const catalogueUrl = `${baseUrl}/api/s/${code}`
  const svg = await QRCode.toString(catalogueUrl, {
    type: 'svg',
    errorCorrectionLevel: 'H',
    margin: 4,
    width: 800,
    color: { dark: '#0F765D', light: '#FFFFFF' },
  })
  return res.json({ catalogueUrl, svg })
})

app.get('/api/marketplace/profile/booklist-enquiry-qr', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'No workspace found.' })
  const profile = await prisma.marketplaceProfile.findUnique({
    where: { organisationId },
    select: { role: true, verificationStatus: true, displayName: true },
  })
  if (!profile || !['SUPPLIER', 'BOTH'].includes(profile.role)) return res.status(409).json({ message: 'Set up a supplier marketplace profile to share a booklist request form.' })
  if (profile.verificationStatus !== 'VERIFIED') return res.status(409).json({ message: 'Your shareable booklist form will be available once your supplier profile is verified.' })

  const baseUrl = (process.env.PLATFORM_URL ?? 'http://localhost:5174').replace(/\/$/, '')
  const code = await getOrCreateMarketplaceShortLinkCode(organisationId, 'BOOKLIST_REQUEST')
  const formUrl = `${baseUrl}/api/s/${code}`
  const svg = await QRCode.toString(formUrl, {
    type: 'svg',
    errorCorrectionLevel: 'H',
    margin: 4,
    width: 800,
    color: { dark: '#0F765D', light: '#FFFFFF' },
  })
  return res.json({ formUrl, svg, displayName: profile.displayName })
})

app.post('/api/marketplace/profile', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'No workspace found.' })
  const parsed = parseMarketplaceProfileInput(req.body)
  if ('error' in parsed) return res.status(400).json({ message: parsed.error })
  if (parsed.value.role !== 'BUYER' && !(await marketplaceServiceCategoriesAllowed(parsed.value.serviceCategories))) {
    return res.status(400).json({ message: 'Choose service categories from the active iQuote catalogue.' })
  }

  try {
    const profile = await prisma.marketplaceProfile.create({
      data: {
        organisationId,
        ...parsed.value,
        verificationStatus: parsed.value.role === 'BUYER' ? 'VERIFIED' : 'UNVERIFIED',
      },
    })
    return res.status(201).json({ profile })
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') {
      return res.status(409).json({ message: 'This workspace already has a marketplace profile.' })
    }
    throw error
  }
})

app.put('/api/marketplace/profile', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'No workspace found.' })
  const parsed = parseMarketplaceProfileInput(req.body)
  if ('error' in parsed) return res.status(400).json({ message: parsed.error })
  const existing = await prisma.marketplaceProfile.findUnique({ where: { organisationId } })
  if (!existing) return res.status(404).json({ message: 'Marketplace profile not found.' })
  if (parsed.value.role !== 'BUYER' && !(await marketplaceServiceCategoriesAllowed(parsed.value.serviceCategories, existing.serviceCategories))) {
    return res.status(400).json({ message: 'Choose service categories from the active iQuote catalogue.' })
  }

  const roleChanged = existing.role !== parsed.value.role
  const resubmittingRejectedSupplier = existing.verificationStatus === 'REJECTED' && parsed.value.role !== 'BUYER'
  const profile = await prisma.marketplaceProfile.update({
    where: { organisationId },
    data: {
      ...parsed.value,
      ...(roleChanged
        ? parsed.value.role === 'BUYER'
          ? { verificationStatus: 'VERIFIED', verifiedAt: null, verifiedBy: null, rejectedAt: null, rejectionReason: null }
          : { verificationStatus: 'UNVERIFIED', verifiedAt: null, verifiedBy: null, rejectedAt: null, rejectionReason: null, pilotCohort: false }
        : resubmittingRejectedSupplier
          ? { verificationStatus: 'UNVERIFIED', rejectedAt: null, rejectionReason: null, verifiedAt: null, verifiedBy: null, pilotCohort: false }
        : {}),
    },
  })
  res.json({ profile })
})

app.get('/api/marketplace/supplier/subscription', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const actor = await getMarketplaceOrganisationForRoles(user.id, ['SUPPLIER', 'BOTH'])
  if (!actor.organisationId) return res.status(actor.errorStatus ?? 409).json({ message: actor.errorMessage })
  const subscription = await prisma.supplierSubscription.findUnique({ where: { organisationId: actor.organisationId } })
  const monthStart = startOfMonthEAT()
  const active = isActiveSupplierSubscription(subscription)
  const plan = active ? subscription!.plan : 'FREE'
  const entitlements = supplierEntitlementsFor(plan)
  const invitationsUsedThisMonth = subscription?.invitationsMonthStart && subscription.invitationsMonthStart >= monthStart
    ? subscription.invitationsUsedThisMonth
    : 0
  res.json({
    plan,
    status: subscription?.status ?? 'ACTIVE',
    invitationsUsedThisMonth,
    freeInvitationsPerMonth: entitlements.freeInvitationsPerMonth,
    currentPeriodEnd: subscription?.currentPeriodEnd ?? null,
    prices: { FREE: SUPPLIER_PLAN_PRICES_KES.FREE, PRO: SUPPLIER_PLAN_PRICES_KES.PRO },
  })
})

app.post('/api/marketplace/supplier/subscription/pay', requireAuth, async (req, res) => {
  await hydratePlatformNcbaConfig()
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const actor = await getMarketplaceOrganisationForRoles(user.id, ['SUPPLIER', 'BOTH'])
  if (!actor.organisationId) return res.status(actor.errorStatus ?? 409).json({ message: actor.errorMessage })
  const plan = String(req.body?.plan ?? '').toUpperCase()
  if (plan !== 'PRO') return res.status(400).json({ message: 'Only the PRO supplier plan can be purchased online.' })
  const amount = SUPPLIER_PLAN_PRICES_KES.PRO
  if (amount === null) return res.status(503).json({ message: 'The PRO supplier plan is not configured for billing.' })
  const phone = normalizeKenyanPhone(req.body?.phone)
  if (!phone) return res.status(400).json({ message: 'Enter a valid Kenyan Safaricom number, for example 0712345678.' })
  if (!ncbaStkConfigured()) return res.status(503).json({ message: 'NCBA STK credentials and merchant Till details are not configured yet.' })
  const existing = await prisma.supplierSubscription.findUnique({ where: { organisationId: actor.organisationId } })
  if (isActiveSupplierSubscription(existing) && existing?.plan === 'PRO') {
    return res.status(409).json({ message: 'Your PRO supplier subscription is already active.' })
  }
  const pending = await prisma.supplierBillingPayment.findFirst({
    where: { organisationId: actor.organisationId, status: 'PENDING', createdAt: { gt: new Date(Date.now() - 15 * 60 * 1000) } },
    orderBy: { createdAt: 'desc' },
  })
  if (pending) return res.status(409).json({ message: 'A supplier payment request is already waiting. Confirm it or wait for it to expire before retrying.' })

  const subscription = await prisma.supplierSubscription.upsert({
    where: { organisationId: actor.organisationId },
    create: { organisationId: actor.organisationId, plan: 'FREE', status: 'ACTIVE', invitationsMonthStart: startOfMonthEAT() },
    update: {},
  })
  const idempotencyKey = `SUB-SUPPLIER-${actor.organisationId}-${randomBytes(16).toString('hex')}`
  const payment = await prisma.supplierBillingPayment.create({
    data: {
      organisationId: actor.organisationId,
      supplierSubscriptionId: subscription.id,
      plan,
      amount,
      phone,
      idempotencyKey,
      status: 'PENDING',
      statusDescription: 'Starting secure payment request.',
    },
  })
  try {
    const provider = await initiateNcbaStkPush({ telephone: phone, amount })
    const updated = await prisma.supplierBillingPayment.update({
      where: { id: payment.id },
      data: { transactionId: provider.TransactionID, providerReference: provider.ReferenceID, statusDescription: provider.StatusDescription || 'Approve the M-Pesa prompt on your phone.' },
    })
    return res.status(201).json({ ok: true, paymentId: updated.id, status: updated.status, statusDescription: updated.statusDescription })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'NCBA could not start this payment.'
    await prisma.supplierBillingPayment.update({ where: { id: payment.id }, data: { status: 'FAILED', statusDescription: message } })
    return res.status(502).json({ message })
  }
})

app.get('/api/marketplace/supplier/credits', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const actor = await getMarketplaceOrganisationForRoles(user.id, ['SUPPLIER', 'BOTH'])
  if (!actor.organisationId) return res.status(actor.errorStatus ?? 409).json({ message: actor.errorMessage })
  const [credit, transactions] = await Promise.all([
    prisma.leadCredit.findUnique({ where: { organisationId: actor.organisationId }, select: { balance: true } }),
    prisma.leadCreditTransaction.findMany({ where: { organisationId: actor.organisationId }, orderBy: { createdAt: 'desc' }, take: 20 }),
  ])
  res.json({ balance: credit?.balance ?? 0, transactions })
})

app.get('/api/marketplace/supplier/credits/packs', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const actor = await getMarketplaceOrganisationForRoles(user.id, ['SUPPLIER', 'BOTH'])
  if (!actor.organisationId) return res.status(actor.errorStatus ?? 409).json({ message: actor.errorMessage })
  const packs = await prisma.leadCreditPack.findMany({ where: { active: true }, orderBy: [{ sortOrder: 'asc' }, { credits: 'asc' }] })
  res.json({ packs: packs.map((pack) => ({ ...pack, priceKes: Number(pack.priceKes) })) })
})

app.post('/api/marketplace/supplier/credits/pay', requireAuth, async (req, res) => {
  await hydratePlatformNcbaConfig()
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const actor = await getMarketplaceOrganisationForRoles(user.id, ['SUPPLIER', 'BOTH'])
  if (!actor.organisationId) return res.status(actor.errorStatus ?? 409).json({ message: actor.errorMessage })
  const packId = String(req.body?.packId ?? '').trim()
  const pack = await prisma.leadCreditPack.findFirst({ where: { id: packId, active: true } })
  if (!pack) return res.status(400).json({ message: 'Select an active credit pack.' })
  const phone = normalizeKenyanPhone(req.body?.phone)
  if (!phone) return res.status(400).json({ message: 'Enter a valid Kenyan Safaricom number, for example 0712345678.' })
  if (!ncbaStkConfigured()) return res.status(503).json({ message: 'NCBA STK credentials and merchant Till details are not configured yet.' })
  const pending = await prisma.supplierBillingPayment.findFirst({
    where: { organisationId: actor.organisationId, status: 'PENDING', createdAt: { gt: new Date(Date.now() - 15 * 60 * 1000) } },
    orderBy: { createdAt: 'desc' },
  })
  if (pending) return res.status(409).json({ message: 'A supplier payment request is already waiting. Confirm it or wait for it to expire before retrying.' })
  const subscription = await prisma.supplierSubscription.upsert({
    where: { organisationId: actor.organisationId },
    create: { organisationId: actor.organisationId, plan: 'FREE', status: 'ACTIVE', invitationsMonthStart: startOfMonthEAT() },
    update: {},
  })
  const idempotencyKey = `CREDIT-${actor.organisationId}-${pack.id}-${randomBytes(16).toString('hex')}`
  const payment = await prisma.supplierBillingPayment.create({
    data: {
      organisationId: actor.organisationId,
      supplierSubscriptionId: subscription.id,
      plan: 'CREDIT_PACK',
      leadCreditPackId: pack.id,
      amount: pack.priceKes,
      phone,
      idempotencyKey,
      status: 'PENDING',
      statusDescription: 'Starting secure payment request.',
    },
  })
  try {
    const provider = await initiateNcbaStkPush({ telephone: phone, amount: Number(pack.priceKes) })
    const updated = await prisma.supplierBillingPayment.update({
      where: { id: payment.id },
      data: { transactionId: provider.TransactionID, providerReference: provider.ReferenceID, statusDescription: provider.StatusDescription || 'Approve the M-Pesa prompt on your phone.' },
    })
    return res.status(201).json({ ok: true, paymentId: updated.id, status: updated.status, statusDescription: updated.statusDescription })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'NCBA could not start this payment.'
    await prisma.supplierBillingPayment.update({ where: { id: payment.id }, data: { status: 'FAILED', statusDescription: message } })
    return res.status(502).json({ message })
  }
})

async function pollSupplierBillingPayment(req: Request, res: Response) {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const actor = await getMarketplaceOrganisationForRoles(user.id, ['SUPPLIER', 'BOTH'])
  if (!actor.organisationId) return res.status(actor.errorStatus ?? 409).json({ message: actor.errorMessage })
  let payment = await prisma.supplierBillingPayment.findFirst({ where: { id: String(req.params.id), organisationId: actor.organisationId } })
  if (!payment) return res.status(404).json({ message: 'Supplier payment was not found.' })
  if (payment.status === 'PENDING' && payment.transactionId && Date.now() - payment.updatedAt.getTime() >= 5_000) {
    try {
      const result = await queryNcbaStkPush(payment.transactionId)
      payment = await applySupplierBillingPayment(payment.id, String(result.status ?? 'PENDING'), String(result.description ?? '')) ?? payment
    } catch {
      // Keep payment pending when NCBA is temporarily unavailable; the supplier can check again.
    }
  }
  return res.json({
    payment: {
      id: payment.id,
      plan: payment.plan,
      amount: Number(payment.amount),
      currency: payment.currency,
      status: payment.status,
      statusDescription: payment.statusDescription,
      paidAt: payment.paidAt,
      periodEndsAt: payment.periodEndsAt,
    },
  })
}

app.get('/api/marketplace/supplier/subscription/payments/:id', requireAuth, pollSupplierBillingPayment)
app.get('/api/marketplace/supplier/credits/payments/:id', requireAuth, pollSupplierBillingPayment)

app.get('/api/marketplace/supplier/analytics', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const actor = await getMarketplaceOrganisationForRoles(user.id, ['SUPPLIER', 'BOTH'])
  if (!actor.organisationId) return res.status(actor.errorStatus ?? 409).json({ message: actor.errorMessage })
  const subscription = await prisma.supplierSubscription.findUnique({ where: { organisationId: actor.organisationId } })
  const plan = isActiveSupplierSubscription(subscription) ? subscription!.plan : 'FREE'
  if (!supplierEntitlementsFor(plan).analyticsAccess) {
    return res.status(403).json({ code: 'SUPPLIER_PLAN_FEATURE_UNAVAILABLE', message: 'Invitation analytics are available on the PRO plan and above.' })
  }
  const [invitations, proposals, awarded] = await Promise.all([
    prisma.rFQInvitation.count({ where: { supplierOrgId: actor.organisationId } }),
    prisma.marketplaceProposal.count({ where: { supplierOrgId: actor.organisationId } }),
    prisma.marketplaceProposal.count({ where: { supplierOrgId: actor.organisationId, status: 'AWARDED' } }),
  ])
  res.json({ invitations, proposals, awarded, responseRate: invitations ? proposals / invitations : 0, winRate: proposals ? awarded / proposals : 0 })
})

app.get('/api/marketplace/enterprise', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'No workspace found.' })
  const account = await prisma.enterpriseAccount.findUnique({ where: { organisationId } })
  if (!account) return res.json({ account: null, rfqsUsedThisMonth: 0, rfqsRemaining: null })
  const rfqsUsedThisMonth = await prisma.rFQ.count({ where: { organisationId, createdAt: { gte: startOfMonthEAT() } } })
  const active = isActiveEnterpriseAccount(account)
  const rfqsRemaining = active && account.monthlyRFQLimit > 0
    ? Math.max(0, account.monthlyRFQLimit - rfqsUsedThisMonth)
    : null
  res.json({ account, active, rfqsUsedThisMonth, rfqsRemaining })
})

app.post('/api/marketplace/rfqs', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'No workspace found.' })
  const profile = await prisma.marketplaceProfile.findUnique({ where: { organisationId }, select: { role: true } })
  if (!profile || !['BUYER', 'BOTH'].includes(profile.role)) {
    return res.status(403).json({ message: 'A buyer marketplace profile is required to create RFQs.' })
  }
  const parsed = parseRfqInput(req.body)
  if ('error' in parsed) return res.status(400).json({ message: parsed.error })
  const { lineItems, ...fields } = parsed.value
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Organisation" WHERE "id" = ${organisationId} FOR UPDATE`
    const account = await tx.enterpriseAccount.findUnique({ where: { organisationId } })
    const activeEnterprise = isActiveEnterpriseAccount(account)
    if (account && activeEnterprise && account.monthlyRFQLimit > 0) {
      const used = await tx.rFQ.count({ where: { organisationId, createdAt: { gte: startOfMonthEAT() } } })
      if (used >= account.monthlyRFQLimit) return { error: true as const, used, limit: account.monthlyRFQLimit }
    }
    const rfq = await tx.rFQ.create({
      data: {
        organisationId,
        ...fields,
        buyerEmailNotifications: fields.buyerEmailNotifications ?? false,
        priorityMatching: Boolean(account && activeEnterprise && account.priorityMatching),
        status: 'DRAFT',
        lineItems: { create: lineItems },
      },
      include: {
        lineItems: { orderBy: { sortPosition: 'asc' } },
        _count: { select: { invitations: true } },
      },
    })
    return { rfq }
  })
  if ('error' in result && result.error) {
    return res.status(403).json({
      code: 'PLAN_LIMIT_REACHED',
      message: `Your enterprise plan allows ${result.limit} RFQs per month. You have already created ${result.used}.`,
    })
  }
  const { _count, ...record } = result.rfq
  res.status(201).json({ rfq: { ...record, invitationCount: _count.invitations } })
})

app.get('/api/marketplace/rfqs', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'No workspace found.' })
  const rawStatus = req.query.status === undefined ? undefined : String(req.query.status).toUpperCase()
  if (rawStatus && rawStatus !== 'ALL' && !rfqStatuses.includes(rawStatus)) {
    return res.status(400).json({ message: 'Invalid RFQ status.' })
  }
  const page = Number(req.query.page ?? 1)
  const limitValue = Number(req.query.limit ?? 25)
  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limitValue) || limitValue < 1) {
    return res.status(400).json({ message: 'Page and limit must be positive integers.' })
  }
  const limit = Math.min(limitValue, 100)
  const where = {
    organisationId,
    ...(rawStatus && rawStatus !== 'ALL' ? { status: rawStatus } : {}),
  }
  const [rows, totalCount] = await prisma.$transaction([
    prisma.rFQ.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
      include: { _count: { select: { lineItems: true, invitations: true } } },
    }),
    prisma.rFQ.count({ where }),
  ])
  const rfqs = rows.map(({ _count, ...rfq }) => ({
    ...rfq,
    lineItemCount: _count.lineItems,
    invitationCount: _count.invitations,
  }))
  res.json({ rfqs, totalCount, page, limit, hasMore: page * limit < totalCount })
})

app.get('/api/marketplace/rfqs/:id', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'No workspace found.' })
  const rfq = await prisma.rFQ.findFirst({
    where: { id: String(req.params.id), organisationId },
    include: {
      lineItems: { orderBy: { sortPosition: 'asc' } },
      _count: { select: { invitations: true } },
    },
  })
  if (!rfq) return res.status(404).json({ message: 'RFQ not found.' })
  const { _count, ...record } = rfq
  res.json({ rfq: { ...record, invitationCount: _count.invitations } })
})

app.get('/api/marketplace/rfqs/:id/matches', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const actor = await getMarketplaceOrganisationForRoles(user.id, ['BUYER', 'BOTH'])
  if (!actor.organisationId) return res.status(actor.errorStatus ?? 409).json({ message: actor.errorMessage })
  const rfq = await prisma.rFQ.findFirst({
    where: { id: String(req.params.id), organisationId: actor.organisationId, status: 'OPEN' },
    select: { id: true, organisationId: true, category: true, location: true, priorityMatching: true },
  })
  if (!rfq) return res.status(404).json({ message: 'Open RFQ not found.' })

  const existingInvitations = await prisma.rFQInvitation.findMany({
    where: { rfqId: rfq.id },
    select: { supplierOrgId: true },
  })
  const invitedSupplierIds = new Set(existingInvitations.map((invitation) => invitation.supplierOrgId))
  const category = rfq.category.trim().toLocaleLowerCase()
  const location = rfq.location?.trim().toLocaleLowerCase()
  const candidates = await prisma.marketplaceProfile.findMany({
    where: {
      organisationId: { not: actor.organisationId },
      role: { in: ['SUPPLIER', 'BOTH'] },
      verificationStatus: 'VERIFIED',
      pilotCohort: true,
    },
    orderBy: [{ verifiedAt: 'desc' }, { createdAt: 'asc' }],
    select: {
      id: true,
      organisationId: true,
      displayName: true,
      description: true,
      serviceCategories: true,
      coverageAreas: true,
      verifiedAt: true,
    },
  })
  const enterprise = rfq.priorityMatching
    ? await prisma.enterpriseAccount.findUnique({ where: { organisationId: rfq.organisationId } })
    : null
  const supplierPool = isActiveEnterpriseAccount(enterprise) && enterprise
    ? new Set(marketplaceStringArray(enterprise.dedicatedSupplierPool))
    : new Set<string>()
  const now = new Date()
  const featuredRows = candidates.length
    ? await prisma.featuredListing.findMany({
      where: {
        organisationId: { in: candidates.map((profile) => profile.organisationId) },
        active: true,
        startDate: { lte: now },
        endDate: { gte: now },
        revokedAt: null,
      },
      select: { organisationId: true, category: true, priority: true },
    })
    : []
  const featuredByOrg = new Map<string, number>()
  for (const listing of featuredRows) {
    if (listing.category && listing.category.trim().toLocaleLowerCase() !== category) continue
    featuredByOrg.set(listing.organisationId, Math.max(featuredByOrg.get(listing.organisationId) ?? 0, listing.priority))
  }
  const matches = candidates
    .map((profile, basePosition) => ({ profile, basePosition }))
    .filter(({ profile }) => {
      if (invitedSupplierIds.has(profile.organisationId)) return false
      const categories = marketplaceStringArray(profile.serviceCategories)
      if (!categories.some((item) => item.trim().toLocaleLowerCase() === category)) return false
      if (location) {
        const areas = marketplaceStringArray(profile.coverageAreas)
        if (!areas.some((item) => item.trim().toLocaleLowerCase() === location)) return false
      }
      return true
    })
    .sort((left, right) => {
      const leftScore = (supplierPool.has(left.profile.organisationId) ? 50 : 0) + (featuredByOrg.get(left.profile.organisationId) ?? 0)
      const rightScore = (supplierPool.has(right.profile.organisationId) ? 50 : 0) + (featuredByOrg.get(right.profile.organisationId) ?? 0)
      return rightScore - leftScore || left.basePosition - right.basePosition
    })
    .slice(0, 20)
    .map(({ profile }) => ({
      id: profile.id,
      supplierOrgId: profile.organisationId,
      displayName: profile.displayName,
      description: profile.description,
      serviceCategories: marketplaceStringArray(profile.serviceCategories),
      coverageAreas: marketplaceStringArray(profile.coverageAreas),
      verifiedAt: profile.verifiedAt,
      featured: featuredByOrg.has(profile.organisationId),
    }))
  res.json({ matches })
})

app.post('/api/marketplace/rfqs/:id/invite', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const actor = await getMarketplaceOrganisationForRoles(user.id, ['BUYER', 'BOTH'])
  if (!actor.organisationId) return res.status(actor.errorStatus ?? 409).json({ message: actor.errorMessage })

  const rawSupplierIds = req.body?.supplierOrgIds
  if (
    !Array.isArray(rawSupplierIds) ||
    rawSupplierIds.length < 1 ||
    rawSupplierIds.length > 10 ||
    rawSupplierIds.some((id) => typeof id !== 'string')
  ) {
    return res.status(400).json({ message: 'Provide between 1 and 10 unique supplier organisation IDs.' })
  }
  const supplierOrgIds = rawSupplierIds.map((id: string) => id.trim())
  const rawEmailIds = req.body?.emailSupplierOrgIds ?? []
  const rawWhatsAppIds = req.body?.whatsAppSupplierOrgIds ?? []
  if (!Array.isArray(rawEmailIds) || !Array.isArray(rawWhatsAppIds) || rawEmailIds.some((id: unknown) => typeof id !== 'string') || rawWhatsAppIds.some((id: unknown) => typeof id !== 'string')) {
    return res.status(400).json({ message: 'Contact channel selections are invalid.' })
  }
  const emailSupplierOrgIds = (rawEmailIds as string[]).map((id) => id.trim())
  const whatsAppSupplierOrgIds = (rawWhatsAppIds as string[]).map((id) => id.trim())
  if ([...emailSupplierOrgIds, ...whatsAppSupplierOrgIds].some((id) => !supplierOrgIds.includes(id))) {
    return res.status(400).json({ message: 'Contact channels can only be selected for invited suppliers.' })
  }
  if (supplierOrgIds.some((id) => !id) || new Set(supplierOrgIds).size !== supplierOrgIds.length || new Set(emailSupplierOrgIds).size !== emailSupplierOrgIds.length || new Set(whatsAppSupplierOrgIds).size !== whatsAppSupplierOrgIds.length) {
    return res.status(400).json({ message: 'Provide between 1 and 10 unique supplier organisation IDs.' })
  }
  if (supplierOrgIds.includes(actor.organisationId)) {
    return res.status(400).json({ message: 'You cannot invite your own organisation.' })
  }
  if (whatsAppSupplierOrgIds.length && (await whatsapp.status(actor.organisationId)).status !== 'CONNECTED') {
    return res.status(409).json({ message: 'Connect your business WhatsApp in Settings before sending supplier invitations with Baileys.' })
  }

  const result = await prisma.$transaction(async (transaction) => {
    await transaction.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "RFQ" WHERE "id" = ${String(req.params.id)} FOR UPDATE`
    const rfq = await transaction.rFQ.findFirst({
      where: { id: String(req.params.id), organisationId: actor.organisationId },
      select: { id: true, status: true },
    })
    if (!rfq) return { error: 'not-found' as const }
    if (rfq.status !== 'OPEN') return { error: 'not-open' as const }

    const profiles = await transaction.marketplaceProfile.findMany({
      where: {
        organisationId: { in: supplierOrgIds },
        role: { in: ['SUPPLIER', 'BOTH'] },
        verificationStatus: 'VERIFIED',
        pilotCohort: true,
      },
      select: { id: true, organisationId: true, displayName: true, contactEmail: true, contactPhone: true, rfqEmailOptIn: true, rfqWhatsAppOptIn: true },
    })
    if (profiles.length !== supplierOrgIds.length) return { error: 'invalid-supplier' as const }
    if (profiles.some((profile) => emailSupplierOrgIds.includes(profile.organisationId) && (!profile.rfqEmailOptIn || !profile.contactEmail))) return { error: 'email-not-enabled' as const }
    if (profiles.some((profile) => whatsAppSupplierOrgIds.includes(profile.organisationId) && (!profile.rfqWhatsAppOptIn || !profile.contactPhone))) return { error: 'whatsapp-not-enabled' as const }

    const invitationCount = await transaction.rFQInvitation.count({ where: { rfqId: rfq.id } })
    if (invitationCount + supplierOrgIds.length > 10) return { error: 'limit' as const }
    const priorInvitations = await transaction.rFQInvitation.findMany({
      where: { rfqId: rfq.id, supplierOrgId: { in: supplierOrgIds } },
      select: { supplierOrgId: true },
    })
    if (priorInvitations.length) return { error: 'already-invited' as const }

    await transaction.rFQInvitation.createMany({
      data: profiles.map((profile) => ({
        rfqId: rfq.id,
        supplierOrgId: profile.organisationId,
        supplierProfileId: profile.id,
        createdBy: user.id,
      })),
    })
    const invitations = await transaction.rFQInvitation.findMany({
      where: { rfqId: rfq.id, supplierOrgId: { in: supplierOrgIds } },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        rfqId: true,
        supplierOrgId: true,
        status: true,
        sentAt: true,
        respondedAt: true,
        declineReason: true,
        createdAt: true,
      },
    })
    return { invitations, profiles }
  })

  if ('error' in result && result.error) {
    if (result.error === 'not-found') return res.status(404).json({ message: 'RFQ not found.' })
    if (result.error === 'not-open') return res.status(409).json({ message: 'Only open RFQs can receive invitations.' })
    if (result.error === 'invalid-supplier') return res.status(400).json({ message: 'Every supplier must have a verified supplier marketplace profile in the pilot cohort.' })
    if (result.error === 'limit') return res.status(409).json({ message: 'An RFQ can have no more than 10 invitations.' })
    if (result.error === 'email-not-enabled') return res.status(400).json({ message: 'One selected supplier has not opted in to RFQ email contact.' })
    if (result.error === 'whatsapp-not-enabled') return res.status(400).json({ message: 'One selected supplier has not opted in to WhatsApp RFQ contact.' })
    return res.status(409).json({ message: 'One or more suppliers have already been invited.' })
  }
  const rfq = await prisma.rFQ.findFirst({
    where: { id: String(req.params.id), organisationId: actor.organisationId },
    include: { lineItems: { orderBy: { sortPosition: 'asc' } } },
  })
  const selectedProfiles = result.profiles.filter((profile) => emailSupplierOrgIds.includes(profile.organisationId) || whatsAppSupplierOrgIds.includes(profile.organisationId))
  const messageText = typeof req.body?.message === 'string' ? req.body.message.trim().slice(0, 1500) : ''
  const escapeEmail = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!)
  const emailOutcomes = await Promise.all(selectedProfiles.filter((profile) => emailSupplierOrgIds.includes(profile.organisationId)).map(async (profile) => {
    if (!rfq || !profile.contactEmail) return false
    const lines = rfq.lineItems.map((line) => `<li>${escapeEmail(line.description)} — ${escapeEmail(line.quantity.toString())} ${escapeEmail(line.unit)}${line.specification ? ` (${escapeEmail(line.specification)})` : ''}</li>`).join('')
    const html = `<h2>New request for quotation on iQuote</h2><p>You were invited to quote on <strong>${escapeEmail(rfq.title)}</strong>.</p><p>Category: ${escapeEmail(rfq.category)}${rfq.location ? ` · Location: ${escapeEmail(rfq.location)}` : ''}</p><p>${escapeEmail(rfq.description ?? messageText)}</p><ul>${lines}</ul><p>Sign in to your iQuote supplier workspace to review the request and submit your quotation.</p><p><a href="${escapeEmail((process.env.PLATFORM_URL ?? 'https://iquote.app').replace(/\/$/, '') + '/business?screen=login')}">Open iQuote</a></p>`
    try { return Boolean(await sendEmail(profile.contactEmail, `iQuote RFQ invitation: ${rfq.title}`, html, `rfq-invitation/${rfq.id}/${profile.organisationId}`, undefined, undefined, undefined, typeof user.email === 'string' ? user.email : undefined)) } catch { return false }
  }))
  const emailSent = emailOutcomes.filter(Boolean).length
  let whatsAppSent = 0
  let whatsAppFailed = 0
  if (rfq) {
    for (const profile of selectedProfiles.filter((candidate) => whatsAppSupplierOrgIds.includes(candidate.organisationId) && candidate.contactPhone)) {
      const lines = rfq.lineItems.slice(0, 35).map((line) => `• ${line.description} — ${line.quantity} ${line.unit}${line.specification ? ` (${line.specification})` : ''}`).join('\n')
      const body = [messageText || 'Please review this request and send your quotation through iQuote.', `RFQ: ${rfq.title}`, `Category: ${rfq.category}`, rfq.location ? `Location: ${rfq.location}` : '', lines, `Sign in to iQuote: ${(process.env.PLATFORM_URL ?? 'https://iquote.app').replace(/\/$/, '')}/business?screen=login`].filter(Boolean).join('\n').slice(0, 3900)
      try {
        await sendBusinessWhatsAppMessage(actor.organisationId, profile.contactPhone, body, profile.displayName || 'Supplier')
        whatsAppSent += 1
      } catch (error) {
        whatsAppFailed += 1
        console.warn('[marketplace-rfq] Baileys supplier invitation failed', profile.organisationId, error instanceof Error ? error.message : error)
      }
    }
  }
  res.status(201).json({ invited: result.invitations.length, invitations: result.invitations, emailSent, emailSkipped: Math.max(0, emailSupplierOrgIds.length - emailSent), whatsAppSent, whatsAppFailed })
})

app.get('/api/marketplace/supplier/applications', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const actor = await getMarketplaceOrganisationForRoles(user.id, ['SUPPLIER', 'BOTH'])
  if (!actor.organisationId) return res.status(actor.errorStatus ?? 409).json({ message: actor.errorMessage })

  const pageValue = Number(req.query.page ?? 1)
  const limitValue = Number(req.query.limit ?? 25)
  if (!Number.isInteger(pageValue) || pageValue < 1 || !Number.isInteger(limitValue) || limitValue < 1) {
    return res.status(400).json({ message: 'Page and limit must be positive integers.' })
  }
  const allowedStatuses = ['SUBMITTED', 'AWARDED', 'REJECTED', 'WITHDRAWN']
  const requestedStatus = req.query.status === undefined ? 'ALL' : String(req.query.status)
  if (requestedStatus !== 'ALL' && !allowedStatuses.includes(requestedStatus)) {
    return res.status(400).json({ message: 'Invalid application status.' })
  }

  const page = pageValue
  const limit = Math.min(limitValue, 50)
  const where = {
    supplierOrgId: actor.organisationId,
    ...(requestedStatus === 'ALL' ? {} : { status: requestedStatus }),
  }
  const [rows, totalCount] = await Promise.all([
    prisma.marketplaceProposal.findMany({
      where,
      orderBy: [{ submittedAt: 'desc' }, { createdAt: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true,
        status: true,
        currency: true,
        subtotal: true,
        total: true,
        submittedAt: true,
        invitation: { select: { id: true, status: true } },
        rfq: { select: { id: true, title: true, category: true, deadline: true, status: true } },
      },
    }),
    prisma.marketplaceProposal.count({ where }),
  ])
  const applications = rows.map((proposal) => ({
    ...proposal,
    subtotal: Number(proposal.subtotal),
    total: Number(proposal.total),
  }))
  res.json({ applications, totalCount, page, limit, hasMore: page * limit < totalCount })
})

app.get('/api/marketplace/invitations', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const actor = await getMarketplaceOrganisationForRoles(user.id, ['SUPPLIER', 'BOTH'])
  if (!actor.organisationId) return res.status(actor.errorStatus ?? 409).json({ message: actor.errorMessage })
  const invitations = await prisma.rFQInvitation.findMany({
    where: { supplierOrgId: actor.organisationId },
    orderBy: { sentAt: 'desc' },
    select: {
      id: true,
      status: true,
      sentAt: true,
      respondedAt: true,
      declineReason: true,
      proposal: { select: { status: true } },
      rfq: {
        select: {
          title: true,
          category: true,
          deadline: true,
        status: true,
          _count: { select: { lineItems: true } },
        },
      },
    },
  })
  res.json({
    invitations: invitations.map(({ rfq, ...invitation }) => {
      const { _count, ...rfqFields } = rfq
      return { ...invitation, rfq: { ...rfqFields, lineItemCount: _count.lineItems } }
    }),
  })
})

app.get('/api/marketplace/invitations/:id', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const actor = await getMarketplaceOrganisationForRoles(user.id, ['SUPPLIER', 'BOTH'])
  if (!actor.organisationId) return res.status(actor.errorStatus ?? 409).json({ message: actor.errorMessage })
  const invitation = await prisma.rFQInvitation.findFirst({
    where: { id: String(req.params.id), supplierOrgId: actor.organisationId },
    select: {
      id: true,
      status: true,
      sentAt: true,
      respondedAt: true,
      declineReason: true,
      createdAt: true,
      rfq: {
        select: {
          id: true,
          title: true,
          description: true,
          category: true,
          status: true,
          location: true,
          currency: true,
          budgetAmount: true,
          budgetVisible: true,
          deadline: true,
          lineItems: {
            orderBy: { sortPosition: 'asc' },
            select: { id: true, description: true, quantity: true, unit: true, specification: true, sortPosition: true },
          },
        },
      },
    },
  })
  if (!invitation) return res.status(404).json({ message: 'Invitation not found.' })
  const { rfq, ...invitationFields } = invitation
  res.json({
    invitation: {
      ...invitationFields,
      rfq: {
        ...rfq,
        budgetAmount: rfq.budgetVisible ? rfq.budgetAmount : null,
      },
    },
  })
})

app.post('/api/marketplace/invitations/:id/accept', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const actor = await getMarketplaceOrganisationForRoles(user.id, ['SUPPLIER', 'BOTH'], true)
  if (!actor.organisationId) return res.status(actor.errorStatus ?? 409).json({ message: actor.errorMessage })
  const id = String(req.params.id)
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Organisation" WHERE "id" = ${actor.organisationId} FOR UPDATE`
    const invitation = await tx.rFQInvitation.findFirst({
      where: { id, supplierOrgId: actor.organisationId },
      select: { id: true, status: true, rfqId: true, rfq: { select: { status: true, title: true } } },
    })
    if (!invitation) return { error: { status: 404, message: 'Invitation not found.' } as const }
    if (invitation.status !== 'PENDING' || invitation.rfq.status !== 'OPEN') {
      return { error: { status: 409, message: 'Only pending invitations for open RFQs can be accepted.' } as const }
    }

    const monthStart = startOfMonthEAT()
    const now = new Date()
    const subscription = await tx.supplierSubscription.upsert({
      where: { organisationId: actor.organisationId },
      create: {
        organisationId: actor.organisationId,
        plan: 'FREE',
        status: 'ACTIVE',
        currentPeriodStart: now,
        invitationsMonthStart: monthStart,
      },
      update: {},
    })
    const monthMatches = Boolean(subscription.invitationsMonthStart && subscription.invitationsMonthStart >= monthStart)
    const used = monthMatches ? subscription.invitationsUsedThisMonth : 0
    const plan = isActiveSupplierSubscription(subscription, now) ? subscription.plan : 'FREE'
    const freeLimit = supplierEntitlementsFor(plan).freeInvitationsPerMonth
    const credit = await tx.leadCredit.findUnique({ where: { organisationId: actor.organisationId } })
    const useCredit = used >= freeLimit
    if (useCredit && (credit?.balance ?? 0) < 1) {
      return {
        error: {
          status: 402,
          code: 'SUPPLIER_INVITATION_LIMIT',
          message: 'You have used your monthly invitation allowance. Purchase credits or upgrade to PRO to accept more invitations.',
        } as const,
      }
    }

    const respondedAt = new Date()
    const updated = await tx.rFQInvitation.updateMany({
      where: { id, supplierOrgId: actor.organisationId, status: 'PENDING', rfq: { status: 'OPEN' } },
      data: { status: 'ACCEPTED', respondedAt, acceptedAt: respondedAt },
    })
    if (!updated.count) return { error: { status: 409, message: 'This invitation is no longer pending.' } as const }

    if (useCredit && credit) {
      await tx.leadCredit.update({ where: { organisationId: actor.organisationId }, data: { balance: { decrement: 1 } } })
      await tx.leadCreditTransaction.create({
        data: {
          organisationId: actor.organisationId,
          leadCreditId: credit.id,
          type: 'DEDUCTION',
          amount: -1,
          invitationId: invitation.id,
          rfqId: invitation.rfqId,
          description: `Invitation accepted: ${invitation.rfq.title}`,
        },
      })
    }
    await tx.supplierSubscription.update({
      where: { organisationId: actor.organisationId },
      data: { invitationsUsedThisMonth: used + 1, invitationsMonthStart: monthStart },
    })
    await tx.marketplaceAudit.create({
      data: {
        organisationId: actor.organisationId,
        rfqId: invitation.rfqId,
        actorId: user.id,
        actorName: user.name,
        event: 'INVITATION_ACCEPTED',
        details: { invitationId: invitation.id, chargedLeadCredit: useCredit },
      },
    })
    const accepted = await tx.rFQInvitation.findFirst({
      where: { id, supplierOrgId: actor.organisationId },
      select: { id: true, rfqId: true, supplierOrgId: true, status: true, sentAt: true, respondedAt: true, declineReason: true, createdAt: true },
    })
    return { accepted }
  })
  if ('error' in result && result.error) {
    const { status, ...body } = result.error
    return res.status(status).json(body)
  }
  if (!result.accepted) return res.status(404).json({ message: 'Invitation not found.' })
  res.json({ invitation: result.accepted })
})

app.post('/api/marketplace/invitations/:id/decline', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const actor = await getMarketplaceOrganisationForRoles(user.id, ['SUPPLIER', 'BOTH'])
  if (!actor.organisationId) return res.status(actor.errorStatus ?? 409).json({ message: actor.errorMessage })
  const reason = req.body?.reason
  if (reason !== undefined && reason !== null && (typeof reason !== 'string' || reason.trim().length > 1000)) {
    return res.status(400).json({ message: 'Decline reason must be text of at most 1,000 characters.' })
  }
  const id = String(req.params.id)
  const invitation = await prisma.rFQInvitation.findFirst({
    where: { id, supplierOrgId: actor.organisationId },
    select: { id: true, status: true, rfq: { select: { status: true } } },
  })
  if (!invitation) return res.status(404).json({ message: 'Invitation not found.' })
  if (invitation.status !== 'PENDING' || invitation.rfq.status !== 'OPEN') {
    return res.status(409).json({ message: 'Only pending invitations for open RFQs can be declined.' })
  }
  const respondedAt = new Date()
  const updated = await prisma.rFQInvitation.updateMany({
    where: { id, supplierOrgId: actor.organisationId, status: 'PENDING', rfq: { status: 'OPEN' } },
    data: {
      status: 'DECLINED',
      respondedAt,
      declinedAt: respondedAt,
      declineReason: typeof reason === 'string' ? reason.trim() || null : null,
    },
  })
  if (!updated.count) return res.status(409).json({ message: 'This invitation is no longer pending.' })
  const declined = await prisma.rFQInvitation.findFirst({
    where: { id, supplierOrgId: actor.organisationId },
    select: { id: true, rfqId: true, supplierOrgId: true, status: true, sentAt: true, respondedAt: true, declineReason: true, createdAt: true },
  })
  if (!declined) return res.status(404).json({ message: 'Invitation not found.' })
  res.json({ invitation: declined })
})

// ─── Proposal helpers ──────────────────────────────────────────────────────────

interface ProposalLineItem {
  description: string
  quantity: number
  unit: string
  unitPrice: number
  taxRate: number | null
}

function parseProposalInput(body: unknown): { value: { lineItems: ProposalLineItem[]; notes: string | null; timeline: string | null; currency: string } } | { error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'Provide proposal details.' }
  const input = body as Record<string, unknown>

  const rawLineItems = input.lineItems
  if (!Array.isArray(rawLineItems) || rawLineItems.length < 1 || rawLineItems.length > 50) {
    return { error: 'lineItems must be an array of 1 to 50 items.' }
  }
  const lineItems: ProposalLineItem[] = []
  for (const rawItem of rawLineItems) {
    if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) {
      return { error: 'Each line item must be an object.' }
    }
    const item = rawItem as Record<string, unknown>
    const description = typeof item.description === 'string' ? item.description.trim() : ''
    if (!description || description.length > 500) {
      return { error: 'Each line item description must be a non-empty string of at most 500 characters.' }
    }
    const quantity = Number(item.quantity)
    if (!Number.isFinite(quantity) || quantity <= 0) {
      return { error: 'Each line item quantity must be a positive number.' }
    }
    const unit = typeof item.unit === 'string' ? item.unit.trim() : ''
    if (!unit || unit.length > 40) {
      return { error: 'Each line item unit must be a non-empty string of at most 40 characters.' }
    }
    const unitPrice = Number(item.unitPrice)
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      return { error: 'Each line item unitPrice must be a non-negative number.' }
    }
    let taxRate: number | null = null
    if (item.taxRate !== undefined && item.taxRate !== null) {
      taxRate = Number(item.taxRate)
      if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) {
        return { error: 'Each line item taxRate must be a number between 0 and 100, or null.' }
      }
    }
    lineItems.push({ description, quantity, unit, unitPrice, taxRate })
  }

  let notes: string | null = null
  if (input.notes !== undefined && input.notes !== null) {
    if (typeof input.notes !== 'string' || input.notes.trim().length > 4000) {
      return { error: 'notes must be a string of at most 4,000 characters.' }
    }
    notes = input.notes.trim() || null
  }

  let timeline: string | null = null
  if (input.timeline !== undefined && input.timeline !== null) {
    if (typeof input.timeline !== 'string' || input.timeline.trim().length > 500) {
      return { error: 'timeline must be a string of at most 500 characters.' }
    }
    timeline = input.timeline.trim() || null
  }

  const rawCurrency = input.currency ?? 'KES'
  if (typeof rawCurrency !== 'string' || !/^[A-Za-z]{3}$/.test(rawCurrency.trim())) {
    return { error: 'currency must be a three-letter currency code.' }
  }
  const currency = rawCurrency.trim().toUpperCase()

  return { value: { lineItems, notes, timeline, currency } }
}

function computeProposalTotals(items: ProposalLineItem[]): { subtotal: number; taxTotal: number; total: number } {
  const subtotal = roundMoney(items.reduce((s, l) => s + l.quantity * l.unitPrice, 0))
  const taxTotal = roundMoney(items.reduce((s, l) => s + l.quantity * l.unitPrice * (l.taxRate ?? 0) / 100, 0))
  return { subtotal, taxTotal, total: roundMoney(subtotal + taxTotal) }
}

async function emailBuyerProposalUpdate(proposalId: string, revisionNumber: number) {
  try {
    const proposal = await prisma.marketplaceProposal.findUnique({
      where: { id: proposalId },
      select: {
        id: true, currency: true, total: true,
        rfq: { select: { id: true, title: true, buyerEmailNotifications: true, organisation: { select: { id: true, name: true, owner: { select: { email: true } } } } } },
        supplierOrgId: true,
      },
    })
    const buyerEmail = proposal?.rfq.organisation.owner.email
    if (!proposal?.rfq.buyerEmailNotifications || !buyerEmail) return
    const supplierProfile = await prisma.marketplaceProfile.findUnique({ where: { organisationId: proposal.supplierOrgId }, select: { displayName: true } })
    const supplierName = supplierProfile?.displayName || 'An iQuote supplier'
    const safe = (value: string) => value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character] || character)
    const appUrl = (process.env.PLATFORM_URL ?? 'https://iquote.app').replace(/\/$/, '')
    const rfqUrl = `${appUrl}/business?screen=login`
    const subject = `New supplier quote for ${proposal.rfq.title}`
    const html = `<p>${safe(supplierName)} submitted or revised a proposal for <strong>${safe(proposal.rfq.title)}</strong>.</p><p>Current total: ${safe(proposal.currency)} ${Number(proposal.total).toLocaleString('en')}</p><p><a href="${rfqUrl}">Sign in to iQuote to review the full proposal and compare supplier responses.</a></p><p>Proposal revision: ${revisionNumber}</p>`
    await sendEmail(buyerEmail, subject, html, `marketplace-proposal/${proposal.id}/${revisionNumber}`, proposal.rfq.organisation.id)
  } catch (error) {
    console.error('[marketplace-proposal] buyer email notification failed', error instanceof Error ? error.message : error)
  }
}

// POST /api/marketplace/invitations/:id/proposal — supplier submits first proposal
app.post('/api/marketplace/invitations/:id/proposal', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const actor = await getMarketplaceOrganisationForRoles(user.id, ['SUPPLIER', 'BOTH'], true)
  if (!actor.organisationId) return res.status(actor.errorStatus ?? 409).json({ message: actor.errorMessage })

  const id = String(req.params.id)
  const invitation = await prisma.rFQInvitation.findFirst({
    where: { id, supplierOrgId: actor.organisationId },
    select: { id: true, status: true, rfqId: true, supplierOrgId: true, rfq: { select: { status: true } } },
  })
  if (!invitation) return res.status(404).json({ message: 'Invitation not found.' })
  if (invitation.status !== 'ACCEPTED') return res.status(409).json({ message: 'Only accepted invitations can have a proposal submitted.' })
  if (invitation.rfq.status !== 'OPEN') return res.status(409).json({ message: 'The RFQ is no longer open.' })

  const existing = await prisma.marketplaceProposal.findUnique({ where: { invitationId: id } })
  if (existing) return res.status(409).json({ message: 'A proposal already exists. Use PUT to revise.' })

  const parsed = parseProposalInput(req.body)
  if ('error' in parsed) return res.status(400).json({ message: parsed.error })
  const { lineItems, notes, timeline, currency } = parsed.value
  const totals = computeProposalTotals(lineItems)
  const now = new Date()

  const proposal = await prisma.$transaction(async (tx) => {
    return tx.marketplaceProposal.create({
      data: {
        rfqId: invitation.rfqId,
        supplierOrgId: actor.organisationId as string,
        invitationId: id,
        lineItems: lineItems as unknown as import('@prisma/client').Prisma.InputJsonValue,
        notes,
        timeline,
        currency,
        subtotal: totals.subtotal,
        taxTotal: totals.taxTotal,
        total: totals.total,
        submittedAt: now,
        revisions: {
          create: {
            revisionNumber: 1,
            lineItems: lineItems as unknown as import('@prisma/client').Prisma.InputJsonValue,
            notes,
            timeline,
            subtotal: totals.subtotal,
            taxTotal: totals.taxTotal,
            total: totals.total,
            submittedAt: now,
            submittedBy: user.id,
          },
        },
      },
      include: { revisions: { orderBy: { revisionNumber: 'asc' } } },
    })
  })

  await emailBuyerProposalUpdate(proposal.id, 1)
  res.status(201).json({ proposal })
})

// PUT /api/marketplace/invitations/:id/proposal — supplier revises existing proposal
app.put('/api/marketplace/invitations/:id/proposal', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const actor = await getMarketplaceOrganisationForRoles(user.id, ['SUPPLIER', 'BOTH'], true)
  if (!actor.organisationId) return res.status(actor.errorStatus ?? 409).json({ message: actor.errorMessage })

  const id = String(req.params.id)
  const invitation = await prisma.rFQInvitation.findFirst({
    where: { id, supplierOrgId: actor.organisationId },
    select: { id: true, status: true, rfqId: true, supplierOrgId: true, rfq: { select: { status: true } } },
  })
  if (!invitation) return res.status(404).json({ message: 'Invitation not found.' })
  if (invitation.status !== 'ACCEPTED') return res.status(409).json({ message: 'Only accepted invitations can have a proposal revised.' })
  if (invitation.rfq.status !== 'OPEN') return res.status(409).json({ message: 'The RFQ is no longer open.' })

  const proposal = await prisma.marketplaceProposal.findUnique({
    where: { invitationId: id },
    include: { revisions: { select: { id: true } } },
  })
  if (!proposal) return res.status(404).json({ message: 'No proposal found. Use POST to submit.' })
  if (proposal.status === 'WITHDRAWN') return res.status(409).json({ message: 'A withdrawn proposal cannot be revised.' })

  const parsed = parseProposalInput(req.body)
  if ('error' in parsed) return res.status(400).json({ message: parsed.error })
  const { lineItems, notes, timeline, currency } = parsed.value
  const totals = computeProposalTotals(lineItems)
  const now = new Date()
  const nextRevisionNumber = proposal.revisions.length + 1

  const updated = await prisma.$transaction(async (tx) => {
    await tx.proposalRevision.create({
      data: {
        proposalId: proposal.id,
        revisionNumber: nextRevisionNumber,
        lineItems: lineItems as unknown as import('@prisma/client').Prisma.InputJsonValue,
        notes,
        timeline,
        subtotal: totals.subtotal,
        taxTotal: totals.taxTotal,
        total: totals.total,
        submittedAt: now,
        submittedBy: user.id,
      },
    })
    return tx.marketplaceProposal.update({
      where: { id: proposal.id },
      data: {
        lineItems: lineItems as unknown as import('@prisma/client').Prisma.InputJsonValue,
        notes,
        timeline,
        currency,
        subtotal: totals.subtotal,
        taxTotal: totals.taxTotal,
        total: totals.total,
        updatedAt: now,
      },
      include: { revisions: { orderBy: { revisionNumber: 'asc' } } },
    })
  })

  await emailBuyerProposalUpdate(updated.id, nextRevisionNumber)
  res.json({ proposal: updated })
})

// DELETE /api/marketplace/invitations/:id/proposal — supplier withdraws proposal
app.delete('/api/marketplace/invitations/:id/proposal', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const actor = await getMarketplaceOrganisationForRoles(user.id, ['SUPPLIER', 'BOTH'])
  if (!actor.organisationId) return res.status(actor.errorStatus ?? 409).json({ message: actor.errorMessage })

  const id = String(req.params.id)
  const proposal = await prisma.marketplaceProposal.findFirst({
    where: { invitationId: id, supplierOrgId: actor.organisationId },
    select: { id: true, status: true, rfqId: true },
  })
  if (!proposal) return res.status(404).json({ message: 'Proposal not found.' })
  if (proposal.status === 'WITHDRAWN') return res.status(409).json({ message: 'This proposal is already withdrawn.' })

  const rfq = await prisma.rFQ.findFirst({ where: { id: proposal.rfqId }, select: { status: true } })
  if (!rfq || rfq.status !== 'OPEN') return res.status(409).json({ message: 'The RFQ is no longer open.' })

  const withdrawnAt = new Date()
  const withdrawn = await prisma.marketplaceProposal.update({
    where: { id: proposal.id },
    data: { status: 'WITHDRAWN', withdrawnAt },
    select: { id: true, status: true, withdrawnAt: true },
  })

  res.json({ proposal: withdrawn })
})

// GET /api/marketplace/invitations/:id/proposal — supplier views own proposal
app.get('/api/marketplace/invitations/:id/proposal', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const actor = await getMarketplaceOrganisationForRoles(user.id, ['SUPPLIER', 'BOTH'])
  if (!actor.organisationId) return res.status(actor.errorStatus ?? 409).json({ message: actor.errorMessage })

  const id = String(req.params.id)
  const proposal = await prisma.marketplaceProposal.findFirst({
    where: { invitationId: id, supplierOrgId: actor.organisationId },
    include: { revisions: { orderBy: { revisionNumber: 'asc' } } },
  })
  if (!proposal) return res.status(404).json({ message: 'Proposal not found.' })

  res.json({ proposal })
})

// GET /api/marketplace/rfqs/:id/proposals — buyer views all non-withdrawn proposals
app.get('/api/marketplace/rfqs/:id/proposals', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const actor = await getMarketplaceOrganisationForRoles(user.id, ['BUYER', 'BOTH'])
  if (!actor.organisationId) return res.status(actor.errorStatus ?? 409).json({ message: actor.errorMessage })

  const id = String(req.params.id)
  const rfq = await prisma.rFQ.findFirst({ where: { id, organisationId: actor.organisationId } })
  if (!rfq) return res.status(404).json({ message: 'RFQ not found.' })

  const proposals = await prisma.marketplaceProposal.findMany({
    where: { rfqId: id, status: { not: 'WITHDRAWN' } },
    include: { revisions: { orderBy: { revisionNumber: 'desc' }, take: 1 } },
    orderBy: { submittedAt: 'asc' },
  })

  const supplierOrgIds = proposals.map((p) => p.supplierOrgId)
  const profiles = await prisma.marketplaceProfile.findMany({
    where: { organisationId: { in: supplierOrgIds } },
    select: { organisationId: true, displayName: true },
  })
  const displayNameMap = new Map(profiles.map((p) => [p.organisationId, p.displayName]))

  const enriched = proposals.map((p) => ({
    ...p,
    supplierDisplayName: displayNameMap.get(p.supplierOrgId) ?? null,
  }))

  res.json({ proposals: enriched })
})

// ─── End proposal endpoints ────────────────────────────────────────────────────

// POST /api/marketplace/rfqs/:id/compare — rank the proposals against the request
//
// This is the buyer's decision aid. The ranking is computed here, in code, from
// the proposals that already exist. The model is only asked to explain the
// finished ranking in plain language, and its text is checked against the
// computed facts before it is returned (see proposal-ai.ts).
//
// It awards nothing. Choosing a supplier remains a deliberate human action on
// POST /api/marketplace/rfqs/:id/award.
app.post('/api/marketplace/rfqs/:id/compare', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const actor = await getMarketplaceOrganisationForRoles(user.id, ['BUYER', 'BOTH'])
  if (!actor.organisationId) return res.status(actor.errorStatus ?? 409).json({ message: actor.errorMessage })

  const rfqId = String(req.params.id)
  const rfq = await prisma.rFQ.findFirst({
    where: { id: rfqId, organisationId: actor.organisationId },
    select: {
      id: true, title: true, status: true, deadline: true,
      lineItems: { select: { id: true } },
      invitations: { select: { supplierOrgId: true, sentAt: true } },
    },
  })
  if (!rfq) return res.status(404).json({ message: 'RFQ not found.' })
  if (!['OPEN', 'CLOSED', 'AWARDED'].includes(rfq.status)) {
    return res.status(409).json({ message: 'Publish the request and collect proposals before comparing them.' })
  }

  const proposals = await prisma.marketplaceProposal.findMany({
    where: { rfqId, status: { not: 'WITHDRAWN' } },
    select: {
      id: true, supplierOrgId: true, status: true, timeline: true, currency: true,
      total: true, submittedAt: true, lineItems: true,
      revisions: { select: { id: true } },
    },
    orderBy: { submittedAt: 'asc' },
  })
  if (!proposals.length) {
    return res.json({
      comparison: { proposals: [], recommendedProposalId: null, noRecommendation: true, spread: null, currencyWarning: null, method: 'No proposals have been submitted yet.' },
      narrative: null,
      criteria: normaliseCriteria(req.body?.criteria),
    })
  }

  const profiles = await prisma.marketplaceProfile.findMany({
    where: { organisationId: { in: proposals.map((proposal) => proposal.supplierOrgId) } },
    select: { organisationId: true, displayName: true },
  })
  const nameByOrg = new Map(profiles.map((profile) => [profile.organisationId, profile.displayName]))
  const sentAtByOrg = new Map(rfq.invitations.map((invitation) => [invitation.supplierOrgId, invitation.sentAt]))
  const requestedLines = rfq.lineItems.length

  const scorable: ScorableProposal[] = proposals.map((proposal) => {
    // The line items are stored as JSON, so the priced count has to be derived
    // rather than queried. A line counts as priced only when it carries a
    // positive unit price — a zero-price line is a placeholder, not an offer.
    const lines = Array.isArray(proposal.lineItems) ? proposal.lineItems as Array<Record<string, unknown>> : []
    const priced = lines.filter((line) => {
      const unitPrice = Number(line?.unitPrice)
      return Number.isFinite(unitPrice) && unitPrice > 0 && typeof line?.description === 'string' && line.description.trim()
    }).length
    const sentAt = sentAtByOrg.get(proposal.supplierOrgId)
    return {
      proposalId: proposal.id,
      supplierOrgId: proposal.supplierOrgId,
      supplierDisplayName: nameByOrg.get(proposal.supplierOrgId) ?? null,
      currency: proposal.currency,
      total: Number(proposal.total),
      deliveryDays: parseDeliveryDays(proposal.timeline, sentAt ?? proposal.submittedAt),
      revisionCount: Math.max(1, proposal.revisions.length),
      responseHours: sentAt ? Math.max(0, (proposal.submittedAt.getTime() - sentAt.getTime()) / 3_600_000) : null,
      lineItemsPriced: priced,
      lineItemsRequested: requestedLines,
      submittedAt: proposal.submittedAt,
    }
  })

  const criteria = normaliseCriteria(req.body?.criteria)
  const comparison = scoreProposals(scorable, criteria)

  // The narrative is a convenience, not the product. If the model is slow or
  // unavailable the deterministic text is returned instead, and the scores are
  // identical either way.
  const wantNarrative = req.body?.narrative !== false
  const narrative = wantNarrative ? await explainComparison(comparison, rfq.title) : null

  const statusById = new Map(proposals.map((proposal) => [proposal.id, proposal.status]))
  return res.json({
    comparison: {
      ...comparison,
      proposals: comparison.proposals.map((proposal) => ({
        ...proposal,
        status: statusById.get(proposal.proposalId) ?? 'SUBMITTED',
      })),
    },
    narrative,
    criteria,
    alreadyAwarded: rfq.status === 'AWARDED',
  })
})

app.put('/api/marketplace/rfqs/:id', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'No workspace found.' })
  const id = String(req.params.id)
  const existing = await prisma.rFQ.findFirst({ where: { id, organisationId }, select: { status: true, buyerEmailNotifications: true } })
  if (!existing) return res.status(404).json({ message: 'RFQ not found.' })
  if (existing.status !== 'DRAFT') return res.status(409).json({ message: 'Only draft RFQs can be edited.' })
  const parsed = parseRfqInput(req.body)
  if ('error' in parsed) return res.status(400).json({ message: parsed.error })
  const { lineItems, ...fields } = parsed.value
  const rfq = await prisma.$transaction(async (transaction) => {
    const updated = await transaction.rFQ.updateMany({
      where: { id, organisationId, status: 'DRAFT' },
      data: { ...fields, buyerEmailNotifications: fields.buyerEmailNotifications ?? existing.buyerEmailNotifications },
    })
    if (!updated.count) return null
    await transaction.rFQLineItem.deleteMany({ where: { rfqId: id } })
    if (lineItems.length) {
      await transaction.rFQLineItem.createMany({ data: lineItems.map((item) => ({ ...item, rfqId: id })) })
    }
    return transaction.rFQ.findUnique({
      where: { id },
      include: { lineItems: { orderBy: { sortPosition: 'asc' } }, _count: { select: { invitations: true } } },
    })
  })
  if (!rfq) return res.status(409).json({ message: 'This RFQ is no longer a draft.' })
  const { _count, ...record } = rfq
  res.json({ rfq: { ...record, invitationCount: _count.invitations } })
})

app.post('/api/marketplace/rfqs/:id/publish', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'No workspace found.' })
  const id = String(req.params.id)
  const existing = await prisma.rFQ.findFirst({
    where: { id, organisationId },
    include: { lineItems: { select: { id: true } } },
  })
  if (!existing) return res.status(404).json({ message: 'RFQ not found.' })
  if (existing.status !== 'DRAFT') return res.status(409).json({ message: 'Only draft RFQs can be published.' })
  if (!existing.title.trim() || !existing.category.trim() || existing.lineItems.length < 1) {
    return res.status(400).json({ message: 'Add a title, category, and at least one line item before publishing.' })
  }
  const updated = await prisma.rFQ.updateMany({
    where: { id, organisationId, status: 'DRAFT' },
    data: { status: 'OPEN' },
  })
  if (!updated.count) return res.status(409).json({ message: 'This RFQ is no longer a draft.' })
  const rfq = await prisma.rFQ.findUnique({
    where: { id },
    include: { lineItems: { orderBy: { sortPosition: 'asc' } }, _count: { select: { invitations: true } } },
  })
  if (!rfq) return res.status(404).json({ message: 'RFQ not found.' })
  const { _count, ...record } = rfq
  res.json({ rfq: { ...record, invitationCount: _count.invitations } })
})

app.post('/api/marketplace/rfqs/:id/close', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'No workspace found.' })
  const id = String(req.params.id)
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "RFQ" WHERE "id" = ${id} FOR UPDATE`
    const existing = await tx.rFQ.findFirst({ where: { id, organisationId }, select: { status: true, category: true, requisitions: { select: { id: true, budgetId: true, estimatedAmount: true, budget: { select: { id: true, spentAmount: true } } } } } })
    if (!existing) return { error: { status: 404, message: 'RFQ not found.' } as const }
    if (existing.status !== 'OPEN') return { error: { status: 409, message: 'Only open RFQs can be closed.' } as const }

    const proposalCount = await tx.marketplaceProposal.count({ where: { rfqId: id, status: { not: 'WITHDRAWN' } } })
    const updated = await tx.rFQ.updateMany({
      where: { id, organisationId, status: 'OPEN' },
      data: { status: 'CLOSED' },
    })
    if (!updated.count) return { error: { status: 409, message: 'This RFQ is no longer open.' } as const }

    if (existing.category.toLowerCase() === 'procurement') {
      for (const requisition of existing.requisitions) {
        if (!requisition.budgetId || !requisition.budget || !requisition.estimatedAmount) continue
        const priorRefund = await tx.procurementBudgetTransaction.findFirst({ where: { rfqId: id, requisitionId: requisition.id, type: 'REFUND' }, select: { id: true } })
        if (priorRefund) continue
        const amount = Number(requisition.estimatedAmount)
        const currentBudget = await tx.procurementBudget.findUnique({ where: { id: requisition.budget.id }, select: { spentAmount: true } })
        if (!currentBudget) continue
        await tx.procurementBudget.update({ where: { id: requisition.budget.id }, data: { spentAmount: Math.max(0, roundMoney(Number(currentBudget.spentAmount) - amount)), status: 'ACTIVE' } })
        await tx.procurementBudgetTransaction.create({ data: { budgetId: requisition.budget.id, requisitionId: requisition.id, rfqId: id, type: 'REFUND', amount, description: `Budget refunded for cancelled procurement RFQ ${id}.` } })
      }
    }

    if (proposalCount === 0) {
      const accepted = await tx.rFQInvitation.findMany({
        where: { rfqId: id, status: 'ACCEPTED' },
        select: { id: true, supplierOrgId: true },
      })
      for (const invitation of accepted) {
        const [deduction, refund] = await Promise.all([
          tx.leadCreditTransaction.findFirst({ where: { invitationId: invitation.id, type: 'DEDUCTION' } }),
          tx.leadCreditTransaction.findFirst({ where: { invitationId: invitation.id, type: 'REFUND' } }),
        ])
        if (!deduction || refund) continue
        const credit = await tx.leadCredit.upsert({
          where: { organisationId: invitation.supplierOrgId },
          create: { organisationId: invitation.supplierOrgId, balance: 1 },
          update: { balance: { increment: 1 } },
        })
        await tx.leadCreditTransaction.create({
          data: {
            organisationId: invitation.supplierOrgId,
            leadCreditId: credit.id,
            type: 'REFUND',
            amount: 1,
            invitationId: invitation.id,
            rfqId: id,
            description: 'Lead credit refunded because the buyer closed the RFQ before receiving proposals.',
          },
        })
      }
    }

    const rfq = await tx.rFQ.findUnique({
      where: { id },
      include: { lineItems: { orderBy: { sortPosition: 'asc' } }, _count: { select: { invitations: true } } },
    })
    return { rfq }
  })
  if ('error' in result && result.error) {
    const { status, ...body } = result.error
    return res.status(status).json(body)
  }
  if (!result.rfq) return res.status(404).json({ message: 'RFQ not found.' })
  const { _count, ...record } = result.rfq
  res.json({ rfq: { ...record, invitationCount: _count.invitations } })
})

app.delete('/api/marketplace/rfqs/:id', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'No workspace found.' })
  const id = String(req.params.id)
  const existing = await prisma.rFQ.findFirst({ where: { id, organisationId }, select: { status: true } })
  if (!existing) return res.status(404).json({ message: 'RFQ not found.' })
  if (existing.status !== 'DRAFT') return res.status(409).json({ message: 'Only draft RFQs can be deleted.' })
  const deleted = await prisma.rFQ.deleteMany({ where: { id, organisationId, status: 'DRAFT' } })
  if (!deleted.count) return res.status(409).json({ message: 'This RFQ is no longer a draft.' })
  res.status(204).end()
})

// POST /api/marketplace/rfqs/:id/award — buyer awards one or more proposals
app.post('/api/marketplace/rfqs/:id/award', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const actor = await getMarketplaceOrganisationForRoles(user.id, ['BUYER', 'BOTH'])
  if (!actor.organisationId) return res.status(actor.errorStatus ?? 409).json({ message: actor.errorMessage })

  const rfqId = String(req.params.id)

  // Validate body
  const rawAwards = req.body?.awards
  if (!Array.isArray(rawAwards) || rawAwards.length < 1 || rawAwards.length > 10) {
    return res.status(400).json({ message: 'awards must be an array of 1–10 items.' })
  }
  for (const item of rawAwards) {
    if (!item || typeof item !== 'object' || typeof item.proposalId !== 'string' || !item.proposalId.trim()) {
      return res.status(400).json({ message: 'Each award item must have a non-empty string proposalId.' })
    }
  }
  const awardedIds: string[] = rawAwards.map((item: { proposalId: string }) => item.proposalId)
  if (new Set(awardedIds).size !== awardedIds.length) {
    return res.status(400).json({ message: 'Duplicate proposalId values are not allowed.' })
  }

  // Load and validate the RFQ
  const rfq = await prisma.rFQ.findFirst({ where: { id: rfqId, organisationId: actor.organisationId } })
  if (!rfq) return res.status(404).json({ message: 'RFQ not found.' })
  if (rfq.status !== 'OPEN' && rfq.status !== 'CLOSED') {
    return res.status(409).json({ message: 'Only open or closed RFQs can be awarded.' })
  }

  // Execute the award in a transaction with a row-level lock
  let supplierProfiles: Array<{ organisationId: string; displayName: string | null; contactEmail: string | null; contactPhone: string | null }>
  let proposalSupplierMap: Map<string, string>

  try {
    const result = await prisma.$transaction(async (tx) => {
      // 1. Lock the RFQ row
      await tx.$queryRaw`SELECT id FROM "RFQ" WHERE id = ${rfqId} FOR UPDATE`

      // 2. Load all non-withdrawn proposals
      const proposals = await tx.marketplaceProposal.findMany({
        where: { rfqId, status: { not: 'WITHDRAWN' } },
        select: { id: true, supplierOrgId: true, lineItems: true, currency: true, subtotal: true, taxTotal: true, total: true },
      })

      // 3. Validate every awardedId is in this set
      const validProposalIds = new Set(proposals.map((p) => p.id))
      for (const pid of awardedIds) {
        if (!validProposalIds.has(pid)) {
          throw Object.assign(new Error(`Proposal not found: ${pid}`), { statusCode: 400 })
        }
      }

      // 4. Set awarded proposals to AWARDED
      await tx.marketplaceProposal.updateMany({
        where: { id: { in: awardedIds } },
        data: { status: 'AWARDED' },
      })

      // 5. Set all other non-withdrawn proposals to REJECTED
      await tx.marketplaceProposal.updateMany({
        where: { rfqId, status: { notIn: ['WITHDRAWN', 'AWARDED'] } },
        data: { status: 'REJECTED' },
      })

      // 6. Set RFQ status to AWARDED
      await tx.rFQ.updateMany({
        where: { id: rfqId, organisationId: actor.organisationId },
        data: { status: 'AWARDED' },
      })

      // 7. Create MarketplaceAudit entry (append-only)
      await tx.marketplaceAudit.create({
        data: {
          rfqId,
          organisationId: actor.organisationId as string,
          actorId: user.id,
          actorName: user.name,
          event: 'RFQ_AWARDED',
          details: { awardedProposalIds: awardedIds, rfqId },
        },
      })

      // 8. Load awarded supplier profiles including contact fields (revealed only at award time)
      const awardedProposalSupplierMap = new Map(proposals.filter((p) => awardedIds.includes(p.id)).map((p) => [p.id, p.supplierOrgId]))
      const awardedSupplierIds = [...new Set(awardedProposalSupplierMap.values())]
      const profiles = await tx.marketplaceProfile.findMany({
        where: { organisationId: { in: awardedSupplierIds } },
        select: { organisationId: true, displayName: true, contactEmail: true, contactPhone: true },
      })

      return { awardedProposalSupplierMap, profiles }
    })

    proposalSupplierMap = result.awardedProposalSupplierMap
    supplierProfiles = result.profiles
  } catch (err: unknown) {
    const e = err as { statusCode?: number; message?: string }
    if (e.statusCode === 400) {
      return res.status(400).json({ message: e.message ?? 'Invalid proposal.' })
    }
    throw err
  }

  const profileMap = new Map(supplierProfiles.map((p) => [p.organisationId, p]))

  const awardedResult = awardedIds.map((pid) => {
    const supplierOrgId = proposalSupplierMap.get(pid) ?? ''
    const profile = profileMap.get(supplierOrgId)
    return {
      proposalId: pid,
      supplierOrgId,
      displayName: profile?.displayName ?? null,
      contactEmail: profile?.contactEmail ?? null,
      contactPhone: profile?.contactPhone ?? null,
    }
  })

  res.json({ rfq: { id: rfqId, status: 'AWARDED' }, awarded: awardedResult })
})

// POST /api/marketplace/rfqs/:id/purchase-orders — buyer generates POs from awarded proposals
app.get('/api/marketplace/rfqs/:id/purchase-orders', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const actor = await getMarketplaceOrganisationForRoles(user.id, ['BUYER', 'BOTH'])
  if (!actor.organisationId) return res.status(actor.errorStatus ?? 409).json({ message: actor.errorMessage })
  const rfqId = String(req.params.id)
  const rfq = await prisma.rFQ.findFirst({ where: { id: rfqId, organisationId: actor.organisationId }, select: { id: true } })
  if (!rfq) return res.status(404).json({ message: 'RFQ not found.' })
  return res.json({ purchaseOrders: await prisma.purchaseOrder.findMany({ where: { rfqId, organisationId: actor.organisationId }, orderBy: { createdAt: 'asc' }, select: { id: true, poNumber: true } }) })
})

app.post('/api/marketplace/rfqs/:id/purchase-orders', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const actor = await getMarketplaceOrganisationForRoles(user.id, ['BUYER', 'BOTH'])
  if (!actor.organisationId) return res.status(actor.errorStatus ?? 409).json({ message: actor.errorMessage })

  const rfqId = String(req.params.id)
  const rfq = await prisma.rFQ.findFirst({ where: { id: rfqId, organisationId: actor.organisationId } })
  if (!rfq) return res.status(404).json({ message: 'RFQ not found.' })
  if (rfq.status !== 'AWARDED') return res.status(409).json({ message: 'Only awarded RFQs can generate purchase orders.' })

  const existingOrders = await prisma.purchaseOrder.findMany({ where: { rfqId, organisationId: actor.organisationId }, orderBy: { createdAt: 'asc' }, select: { id: true, poNumber: true } })
  if (existingOrders.length) return res.json({ purchaseOrders: existingOrders, alreadyGenerated: true })

  const awardedProposals = await prisma.marketplaceProposal.findMany({ where: { rfqId, status: 'AWARDED' } })
  if (awardedProposals.length === 0) return res.status(400).json({ message: 'No awarded proposals found for this RFQ.' })

  const purchaseOrders = await prisma.$transaction(async (tx) => {
    const feeConfig = await tx.platformConfig.findUnique({ where: { key: 'transaction_fee_percent' } })
    const configuredFeePercent = Number(feeConfig?.value ?? 0)
    const feePercent = Number.isFinite(configuredFeePercent) && configuredFeePercent > 0 ? configuredFeePercent : 0
    const created = []
    for (const proposal of awardedProposals) {
      const poNumber = await generatePoNumber(tx, actor.organisationId as string)
      const po = await tx.purchaseOrder.create({
        data: {
          poNumber,
          rfqId,
          supplierOrgId: proposal.supplierOrgId,
          proposalId: proposal.id,
          lineItems: proposal.lineItems as PrismaTypes.InputJsonValue,
          currency: proposal.currency,
          subtotal: proposal.subtotal,
          taxTotal: proposal.taxTotal,
          total: proposal.total,
          organisationId: actor.organisationId as string,
          status: 'ISSUED',
          deliveries: { create: {} },
        },
        include: { deliveries: { orderBy: { createdAt: 'asc' } } },
      })
      if (feePercent > 0) {
        await tx.platformFee.create({
          data: {
            purchaseOrderId: po.id,
            organisationId: po.organisationId,
            feePercent,
            feeAmount: roundMoney(Number(po.total) * feePercent),
            currency: po.currency,
            status: 'PENDING',
          },
        })
      }
      const withFee = await tx.purchaseOrder.findUnique({ where: { id: po.id }, include: { deliveries: { orderBy: { createdAt: 'asc' } }, platformFee: true } })
      if (withFee) created.push(withFee)
    }
    return created
  })

  res.status(201).json({ purchaseOrders })
})

app.get('/api/marketplace/rfqs/:id/purchase-orders/:poId/fee', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const actor = await getMarketplaceOrganisationForRoles(user.id, ['BUYER', 'BOTH'])
  if (!actor.organisationId) return res.status(actor.errorStatus ?? 409).json({ message: actor.errorMessage })
  const po = await prisma.purchaseOrder.findFirst({
    where: { id: String(req.params.poId), rfqId: String(req.params.id), organisationId: actor.organisationId },
    select: { id: true },
  })
  if (!po) return res.status(404).json({ message: 'Purchase order not found.' })
  const fee = await prisma.platformFee.findUnique({ where: { purchaseOrderId: po.id } })
  res.json({
    fee: fee ? { feePercent: Number(fee.feePercent), feeAmount: Number(fee.feeAmount), currency: fee.currency, status: fee.status } : null,
  })
})

// GET /api/purchase-orders — buyer lists own POs
app.get('/api/purchase-orders', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'No workspace found.' })

  const pageValue = Number(req.query.page ?? 1)
  const limitValue = Number(req.query.limit ?? 25)
  const page = Number.isInteger(pageValue) && pageValue >= 1 ? pageValue : 1
  const limit = Math.min(Number.isInteger(limitValue) && limitValue >= 1 ? limitValue : 25, 100)
  const skip = (page - 1) * limit
  const where = { OR: [{ organisationId }, { supplierOrgId: organisationId }] }

  const purchaseOrders = await prisma.purchaseOrder.findMany({
    where,
    include: { deliveries: { orderBy: { createdAt: 'asc' } } },
    orderBy: { createdAt: 'desc' },
    skip,
    take: limit,
  })
  const total = await prisma.purchaseOrder.count({ where })
  const hasMore = skip + purchaseOrders.length < total
  res.json({ purchaseOrders, hasMore, viewerOrganisationId: organisationId })
})

// GET /api/purchase-orders/:id — buyer or supplier views a PO
app.get('/api/purchase-orders/:id', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'No workspace found.' })

  const purchaseOrder = await prisma.purchaseOrder.findFirst({
    where: { id: String(req.params.id), OR: [{ organisationId }, { supplierOrgId: organisationId }] },
    include: {
      deliveries: { orderBy: { createdAt: 'asc' }, include: { attachments: { orderBy: { createdAt: 'asc' }, select: { id: true, originalFilename: true, mimeType: true, sizeBytes: true, uploaderName: true, createdAt: true } } } },
      disputes: { orderBy: { createdAt: 'desc' }, include: marketplaceDisputeInclude() },
    },
  })
  if (!purchaseOrder) return res.status(404).json({ message: 'Purchase order not found.' })
  res.json({ purchaseOrder })
})

async function createMarketplaceInvoiceDraft(
  tx: PrismaTypes.TransactionClient,
  po: { id: string; lineItems: PrismaTypes.JsonValue; currency: string; subtotal: PrismaTypes.Decimal; taxTotal: PrismaTypes.Decimal; total: PrismaTypes.Decimal; poNumber: string },
  buyerOrganisationId: string,
  supplierOrganisationId: string,
): Promise<boolean> {
  const existing = await tx.invoice.findUnique({ where: { sourcePurchaseOrderId: po.id }, select: { id: true } })
  if (existing) return false

  const [buyer, supplier] = await Promise.all([
    tx.organisation.findUnique({ where: { id: buyerOrganisationId }, select: { name: true, email: true, phone: true } }),
    tx.organisation.findUnique({ where: { id: supplierOrganisationId }, select: { ownerId: true, quotePrefix: true } }),
  ])
  if (!buyer || !supplier) throw new Error('Marketplace invoice parties are unavailable.')

  const customer = await tx.customer.findFirst({
    where: {
      organisationId: supplierOrganisationId,
      ...(buyer.email ? { email: buyer.email } : { name: buyer.name ?? 'Marketplace buyer' }),
    },
    select: { id: true },
  }) ?? await tx.customer.create({
    data: {
      name: buyer.name ?? 'Marketplace buyer',
      email: buyer.email,
      phone: buyer.phone,
      organisation: { connect: { id: supplierOrganisationId } },
      owner: { connect: { id: supplier.ownerId } },
      contact: { create: { organisation: { connect: { id: supplierOrganisationId } }, name: buyer.name ?? 'Marketplace buyer', email: buyer.email, phone: buyer.phone, source: 'MARKETPLACE' } },
    },
    select: { id: true },
  })

  if (!Array.isArray(po.lineItems)) throw new Error('Purchase order line items are invalid.')
  const lineItems = po.lineItems.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Purchase order line items are invalid.')
    const description = typeof item.description === 'string' ? item.description : ''
    const quantity = Number(item.quantity)
    const unitPrice = Number(item.unitPrice)
    const taxRate = Number(item.taxRate ?? 0)
    const unit = typeof item.unit === 'string' ? item.unit : 'unit'
    if (!description || ![quantity, unitPrice, taxRate].every(Number.isFinite)) {
      throw new Error('Purchase order line items are invalid.')
    }
    return { description, quantity, unit, unitPrice, taxRate }
  })
  const subtotal = Number(po.subtotal)
  const taxTotal = Number(po.taxTotal)
  const total = Number(po.total)
  if (![subtotal, taxTotal, total].every(Number.isFinite) || Math.abs(roundMoney(subtotal + taxTotal) - roundMoney(total)) > 0.01) {
    throw new Error('Purchase order totals are invalid.')
  }

  const invoiceNumber = await generateInvoiceNumber(supplierOrganisationId, 'INV')
  await tx.invoice.create({
    data: {
      organisationId: supplierOrganisationId,
      sourcePurchaseOrderId: po.id,
      customerId: customer.id,
      invoiceNumber,
      status: 'DRAFT',
      currency: po.currency,
      subtotal,
      taxTotal,
      total,
      balanceDue: total,
      lineItems,
      notes: `Draft created from purchase order ${po.poNumber}. Review before issuing to the buyer.`,
    },
  })
  return true
}

// POST /api/purchase-orders/:id/deliveries — supplier prepares a delivery record
app.post('/api/purchase-orders/:id/deliveries', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const actor = await getMarketplaceOrganisationForRoles(user.id, ['SUPPLIER', 'BOTH'])
  if (!actor.organisationId) return res.status(actor.errorStatus ?? 409).json({ message: actor.errorMessage })

  const po = await prisma.purchaseOrder.findFirst({
    where: { id: String(req.params.id), supplierOrgId: actor.organisationId },
  })
  if (!po) return res.status(404).json({ message: 'Purchase order not found.' })
  if (po.status !== 'ACCEPTED' && po.status !== 'FULFILLED') {
    return res.status(409).json({ message: 'The purchase order must be acknowledged before delivery tracking can start.' })
  }

  const deliveryNotes = parseDeliveryText(req.body?.deliveryNotes, 'Delivery notes', 2000)
  const trackingRef = parseDeliveryText(req.body?.trackingRef, 'Tracking reference', 200)
  if (deliveryNotes.error || trackingRef.error) {
    return res.status(400).json({ message: deliveryNotes.error ?? trackingRef.error })
  }

  const existingDelivery = await prisma.pODelivery.findFirst({
    where: { purchaseOrderId: po.id, status: { in: ['PENDING', 'DISPATCHED', 'DELIVERED'] } },
  })
  if (existingDelivery) {
    return res.status(409).json({ message: 'Resolve the current delivery before adding another one.' })
  }

  await prisma.pODelivery.create({
    data: {
      purchaseOrderId: po.id,
      ...(deliveryNotes.value !== undefined ? { deliveryNotes: deliveryNotes.value } : {}),
      ...(trackingRef.value !== undefined ? { trackingRef: trackingRef.value } : {}),
    },
  })
  const purchaseOrder = await prisma.purchaseOrder.findUnique({
    where: { id: po.id },
    include: { deliveries: { orderBy: { createdAt: 'asc' }, include: { attachments: { orderBy: { createdAt: 'asc' } } } } },
  })
  if (!purchaseOrder) return res.status(404).json({ message: 'Purchase order not found.' })
  res.status(201).json({ purchaseOrder })
})

// POST /api/purchase-orders/:id/deliveries/:deliveryId/dispatch — supplier dispatches a delivery
app.post('/api/purchase-orders/:id/deliveries/:deliveryId/dispatch', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const actor = await getMarketplaceOrganisationForRoles(user.id, ['SUPPLIER', 'BOTH'])
  if (!actor.organisationId) return res.status(actor.errorStatus ?? 409).json({ message: actor.errorMessage })

  const po = await prisma.purchaseOrder.findFirst({
    where: { id: String(req.params.id), supplierOrgId: actor.organisationId },
  })
  if (!po) return res.status(404).json({ message: 'Purchase order not found.' })
  if (po.status !== 'ACCEPTED' && po.status !== 'FULFILLED') {
    return res.status(409).json({ message: 'The purchase order must be acknowledged before dispatch.' })
  }
  const delivery = await prisma.pODelivery.findFirst({
    where: { id: String(req.params.deliveryId), purchaseOrderId: po.id },
  })
  if (!delivery) return res.status(404).json({ message: 'Delivery record not found.' })
  if (delivery.status !== 'PENDING') {
    return res.status(409).json({ message: 'Only pending deliveries can be dispatched.' })
  }

  const deliveryNotes = parseDeliveryText(req.body?.deliveryNotes, 'Delivery notes', 2000)
  const trackingRef = parseDeliveryText(req.body?.trackingRef, 'Tracking reference', 200)
  if (deliveryNotes.error || trackingRef.error) {
    return res.status(400).json({ message: deliveryNotes.error ?? trackingRef.error })
  }

  const dispatched = await prisma.pODelivery.updateMany({
    where: { id: delivery.id, status: 'PENDING' },
    data: {
      status: 'DISPATCHED',
      dispatchedAt: new Date(),
      ...(deliveryNotes.value !== undefined ? { deliveryNotes: deliveryNotes.value } : {}),
      ...(trackingRef.value !== undefined ? { trackingRef: trackingRef.value } : {}),
    },
  })
  if (!dispatched.count) return res.status(409).json({ message: 'Only pending deliveries can be dispatched.' })
  const purchaseOrder = await prisma.purchaseOrder.findUnique({
    where: { id: po.id },
    include: { deliveries: { orderBy: { createdAt: 'asc' }, include: { attachments: { orderBy: { createdAt: 'asc' } } } } },
  })
  if (!purchaseOrder) return res.status(404).json({ message: 'Purchase order not found.' })
  res.json({ purchaseOrder })
})

// POST /api/purchase-orders/:id/deliveries/:deliveryId/confirm — buyer confirms receipt
app.post('/api/purchase-orders/:id/deliveries/:deliveryId/confirm', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const actor = await getMarketplaceOrganisationForRoles(user.id, ['BUYER', 'BOTH'])
  if (!actor.organisationId) return res.status(actor.errorStatus ?? 409).json({ message: actor.errorMessage })

  const po = await prisma.purchaseOrder.findFirst({
    where: { id: String(req.params.id), organisationId: actor.organisationId },
  })
  if (!po) return res.status(404).json({ message: 'Purchase order not found.' })
  if (po.status !== 'FULFILLED') return res.status(409).json({ message: 'The supplier must mark the purchase order fulfilled before receipt can be confirmed.' })
  const delivery = await prisma.pODelivery.findFirst({
    where: { id: String(req.params.deliveryId), purchaseOrderId: po.id },
  })
  if (!delivery) return res.status(404).json({ message: 'Delivery record not found.' })
  if (delivery.status !== 'DISPATCHED') {
    return res.status(409).json({ message: 'Only dispatched deliveries can be confirmed.' })
  }
  if (req.body?.status !== 'DELIVERED' && req.body?.status !== 'PARTIAL') {
    return res.status(400).json({ message: 'Delivery confirmation status must be DELIVERED or PARTIAL.' })
  }

  let result: { purchaseOrder: unknown; invoiceDraftCreated: boolean } | null
  try {
    result = await prisma.$transaction(async (tx) => {
    let invoiceDraftCreated = false
    if (req.body.status === 'DELIVERED') {
      const poUpdate = await tx.purchaseOrder.updateMany({
        where: { id: po.id, status: 'FULFILLED' },
        data: { status: 'ACKNOWLEDGED', receivedAt: new Date() },
      })
      if (!poUpdate.count) return null
    }

    const confirmation = await tx.pODelivery.updateMany({
      where: { id: delivery.id, status: 'DISPATCHED' },
      data: {
        status: req.body.status,
        deliveredAt: new Date(),
        confirmedBy: user.email,
        confirmedAt: new Date(),
      },
    })
    if (!confirmation.count) {
      if (req.body.status === 'DELIVERED') throw new Error('PURCHASE_ORDER_RECEIPT_CONFLICT')
      return null
    }

    if (req.body.status === 'DELIVERED') {
      invoiceDraftCreated = await createMarketplaceInvoiceDraft(tx, po, po.organisationId, po.supplierOrgId)
    }

    const purchaseOrder = await tx.purchaseOrder.findUnique({
      where: { id: po.id },
      include: {
        deliveries: { orderBy: { createdAt: 'asc' }, include: { attachments: { orderBy: { createdAt: 'asc' }, select: { id: true, originalFilename: true, mimeType: true, sizeBytes: true, uploaderName: true, createdAt: true } } } },
        disputes: { orderBy: { createdAt: 'desc' }, include: marketplaceDisputeInclude() },
      },
    })
    return purchaseOrder ? { purchaseOrder, invoiceDraftCreated } : null
    })
  } catch (error) {
    if (error instanceof Error && error.message === 'PURCHASE_ORDER_RECEIPT_CONFLICT') {
      return res.status(409).json({ message: 'The purchase order changed before receipt could be recorded.' })
    }
    throw error
  }
  if (!result) return res.status(409).json({ message: 'Only dispatched deliveries can be confirmed.' })
  res.json(result)
})

app.post('/api/purchase-orders/:id/deliveries/:deliveryId/attachments', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const actor = await getMarketplaceOrganisationForRoles(user.id, ['SUPPLIER', 'BOTH'])
  if (!actor.organisationId) return res.status(actor.errorStatus ?? 409).json({ message: actor.errorMessage })
  const po = await prisma.purchaseOrder.findFirst({ where: { id: String(req.params.id), supplierOrgId: actor.organisationId } })
  if (!po) return res.status(404).json({ message: 'Purchase order not found.' })
  if (po.status === 'CANCELLED' || po.status === 'ACKNOWLEDGED') {
    return res.status(409).json({ message: 'Delivery evidence can no longer be added to this purchase order.' })
  }
  const delivery = await prisma.pODelivery.findFirst({ where: { id: String(req.params.deliveryId), purchaseOrderId: po.id } })
  if (!delivery) return res.status(404).json({ message: 'Delivery record not found.' })
  if (delivery.status !== 'PENDING' && delivery.status !== 'DISPATCHED') {
    return res.status(409).json({ message: 'Evidence can only be added before the delivery is confirmed.' })
  }

  const parsed = parseMarketplaceAttachment(req.body)
  if ('error' in parsed) return res.status(parsed.status).json({ message: parsed.error })
  let storageKey: string | null = null
  try {
    storageKey = await saveMarketplaceAttachmentFile(parsed.value)
    const attachment = await prisma.pODeliveryAttachment.create({
      data: {
        deliveryId: delivery.id,
        storageKey,
        originalFilename: parsed.value.originalFilename,
        mimeType: parsed.value.mimeType,
        sizeBytes: parsed.value.buffer.length,
        uploadedBy: user.id,
        uploaderName: user.name,
      },
      select: { id: true, originalFilename: true, mimeType: true, sizeBytes: true, uploaderName: true, createdAt: true },
    })
    return res.status(201).json({ attachment })
  } catch {
    if (storageKey) await unlink(join(marketplacePrivateUploadsDir, storageKey)).catch(() => {})
    return res.status(500).json({ message: 'Could not save the delivery evidence.' })
  }
})

app.get('/api/purchase-orders/:id/deliveries/:deliveryId/attachments/:attachmentId', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = user.role === 'SUPERADMIN' ? null : await getOrganisationId(user.id)
  const po = await prisma.purchaseOrder.findFirst({
    where: {
      id: String(req.params.id),
      ...(organisationId ? { OR: [{ organisationId }, { supplierOrgId: organisationId }] } : {}),
    },
    select: { id: true },
  })
  if (!po || (user.role !== 'SUPERADMIN' && !organisationId)) return res.status(404).json({ message: 'Attachment not found.' })
  const attachment = await prisma.pODeliveryAttachment.findFirst({
    where: { id: String(req.params.attachmentId), deliveryId: String(req.params.deliveryId), delivery: { purchaseOrderId: po.id } },
  })
  if (!attachment) return res.status(404).json({ message: 'Attachment not found.' })
  return res.download(join(marketplacePrivateUploadsDir, attachment.storageKey), attachment.originalFilename, (error) => {
    if (error && !res.headersSent) res.status(404).json({ message: 'Attachment file is unavailable.' })
  })
})

const MARKETPLACE_DISPUTE_TYPES = ['DELIVERY_NOT_RECEIVED', 'ITEMS_INCORRECT', 'PARTIAL_DELIVERY', 'OTHER'] as const
const MARKETPLACE_DISPUTE_STATUSES = ['OPEN', 'UNDER_REVIEW', 'RESOLVED', 'ESCALATED'] as const

app.get('/api/purchase-orders/:id/disputes', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  if (user.role === 'SUPERADMIN') return res.status(403).json({ message: 'Use the superadmin dispute queue.' })
  const actor = await getMarketplaceOrganisationForRoles(user.id, ['BUYER', 'SUPPLIER', 'BOTH'])
  if (!actor.organisationId) return res.status(actor.errorStatus ?? 409).json({ message: actor.errorMessage })
  const po = await prisma.purchaseOrder.findFirst({
    where: { id: String(req.params.id), OR: [{ organisationId: actor.organisationId }, { supplierOrgId: actor.organisationId }] },
    select: { id: true },
  })
  if (!po) return res.status(404).json({ message: 'Purchase order not found.' })
  const disputes = await prisma.marketplaceDispute.findMany({
    where: { purchaseOrderId: po.id },
    orderBy: { createdAt: 'desc' },
    include: marketplaceDisputeInclude(),
  })
  res.json({ disputes })
})

app.post('/api/purchase-orders/:id/disputes', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const actor = await getMarketplaceOrganisationForRoles(user.id, ['BUYER', 'SUPPLIER', 'BOTH'])
  if (!actor.organisationId) return res.status(actor.errorStatus ?? 409).json({ message: actor.errorMessage })
  const po = await prisma.purchaseOrder.findFirst({
    where: { id: String(req.params.id), OR: [{ organisationId: actor.organisationId }, { supplierOrgId: actor.organisationId }] },
    select: { id: true, status: true },
  })
  if (!po) return res.status(404).json({ message: 'Purchase order not found.' })
  if (po.status === 'CANCELLED') return res.status(409).json({ message: 'A cancelled purchase order cannot be disputed.' })

  const type = String(req.body?.type ?? '').toUpperCase()
  const description = String(req.body?.description ?? '').trim()
  if (!(MARKETPLACE_DISPUTE_TYPES as readonly string[]).includes(type)) {
    return res.status(400).json({ message: 'Choose a valid dispute type.' })
  }
  if (description.length < 10 || description.length > 5000) {
    return res.status(400).json({ message: 'Describe the issue in 10 to 5,000 characters.' })
  }

  const dispute = await prisma.marketplaceDispute.create({
    data: {
      purchaseOrderId: po.id,
      raisedByOrganisationId: actor.organisationId,
      raisedByUserId: user.id,
      type,
      description,
    },
    include: marketplaceDisputeInclude(),
  })
  res.status(201).json({ dispute })
})

app.get('/api/marketplace/disputes/:id', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const isSuperadmin = user.role === 'SUPERADMIN'
  const organisationId = isSuperadmin ? null : await getOrganisationId(user.id)
  if (!isSuperadmin && !organisationId) return res.status(409).json({ message: 'No workspace found.' })
  const dispute = await prisma.marketplaceDispute.findFirst({
    where: {
      id: String(req.params.id),
      ...(organisationId ? { purchaseOrder: { OR: [{ organisationId }, { supplierOrgId: organisationId }] } } : {}),
    },
    include: marketplaceDisputeInclude(),
  })
  if (!dispute) return res.status(404).json({ message: 'Dispute not found.' })
  res.json({ dispute })
})

app.post('/api/marketplace/disputes/:id/messages', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const body = String(req.body?.body ?? '').trim()
  if (!body || body.length > 5000) return res.status(400).json({ message: 'Messages must be 1 to 5,000 characters.' })

  const isSuperadmin = user.role === 'SUPERADMIN'
  const actor = isSuperadmin ? null : await getMarketplaceOrganisationForRoles(user.id, ['BUYER', 'SUPPLIER', 'BOTH'])
  if (actor && !actor.organisationId) return res.status(actor.errorStatus ?? 409).json({ message: actor.errorMessage })
  const dispute = await prisma.marketplaceDispute.findFirst({
    where: {
      id: String(req.params.id),
      ...(actor?.organisationId ? { purchaseOrder: { OR: [{ organisationId: actor.organisationId }, { supplierOrgId: actor.organisationId }] } } : {}),
    },
    include: { purchaseOrder: { select: { organisationId: true, supplierOrgId: true } } },
  })
  if (!dispute) return res.status(404).json({ message: 'Dispute not found.' })
  if (dispute.status === 'RESOLVED') return res.status(409).json({ message: 'Resolved disputes cannot receive new messages.' })
  const authorRole = isSuperadmin
    ? 'SUPERADMIN'
    : actor?.organisationId === dispute.purchaseOrder.organisationId ? 'BUYER' : 'SUPPLIER'
  await prisma.$transaction(async (tx) => {
    await tx.marketplaceDisputeMessage.create({
      data: {
        disputeId: dispute.id,
        authorUserId: user.id,
        authorOrganisationId: actor?.organisationId ?? null,
        authorName: user.name,
        authorRole,
        body,
      },
    })
    if (isSuperadmin) {
      await writeSuperadminAudit(req, user, 'MARKETPLACE_DISPUTE_MESSAGE_POSTED', 'MARKETPLACE_DISPUTE', dispute.id, 'Posted a message in a marketplace dispute.', undefined, tx)
    }
  })
  const updated = await prisma.marketplaceDispute.findUnique({
    where: { id: dispute.id },
    include: marketplaceDisputeInclude(),
  })
  res.status(201).json({ dispute: updated })
})

app.post('/api/marketplace/disputes/:id/attachments', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const isSuperadmin = user.role === 'SUPERADMIN'
  const actor = isSuperadmin ? null : await getMarketplaceOrganisationForRoles(user.id, ['BUYER', 'SUPPLIER', 'BOTH'])
  if (actor && !actor.organisationId) return res.status(actor.errorStatus ?? 409).json({ message: actor.errorMessage })
  const dispute = await prisma.marketplaceDispute.findFirst({
    where: {
      id: String(req.params.id),
      ...(actor?.organisationId ? { purchaseOrder: { OR: [{ organisationId: actor.organisationId }, { supplierOrgId: actor.organisationId }] } } : {}),
    },
  })
  if (!dispute) return res.status(404).json({ message: 'Dispute not found.' })
  if (dispute.status === 'RESOLVED') return res.status(409).json({ message: 'Evidence cannot be added to a resolved dispute.' })
  const parsed = parseMarketplaceAttachment(req.body)
  if ('error' in parsed) return res.status(parsed.status).json({ message: parsed.error })
  let storageKey: string | null = null
  try {
    storageKey = await saveMarketplaceAttachmentFile(parsed.value)
    const attachment = await prisma.marketplaceDisputeAttachment.create({
      data: {
        disputeId: dispute.id,
        storageKey,
        originalFilename: parsed.value.originalFilename,
        mimeType: parsed.value.mimeType,
        sizeBytes: parsed.value.buffer.length,
        uploadedBy: user.id,
        uploaderName: user.name,
      },
      select: { id: true, originalFilename: true, mimeType: true, sizeBytes: true, uploaderName: true, createdAt: true },
    })
    return res.status(201).json({ attachment })
  } catch {
    if (storageKey) await unlink(join(marketplacePrivateUploadsDir, storageKey)).catch(() => {})
    return res.status(500).json({ message: 'Could not save the dispute evidence.' })
  }
})

app.get('/api/marketplace/disputes/:id/attachments/:attachmentId', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const isSuperadmin = user.role === 'SUPERADMIN'
  const organisationId = isSuperadmin ? null : await getOrganisationId(user.id)
  if (!isSuperadmin && !organisationId) return res.status(409).json({ message: 'No workspace found.' })
  const attachment = await prisma.marketplaceDisputeAttachment.findFirst({
    where: {
      id: String(req.params.attachmentId),
      disputeId: String(req.params.id),
      ...(organisationId ? { dispute: { purchaseOrder: { OR: [{ organisationId }, { supplierOrgId: organisationId }] } } } : {}),
    },
  })
  if (!attachment) return res.status(404).json({ message: 'Attachment not found.' })
  return res.download(join(marketplacePrivateUploadsDir, attachment.storageKey), attachment.originalFilename, (error) => {
    if (error && !res.headersSent) res.status(404).json({ message: 'Attachment file is unavailable.' })
  })
})

app.get('/api/superadmin/marketplace/disputes', requireSuperadmin, async (req, res) => {
  const status = req.query.status ? String(req.query.status).toUpperCase() : undefined
  if (status && !(MARKETPLACE_DISPUTE_STATUSES as readonly string[]).includes(status)) {
    return res.status(400).json({ message: 'Invalid dispute status filter.' })
  }
  const pageValue = Number(req.query.page ?? 1)
  const limitValue = Number(req.query.limit ?? 25)
  if (!Number.isInteger(pageValue) || pageValue < 1 || !Number.isInteger(limitValue) || limitValue < 1) {
    return res.status(400).json({ message: 'Page and limit must be positive integers.' })
  }
  const page = pageValue
  const limit = Math.min(limitValue, 100)
  const where = status ? { status } : {}
  const [disputes, totalCount] = await Promise.all([
    prisma.marketplaceDispute.findMany({
      where,
      orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
      include: marketplaceDisputeInclude(),
    }),
    prisma.marketplaceDispute.count({ where }),
  ])
  res.json({ disputes, totalCount, hasMore: page * limit < totalCount })
})

app.post('/api/superadmin/marketplace/disputes/:id/status', requireSuperadmin, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const status = String(req.body?.status ?? '').toUpperCase()
  if (!(MARKETPLACE_DISPUTE_STATUSES as readonly string[]).includes(status)) {
    return res.status(400).json({ message: 'Choose a valid dispute status.' })
  }
  const existing = await prisma.marketplaceDispute.findUnique({ where: { id: String(req.params.id) } })
  if (!existing) return res.status(404).json({ message: 'Dispute not found.' })
  if (!isMarketplaceDisputeStatusTransitionAllowed(existing.status, status)) {
    return res.status(409).json({ message: `A dispute cannot move from ${existing.status} to ${status}.` })
  }
  const dispute = await prisma.$transaction(async (tx) => {
    const changed = await tx.marketplaceDispute.updateMany({
      where: { id: existing.id, status: existing.status },
      data: { status, resolvedAt: status === 'RESOLVED' ? new Date() : null },
    })
    if (!changed.count) return null
    const updated = await tx.marketplaceDispute.findUnique({ where: { id: existing.id } })
    if (!updated) return null
    await tx.marketplaceDisputeMessage.create({
      data: {
        disputeId: updated.id,
        authorUserId: user.id,
        authorName: user.name,
        authorRole: 'SUPERADMIN',
        body: `Status changed to ${status.replaceAll('_', ' ').toLowerCase()}.`,
      },
    })
    await writeSuperadminAudit(req, user, 'MARKETPLACE_DISPUTE_STATUS_UPDATED', 'MARKETPLACE_DISPUTE', updated.id, `Changed marketplace dispute status to ${status}.`, { status }, tx)
    return tx.marketplaceDispute.findUnique({
      where: { id: updated.id },
      include: marketplaceDisputeInclude(),
    })
  })
  if (!dispute) return res.status(409).json({ message: 'The dispute changed before its status could be updated.' })
  res.json({ dispute })
})

// ---- Superadmin RFQ & request oversight ----
// Request forms (bookshop lists, scope jobs) and marketplace RFQs live in different
// tables; super-admins get one place to see and move all of them. Scoped actions
// mirror what each workspace can already do, with every change written to the
// super-admin audit log.
const REQUEST_OVERSIGHT_STATUSES = ['NEW', 'REVIEWING', 'QUOTED', 'CLOSED'] as const

app.get('/api/superadmin/marketplace/rfqs', requireSuperadmin, async (req, res) => {
  const status = req.query.status === undefined || req.query.status === '' ? undefined : String(req.query.status).toUpperCase()
  if (status && status !== 'ALL' && !rfqStatuses.includes(status)) {
    return res.status(400).json({ message: 'Invalid RFQ status filter.' })
  }
  const archivedOnly = req.query.archived === 'true'
  const pageValue = Number(req.query.page ?? 1)
  const limitValue = Number(req.query.limit ?? 25)
  if (!Number.isInteger(pageValue) || pageValue < 1 || !Number.isInteger(limitValue) || limitValue < 1) {
    return res.status(400).json({ message: 'Page and limit must be positive integers.' })
  }
  const page = pageValue
  const limit = Math.min(limitValue, 100)
  const where = {
    archivedAt: archivedOnly ? { not: null } : null,
    ...(status && status !== 'ALL' ? { status } : {}),
  }
  const [rows, totalCount, grouped, archivedCount] = await Promise.all([
    prisma.rFQ.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
      include: {
        organisation: { select: { id: true, name: true, subdomain: true } },
        guestRequest: { select: { id: true, name: true, email: true, phone: true, source: true } },
        _count: { select: { lineItems: true, invitations: true, proposals: true } },
      },
    }),
    prisma.rFQ.count({ where }),
    prisma.rFQ.groupBy({ by: ['status'], where: { archivedAt: null }, _count: { _all: true } }),
    prisma.rFQ.count({ where: { archivedAt: { not: null } } }),
  ])
  const counts: Record<string, number> = {}
  for (const item of grouped) counts[item.status] = item._count._all
  counts.ARCHIVED = archivedCount
  const rfqs = rows.map(({ _count, ...rfq }) => ({
    ...rfq,
    lineItemCount: _count.lineItems,
    invitationCount: _count.invitations,
    proposalCount: _count.proposals,
  }))
  res.json({ rfqs, totalCount, counts, page, limit, hasMore: page * limit < totalCount })
})

app.get('/api/superadmin/marketplace/rfqs/:id', requireSuperadmin, async (req, res) => {
  const rfq = await prisma.rFQ.findUnique({
    where: { id: String(req.params.id) },
    include: {
      organisation: { select: { id: true, name: true, subdomain: true } },
      guestRequest: { select: { id: true, name: true, email: true, phone: true, source: true } },
      lineItems: { orderBy: { sortPosition: 'asc' } },
      invitations: {
        orderBy: { createdAt: 'desc' },
        include: {
          supplierOrganisation: { select: { id: true, name: true } },
          proposal: { select: { id: true, status: true, total: true, currency: true, submittedAt: true } },
        },
      },
      _count: { select: { lineItems: true, invitations: true, proposals: true } },
    },
  })
  if (!rfq) return res.status(404).json({ message: 'RFQ not found.' })
  const { _count, invitations, ...record } = rfq
  res.json({
    rfq: {
      ...record,
      invitations: invitations.map((invitation) => ({
        ...invitation,
        supplierName: invitation.supplierOrganisation?.name ?? null,
      })),
      lineItemCount: _count.lineItems,
      invitationCount: _count.invitations,
      proposalCount: _count.proposals,
    },
  })
})

app.post('/api/superadmin/marketplace/rfqs/:id/status', requireSuperadmin, async (req, res) => {
  const actor = getRequestUser(req)
  if (!actor) return res.status(401).json({ message: 'Unauthorized' })
  const id = String(req.params.id)
  const status = String(req.body?.status ?? '').toUpperCase()
  if (status !== 'OPEN' && status !== 'CLOSED') {
    return res.status(400).json({ message: 'Choose OPEN (publish or reopen) or CLOSED.' })
  }
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "RFQ" WHERE "id" = ${id} FOR UPDATE`
    const existing = await tx.rFQ.findUnique({
      where: { id },
      select: {
        id: true, status: true, title: true, category: true, organisationId: true,
        organisation: { select: { name: true } },
        lineItems: { select: { id: true } },
        requisitions: { select: { id: true, budgetId: true, estimatedAmount: true, budget: { select: { id: true, spentAmount: true } } } },
      },
    })
    if (!existing) return { error: { status: 404, message: 'RFQ not found.' } as const }
    if (status === 'OPEN') {
      if (existing.status === 'OPEN') return { error: { status: 409, message: 'This RFQ is already open.' } as const }
      if (existing.status === 'AWARDED') return { error: { status: 409, message: 'An awarded RFQ cannot be reopened.' } as const }
      if (existing.status === 'DRAFT' && (!existing.title.trim() || !existing.category.trim() || existing.lineItems.length < 1)) {
        return { error: { status: 400, message: 'Add a title, category, and at least one line item before publishing.' } as const }
      }
      const updated = await tx.rFQ.updateMany({
        where: { id, status: { in: existing.status === 'DRAFT' ? ['DRAFT'] : ['CLOSED', 'EXPIRED'] } },
        data: { status: 'OPEN', updatedAt: new Date() },
      })
      if (!updated.count) return { error: { status: 409, message: 'This RFQ can no longer be opened.' } as const }
    } else {
      if (existing.status !== 'OPEN') return { error: { status: 409, message: 'Only open RFQs can be closed.' } as const }
      const proposalCount = await tx.marketplaceProposal.count({ where: { rfqId: id, status: { not: 'WITHDRAWN' } } })
      const updated = await tx.rFQ.updateMany({ where: { id, status: 'OPEN' }, data: { status: 'CLOSED' } })
      if (!updated.count) return { error: { status: 409, message: 'This RFQ is no longer open.' } as const }
      if (existing.category.toLowerCase() === 'procurement') {
        for (const requisition of existing.requisitions) {
          if (!requisition.budgetId || !requisition.budget || !requisition.estimatedAmount) continue
          const priorRefund = await tx.procurementBudgetTransaction.findFirst({ where: { rfqId: id, requisitionId: requisition.id, type: 'REFUND' }, select: { id: true } })
          if (priorRefund) continue
          const amount = Number(requisition.estimatedAmount)
          const currentBudget = await tx.procurementBudget.findUnique({ where: { id: requisition.budget.id }, select: { spentAmount: true } })
          if (!currentBudget) continue
          await tx.procurementBudget.update({ where: { id: requisition.budget.id }, data: { spentAmount: Math.max(0, roundMoney(Number(currentBudget.spentAmount) - amount)), status: 'ACTIVE' } })
          await tx.procurementBudgetTransaction.create({ data: { budgetId: requisition.budget.id, requisitionId: requisition.id, rfqId: id, type: 'REFUND', amount, description: `Budget refunded for cancelled procurement RFQ ${id}.` } })
        }
      }
      if (proposalCount === 0) {
        const accepted = await tx.rFQInvitation.findMany({ where: { rfqId: id, status: 'ACCEPTED' }, select: { id: true, supplierOrgId: true } })
        for (const invitation of accepted) {
          const [deduction, refund] = await Promise.all([
            tx.leadCreditTransaction.findFirst({ where: { invitationId: invitation.id, type: 'DEDUCTION' } }),
            tx.leadCreditTransaction.findFirst({ where: { invitationId: invitation.id, type: 'REFUND' } }),
          ])
          if (!deduction || refund) continue
          const credit = await tx.leadCredit.upsert({
            where: { organisationId: invitation.supplierOrgId },
            create: { organisationId: invitation.supplierOrgId, balance: 1 },
            update: { balance: { increment: 1 } },
          })
          await tx.leadCreditTransaction.create({
            data: {
              organisationId: invitation.supplierOrgId,
              leadCreditId: credit.id,
              type: 'REFUND',
              amount: 1,
              invitationId: invitation.id,
              rfqId: id,
              description: 'Lead credit refunded because the RFQ was closed before receiving proposals.',
            },
          })
        }
      }
    }
    const actionLabel = status === 'OPEN' ? (existing.status === 'DRAFT' ? 'Published' : 'Reopened') : 'Closed'
    await writeSuperadminAudit(
      req, actor, 'MARKETPLACE_RFQ_STATUS_UPDATED', 'RFQ', id,
      `${actionLabel} RFQ "${existing.title}" for ${existing.organisation?.name ?? existing.organisationId}.`,
      { from: existing.status, to: status }, tx,
    )
    const rfq = await tx.rFQ.findUnique({
      where: { id },
      include: {
        organisation: { select: { id: true, name: true, subdomain: true } },
        _count: { select: { lineItems: true, invitations: true, proposals: true } },
      },
    })
    return { rfq }
  })
  if ('error' in result && result.error) {
    const { status: errorStatus, ...body } = result.error
    return res.status(errorStatus).json(body)
  }
  if (!result.rfq) return res.status(404).json({ message: 'RFQ not found.' })
  const { _count, ...record } = result.rfq
  res.json({ rfq: { ...record, lineItemCount: _count.lineItems, invitationCount: _count.invitations, proposalCount: _count.proposals } })
})

const setSuperadminRfqArchived = async (req: Request, res: Response, archived: boolean) => {
  const actor = getRequestUser(req)
  if (!actor) return res.status(401).json({ message: 'Unauthorized' })
  const id = String(req.params.id)
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "RFQ" WHERE "id" = ${id} FOR UPDATE`
    const existing = await tx.rFQ.findUnique({
      where: { id },
      select: {
        id: true, status: true, title: true, organisationId: true, archivedAt: true,
        organisation: { select: { name: true } },
      },
    })
    if (!existing) return { error: { status: 404, message: 'RFQ not found.' } as const }
    if (archived === Boolean(existing.archivedAt)) {
      return { error: { status: 409, message: archived ? 'This RFQ is already archived.' : 'This RFQ is not archived.' } as const }
    }
    const updated = await tx.rFQ.updateMany({
      where: { id, archivedAt: existing.archivedAt },
      data: { archivedAt: archived ? new Date() : null },
    })
    if (!updated.count) return { error: { status: 409, message: 'This RFQ changed before its archive state could be updated.' } as const }
    const action = archived ? 'MARKETPLACE_RFQ_ARCHIVED' : 'MARKETPLACE_RFQ_RESTORED'
    const actionLabel = archived ? 'Archived' : 'Restored'
    await writeSuperadminAudit(
      req, actor, action, 'RFQ', id,
      `${actionLabel} RFQ "${existing.title}" for ${existing.organisation?.name ?? existing.organisationId}.`,
      { status: existing.status }, tx,
    )
    const rfq = await tx.rFQ.findUnique({ where: { id }, select: { id: true, archivedAt: true } })
    return { rfq }
  })
  if ('error' in result && result.error) {
    const { status: errorStatus, ...body } = result.error
    return res.status(errorStatus).json(body)
  }
  if (!result.rfq) return res.status(404).json({ message: 'RFQ not found.' })
  res.json({ rfq: result.rfq })
}

app.post('/api/superadmin/marketplace/rfqs/:id/archive', requireSuperadmin, (req, res) => setSuperadminRfqArchived(req, res, true))
app.post('/api/superadmin/marketplace/rfqs/:id/restore', requireSuperadmin, (req, res) => setSuperadminRfqArchived(req, res, false))

app.delete('/api/superadmin/marketplace/rfqs/:id', requireSuperadmin, async (req, res) => {
  const actor = getRequestUser(req)
  if (!actor) return res.status(401).json({ message: 'Unauthorized' })
  const id = String(req.params.id)
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "RFQ" WHERE "id" = ${id} FOR UPDATE`
    const existing = await tx.rFQ.findUnique({
      where: { id },
      select: {
        id: true, status: true, title: true, organisationId: true,
        organisation: { select: { name: true } },
        _count: { select: { purchaseOrders: true } },
      },
    })
    if (!existing) return { error: { status: 404, message: 'RFQ not found.' } as const }
    if (existing._count.purchaseOrders > 0) {
      return { error: { status: 409, message: 'This RFQ has linked purchase orders and cannot be deleted.' } as const }
    }
    await tx.rFQ.delete({ where: { id } })
    await writeSuperadminAudit(
      req, actor, 'MARKETPLACE_RFQ_DELETED', 'RFQ', id,
      `Deleted RFQ "${existing.title}" for ${existing.organisation?.name ?? existing.organisationId}.`,
      { status: existing.status }, tx,
    )
    return { ok: true }
  })
  if ('error' in result && result.error) {
    const { status: errorStatus, ...body } = result.error
    return res.status(errorStatus).json(body)
  }
  res.json({ ok: true })
})

// Request-form enquiries (bookshop lists + any scope) across every workspace.
app.get('/api/superadmin/requests', requireSuperadmin, async (req, res) => {
  const kind = req.query.kind === undefined || req.query.kind === '' ? undefined : String(req.query.kind).toUpperCase()
  const status = req.query.status === undefined || req.query.status === '' ? undefined : String(req.query.status).toUpperCase()
  if (kind && kind !== 'ALL' && !['BOOKSHOP', 'SCOPE'].includes(kind)) return res.status(400).json({ message: 'Invalid request kind filter.' })
  if (status && status !== 'ALL' && !(REQUEST_OVERSIGHT_STATUSES as readonly string[]).includes(status)) {
    return res.status(400).json({ message: 'Invalid request status filter.' })
  }
  const pageValue = Number(req.query.page ?? 1)
  const limitValue = Number(req.query.limit ?? 25)
  if (!Number.isInteger(pageValue) || pageValue < 1 || !Number.isInteger(limitValue) || limitValue < 1) {
    return res.status(400).json({ message: 'Page and limit must be positive integers.' })
  }
  const page = pageValue
  const limit = Math.min(limitValue, 100)
  const statusWhere = status && status !== 'ALL' ? { status } : {}
  const wantBookshop = !kind || kind === 'ALL' || kind === 'BOOKSHOP'
  const wantScope = !kind || kind === 'ALL' || kind === 'SCOPE'
  const fetchLimit = Math.min(500, page * limit + limit)
  const [bookshopRows, scopeRows, bookshopCount, scopeCount] = await Promise.all([
    wantBookshop ? prisma.bookshopEnquiry.findMany({ where: statusWhere, orderBy: { createdAt: 'desc' }, take: fetchLimit }) : Promise.resolve([]),
    wantScope ? prisma.scopeEnquiry.findMany({ where: statusWhere, orderBy: { createdAt: 'desc' }, take: fetchLimit }) : Promise.resolve([]),
    wantBookshop ? prisma.bookshopEnquiry.count({ where: statusWhere }) : Promise.resolve(0),
    wantScope ? prisma.scopeEnquiry.count({ where: statusWhere }) : Promise.resolve(0),
  ])
  const organisationIds = [...new Set([...bookshopRows.map((row) => row.bookshopOrgId), ...scopeRows.map((row) => row.organisationId)])]
  const organisations = organisationIds.length
    ? await prisma.organisation.findMany({ where: { id: { in: organisationIds } }, select: { id: true, name: true, subdomain: true } })
    : []
  const organisationById = new Map(organisations.map((organisation) => [organisation.id, organisation]))
  const requests = [
    ...bookshopRows.map((row) => ({
      id: row.id,
      kind: 'BOOKSHOP' as const,
      scope: 'bookshop',
      reference: row.reference,
      requester: row.parentName,
      phone: row.phone,
      detail: row.instructions,
      location: row.location,
      context: [row.schoolName, row.grade].filter(Boolean).join(' · ') || null,
      status: row.status,
      source: row.source,
      hasAttachment: Boolean(row.attachmentUrl),
      createdAt: row.createdAt,
      organisationId: row.bookshopOrgId,
      organisationName: organisationById.get(row.bookshopOrgId)?.name ?? null,
      organisationSubdomain: organisationById.get(row.bookshopOrgId)?.subdomain ?? null,
    })),
    ...scopeRows.map((row) => ({
      id: row.id,
      kind: 'SCOPE' as const,
      scope: row.scope,
      reference: row.reference,
      requester: row.contactName,
      phone: row.phone,
      detail: row.detail,
      location: row.location,
      context: [row.eventDate, row.extra].filter(Boolean).join(' · ') || null,
      status: row.status,
      source: row.source,
      hasAttachment: Boolean(row.attachmentUrl),
      createdAt: row.createdAt,
      organisationId: row.organisationId,
      organisationName: organisationById.get(row.organisationId)?.name ?? null,
      organisationSubdomain: organisationById.get(row.organisationId)?.subdomain ?? null,
    })),
  ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
  const totalCount = bookshopCount + scopeCount
  const paged = requests.slice((page - 1) * limit, page * limit)
  res.json({ requests: paged, totalCount, page, limit, hasMore: page * limit < totalCount })
})

app.post('/api/superadmin/requests/:kind/:id/status', requireSuperadmin, async (req, res) => {
  const actor = getRequestUser(req)
  if (!actor) return res.status(401).json({ message: 'Unauthorized' })
  const kind = String(req.params.kind ?? '').toUpperCase()
  const id = String(req.params.id ?? '')
  const status = String(req.body?.status ?? '').toUpperCase()
  if (!['BOOKSHOP', 'SCOPE'].includes(kind)) return res.status(400).json({ message: 'Unknown request kind.' })
  if (!(REQUEST_OVERSIGHT_STATUSES as readonly string[]).includes(status)) return res.status(400).json({ message: 'Choose a valid request status.' })
  if (kind === 'BOOKSHOP') {
    const existing = await prisma.bookshopEnquiry.findUnique({ where: { id } })
    if (!existing) return res.status(404).json({ message: 'Request not found.' })
    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.bookshopEnquiry.update({ where: { id }, data: { status } })
      await writeSuperadminAudit(req, actor, 'REQUEST_STATUS_UPDATED', 'BOOKSHOP_ENQUIRY', id, `Changed bookshop request ${existing.reference} status to ${status}.`, { kind, from: existing.status, to: status, organisationId: existing.bookshopOrgId }, tx)
      return row
    })
    return res.json({ request: { id: updated.id, kind, status: updated.status } })
  }
  const existing = await prisma.scopeEnquiry.findUnique({ where: { id } })
  if (!existing) return res.status(404).json({ message: 'Request not found.' })
  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.scopeEnquiry.update({ where: { id }, data: { status } })
    await writeSuperadminAudit(req, actor, 'REQUEST_STATUS_UPDATED', 'SCOPE_ENQUIRY', id, `Changed ${existing.scope} request ${existing.reference} status to ${status}.`, { kind, from: existing.status, to: status, organisationId: existing.organisationId }, tx)
    return row
  })
  return res.json({ request: { id: updated.id, kind, status: updated.status } })
})

// POST /api/purchase-orders/:id/acknowledge — supplier acknowledges a PO
app.post('/api/purchase-orders/:id/acknowledge', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const actor = await getMarketplaceOrganisationForRoles(user.id, ['SUPPLIER', 'BOTH'])
  if (!actor.organisationId) return res.status(actor.errorStatus ?? 409).json({ message: actor.errorMessage })

  const po = await prisma.purchaseOrder.findFirst({ where: { id: String(req.params.id), supplierOrgId: actor.organisationId } })
  if (!po) return res.status(404).json({ message: 'Purchase order not found.' })
  if (po.status !== 'ISSUED') return res.status(409).json({ message: 'Only issued purchase orders can be accepted.' })

  const purchaseOrder = await prisma.purchaseOrder.update({
    where: { id: po.id },
    data: { status: 'ACCEPTED', acknowledgedAt: new Date() },
  })
  res.json({ purchaseOrder })
})

// POST /api/purchase-orders/:id/fulfil — supplier marks a PO as fulfilled
app.post('/api/purchase-orders/:id/fulfil', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const actor = await getMarketplaceOrganisationForRoles(user.id, ['SUPPLIER', 'BOTH'])
  if (!actor.organisationId) return res.status(actor.errorStatus ?? 409).json({ message: actor.errorMessage })

  const po = await prisma.purchaseOrder.findFirst({ where: { id: String(req.params.id), supplierOrgId: actor.organisationId } })
  if (!po) return res.status(404).json({ message: 'Purchase order not found.' })
  if (po.status !== 'ACCEPTED') return res.status(409).json({ message: 'Only accepted purchase orders can be fulfilled.' })

  const purchaseOrder = await prisma.purchaseOrder.update({
    where: { id: po.id },
    data: { status: 'FULFILLED', fulfilledAt: new Date() },
  })
  res.json({ purchaseOrder })
})

// POST /api/purchase-orders/:id/cancel — buyer cancels a PO
app.post('/api/purchase-orders/:id/cancel', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const actor = await getMarketplaceOrganisationForRoles(user.id, ['BUYER', 'BOTH'])
  if (!actor.organisationId) return res.status(actor.errorStatus ?? 409).json({ message: actor.errorMessage })

  const po = await prisma.purchaseOrder.findFirst({ where: { id: String(req.params.id), organisationId: actor.organisationId } })
  if (!po) return res.status(404).json({ message: 'Purchase order not found.' })
  if (po.status !== 'ISSUED' && po.status !== 'ACCEPTED') {
    return res.status(409).json({ message: 'Only issued or accepted purchase orders can be cancelled.' })
  }

  const purchaseOrder = await prisma.purchaseOrder.update({
    where: { id: po.id },
    data: { status: 'CANCELLED', cancelledAt: new Date() },
  })
  res.json({ purchaseOrder })
})

// ---- Superadmin routes ----
app.get('/api/superadmin/marketplace/profiles', requireSuperadmin, async (req, res) => {
  const status = req.query.status === undefined ? undefined : String(req.query.status)
  const role = req.query.role === undefined ? undefined : String(req.query.role)
  const allowedStatuses = ['UNVERIFIED', 'VERIFIED', 'REJECTED', 'SUSPENDED']
  const allowedRoles = ['BUYER', 'SUPPLIER', 'BOTH']
  if (status && !allowedStatuses.includes(status)) return res.status(400).json({ message: 'Invalid marketplace verification status.' })
  if (role && !allowedRoles.includes(role)) return res.status(400).json({ message: 'Invalid marketplace role.' })
  const pageValue = Number(req.query.page ?? 1)
  const limitValue = Number(req.query.limit ?? 25)
  if (!Number.isInteger(pageValue) || pageValue < 1 || !Number.isInteger(limitValue) || limitValue < 1) {
    return res.status(400).json({ message: 'Page and limit must be positive integers.' })
  }
  const page = pageValue
  const limit = Math.min(limitValue, 100)
  const where = {
    ...(status ? { verificationStatus: status } : {}),
    ...(role ? { role } : {}),
  }
  const [profiles, totalCount] = await prisma.$transaction([
    prisma.marketplaceProfile.findMany({
      where,
      include: { organisation: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.marketplaceProfile.count({ where }),
  ])
  res.json({ profiles, totalCount, page, limit, hasMore: page * limit < totalCount })
})

app.post('/api/superadmin/marketplace/profiles/:id/verify', requireSuperadmin, async (req, res) => {
  const actor = getRequestUser(req)
  if (!actor) return res.status(401).json({ message: 'Unauthorized' })
  const id = String(req.params.id)
  const existing = await prisma.marketplaceProfile.findUnique({ where: { id }, select: { id: true, displayName: true, organisation: { select: { name: true } } } })
  if (!existing) return res.status(404).json({ message: 'Marketplace profile not found.' })
  const now = new Date()
  const profile = await prisma.$transaction(async (transaction) => {
    const updated = await transaction.marketplaceProfile.update({
      where: { id },
      data: { verificationStatus: 'VERIFIED', verifiedAt: now, verifiedBy: actor.email, rejectedAt: null, rejectionReason: null, pilotCohort: true },
    })
    await writeSuperadminAudit(req, actor, 'MARKETPLACE_PROFILE_VERIFIED', 'MARKETPLACE_PROFILE', id, `Verified marketplace profile for ${existing.organisation.name ?? existing.displayName ?? id}.`, undefined, transaction)
    return updated
  })
  res.json({ profile })
})

app.post('/api/superadmin/marketplace/profiles/:id/reject', requireSuperadmin, async (req, res) => {
  const actor = getRequestUser(req)
  if (!actor) return res.status(401).json({ message: 'Unauthorized' })
  const id = String(req.params.id)
  const reason = String(req.body?.reason ?? '').trim()
  if (reason.length < 5 || reason.length > 500) return res.status(400).json({ message: 'Provide a rejection reason between 5 and 500 characters.' })
  const existing = await prisma.marketplaceProfile.findUnique({ where: { id }, select: { id: true, displayName: true, organisation: { select: { name: true } } } })
  if (!existing) return res.status(404).json({ message: 'Marketplace profile not found.' })
  const profile = await prisma.$transaction(async (transaction) => {
    const updated = await transaction.marketplaceProfile.update({
      where: { id },
      data: { verificationStatus: 'REJECTED', rejectedAt: new Date(), rejectionReason: reason, verifiedAt: null, verifiedBy: null, pilotCohort: false },
    })
    await writeSuperadminAudit(req, actor, 'MARKETPLACE_PROFILE_REJECTED', 'MARKETPLACE_PROFILE', id, `Rejected marketplace profile for ${existing.organisation.name ?? existing.displayName ?? id}.`, { reason }, transaction)
    return updated
  })
  res.json({ profile })
})

app.get('/api/superadmin/marketplace/supplier-subscriptions', requireSuperadmin, async (req, res) => {
  const page = Math.max(1, Number(req.query.page ?? 1))
  const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 25)))
  if (!Number.isInteger(page) || !Number.isInteger(limit)) return res.status(400).json({ message: 'Page and limit must be positive integers.' })
  const [subscriptions, totalCount] = await prisma.$transaction([
    prisma.supplierSubscription.findMany({
      include: { organisation: { select: { id: true, name: true } } },
      orderBy: { updatedAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.supplierSubscription.count(),
  ])
  res.json({ subscriptions, totalCount, page, limit, hasMore: page * limit < totalCount })
})

app.put('/api/superadmin/marketplace/supplier-subscriptions/:id', requireSuperadmin, async (req, res) => {
  const actor = getRequestUser(req)
  if (!actor) return res.status(401).json({ message: 'Unauthorized' })
  const id = String(req.params.id)
  const plan = String(req.body?.plan ?? '').toUpperCase()
  const status = String(req.body?.status ?? '').toUpperCase()
  if (!(SUPPLIER_PLAN_NAMES as readonly string[]).includes(plan)) return res.status(400).json({ message: 'Choose FREE, PRO, or ENTERPRISE.' })
  if (!['ACTIVE', 'SUSPENDED', 'CANCELLED', 'TRIALING'].includes(status)) return res.status(400).json({ message: 'Choose a valid supplier subscription status.' })
  const existing = await prisma.supplierSubscription.findUnique({ where: { id } })
  if (!existing) return res.status(404).json({ message: 'Supplier subscription not found.' })
  const subscription = await prisma.$transaction(async (tx) => {
    const updated = await tx.supplierSubscription.update({ where: { id }, data: { plan, status } })
    await writeSuperadminAudit(req, actor, 'SUPPLIER_SUBSCRIPTION_UPDATED', 'SUPPLIER_SUBSCRIPTION', id, `Changed supplier plan to ${plan} (${status}).`, { plan, status }, tx)
    return updated
  })
  res.json({ subscription })
})

app.post('/api/superadmin/marketplace/supplier-subscriptions/:orgId/create', requireSuperadmin, async (req, res) => {
  const actor = getRequestUser(req)
  if (!actor) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = String(req.params.orgId)
  const plan = String(req.body?.plan ?? '').toUpperCase()
  if (!(SUPPLIER_PLAN_NAMES as readonly string[]).includes(plan)) return res.status(400).json({ message: 'Choose FREE, PRO, or ENTERPRISE.' })
  const organisation = await prisma.organisation.findUnique({ where: { id: organisationId }, select: { id: true, name: true } })
  if (!organisation) return res.status(404).json({ message: 'Workspace not found.' })
  const profile = await prisma.marketplaceProfile.findUnique({ where: { organisationId }, select: { role: true } })
  if (!profile || !['SUPPLIER', 'BOTH'].includes(profile.role)) return res.status(409).json({ message: 'This workspace does not have a supplier marketplace profile.' })
  const subscription = await prisma.$transaction(async (tx) => {
    const saved = await tx.supplierSubscription.upsert({
      where: { organisationId },
      create: { organisationId, plan, status: 'ACTIVE', invitationsMonthStart: startOfMonthEAT() },
      update: { plan, status: 'ACTIVE', currentPeriodStart: new Date(), currentPeriodEnd: plan === 'PRO' ? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) : null },
    })
    await writeSuperadminAudit(req, actor, 'SUPPLIER_SUBSCRIPTION_CREATED', 'SUPPLIER_SUBSCRIPTION', saved.id, `Set ${organisation.name ?? organisationId} to the ${plan} supplier plan.`, { plan, organisationId }, tx)
    return saved
  })
  res.status(201).json({ subscription })
})

app.get('/api/superadmin/marketplace/credits', requireSuperadmin, async (req, res) => {
  const page = Math.max(1, Number(req.query.page ?? 1))
  const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 25)))
  if (!Number.isInteger(page) || !Number.isInteger(limit)) return res.status(400).json({ message: 'Page and limit must be positive integers.' })
  const [balances, totalCount] = await prisma.$transaction([
    prisma.leadCredit.findMany({
      include: { organisation: { select: { id: true, name: true } } },
      orderBy: { updatedAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.leadCredit.count(),
  ])
  res.json({ balances, totalCount, page, limit, hasMore: page * limit < totalCount })
})

app.post('/api/superadmin/marketplace/credits/:orgId/adjust', requireSuperadmin, async (req, res) => {
  const actor = getRequestUser(req)
  if (!actor) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = String(req.params.orgId)
  const amount = Number(req.body?.amount)
  const reason = String(req.body?.reason ?? '').trim().slice(0, 500)
  if (!Number.isInteger(amount) || amount === 0 || Math.abs(amount) > 100_000) return res.status(400).json({ message: 'Enter a non-zero whole-number credit adjustment.' })
  if (reason.length < 5) return res.status(400).json({ message: 'Provide a reason of at least five characters.' })
  const result = await prisma.$transaction(async (tx) => {
    const organisation = await tx.organisation.findUnique({ where: { id: organisationId }, select: { id: true, name: true } })
    if (!organisation) return { error: { status: 404, message: 'Workspace not found.' } as const }
    await tx.$queryRaw`SELECT "id" FROM "Organisation" WHERE "id" = ${organisationId} FOR UPDATE`
    const credit = await tx.leadCredit.findUnique({ where: { organisationId } })
    const nextBalance = (credit?.balance ?? 0) + amount
    if (nextBalance < 0) return { error: { status: 409, message: 'The adjustment cannot make the credit balance negative.' } as const }
    const updated = await tx.leadCredit.upsert({
      where: { organisationId },
      create: { organisationId, balance: nextBalance },
      update: { balance: nextBalance },
    })
    await tx.leadCreditTransaction.create({
      data: { organisationId, leadCreditId: updated.id, type: 'ADJUSTMENT', amount, actorId: actor.id, description: reason },
    })
    await writeSuperadminAudit(req, actor, 'LEAD_CREDITS_ADJUSTED', 'LEAD_CREDIT', updated.id, `Adjusted lead credits for ${organisation.name ?? organisationId} by ${amount}.`, { amount, reason }, tx)
    return { credit: updated }
  })
  if ('error' in result && result.error) {
    const { status, ...body } = result.error
    return res.status(status).json(body)
  }
  res.json({ credit: result.credit })
})

app.get('/api/superadmin/marketplace/credit-packs', requireSuperadmin, async (_req, res) => {
  const packs = await prisma.leadCreditPack.findMany({ orderBy: [{ sortOrder: 'asc' }, { credits: 'asc' }] })
  res.json({ packs: packs.map((pack) => ({ ...pack, priceKes: Number(pack.priceKes) })) })
})

app.post('/api/superadmin/marketplace/credit-packs', requireSuperadmin, async (req, res) => {
  const actor = getRequestUser(req)
  if (!actor) return res.status(401).json({ message: 'Unauthorized' })
  const credits = Number(req.body?.credits)
  const priceKes = Number(req.body?.priceKes)
  if (!Number.isInteger(credits) || credits < 1 || credits > 10_000) return res.status(400).json({ message: 'Credits must be a whole number from 1 to 10,000.' })
  if (!Number.isFinite(priceKes) || priceKes <= 0 || priceKes > 10_000_000 || Number(priceKes.toFixed(2)) !== priceKes) return res.status(400).json({ message: 'Enter a positive KES price with at most two decimal places.' })
  const pack = await prisma.leadCreditPack.create({ data: { credits, priceKes, sortOrder: Number.isInteger(req.body?.sortOrder) ? Number(req.body.sortOrder) : 0 } })
  await writeSuperadminAudit(req, actor, 'LEAD_CREDIT_PACK_CREATED', 'LEAD_CREDIT_PACK', pack.id, `Created a ${credits}-credit pack.`, { credits, priceKes })
  res.status(201).json({ pack: { ...pack, priceKes: Number(pack.priceKes) } })
})

app.put('/api/superadmin/marketplace/credit-packs/:id', requireSuperadmin, async (req, res) => {
  const actor = getRequestUser(req)
  if (!actor) return res.status(401).json({ message: 'Unauthorized' })
  const id = String(req.params.id)
  const existing = await prisma.leadCreditPack.findUnique({ where: { id } })
  if (!existing) return res.status(404).json({ message: 'Credit pack not found.' })
  const data: { credits?: number; priceKes?: number; active?: boolean } = {}
  if (req.body?.credits !== undefined) {
    const credits = Number(req.body.credits)
    if (!Number.isInteger(credits) || credits < 1 || credits > 10_000) return res.status(400).json({ message: 'Credits must be a whole number from 1 to 10,000.' })
    data.credits = credits
  }
  if (req.body?.priceKes !== undefined) {
    const priceKes = Number(req.body.priceKes)
    if (!Number.isFinite(priceKes) || priceKes <= 0 || priceKes > 10_000_000 || Number(priceKes.toFixed(2)) !== priceKes) return res.status(400).json({ message: 'Enter a positive KES price with at most two decimal places.' })
    data.priceKes = priceKes
  }
  if (req.body?.active !== undefined) {
    if (typeof req.body.active !== 'boolean') return res.status(400).json({ message: 'active must be true or false.' })
    data.active = req.body.active
  }
  if (!Object.keys(data).length) return res.status(400).json({ message: 'Provide at least one pack field to update.' })
  const pack = await prisma.leadCreditPack.update({ where: { id }, data })
  await writeSuperadminAudit(req, actor, 'LEAD_CREDIT_PACK_UPDATED', 'LEAD_CREDIT_PACK', id, `Updated a ${pack.credits}-credit pack.`, { changes: data })
  res.json({ pack: { ...pack, priceKes: Number(pack.priceKes) } })
})

app.get('/api/superadmin/marketplace/featured-listings', requireSuperadmin, async (req, res) => {
  const page = Math.max(1, Number(req.query.page ?? 1))
  const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 25)))
  if (!Number.isInteger(page) || !Number.isInteger(limit)) return res.status(400).json({ message: 'Page and limit must be positive integers.' })
  const [listings, totalCount] = await prisma.$transaction([
    prisma.featuredListing.findMany({
      include: { organisation: { select: { id: true, name: true } } },
      orderBy: [{ active: 'desc' }, { endDate: 'desc' }, { priority: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.featuredListing.count(),
  ])
  res.json({ listings, totalCount, page, limit, hasMore: page * limit < totalCount })
})

app.post('/api/superadmin/marketplace/featured-listings', requireSuperadmin, async (req, res) => {
  const actor = getRequestUser(req)
  if (!actor) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = String(req.body?.organisationId ?? '').trim()
  const category = req.body?.category == null || String(req.body.category).trim() === '' ? null : String(req.body.category).trim().slice(0, 100)
  const startDate = req.body?.startDate === undefined ? new Date() : new Date(String(req.body.startDate))
  const endDate = new Date(String(req.body?.endDate ?? ''))
  const priority = Number(req.body?.priority ?? 10)
  const monthlyFeeKes = req.body?.monthlyFeeKes == null || String(req.body.monthlyFeeKes).trim() === '' ? null : Number(req.body.monthlyFeeKes)
  if (!organisationId || Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate <= startDate) {
    return res.status(400).json({ message: 'Provide a workspace and a valid listing date range.' })
  }
  if (!Number.isInteger(priority) || priority < 1 || priority > 100) return res.status(400).json({ message: 'Priority must be a whole number from 1 to 100.' })
  if (monthlyFeeKes !== null && (!Number.isFinite(monthlyFeeKes) || monthlyFeeKes < 0 || monthlyFeeKes > 10_000_000 || Number(monthlyFeeKes.toFixed(2)) !== monthlyFeeKes)) {
    return res.status(400).json({ message: 'Monthly fee must be a non-negative KES amount with at most two decimal places.' })
  }
  const profile = await prisma.marketplaceProfile.findUnique({
    where: { organisationId },
    select: { id: true, role: true, verificationStatus: true, displayName: true },
  })
  if (!profile || !['SUPPLIER', 'BOTH'].includes(profile.role) || profile.verificationStatus !== 'VERIFIED') {
    return res.status(409).json({ message: 'Featured listings require a verified supplier profile.' })
  }
  const listing = await prisma.$transaction(async (tx) => {
    const saved = await tx.featuredListing.create({
      data: { organisationId, category, startDate, endDate, priority, monthlyFeeKes, grantedBy: actor.id },
    })
    await tx.marketplaceProfile.update({ where: { organisationId }, data: { premiumUntil: endDate } })
    await writeSuperadminAudit(req, actor, 'FEATURED_LISTING_CREATED', 'FEATURED_LISTING', saved.id, `Featured supplier ${profile.displayName ?? organisationId}.`, { organisationId, category, endDate, priority, monthlyFeeKes }, tx)
    return saved
  })
  res.status(201).json({ listing })
})

app.put('/api/superadmin/marketplace/featured-listings/:id', requireSuperadmin, async (req, res) => {
  const actor = getRequestUser(req)
  if (!actor) return res.status(401).json({ message: 'Unauthorized' })
  const id = String(req.params.id)
  const existing = await prisma.featuredListing.findUnique({ where: { id } })
  if (!existing) return res.status(404).json({ message: 'Featured listing not found.' })
  const data: { priority?: number; endDate?: Date; monthlyFeeKes?: number | null } = {}
  if (req.body?.priority !== undefined) {
    const priority = Number(req.body.priority)
    if (!Number.isInteger(priority) || priority < 1 || priority > 100) return res.status(400).json({ message: 'Priority must be a whole number from 1 to 100.' })
    data.priority = priority
  }
  if (req.body?.endDate !== undefined) {
    const endDate = new Date(String(req.body.endDate))
    if (Number.isNaN(endDate.getTime()) || endDate <= existing.startDate) return res.status(400).json({ message: 'End date must be later than the listing start date.' })
    data.endDate = endDate
  }
  if (req.body?.monthlyFeeKes !== undefined) {
    const fee = req.body.monthlyFeeKes == null || String(req.body.monthlyFeeKes).trim() === '' ? null : Number(req.body.monthlyFeeKes)
    if (fee !== null && (!Number.isFinite(fee) || fee < 0 || fee > 10_000_000 || Number(fee.toFixed(2)) !== fee)) return res.status(400).json({ message: 'Monthly fee must be a non-negative KES amount with at most two decimal places.' })
    data.monthlyFeeKes = fee
  }
  if (!Object.keys(data).length) return res.status(400).json({ message: 'Provide priority, endDate, or monthlyFeeKes to update.' })
  const listing = await prisma.$transaction(async (tx) => {
    const updated = await tx.featuredListing.update({ where: { id }, data })
    const latest = await tx.featuredListing.findFirst({
      where: { organisationId: updated.organisationId, active: true, revokedAt: null, endDate: { gt: new Date() } },
      orderBy: { endDate: 'desc' },
      select: { endDate: true },
    })
    await tx.marketplaceProfile.update({ where: { organisationId: updated.organisationId }, data: { premiumUntil: latest?.endDate ?? null } })
    await writeSuperadminAudit(req, actor, 'FEATURED_LISTING_UPDATED', 'FEATURED_LISTING', id, 'Updated a featured supplier listing.', { changes: data }, tx)
    return updated
  })
  res.json({ listing })
})

app.delete('/api/superadmin/marketplace/featured-listings/:id', requireSuperadmin, async (req, res) => {
  const actor = getRequestUser(req)
  if (!actor) return res.status(401).json({ message: 'Unauthorized' })
  const id = String(req.params.id)
  const reason = String(req.body?.revokeReason ?? '').trim().slice(0, 500)
  if (reason.length < 5) return res.status(400).json({ message: 'Provide a revocation reason of at least five characters.' })
  const existing = await prisma.featuredListing.findUnique({ where: { id } })
  if (!existing) return res.status(404).json({ message: 'Featured listing not found.' })
  if (!existing.active || existing.revokedAt) return res.status(409).json({ message: 'This featured listing has already been revoked.' })
  const listing = await prisma.$transaction(async (tx) => {
    const revoked = await tx.featuredListing.update({
      where: { id },
      data: { active: false, revokedAt: new Date(), revokedBy: actor.id, revokeReason: reason },
    })
    const latest = await tx.featuredListing.findFirst({
      where: { organisationId: existing.organisationId, active: true, revokedAt: null, endDate: { gt: new Date() } },
      orderBy: { endDate: 'desc' },
      select: { endDate: true },
    })
    await tx.marketplaceProfile.update({ where: { organisationId: existing.organisationId }, data: { premiumUntil: latest?.endDate ?? null } })
    await writeSuperadminAudit(req, actor, 'FEATURED_LISTING_REVOKED', 'FEATURED_LISTING', id, 'Revoked a featured supplier listing.', { reason }, tx)
    return revoked
  })
  res.json({ listing })
})

app.get('/api/superadmin/platform-config', requireSuperadmin, async (_req, res) => {
  const config = await prisma.platformConfig.findMany({ orderBy: { key: 'asc' } })
  res.json({ config })
})

app.put('/api/superadmin/platform-config/:key', requireSuperadmin, async (req, res) => {
  const actor = getRequestUser(req)
  if (!actor) return res.status(401).json({ message: 'Unauthorized' })
  const key = String(req.params.key)
  if (key !== 'transaction_fee_percent') return res.status(404).json({ message: 'Platform setting not found.' })
  const value = Number(req.body?.value)
  if (!Number.isFinite(value) || value < 0 || value > 1 || Number(value.toFixed(4)) !== value) {
    return res.status(400).json({ message: 'Fee percentage must be between 0 and 1, with at most four decimal places.' })
  }
  const config = await prisma.$transaction(async (tx) => {
    const saved = await tx.platformConfig.upsert({
      where: { key },
      create: { key, value: value.toFixed(4), updatedBy: actor.email },
      update: { value: value.toFixed(4), updatedBy: actor.email },
    })
    await writeSuperadminAudit(req, actor, 'PLATFORM_FEE_CONFIG_UPDATED', 'PLATFORM_CONFIG', key, `Set transaction fee rate to ${value.toFixed(4)}.`, { value: value.toFixed(4) }, tx)
    return saved
  })
  res.json({ config })
})

app.get('/api/superadmin/marketplace/fees', requireSuperadmin, async (req, res) => {
  const page = Math.max(1, Number(req.query.page ?? 1))
  const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 25)))
  if (!Number.isInteger(page) || !Number.isInteger(limit)) return res.status(400).json({ message: 'Page and limit must be positive integers.' })
  const [fees, totalCount] = await prisma.$transaction([
    prisma.platformFee.findMany({
      include: {
        organisation: { select: { id: true, name: true } },
        purchaseOrder: { select: { id: true, poNumber: true, total: true, currency: true } },
      },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.platformFee.count(),
  ])
  res.json({
    fees: fees.map((fee) => ({ ...fee, feePercent: Number(fee.feePercent), feeAmount: Number(fee.feeAmount), purchaseOrder: { ...fee.purchaseOrder, total: Number(fee.purchaseOrder.total) } })),
    totalCount,
    page,
    limit,
    hasMore: page * limit < totalCount,
  })
})

app.post('/api/superadmin/marketplace/fees/:id/waive', requireSuperadmin, async (req, res) => {
  const actor = getRequestUser(req)
  if (!actor) return res.status(401).json({ message: 'Unauthorized' })
  const id = String(req.params.id)
  const reason = String(req.body?.reason ?? '').trim().slice(0, 500)
  if (reason.length < 5) return res.status(400).json({ message: 'Provide a reason of at least five characters.' })
  const existing = await prisma.platformFee.findUnique({ where: { id } })
  if (!existing) return res.status(404).json({ message: 'Platform fee not found.' })
  if (existing.status === 'PAID') return res.status(409).json({ message: 'A paid platform fee cannot be waived.' })
  if (existing.status === 'WAIVED') return res.status(409).json({ message: 'This platform fee has already been waived.' })
  const fee = await prisma.$transaction(async (tx) => {
    const updated = await tx.platformFee.update({ where: { id }, data: { status: 'WAIVED', waivedAt: new Date(), waivedBy: actor.id, waivedReason: reason } })
    await writeSuperadminAudit(req, actor, 'PLATFORM_FEE_WAIVED', 'PLATFORM_FEE', id, 'Waived a buyer platform fee.', { reason }, tx)
    return updated
  })
  res.json({ fee: { ...fee, feePercent: Number(fee.feePercent), feeAmount: Number(fee.feeAmount) } })
})

app.get('/api/superadmin/marketplace/enterprise-accounts', requireSuperadmin, async (req, res) => {
  const page = Math.max(1, Number(req.query.page ?? 1))
  const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 25)))
  if (!Number.isInteger(page) || !Number.isInteger(limit)) return res.status(400).json({ message: 'Page and limit must be positive integers.' })
  const [accounts, totalCount] = await prisma.$transaction([
    prisma.enterpriseAccount.findMany({
      include: { organisation: { select: { id: true, name: true } } },
      orderBy: [{ status: 'asc' }, { contractEnd: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.enterpriseAccount.count(),
  ])
  res.json({ accounts, totalCount, page, limit, hasMore: page * limit < totalCount })
})

app.post('/api/superadmin/marketplace/enterprise-accounts', requireSuperadmin, async (req, res) => {
  const actor = getRequestUser(req)
  if (!actor) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = String(req.body?.organisationId ?? '').trim()
  const accountManager = String(req.body?.accountManager ?? '').trim().slice(0, 200)
  const accountManagerEmail = String(req.body?.accountManagerEmail ?? '').trim().slice(0, 254)
  const accountManagerPhone = req.body?.accountManagerPhone == null ? null : String(req.body.accountManagerPhone).trim().slice(0, 50)
  const contractStart = new Date(String(req.body?.contractStart ?? ''))
  const contractEnd = new Date(String(req.body?.contractEnd ?? ''))
  const monthlyRFQLimit = Number(req.body?.monthlyRFQLimit ?? 0)
  const dedicatedSupplierPool = req.body?.dedicatedSupplierPool === undefined ? [] : req.body.dedicatedSupplierPool
  const priorityMatching = req.body?.priorityMatching === undefined ? true : req.body.priorityMatching
  if (!organisationId || !accountManager || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(accountManagerEmail)) {
    return res.status(400).json({ message: 'Provide a workspace, account manager name, and valid manager email.' })
  }
  if (Number.isNaN(contractStart.getTime()) || Number.isNaN(contractEnd.getTime()) || contractEnd < contractStart) {
    return res.status(400).json({ message: 'Provide a valid contract date range.' })
  }
  if (!Number.isInteger(monthlyRFQLimit) || monthlyRFQLimit < 0 || monthlyRFQLimit > 100_000) {
    return res.status(400).json({ message: 'Monthly RFQ limit must be 0 (unlimited) or a positive whole number.' })
  }
  if (!Array.isArray(dedicatedSupplierPool) || dedicatedSupplierPool.length > 1000 || dedicatedSupplierPool.some((id: unknown) => typeof id !== 'string' || !id.trim())) {
    return res.status(400).json({ message: 'Dedicated supplier pool must be an array of organisation IDs.' })
  }
  if (typeof priorityMatching !== 'boolean') return res.status(400).json({ message: 'priorityMatching must be true or false.' })
  const supplierOrgIds = [...new Set((dedicatedSupplierPool as string[]).map((id) => id.trim()))]
  if (supplierOrgIds.length) {
    const profiles = await prisma.marketplaceProfile.findMany({
      where: { organisationId: { in: supplierOrgIds }, role: { in: ['SUPPLIER', 'BOTH'] }, verificationStatus: 'VERIFIED' },
      select: { organisationId: true },
    })
    if (profiles.length !== supplierOrgIds.length) return res.status(400).json({ message: 'Every dedicated pool entry must be a verified supplier organisation.' })
  }
  const organisation = await prisma.organisation.findUnique({ where: { id: organisationId }, select: { id: true, name: true } })
  if (!organisation) return res.status(404).json({ message: 'Workspace not found.' })
  try {
    const account = await prisma.$transaction(async (tx) => {
      const created = await tx.enterpriseAccount.create({
        data: {
          organisationId,
          accountManager,
          accountManagerEmail,
          accountManagerPhone: accountManagerPhone || null,
          contractStart,
          contractEnd,
          monthlyRFQLimit,
          dedicatedSupplierPool: supplierOrgIds,
          priorityMatching,
          status: 'ACTIVE',
          createdBy: actor.id,
        },
      })
      await writeSuperadminAudit(req, actor, 'ENTERPRISE_ACCOUNT_CREATED', 'ENTERPRISE_ACCOUNT', created.id, `Created enterprise procurement account for ${organisation.name ?? organisationId}.`, { organisationId, monthlyRFQLimit, dedicatedSupplierPool: supplierOrgIds }, tx)
      return created
    })
    return res.status(201).json({ account })
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') return res.status(409).json({ message: 'This workspace already has an enterprise account.' })
    throw error
  }
})

app.put('/api/superadmin/marketplace/enterprise-accounts/:id', requireSuperadmin, async (req, res) => {
  const actor = getRequestUser(req)
  if (!actor) return res.status(401).json({ message: 'Unauthorized' })
  const id = String(req.params.id)
  const existing = await prisma.enterpriseAccount.findUnique({ where: { id } })
  if (!existing) return res.status(404).json({ message: 'Enterprise account not found.' })
  const data: {
    accountManager?: string
    accountManagerEmail?: string
    accountManagerPhone?: string | null
    contractEnd?: Date
    monthlyRFQLimit?: number
    dedicatedSupplierPool?: string[]
    priorityMatching?: boolean
    status?: string
    suspendedAt?: Date | null
    suspendedReason?: string | null
  } = {}
  if (req.body?.accountManager !== undefined) {
    const name = String(req.body.accountManager).trim().slice(0, 200)
    if (!name) return res.status(400).json({ message: 'Account manager name cannot be empty.' })
    data.accountManager = name
  }
  if (req.body?.accountManagerEmail !== undefined) {
    const email = String(req.body.accountManagerEmail).trim().slice(0, 254)
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ message: 'Enter a valid manager email.' })
    data.accountManagerEmail = email
  }
  if (req.body?.accountManagerPhone !== undefined) data.accountManagerPhone = req.body.accountManagerPhone == null ? null : String(req.body.accountManagerPhone).trim().slice(0, 50)
  if (req.body?.contractEnd !== undefined) {
    const contractEnd = new Date(String(req.body.contractEnd))
    if (Number.isNaN(contractEnd.getTime()) || contractEnd < existing.contractStart) return res.status(400).json({ message: 'Contract end must be on or after the contract start.' })
    data.contractEnd = contractEnd
  }
  if (req.body?.monthlyRFQLimit !== undefined) {
    const limit = Number(req.body.monthlyRFQLimit)
    if (!Number.isInteger(limit) || limit < 0 || limit > 100_000) return res.status(400).json({ message: 'Monthly RFQ limit must be 0 (unlimited) or a positive whole number.' })
    data.monthlyRFQLimit = limit
  }
  if (req.body?.dedicatedSupplierPool !== undefined) {
    const raw = req.body.dedicatedSupplierPool
    if (!Array.isArray(raw) || raw.length > 1000 || raw.some((item: unknown) => typeof item !== 'string' || !item.trim())) return res.status(400).json({ message: 'Dedicated supplier pool must be an array of organisation IDs.' })
    const pool = [...new Set((raw as string[]).map((item) => item.trim()))]
    if (pool.length) {
      const profiles = await prisma.marketplaceProfile.findMany({ where: { organisationId: { in: pool }, role: { in: ['SUPPLIER', 'BOTH'] }, verificationStatus: 'VERIFIED' }, select: { organisationId: true } })
      if (profiles.length !== pool.length) return res.status(400).json({ message: 'Every dedicated pool entry must be a verified supplier organisation.' })
    }
    data.dedicatedSupplierPool = pool
  }
  if (req.body?.priorityMatching !== undefined) {
    if (typeof req.body.priorityMatching !== 'boolean') return res.status(400).json({ message: 'priorityMatching must be true or false.' })
    data.priorityMatching = req.body.priorityMatching
  }
  if (req.body?.status !== undefined) {
    const status = String(req.body.status).toUpperCase()
    if (!['ACTIVE', 'SUSPENDED', 'EXPIRED'].includes(status)) return res.status(400).json({ message: 'Choose ACTIVE, SUSPENDED, or EXPIRED.' })
    data.status = status
    if (status === 'SUSPENDED') {
      data.suspendedAt = new Date()
      data.suspendedReason = String(req.body.suspendedReason ?? '').trim().slice(0, 500) || null
    } else {
      data.suspendedAt = null
      data.suspendedReason = null
    }
  }
  if (!Object.keys(data).length) return res.status(400).json({ message: 'Provide enterprise account fields to update.' })
  const account = await prisma.$transaction(async (tx) => {
    const updated = await tx.enterpriseAccount.update({ where: { id }, data })
    await writeSuperadminAudit(req, actor, 'ENTERPRISE_ACCOUNT_UPDATED', 'ENTERPRISE_ACCOUNT', id, 'Updated an enterprise procurement account.', { changes: data }, tx)
    return updated
  })
  res.json({ account })
})

app.post('/api/superadmin/marketplace/enterprise-accounts/:id/suspend', requireSuperadmin, async (req, res) => {
  const actor = getRequestUser(req)
  if (!actor) return res.status(401).json({ message: 'Unauthorized' })
  const id = String(req.params.id)
  const reason = String(req.body?.reason ?? '').trim().slice(0, 500)
  if (reason.length < 5) return res.status(400).json({ message: 'Provide a suspension reason of at least five characters.' })
  const existing = await prisma.enterpriseAccount.findUnique({ where: { id } })
  if (!existing) return res.status(404).json({ message: 'Enterprise account not found.' })
  const account = await prisma.$transaction(async (tx) => {
    const updated = await tx.enterpriseAccount.update({ where: { id }, data: { status: 'SUSPENDED', suspendedAt: new Date(), suspendedReason: reason } })
    await writeSuperadminAudit(req, actor, 'ENTERPRISE_ACCOUNT_SUSPENDED', 'ENTERPRISE_ACCOUNT', id, 'Suspended an enterprise procurement account.', { reason }, tx)
    return updated
  })
  res.json({ account })
})

app.post('/api/superadmin/marketplace/enterprise-accounts/:id/restore', requireSuperadmin, async (req, res) => {
  const actor = getRequestUser(req)
  if (!actor) return res.status(401).json({ message: 'Unauthorized' })
  const id = String(req.params.id)
  const existing = await prisma.enterpriseAccount.findUnique({ where: { id } })
  if (!existing) return res.status(404).json({ message: 'Enterprise account not found.' })
  const account = await prisma.$transaction(async (tx) => {
    const updated = await tx.enterpriseAccount.update({ where: { id }, data: { status: 'ACTIVE', suspendedAt: null, suspendedReason: null } })
    await writeSuperadminAudit(req, actor, 'ENTERPRISE_ACCOUNT_RESTORED', 'ENTERPRISE_ACCOUNT', id, 'Restored an enterprise procurement account.', undefined, tx)
    return updated
  })
  res.json({ account })
})

app.get('/api/superadmin/billing/prices', requireSuperadmin, async (_req, res) => {
  const prices = await platformPlanPrices()
  res.json({ prices })
})

app.put('/api/superadmin/billing/prices', requireSuperadmin, async (req, res) => {
  const actor = getRequestUser(req)
  if (!actor) return res.status(401).json({ message: 'Unauthorized' })
  const reason = String(req.body?.reason ?? '').trim().slice(0, 300)
  if (reason.length < 5) return res.status(400).json({ message: 'Add a short reason for this pricing change.' })
  const inputs = req.body?.prices
  if (!Array.isArray(inputs) || inputs.length !== BILLING_PLANS.length) return res.status(400).json({ message: 'Provide a price for each of the three plans.' })
  const normalized: Array<{ plan: typeof BILLING_PLANS[number]; amount: number | null }> = []
  for (const plan of BILLING_PLANS) {
    const matches = inputs.filter((item: unknown) => item && typeof item === 'object' && String((item as Record<string, unknown>).plan ?? '').toUpperCase() === plan)
    if (matches.length !== 1) return res.status(400).json({ message: `Provide exactly one price for ${plan}.` })
    const raw = (matches[0] as Record<string, unknown>).amount
    if (raw === null || raw === undefined || String(raw).trim() === '') {
      normalized.push({ plan, amount: null })
      continue
    }
    const amount = Number(raw)
    if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000_000 || Number(amount.toFixed(2)) !== amount) {
      return res.status(400).json({ message: `${plan} must be a positive KES price with at most two decimal places, or left blank.` })
    }
    normalized.push({ plan, amount })
  }

  const changes = await prisma.$transaction(async (tx) => {
    const rows: Array<{ plan: string; amount: unknown; currency: string }> = []
    for (const { plan, amount } of normalized) {
      rows.push(await tx.platformPlanPrice.upsert({
        where: { plan },
        create: { plan, amount, currency: 'KES', updatedByEmail: actor.email },
        update: { amount, currency: 'KES', updatedByEmail: actor.email },
      }))
    }
    await writeSuperadminAudit(req, actor, 'SUBSCRIPTION_PRICES_UPDATED', 'PLATFORM_BILLING', null, 'Updated monthly subscription plan prices.', {
      reason,
      prices: rows.map((row) => ({ plan: row.plan, amount: row.amount === null ? null : Number(row.amount), currency: row.currency })),
    }, tx)
    return rows
  })
  res.json({ prices: await platformPlanPrices(), message: 'Plan prices saved. New checkouts will use these prices.' })
})

app.get('/api/superadmin/billing/ncba', requireSuperadmin, async (_req, res) => {
  const row = await prisma.platformNcbaConfig.findUnique({ where: { id: 'platform' } })
  const databaseConfigured = Boolean(row?.stkUsernameCiphertext && row?.stkSecretCiphertext && row.paybillNumber && row.tillAccountNumber)
  res.json({
    configured: databaseConfigured || ncbaStkConfigured(),
    source: databaseConfigured ? 'ADMIN' : ncbaStkConfigured() ? 'ENVIRONMENT' : 'UNSET',
    username: row?.stkUsernameCiphertext ? decryptPlatformNcbaSecret(row.stkUsernameCiphertext) : process.env.NCBA_STK_USERNAME ?? '',
    paybillNumber: row?.paybillNumber ?? process.env.NCBA_PAYBILL_NO ?? '',
    tillAccountNumber: row?.tillAccountNumber ?? process.env.NCBA_TILL_ACCOUNT_NO ?? '',
    secretConfigured: databaseConfigured || Boolean(process.env.NCBA_STK_SECRET_KEY?.trim()),
    encryptionReady: Boolean(emailEncryptionKey && emailEncryptionKey.length >= 32),
    updatedAt: row?.updatedAt ?? null,
  })
})

app.put('/api/superadmin/billing/ncba', requireSuperadmin, async (req, res) => {
  const actor = getRequestUser(req)
  if (!actor) return res.status(401).json({ message: 'Unauthorized.' })
  if (!emailEncryptionKey || emailEncryptionKey.length < 32) return res.status(503).json({ message: 'Platform credential encryption is not configured on the server.' })
  const username = String(req.body?.username ?? '').trim().slice(0, 200)
  const secret = String(req.body?.secret ?? '').trim().slice(0, 500)
  const paybillNumber = String(req.body?.paybillNumber ?? '').trim().slice(0, 40)
  const tillAccountNumber = String(req.body?.tillAccountNumber ?? '').trim().slice(0, 80)
  const reason = String(req.body?.reason ?? '').trim().slice(0, 500)
  if (!username || !paybillNumber || !tillAccountNumber || !reason) return res.status(400).json({ message: 'Enter the NCBA username, Paybill, Till account reference, and reason for this change.' })
  const previous = await prisma.platformNcbaConfig.findUnique({ where: { id: 'platform' } })
  const secretToSave = secret || (previous?.stkSecretCiphertext ? decryptPlatformNcbaSecret(previous.stkSecretCiphertext) : process.env.NCBA_STK_SECRET_KEY?.trim() ?? '')
  if (!secretToSave) return res.status(400).json({ message: 'Enter the NCBA STK secret key to configure the connection.' })
  const saved = await prisma.$transaction(async (tx) => {
    const config = await tx.platformNcbaConfig.upsert({
      where: { id: 'platform' },
      create: { id: 'platform', stkUsernameCiphertext: encryptPlatformNcbaSecret(username), stkSecretCiphertext: encryptPlatformNcbaSecret(secretToSave), paybillNumber, tillAccountNumber, updatedByEmail: actor.email },
      update: { stkUsernameCiphertext: encryptPlatformNcbaSecret(username), stkSecretCiphertext: encryptPlatformNcbaSecret(secretToSave), paybillNumber, tillAccountNumber, updatedByEmail: actor.email },
    })
    await writeSuperadminAudit(req, actor, 'PLATFORM_NCBA_CONFIG_UPDATED', 'PLATFORM_BILLING', null, 'Updated platform NCBA STK configuration.', { reason, secretRotated: Boolean(secret), source: 'ADMIN' }, tx)
    return config
  })
  setPlatformNcbaConfig({ username, secret: decryptPlatformNcbaSecret(saved.stkSecretCiphertext!), paybill: saved.paybillNumber!, tillAccount: saved.tillAccountNumber! })
  res.json({ message: 'NCBA configuration saved securely.', configured: ncbaStkConfigured(), updatedAt: saved.updatedAt })
})

app.get('/api/superadmin/industry-packs', requireSuperadmin, async (_req, res) => {
  const packs = await prisma.industryPack.findMany({ orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], include: { items: { orderBy: { sortOrder: 'asc' } }, templates: { orderBy: { createdAt: 'asc' } } } })
  res.json({ packs: packs.map((pack) => ({ ...pack, items: pack.items.map((item) => ({ ...item, defaultPrice: Number(item.defaultPrice) })) })) })
})

app.get('/api/superadmin/industry-packs/:id', requireSuperadmin, async (req, res) => {
  const pack = await prisma.industryPack.findUnique({ where: { id: String(req.params.id) }, include: { items: { orderBy: { sortOrder: 'asc' } }, templates: { orderBy: { createdAt: 'asc' } } } })
  if (!pack) return res.status(404).json({ message: 'Industry pack not found.' })
  res.json({ pack: { ...pack, items: pack.items.map((item) => ({ ...item, defaultPrice: Number(item.defaultPrice) })) } })
})

app.post('/api/superadmin/industry-packs', requireSuperadmin, async (req, res) => {
  const actor = getRequestUser(req)
  const slug = String(req.body?.slug ?? '').trim().toLowerCase()
  const name = String(req.body?.name ?? '').trim().slice(0, 100)
  const matchKeywords = Array.isArray(req.body?.matchKeywords) ? req.body.matchKeywords.map((item: unknown) => String(item).trim().slice(0, 80)).filter(Boolean).slice(0, 30) : []
  const sortOrder = Number.isInteger(req.body?.sortOrder) ? Number(req.body.sortOrder) : 0
  if (!/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/.test(slug) || !name || !matchKeywords.length) return res.status(400).json({ message: 'Provide a valid slug, name, and at least one match keyword.' })
  try {
    const pack = await prisma.industryPack.create({ data: { slug, name, matchKeywords, sortOrder } })
    if (actor) await writeSuperadminAudit(req, actor, 'INDUSTRY_PACK_CREATED', 'INDUSTRY_PACK', pack.id, `Created industry pack ${name}.`, { slug })
    return res.status(201).json({ pack })
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') return res.status(409).json({ message: 'An industry pack with this slug already exists.' })
    throw error
  }
})

app.put('/api/superadmin/industry-packs/:id', requireSuperadmin, async (req, res) => {
  const actor = getRequestUser(req)
  const id = String(req.params.id)
  const existing = await prisma.industryPack.findUnique({ where: { id }, select: { id: true, name: true } })
  if (!existing) return res.status(404).json({ message: 'Industry pack not found.' })
  const name = req.body?.name === undefined ? undefined : String(req.body.name).trim().slice(0, 100)
  const slug = req.body?.slug === undefined ? undefined : String(req.body.slug).trim().toLowerCase()
  const matchKeywords = req.body?.matchKeywords === undefined ? undefined : Array.isArray(req.body.matchKeywords) ? req.body.matchKeywords.map((item: unknown) => String(item).trim().slice(0, 80)).filter(Boolean).slice(0, 30) : null
  const active = req.body?.active === undefined ? undefined : req.body.active
  const sortOrder = req.body?.sortOrder === undefined ? undefined : Number(req.body.sortOrder)
  if (name !== undefined && !name) return res.status(400).json({ message: 'Name cannot be empty.' })
  if (slug !== undefined && !/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/.test(slug)) return res.status(400).json({ message: 'Enter a valid lowercase slug.' })
  if (matchKeywords === null || (matchKeywords && !matchKeywords.length)) return res.status(400).json({ message: 'Provide at least one match keyword.' })
  if (active !== undefined && typeof active !== 'boolean') return res.status(400).json({ message: 'Active must be true or false.' })
  if (sortOrder !== undefined && !Number.isInteger(sortOrder)) return res.status(400).json({ message: 'Sort order must be a whole number.' })
  const templates = req.body?.templates
  if (templates !== undefined && (!Array.isArray(templates) || templates.length > 50 || templates.some((template: any) => !String(template?.name ?? '').trim() || !String(template?.description ?? '').trim() || !String(template?.workflow ?? '').trim() || !Array.isArray(template?.lineItems) || template.lineItems.length > 100 || template.lineItems.some((line: any) => !String(line?.description ?? '').trim() || !String(line?.unit ?? '').trim())))) return res.status(400).json({ message: 'Templates need a name, description, workflow, and valid line items.' })
  const pack = await prisma.$transaction(async (transaction) => {
    const updated = await transaction.industryPack.update({ where: { id }, data: { name, slug, matchKeywords: matchKeywords ?? undefined, active, sortOrder } })
    if (templates !== undefined) {
      await transaction.industryPackTemplate.deleteMany({ where: { packId: id } })
      if (templates.length) await transaction.industryPackTemplate.createMany({ data: templates.map((template: any) => ({ packId: id, name: String(template.name).trim().slice(0, 120), description: String(template.description).trim().slice(0, 500), workflow: String(template.workflow).trim().slice(0, 80), lineItems: template.lineItems, defaultNotes: template.defaultNotes ? String(template.defaultNotes).slice(0, 2000) : null, defaultTerms: template.defaultTerms ? String(template.defaultTerms).slice(0, 4000) : null })) })
    }
    return updated
  })
  if (actor) await writeSuperadminAudit(req, actor, 'INDUSTRY_PACK_UPDATED', 'INDUSTRY_PACK', id, `Updated industry pack ${name ?? existing.name}.`, { changedTemplates: templates !== undefined })
  res.json({ pack })
})

app.post('/api/superadmin/industry-packs/:id/items', requireSuperadmin, async (req, res) => {
  const actor = getRequestUser(req)
  const packId = String(req.params.id)
  const pack = await prisma.industryPack.findUnique({ where: { id: packId }, select: { id: true, name: true } })
  if (!pack) return res.status(404).json({ message: 'Industry pack not found.' })
  const name = String(req.body?.name ?? '').trim().slice(0, 160)
  const category = String(req.body?.category ?? '').trim().slice(0, 100)
  const kind = String(req.body?.kind ?? 'SERVICE').toUpperCase()
  const unit = String(req.body?.unit ?? 'job').trim().slice(0, 40)
  const defaultPrice = Number(req.body?.defaultPrice ?? 0)
  if (!name || !category || !unit || !['SERVICE', 'PRODUCT'].includes(kind) || !Number.isFinite(defaultPrice) || defaultPrice < 0 || defaultPrice > 999999999999.99) return res.status(400).json({ message: 'Provide a name, category, valid kind, unit, and a default price within range.' })
  const item = await prisma.industryPackItem.create({ data: { packId, name, category, kind, unit, defaultPrice, subcategory: req.body?.subcategory ? String(req.body.subcategory).trim().slice(0, 100) : null, description: req.body?.description ? String(req.body.description).trim().slice(0, 500) : null, publisher: req.body?.publisher ? String(req.body.publisher).trim().slice(0, 120) : null, gradeLevel: req.body?.gradeLevel ? String(req.body.gradeLevel).trim().slice(0, 80) : null, source: 'ADMIN', sortOrder: Number.isInteger(req.body?.sortOrder) ? Number(req.body.sortOrder) : 0 } })
  if (actor) await writeSuperadminAudit(req, actor, 'INDUSTRY_PACK_ITEM_CREATED', 'INDUSTRY_PACK', packId, `Added ${item.name} to ${pack.name}.`, { itemId: item.id })
  res.status(201).json({ item: { ...item, defaultPrice: Number(item.defaultPrice) } })
})

app.delete('/api/superadmin/industry-packs/:id/items/:itemId', requireSuperadmin, async (req, res) => {
  const actor = getRequestUser(req)
  const packId = String(req.params.id)
  const itemId = String(req.params.itemId)
  const item = await prisma.industryPackItem.findFirst({ where: { id: itemId, packId }, select: { id: true, name: true, pack: { select: { name: true } } } })
  if (!item) return res.status(404).json({ message: 'Industry pack item not found.' })
  await prisma.industryPackItem.delete({ where: { id: item.id } })
  if (actor) await writeSuperadminAudit(req, actor, 'INDUSTRY_PACK_ITEM_DELETED', 'INDUSTRY_PACK', packId, `Removed ${item.name} from ${item.pack.name}.`, { itemId })
  res.json({ deleted: true })
})

app.get('/api/superadmin/stats', requireSuperadmin, async (_req, res) => {
  const [totalUsers, totalOrganisations, totalQuotes, approvedQuotes, quoteAgg, trialCount, currencyBreakdown] = await Promise.all([
    prisma.user.count(),
    prisma.organisation.count(),
    prisma.quote.count(),
    prisma.quote.count({ where: { status: 'APPROVED' } }),
    prisma.quote.aggregate({ _sum: { total: true }, _count: true }),
    prisma.subscription.count({ where: { status: 'TRIALING' } }),
    prisma.quote.groupBy({ by: ['currency'], _sum: { total: true }, _count: true, orderBy: { currency: 'asc' } }),
  ])

  const recentSignups = await prisma.user.findMany({
    orderBy: { createdAt: 'desc' },
    take: 10,
    select: { id: true, name: true, email: true, role: true, createdAt: true, activeOrganisationId: true, activeOrganisation: { select: { name: true } } },
  })

  res.json({
    totalUsers,
    totalOrganisations,
    totalQuotes,
    approvedQuotes,
    totalQuotedValue: Number(quoteAgg._sum.total ?? 0),
    totalQuoteCount: quoteAgg._count,
    activeTrials: trialCount,
    currencyBreakdown: currencyBreakdown.map((row) => ({ currency: row.currency, total: Number(row._sum.total ?? 0), count: row._count })),
    recentSignups: recentSignups.map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, createdAt: u.createdAt, organisationName: u.activeOrganisation?.name ?? null })),
  })
})

app.get('/api/superadmin/operations', requireSuperadmin, async (req, res) => {
  const now = new Date()
  const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000)
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
  const stalePendingBefore = new Date(now.getTime() - 10 * 60 * 1000)
  const [database, deliveryCounts24h, deliveryCounts7d, incidents, latestWebhook, webhookCount24h, webhookFailures24h, webhookFailures, emailProviderHealth] = await Promise.all([
    prisma.$queryRaw`SELECT 1`.then(() => 'CONNECTED').catch(() => 'UNAVAILABLE'),
    prisma.quoteDelivery.groupBy({ by: ['status'], where: { createdAt: { gte: dayAgo } }, _count: { _all: true }, orderBy: { status: 'asc' } }),
    prisma.quoteDelivery.groupBy({ by: ['status'], where: { createdAt: { gte: weekAgo } }, _count: { _all: true }, orderBy: { status: 'asc' } }),
    prisma.quoteDelivery.findMany({
      where: { createdAt: { gte: weekAgo }, OR: [{ status: { in: ['FAILED', 'BOUNCED', 'SUPPRESSED'] } }, { status: 'PENDING', createdAt: { lt: stalePendingBefore } }] },
      orderBy: { createdAt: 'desc' }, take: 40,
      select: { id: true, status: true, recipientEmail: true, errorMessage: true, createdAt: true, quote: { select: { id: true, documentNumber: true, organisation: { select: { id: true, name: true } } } } },
    }),
    prisma.webhookEvent.findFirst({ orderBy: { receivedAt: 'desc' }, select: { source: true, eventType: true, processingStatus: true, processingError: true, receivedAt: true, processedAt: true } }),
    prisma.webhookEvent.count({ where: { receivedAt: { gte: dayAgo }, processingStatus: 'PROCESSED' } }),
    prisma.webhookEvent.count({ where: { receivedAt: { gte: dayAgo }, processingStatus: 'FAILED' } }),
    prisma.webhookEvent.findMany({ where: { receivedAt: { gte: weekAgo }, processingStatus: 'FAILED' }, orderBy: { receivedAt: 'desc' }, take: 20, select: { id: true, source: true, eventType: true, processingError: true, receivedAt: true } }),
    checkResendProviderHealth(),
  ])
  const actor = getRequestUser(req)
  if (actor) await writeSuperadminAudit(req, actor, 'PLATFORM_OPERATIONS_VIEWED', 'PLATFORM', null, 'Viewed platform operations and delivery signals.')
  const toCounts = (rows: Array<{ status: string; _count: { _all: number } }>) => Object.fromEntries(rows.map((row) => [row.status, row._count._all]))
  res.json({
    checkedAt: now,
    uptimeSeconds: Math.floor(process.uptime()),
    database,
    emailProvider: process.env.RESEND_API_KEY ? 'CONFIGURED' : 'NOT_CONFIGURED',
    emailProviderHealth,
    sender: platformSenderEmail() ? 'CONFIGURED' : 'NOT_CONFIGURED',
    webhookSecret: process.env.RESEND_WEBHOOK_SECRET ? 'CONFIGURED' : 'NOT_CONFIGURED',
    deliveryCounts24h: toCounts(deliveryCounts24h),
    deliveryCounts7d: toCounts(deliveryCounts7d),
    incidents: incidents.map((event) => ({ id: event.id, status: event.status, recipientEmail: event.recipientEmail, errorMessage: event.errorMessage, createdAt: event.createdAt, quote: event.quote })),
    webhook: { latest: latestWebhook, events24h: webhookCount24h, failures24h: webhookFailures24h, failures: webhookFailures },
    ocr: await ocrEnvironmentStatus(),
  })
})

app.post('/api/superadmin/product-updates', requireSuperadmin, async (req, res) => {
  const actor = getRequestUser(req)
  if (!actor) return res.status(401).json({ message: 'Unauthorized.' })
  const feature = String(req.body?.feature ?? '').trim().slice(0, 80)
  const title = String(req.body?.title ?? '').trim().slice(0, 120)
  const details = String(req.body?.details ?? '').trim().slice(0, 1600)
  if (!feature || title.length < 4 || details.length < 10) return res.status(400).json({ message: 'Enter a feature area, a clear title, and at least 10 characters of detail.' })

  const workspaces = await prisma.organisation.findMany({ where: { status: 'ACTIVE' }, select: { id: true, ownerId: true } })
  const updateId = randomBytes(12).toString('hex')
  let deliveredTo = 0
  for (let offset = 0; offset < workspaces.length; offset += 500) {
    const batch = workspaces.slice(offset, offset + 500)
    const result = await prisma.notification.createMany({
      data: batch.map((workspace) => ({
        recipientUserId: workspace.ownerId,
        organisationId: workspace.id,
        type: 'PRODUCT_UPDATE',
        title: `Feature update · ${title}`,
        body: `${feature}\n\n${details}`,
        sourceKey: `product-update:${updateId}:${workspace.id}`,
      })),
      skipDuplicates: true,
    })
    deliveredTo += result.count
  }
  await writeSuperadminAudit(req, actor, 'PRODUCT_UPDATE_PUBLISHED', 'PRODUCT_UPDATE', updateId, `Published “${title}” to ${deliveredTo} workspace owners.`, { feature, deliveredTo })
  return res.status(201).json({ updateId, deliveredTo, message: `Update published to ${deliveredTo} business owner${deliveredTo === 1 ? '' : 's'}.` })
})

app.post('/api/superadmin/operations/webhooks/:id/reprocess', requireSuperadmin, async (req, res) => {
  const actor = getRequestUser(req)
  if (!actor) return res.status(401).json({ message: 'Unauthorized.' })
  const id = String(req.params.id ?? '')
  const reason = String(req.body?.reason ?? '').trim().slice(0, 500)
  if (!reason) return res.status(400).json({ message: 'Provide a reason for reprocessing this webhook.' })

  const claimed = await prisma.webhookEvent.updateMany({ where: { id, source: 'resend', processingStatus: 'FAILED' }, data: { processingStatus: 'PROCESSING', processingError: null } })
  if (!claimed.count) return res.status(409).json({ message: 'This webhook is not failed or is already being processed.' })
  const event = await prisma.webhookEvent.findUnique({ where: { id } })
  if (!event) return res.status(404).json({ message: 'Webhook event not found.' })
  const result = await applyResendWebhookEvent(event.id, event.payload as ResendWebhookPayload)
  await writeSuperadminAudit(req, actor, result.ok ? 'WEBHOOK_REPROCESSED' : 'WEBHOOK_REPROCESS_FAILED', 'WEBHOOK_EVENT', event.id, result.ok ? `Reprocessed ${event.eventType} webhook.` : `Webhook reprocessing failed for ${event.eventType}.`, { reason })
  if (!result.ok) return res.status(502).json({ message: 'Webhook reprocessing failed. Review the updated error detail.' })
  return res.json({ message: 'Webhook reprocessed.' })
})

app.get('/api/superadmin/revenue', requireSuperadmin, async (req, res) => {
  const requestedRange = String(req.query?.range ?? '30d')
  const range = ['7d', '30d', '90d', '365d'].includes(requestedRange) ? requestedRange : '30d'
  const days = Number(range.slice(0, -1))
  const from = new Date(Date.now() - days * 24 * 60 * 60 * 1000)
  const now = new Date()
  // Admin-recorded payments (idempotency key prefixed MANUAL:) are reported to the customer but
  // were not collected by NCBA, so platform revenue counts provider-confirmed money only.
  const realSubscriberPayment = { organisation: { is: { subscription: { is: { simulated: false } } } }, idempotencyKey: { not: { startsWith: 'MANUAL:' } } }
  const [paymentsByCurrency, paymentStates, subscriptionsByStatus, activeUserIds, deviceCounts, failedWebhooks, deliveryIssues, recentPayments] = await Promise.all([
    prisma.billingPayment.groupBy({ by: ['currency'], where: { ...realSubscriberPayment, status: 'PAID', paidAt: { gte: from } }, _sum: { amount: true }, _count: { _all: true } }),
    prisma.billingPayment.groupBy({ by: ['status'], where: { ...realSubscriberPayment, createdAt: { gte: from } }, _count: { _all: true } }),
    prisma.subscription.groupBy({ by: ['status'], where: { simulated: false }, _count: { _all: true } }),
    prisma.session.groupBy({ by: ['userId'], where: { expiresAt: { gt: now } }, _count: { _all: true } }),
    prisma.session.groupBy({ by: ['deviceType'], where: { expiresAt: { gt: now } }, _count: { _all: true } }),
    prisma.webhookEvent.count({ where: { processingStatus: 'FAILED', receivedAt: { gte: from } } }),
    prisma.quoteDelivery.count({
      where: {
        status: { in: ['FAILED', 'BOUNCED'] },
        createdAt: { gte: from },
        quote: { is: { organisation: { is: { subscription: { is: { status: 'ACTIVE', simulated: false } } } } } },
      },
    }),
    prisma.billingPayment.findMany({ where: { ...realSubscriberPayment, status: 'PAID', paidAt: { gte: from } }, orderBy: { paidAt: 'desc' }, take: 30, select: { id: true, plan: true, amount: true, currency: true, paidAt: true, providerReference: true, organisation: { select: { id: true, name: true, owner: { select: { name: true, email: true } } } } } }),
  ])
  const reconciliationIssues = await prisma.$queryRaw<Array<{ count: number }>>`
    SELECT COUNT(*)::int AS count FROM "Invoice" i
    JOIN "Subscription" s ON s."organisationId" = i."organisationId" AND s."status" = 'ACTIVE' AND s."simulated" = false
    LEFT JOIN (SELECT "invoiceId", SUM("amount") AS paid FROM "Payment" GROUP BY "invoiceId") p ON p."invoiceId" = i."id"
    WHERE ABS(i."amountPaid" - COALESCE(p.paid, 0)) > 0.01
       OR ABS(i."balanceDue" - (i."total" - COALESCE(p.paid, 0))) > 0.01
  `
  const actor = getRequestUser(req)
  if (actor) await writeSuperadminAudit(req, actor, 'PLATFORM_REVENUE_VIEWED', 'PLATFORM', null, `Viewed collected platform subscription revenue for ${range}.`, { range })
  res.json({
    range, from, to: now,
    collected: paymentsByCurrency.map((row) => ({ currency: row.currency, amount: Number(row._sum.amount ?? 0), payments: row._count._all })),
    paymentStates: paymentStates.map((row) => ({ status: row.status, count: row._count._all })),
    subscriptions: subscriptionsByStatus.map((row) => ({ status: row.status, count: row._count._all })),
    activeUsers: activeUserIds.length,
    activeSessions: activeUserIds.reduce((sum, row) => sum + row._count._all, 0),
    devices: deviceCounts.map((row) => ({ type: row.deviceType, count: row._count._all })),
    issues: { failedWebhooks, deliveryIssues, subscriberInvoiceReconciliation: reconciliationIssues[0]?.count ?? 0 },
    recentPayments: recentPayments.map((row) => ({ ...row, amount: Number(row.amount) })),
  })
})

app.get('/api/superadmin/reports', requireSuperadmin, async (req, res) => {
  const requestedRange = String(req.query?.range ?? '30d')
  const range = ['7d', '30d', '90d', '365d'].includes(requestedRange) ? requestedRange : '30d'
  const days = Number(range.slice(0, -1))
  const from = new Date(Date.now() - days * 24 * 60 * 60 * 1000)
  const grain = range === '365d' ? 'month' : range === '90d' ? 'week' : 'day'
  const [quoteRows, invoiceRows, paymentRows, reconciliationCount, reconciliationRows] = await Promise.all([
    prisma.$queryRaw<Array<{ bucket: Date; currency: string; count: number; amount: string }>>`
      SELECT date_trunc(${grain}, q."createdAt") AS bucket, q."currency", COUNT(*)::int AS count,
        COALESCE(SUM(q."total"), 0)::text AS amount
      FROM "Quote" q JOIN "Subscription" s ON s."organisationId" = q."organisationId"
      WHERE q."createdAt" >= ${from} AND s."status" = 'ACTIVE' AND s."simulated" = false
      GROUP BY 1, 2 ORDER BY 1, 2
    `,
    prisma.$queryRaw<Array<{ bucket: Date; currency: string; count: number; invoiced: string; paid: string; due: string }>>`
      SELECT date_trunc(${grain}, i."createdAt") AS bucket, i."currency", COUNT(*)::int AS count,
        COALESCE(SUM(i."total"), 0)::text AS invoiced, COALESCE(SUM(i."amountPaid"), 0)::text AS paid,
        COALESCE(SUM(i."balanceDue"), 0)::text AS due
      FROM "Invoice" i JOIN "Subscription" s ON s."organisationId" = i."organisationId"
      WHERE i."createdAt" >= ${from} AND s."status" = 'ACTIVE' AND s."simulated" = false
      GROUP BY 1, 2 ORDER BY 1, 2
    `,
    prisma.$queryRaw<Array<{ bucket: Date; currency: string; count: number; amount: string }>>`
      SELECT date_trunc(${grain}, p."paymentDate") AS bucket, p."currency", COUNT(*)::int AS count,
        COALESCE(SUM(p."amount"), 0)::text AS amount
      FROM "Payment" p JOIN "Subscription" s ON s."organisationId" = p."organisationId"
      WHERE p."paymentDate" >= ${from} AND s."status" = 'ACTIVE' AND s."simulated" = false
      GROUP BY 1, 2 ORDER BY 1, 2
    `,
    prisma.$queryRaw<Array<{ count: number }>>`
      SELECT COUNT(*)::int AS count
      FROM "Invoice" i JOIN "Subscription" s ON s."organisationId" = i."organisationId" AND s."status" = 'ACTIVE' AND s."simulated" = false
      LEFT JOIN (SELECT "invoiceId", SUM("amount") AS paid FROM "Payment" GROUP BY "invoiceId") p ON p."invoiceId" = i."id"
      WHERE ABS(i."amountPaid" - COALESCE(p.paid, 0)) > 0.01
         OR ABS(i."balanceDue" - (i."total" - COALESCE(p.paid, 0))) > 0.01
    `,
    prisma.$queryRaw<Array<{ id: string; organisation: string; invoiceNumber: string; currency: string; invoiceTotal: string; invoicePaid: string; paymentEvents: string; balanceDue: string; updatedAt: Date }>>`
      SELECT i."id", o."name" AS organisation, i."invoiceNumber", i."currency", i."total"::text AS "invoiceTotal",
        i."amountPaid"::text AS "invoicePaid", COALESCE(p.paid, 0)::text AS "paymentEvents", i."balanceDue"::text AS "balanceDue", i."updatedAt"
      FROM "Invoice" i
      JOIN "Organisation" o ON o."id" = i."organisationId"
      JOIN "Subscription" s ON s."organisationId" = i."organisationId" AND s."status" = 'ACTIVE' AND s."simulated" = false
      LEFT JOIN (SELECT "invoiceId", SUM("amount") AS paid FROM "Payment" GROUP BY "invoiceId") p ON p."invoiceId" = i."id"
      WHERE ABS(i."amountPaid" - COALESCE(p.paid, 0)) > 0.01
         OR ABS(i."balanceDue" - (i."total" - COALESCE(p.paid, 0))) > 0.01
      ORDER BY i."updatedAt" DESC LIMIT 50
    `,
  ])

  const currencyTotals = new Map<string, { quoted: number; invoiced: number; invoicePaid: number; receivables: number; paymentsRecorded: number }>()
  const periodTotals = new Map<string, { bucket: Date; currency: string; quoteCount: number; quoted: number; invoiceCount: number; invoiced: number; paymentCount: number; paymentsRecorded: number }>()
  const currencySummary = (currency: string) => {
    const current = currencyTotals.get(currency) ?? { quoted: 0, invoiced: 0, invoicePaid: 0, receivables: 0, paymentsRecorded: 0 }
    currencyTotals.set(currency, current)
    return current
  }
  const periodSummary = (bucket: Date, currency: string) => {
    const key = `${bucket.toISOString()}|${currency}`
    const current = periodTotals.get(key) ?? { bucket, currency, quoteCount: 0, quoted: 0, invoiceCount: 0, invoiced: 0, paymentCount: 0, paymentsRecorded: 0 }
    periodTotals.set(key, current)
    return current
  }
  for (const row of quoteRows) {
    const amount = Number(row.amount)
    currencySummary(row.currency).quoted += amount
    const period = periodSummary(row.bucket, row.currency)
    period.quoteCount += row.count
    period.quoted += amount
  }
  for (const row of invoiceRows) {
    const invoiced = Number(row.invoiced)
    const paid = Number(row.paid)
    const due = Number(row.due)
    const totals = currencySummary(row.currency)
    totals.invoiced += invoiced
    totals.invoicePaid += paid
    totals.receivables += due
    const period = periodSummary(row.bucket, row.currency)
    period.invoiceCount += row.count
    period.invoiced += invoiced
  }
  for (const row of paymentRows) {
    const amount = Number(row.amount)
    currencySummary(row.currency).paymentsRecorded += amount
    const period = periodSummary(row.bucket, row.currency)
    period.paymentCount += row.count
    period.paymentsRecorded += amount
  }
  const actor = getRequestUser(req)
  if (actor) await writeSuperadminAudit(req, actor, 'PLATFORM_REPORTS_VIEWED', 'PLATFORM', null, `Viewed platform financial report for ${range}.`, { range })
  res.json({
    range,
    from,
    to: new Date(),
    bucket: grain,
    currencyTotals: [...currencyTotals.entries()].map(([currency, totals]) => ({ currency, ...totals })),
    periods: [...periodTotals.values()].sort((a, b) => a.bucket.getTime() - b.bucket.getTime() || a.currency.localeCompare(b.currency)),
    reconciliation: {
      issueCount: reconciliationCount[0]?.count ?? 0,
      invoices: reconciliationRows.map((row) => ({ ...row, invoiceTotal: Number(row.invoiceTotal), invoicePaid: Number(row.invoicePaid), paymentEvents: Number(row.paymentEvents), balanceDue: Number(row.balanceDue) })),
    },
  })
})

app.get('/api/superadmin/workspaces', requireSuperadmin, async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query?.limit ?? 50), 1), 200)
  const offset = Math.max(Number(req.query?.offset ?? 0), 0)
  const search = String(req.query?.q ?? '').trim().slice(0, 120)
  const statusFilter = String(req.query?.status ?? 'CURRENT').toUpperCase()
  const statusWhere: PrismaTypes.OrganisationWhereInput = statusFilter === 'ARCHIVED' ? { status: 'ARCHIVED' } : statusFilter === 'SUSPENDED' ? { status: 'SUSPENDED' } : statusFilter === 'PENDING' ? { status: 'PENDING' } : statusFilter === 'ALL' ? {} : { status: { in: ['ACTIVE', 'SUSPENDED', 'PENDING'] } }
  const where: PrismaTypes.OrganisationWhereInput = {
    ...statusWhere,
    ...(search ? { OR: [
      { name: { contains: search, mode: 'insensitive' as const } },
      { email: { contains: search, mode: 'insensitive' as const } },
      { country: { contains: search, mode: 'insensitive' as const } },
      { businessType: { contains: search, mode: 'insensitive' as const } },
      { owner: { is: { name: { contains: search, mode: 'insensitive' as const } } } },
      { owner: { is: { email: { contains: search, mode: 'insensitive' as const } } } },
    ] } : {}),
  }

  const [organisations, totalCount] = await Promise.all([
    prisma.organisation.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit,
      skip: offset,
      select: {
        id: true,
        name: true,
        email: true,
        country: true,
        businessType: true,
        currency: true,
        status: true,
        createdAt: true,
        owner: { select: { id: true, name: true, email: true, createdAt: true } },
        subscription: { select: { plan: true, status: true, trialEndsAt: true, simulated: true } },
        _count: { select: { quotes: true, customers: true } },
      },
    }),
    prisma.organisation.count({ where }),
  ])

  const orgIds = organisations.map((o) => o.id)
  const quoteStats = orgIds.length > 0
    ? await prisma.quote.groupBy({ by: ['organisationId'], where: { organisationId: { in: orgIds } }, _count: true, _sum: { total: true } })
    : []

  const statsMap = new Map(quoteStats.map((s) => [s.organisationId, { count: s._count, total: Number(s._sum.total ?? 0) }]))

  res.json({
    workspaces: organisations.map((org) => ({
      id: org.id,
      name: org.name,
      email: org.email,
      country: org.country,
      businessType: org.businessType,
      currency: org.currency,
      status: org.status,
      createdAt: org.createdAt,
      owner: org.owner,
      subscription: org.subscription,
      quoteCount: statsMap.get(org.id)?.count ?? 0,
      totalQuotedValue: statsMap.get(org.id)?.total ?? 0,
      customerCount: org._count.customers,
    })),
    totalCount,
    hasMore: offset + limit < totalCount,
  })
})

app.get('/api/superadmin/workspaces/:id', requireSuperadmin, async (req, res) => {
  const id = String(req.params.id ?? '')
  const organisation = await prisma.organisation.findUnique({
    where: { id },
    select: {
      id: true, name: true, email: true, phone: true, country: true, businessType: true, currency: true, website: true, status: true, suspendedAt: true, suspendedByEmail: true, suspensionReason: true, suspensionCode: true, restoredAt: true, restoredByEmail: true, archivedAt: true, archivedByEmail: true, archiveReason: true, statusBeforeArchive: true, unarchivedAt: true, unarchivedByEmail: true, createdAt: true,
      owner: { select: { id: true, name: true, email: true, createdAt: true, mfaEnabled: true } },
      subscription: { select: { plan: true, status: true, trialEndsAt: true, simulated: true, billingInterval: true } },
      activeUsers: { select: { id: true, name: true, email: true, role: true, teamRole: true, createdAt: true }, orderBy: { createdAt: 'asc' } },
      _count: { select: { quotes: true, customers: true, jobs: true, invoices: true } },
    },
  })
  if (!organisation) return res.status(404).json({ message: 'Workspace not found.' })

  const [quoted, latestQuotes, latestJobs, latestInvoices] = await Promise.all([
    prisma.quote.aggregate({ where: { organisationId: id }, _sum: { total: true } }),
    prisma.quote.findMany({ where: { organisationId: id }, orderBy: { updatedAt: 'desc' }, take: 8, select: { id: true, documentNumber: true, status: true, currency: true, total: true, updatedAt: true, customer: { select: { name: true } }, deliveries: { orderBy: { createdAt: 'desc' }, take: 1, select: { status: true, sentAt: true, deliveredAt: true, bouncedAt: true, suppressedAt: true, errorMessage: true } } } }),
    prisma.job.findMany({ where: { organisationId: id }, orderBy: { updatedAt: 'desc' }, take: 6, select: { id: true, title: true, status: true, currency: true, updatedAt: true } }),
    prisma.invoice.findMany({ where: { organisationId: id }, orderBy: { updatedAt: 'desc' }, take: 6, select: { id: true, invoiceNumber: true, status: true, currency: true, total: true, amountPaid: true, balanceDue: true, updatedAt: true } }),
  ])

  res.json({
    workspace: { ...organisation, members: organisation.activeUsers, metrics: { quoteCount: organisation._count.quotes, customerCount: organisation._count.customers, jobCount: organisation._count.jobs, invoiceCount: organisation._count.invoices, totalQuotedValue: Number(quoted._sum.total ?? 0) } },
    recentQuotes: latestQuotes.map((quote) => ({ ...quote, total: Number(quote.total), delivery: quote.deliveries[0] ?? null })),
    recentJobs: latestJobs,
    recentInvoices: latestInvoices.map((invoice) => ({ ...invoice, total: Number(invoice.total), amountPaid: Number(invoice.amountPaid), balanceDue: Number(invoice.balanceDue) })),
  })
})

app.post('/api/superadmin/workspaces/:id/plan', requireSuperadmin, async (req, res) => {
  const user = getRequestUser(req)
  const id = String(req.params.id ?? '')
  const plan = String(req.body?.plan ?? '').trim().toUpperCase()
  const reason = String(req.body?.reason ?? '').trim().slice(0, 500)
  if (!['STARTER', 'GROWTH', 'TEAM'].includes(plan)) return res.status(400).json({ message: 'Choose a valid subscription package.' })
  if (reason.length < 5) return res.status(400).json({ message: 'Enter a reason for the package change (at least 5 characters).' })
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const existing = await prisma.organisation.findUnique({ where: { id }, select: { id: true, name: true, status: true, subscription: { select: { id: true, plan: true, status: true } } } })
  if (!existing) return res.status(404).json({ message: 'Workspace not found.' })
  if (existing.status === 'ARCHIVED') return res.status(409).json({ message: 'Restore this workspace from archive before changing its package.' })
  if (!existing.subscription) return res.status(409).json({ message: 'This workspace has no subscription record. Create or restore its subscription through the billing workflow first.' })
  if (existing.subscription.plan === plan) return res.status(409).json({ message: 'This workspace is already on that package.' })
  const subscription = await prisma.$transaction(async (transaction) => {
    const updated = await transaction.subscription.update({ where: { id: existing.subscription!.id }, data: { plan } })
    await writeSuperadminAudit(req, user, 'WORKSPACE_PLAN_CHANGED', 'WORKSPACE', id, `Applied a super-admin package override for ${existing.name ?? 'workspace'}: ${existing.subscription!.plan} to ${plan}.`, { previousPlan: existing.subscription!.plan, plan, reason, billingChanged: false }, transaction)
    return updated
  })
  res.json({ subscription: { plan: subscription.plan, status: subscription.status, updatedAt: subscription.updatedAt } })
})

/**
 * Record a payment that arrived outside NCBA (bank transfer, cash, or a provider
 * callback that never came through) and give the workspace its next month.
 *
 * A BillingPayment row is written so the customer's payment history explains why
 * the period was extended. Its idempotency key is prefixed MANUAL: so the revenue
 * report can tell admin-recorded money apart from provider-collected money.
 */
app.post('/api/superadmin/workspaces/:id/mark-paid', requireSuperadmin, async (req, res) => {
  const user = getRequestUser(req)
  const id = String(req.params.id ?? '')
  const plan = String(req.body?.plan ?? '').trim().toUpperCase()
  const reason = String(req.body?.reason ?? '').trim().slice(0, 500)
  const reopen = req.body?.reopen !== false
  const extendFrom = String(req.body?.extendFrom ?? 'LATEST').trim().toUpperCase()
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  if (!BILLING_PLANS.includes(plan as typeof BILLING_PLANS[number])) return res.status(400).json({ message: 'Choose a valid subscription package.' })
  if (reason.length < 5) return res.status(400).json({ message: 'Enter a reason for recording this payment (at least 5 characters).' })
  if (!['LATEST', 'NOW'].includes(extendFrom)) return res.status(400).json({ message: 'Choose whether to extend from the current period end or from today.' })

  const existing = await prisma.organisation.findUnique({
    where: { id },
    select: { id: true, name: true, status: true, subscription: { select: { id: true, plan: true, status: true, currentPeriodEndsAt: true, trialEndsAt: true } } },
  })
  if (!existing) return res.status(404).json({ message: 'Workspace not found.' })
  if (existing.status === 'ARCHIVED') return res.status(409).json({ message: 'Restore this workspace from archive before recording a payment.' })
  if (!existing.subscription) return res.status(409).json({ message: 'This workspace has no subscription record yet.' })

  const amount = await platformPlanPrice(plan)
  const now = new Date()
  const subscription = existing.subscription
  const startFrom = extendFrom === 'NOW'
    ? now
    : [now, subscription.currentPeriodEndsAt, subscription.trialEndsAt].filter((date): date is Date => Boolean(date)).reduce((latest, date) => date > latest ? date : latest, now)
  const periodEndsAt = addOneMonth(startFrom)

  const result = await prisma.$transaction(async (transaction) => {
    const payment = await transaction.billingPayment.create({
      data: {
        organisationId: id, plan, amount: amount ?? 0, currency: 'KES', phone: 'manual', idempotencyKey: `MANUAL:${id}:${now.toISOString()}:${randomBytes(6).toString('hex')}`,
        status: 'PAID', statusDescription: `Recorded manually by ${user.email}: ${reason}`, paidAt: now, periodEndsAt,
      },
      select: { id: true, plan: true, amount: true, paidAt: true, periodEndsAt: true },
    })
    await transaction.subscription.update({ where: { organisationId: id }, data: { plan, status: 'ACTIVE', simulated: false, currentPeriodEndsAt: periodEndsAt } })
    const access = reopen
      ? await reopenWorkspaceAfterPayment(transaction, id, 'SUPERADMIN')
      : { reopenedFrom: null }
    await writeSuperadminAudit(req, user, 'WORKSPACE_MARKED_PAID', 'WORKSPACE', id, `Recorded a manual payment for ${existing.name ?? 'workspace'} on the ${plan} package.`, { reason, plan, previousPlan: subscription.plan, previousStatus: subscription.status, amount: amount ?? 0, extendFrom, periodEndsAt: periodEndsAt.toISOString(), reopenedFrom: access.reopenedFrom, paymentId: payment.id }, transaction)
    const workspace = await transaction.organisation.findUnique({ where: { id }, select: { id: true, status: true } })
    return { payment, workspaceStatus: workspace?.status ?? existing.status, reopenedFrom: access.reopenedFrom }
  })

  res.json({
    payment: { ...result.payment, amount: Number(result.payment.amount) },
    subscription: { plan, status: 'ACTIVE', currentPeriodEndsAt: periodEndsAt },
    workspaceStatus: result.workspaceStatus,
    reopenedFrom: result.reopenedFrom,
  })
})

app.post('/api/superadmin/workspaces/:id/suspend', requireSuperadmin, async (req, res) => {
  const user = getRequestUser(req)
  const id = String(req.params.id ?? '')
  const reason = String(req.body?.reason ?? '').trim().slice(0, 500)
  // BILLING holds are lifted by a confirmed payment; everything else needs a super-admin.
  const suspensionCode = req.body?.code === 'BILLING' ? 'BILLING' : 'POLICY'
  if (!reason || reason.length < 5) return res.status(400).json({ message: 'Enter a suspension reason (at least 5 characters).' })
  const existing = await prisma.organisation.findUnique({ where: { id }, select: { id: true, status: true } })
  if (!existing) return res.status(404).json({ message: 'Workspace not found.' })
  if (existing.status === 'ARCHIVED') return res.status(409).json({ message: 'Restore this workspace from archive before changing its access state.' })
  if (existing.status === 'SUSPENDED') return res.status(409).json({ message: 'This workspace is already suspended.' })
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const workspace = await prisma.$transaction(async (transaction) => {
    const updated = await transaction.organisation.update({ where: { id }, data: { status: 'SUSPENDED', suspendedAt: new Date(), suspendedByEmail: user.email, suspensionReason: reason, suspensionCode, restoredAt: null, restoredByEmail: null }, select: { id: true, status: true, suspendedAt: true, suspendedByEmail: true, suspensionReason: true, suspensionCode: true } })
    await writeSuperadminAudit(req, user, 'WORKSPACE_SUSPENDED', 'WORKSPACE', id, `Suspended workspace ${id}.`, { reason, code: suspensionCode }, transaction)
    return updated
  })
  res.json({ workspace })
})

app.post('/api/superadmin/workspaces/:id/approve', requireSuperadmin, async (req, res) => {
  const actor = getRequestUser(req)
  const id = String(req.params.id ?? '')
  const reason = String(req.body?.reason ?? '').trim().slice(0, 500)
  if (!actor) return res.status(401).json({ message: 'Unauthorized' })
  if (reason.length < 5) return res.status(400).json({ message: 'Enter an approval reason (at least 5 characters).' })
  const existing = await prisma.organisation.findUnique({ where: { id }, select: { id: true, name: true, status: true } })
  if (!existing) return res.status(404).json({ message: 'Workspace not found.' })
  if (existing.status !== 'PENDING') return res.status(409).json({ message: 'Only workspaces awaiting approval can be approved.' })
  const workspace = await prisma.$transaction(async (transaction) => {
    const updated = await transaction.organisation.update({ where: { id }, data: { status: 'ACTIVE' }, select: { id: true, name: true, status: true } })
    await writeSuperadminAudit(req, actor, 'WORKSPACE_APPROVED', 'WORKSPACE', id, `Approved workspace ${existing.name ?? id}.`, { reason }, transaction)
    return updated
  })
  res.json({ workspace })
})

app.post('/api/superadmin/workspaces/:id/restore', requireSuperadmin, async (req, res) => {
  const user = getRequestUser(req)
  const id = String(req.params.id ?? '')
  const existing = await prisma.organisation.findUnique({ where: { id }, select: { id: true, status: true } })
  if (!existing) return res.status(404).json({ message: 'Workspace not found.' })
  if (existing.status !== 'SUSPENDED') return res.status(409).json({ message: 'This workspace is not suspended.' })
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const workspace = await prisma.$transaction(async (transaction) => {
    const updated = await transaction.organisation.update({ where: { id }, data: { status: 'ACTIVE', restoredAt: new Date(), restoredByEmail: user.email }, select: { id: true, status: true, restoredAt: true, restoredByEmail: true } })
    await writeSuperadminAudit(req, user, 'WORKSPACE_RESTORED', 'WORKSPACE', id, `Restored workspace ${id}.`, undefined, transaction)
    return updated
  })
  res.json({ workspace })
})

app.post('/api/superadmin/workspaces/:id/archive', requireSuperadmin, async (req, res) => {
  const user = getRequestUser(req)
  const id = String(req.params.id ?? '')
  const reason = String(req.body?.reason ?? '').trim().slice(0, 500)
  if (!reason || reason.length < 5) return res.status(400).json({ message: 'Enter an archive reason (at least 5 characters).' })
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const existing = await prisma.organisation.findUnique({ where: { id }, select: { id: true, name: true, status: true } })
  if (!existing) return res.status(404).json({ message: 'Workspace not found.' })
  if (existing.status === 'ARCHIVED') return res.status(409).json({ message: 'This workspace is already archived.' })
  const workspace = await prisma.$transaction(async (transaction) => {
    const updated = await transaction.organisation.update({ where: { id }, data: { status: 'ARCHIVED', statusBeforeArchive: existing.status, archivedAt: new Date(), archivedByEmail: user.email, archiveReason: reason, unarchivedAt: null, unarchivedByEmail: null }, select: { id: true, name: true, status: true, archivedAt: true, archivedByEmail: true, archiveReason: true, statusBeforeArchive: true } })
    const memberIds = await transaction.user.findMany({ where: { OR: [{ activeOrganisationId: id }, { ownedOrganisation: { is: { id } } }] }, select: { id: true } })
    if (memberIds.length) await transaction.session.deleteMany({ where: { userId: { in: memberIds.map((member) => member.id) } } })
    await writeSuperadminAudit(req, user, 'WORKSPACE_ARCHIVED', 'WORKSPACE', id, `Archived workspace ${existing.name ?? id}.`, { reason, previousStatus: existing.status }, transaction)
    return updated
  })
  res.json({ workspace })
})

app.post('/api/superadmin/workspaces/:id/unarchive', requireSuperadmin, async (req, res) => {
  const user = getRequestUser(req)
  const id = String(req.params.id ?? '')
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const existing = await prisma.organisation.findUnique({ where: { id }, select: { id: true, name: true, status: true, statusBeforeArchive: true } })
  if (!existing) return res.status(404).json({ message: 'Workspace not found.' })
  if (existing.status !== 'ARCHIVED') return res.status(409).json({ message: 'This workspace is not archived.' })
  const restoredStatus = existing.statusBeforeArchive === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE'
  const workspace = await prisma.$transaction(async (transaction) => {
    const updated = await transaction.organisation.update({ where: { id }, data: { status: restoredStatus, unarchivedAt: new Date(), unarchivedByEmail: user.email, statusBeforeArchive: null }, select: { id: true, name: true, status: true, unarchivedAt: true, unarchivedByEmail: true } })
    await writeSuperadminAudit(req, user, 'WORKSPACE_UNARCHIVED', 'WORKSPACE', id, `Restored archived workspace ${existing.name ?? id}.`, { restoredStatus }, transaction)
    return updated
  })
  res.json({ workspace })
})

app.post('/api/superadmin/workspaces/:id/permanent-delete', requireSuperadmin, async (req, res) => {
  const user = getRequestUser(req)
  const id = String(req.params.id ?? '')
  const confirmName = String(req.body?.confirmName ?? '')
  const reason = String(req.body?.reason ?? '').trim().slice(0, 500)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  if (reason.length < 10) return res.status(400).json({ message: 'Enter a deletion reason (at least 10 characters).' })

  const organisation = await prisma.organisation.findUnique({
    where: { id },
    select: {
      id: true, name: true, status: true, ownerId: true, logoUrl: true,
      activeUsers: { select: { id: true } },
      jobs: { select: { attachments: { select: { storageKey: true } } } },
      subscription: { select: { plan: true, status: true, trialEndsAt: true, trialQuotesUsed: true, trialInvoicesUsed: true } },
    },
  })
  if (!organisation) return res.status(404).json({ message: 'Workspace not found.' })
  if (organisation.status !== 'ARCHIVED') return res.status(409).json({ message: 'Archive this workspace before permanently deleting it.' })
  const expectedName = organisation.name ?? 'Unnamed workspace'
  if (confirmName !== expectedName) return res.status(400).json({ message: 'The typed workspace name does not match exactly.' })

  const affectedUserIds = [...new Set([organisation.ownerId, ...organisation.activeUsers.map((member) => member.id)])]
  const attachmentKeys = organisation.jobs.flatMap((job) => job.attachments.map((attachment) => attachment.storageKey))
  const deletedCounts = await prisma.$transaction(async (transaction) => {
    const [quotes, invoices, payments, jobs, customers] = await Promise.all([
      transaction.quote.count({ where: { organisationId: id } }),
      transaction.invoice.count({ where: { organisationId: id } }),
      transaction.payment.count({ where: { organisationId: id } }),
      transaction.job.count({ where: { organisationId: id } }),
      transaction.customer.count({ where: { organisationId: id } }),
    ])

    // Remove workspace membership and revoke sessions, while retaining user accounts so a team
    // member who also owns another workspace is not accidentally deleted.
    await transaction.user.updateMany({ where: { id: { in: affectedUserIds }, activeOrganisationId: id }, data: { activeOrganisationId: null } })
    await transaction.session.deleteMany({ where: { userId: { in: affectedUserIds } } })

    // Delete restricted dependents before customers. Cascades remove their lines, delivery rows,
    // payment attempts, refunds, allocations, and reconciliation history.
    await transaction.invoice.deleteMany({ where: { organisationId: id } })
    await transaction.quote.deleteMany({ where: { organisationId: id } })
    await transaction.job.deleteMany({ where: { organisationId: id } })
    await transaction.customer.deleteMany({ where: { organisationId: id } })

    // The trial counter is monotonic so deletes cannot reopen quota. Permanent deletion is the
    // exception: the documents it counted are gone, so the owner starts clean instead of
    // holding a spent trial on the workspace they create next.
    if (organisation.subscription) await resetOwnerTrialAfterDeletion(transaction, organisation.ownerId, organisation.subscription)

    await writeSuperadminAudit(req, user, 'WORKSPACE_PERMANENTLY_DELETED', 'WORKSPACE', id, `Permanently deleted archived workspace ${expectedName}.`, { reason, confirmName, ownerId: organisation.ownerId, quotes, invoices, payments, jobs, customers, trialReset: Boolean(organisation.subscription) }, transaction)
    await transaction.organisation.delete({ where: { id } })
    return { quotes, invoices, payments, jobs, customers }
  })

  // Remove locally stored logo and job files only when each resolved path remains inside UPLOADS_DIR.
  const uploadsRoot = resolve(uploadsDir)
  const storedPaths: string[] = []
  if (organisation.logoUrl?.startsWith('/uploads/')) {
    const logoPath = resolve(uploadsRoot, organisation.logoUrl.slice('/uploads/'.length))
    if (logoPath.startsWith(`${uploadsRoot}${sep}`)) storedPaths.push(logoPath)
  }
  for (const key of attachmentKeys) {
    if (basename(key) !== key || key.includes('..')) continue
    const attachmentPath = resolve(uploadsRoot, 'job-attachments', key)
    if (attachmentPath.startsWith(`${uploadsRoot}${sep}`)) storedPaths.push(attachmentPath)
  }
  const cleanupResults = await Promise.allSettled(storedPaths.map((path) => unlink(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error
  })))
  const storageCleanupPending = cleanupResults.filter((result) => result.status === 'rejected').length
  if (storageCleanupPending > 0) console.error(JSON.stringify({ event: 'workspace_delete_storage_cleanup_incomplete', organisationId: id, failures: storageCleanupPending }))

  res.json({ deleted: true, deletedCounts, storageCleanupPending })
})

app.get('/api/superadmin/quotes', requireSuperadmin, async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query?.limit ?? 50), 1), 200)
  const offset = Math.max(Number(req.query?.offset ?? 0), 0)

  const [quotes, totalCount] = await Promise.all([
    prisma.quote.findMany({
      orderBy: { createdAt: 'desc' },
      take: limit,
      skip: offset,
      select: {
        id: true,
        documentNumber: true,
        status: true,
        currency: true,
        total: true,
        createdAt: true,
        organisation: { select: { id: true, name: true } },
        customer: { select: { name: true } },
      },
    }),
    prisma.quote.count(),
  ])

  res.json({
    quotes: quotes.map((q) => ({
      id: q.id,
      documentNumber: q.documentNumber,
      status: q.status,
      currency: q.currency,
      total: Number(q.total),
      createdAt: q.createdAt,
      organisation: q.organisation,
      customer: q.customer,
    })),
    totalCount,
    hasMore: offset + limit < totalCount,
  })
})

app.get('/api/superadmin/audit', requireSuperadmin, async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query?.limit ?? 50), 1), 100)
  const offset = Math.max(Number(req.query?.offset ?? 0), 0)
  const search = String(req.query?.q ?? '').trim().slice(0, 120)
  const where = search ? {
    OR: [
      { actorEmail: { contains: search, mode: 'insensitive' as const } },
      { action: { contains: search, mode: 'insensitive' as const } },
      { targetType: { contains: search, mode: 'insensitive' as const } },
      { targetId: { contains: search, mode: 'insensitive' as const } },
      { summary: { contains: search, mode: 'insensitive' as const } },
    ],
  } : {}
  const [events, totalCount] = await Promise.all([
    prisma.superadminAuditEvent.findMany({ where, orderBy: { createdAt: 'desc' }, take: limit, skip: offset, select: { id: true, actorEmail: true, action: true, targetType: true, targetId: true, summary: true, metadata: true, ipAddress: true, userAgent: true, createdAt: true } }),
    prisma.superadminAuditEvent.count({ where }),
  ])
  res.json({ events, totalCount, hasMore: offset + limit < totalCount })
})

app.get('/api/superadmin/users', requireSuperadmin, async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query?.limit ?? 50), 1), 100)
  const offset = Math.max(Number(req.query?.offset ?? 0), 0)
  const search = String(req.query?.q ?? '').trim().slice(0, 120)
  const where = search ? { OR: [
    { name: { contains: search, mode: 'insensitive' as const } },
    { email: { contains: search, mode: 'insensitive' as const } },
    { role: { contains: search, mode: 'insensitive' as const } },
    { activeOrganisation: { is: { name: { contains: search, mode: 'insensitive' as const } } } },
    { ownedOrganisation: { is: { name: { contains: search, mode: 'insensitive' as const } } } },
  ] } : {}
  const [users, totalCount] = await Promise.all([
    prisma.user.findMany({ where, orderBy: { createdAt: 'desc' }, take: limit, skip: offset, select: {
      id: true, name: true, email: true, role: true, mfaEnabled: true, createdAt: true,
      activeOrganisation: { select: { id: true, name: true, status: true } },
      ownedOrganisation: { select: { id: true, name: true, status: true } },
    } }),
    prisma.user.count({ where }),
  ])
  const userIds = users.map((account) => account.id)
  const counts = userIds.length ? await prisma.session.groupBy({ by: ['userId'], where: { userId: { in: userIds }, expiresAt: { gt: new Date() } }, _count: { _all: true } }) : []
  const countByUser = new Map(counts.map((row) => [row.userId, row._count._all]))
  res.json({ users: users.map(({ activeOrganisation, ownedOrganisation, ...account }) => ({ ...account, workspace: activeOrganisation ?? ownedOrganisation, activeSessionCount: countByUser.get(account.id) ?? 0 })), totalCount, hasMore: offset + limit < totalCount })
})

app.get('/api/superadmin/users/:id/sessions', requireSuperadmin, async (req, res) => {
  const id = String(req.params.id ?? '')
  const target = await prisma.user.findUnique({ where: { id }, select: { id: true, name: true, email: true } })
  if (!target) return res.status(404).json({ message: 'User not found.' })
  const sessions = await prisma.session.findMany({ where: { userId: id, expiresAt: { gt: new Date() } }, orderBy: { lastSeenAt: 'desc' }, select: { id: true, createdAt: true, expiresAt: true, deviceType: true, deviceLabel: true, ipAddress: true, lastSeenAt: true, mfaVerifiedAt: true } })
  const actor = getRequestUser(req)
  if (actor) await writeSuperadminAudit(req, actor, 'USER_SESSIONS_VIEWED', 'USER', id, `Viewed active sessions for ${target.email}.`)
  res.json({ user: target, sessions })
})

app.delete('/api/superadmin/users/:userId/sessions/:sessionId', requireSuperadmin, async (req, res) => {
  const actor = getRequestUser(req)
  const userId = String(req.params.userId ?? '')
  const sessionId = String(req.params.sessionId ?? '')
  const reason = String(req.body?.reason ?? '').trim().slice(0, 500)
  if (!reason || reason.length < 5) return res.status(400).json({ message: 'Enter a reason of at least 5 characters.' })
  if (!actor) return res.status(401).json({ message: 'Unauthorized' })
  if (actor.id === userId) return res.status(409).json({ message: 'Use Sign out to end your own current admin session.' })
  const targetSession = await prisma.session.findFirst({ where: { id: sessionId, userId, expiresAt: { gt: new Date() } }, select: { id: true } })
  if (!targetSession) return res.status(404).json({ message: 'Active session not found.' })
  await prisma.$transaction(async (transaction) => {
    await transaction.session.delete({ where: { id: sessionId } })
    await writeSuperadminAudit(req, actor, 'USER_SESSION_REVOKED', 'SESSION', sessionId, `Revoked an active session for user ${userId}.`, { reason, userId }, transaction)
  })
  res.json({ revoked: true })
})

app.post('/api/superadmin/users/:id/revoke-sessions', requireSuperadmin, async (req, res) => {
  const actor = getRequestUser(req)
  const id = String(req.params.id ?? '')
  const reason = String(req.body?.reason ?? '').trim().slice(0, 500)
  if (!reason || reason.length < 5) return res.status(400).json({ message: 'Enter a reason of at least 5 characters.' })
  if (!actor) return res.status(401).json({ message: 'Unauthorized' })
  if (actor.id === id) return res.status(409).json({ message: 'Use Sign out to end your own current admin session.' })
  const target = await prisma.user.findUnique({ where: { id }, select: { id: true, email: true } })
  if (!target) return res.status(404).json({ message: 'User not found.' })
  const result = await prisma.$transaction(async (transaction) => {
    const removed = await transaction.session.deleteMany({ where: { userId: id, expiresAt: { gt: new Date() } } })
    if (removed.count > 0) await writeSuperadminAudit(req, actor, 'USER_SESSIONS_REVOKED', 'USER', id, `Revoked ${removed.count} active session(s) for ${target.email}.`, { reason, count: removed.count }, transaction)
    return removed
  })
  res.json({ revokedCount: result.count })
})

// Promote a user to SUPERADMIN (only a superadmin can do this)
app.post('/api/superadmin/promote', requireSuperadmin, async (req, res) => {
  const actor = getRequestUser(req)
  const email = String(req.body?.email ?? '').trim().toLowerCase()
  if (!email) return res.status(400).json({ message: 'Email is required.' })

  const user = await prisma.user.findUnique({ where: { email } })
  if (!user) return res.status(404).json({ message: 'User not found.' })
  if (user.role === 'SUPERADMIN') return res.status(409).json({ message: 'This user is already a super-admin.' })
  if (!actor) return res.status(401).json({ message: 'Unauthorized' })

  const updated = await prisma.$transaction(async (transaction) => {
    const promoted = await transaction.user.update({ where: { id: user.id }, data: { role: 'SUPERADMIN' }, select: { id: true, name: true, email: true, role: true } })
    await writeSuperadminAudit(req, actor, 'USER_PROMOTED_TO_SUPERADMIN', 'USER', user.id, `Promoted ${user.email} to super-admin.`, undefined, transaction)
    return promoted
  })
  res.json({ user: updated })
})

// ---- Resend webhook handler ----
// Public endpoint (no auth) — verifies Svix signature and processes delivery events.
type ResendWebhookPayload = { type?: string; data?: { email_id?: string; event_id?: string; created_at?: string } }

async function applyResendWebhookEvent(webhookEventId: string, payload: ResendWebhookPayload) {
  try {
    const emailId = payload.data?.email_id
    if (emailId) {
      const [quoteDelivery, invoiceDelivery, receiptDelivery] = await Promise.all([
        prisma.quoteDelivery.findFirst({ where: { providerMessageId: emailId }, select: { id: true, status: true, sentAt: true } }),
        prisma.invoiceDelivery.findFirst({ where: { providerMessageId: emailId }, select: { id: true, status: true, sentAt: true } }),
        prisma.receiptDelivery.findFirst({ where: { providerMessageId: emailId }, select: { id: true, status: true, sentAt: true } }),
      ])
      const now = new Date()
      const updates: Promise<unknown>[] = []
      for (const delivery of [quoteDelivery, invoiceDelivery, receiptDelivery]) {
        if (!delivery) continue
        switch (payload.type) {
          case 'email.sent':
            if (delivery.status === 'PENDING') updates.push(delivery === quoteDelivery
              ? prisma.quoteDelivery.update({ where: { id: delivery.id }, data: { status: 'SENT', sentAt: delivery.sentAt ?? now } })
              : delivery === invoiceDelivery
                ? prisma.invoiceDelivery.update({ where: { id: delivery.id }, data: { status: 'SENT', sentAt: delivery.sentAt ?? now } })
                : prisma.receiptDelivery.update({ where: { id: delivery.id }, data: { status: 'SENT', sentAt: delivery.sentAt ?? now } }))
            break
          case 'email.delivered':
            updates.push(delivery === quoteDelivery
              ? prisma.quoteDelivery.update({ where: { id: delivery.id }, data: { status: 'DELIVERED', deliveredAt: now } })
              : delivery === invoiceDelivery
                ? prisma.invoiceDelivery.update({ where: { id: delivery.id }, data: { status: 'DELIVERED', deliveredAt: now } })
                : prisma.receiptDelivery.update({ where: { id: delivery.id }, data: { status: 'DELIVERED', deliveredAt: now } }))
            break
          case 'email.bounced':
            updates.push(delivery === quoteDelivery
              ? prisma.quoteDelivery.update({ where: { id: delivery.id }, data: { status: 'BOUNCED', bouncedAt: now, errorMessage: 'Email bounced.' } })
              : delivery === invoiceDelivery
                ? prisma.invoiceDelivery.update({ where: { id: delivery.id }, data: { status: 'BOUNCED', bouncedAt: now, errorMessage: 'Email bounced.' } })
                : prisma.receiptDelivery.update({ where: { id: delivery.id }, data: { status: 'BOUNCED', errorMessage: 'Email bounced.' } }))
            break
          // The provider accepted the request but never sent the message, usually
          // because the address is on a suppression list after an earlier bounce.
          // Without this the delivery sits on "Sent" forever and the customer
          // never hears anything, with nothing on screen to explain why.
          case 'email.suppressed':
            updates.push(delivery === quoteDelivery
              ? prisma.quoteDelivery.update({ where: { id: delivery.id }, data: { status: 'SUPPRESSED', suppressedAt: now, errorMessage: 'The email provider did not send this message because the recipient address is on a suppression list, usually after an earlier bounce. Verify the address and resend.' } })
              : delivery === invoiceDelivery
                ? prisma.invoiceDelivery.update({ where: { id: delivery.id }, data: { status: 'SUPPRESSED', suppressedAt: now, errorMessage: 'The email provider did not send this message because the recipient address is on a suppression list, usually after an earlier bounce. Verify the address and resend.' } })
                : prisma.receiptDelivery.update({ where: { id: delivery.id }, data: { status: 'SUPPRESSED', suppressedAt: now, errorMessage: 'The email provider did not send this message because the recipient address is on a suppression list, usually after an earlier bounce. Verify the address and resend.' } }))
            break
          default:
            break
        }
      }
      await Promise.all(updates)
    }
    await prisma.webhookEvent.update({ where: { id: webhookEventId }, data: { processingStatus: 'PROCESSED', processingError: null, processedAt: new Date() } })
    return { ok: true as const }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Webhook processing failed.'
    await prisma.webhookEvent.update({ where: { id: webhookEventId }, data: { processingStatus: 'FAILED', processingError: message.slice(0, 1000) } }).catch(() => {})
    console.error(`[webhook] Event ${webhookEventId} processing failed.`)
    return { ok: false as const }
  }
}

app.post('/api/webhooks/resend', async (req, res) => {
  const webhookSecret = process.env.RESEND_WEBHOOK_SECRET
  if (!webhookSecret) {
    console.error('[webhook] RESEND_WEBHOOK_SECRET is not configured.')
    return res.status(503).json({ message: 'Webhook verification is not configured.' })
  }

  const rawBody = (req as Request & { rawBody?: Buffer }).rawBody
  if (!rawBody) {
    return res.status(400).json({ message: 'Missing request body.' })
  }

  // Svix signature headers (Resend uses Svix under the hood).
  // Svix sends the message id in `svix-id`; some versions also send
  // `svix-msg-id`. Accept either so the event id is never missed.
  const svixSignature = req.headers['svix-signature'] as string | undefined
  const svixTimestamp = req.headers['svix-timestamp'] as string | undefined
  const svixMsgId = (req.headers['svix-id'] ?? req.headers['svix-msg-id']) as string | undefined

  if (!svixSignature || !svixTimestamp || !svixMsgId) {
    return res.status(401).json({ message: 'Missing Svix signature headers.' })
  }

  // Verify the signature.
  //
  // Svix signs `${msg_id}.${timestamp}.${raw_body}` with HMAC-SHA256 and sends
  // the result base64-encoded in the `svix-signature` header, prefixed with the
  // key version ("v1,"). Several signatures may be listed, space separated.
  //
  // The signing secret is delivered as `whsec_<base64>`. The base64 part is the
  // actual key: it must be decoded and used as the raw HMAC key, not passed
  // through as a literal string. Using the literal string produced a different
  // signature on every request, so every event was rejected and the app never
  // learned the fate of any email.
  const signedContent = Buffer.from(`${svixMsgId}.${svixTimestamp}.${rawBody.toString()}`, 'utf8')

  let signingKey: Buffer
  try {
    const secretBody = webhookSecret.startsWith('whsec_') ? webhookSecret.slice('whsec_'.length) : webhookSecret
    const decoded = Buffer.from(secretBody, 'base64')
    // A valid base64 secret decodes to bytes. If it does not (an unexpected
    // format), fall back to the literal secret so verification can still run.
    signingKey = decoded.length > 0 ? decoded : Buffer.from(webhookSecret, 'utf8')
  } catch {
    signingKey = Buffer.from(webhookSecret, 'utf8')
  }

  const expectedSignature = createHmac('sha256', signingKey).update(signedContent).digest('base64')

  const signatures = svixSignature.split(' ').map((sig) => {
    const parts = sig.split(',')
    return parts.length === 2 && parts[0] === 'v1' ? parts[1] : null
  }).filter((sig): sig is string => sig !== null)

  const signatureMatches = signatures.some((sig) => {
    // Timing-safe comparison of the provided signature against the expected one.
    const a = Buffer.from(sig, 'utf8')
    const b = Buffer.from(expectedSignature, 'utf8')
    if (a.length !== b.length) return false
    return timingSafeEqual(a, b)
  })

  if (!signatureMatches) {
    return res.status(401).json({ message: 'Invalid webhook signature.' })
  }

  // Check timestamp freshness (prevent replay — 5 minute window)
  const timestampMs = Number(svixTimestamp) * 1000
  if (Number.isNaN(timestampMs) || Math.abs(Date.now() - timestampMs) > 5 * 60 * 1000) {
    return res.status(401).json({ message: 'Webhook timestamp is stale.' })
  }

  const payload = req.body as { type?: string; data?: { email_id?: string; event_id?: string; created_at?: string } }

  if (!payload || !payload.type) {
    return res.status(400).json({ message: 'Invalid webhook payload.' })
  }

  const eventType = payload.type
  const eventId = svixMsgId // Svix msg-id is the unique event identifier

  // Treat already-processed events as duplicates, but allow Resend to retry a failed event.
  let webhookEvent = await prisma.webhookEvent.findUnique({ where: { eventId } })
  if (webhookEvent?.processingStatus === 'PROCESSED') return res.status(200).json({ message: 'Event already processed.' })
  if (webhookEvent) {
    if (webhookEvent.processingStatus !== 'FAILED') return res.status(202).json({ message: 'Event processing is already in progress.' })
    const claimed = await prisma.webhookEvent.updateMany({ where: { id: webhookEvent.id, processingStatus: 'FAILED' }, data: { processingStatus: 'PROCESSING', processingError: null } })
    if (claimed.count === 0) return res.status(202).json({ message: 'Event processing is already in progress.' })
    webhookEvent = await prisma.webhookEvent.findUniqueOrThrow({ where: { id: webhookEvent.id } })
  } else {
    try {
      webhookEvent = await prisma.webhookEvent.create({
        data: { source: 'resend', eventId, eventType, payload: payload as object, processingStatus: 'PROCESSING' },
      })
    } catch {
      // A concurrent request may have created the event; let the provider retry if it failed.
      const concurrent = await prisma.webhookEvent.findUnique({ where: { eventId } })
      if (!concurrent || concurrent.processingStatus === 'PROCESSED') return res.status(200).json({ message: 'Event already processed.' })
      if (concurrent.processingStatus !== 'FAILED') return res.status(202).json({ message: 'Event processing is already in progress.' })
      const claimed = await prisma.webhookEvent.updateMany({ where: { id: concurrent.id, processingStatus: 'FAILED' }, data: { processingStatus: 'PROCESSING', processingError: null } })
      if (claimed.count === 0) return res.status(202).json({ message: 'Event processing is already in progress.' })
      webhookEvent = await prisma.webhookEvent.findUniqueOrThrow({ where: { id: concurrent.id } })
    }
  }
  const result = await applyResendWebhookEvent(webhookEvent.id, payload)
  if (!result.ok) return res.status(500).json({ message: 'Webhook processing failed; retry is safe.' })
  return res.status(200).json({ message: 'Event processed.' })
})

// ---- Stage 14: Jobs ----

const VALID_JOB_STATUSES = ['PLANNED', 'IN_PROGRESS', 'COMPLETED', 'ON_HOLD', 'CANCELLED']
const VALID_COST_CATEGORIES = ['MATERIALS', 'LABOR', 'SUPPLIER', 'TRANSPORT', 'OTHER']
const VALID_JOB_STATUS_TRANSITIONS: Record<string, string[]> = {
  PLANNED: ['IN_PROGRESS', 'ON_HOLD', 'CANCELLED'],
  IN_PROGRESS: ['ON_HOLD', 'COMPLETED', 'CANCELLED'],
  ON_HOLD: ['PLANNED', 'IN_PROGRESS', 'CANCELLED'],
  COMPLETED: ['IN_PROGRESS'],
  CANCELLED: ['PLANNED'],
}
const VALID_PAYMENT_METHODS = ['CASH', 'BANK_TRANSFER', 'MOBILE_MONEY', 'CARD', 'OTHER']
const VALID_INVOICE_STATUSES = ['DRAFT', 'SENT', 'PARTIALLY_PAID', 'PAID', 'OVERDUE', 'CANCELLED']
const PUBLIC_INVOICE_STATUSES = ['SENT', 'PARTIALLY_PAID', 'PAID', 'OVERDUE']

function serializePublicInvoice(invoice: any) {
  if (!invoice || !PUBLIC_INVOICE_STATUSES.includes(invoice.status)) return null
  const lines = Array.isArray(invoice.lineItems) ? invoice.lineItems : []
  return {
    invoiceNumber: invoice.invoiceNumber,
    status: invoice.status,
    currency: invoice.currency,
    subtotal: Number(invoice.subtotal),
    taxTotal: Number(invoice.taxTotal),
    total: Number(invoice.total),
    amountPaid: Number(invoice.amountPaid),
    balanceDue: Number(invoice.balanceDue),
    issueDate: invoice.issueDate,
    dueDate: invoice.dueDate,
    lineItems: lines.map((line: any) => ({ description: String(line.description ?? ''), quantity: Number(line.quantity ?? 0), unit: String(line.unit ?? 'unit'), unitPrice: Number(line.unitPrice ?? 0), taxRate: line.taxRate === null || line.taxRate === undefined ? null : Number(line.taxRate) })),
  }
}

app.get('/api/public/jobs/:token', publicRateLimit, async (req, res) => {
  const token = String(req.params.token ?? '')
  if (token.length < 32 || token.length > 128) return res.status(404).json({ message: 'Progress page not found.' })
  const job = await prisma.job.findUnique({
    where: { progressTokenHash: hashToken(token) },
    select: {
      title: true, status: true, updatedAt: true, organisationId: true,
      organisation: { select: { name: true } },
      milestones: { where: { customerVisible: true }, orderBy: { position: 'asc' }, select: { id: true, title: true, dueDate: true, completedAt: true } },
      quote: { select: { id: true, documentNumber: true, status: true, publicToken: true } },
      invoices: { where: { status: { in: PUBLIC_INVOICE_STATUSES as never[] } }, orderBy: { updatedAt: 'desc' }, take: 1, select: { invoiceNumber: true, status: true, currency: true, subtotal: true, taxTotal: true, total: true, amountPaid: true, balanceDue: true, issueDate: true, dueDate: true, lineItems: true } },
    },
  })
  if (!job) return res.status(404).json({ message: 'Progress page not found.' })
  if (!await workspaceIsActive(job.organisationId)) return res.status(404).json({ message: 'Progress page not found.' })
  return res.json({ job: { ...job, quote: job.quote ? { documentNumber: job.quote.documentNumber } : null, quoteStatus: job.quote?.status ?? null, conversationAvailable: Boolean(job.quote), invoice: serializePublicInvoice(job.invoices[0]) } })
})

app.get('/api/public/jobs/:token/messages', publicRateLimit, async (req, res) => {
  const token = String(req.params.token ?? '')
  if (token.length < 32 || token.length > 128) return res.status(404).json({ message: 'Conversation is not available.' })
  const job = await prisma.job.findUnique({ where: { progressTokenHash: hashToken(token) }, select: { quoteId: true, organisationId: true } })
  if (!job?.quoteId) return res.status(404).json({ message: 'Conversation is not available.' })
  if (!await workspaceIsActive(job.organisationId)) return res.status(404).json({ message: 'Conversation is not available.' })
  const messages = await prisma.quoteMessage.findMany({ where: { quoteId: job.quoteId }, orderBy: { createdAt: 'asc' }, take: 100, include: quoteMessageInclude() })
  return res.json({ messages })
})

// The project thread shares the same attachment store as the quote thread.
app.post('/api/public/jobs/:token/messages/attachments', publicRateLimit, async (req, res) => {
  const token = String(req.params.token ?? '')
  if (token.length < 32 || token.length > 128) return res.status(404).json({ message: 'Conversation is not available.' })
  const content = String(req.body?.content ?? '').trim()
  if (!content || content.length > 4000) return res.status(400).json({ message: 'Write a message up to 4,000 characters.' })
  const job = await prisma.job.findUnique({ where: { progressTokenHash: hashToken(token) }, select: { quoteId: true, organisationId: true, customer: { select: { id: true, name: true } } } })
  if (!job?.quoteId) return res.status(404).json({ message: 'Conversation is not available.' })
  if (!await workspaceIsActive(job.organisationId)) return res.status(404).json({ message: 'Conversation is not available.' })
  const quote = await prisma.quote.findFirst({ where: { id: job.quoteId, organisationId: job.organisationId }, select: { id: true, ownerId: true, status: true } })
  if (!quote) return res.status(404).json({ message: 'Conversation is not available.' })
  if (quote.status === 'EXPIRED') return res.status(409).json({ message: 'This conversation is read-only because the quote has expired.' })

  const parsed = parseQuoteAttachment(req.body)
  if ('error' in parsed) return res.status(parsed.status).json({ message: parsed.error })

  let storageKey: string | null = null
  try {
    storageKey = await saveQuoteAttachmentFile(parsed.value)
    const created = await prisma.$transaction(async (tx) => {
      const message = await tx.quoteMessage.create({
        data: { quoteId: quote.id, organisationId: job.organisationId, authorType: 'CUSTOMER', authorName: job.customer.name, content },
        include: quoteMessageInclude(),
      })
      await tx.quoteMessageAttachment.create({
        data: {
          quoteMessageId: message.id,
          storageKey: storageKey as string,
          originalFilename: parsed.value.originalFilename,
          mimeType: parsed.value.mimeType,
          sizeBytes: parsed.value.buffer.length,
          uploadedBy: job.customer.id,
          uploaderName: job.customer.name,
        },
      })
      await tx.notification.create({ data: { recipientUserId: quote.ownerId, organisationId: job.organisationId, quoteId: quote.id, quoteMessageId: message.id, type: 'QUOTE_MESSAGE', title: 'New project message', body: `${job.customer.name} sent a message about the project.`, sourceKey: `quote-message:${message.id}` } })
      return message
    })
    await createAndBroadcastNotification({
      recipientUserId: quote.ownerId,
      organisationId: job.organisationId,
      type: 'QUOTE_MESSAGE',
      title: 'New project message',
      body: `${job.customer.name} sent a message about the project.`,
      sourceKey: `quote-message:${created.id}`,
      quoteId: quote.id,
      quoteMessageId: created.id,
    }).catch(() => null)
    publishToOrganisation(job.organisationId, 'inbox-message', {
      channel: 'QUOTE',
      externalKey: job.customer.name,
      subject: job.customer.name,
      preview: content.slice(0, 160),
    })
    return res.status(201).json({ message: created })
  } catch {
    if (storageKey) await unlink(join(quotePrivateUploadsDir, storageKey)).catch(() => {})
    return res.status(500).json({ message: 'Could not share that file.' })
  }
})

app.get('/api/public/jobs/:token/messages/attachments/:attachmentId', publicRateLimit, async (req, res) => {
  const token = String(req.params.token ?? '')
  if (token.length < 32 || token.length > 128) return res.status(404).json({ message: 'Attachment not found.' })
  const job = await prisma.job.findUnique({ where: { progressTokenHash: hashToken(token) }, select: { quoteId: true, organisationId: true } })
  if (!job?.quoteId) return res.status(404).json({ message: 'Attachment not found.' })
  if (!await workspaceIsActive(job.organisationId)) return res.status(404).json({ message: 'Attachment not found.' })
  const attachment = await prisma.quoteMessageAttachment.findFirst({
    where: { id: String(req.params.attachmentId), quoteMessage: { quoteId: job.quoteId } },
  })
  if (!attachment) return res.status(404).json({ message: 'Attachment not found.' })
  return res.download(join(quotePrivateUploadsDir, attachment.storageKey), attachment.originalFilename, (error) => {
    if (error && !res.headersSent) res.status(404).json({ message: 'Attachment file is unavailable.' })
  })
})

app.post('/api/public/jobs/:token/messages', publicRateLimit, async (req, res) => {
  const token = String(req.params.token ?? '')
  if (token.length < 32 || token.length > 128) return res.status(404).json({ message: 'Conversation is not available.' })
  const content = String(req.body?.content ?? '').trim()
  if (!content || content.length > 4000) return res.status(400).json({ message: 'Write a message up to 4,000 characters.' })
  const job = await prisma.job.findUnique({ where: { progressTokenHash: hashToken(token) }, select: { quoteId: true, organisationId: true, customer: { select: { name: true } } } })
  if (!job?.quoteId) return res.status(404).json({ message: 'Conversation is not available.' })
  if (!await workspaceIsActive(job.organisationId)) return res.status(404).json({ message: 'Conversation is not available.' })
  const quote = await prisma.quote.findFirst({ where: { id: job.quoteId, organisationId: job.organisationId }, select: { id: true, ownerId: true, status: true } })
  if (!quote) return res.status(404).json({ message: 'Conversation is not available.' })
  if (quote.status === 'EXPIRED') return res.status(409).json({ message: 'This conversation is read-only because the quote has expired.' })
  const created = await prisma.$transaction(async (tx) => {
    const message = await tx.quoteMessage.create({ data: { quoteId: quote.id, organisationId: job.organisationId, authorType: 'CUSTOMER', authorName: job.customer.name, content } })
    await tx.notification.create({ data: { recipientUserId: quote.ownerId, organisationId: job.organisationId, quoteId: quote.id, quoteMessageId: message.id, type: 'QUOTE_MESSAGE', title: 'New project message', body: `${job.customer.name} sent a message about the project.`, sourceKey: `quote-message:${message.id}` } })
    return message

  })
  await createAndBroadcastNotification({
    recipientUserId: quote.ownerId,
    organisationId: job.organisationId,
    type: 'QUOTE_MESSAGE',
    title: 'New project message',
    body: `${job.customer.name} sent a message about the project.`,
    sourceKey: `quote-message:${created.id}`,
    quoteId: quote.id,
    quoteMessageId: created.id,
  }).catch(() => null)
  publishToOrganisation(job.organisationId, 'inbox-message', {
    channel: 'QUOTE',
    externalKey: job.customer.name,
    subject: job.customer.name,
    preview: content.slice(0, 160),
  })
  return res.status(201).json({ message: created })
})

function serializeJob(job: any) {
  return {
    ...job,
    costs: Array.isArray(job.costs) ? job.costs.map((c: any) => ({ ...c, amount: Number(c.amount) })) : job.costs,
  }
}

async function recordJobActivity(jobId: string, actor: { id: string; name: string }, action: string, details?: Record<string, unknown>, db: PrismaTypes.TransactionClient | typeof prisma = prisma) {
  await db.jobActivity.create({
    data: {
      jobId,
      actorId: actor.id,
      actorName: actor.name,
      action,
      ...(details ? { details: details as PrismaTypes.InputJsonValue } : {}),
    },
  })
}

app.post('/api/jobs', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const entJobs = await getEntitlements(organisationId)
  if (!featureAllowed(entJobs, 'jobs')) { return res.status(403).json({ message: featureUnavailableMessage('jobs', 'Jobs'), code: PLAN_FEATURE_CODE }) }

  const title = String(req.body?.title ?? '').trim()
  const customerId = String(req.body?.customerId ?? '').trim()
  const description = String(req.body?.description ?? '').trim() || null
  const quoteId = String(req.body?.quoteId ?? '').trim() || null
  const status = String(req.body?.status ?? 'PLANNED').toUpperCase()
  const requestedOwnerId = String(req.body?.ownerId ?? user.id)
  const startDate = req.body?.startDate ? new Date(req.body.startDate) : null
  const endDate = req.body?.endDate ? new Date(req.body.endDate) : null

  if (!title) return res.status(400).json({ message: 'Job title is required.' })
  if (!VALID_JOB_STATUSES.includes(status)) return res.status(400).json({ message: 'Invalid job status.' })
  const assignedOwner = await prisma.user.findFirst({ where: { id: requestedOwnerId, activeOrganisationId: organisationId }, select: { id: true, name: true } })
  if (!assignedOwner) return res.status(400).json({ message: 'Choose a job owner from your workspace team.' })
  if (requestedOwnerId !== user.id && !['OWNER', 'ADMIN'].includes(user.teamRole ?? '')) return res.status(403).json({ message: 'Only workspace owners and admins can assign jobs to another team member.' })

  const customer = await prisma.customer.findFirst({ where: { id: customerId, organisationId } })
  if (!customer) return res.status(400).json({ message: 'Choose a valid customer for this job.' })

  const organisation = await prisma.organisation.findUnique({ where: { id: organisationId }, select: { currency: true } })
  const currency = organisation?.currency ?? 'KES'

  let acceptedQuoteSnapshot: unknown = null
  let validatedQuoteId: string | null = null
  let acceptedQuoteCurrency = currency

  if (!quoteId) return res.status(400).json({ message: 'Select an approved quote to create a job.' })
  if (quoteId) {
    const quote = await prisma.quote.findFirst({
      where: { id: quoteId, organisationId },
      include: { lines: { orderBy: { position: 'asc' } }, customer: { select: { id: true, name: true } } },
    })
    if (!quote) return res.status(404).json({ message: 'Quote not found.' })
    if (quote.status !== 'APPROVED') return res.status(409).json({ message: 'Only approved quotes can be converted to jobs.' })
    if (quote.customerId !== customerId) return res.status(400).json({ message: 'The job customer must match the customer on the accepted quote.' })
    const existingJob = await prisma.job.findFirst({ where: { organisationId, quoteId: quote.id }, select: { id: true, title: true } })
    if (existingJob) return res.status(409).json({ message: `Quote ${quote.documentNumber} already has a job (${existingJob.title}). Open that job to continue tracking it.` })
    const existingQuoteInvoice = await prisma.invoice.findUnique({ where: { sourceQuoteId: quote.id }, select: { jobId: true, invoiceNumber: true } })
    if (existingQuoteInvoice?.jobId) return res.status(409).json({ message: `Invoice ${existingQuoteInvoice.invoiceNumber} is already linked to a job. Open that job instead of creating another.` })

    // Build immutable snapshot
    acceptedQuoteSnapshot = {
      id: quote.id,
      documentNumber: quote.documentNumber,
      currency: quote.currency,
      subtotal: Number(quote.subtotal),
      taxTotal: Number(quote.taxTotal),
      total: Number(quote.total),
      notes: quote.notes,
      terms: quote.terms,
      lines: quote.lines.map((l) => ({
        description: l.description,
        quantity: Number(l.quantity),
        unit: l.unit,
        unitPrice: Number(l.unitPrice),
        taxRate: l.taxRate === null ? null : Number(l.taxRate),
      })),
      customerName: quote.customer.name,
      snapshotTakenAt: new Date().toISOString(),
    }
    validatedQuoteId = quoteId
    acceptedQuoteCurrency = quote.currency
  }

  const job = await prisma.$transaction(async (tx) => {
    const created = await tx.job.create({
      data: {
        organisationId,
        quoteId: validatedQuoteId,
        ownerId: requestedOwnerId,
        customerId,
        title,
        description,
        status: status as never,
        currency: acceptedQuoteCurrency,
        startDate: startDate && !Number.isNaN(startDate.getTime()) ? startDate : null,
        endDate: endDate && !Number.isNaN(endDate.getTime()) ? endDate : null,
        acceptedQuoteSnapshot: acceptedQuoteSnapshot as never,
      },
      include: {
        customer: { select: { id: true, name: true, phone: true, email: true } },
        owner: { select: { id: true, name: true, email: true } },
        milestones: { orderBy: { position: 'asc' } },
        quote: { select: { id: true, documentNumber: true, status: true } },
        invoices: { select: { id: true, invoiceNumber: true, status: true, sourceQuoteId: true } },
      },
    })
    await tx.invoice.updateMany({ where: { organisationId, sourceQuoteId: validatedQuoteId }, data: { jobId: created.id } })
    await recordJobActivity(created.id, user, 'JOB_CREATED', { title, status, quoteId: validatedQuoteId, ownerId: requestedOwnerId, ownerName: assignedOwner.name }, tx)
    return tx.job.findUniqueOrThrow({ where: { id: created.id }, include: { customer: { select: { id: true, name: true, phone: true, email: true } }, owner: { select: { id: true, name: true, email: true } }, milestones: { orderBy: { position: 'asc' } }, quote: { select: { id: true, documentNumber: true, status: true } }, invoices: { select: { id: true, invoiceNumber: true, status: true, sourceQuoteId: true } } } })
  })

  const activities = await prisma.jobActivity.findMany({ where: { jobId: job.id }, orderBy: { createdAt: 'desc' }, take: 100 })
  const { progressTokenHash: _progressTokenHash, ...safeJob } = job
  res.status(201).json({ job: { ...safeJob, progressEnabled: false, activities } })
})

app.get('/api/jobs', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const entJobsList = await getEntitlements(organisationId)
  if (!featureAllowed(entJobsList, 'jobs')) { return res.status(403).json({ message: featureUnavailableMessage('jobs', 'Jobs'), code: PLAN_FEATURE_CODE }) }

  const statusFilter = req.query?.status ? String(req.query.status).toUpperCase().split(',') : undefined
  const customerFilter = req.query?.customerId ? String(req.query.customerId) : undefined
  const limit = Math.min(Math.max(Number(req.query?.limit ?? 50), 1), 200)
  const offset = Math.max(Number(req.query?.offset ?? 0), 0)

  const where: Record<string, unknown> = { organisationId }
  if (statusFilter && statusFilter.every((s) => VALID_JOB_STATUSES.includes(s))) where.status = { in: statusFilter }
  if (customerFilter) where.customerId = customerFilter

  const [jobs, totalCount] = await Promise.all([
    prisma.job.findMany({
      where: where as never,
      orderBy: { updatedAt: 'desc' },
      take: limit,
      skip: offset,
      include: { customer: { select: { id: true, name: true } }, owner: { select: { id: true, name: true, email: true } }, quote: { select: { id: true, documentNumber: true, status: true } }, invoices: { select: { id: true, invoiceNumber: true, status: true, sourceQuoteId: true } } },
    }),
    prisma.job.count({ where: where as never }),
  ])

  res.json({ jobs: jobs.map(({ progressTokenHash, ...job }) => ({ ...job, progressEnabled: Boolean(progressTokenHash) })), totalCount, hasMore: offset + limit < totalCount })
})

app.get('/api/jobs/:id', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })

  const job = await prisma.job.findFirst({
    where: { id: String(req.params.id ?? ''), organisationId },
    include: {
      customer: { select: { id: true, name: true, phone: true, email: true } },
      owner: { select: { id: true, name: true, email: true } },
      milestones: { orderBy: { position: 'asc' } },
      costs: { orderBy: { incurredAt: 'desc' } },
      activities: { orderBy: { createdAt: 'desc' }, take: 100 },
      attachments: { orderBy: { createdAt: 'desc' }, select: { id: true, originalFilename: true, mimeType: true, sizeBytes: true, uploadedBy: true, uploaderName: true, createdAt: true } },
      quote: { select: { id: true, documentNumber: true, status: true, publicToken: true } },
      invoices: { select: { id: true, invoiceNumber: true, status: true, sourceQuoteId: true } },
    },
  })
  if (!job) return res.status(404).json({ message: 'Job not found.' })

  const { progressTokenHash, ...safeJob } = job
  res.json({
    job: {
      ...safeJob,
      progressEnabled: Boolean(progressTokenHash),
      costs: job.costs.map((c) => ({ ...c, amount: Number(c.amount) })),
    },
  })
})

app.post('/api/jobs/:id/progress-link', requireTeamRole('OWNER', 'ADMIN'), async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const job = await prisma.job.findFirst({ where: { id: String(req.params.id ?? ''), organisationId }, select: { id: true, milestones: { where: { customerVisible: true }, select: { id: true } } } })
  if (!job) return res.status(404).json({ message: 'Job not found.' })
  const token = randomBytes(32).toString('base64url')
  await prisma.$transaction(async (tx) => {
    await tx.job.update({ where: { id: job.id }, data: { progressTokenHash: hashToken(token), progressEnabledAt: new Date() } })
    await recordJobActivity(job.id, user, 'JOB_PROGRESS_LINK_CREATED', { visibleMilestoneCount: job.milestones.length }, tx)
  })
  const requestOrigin = req.headers.origin && isOriginAllowed(req.headers.origin) ? req.headers.origin : null
  const platformUrl = (process.env.PLATFORM_URL || requestOrigin || 'http://localhost:5174').replace(/\/$/, '')
  return res.json({ progressUrl: `${platformUrl}/job-progress/${token}` })
})

app.delete('/api/jobs/:id/progress-link', requireTeamRole('OWNER', 'ADMIN'), async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const job = await prisma.job.findFirst({ where: { id: String(req.params.id ?? ''), organisationId }, select: { id: true, progressTokenHash: true } })
  if (!job) return res.status(404).json({ message: 'Job not found.' })
  if (job.progressTokenHash) {
    await prisma.$transaction(async (tx) => {
      await tx.job.update({ where: { id: job.id }, data: { progressTokenHash: null, progressEnabledAt: null } })
      await recordJobActivity(job.id, user, 'JOB_PROGRESS_LINK_REVOKED', undefined, tx)
    })
  }
  return res.json({ success: true })
})

const JOB_ATTACHMENT_TYPES: Record<string, string> = { 'application/pdf': '.pdf', 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp' }
const MAX_JOB_ATTACHMENT_SIZE = 6 * 1024 * 1024

app.post('/api/jobs/:id/attachments', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const job = await prisma.job.findFirst({ where: { id: String(req.params.id ?? ''), organisationId }, select: { id: true } })
  if (!job) return res.status(404).json({ message: 'Job not found.' })

  const mimeType = String(req.body?.mimeType ?? '').toLowerCase()
  const extension = JOB_ATTACHMENT_TYPES[mimeType]
  const encoded = String(req.body?.contentBase64 ?? '')
  if (!extension || !encoded || encoded.length > Math.ceil(MAX_JOB_ATTACHMENT_SIZE * 4 / 3) + 8 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
    return res.status(400).json({ message: 'Attach a PDF, PNG, JPEG, or WebP file no larger than 6 MB.' })
  }
  const buffer = Buffer.from(encoded, 'base64')
  if (!buffer.length || buffer.length > MAX_JOB_ATTACHMENT_SIZE) return res.status(413).json({ message: 'Job attachments are limited to 6 MB.' })
  const validContent = mimeType === 'application/pdf'
    ? buffer.subarray(0, 5).toString('ascii') === '%PDF-'
    : detectImageType(buffer)?.mime === mimeType
  if (!validContent) return res.status(400).json({ message: 'File content does not match its supported type.' })

  const originalFilename = String(req.body?.filename ?? 'attachment').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim().slice(0, 160) || 'attachment'
  const storageKey = `${randomBytes(24).toString('hex')}${extension}`
  const attachmentDirectory = join(uploadsDir, 'job-attachments')
  const storagePath = join(attachmentDirectory, storageKey)
  try {
    await mkdir(attachmentDirectory, { recursive: true })
    await writeFile(storagePath, buffer, { flag: 'wx' })
    const attachment = await prisma.$transaction(async (tx) => {
      const attachment = await tx.jobAttachment.create({ data: { jobId: job.id, storageKey, originalFilename, mimeType, sizeBytes: buffer.length, uploadedBy: user.id, uploaderName: user.name } })
      await recordJobActivity(job.id, user, 'JOB_ATTACHMENT_ADDED', { attachmentId: attachment.id, filename: originalFilename, mimeType, sizeBytes: buffer.length }, tx)
      return attachment
    })
    return res.status(201).json({ attachment: { id: attachment.id, originalFilename: attachment.originalFilename, mimeType: attachment.mimeType, sizeBytes: attachment.sizeBytes, uploadedBy: attachment.uploadedBy, uploaderName: attachment.uploaderName, createdAt: attachment.createdAt } })
  } catch {
    await unlink(storagePath).catch(() => {})
    return res.status(500).json({ message: 'Could not save the job attachment.' })
  }
})

app.get('/api/jobs/:id/attachments/:attachmentId', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const attachment = await prisma.jobAttachment.findFirst({ where: { id: String(req.params.attachmentId ?? ''), jobId: String(req.params.id ?? ''), job: { organisationId } } })
  if (!attachment) return res.status(404).json({ message: 'Attachment not found.' })
  const storagePath = join(uploadsDir, 'job-attachments', attachment.storageKey)
  return res.download(storagePath, attachment.originalFilename, (error) => {
    if (error && !res.headersSent) res.status(404).json({ message: 'Attachment file is unavailable.' })
  })
})

app.get('/api/jobs/:id/activity', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const job = await prisma.job.findFirst({ where: { id: String(req.params.id ?? ''), organisationId }, select: { id: true } })
  if (!job) return res.status(404).json({ message: 'Job not found.' })
  const activities = await prisma.jobActivity.findMany({ where: { jobId: job.id }, orderBy: { createdAt: 'desc' }, take: 100 })
  res.json({ activities })
})

app.put('/api/jobs/:id', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })

  const job = await prisma.job.findFirst({ where: { id: String(req.params.id ?? ''), organisationId } })
  if (!job) return res.status(404).json({ message: 'Job not found.' })

  const title = req.body?.title !== undefined ? String(req.body.title).trim() : undefined
  const description = req.body?.description !== undefined ? (String(req.body.description).trim() || null) : undefined
  const status = req.body?.status !== undefined ? String(req.body.status).toUpperCase() : undefined
  const startDate = req.body?.startDate !== undefined ? (req.body.startDate ? new Date(req.body.startDate) : null) : undefined
  const endDate = req.body?.endDate !== undefined ? (req.body.endDate ? new Date(req.body.endDate) : null) : undefined
  const requestedOwnerId = req.body?.ownerId !== undefined ? String(req.body.ownerId) : undefined
  const requestedQuoteId = req.body?.quoteId !== undefined ? String(req.body.quoteId).trim() : undefined
  let requestedOwnerName: string | undefined

  if (status && !VALID_JOB_STATUSES.includes(status)) return res.status(400).json({ message: 'Invalid job status.' })
  if (title !== undefined && !title) return res.status(400).json({ message: 'Title cannot be empty.' })
  if (status && status !== job.status && !VALID_JOB_STATUS_TRANSITIONS[job.status]?.includes(status)) {
    return res.status(409).json({ message: `A job cannot move from ${job.status.toLowerCase().replaceAll('_', ' ')} to ${status.toLowerCase().replaceAll('_', ' ')}.` })
  }
  if (status && status !== job.status && ['COMPLETED', 'CANCELLED'].includes(job.status) && !['OWNER', 'ADMIN'].includes(user.teamRole ?? '')) {
    return res.status(403).json({ message: 'Only workspace owners and admins can reopen a completed or cancelled job.' })
  }
  if (requestedOwnerId !== undefined) {
    if (!['OWNER', 'ADMIN'].includes(user.teamRole ?? '')) return res.status(403).json({ message: 'Only workspace owners and admins can reassign jobs.' })
    const assignee = await prisma.user.findFirst({ where: { id: requestedOwnerId, activeOrganisationId: organisationId }, select: { id: true, name: true } })
    if (!assignee) return res.status(400).json({ message: 'Choose a job owner from your workspace team.' })
    requestedOwnerName = assignee.name
  }

  let acceptedQuoteSnapshot: Record<string, unknown> | undefined
  let linkedQuoteId: string | undefined
  let linkedQuoteCurrency: string | undefined
  if (requestedQuoteId !== undefined) {
    if (!['OWNER', 'ADMIN'].includes(user.teamRole ?? '')) return res.status(403).json({ message: 'Only workspace owners and admins can link an accepted quote to a job.' })
    if (!requestedQuoteId) return res.status(400).json({ message: 'Choose an approved quote.' })
    if (job.quoteId && job.quoteId !== requestedQuoteId) return res.status(409).json({ message: 'This job is already linked to an accepted quote.' })
    const quote = await prisma.quote.findFirst({ where: { id: requestedQuoteId, organisationId }, include: { lines: { orderBy: { position: 'asc' } }, customer: { select: { name: true } } } })
    if (!quote) return res.status(404).json({ message: 'Quote not found.' })
    if (quote.status !== 'APPROVED') return res.status(409).json({ message: 'Only approved quotes can be linked to a job.' })
    if (quote.customerId !== job.customerId) return res.status(400).json({ message: 'The job customer must match the customer on the accepted quote.' })
    const existingJob = await prisma.job.findFirst({ where: { organisationId, quoteId: quote.id, id: { not: job.id } }, select: { id: true, title: true } })
    if (existingJob) return res.status(409).json({ message: `Quote ${quote.documentNumber} is already linked to job ${existingJob.title}.` })
    const legacyInvoice = await prisma.invoice.findFirst({ where: { organisationId, jobId: job.id, sourceQuoteId: null }, select: { invoiceNumber: true } })
    if (legacyInvoice) return res.status(409).json({ message: `Job invoice ${legacyInvoice.invoiceNumber} was created outside the quote flow. Review and reconcile it before linking a quote.` })
    const quoteInvoice = await prisma.invoice.findUnique({ where: { sourceQuoteId: quote.id }, select: { jobId: true, invoiceNumber: true } })
    if (quoteInvoice?.jobId && quoteInvoice.jobId !== job.id) return res.status(409).json({ message: `Invoice ${quoteInvoice.invoiceNumber} is already linked to another job.` })
    acceptedQuoteSnapshot = {
      id: quote.id,
      documentNumber: quote.documentNumber,
      currency: quote.currency,
      subtotal: Number(quote.subtotal),
      taxTotal: Number(quote.taxTotal),
      total: Number(quote.total),
      notes: quote.notes,
      terms: quote.terms,
      lines: quote.lines.map((line) => ({ description: line.description, quantity: Number(line.quantity), unit: line.unit, unitPrice: Number(line.unitPrice), taxRate: line.taxRate === null ? null : Number(line.taxRate) })),
      customerName: quote.customer.name,
      snapshotTakenAt: new Date().toISOString(),
    }
    linkedQuoteId = quote.id
    linkedQuoteCurrency = quote.currency
  }

  const data: Record<string, unknown> = {}
  if (title !== undefined) data.title = title
  if (description !== undefined) data.description = description
  if (requestedOwnerId !== undefined) data.ownerId = requestedOwnerId
  if (status !== undefined) data.status = status
  if (startDate !== undefined) data.startDate = startDate && !Number.isNaN(startDate.getTime()) ? startDate : null
  if (endDate !== undefined) data.endDate = endDate && !Number.isNaN(endDate.getTime()) ? endDate : null
  if (linkedQuoteId && acceptedQuoteSnapshot) {
    data.quoteId = linkedQuoteId
    data.acceptedQuoteSnapshot = acceptedQuoteSnapshot as never
    if (linkedQuoteCurrency) data.currency = linkedQuoteCurrency
  }

  const updated = await prisma.$transaction(async (tx) => {
    const updated = await tx.job.update({
      where: { id: job.id },
      data: data as never,
      include: { customer: { select: { id: true, name: true } }, owner: { select: { id: true, name: true, email: true } }, quote: { select: { id: true, documentNumber: true, status: true, publicToken: true } }, invoices: { select: { id: true, invoiceNumber: true, status: true, sourceQuoteId: true } } },
    })
    if (linkedQuoteId) await tx.invoice.updateMany({ where: { organisationId, sourceQuoteId: linkedQuoteId }, data: { jobId: job.id } })
    await recordJobActivity(job.id, user, status && status !== job.status ? 'JOB_STATUS_CHANGED' : linkedQuoteId ? 'JOB_QUOTE_LINKED' : 'JOB_UPDATED', {
      fields: Object.keys(data),
      ...(linkedQuoteId ? { quoteId: linkedQuoteId } : {}),
      ...(requestedOwnerId && requestedOwnerId !== job.ownerId ? { fromOwnerId: job.ownerId, toOwnerId: requestedOwnerId, toOwnerName: requestedOwnerName } : {}),
      ...(status && status !== job.status ? { fromStatus: job.status, toStatus: status } : {}),
    }, tx)
    return updated
  })
  const activities = await prisma.jobActivity.findMany({ where: { jobId: job.id }, orderBy: { createdAt: 'desc' }, take: 100 })
  const { progressTokenHash: _progressTokenHash, ...safeJob } = updated
  res.json({ job: { ...safeJob, progressEnabled: Boolean(updated.progressTokenHash), activities } })
})

app.post('/api/jobs/:id/milestones', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })

  const job = await prisma.job.findFirst({ where: { id: String(req.params.id ?? ''), organisationId } })
  if (!job) return res.status(404).json({ message: 'Job not found.' })

  const title = String(req.body?.title ?? '').trim()
  const description = String(req.body?.description ?? '').trim() || null
  const dueDate = req.body?.dueDate ? new Date(req.body.dueDate) : null
  const position = Number(req.body?.position ?? 0)

  if (!title) return res.status(400).json({ message: 'Milestone title is required.' })

  const milestone = await prisma.$transaction(async (tx) => {
    const milestone = await tx.jobMilestone.create({
      data: {
        jobId: job.id,
        title,
        description,
        dueDate: dueDate && !Number.isNaN(dueDate.getTime()) ? dueDate : null,
        position,
      },
    })
    await recordJobActivity(job.id, user, 'JOB_MILESTONE_ADDED', { milestoneId: milestone.id, title: milestone.title }, tx)
    return milestone
  })
  res.status(201).json({ milestone })
})

app.put('/api/jobs/:id/milestones/:milestoneId', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })

  const job = await prisma.job.findFirst({ where: { id: String(req.params.id ?? ''), organisationId } })
  if (!job) return res.status(404).json({ message: 'Job not found.' })

  const milestone = await prisma.jobMilestone.findFirst({ where: { id: String(req.params.milestoneId ?? ''), jobId: job.id } })
  if (!milestone) return res.status(404).json({ message: 'Milestone not found.' })

  const data: Record<string, unknown> = {}
  if (req.body?.title !== undefined) data.title = String(req.body.title).trim()
  if (req.body?.description !== undefined) data.description = String(req.body.description).trim() || null
  if (req.body?.dueDate !== undefined) {
    const d = req.body.dueDate ? new Date(req.body.dueDate) : null
    data.dueDate = d && !Number.isNaN(d.getTime()) ? d : null
  }
  if (req.body?.completedAt !== undefined) {
    const completedAt = req.body.completedAt ? new Date(req.body.completedAt) : null
    data.completedAt = completedAt && !Number.isNaN(completedAt.getTime()) ? completedAt : null
  } else if (req.body?.completed !== undefined) data.completedAt = req.body.completed ? new Date() : null
  if (req.body?.customerVisible !== undefined) data.customerVisible = Boolean(req.body.customerVisible)
  if (req.body?.position !== undefined) data.position = Number(req.body.position)

  const updated = await prisma.$transaction(async (tx) => {
    const updated = await tx.jobMilestone.update({ where: { id: milestone.id }, data: data as never })
    await recordJobActivity(job.id, user, 'JOB_MILESTONE_UPDATED', { milestoneId: milestone.id, title: updated.title, completedAt: updated.completedAt?.toISOString() ?? null, customerVisible: updated.customerVisible }, tx)
    return updated
  })
  res.json({ milestone: updated })
})

app.delete('/api/jobs/:id/milestones/:milestoneId', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })

  const job = await prisma.job.findFirst({ where: { id: String(req.params.id ?? ''), organisationId } })
  if (!job) return res.status(404).json({ message: 'Job not found.' })

  const milestoneId = String(req.params.milestoneId ?? '')
  const milestone = await prisma.jobMilestone.findFirst({ where: { id: milestoneId, jobId: job.id } })
  if (!milestone) return res.status(404).json({ message: 'Milestone not found.' })
  const deleted = await prisma.$transaction(async (tx) => {
    const deleted = await tx.jobMilestone.deleteMany({ where: { id: milestoneId, jobId: job.id } })
    if (deleted.count) await recordJobActivity(job.id, user, 'JOB_MILESTONE_REMOVED', { milestoneId, title: milestone.title }, tx)
    return deleted
  })
  if (!deleted.count) return res.status(404).json({ message: 'Milestone not found.' })
  res.json({ success: true })
})

app.post('/api/jobs/:id/costs', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })

  const job = await prisma.job.findFirst({ where: { id: String(req.params.id ?? ''), organisationId } })
  if (!job) return res.status(404).json({ message: 'Job not found.' })

  const category = String(req.body?.category ?? '').toUpperCase()
  const description = String(req.body?.description ?? '').trim()
  const amount = Number(req.body?.amount ?? 0)
  const currency = String(req.body?.currency ?? job.currency).toUpperCase()
  const incurredAt = req.body?.incurredAt ? new Date(req.body.incurredAt) : new Date()

  if (!VALID_COST_CATEGORIES.includes(category)) return res.status(400).json({ message: 'Invalid cost category.' })
  if (!description) return res.status(400).json({ message: 'Cost description is required.' })
  if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ message: 'Amount must be a positive number.' })
  if (!/^[A-Z]{3}$/.test(currency)) return res.status(400).json({ message: 'Currency must be a 3-letter code.' })

  const cost = await prisma.$transaction(async (tx) => {
    const cost = await tx.jobCost.create({
      data: {
        jobId: job.id,
        category,
        description,
        amount,
        currency,
        incurredBy: user.id,
        incurredAt: incurredAt && !Number.isNaN(incurredAt.getTime()) ? incurredAt : new Date(),
      },
    })
    await recordJobActivity(job.id, user, 'JOB_COST_RECORDED', { costId: cost.id, category, amount, currency, description }, tx)
    return cost
  })
  res.status(201).json({ cost: { ...cost, amount: Number(cost.amount) } })
})

app.get('/api/jobs/:id/costs', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })

  const job = await prisma.job.findFirst({ where: { id: String(req.params.id ?? ''), organisationId } })
  if (!job) return res.status(404).json({ message: 'Job not found.' })

  const costs = await prisma.jobCost.findMany({
    where: { jobId: job.id },
    orderBy: { incurredAt: 'desc' },
  })
  res.json({ costs: costs.map((c) => ({ ...c, amount: Number(c.amount) })) })
})

// ---- Stage 14: Invoices ----

async function generateInvoiceNumber(organisationId: string, prefix: string): Promise<string> {
  const year = new Date().getFullYear()
  // Continue from the highest number already used this year (a plain count breaks
  // after a deletion and would repeat a number). The unique index still guards races.
  const stem = `${prefix || 'INV'}-${year}-`
  const last = await prisma.invoice.findFirst({ where: { organisationId, invoiceNumber: { startsWith: stem } }, orderBy: { invoiceNumber: 'desc' }, select: { invoiceNumber: true } })
  const lastSequence = last ? Number.parseInt(last.invoiceNumber.slice(stem.length), 10) : 0
  return `${stem}${String((Number.isFinite(lastSequence) ? lastSequence : 0) + 1).padStart(4, '0')}`
}

app.post('/api/invoices', requireTeamRole('OWNER', 'ADMIN'), async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const quoteId = String(req.body?.quoteId ?? '').trim()
  const dueDate = req.body?.dueDate ? new Date(req.body.dueDate) : null
  const depositRequired = req.body?.depositRequired !== undefined && req.body?.depositRequired !== null ? Number(req.body.depositRequired) : null
  const notesInput = String(req.body?.notes ?? '').trim()
  if (!quoteId) return res.status(400).json({ message: 'Invoices must be created from an approved quote.' })
  const quote = await prisma.quote.findFirst({ where: { id: quoteId, organisationId }, include: { lines: { orderBy: { position: 'asc' } }, customer: { select: { id: true } } } })
  if (!quote) return res.status(404).json({ message: 'Quote not found.' })
  if (quote.status !== 'APPROVED') return res.status(409).json({ message: 'Only customer-approved quotes can be converted to invoices.' })
  const existing = await prisma.invoice.findUnique({ where: { sourceQuoteId: quote.id }, include: { customer: { select: { id: true, name: true, phone: true, email: true } }, job: { select: { id: true, title: true } }, sourceQuote: { select: { id: true, documentNumber: true } } } })
  if (existing) return res.json({ invoice: { ...existing, subtotal: Number(existing.subtotal), taxTotal: Number(existing.taxTotal), total: Number(existing.total), amountPaid: Number(existing.amountPaid), balanceDue: Number(existing.balanceDue), depositRequired: existing.depositRequired ? Number(existing.depositRequired) : null, depositPaid: Number(existing.depositPaid) }, alreadyConverted: true })
  const job = await prisma.job.findFirst({ where: { organisationId, quoteId: quote.id }, orderBy: { updatedAt: 'desc' }, select: { id: true } })
  if (job) {
    const legacyInvoice = await prisma.invoice.findFirst({ where: { organisationId, jobId: job.id, sourceQuoteId: null }, select: { invoiceNumber: true } })
    if (legacyInvoice) return res.status(409).json({ message: `This job already has invoice ${legacyInvoice.invoiceNumber}, which was created outside the quote conversion flow. Review it before creating another invoice.` })
  }
  const subtotal = Number(quote.subtotal)
  const taxTotal = Number(quote.taxTotal)
  const total = Number(quote.total)
  if (![subtotal, taxTotal, total].every(Number.isFinite) || subtotal < 0 || taxTotal < 0 || Math.abs(roundMoney(subtotal + taxTotal) - roundMoney(total)) > 0.01) return res.status(409).json({ message: 'The accepted quote totals need review before invoicing.' })
  if (depositRequired !== null) {
    if (!Number.isFinite(depositRequired) || depositRequired < 0) return res.status(400).json({ message: 'Deposit required must be a non-negative number.' })
    if (depositRequired > total) return res.status(400).json({ message: 'Deposit required cannot exceed the invoice total.' })
  }
  const invoiceNumber = await generateInvoiceNumber(organisationId, 'INV') // never the quote prefix: invoices must not look like quotes
  try {
    const invoice = await prisma.$transaction(async (tx) => {
      await reserveTrialSlot(tx, organisationId, 'invoices')
      return tx.invoice.create({
        data: {
          organisationId, jobId: job?.id ?? null, sourceQuoteId: quote.id, customerId: quote.customerId, invoiceNumber,
          status: 'DRAFT', currency: quote.currency, subtotal, taxTotal, total, balanceDue: total,
          lineItems: quote.lines.map((line) => ({ description: line.description, quantity: Number(line.quantity), unit: line.unit, unitPrice: Number(line.unitPrice), taxRate: line.taxRate === null ? null : Number(line.taxRate) })),
          depositRequired: depositRequired !== null ? depositRequired : undefined,
          dueDate: dueDate && !Number.isNaN(dueDate.getTime()) ? dueDate : null,
          notes: notesInput || [quote.notes, quote.terms].filter(Boolean).join('\n\n') || null,
        },
        include: { customer: { select: { id: true, name: true, phone: true, email: true } }, job: { select: { id: true, title: true } }, sourceQuote: { select: { id: true, documentNumber: true } } },
      })
    })
    return res.status(201).json({ invoice: { ...invoice, subtotal: Number(invoice.subtotal), taxTotal: Number(invoice.taxTotal), total: Number(invoice.total), amountPaid: Number(invoice.amountPaid), balanceDue: Number(invoice.balanceDue), depositRequired: invoice.depositRequired ? Number(invoice.depositRequired) : null, depositPaid: Number(invoice.depositPaid) }, alreadyConverted: false })
  } catch (error) {
    if (error instanceof TrialLimitReachedError) {
      await notifyTrialCap(organisationId, error.kind)
      return res.status(403).json({ message: error.message, code: PLAN_LIMIT_CODE, kind: error.kind, limit: TRIAL_LIMITS[error.kind] })
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const raced = await prisma.invoice.findUnique({ where: { sourceQuoteId: quote.id }, include: { customer: { select: { id: true, name: true, phone: true, email: true } }, job: { select: { id: true, title: true } }, sourceQuote: { select: { id: true, documentNumber: true } } } })
      if (raced) return res.json({ invoice: { ...raced, subtotal: Number(raced.subtotal), taxTotal: Number(raced.taxTotal), total: Number(raced.total), amountPaid: Number(raced.amountPaid), balanceDue: Number(raced.balanceDue), depositRequired: raced.depositRequired ? Number(raced.depositRequired) : null, depositPaid: Number(raced.depositPaid) }, alreadyConverted: true })
    }
    throw error
  }
})

app.post('/api/jobs/:id/invoice-draft', requireTeamRole('OWNER', 'ADMIN'), async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized.' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const job = await prisma.job.findFirst({ where: { id: String(req.params.id ?? ''), organisationId } })
  if (!job) return res.status(404).json({ message: 'Job not found.' })
  if (job.status !== 'COMPLETED') return res.status(409).json({ message: 'Mark the job complete before preparing its final invoice.' })
  if (!job.quoteId || !job.acceptedQuoteSnapshot) return res.status(409).json({ message: 'This job has no accepted quote to prepare an invoice from.' })

  const existing = await prisma.invoice.findFirst({ where: { organisationId, OR: [{ sourceQuoteId: job.quoteId }, { jobId: job.id }] }, include: { customer: { select: { id: true, name: true, phone: true, email: true } }, job: { select: { id: true, title: true } }, sourceQuote: { select: { id: true, documentNumber: true } } } })
  if (existing) {
    if (existing.jobId && existing.jobId !== job.id) return res.status(409).json({ message: `This quote is already invoiced against another job (${existing.job?.title ?? existing.invoiceNumber}). Review that job before continuing.` })
    const linked = existing.jobId ? existing : await prisma.invoice.update({ where: { id: existing.id }, data: { jobId: job.id }, include: { customer: { select: { id: true, name: true, phone: true, email: true } }, job: { select: { id: true, title: true } }, sourceQuote: { select: { id: true, documentNumber: true } } } })
    return res.json({ invoice: { ...linked, subtotal: Number(linked.subtotal), taxTotal: Number(linked.taxTotal), total: Number(linked.total), amountPaid: Number(linked.amountPaid), balanceDue: Number(linked.balanceDue), depositRequired: linked.depositRequired ? Number(linked.depositRequired) : null, depositPaid: Number(linked.depositPaid) }, alreadyExists: true })
  }

  const snapshot = job.acceptedQuoteSnapshot as { documentNumber?: unknown; currency?: unknown; subtotal?: unknown; taxTotal?: unknown; total?: unknown; notes?: unknown; terms?: unknown; lines?: unknown }
  const subtotal = Number(snapshot.subtotal)
  const taxTotal = Number(snapshot.taxTotal)
  const total = Number(snapshot.total)
  if (![subtotal, taxTotal, total].every(Number.isFinite) || subtotal < 0 || taxTotal < 0 || Math.abs(roundMoney(subtotal + taxTotal) - roundMoney(total)) > 0.01 || !Array.isArray(snapshot.lines)) {
    return res.status(409).json({ message: 'The saved accepted quote snapshot is incomplete. Create the invoice manually after reviewing the quote.' })
  }
  const org = await prisma.organisation.findUnique({ where: { id: organisationId }, select: { quotePrefix: true } })
  const invoiceNumber = await generateInvoiceNumber(organisationId, org?.quotePrefix ?? 'INV')
  try {
    const invoice = await prisma.$transaction(async (tx) => {
      await reserveTrialSlot(tx, organisationId, 'invoices')
      const created = await tx.invoice.create({
        data: {
          organisationId, jobId: job.id, sourceQuoteId: job.quoteId, customerId: job.customerId, invoiceNumber,
          status: 'DRAFT', currency: typeof snapshot.currency === 'string' ? snapshot.currency : job.currency, subtotal, taxTotal, total, balanceDue: total,
          lineItems: snapshot.lines as PrismaTypes.InputJsonValue,
          notes: [typeof snapshot.notes === 'string' ? snapshot.notes : '', typeof snapshot.terms === 'string' ? snapshot.terms : ''].filter(Boolean).join('\n\n') || null,
        },
        include: { customer: { select: { id: true, name: true, phone: true, email: true } }, job: { select: { id: true, title: true } }, sourceQuote: { select: { id: true, documentNumber: true } } },
      })
      await recordJobActivity(job.id, user, 'INVOICE_DRAFT_PREPARED', { invoiceId: created.id, invoiceNumber: created.invoiceNumber, sourceQuoteId: job.quoteId }, tx)
      return created
    })
    return res.status(201).json({ invoice: { ...invoice, subtotal: Number(invoice.subtotal), taxTotal: Number(invoice.taxTotal), total: Number(invoice.total), amountPaid: Number(invoice.amountPaid), balanceDue: Number(invoice.balanceDue), depositRequired: invoice.depositRequired ? Number(invoice.depositRequired) : null, depositPaid: Number(invoice.depositPaid) } })
  } catch (error) {
    if (error instanceof TrialLimitReachedError) {
      await notifyTrialCap(organisationId, error.kind)
      return res.status(403).json({ message: error.message, code: PLAN_LIMIT_CODE, kind: error.kind, limit: TRIAL_LIMITS[error.kind] })
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const raced = await prisma.invoice.findUnique({ where: { sourceQuoteId: job.quoteId }, include: { customer: { select: { id: true, name: true, phone: true, email: true } }, job: { select: { id: true, title: true } }, sourceQuote: { select: { id: true, documentNumber: true } } } })
      if (raced && (!raced.jobId || raced.jobId === job.id)) {
        const linked = raced.jobId ? raced : await prisma.invoice.update({ where: { id: raced.id }, data: { jobId: job.id }, include: { customer: { select: { id: true, name: true, phone: true, email: true } }, job: { select: { id: true, title: true } }, sourceQuote: { select: { id: true, documentNumber: true } } } })
        return res.json({ invoice: { ...linked, subtotal: Number(linked.subtotal), taxTotal: Number(linked.taxTotal), total: Number(linked.total), amountPaid: Number(linked.amountPaid), balanceDue: Number(linked.balanceDue), depositRequired: linked.depositRequired ? Number(linked.depositRequired) : null, depositPaid: Number(linked.depositPaid) }, alreadyExists: true })
      }
      if (raced) return res.status(409).json({ message: `An invoice was just created against ${raced.job?.title ?? 'this quote'}. Refresh and review the existing invoice.` })
    }
    throw error
  }
})

app.get('/api/invoices', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })

  const statusFilter = req.query?.status ? String(req.query.status).toUpperCase().split(',') : undefined
  const customerFilter = req.query?.customerId ? String(req.query.customerId) : undefined
  const limit = Math.min(Math.max(Number(req.query?.limit ?? 50), 1), 200)
  const offset = Math.max(Number(req.query?.offset ?? 0), 0)

  const where: Record<string, unknown> = { organisationId }
  if (statusFilter && statusFilter.every((s) => VALID_INVOICE_STATUSES.includes(s))) where.status = { in: statusFilter }
  if (customerFilter) where.customerId = customerFilter

  const [invoices, totalCount] = await Promise.all([
    prisma.invoice.findMany({
      where: where as never,
      orderBy: { updatedAt: 'desc' },
      take: limit,
      skip: offset,
      include: { customer: { select: { id: true, name: true } }, job: { select: { id: true, title: true } }, sourceQuote: { select: { id: true, documentNumber: true } } },
    }),
    prisma.invoice.count({ where: where as never }),
  ])

  res.json({
    invoices: invoices.map((inv) => ({
      ...inv,
      subtotal: Number(inv.subtotal),
      taxTotal: Number(inv.taxTotal),
      total: Number(inv.total),
      amountPaid: Number(inv.amountPaid),
      balanceDue: Number(inv.balanceDue),
      depositRequired: inv.depositRequired ? Number(inv.depositRequired) : null,
      depositPaid: Number(inv.depositPaid),
    })),
    totalCount,
    hasMore: offset + limit < totalCount,
  })
})

app.get('/api/invoices/:id', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })

  const invoice = await prisma.invoice.findFirst({
    where: { id: String(req.params.id ?? ''), organisationId },
    include: {
      customer: { select: { id: true, name: true, phone: true, email: true } },
      job: { select: { id: true, title: true } },
      sourceQuote: { select: { id: true, documentNumber: true } },
      reconciliations: { orderBy: { createdAt: 'desc' }, take: 50 },
      deliveries: { orderBy: { createdAt: 'desc' }, take: 50 },
    },
  })
  if (!invoice) return res.status(404).json({ message: 'Invoice not found.' })
  const payments = await listInvoiceAllocatedPayments(prisma, invoice.id, organisationId)
  const allocationHistory = await listInvoiceAllocationHistory(prisma, invoice.id, organisationId)

  res.json({
    invoice: {
      ...invoice,
      subtotal: Number(invoice.subtotal),
      taxTotal: Number(invoice.taxTotal),
      total: Number(invoice.total),
      amountPaid: Number(invoice.amountPaid),
      balanceDue: Number(invoice.balanceDue),
      depositRequired: invoice.depositRequired ? Number(invoice.depositRequired) : null,
      depositPaid: Number(invoice.depositPaid),
      payments,
      allocationHistory,
    },
  })
})

app.post('/api/invoices/:id/reconcile', requireTeamRole('OWNER', 'ADMIN'), async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const reason = String(req.body?.reason ?? '').trim().slice(0, 500)
  if (!reason) return res.status(400).json({ message: 'Provide a reason for reconciliation.' })
  const invoice = await prisma.invoice.findFirst({ where: { id: String(req.params.id ?? ''), organisationId }, select: { id: true } })
  if (!invoice) return res.status(404).json({ message: 'Invoice not found.' })

  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Invoice" WHERE "id" = ${invoice.id} FOR UPDATE`
    const current = await tx.invoice.findUnique({ where: { id: invoice.id } })
    if (!current || current.organisationId !== organisationId) return { error: 'Invoice not found.' as const }
    const allocationNet = await getNetInvoiceAllocations(tx, current.id, organisationId)
    const refundTotals = await tx.paymentRefund.aggregate({ where: { invoiceId: current.id, organisationId }, _sum: { amount: true } })
    const correctedAmountPaid = roundMoney(allocationNet - Number(refundTotals._sum.amount ?? 0))
    const correctedBalanceDue = roundMoney(Number(current.total) - correctedAmountPaid)
    const correctedStatus = current.status === 'CANCELLED'
      ? 'CANCELLED'
      : correctedBalanceDue <= 0.001
        ? 'PAID'
        : correctedAmountPaid > 0
          ? 'PARTIALLY_PAID'
          : current.status === 'PAID' || current.status === 'PARTIALLY_PAID' ? 'SENT' : current.status
    const isMismatch = Math.abs(Number(current.amountPaid) - correctedAmountPaid) > 0.01
      || Math.abs(Number(current.balanceDue) - correctedBalanceDue) > 0.01
      || current.status !== correctedStatus
    if (!isMismatch) return { invoice: current, reconciled: false }

    const updated = await tx.invoice.update({ where: { id: current.id }, data: { amountPaid: correctedAmountPaid, balanceDue: correctedBalanceDue, status: correctedStatus } })
    await tx.invoiceReconciliation.create({
      data: {
        invoiceId: current.id, organisationId, actorId: user.id, actorName: user.name, reason,
        previousAmountPaid: current.amountPaid, previousBalanceDue: current.balanceDue,
        correctedAmountPaid, correctedBalanceDue,
      },
    })
    return { invoice: updated, reconciled: true }
  })
  if ('error' in result) return res.status(404).json({ message: result.error })
  const fullInvoice = await prisma.invoice.findFirst({ where: { id: invoice.id, organisationId }, include: { customer: { select: { id: true, name: true } }, job: { select: { id: true, title: true } }, reconciliations: { orderBy: { createdAt: 'desc' }, take: 50 } } })
  if (!fullInvoice) return res.status(404).json({ message: 'Invoice not found.' })
  const payments = await listInvoiceAllocatedPayments(prisma, invoice.id, organisationId)
  const allocationHistory = await listInvoiceAllocationHistory(prisma, invoice.id, organisationId)
  return res.json({ reconciled: result.reconciled, invoice: { ...fullInvoice, subtotal: Number(fullInvoice.subtotal), taxTotal: Number(fullInvoice.taxTotal), total: Number(fullInvoice.total), amountPaid: Number(fullInvoice.amountPaid), balanceDue: Number(fullInvoice.balanceDue), payments, allocationHistory } })
})

app.post('/api/invoices/:id/send', requireTeamRole('OWNER', 'ADMIN'), async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })

  const invoice = await prisma.invoice.findFirst({
    where: { id: String(req.params.id ?? ''), organisationId },
    include: {
      customer: { select: { id: true, name: true, email: true } },
      organisation: { select: { id: true, name: true, email: true, phone: true, country: true, website: true, logoUrl: true, address: true, kraPin: true, vatNumber: true } },
      sourceQuote: { select: { id: true, documentNumber: true, status: true, publicToken: true } },
    },
  })
  if (!invoice) return res.status(404).json({ message: 'Invoice not found.' })
  if (invoice.status !== 'DRAFT') return res.status(409).json({ message: 'Only draft invoices can be sent.' })
  if (!invoice.sourceQuote || invoice.sourceQuote.status !== 'APPROVED') return res.status(409).json({ message: 'Invoices can only be sent from an approved quote.' })

  const recipientEmail = String(req.body?.recipientEmail ?? invoice.customer.email ?? '').trim().toLowerCase()
  if (!recipientEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) return res.status(400).json({ message: 'Enter a valid customer email address before sending this invoice.' })
  const emailLimit = await dailyEmailLimitReached(organisationId)
  if (emailLimit !== null) return res.status(403).json({ message: limitReachedMessage('emails', emailLimit), code: PLAN_LIMIT_CODE })

  const delivery = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Invoice" WHERE "id" = ${invoice.id} AND "organisationId" = ${organisationId} FOR UPDATE`
    const pending = await tx.invoiceDelivery.findFirst({ where: { invoiceId: invoice.id, status: 'PENDING', createdAt: { gte: new Date(Date.now() - 60_000) } }, select: { id: true } })
    if (pending) return null
    return tx.invoiceDelivery.create({ data: { invoiceId: invoice.id, organisationId, recipientEmail, recipientName: invoice.customer.name, status: 'PENDING' } })
  })
  if (!delivery) return res.status(409).json({ message: 'An invoice email is already being sent. Wait a moment and refresh.' })

  const publicToken = invoice.sourceQuote.publicToken ?? randomBytes(24).toString('base64url')
  const designSnapshot = await normalizedDocumentSnapshot(organisationId, invoice.designSnapshot) as unknown as PrismaTypes.InputJsonValue
  const frozenPdf = resolvePdfSnapshot(designSnapshot, pdfBusiness(invoice.organisation), invoice.organisation.logoUrl)
  const attachPdfRequested = typeof req.body?.attachPdf === 'boolean' ? req.body.attachPdf : frozenPdf.design.email.attachPdf
  if (!invoice.sourceQuote.publicToken) {
    await prisma.quote.update({ where: { id: invoice.sourceQuote.id }, data: { publicToken, tokenRevokedAt: null, tokenRevokedBy: null } })
  }
  const platformUrl = (process.env.PLATFORM_URL ?? 'http://localhost:5174').replace(/\/$/, '')
  const invoiceUrl = `${platformUrl}/quote/${encodeURIComponent(publicToken)}`
  const attachment = await preparePdfEmailAttachment(attachPdfRequested, documentFlags().emailPdfAttach, invoicePdfData(invoice, frozenPdf, invoiceUrl), frozenPdf.design, frozenPdf.logoUrl, uploadsDir, pdfRenderClient())
  const invoiceLines = Array.isArray(invoice.lineItems) ? invoice.lineItems as Array<Record<string, unknown>> : []
  const lineItems = invoiceLines.map((line) => {
    const quantity = Number(line.quantity ?? 0)
    const unitPrice = Number(line.unitPrice ?? 0)
    return {
      description: String(line.description ?? 'Work item'),
      quantity,
      unit: String(line.unit ?? 'unit'),
      unitPrice,
      total: roundMoney(quantity * unitPrice),
    }
  })
  const formatEmailDate = (date: Date | null) => date ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium' }).format(date) : null
  try {
    const result = await sendEmail(
      recipientEmail,
      emailSubjects.invoiceDelivery(invoice.organisation.name ?? 'iQuote', invoice.invoiceNumber),
      invoiceDeliveryEmailHtml({
        recipientName: invoice.customer.name,
        businessName: invoice.organisation.name ?? 'iQuote',
        invoiceNumber: invoice.invoiceNumber,
        quoteNumber: invoice.sourceQuote.documentNumber,
        total: Number(invoice.total),
        amountPaid: Number(invoice.amountPaid),
        balanceDue: Number(invoice.balanceDue),
        currency: invoice.currency,
        issueDate: formatEmailDate(invoice.issueDate) ?? '',
        dueDate: formatEmailDate(invoice.dueDate),
        lineItems,
        notes: invoice.notes,
        invoiceUrl,
        pdfAttached: attachment.attachedPdf,
      }),
      `invoice-delivery/${delivery.id}`,
      organisationId,
      attachment.attachments,
    )
    if (!result) throw new Error('Email provider is not configured. The invoice was not marked as sent.')

    const sentAt = new Date()
    await prisma.invoiceDelivery.update({ where: { id: delivery.id }, data: { status: 'SENT', providerMessageId: result.messageId, sentAt, attachedPdf: attachment.attachedPdf, pdfBytes: attachment.pdfBytes, attachmentError: attachment.attachmentError } })
    const sentStatus = Number(invoice.balanceDue) <= 0.001 ? 'PAID' : Number(invoice.amountPaid) > 0 ? 'PARTIALLY_PAID' : 'SENT'
    const updatedCount = await prisma.invoice.updateMany({ where: { id: invoice.id, organisationId, status: 'DRAFT' }, data: { status: sentStatus, sentAt, designSnapshot } })
    if (!updatedCount.count) return res.status(409).json({ message: 'The invoice was sent, but its status changed at the same time. Refresh the invoice before continuing.' })
    const updated = await prisma.invoice.findFirst({ where: { id: invoice.id, organisationId }, include: { customer: { select: { id: true, name: true, phone: true, email: true } }, job: { select: { id: true, title: true } }, sourceQuote: { select: { id: true, documentNumber: true } }, deliveries: { orderBy: { createdAt: 'desc' }, take: 50 } } })
    if (!updated) return res.status(404).json({ message: 'The invoice was sent, but it could not be reloaded.' })
    return res.json({
      delivery: { id: delivery.id, recipientEmail, providerMessageId: result.messageId, sentAt: sentAt.toISOString(), attachedPdf: attachment.attachedPdf, pdfBytes: attachment.pdfBytes, attachmentError: attachment.attachmentError },
      invoice: { ...updated, subtotal: Number(updated.subtotal), taxTotal: Number(updated.taxTotal), total: Number(updated.total), amountPaid: Number(updated.amountPaid), balanceDue: Number(updated.balanceDue), depositRequired: updated.depositRequired ? Number(updated.depositRequired) : null, depositPaid: Number(updated.depositPaid) },
    })
  } catch (error) {
    const failure = deliveryFailureStatus(error)
    await prisma.invoiceDelivery.update({ where: { id: delivery.id }, data: { status: failure.status, errorMessage: failure.message, attachedPdf: false, pdfBytes: null, attachmentError: attachment.attachmentError, suppressedAt: failure.status === 'SUPPRESSED' ? new Date() : null } })
    return res.status(502).json({ message: failure.message })
  }
})

app.put('/api/invoices/:id', requireTeamRole('OWNER', 'ADMIN'), async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })

  const invoice = await prisma.invoice.findFirst({ where: { id: String(req.params.id ?? ''), organisationId } })
  if (!invoice) return res.status(404).json({ message: 'Invoice not found.' })
  if (invoice.status !== 'DRAFT') return res.status(409).json({ message: 'Only draft invoices can be edited.' })

  const subtotal = req.body?.subtotal !== undefined ? Number(req.body.subtotal) : undefined
  const taxTotal = req.body?.taxTotal !== undefined ? Number(req.body.taxTotal) : undefined
  const notes = req.body?.notes !== undefined ? (String(req.body.notes).trim() || null) : undefined
  const dueDate = req.body?.dueDate !== undefined ? (req.body.dueDate ? new Date(req.body.dueDate) : null) : undefined
  const status = req.body?.status !== undefined ? String(req.body.status).toUpperCase() : undefined
  const depositRequired = req.body?.depositRequired !== undefined ? (req.body.depositRequired === null ? null : Number(req.body.depositRequired)) : undefined

  const data: Record<string, unknown> = {}
  if (subtotal !== undefined) {
    if (!Number.isFinite(subtotal) || subtotal < 0) return res.status(400).json({ message: 'Subtotal must be non-negative.' })
    data.subtotal = subtotal
  }
  if (taxTotal !== undefined) {
    if (!Number.isFinite(taxTotal) || taxTotal < 0) return res.status(400).json({ message: 'Tax total must be non-negative.' })
    data.taxTotal = taxTotal
  }
  if (subtotal !== undefined || taxTotal !== undefined) {
    const s = subtotal ?? Number(invoice.subtotal)
    const t = taxTotal ?? Number(invoice.taxTotal)
    data.total = roundMoney(s + t)
    data.balanceDue = roundMoney(s + t) - Number(invoice.amountPaid)
  }
  if (notes !== undefined) data.notes = notes
  if (dueDate !== undefined) data.dueDate = dueDate && !Number.isNaN(dueDate.getTime()) ? dueDate : null
  if (depositRequired !== undefined) {
    if (depositRequired !== null) {
      if (!Number.isFinite(depositRequired) || depositRequired < 0) return res.status(400).json({ message: 'Deposit required must be non-negative.' })
      const invTotal = Number(data.total ?? invoice.total)
      if (depositRequired > invTotal) return res.status(400).json({ message: 'Deposit required cannot exceed the invoice total.' })
    }
    data.depositRequired = depositRequired
  }
  if (status && VALID_INVOICE_STATUSES.includes(status) && status !== 'DRAFT') {
    if (status === 'SENT') return res.status(400).json({ message: 'Use the invoice send action so the customer receives the invoice by email.' })
    data.status = status
  }

  const updated = await prisma.invoice.update({
    where: { id: invoice.id },
    data: data as never,
    include: { customer: { select: { id: true, name: true } }, job: { select: { id: true, title: true } } },
  })
  res.json({
    invoice: {
      ...updated,
      subtotal: Number(updated.subtotal),
      taxTotal: Number(updated.taxTotal),
      total: Number(updated.total),
      amountPaid: Number(updated.amountPaid),
      balanceDue: Number(updated.balanceDue),
      depositRequired: updated.depositRequired ? Number(updated.depositRequired) : null,
      depositPaid: Number(updated.depositPaid),
    },
  })
})

app.post('/api/invoices/:id/payments', requireTeamRole('OWNER', 'ADMIN'), async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })

  const invoice = await prisma.invoice.findFirst({ where: { id: String(req.params.id ?? ''), organisationId } })
  if (!invoice) return res.status(404).json({ message: 'Invoice not found.' })
  if (invoice.status === 'CANCELLED') return res.status(409).json({ message: 'Cannot record payments on a cancelled invoice.' })
  if (invoice.status === 'DRAFT') return res.status(409).json({ message: 'Send the invoice before recording a payment.' })

  const amount = Number(req.body?.amount ?? 0)
  const method = String(req.body?.method ?? '').toUpperCase()
  const reference = req.body?.reference ? String(req.body.reference).trim() : null
  const idempotencyKey = String(req.body?.idempotencyKey ?? '').trim()
  const paymentDate = req.body?.paymentDate ? new Date(req.body.paymentDate) : new Date()
  const isDeposit = Boolean(req.body?.isDeposit)

  if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ message: 'Payment amount must be a positive number.' })
  if (!VALID_PAYMENT_METHODS.includes(method)) return res.status(400).json({ message: 'Invalid payment method.' })
  if (!/^[A-Za-z0-9._:-]{16,100}$/.test(idempotencyKey)) return res.status(400).json({ message: 'A valid idempotency key is required.' })
  if (paymentDate && Number.isNaN(paymentDate.getTime())) return res.status(400).json({ message: 'Invalid payment date.' })

  // Deposit validation: if flagged as deposit and invoice has depositRequired, amount must not exceed deposit requirement
  if (isDeposit && invoice.depositRequired && amount > Number(invoice.depositRequired) + 0.001) {
    return res.status(400).json({ message: 'Deposit payment cannot exceed the required deposit amount.' })
  }

  // Repeated submissions return the first durable payment row for this exact user action.
  const existingPayment = await prisma.payment.findUnique({ where: { idempotencyKey } })
  if (existingPayment) {
    if (existingPayment.organisationId !== organisationId || existingPayment.invoiceId !== invoice.id || Number(existingPayment.amount) !== roundMoney(amount) || existingPayment.method !== method || existingPayment.reference !== reference) return res.status(409).json({ message: 'This idempotency key has already been used for a different payment.' })
    return res.json({ payment: { ...existingPayment, amount: Number(existingPayment.amount) }, replayed: true })
  }
  const frozenReceiptDesign = await normalizedDocumentSnapshot(organisationId, invoice.designSnapshot) as unknown as PrismaTypes.InputJsonValue

  // Lock the invoice row so concurrent payment posts cannot overwrite each other's totals.
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Invoice" WHERE "id" = ${invoice.id} FOR UPDATE`
    const lockedInvoice = await tx.invoice.findUnique({ where: { id: invoice.id } })
    if (!lockedInvoice || lockedInvoice.organisationId !== organisationId || lockedInvoice.status === 'CANCELLED' || lockedInvoice.status === 'DRAFT') return { conflict: 'Invoice is no longer available for payments.' as const }
    const repeated = await tx.payment.findUnique({ where: { idempotencyKey } })
    if (repeated) {
      if (repeated.organisationId !== organisationId || repeated.invoiceId !== lockedInvoice.id || Number(repeated.amount) !== roundMoney(amount) || repeated.method !== method || repeated.reference !== reference) return { conflict: 'This idempotency key has already been used for a different payment.' as const }
      return { payment: repeated, replayed: true as const }
    }
    const allocationNet = await getNetInvoiceAllocations(tx, lockedInvoice.id, organisationId)
    const refundedBefore = await tx.paymentRefund.aggregate({ where: { invoiceId: lockedInvoice.id, organisationId }, _sum: { amount: true } })
    const currentPaid = roundMoney(allocationNet - Number(refundedBefore._sum.amount ?? 0))
    const dueBefore = roundMoney(Number(lockedInvoice.total) - currentPaid)
    if (amount > dueBefore + 0.001) return { conflict: 'Payment amount exceeds the remaining invoice balance.' as const }

    const paymentId = `pay_${randomBytes(12).toString('hex')}`
    const payment = await tx.payment.create({
      data: {
        id: paymentId,
        receiptNumber: `RCP-${paymentId.toUpperCase()}`,
        invoiceId: invoice.id,
        organisationId,
        idempotencyKey,
        amount,
        currency: invoice.currency,
        method,
        reference,
        isDeposit,
        designSnapshot: frozenReceiptDesign,
        paymentDate: paymentDate && !Number.isNaN(paymentDate.getTime()) ? paymentDate : new Date(),
        receivedBy: user.id,
      },
    })
    await tx.paymentAllocation.create({ data: { organisationId, invoiceId: invoice.id, paymentId: payment.id, eventType: 'ALLOCATE', amount, currency: invoice.currency, idempotencyKey: `opening-payment:${payment.id}`, reason: isDeposit ? 'Deposit payment recorded on invoice' : 'Payment recorded on invoice', actorId: user.id, actorName: user.name } })

    const totalPaid = roundMoney(currentPaid + amount)
    const invoiceTotal = Number(lockedInvoice.total)
    const balanceDue = roundMoney(invoiceTotal - totalPaid)

    let nextStatus: string
    if (totalPaid >= invoiceTotal) {
      nextStatus = 'PAID'
    } else if (totalPaid > 0) {
      nextStatus = 'PARTIALLY_PAID'
    } else {
      nextStatus = invoice.status
    }

    // Update depositPaid if this is a deposit payment
    const depositUpdate: Record<string, unknown> = {}
    if (isDeposit && lockedInvoice.depositRequired) {
      const existingDeposits = await tx.payment.aggregate({ where: { invoiceId: lockedInvoice.id, isDeposit: true, id: { not: paymentId } }, _sum: { amount: true } })
      depositUpdate.depositPaid = roundMoney(Number(existingDeposits._sum.amount ?? 0) + amount)
    }

    await tx.invoice.update({
      where: { id: invoice.id },
      data: {
        amountPaid: totalPaid,
        balanceDue,
        status: nextStatus as never,
        ...depositUpdate,
      },
    })

    await tx.payment.update({ where: { id: payment.id }, data: { designSnapshot: freezeReceiptBalance(frozenReceiptDesign, balanceDue) as unknown as PrismaTypes.InputJsonValue } })

    return { payment, replayed: false as const }
  })

  if ('conflict' in result) return res.status(409).json({ message: result.conflict })
  const { idempotencyKey: _idempotencyKey, ...safePayment } = result.payment
  res.status(result.replayed ? 200 : 201).json({ payment: { ...safePayment, receiptNumber: `RCP-${result.payment.id.toUpperCase()}`, amount: Number(result.payment.amount) }, replayed: result.replayed })
})

app.post('/api/payments/:paymentId/reallocate', requireTeamRole('OWNER', 'ADMIN'), async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const paymentId = String(req.params.paymentId ?? '')
  const fromInvoiceId = String(req.body?.fromInvoiceId ?? '')
  const toInvoiceId = String(req.body?.toInvoiceId ?? '')
  const amount = roundMoney(Number(req.body?.amount))
  const reason = String(req.body?.reason ?? '').trim().slice(0, 500)
  const requestKey = String(req.body?.idempotencyKey ?? '').trim()
  if (!fromInvoiceId || !toInvoiceId || fromInvoiceId === toInvoiceId) return res.status(400).json({ message: 'Choose two different invoices.' })
  if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ message: 'Reallocation amount must be positive.' })
  if (!reason) return res.status(400).json({ message: 'Provide a reason for the reallocation.' })
  if (!/^[A-Za-z0-9._:-]{16,100}$/.test(requestKey)) return res.status(400).json({ message: 'A valid idempotency key is required.' })

  const replay = await prisma.paymentAllocation.findUnique({ where: { idempotencyKey: `${requestKey}:allocate` } })
  if (replay) {
    const reversal = await prisma.paymentAllocation.findUnique({ where: { idempotencyKey: `${requestKey}:reverse` } })
    if (replay.organisationId !== organisationId || replay.paymentId !== paymentId || replay.invoiceId !== toInvoiceId || Number(replay.amount) !== roundMoney(amount) || replay.reason !== reason || !reversal || reversal.invoiceId !== fromInvoiceId || Number(reversal.amount) !== roundMoney(amount)) return res.status(409).json({ message: 'This request key has already been used for a different reallocation.' })
    return res.json({ reallocated: true, replayed: true })
  }
  const result = await prisma.$transaction(async (tx) => {
    const ids = [fromInvoiceId, toInvoiceId].sort()
    await tx.$queryRaw`SELECT "id" FROM "Invoice" WHERE "id" = ${ids[0]} OR "id" = ${ids[1]} ORDER BY "id" FOR UPDATE`
    await tx.$queryRaw`SELECT "id" FROM "Payment" WHERE "id" = ${paymentId} FOR UPDATE`
    const [payment, source, target] = await Promise.all([
      tx.payment.findFirst({ where: { id: paymentId, organisationId } }),
      tx.invoice.findFirst({ where: { id: fromInvoiceId, organisationId } }),
      tx.invoice.findFirst({ where: { id: toInvoiceId, organisationId } }),
    ])
    if (!payment || !source || !target) return { error: 'Payment or invoice not found.' as const }
    const existing = await tx.paymentAllocation.findUnique({ where: { idempotencyKey: `${requestKey}:allocate` } })
    if (existing) {
      const reversal = await tx.paymentAllocation.findUnique({ where: { idempotencyKey: `${requestKey}:reverse` } })
      if (existing.organisationId !== organisationId || existing.paymentId !== paymentId || existing.invoiceId !== toInvoiceId || Number(existing.amount) !== roundMoney(amount) || existing.reason !== reason || !reversal || reversal.invoiceId !== fromInvoiceId || Number(reversal.amount) !== roundMoney(amount)) return { error: 'This request key has already been used for a different reallocation.' as const }
      return { replayed: true as const }
    }
    if (source.status === 'CANCELLED' || source.status === 'DRAFT' || target.status === 'CANCELLED' || target.status === 'DRAFT') return { error: 'Both invoices must be active sent invoices.' as const }
    if (source.customerId !== target.customerId || source.currency !== target.currency || source.currency !== payment.currency) return { error: 'Payments can only move between invoices for the same customer and currency.' as const }
    const [refunds, sourceAllocated, sourceReversed, targetPaid, targetReversed, targetRefunds] = await Promise.all([
      tx.paymentRefund.aggregate({ where: { organisationId, paymentId }, _sum: { amount: true } }),
      tx.paymentAllocation.aggregate({ where: { organisationId, invoiceId: source.id, paymentId, eventType: 'ALLOCATE' }, _sum: { amount: true } }),
      tx.paymentAllocation.aggregate({ where: { organisationId, invoiceId: source.id, paymentId, eventType: 'REVERSE' }, _sum: { amount: true } }),
      tx.paymentAllocation.aggregate({ where: { organisationId, invoiceId: target.id, eventType: 'ALLOCATE' }, _sum: { amount: true } }),
      tx.paymentAllocation.aggregate({ where: { organisationId, invoiceId: target.id, eventType: 'REVERSE' }, _sum: { amount: true } }),
      tx.paymentRefund.aggregate({ where: { organisationId, invoiceId: target.id }, _sum: { amount: true } }),
    ])
    if (Number(refunds._sum.amount ?? 0) > 0) return { error: 'A payment with a recorded refund cannot be reallocated.' as const }
    const sourceAmount = roundMoney(Number(sourceAllocated._sum.amount ?? 0) - Number(sourceReversed._sum.amount ?? 0))
    if (amount > sourceAmount + 0.001) return { error: 'Reallocation exceeds the amount currently assigned to the source invoice.' as const }
    const targetNet = roundMoney(Number(targetPaid._sum.amount ?? 0) - Number(targetReversed._sum.amount ?? 0) - Number(targetRefunds._sum.amount ?? 0))
    if (amount > Number(target.total) - targetNet + 0.001) return { error: 'Reallocation exceeds the target invoice balance.' as const }
    await tx.paymentAllocation.create({ data: { organisationId, invoiceId: source.id, paymentId, eventType: 'REVERSE', amount, currency: payment.currency, idempotencyKey: `${requestKey}:reverse`, reason, actorId: user.id, actorName: user.name } })
    await tx.paymentAllocation.create({ data: { organisationId, invoiceId: target.id, paymentId, eventType: 'ALLOCATE', amount, currency: payment.currency, idempotencyKey: `${requestKey}:allocate`, reason, actorId: user.id, actorName: user.name } })
    await Promise.all([updateInvoiceFromLedger(tx, source, organisationId), updateInvoiceFromLedger(tx, target, organisationId)])
    return { replayed: false as const }
  })
  if ('error' in result) return res.status(409).json({ message: result.error })
  return res.status(result.replayed ? 200 : 201).json({ reallocated: true, replayed: result.replayed })
})

app.post('/api/invoices/:id/refunds', requireTeamRole('OWNER', 'ADMIN'), async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const invoice = await prisma.invoice.findFirst({ where: { id: String(req.params.id ?? ''), organisationId } })
  if (!invoice) return res.status(404).json({ message: 'Invoice not found.' })
  if (invoice.status === 'CANCELLED') return res.status(409).json({ message: 'A cancelled invoice cannot be refunded.' })
  if (invoice.status === 'DRAFT') return res.status(409).json({ message: 'A draft invoice cannot have recorded refunds.' })
  if (req.body?.confirmedExternally !== true) return res.status(400).json({ message: 'Complete the refund outside iQuote first, then confirm it here.' })

  const paymentId = String(req.body?.paymentId ?? '').trim()
  const idempotencyKey = String(req.body?.idempotencyKey ?? '').trim()
  const amount = roundMoney(Number(req.body?.amount))
  const method = String(req.body?.method ?? '').toUpperCase()
  const reference = String(req.body?.reference ?? '').trim() || null
  const reason = String(req.body?.reason ?? '').trim().slice(0, 500)
  const refundedAt = req.body?.refundedAt ? new Date(req.body.refundedAt) : new Date()
  if (!paymentId) return res.status(400).json({ message: 'Choose the payment being refunded.' })
  if (!/^[\w:-]{12,120}$/.test(idempotencyKey)) return res.status(400).json({ message: 'Refresh the refund form and try again.' })
  if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ message: 'Refund amount must be greater than zero.' })
  if (!['CASH', 'BANK_TRANSFER', 'MOBILE_MONEY', 'OTHER'].includes(method)) return res.status(400).json({ message: 'Choose how the refund was sent.' })
  if (!reason) return res.status(400).json({ message: 'Enter a reason for the refund.' })
  if (Number.isNaN(refundedAt.getTime())) return res.status(400).json({ message: 'Enter a valid refund date.' })

  const repeated = await prisma.paymentRefund.findUnique({ where: { idempotencyKey } })
  if (repeated) {
    if (repeated.organisationId !== organisationId || repeated.invoiceId !== invoice.id || repeated.paymentId !== paymentId || Number(repeated.amount) !== amount || repeated.method !== method || repeated.reference !== reference || repeated.reason !== reason) return res.status(409).json({ message: 'This refund request key has already been used for a different refund.' })
    return res.json({ refund: { ...repeated, amount: Number(repeated.amount) }, replayed: true })
  }
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Invoice" WHERE "id" = ${invoice.id} FOR UPDATE`
    const current = await tx.invoice.findUnique({ where: { id: invoice.id } })
    if (!current || current.organisationId !== organisationId || current.status === 'CANCELLED' || current.status === 'DRAFT') return { conflict: 'Invoice is no longer available for refunds.' as const }
    const priorRequest = await tx.paymentRefund.findUnique({ where: { idempotencyKey } })
    if (priorRequest) {
      if (priorRequest.organisationId !== organisationId || priorRequest.invoiceId !== current.id || priorRequest.paymentId !== paymentId || Number(priorRequest.amount) !== amount || priorRequest.method !== method || priorRequest.reference !== reference || priorRequest.reason !== reason) return { conflict: 'This refund request key has already been used for a different refund.' as const }
      return { refund: priorRequest, replayed: true as const }
    }
    const payment = await tx.payment.findFirst({ where: { id: paymentId, organisationId } })
    if (!payment) return { conflict: 'Choose a payment recorded in this workspace.' as const }
    const [existingRefund, allocated, reversed] = await Promise.all([
      tx.paymentRefund.aggregate({ where: { organisationId, paymentId: payment.id }, _sum: { amount: true } }),
      tx.paymentAllocation.aggregate({ where: { organisationId, paymentId: payment.id, invoiceId: current.id, eventType: 'ALLOCATE' }, _sum: { amount: true } }),
      tx.paymentAllocation.aggregate({ where: { organisationId, paymentId: payment.id, invoiceId: current.id, eventType: 'REVERSE' }, _sum: { amount: true } }),
    ])
    const refundable = roundMoney(Math.min(Number(payment.amount) - Number(existingRefund._sum.amount ?? 0), Number(allocated._sum.amount ?? 0) - Number(reversed._sum.amount ?? 0)))
    if (amount > refundable + 0.001) return { conflict: 'Refund amount exceeds the unrefunded part of this payment.' as const }
    const refund = await tx.paymentRefund.create({ data: { organisationId, invoiceId: current.id, paymentId: payment.id, idempotencyKey, amount, currency: payment.currency, method, reference, reason, refundedAt, recordedBy: user.id, recordedByName: user.name } })
    await updateInvoiceFromLedger(tx, current, organisationId)
    return { refund, replayed: false as const }
  })
  if ('conflict' in result) return res.status(409).json({ message: result.conflict })
  return res.status(result.replayed ? 200 : 201).json({ refund: { ...result.refund, amount: Number(result.refund.amount) }, replayed: result.replayed })
})

async function applyCustomerMpesaPayment(attemptId: string, providerReference: string | null) {
  return prisma.$transaction(async (tx) => {
    const attempt = await tx.invoicePaymentAttempt.findUnique({ where: { id: attemptId } })
    if (!attempt) return { ok: false as const, message: 'Payment request was not found.' }
    if (attempt.status === 'PAID') return { ok: true as const, replayed: true }
    if (!['PENDING', 'UNKNOWN'].includes(attempt.status)) return { ok: false as const, message: 'Payment request is no longer pending.' }
    await tx.$queryRaw`SELECT "id" FROM "Invoice" WHERE "id" = ${attempt.invoiceId} FOR UPDATE`
    const invoice = await tx.invoice.findUnique({ where: { id: attempt.invoiceId } })
    if (!invoice || invoice.organisationId !== attempt.organisationId || invoice.status === 'CANCELLED' || invoice.status === 'DRAFT') {
      await tx.invoicePaymentAttempt.update({ where: { id: attempt.id }, data: { status: 'FAILED', statusDescription: 'Invoice is no longer available.', completedAt: new Date() } })
      return { ok: false as const, message: 'Invoice is no longer available.' }
    }
    const currentAttempt = await tx.invoicePaymentAttempt.findUnique({ where: { id: attempt.id } })
    if (!currentAttempt || !['PENDING', 'UNKNOWN'].includes(currentAttempt.status)) return { ok: currentAttempt?.status === 'PAID', replayed: true as const }
    const allocationNet = await getNetInvoiceAllocations(tx, invoice.id, attempt.organisationId)
    const refundedBefore = await tx.paymentRefund.aggregate({ where: { invoiceId: invoice.id, organisationId: attempt.organisationId }, _sum: { amount: true } })
    const amount = Number(attempt.amount)
    const currentPaid = roundMoney(allocationNet - Number(refundedBefore._sum.amount ?? 0))
    const totalPaid = roundMoney(currentPaid + amount)
    const invoiceTotal = Number(invoice.total)
    if (amount <= 0 || totalPaid > invoiceTotal + 0.001) {
      await tx.invoicePaymentAttempt.update({ where: { id: attempt.id }, data: { status: 'REVIEW', statusDescription: 'Confirmed amount is above the remaining invoice balance. Review this transaction before reconciling.', completedAt: new Date() } })
      return { ok: false as const, message: 'Payment needs manual review because the invoice balance changed.' }
    }
    const paymentId = `pay_${randomBytes(12).toString('hex')}`
    const [organisation, subscription] = await Promise.all([
      tx.organisation.findUnique({ where: { id: attempt.organisationId }, select: { documentDesign: true, name: true, email: true, phone: true, country: true, website: true, logoUrl: true, address: true, kraPin: true, vatNumber: true } }),
      tx.subscription.findUnique({ where: { organisationId: attempt.organisationId }, select: { plan: true, status: true } }),
    ])
    if (!organisation) return { ok: false as const, message: 'Business workspace was not found.' }
    const currentSnapshot = freezePdfSnapshot(resolveEffectiveDesign(organisation.documentDesign, subscription?.plan, subscription?.status), pdfBusiness(organisation), organisation.logoUrl)
    const resolvedSnapshot = resolvePdfSnapshot(invoice.designSnapshot ?? currentSnapshot, currentSnapshot.business, currentSnapshot.business.logoUrl)
    const paymentDesign = freezePdfSnapshot(resolvedSnapshot.design, resolvedSnapshot.business, resolvedSnapshot.logoUrl)
    await tx.payment.create({ data: {
      id: paymentId, receiptNumber: `RCP-${paymentId.toUpperCase()}`,
      invoiceId: invoice.id, organisationId: attempt.organisationId, idempotencyKey: `ncba-stk:${attempt.id}`,
      amount, currency: attempt.currency, method: 'MOBILE_MONEY', reference: providerReference || attempt.transactionId,
      designSnapshot: paymentDesign as unknown as PrismaTypes.InputJsonValue,
      paymentDate: new Date(), receivedBy: attempt.requestedBy,
    } })
    await tx.paymentAllocation.create({ data: { organisationId: attempt.organisationId, invoiceId: invoice.id, paymentId, eventType: 'ALLOCATE', amount, currency: attempt.currency, idempotencyKey: `opening-mpesa:${attempt.id}`, reason: 'NCBA M-Pesa payment applied to invoice', actorId: attempt.requestedBy, actorName: 'M-Pesa settlement' } })
    const balanceDue = roundMoney(invoiceTotal - totalPaid)
    await tx.payment.update({ where: { id: paymentId }, data: { designSnapshot: freezeReceiptBalance(paymentDesign, balanceDue) as unknown as PrismaTypes.InputJsonValue } })
    await tx.invoice.update({ where: { id: invoice.id }, data: { amountPaid: totalPaid, balanceDue, status: balanceDue <= 0 ? 'PAID' : 'PARTIALLY_PAID' } })
    await tx.invoicePaymentAttempt.update({ where: { id: attempt.id }, data: { status: 'PAID', statusDescription: 'Payment confirmed by NCBA.', providerReference: providerReference || attempt.providerReference, completedAt: new Date() } })
    return { ok: true as const, replayed: false }
  })
}

async function refreshCustomerMpesaAttempt(attempt: Awaited<ReturnType<typeof prisma.invoicePaymentAttempt.findFirst>>) {
  if (!attempt || !['PENDING', 'UNKNOWN'].includes(attempt.status) || !attempt.transactionId || Date.now() - attempt.updatedAt.getTime() < 5_000) return attempt
  try {
    const credentials = { username: decryptEmailSecret(attempt.gatewayUsernameCiphertext), secretKey: decryptEmailSecret(attempt.gatewaySecretCiphertext) }
    const result = await queryMerchantStkPush(attempt.transactionId, credentials)
    const status = String(result.status ?? result.Status ?? result.TransactionStatus ?? 'PENDING').toUpperCase()
    if (status === 'SUCCESS') {
      await applyCustomerMpesaPayment(attempt.id, attempt.providerReference)
    } else if (status === 'FAILED' || status === 'CANCELLED') {
      await prisma.invoicePaymentAttempt.updateMany({ where: { id: attempt.id, status: { in: ['PENDING', 'UNKNOWN'] } }, data: { status: 'FAILED', statusDescription: result.description ?? result.StatusDescription ?? 'Customer did not complete the M-Pesa payment.', completedAt: new Date() } })
    } else if (result.description || result.StatusDescription) {
      await prisma.invoicePaymentAttempt.updateMany({ where: { id: attempt.id, status: { in: ['PENDING', 'UNKNOWN'] } }, data: { statusDescription: result.description ?? result.StatusDescription } })
    }
    return prisma.invoicePaymentAttempt.findUnique({ where: { id: attempt.id } })
  } catch {
    return attempt
  }
}

app.post('/api/invoices/:id/mpesa/stk', requireTeamRole('OWNER', 'ADMIN'), async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const entMpesa = await getEntitlements(organisationId)
  if (!featureAllowed(entMpesa, 'customerMpesa')) { return res.status(403).json({ message: featureUnavailableMessage('customerMpesa', 'M-Pesa customer collection'), code: PLAN_FEATURE_CODE }) }
  const invoice = await prisma.invoice.findFirst({ where: { id: String(req.params.id ?? ''), organisationId }, include: { customer: { select: { phone: true } } } })
  if (!invoice) return res.status(404).json({ message: 'Invoice not found.' })
  if (invoice.status === 'DRAFT' || invoice.status === 'CANCELLED' || invoice.status === 'PAID') return res.status(409).json({ message: 'Send the invoice first and make sure it has a balance due.' })
  if (invoice.currency !== 'KES') return res.status(409).json({ message: 'NCBA M-Pesa collection currently supports KES invoices only.' })
  const settings = await prisma.tenantPaymentSettings.findUnique({ where: { organisationId } })
  if (!settings?.enabled || !settings.stkUsernameCiphertext || !settings.stkSecretCiphertext) return res.status(409).json({ message: 'Set up and enable your business M-Pesa collection in Settings first.' })
  const phone = normalizeKenyanMobile(req.body?.phone ?? invoice.customer.phone)
  const amount = Number(req.body?.amount ?? invoice.balanceDue)
  const idempotencyKey = String(req.header('Idempotency-Key') ?? '').trim()
  const balanceDue = Number(invoice.balanceDue)
  if (!phone) return res.status(400).json({ message: 'Enter a valid Kenyan M-Pesa number.' })
  if (!Number.isFinite(amount) || amount <= 0 || amount > balanceDue + 0.001) return res.status(400).json({ message: 'Enter an amount up to the remaining invoice balance.' })
  if (!/^[\w:-]{12,120}$/.test(idempotencyKey)) return res.status(400).json({ message: 'Refresh the payment form and try again.' })
  const repeated = await prisma.invoicePaymentAttempt.findUnique({ where: { idempotencyKey } })
  if (repeated) {
    if (repeated.organisationId !== organisationId || repeated.invoiceId !== invoice.id || Number(repeated.amount) !== roundMoney(amount) || repeated.phone !== phone) return res.status(409).json({ message: 'This payment request key has already been used for a different customer payment.' })
    return res.json({ payment: { id: repeated.id, amount: Number(repeated.amount), currency: repeated.currency, status: repeated.status, statusDescription: repeated.statusDescription, queryable: Boolean(repeated.transactionId), phone: `${repeated.phone.slice(0, 5)}••••${repeated.phone.slice(-2)}` }, replayed: true })
  }
  const openedAttempt = await prisma.invoicePaymentAttempt.findFirst({ where: { invoiceId: invoice.id, status: { in: ['PENDING', 'UNKNOWN', 'REVIEW'] } } })
  if (openedAttempt) return res.status(409).json({ message: 'An M-Pesa request still needs a confirmed result for this invoice. Check its status before sending another.' })
  const merchantCode = settings.merchantType === 'TILL' ? settings.tillNumber : settings.paybillNumber
  if (!merchantCode) return res.status(409).json({ message: 'The configured Till or Paybill number is missing.' })
  const credentials = { username: decryptEmailSecret(settings.stkUsernameCiphertext), secretKey: decryptEmailSecret(settings.stkSecretCiphertext) }
  let attempt: Awaited<ReturnType<typeof prisma.invoicePaymentAttempt.create>>
  try {
    attempt = await prisma.invoicePaymentAttempt.create({ data: {
      organisationId, invoiceId: invoice.id, requestedBy: user.id, idempotencyKey, merchantType: settings.merchantType,
      merchantCode, invoiceNumber: invoice.invoiceNumber, phone, amount, currency: invoice.currency,
      gatewayUsernameCiphertext: settings.stkUsernameCiphertext, gatewaySecretCiphertext: settings.stkSecretCiphertext,
      statusDescription: 'Starting the secure M-Pesa prompt.',
    } })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return res.status(409).json({ message: 'An M-Pesa request is already being started for this invoice. Refresh its payment history before retrying.' })
    throw error
  }
  try {
    // NCBA Till merchants route through bank Paybill 880100, with their Till as AccountNo.
    // A Paybill merchant routes to its shortcode and uses the invoice number as BillRef.
    const provider = await initiateMerchantStkPush({ credentials, telephone: phone, amount,
      paybillNumber: settings.merchantType === 'TILL' ? '880100' : merchantCode,
      accountNo: settings.merchantType === 'TILL' ? merchantCode : invoice.invoiceNumber,
    })
    const updated = await prisma.invoicePaymentAttempt.update({ where: { id: attempt.id }, data: { transactionId: provider.TransactionID, providerReference: provider.ReferenceID, statusDescription: provider.StatusDescription || 'Approve the M-Pesa prompt on the customer’s phone.' } })
    return res.status(201).json({ payment: { id: updated.id, amount: Number(updated.amount), currency: updated.currency, status: updated.status, statusDescription: updated.statusDescription, queryable: Boolean(updated.transactionId), phone: `${updated.phone.slice(0, 5)}••••${updated.phone.slice(-2)}` } })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'NCBA could not start this payment.'
    const ambiguous = error instanceof NcbaMerchantRequestError && error.ambiguous
    await prisma.invoicePaymentAttempt.update({ where: { id: attempt.id }, data: { status: ambiguous ? 'UNKNOWN' : 'FAILED', statusDescription: message, completedAt: ambiguous ? null : new Date() } })
    return res.status(ambiguous ? 202 : 502).json({ message, ...(ambiguous ? { payment: { id: attempt.id, amount: Number(attempt.amount), currency: attempt.currency, status: 'UNKNOWN', statusDescription: message, queryable: false, phone: `${attempt.phone.slice(0, 5)}••••${attempt.phone.slice(-2)}` } } : {}) })
  }
})

app.get('/api/invoices/:id/mpesa/attempts', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const invoice = await prisma.invoice.findFirst({ where: { id: String(req.params.id ?? ''), organisationId }, select: { id: true } })
  if (!invoice) return res.status(404).json({ message: 'Invoice not found.' })
  let attempts = await prisma.invoicePaymentAttempt.findMany({
    where: { invoiceId: invoice.id, organisationId }, orderBy: { createdAt: 'desc' }, take: 20,
    select: { id: true, merchantType: true, phone: true, amount: true, currency: true, status: true, statusDescription: true, transactionId: true, providerReference: true, createdAt: true, completedAt: true },
  })
  const unresolved = attempts.find((attempt) => ['PENDING', 'UNKNOWN'].includes(attempt.status))
  if (unresolved) {
    await refreshCustomerMpesaAttempt(await prisma.invoicePaymentAttempt.findUnique({ where: { id: unresolved.id } }))
    attempts = await prisma.invoicePaymentAttempt.findMany({
      where: { invoiceId: invoice.id, organisationId }, orderBy: { createdAt: 'desc' }, take: 20,
      select: { id: true, merchantType: true, phone: true, amount: true, currency: true, status: true, statusDescription: true, transactionId: true, providerReference: true, createdAt: true, completedAt: true },
    })
  }
  return res.json({ attempts: attempts.map((attempt) => ({ ...attempt, phone: `${attempt.phone.slice(0, 5)}••••${attempt.phone.slice(-2)}`, amount: Number(attempt.amount) })) })
})

app.get('/api/invoices/:id/mpesa/attempts/:attemptId', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(404).json({ message: 'Payment request was not found.' })
  const attempt = await prisma.invoicePaymentAttempt.findFirst({ where: { id: String(req.params.attemptId), invoiceId: String(req.params.id), organisationId } })
  if (!attempt) return res.status(404).json({ message: 'Payment request was not found.' })
  const updated = await refreshCustomerMpesaAttempt(attempt)
  return res.json({ payment: { id: updated?.id, status: updated?.status, statusDescription: updated?.statusDescription, amount: Number(updated?.amount ?? 0), currency: updated?.currency ?? 'KES', paidAt: updated?.completedAt, queryable: Boolean(updated?.transactionId), phone: `${attempt.phone.slice(0, 5)}••••${attempt.phone.slice(-2)}` } })
})

app.get('/api/invoices/:id/payments', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })

  const invoice = await prisma.invoice.findFirst({ where: { id: String(req.params.id ?? ''), organisationId } })
  if (!invoice) return res.status(404).json({ message: 'Invoice not found.' })

  const payments = await listInvoiceAllocatedPayments(prisma, invoice.id, organisationId)
  res.json({ payments })
})

// ---- Receipt delivery: email a payment receipt to the customer ----

app.post('/api/payments/:paymentId/send-receipt', requireTeamRole('OWNER', 'ADMIN'), async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })

  const paymentId = String(req.params.paymentId ?? '')
  const recipientEmail = String(req.body?.recipientEmail ?? '').trim().toLowerCase()
  const recipientName = String(req.body?.recipientName ?? '').trim() || null
  const customMessage = req.body?.message ? String(req.body.message).trim() : null

  if (!recipientEmail) return res.status(400).json({ message: 'Recipient email is required.' })
  if (!isValidEmail(recipientEmail)) return res.status(400).json({ message: 'Enter a valid email address.' })

  const emailLimit = await dailyEmailLimitReached(organisationId)
  if (emailLimit !== null) return res.status(403).json({ message: limitReachedMessage('emails', emailLimit), code: PLAN_LIMIT_CODE })
  const payment = await prisma.payment.findFirst({
    where: { id: paymentId, organisationId },
    include: {
      invoice: { select: { invoiceNumber: true, balanceDue: true, designSnapshot: true, customer: { select: { id: true, name: true, email: true, phone: true } } } },
      organisation: { select: { id: true, name: true, currency: true, email: true, phone: true, country: true, website: true, logoUrl: true, address: true, kraPin: true, vatNumber: true } },
    },
  })
  if (!payment) return res.status(404).json({ message: 'Payment not found.' })

  const delivery = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Payment" WHERE "id" = ${paymentId} AND "organisationId" = ${organisationId} FOR UPDATE`
    // A send that never finished (crash, timeout, dropped connection) leaves a PENDING row behind. Close those out
    // so they neither show "Sending" forever nor block a retry with the 5-minute duplicate guard below.
    await tx.receiptDelivery.updateMany({ where: { paymentId, status: 'PENDING', createdAt: { lt: new Date(Date.now() - 2 * 60_000) } }, data: { status: 'FAILED', errorMessage: 'This send did not finish. You can send the receipt again.' } })
    const recent = await tx.receiptDelivery.findFirst({ where: { paymentId, recipientEmail, status: { not: 'FAILED' }, createdAt: { gte: new Date(Date.now() - 5 * 60_000) } }, select: { id: true } })
    if (recent) return null
    return tx.receiptDelivery.create({ data: { paymentId: payment.id, organisationId, recipientEmail, recipientName, status: 'PENDING' } })
  })
  if (!delivery) return res.status(409).json({ message: 'A receipt email was recently sent to this recipient. Wait 5 minutes before sending it again.' })

  // Everything between creating the PENDING row and sending must be inside a try: an unexpected throw here used to
  // leave the request hanging and the delivery stuck on PENDING, so the receipt looked like it was still sending.
  let attachment: Awaited<ReturnType<typeof preparePdfEmailAttachment>>
  try {
    const fallbackBusiness = pdfBusiness(payment.organisation)
    const sourceSnapshot = payment.designSnapshot ?? payment.invoice.designSnapshot
    const frozenPdf = resolvePdfSnapshot(sourceSnapshot, fallbackBusiness, payment.organisation.logoUrl)
    const attachPdfRequested = typeof req.body?.attachPdf === 'boolean' ? req.body.attachPdf : frozenPdf.design.email.attachPdf
    const receiptData: PdfData = {
      kind: 'receipt', documentNumber: payment.receiptNumber, invoiceNumber: payment.invoice.invoiceNumber,
      paymentDate: payment.paymentDate.toISOString(), currency: payment.currency, amount: Number(payment.amount),
      balanceDue: readReceiptBalance(payment.designSnapshot, Number(payment.invoice.balanceDue)), method: payment.method, reference: payment.reference,
      customer: { name: payment.invoice.customer.name, email: payment.invoice.customer.email, phone: payment.invoice.customer.phone },
      business: frozenPdf.business,
    }
    attachment = await preparePdfEmailAttachment(attachPdfRequested, documentFlags().emailPdfAttach, receiptData, frozenPdf.design, frozenPdf.logoUrl, uploadsDir, pdfRenderClient())
  } catch (error) {
    console.error(JSON.stringify({ event: 'receipt_delivery_prepare_failed', deliveryId: delivery.id, paymentId, message: error instanceof Error ? error.message : 'Unknown error' }))
    await prisma.receiptDelivery.update({ where: { id: delivery.id }, data: { status: 'FAILED', errorMessage: 'The receipt could not be prepared.', attachedPdf: false, pdfBytes: null } }).catch(() => undefined)
    return res.status(500).json({ message: 'The receipt could not be prepared, so nothing was sent. Please try again.', deliveryId: delivery.id })
  }

  try {
    const result = await sendEmail(
      recipientEmail,
      emailSubjects.receiptDelivery(payment.organisation.name ?? 'iQuote', payment.receiptNumber),
      receiptDeliveryEmailHtml({
        recipientName: recipientName ?? payment.invoice.customer.name,
        businessName: payment.organisation.name ?? 'iQuote',
        receiptNumber: payment.receiptNumber,
        invoiceNumber: payment.invoice.invoiceNumber,
        amount: Number(payment.amount),
        currency: payment.currency,
        method: payment.method,
        reference: payment.reference,
        paymentDate: payment.paymentDate.toISOString(),
        customMessage,
        pdfAttached: attachment.attachedPdf,
      }),
      `receipt-delivery/${delivery.id}`,
      payment.organisationId,
      attachment.attachments,
    )

    const now = new Date()
    await prisma.receiptDelivery.update({
      where: { id: delivery.id },
      data: {
        status: result !== false ? 'SENT' : 'FAILED',
        providerMessageId: result !== false ? (result.messageId ?? null) : null,
        sentAt: result !== false ? now : null,
        errorMessage: result === false ? 'Email provider is not configured. Set RESEND_API_KEY and a verified sender address.' : null,
        attachedPdf: result !== false && attachment.attachedPdf,
        pdfBytes: result !== false ? attachment.pdfBytes : null,
        attachmentError: attachment.attachmentError,
      },
    })

    if (result === false) {
      return res.status(502).json({ message: 'Email provider is not configured. Set RESEND_API_KEY and a verified sender address to send receipts by email.', deliveryId: delivery.id })
    }

    res.json({
      delivery: {
        id: delivery.id,
        recipientEmail,
        recipientName,
        status: 'SENT',
        providerMessageId: result.messageId ?? null,
        sentAt: now.toISOString(),
        attachedPdf: attachment.attachedPdf,
        pdfBytes: attachment.pdfBytes,
        attachmentError: attachment.attachmentError,
      },
    })
  } catch (error) {
    const failure = deliveryFailureStatus(error)
    await prisma.receiptDelivery.update({
      where: { id: delivery.id },
      data: { status: failure.status, errorMessage: failure.message, attachedPdf: false, pdfBytes: null, attachmentError: attachment.attachmentError, suppressedAt: failure.status === 'SUPPRESSED' ? new Date() : null },
    })
    res.status(502).json({ message: failure.message, deliveryId: delivery.id })
  }
})

app.get('/api/payments/:paymentId/deliveries', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })

  const paymentId = String(req.params.paymentId ?? '')
  const payment = await prisma.payment.findFirst({ where: { id: paymentId, organisationId }, select: { id: true } })
  if (!payment) return res.status(404).json({ message: 'Payment not found.' })

  const deliveries = await prisma.receiptDelivery.findMany({
    where: { paymentId },
    orderBy: { createdAt: 'desc' },
    select: { id: true, recipientEmail: true, recipientName: true, status: true, providerMessageId: true, errorMessage: true, attachedPdf: true, pdfBytes: true, attachmentError: true, sentAt: true, createdAt: true },
  })
  res.json({ deliveries })
})

app.get('/api/export/workspace.json', requireTeamRole('OWNER', 'ADMIN'), async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })

  const [organisation, members, customers, quotes, jobs, invoices, paymentAttempts, serviceItems, quoteTemplates, subscription, emailSettings] = await Promise.all([
    prisma.organisation.findUnique({ where: { id: organisationId }, select: { id: true, name: true, email: true, phone: true, country: true, businessType: true, currency: true, defaultTaxRate: true, quotePrefix: true, logoUrl: true, logoWidth: true, logoHeight: true, website: true, paymentInstructions: true, terms: true, createdAt: true, updatedAt: true } }),
    prisma.user.findMany({ where: { activeOrganisationId: organisationId }, orderBy: { createdAt: 'asc' }, select: { id: true, name: true, email: true, role: true, teamRole: true, emailVerifiedAt: true, createdAt: true } }),
    prisma.customer.findMany({ where: { organisationId }, orderBy: { createdAt: 'asc' }, select: { id: true, name: true, phone: true, email: true, archivedAt: true, createdAt: true, updatedAt: true } }),
    prisma.quote.findMany({ where: { organisationId }, orderBy: { createdAt: 'asc' }, select: { id: true, documentNumber: true, status: true, currency: true, validUntil: true, notes: true, terms: true, subtotal: true, taxTotal: true, total: true, viewedAt: true, decisionComment: true, decidedAt: true, tokenRevokedAt: true, version: true, parentQuoteId: true, createdAt: true, updatedAt: true, customerId: true, lines: { orderBy: { position: 'asc' }, select: { id: true, description: true, quantity: true, unit: true, unitPrice: true, taxRate: true, position: true } } } }),
    prisma.job.findMany({ where: { organisationId }, orderBy: { createdAt: 'asc' }, select: { id: true, quoteId: true, ownerId: true, owner: { select: { id: true, name: true, email: true } }, customerId: true, title: true, description: true, status: true, currency: true, startDate: true, endDate: true, acceptedQuoteSnapshot: true, createdAt: true, updatedAt: true, milestones: { orderBy: { position: 'asc' }, select: { id: true, title: true, description: true, dueDate: true, completedAt: true, position: true, customerVisible: true, createdAt: true } }, costs: { orderBy: { incurredAt: 'asc' }, select: { id: true, category: true, description: true, amount: true, currency: true, incurredBy: true, incurredAt: true, createdAt: true } }, activities: { orderBy: { createdAt: 'asc' }, select: { id: true, actorId: true, actorName: true, action: true, details: true, createdAt: true } }, attachments: { orderBy: { createdAt: 'asc' }, select: { id: true, originalFilename: true, mimeType: true, sizeBytes: true, uploadedBy: true, uploaderName: true, createdAt: true } } } }),
    prisma.invoice.findMany({ where: { organisationId }, orderBy: { createdAt: 'asc' }, select: { id: true, jobId: true, sourceQuoteId: true, lineItems: true, customerId: true, invoiceNumber: true, status: true, currency: true, subtotal: true, taxTotal: true, total: true, amountPaid: true, balanceDue: true, depositRequired: true, depositPaid: true, sentAt: true, issueDate: true, dueDate: true, notes: true, createdAt: true, updatedAt: true, deliveries: { orderBy: { createdAt: 'asc' }, select: { id: true, recipientEmail: true, recipientName: true, providerMessageId: true, status: true, errorMessage: true, attachedPdf: true, pdfBytes: true, attachmentError: true, sentAt: true, deliveredAt: true, bouncedAt: true, suppressedAt: true, createdAt: true } }, payments: { orderBy: { paymentDate: 'asc' }, select: { id: true, amount: true, currency: true, method: true, reference: true, isDeposit: true, paymentDate: true, receivedBy: true, createdAt: true, refunds: { select: { id: true, amount: true, currency: true, method: true, reference: true, reason: true, refundedAt: true, recordedByName: true, createdAt: true } }, receiptDeliveries: { orderBy: { createdAt: 'asc' }, select: { id: true, recipientEmail: true, recipientName: true, status: true, providerMessageId: true, errorMessage: true, attachedPdf: true, pdfBytes: true, attachmentError: true, sentAt: true, createdAt: true } } } }, paymentAllocations: { orderBy: { createdAt: 'asc' }, select: { id: true, paymentId: true, eventType: true, amount: true, currency: true, idempotencyKey: true, reason: true, actorId: true, actorName: true, createdAt: true } }, reconciliations: { orderBy: { createdAt: 'asc' }, select: { id: true, actorId: true, actorName: true, reason: true, previousAmountPaid: true, previousBalanceDue: true, correctedAmountPaid: true, correctedBalanceDue: true, createdAt: true } } } }),
    prisma.invoicePaymentAttempt.findMany({ where: { organisationId }, orderBy: { createdAt: 'asc' }, select: { id: true, invoiceId: true, requestedBy: true, provider: true, merchantType: true, merchantCode: true, invoiceNumber: true, transactionId: true, providerReference: true, phone: true, amount: true, currency: true, status: true, statusDescription: true, createdAt: true, updatedAt: true, completedAt: true } }),
    prisma.serviceItem.findMany({ where: { organisationId }, orderBy: { createdAt: 'asc' }, select: { id: true, name: true, category: true, kind: true, description: true, unit: true, defaultPrice: true, defaultTaxRate: true, active: true, isStarter: true, marketplaceListed: true, createdAt: true, updatedAt: true } }),
    prisma.quoteTemplate.findMany({ where: { organisationId }, orderBy: { createdAt: 'asc' }, select: { id: true, name: true, description: true, workflow: true, lineItems: true, defaultNotes: true, defaultTerms: true, isStarter: true, version: true, createdAt: true, updatedAt: true } }),
    prisma.subscription.findUnique({ where: { organisationId }, select: { plan: true, status: true, billingInterval: true, trialStartedAt: true, trialEndsAt: true, simulated: true, createdAt: true, updatedAt: true } }),
    prisma.tenantEmailSettings.findUnique({ where: { organisationId }, select: { provider: true, senderName: true, senderEmail: true, customDomain: true, domainStatus: true, domainRecords: true, verifiedAt: true, createdAt: true, updatedAt: true } }),
  ])

  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="iquote-workspace-export-${new Date().toISOString().slice(0, 10)}.json"`)
  return res.json({ exportedAt: new Date().toISOString(), formatVersion: 2, organisation, members, customers, quotes, jobs, invoices: invoices.map((invoice) => ({ ...invoice, depositRequired: invoice.depositRequired ? Number(invoice.depositRequired) : null, depositPaid: Number(invoice.depositPaid), subtotal: Number(invoice.subtotal), taxTotal: Number(invoice.taxTotal), total: Number(invoice.total), amountPaid: Number(invoice.amountPaid), balanceDue: Number(invoice.balanceDue), payments: invoice.payments.map((payment) => ({ ...payment, receiptNumber: `RCP-${payment.id.toUpperCase()}`, amount: Number(payment.amount), isDeposit: payment.isDeposit ?? false, refunds: payment.refunds.map((refund) => ({ ...refund, amount: Number(refund.amount) })), receiptDeliveries: payment.receiptDeliveries ?? [] })), paymentAllocations: invoice.paymentAllocations.map((allocation) => ({ ...allocation, amount: Number(allocation.amount) })) })), paymentAttempts: paymentAttempts.map((attempt) => ({ ...attempt, amount: Number(attempt.amount) })), serviceItems, quoteTemplates, subscription, emailSettings })
})

// ---- Retention policy: workspace data deletion (owner-only, irreversible) ----
// Retention policy: workspace data is retained for the lifetime of the workspace.
// An owner may export all data (GET /api/export/workspace.json) before requesting deletion.
// Deletion is irreversible and removes all customers, quotes, jobs, invoices, payments,
// and financial records. The workspace itself and user accounts are preserved so the
// owner can reconfigure. This endpoint requires a typed confirmation string.

app.delete('/api/export/workspace.json', requireTeamRole('OWNER'), async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })

  const confirmation = String(req.body?.confirmation ?? '').trim()
  if (confirmation !== 'DELETE ALL DATA') {
    return res.status(400).json({ message: 'Type "DELETE ALL DATA" to confirm. This action is irreversible.' })
  }

  const org = await prisma.organisation.findUnique({ where: { id: organisationId }, select: { name: true } })
  if (!org) return res.status(404).json({ message: 'Workspace not found.' })

  // Delete in dependency order to respect FK constraints
  // Payment allocations, refunds, receipt deliveries, reconciliation records first,
  // then payments, invoice payment attempts, invoices, job costs/activities/attachments/milestones,
  // jobs, quote deliveries/messages, quote lines, quotes, customers, service items, templates
  await prisma.$transaction(async (tx) => {
    // Financial records
    await tx.paymentAllocation.deleteMany({ where: { organisationId } })
    await tx.paymentRefund.deleteMany({ where: { organisationId } })
    await tx.receiptDelivery.deleteMany({ where: { organisationId } })
    await tx.invoiceDelivery.deleteMany({ where: { organisationId } })
    await tx.invoiceReconciliation.deleteMany({ where: { organisationId } })
    await tx.invoicePaymentAttempt.deleteMany({ where: { organisationId } })
    // Payments reference invoices, invoices reference jobs/customers
    const invoiceIds = await tx.invoice.findMany({ where: { organisationId }, select: { id: true } })
    if (invoiceIds.length) {
      await tx.payment.deleteMany({ where: { invoiceId: { in: invoiceIds.map((i) => i.id) } } })
    }
    await tx.invoice.deleteMany({ where: { organisationId } })
    // Job-related records
    const jobIds = await tx.job.findMany({ where: { organisationId }, select: { id: true } })
    if (jobIds.length) {
      const jobIdList = jobIds.map((j) => j.id)
      await tx.jobCost.deleteMany({ where: { jobId: { in: jobIdList } } })
      await tx.jobActivity.deleteMany({ where: { jobId: { in: jobIdList } } })
      await tx.jobAttachment.deleteMany({ where: { jobId: { in: jobIdList } } })
      await tx.jobMilestone.deleteMany({ where: { jobId: { in: jobIdList } } })
    }
    await tx.job.deleteMany({ where: { organisationId } })
    // Quote-related records
    const quoteIds = await tx.quote.findMany({ where: { organisationId }, select: { id: true } })
    if (quoteIds.length) {
      const quoteIdList = quoteIds.map((q) => q.id)
      await tx.quoteDelivery.deleteMany({ where: { quoteId: { in: quoteIdList } } })
      await tx.quoteMessage.deleteMany({ where: { quoteId: { in: quoteIdList } } })
      await tx.quoteLine.deleteMany({ where: { quoteId: { in: quoteIdList } } })
      await tx.notification.deleteMany({ where: { quoteId: { in: quoteIdList } } })
    }
    await tx.notification.deleteMany({ where: { organisationId } })
    await tx.quoteMessage.deleteMany({ where: { organisationId } })
    await tx.quote.deleteMany({ where: { organisationId } })
    await tx.customer.deleteMany({ where: { organisationId } })
    await tx.serviceItem.deleteMany({ where: { organisationId } })
    await tx.quoteTemplate.deleteMany({ where: { organisationId } })
    await tx.teamInvitation.deleteMany({ where: { organisationId } })
    // Reset subscription to trial state
    await tx.subscription.updateMany({ where: { organisationId }, data: { status: 'TRIALING', simulated: true, currentPeriodEndsAt: null } })
  })

  // Record audit event
  await prisma.superadminAuditEvent.create({
    data: {
      actorEmail: user.email,
      action: 'WORKSPACE_DATA_DELETED',
      targetType: 'Organisation',
      targetId: organisationId,
      summary: `Owner ${user.email} deleted all business data for workspace "${org.name}".`,
      metadata: { confirmation } as never,
    },
  }).catch(() => {})

  res.json({ deleted: true, message: 'All workspace business data has been deleted. User accounts and workspace settings are preserved.' })
})

// ---- Retention policy info ----
app.get('/api/settings/retention', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })

  const [customerCount, quoteCount, jobCount, invoiceCount, paymentCount] = await Promise.all([
    prisma.customer.count({ where: { organisationId } }),
    prisma.quote.count({ where: { organisationId } }),
    prisma.job.count({ where: { organisationId } }),
    prisma.invoice.count({ where: { organisationId } }),
    prisma.payment.count({ where: { organisationId } }),
  ])

  res.json({
    policy: {
      retentionPeriod: 'Lifetime of workspace',
      description: 'Business data is retained for as long as the workspace is active. Owners can export all data at any time via the export endpoint and request complete deletion of business records. User accounts and workspace configuration are preserved after deletion.',
      exportAvailable: true,
      deletionAvailable: true,
      deletionRequiresConfirmation: 'DELETE ALL DATA',
    },
    recordCounts: { customers: customerCount, quotes: quoteCount, jobs: jobCount, invoices: invoiceCount, payments: paymentCount },
  })
})

// ---- Stage 15: Team membership and invitations ----

app.get('/api/team', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })

  const members = await prisma.user.findMany({
    where: { activeOrganisationId: organisationId },
    select: { id: true, name: true, email: true, teamRole: true, createdAt: true },
    orderBy: { createdAt: 'asc' },
  })
  const invitations = await prisma.teamInvitation.findMany({
    where: { organisationId, revokedAt: null, acceptedAt: null, expiresAt: { gt: new Date() } },
    select: { id: true, email: true, role: true, expiresAt: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
  })
  res.json({ members, invitations })
})

app.post('/api/team/invitations', requireTeamRole('OWNER', 'ADMIN'), async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })

  const email = String(req.body?.email ?? '').trim().toLowerCase()
  const role = String(req.body?.role ?? 'MEMBER').toUpperCase()
  if (!isValidEmail(email)) return res.status(400).json({ message: 'Enter a valid email address.' })
  if (!['ADMIN', 'MEMBER'].includes(role)) return res.status(400).json({ message: 'Invite role must be ADMIN or MEMBER.' })

  const existingUser = await prisma.user.findUnique({ where: { email } })
  if (existingUser?.activeOrganisationId === organisationId) {
    return res.status(409).json({ message: 'This user is already a member of your workspace.' })
  }

  const token = randomBytes(32).toString('hex')
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
  try {
    const invitation = await prisma.teamInvitation.create({
      data: { organisationId, email, role: role as never, token, invitedBy: user.id, expiresAt },
      select: { id: true, email: true, role: true, expiresAt: true, createdAt: true },
    })
    res.status(201).json({ invitation })
  } catch {
    res.status(409).json({ message: 'An active invitation already exists for this email.' })
  }
})

app.post('/api/team/invitations/:id/revoke', requireTeamRole('OWNER', 'ADMIN'), async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })

  const invitation = await prisma.teamInvitation.findFirst({
    where: { id: String(req.params.id ?? ''), organisationId, revokedAt: null, acceptedAt: null },
  })
  if (!invitation) return res.status(404).json({ message: 'Invitation not found.' })

  const revoked = await prisma.teamInvitation.update({
    where: { id: invitation.id },
    data: { revokedAt: new Date() },
    select: { id: true, email: true, role: true, revokedAt: true },
  })
  res.json({ invitation: revoked })
})

app.get('/api/team/accept-invite', async (req, res) => {
  const token = String(req.query?.token ?? '').trim()
  if (!token) return res.status(400).json({ message: 'token is required.' })
  const invitation = await prisma.teamInvitation.findUnique({
    where: { token },
    include: { organisation: { select: { id: true, name: true, logoUrl: true } } },
  })
  if (!invitation) return res.status(404).json({ message: 'Invitation not found.' })
  if (invitation.revokedAt) return res.status(410).json({ message: 'This invitation has been revoked.' })
  if (invitation.acceptedAt) return res.status(409).json({ message: 'This invitation has already been accepted.' })
  if (invitation.expiresAt < new Date()) return res.status(410).json({ message: 'This invitation has expired.' })
  res.json({
    email: invitation.email,
    role: invitation.role,
    organisation: invitation.organisation,
    expiresAt: invitation.expiresAt,
  })
})

app.post('/api/team/accept-invite', async (req, res) => {
  const token = String(req.body?.token ?? '').trim()
  if (!token) return res.status(400).json({ message: 'token is required.' })
  const invitation = await prisma.teamInvitation.findUnique({
    where: { token },
    include: { organisation: { select: { id: true, name: true, logoUrl: true } } },
  })
  if (!invitation) return res.status(404).json({ message: 'Invitation not found.' })
  if (invitation.revokedAt) return res.status(410).json({ message: 'This invitation has been revoked.' })
  if (invitation.acceptedAt) return res.status(409).json({ message: 'This invitation has already been accepted.' })
  if (invitation.expiresAt < new Date()) return res.status(410).json({ message: 'This invitation has expired.' })

  try {
    await prisma.$transaction(async (tx) => {
      let existingUser = await tx.user.findUnique({ where: { email: invitation.email }, select: { id: true, activeOrganisationId: true } })
      if (!existingUser) {
        const name = String(req.body?.name ?? '').trim()
        const password = String(req.body?.password ?? '')
        if (!name) {
          const err = new Error('name is required.') as Error & { status: number }
          err.status = 400
          throw err
        }
        if (password.length < 8) {
          const err = new Error('Password must be at least 8 characters.') as Error & { status: number }
          err.status = 400
          throw err
        }
        const passwordHash = await bcrypt.hash(password, 10)
        existingUser = await tx.user.create({
          data: {
            name,
            email: invitation.email,
            passwordHash,
            emailVerifiedAt: new Date(),
            role: 'USER',
            teamRole: invitation.role,
            activeOrganisationId: invitation.organisationId,
          },
          select: { id: true, activeOrganisationId: true },
        })
      } else if (!existingUser.activeOrganisationId) {
        await tx.user.update({ where: { id: existingUser.id }, data: { activeOrganisationId: invitation.organisationId } })
      }
      await tx.organisationMembership.upsert({
        where: { userId_organisationId: { userId: existingUser.id, organisationId: invitation.organisationId } },
        create: { userId: existingUser.id, organisationId: invitation.organisationId, role: invitation.role, invitedBy: invitation.invitedBy },
        update: { role: invitation.role },
      })
      await tx.teamInvitation.update({ where: { id: invitation.id }, data: { acceptedAt: new Date() } })
    })
    res.json({ ok: true })
  } catch (err: unknown) {
    const statusErr = err as { status?: number; message?: string }
    if (statusErr.status === 400) return res.status(400).json({ message: statusErr.message ?? 'Bad request.' })
    throw err
  }
})

app.post('/api/team/members/:id/role', requireTeamRole('OWNER'), async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })

  const memberId = String(req.params.id ?? '')
  const role = String(req.body?.role ?? '').toUpperCase()
  if (!['OWNER', 'ADMIN', 'MEMBER'].includes(role)) return res.status(400).json({ message: 'Invalid team role.' })

  const member = await prisma.user.findFirst({ where: { id: memberId, activeOrganisationId: organisationId } })
  if (!member) return res.status(404).json({ message: 'Team member not found.' })
  if (member.id === user.id) return res.status(409).json({ message: 'You cannot change your own role.' })

  const updated = await prisma.user.update({
    where: { id: member.id },
    data: { teamRole: role as never },
    select: { id: true, name: true, email: true, teamRole: true },
  })
  res.json({ member: updated })
})

app.delete('/api/team/members/:id', requireTeamRole('OWNER'), async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })

  const memberId = String(req.params.id ?? '')
  const member = await prisma.user.findFirst({ where: { id: memberId, activeOrganisationId: organisationId } })
  if (!member) return res.status(404).json({ message: 'Team member not found.' })
  if (member.id === user.id) return res.status(409).json({ message: 'You cannot remove yourself.' })

  await prisma.user.update({ where: { id: member.id }, data: { activeOrganisationId: null } })
  res.json({ success: true })
})

// ---- Stage 15: Superadmin MFA ----

app.get('/api/superadmin/mfa/setup', async (req, res) => {
  const token = readTokenFromRequest(req)
  if (!token) return res.status(401).json({ message: 'Unauthorized' })
  const user = await loadUserFromToken(token)
  if (!user || user.role !== 'SUPERADMIN') return res.status(403).json({ message: 'Superadmin access required.' })

  const existing = await prisma.user.findUnique({ where: { id: user.id }, select: { mfaSecret: true, mfaEnabled: true } })
  if (!existing) return res.status(404).json({ message: 'User not found.' })
  if (existing.mfaEnabled) return res.status(409).json({ message: 'MFA is already enabled.' })

  const secret = existing.mfaSecret ? decryptMfaSecret(existing.mfaSecret) : generateSecret()
  const otpauth = generateURI({ label: user.email, issuer: 'iQuote', secret })
  await prisma.$transaction(async (transaction) => {
    await transaction.user.update({ where: { id: user.id }, data: { mfaSecret: encryptMfaSecret(secret) } })
    await writeSuperadminAudit(req, user, 'SUPERADMIN_MFA_SETUP_STARTED', 'USER', user.id, 'Authenticator setup was started.', undefined, transaction)
  })
  res.json({ secret, otpauth })
})

app.post('/api/superadmin/mfa/verify', async (req, res) => {
  const token = readTokenFromRequest(req)
  if (!token) return res.status(401).json({ message: 'Unauthorized' })
  const user = await loadUserFromToken(token)
  if (!user || user.role !== 'SUPERADMIN') return res.status(403).json({ message: 'Superadmin access required.' })

  const code = String(req.body?.code ?? '').trim()
  const existing = await prisma.user.findUnique({ where: { id: user.id }, select: { mfaSecret: true, mfaEnabled: true } })
  if (!existing?.mfaSecret) return res.status(409).json({ message: 'Set up MFA first.' })
  if (existing.mfaEnabled) return res.status(409).json({ message: 'MFA is already enabled. Use the login verification step.' })

  const secret = decryptMfaSecret(existing.mfaSecret)
  const ip = req.ip ?? req.socket.remoteAddress ?? 'unknown'
  const rateLimitKey = `admin-mfa-setup:${user.email}:${ip}`
  const rateCheck = await checkLoginRateLimit(rateLimitKey)
  if (!rateCheck.allowed) return res.status(429).json({ message: 'Too many incorrect setup codes. Try again later.' })
  const valid = verifySync({ token: code, secret })
  if (!valid) {
    await recordFailedLogin(rateLimitKey)
    await writeSuperadminAudit(req, user, 'SUPERADMIN_MFA_ENROLLMENT_FAILED', 'USER', user.id, 'A super-admin authenticator enrollment code was rejected.')
    return res.status(400).json({ message: 'Invalid verification code.' })
  }
  await clearLoginAttempts(rateLimitKey)
  const currentSession = await prisma.session.findFirst({ where: { token: hashToken(token), userId: user.id, expiresAt: { gt: new Date() } }, select: { id: true } })
  if (!currentSession) return res.status(401).json({ message: 'Session expired. Sign in again.' })

  await prisma.$transaction(async (transaction) => {
    await transaction.user.update({ where: { id: user.id }, data: { mfaSecret: encryptMfaSecret(secret), mfaEnabled: true, mfaEnabledAt: new Date() } })
    await transaction.session.deleteMany({ where: { userId: user.id, id: { not: currentSession.id } } })
    await writeSuperadminAudit(req, user, 'SUPERADMIN_MFA_ENABLED', 'USER', user.id, 'Authenticator protection was enabled.', undefined, transaction)
  })
  await markSessionMfaVerified(token)
  res.json({ success: true })
})

app.post('/api/superadmin/mfa/disable', requireSuperadmin, async (req, res) => {
  return res.status(409).json({ message: 'MFA is required for super-admin accounts. Use the recovery process if you have lost your authenticator.' })
})

// ---- Stage 15: Tenant reports ----

app.get('/api/finance/accounting', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const range = String(req.query?.range ?? 'month').toLowerCase()
  const now = new Date()
  const from = new Date(now)
  if (range === 'year') from.setMonth(0, 1)
  else if (range === 'quarter') from.setMonth(Math.floor(now.getMonth() / 3) * 3, 1)
  else from.setDate(1)
  from.setHours(0, 0, 0, 0)
  const [payments, expenses, outstandingInvoices] = await Promise.all([
    prisma.payment.findMany({ where: { organisationId, paymentDate: { gte: from, lte: now } }, include: { refunds: { select: { amount: true } }, invoice: { select: { invoiceNumber: true, customer: { select: { name: true } } } } }, orderBy: { paymentDate: 'desc' } }),
    prisma.jobCost.findMany({ where: { job: { organisationId }, incurredAt: { gte: from, lte: now } }, include: { job: { select: { id: true, title: true, currency: true } } }, orderBy: { incurredAt: 'desc' } }),
    prisma.invoice.findMany({ where: { organisationId, status: { in: ['SENT', 'PARTIALLY_PAID', 'OVERDUE'] } }, select: { currency: true, balanceDue: true } }),
  ])
  const incomeByCurrency: Record<string, number> = {}
  const expensesByCurrency: Record<string, number> = {}
  const receivablesByCurrency: Record<string, number> = {}
  for (const payment of payments) incomeByCurrency[payment.currency] = (incomeByCurrency[payment.currency] ?? 0) + Number(payment.amount) - payment.refunds.reduce((sum, refund) => sum + Number(refund.amount), 0)
  for (const expense of expenses) expensesByCurrency[expense.currency] = (expensesByCurrency[expense.currency] ?? 0) + Number(expense.amount)
  for (const invoice of outstandingInvoices) receivablesByCurrency[invoice.currency] = (receivablesByCurrency[invoice.currency] ?? 0) + Number(invoice.balanceDue)
  return res.json({ range, from: from.toISOString(), to: now.toISOString(), incomeByCurrency, expensesByCurrency, receivablesByCurrency, payments: payments.map((payment) => ({ id: payment.id, receiptNumber: payment.receiptNumber, invoiceNumber: payment.invoice.invoiceNumber, customer: payment.invoice.customer.name, date: payment.paymentDate, currency: payment.currency, amount: Number(payment.amount), refunded: payment.refunds.reduce((sum, refund) => sum + Number(refund.amount), 0), method: payment.method })), expenses: expenses.map((expense) => ({ id: expense.id, projectId: expense.job.id, project: expense.job.title, category: expense.category, description: expense.description, date: expense.incurredAt, currency: expense.currency, amount: Number(expense.amount) })) })
})

app.get('/api/reports', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const entReports = await getEntitlements(organisationId)
  if (!featureAllowed(entReports, 'reports')) { return res.status(403).json({ message: featureUnavailableMessage('reports', 'Reports'), code: PLAN_FEATURE_CODE }) }
  const RANGE_DAYS: Record<string, number> = { '30d': 30, '90d': 90, '1y': 365 }
  const rangeDays = RANGE_DAYS[String(req.query?.range ?? '').toLowerCase()] ?? 90
  const rangeStart = new Date(Date.now() - rangeDays * 24 * 60 * 60 * 1000)

  const [allQuotes, allCustomers, allJobs, allInvoices] = await Promise.all([
    prisma.quote.findMany({ where: { organisationId, createdAt: { gte: rangeStart } }, include: { customer: { select: { id: true, name: true } }, deliveries: { select: { status: true } } } }),
    prisma.customer.findMany({ where: { organisationId, archivedAt: null, createdAt: { gte: rangeStart } }, select: { id: true, name: true, createdAt: true } }),
    prisma.job.findMany({ where: { organisationId, createdAt: { gte: rangeStart } }, include: { costs: true, quote: { select: { total: true, currency: true } }, invoices: { select: { total: true, amountPaid: true, currency: true } } } }),
    prisma.invoice.findMany({ where: { organisationId, createdAt: { gte: rangeStart } }, select: { status: true, total: true, amountPaid: true, balanceDue: true, currency: true } }),
  ])

  // Quote funnel
  const funnel = {
    sent: allQuotes.filter((q) => q.status === 'SENT' || q.status === 'VIEWED' || q.status === 'APPROVED' || q.status === 'DECLINED').length,
    viewed: allQuotes.filter((q) => q.status === 'VIEWED' || q.status === 'APPROVED' || q.status === 'DECLINED').length,
    approved: allQuotes.filter((q) => q.status === 'APPROVED').length,
    declined: allQuotes.filter((q) => q.status === 'DECLINED').length,
  }

  // Repeat customers (customers with more than one approved quote)
  const customerQuoteCounts = new Map<string, number>()
  for (const quote of allQuotes.filter((q) => q.status === 'APPROVED')) {
    customerQuoteCounts.set(quote.customerId, (customerQuoteCounts.get(quote.customerId) ?? 0) + 1)
  }
  const repeatCustomers = allCustomers.filter((c) => (customerQuoteCounts.get(c.id) ?? 0) > 1).map((c) => ({
    id: c.id,
    name: c.name,
    approvedQuotes: customerQuoteCounts.get(c.id) ?? 0,
  }))

  // Revenue by currency
  const revenueByCurrency = new Map<string, { totalInvoiced: number; totalPaid: number; totalDue: number }>()
  for (const invoice of allInvoices) {
    const currency = invoice.currency
    const entry = revenueByCurrency.get(currency) ?? { totalInvoiced: 0, totalPaid: 0, totalDue: 0 }
    entry.totalInvoiced += Number(invoice.total)
    entry.totalPaid += Number(invoice.amountPaid)
    entry.totalDue += Number(invoice.balanceDue)
    revenueByCurrency.set(currency, entry)
  }

  // Job profitability
  const jobProfitability = allJobs.flatMap((job) => {
    const quoteCurrency = job.quote?.currency ?? job.currency
    const currencies = new Set([job.currency, quoteCurrency, ...job.costs.map((cost) => cost.currency), ...job.invoices.map((invoice) => invoice.currency)])
    const costsUseQuoteCurrency = job.costs.every((cost) => cost.currency === quoteCurrency)
    return [...currencies].map((currency) => {
      const estimated = currency === quoteCurrency && job.quote?.total ? Number(job.quote.total) : 0
      const actualCosts = job.costs.filter((cost) => cost.currency === currency).reduce((sum, cost) => sum + Number(cost.amount), 0)
      const invoiced = job.invoices.filter((invoice) => invoice.currency === currency).reduce((sum, invoice) => sum + Number(invoice.total), 0)
      const collected = job.invoices.filter((invoice) => invoice.currency === currency).reduce((sum, invoice) => sum + Number(invoice.amountPaid), 0)
      const margin = currency === quoteCurrency && Boolean(job.quote) && costsUseQuoteCurrency ? roundMoney(estimated - actualCosts) : null
      return { id: `${job.id}:${currency}`, title: job.title, currency, estimated, actualCosts, invoiced, collected, margin }
    })
  })

  res.json({
    funnel,
    repeatCustomers,
    revenueByCurrency: Object.fromEntries(revenueByCurrency),
    jobProfitability,
    rangeStart: rangeStart.toISOString(),
  })
})

// ---- Phase 3: Institutional Procurement ----

app.get('/api/institution/profile', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const profile = await prisma.institutionProfile.findUnique({ where: { organisationId } })
  if (!profile) return res.status(404).json({ message: 'No institution profile found.' })
  res.json({ profile: { ...profile, annualBudget: profile.annualBudget ? Number(profile.annualBudget) : null } })
})

app.post('/api/institution/profile', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const existing = await prisma.institutionProfile.findUnique({ where: { organisationId } })
  if (existing) return res.status(409).json({ message: 'Institution profile already exists. Use PUT to update it.' })
  const body = req.body as Record<string, unknown>
  const institutionType = String(body.institutionType ?? '').trim()
  if (!institutionType) return res.status(400).json({ message: 'institutionType is required.' })
  if (!(INSTITUTION_TYPES as readonly string[]).includes(institutionType)) return res.status(400).json({ message: `institutionType must be one of ${INSTITUTION_TYPES.join(', ')}.` })
  const profile = await prisma.institutionProfile.create({
    data: {
      organisationId,
      institutionType,
      registrationNo: body.registrationNo ? String(body.registrationNo) : null,
      department: body.department ? String(body.department) : null,
      budgetYear: body.budgetYear ? Number(body.budgetYear) : null,
      annualBudget: body.annualBudget ? Number(body.annualBudget) : null,
      currency: body.currency ? String(body.currency) : 'KES',
      approvalLevels: body.approvalLevels ? Number(body.approvalLevels) : 2,
    },
  })
  res.status(201).json({ profile: { ...profile, annualBudget: profile.annualBudget ? Number(profile.annualBudget) : null } })
})

app.put('/api/institution/profile', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const existing = await prisma.institutionProfile.findUnique({ where: { organisationId } })
  if (!existing) return res.status(404).json({ message: 'No institution profile found. Use POST to create one.' })
  const pendingCount = await prisma.procurementRequisition.count({
    where: { institutionId: existing.id, status: 'PENDING_APPROVAL' }
  })
  if (pendingCount > 0 && (req.body as Record<string, unknown>)?.approvalLevels !== undefined) {
    return res.status(409).json({ message: 'Cannot change approval levels while requisitions are in PENDING_APPROVAL status. Approve or reject all pending requisitions first.' })
  }
  const body = req.body as Record<string, unknown>
  const data: Record<string, unknown> = {}
  if (body.institutionType !== undefined) {
    const institutionType = String(body.institutionType).trim()
    if (!(INSTITUTION_TYPES as readonly string[]).includes(institutionType)) return res.status(400).json({ message: `institutionType must be one of ${INSTITUTION_TYPES.join(', ')}.` })
    data.institutionType = institutionType
  }
  if (body.registrationNo !== undefined) data.registrationNo = body.registrationNo ? String(body.registrationNo) : null
  if (body.department !== undefined) data.department = body.department ? String(body.department) : null
  if (body.budgetYear !== undefined) data.budgetYear = body.budgetYear ? Number(body.budgetYear) : null
  if (body.annualBudget !== undefined) data.annualBudget = body.annualBudget ? Number(body.annualBudget) : null
  if (body.currency !== undefined) data.currency = String(body.currency)
  if (body.approvalLevels !== undefined) {
    data.approvalLevels = Number(body.approvalLevels)
  }
  const profile = await prisma.institutionProfile.update({ where: { organisationId }, data })
  res.json({ profile: { ...profile, annualBudget: profile.annualBudget ? Number(profile.annualBudget) : null } })
})

app.get('/api/institution/budgets', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const institution = await prisma.institutionProfile.findUnique({ where: { organisationId } })
  if (!institution) return res.status(404).json({ message: 'No institution profile found.' })
  const budgets = await prisma.procurementBudget.findMany({
    where: { institutionId: institution.id },
    orderBy: { createdAt: 'desc' },
  })
  res.json({ budgets: budgets.map((b) => ({ ...b, totalAmount: Number(b.totalAmount), spentAmount: Number(b.spentAmount), remaining: roundMoney(Number(b.totalAmount) - Number(b.spentAmount)) })) })
})

app.post('/api/institution/budgets', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const institution = await prisma.institutionProfile.findUnique({ where: { organisationId } })
  if (!institution) return res.status(404).json({ message: 'Create an institution profile first.' })
  const body = req.body as Record<string, unknown>
  const name = String(body.name ?? '').trim()
  if (!name) return res.status(400).json({ message: 'name is required.' })
  const totalAmount = Number(body.totalAmount ?? 0)
  if (!Number.isFinite(totalAmount) || totalAmount <= 0) return res.status(400).json({ message: 'totalAmount must be a positive number.' })
  const periodStart = body.periodStart ? new Date(String(body.periodStart)) : null
  const periodEnd = body.periodEnd ? new Date(String(body.periodEnd)) : null
  if (!periodStart || Number.isNaN(periodStart.getTime())) return res.status(400).json({ message: 'Valid periodStart is required.' })
  if (!periodEnd || Number.isNaN(periodEnd.getTime())) return res.status(400).json({ message: 'Valid periodEnd is required.' })
  const budget = await prisma.procurementBudget.create({
    data: {
      institutionId: institution.id,
      name,
      totalAmount,
      currency: body.currency ? String(body.currency) : institution.currency,
      periodStart,
      periodEnd,
    },
  })
  res.status(201).json({ budget: { ...budget, totalAmount: Number(budget.totalAmount), spentAmount: Number(budget.spentAmount), remaining: roundMoney(Number(budget.totalAmount) - Number(budget.spentAmount)) } })
})

app.get('/api/institution/budgets/:id', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const institution = await prisma.institutionProfile.findUnique({ where: { organisationId } })
  if (!institution) return res.status(404).json({ message: 'No institution profile found.' })
  const budget = await prisma.procurementBudget.findFirst({ where: { id: String(req.params.id), institutionId: institution.id } })
  if (!budget) return res.status(404).json({ message: 'Budget not found.' })
  res.json({ budget: { ...budget, totalAmount: Number(budget.totalAmount), spentAmount: Number(budget.spentAmount), remaining: roundMoney(Number(budget.totalAmount) - Number(budget.spentAmount)) } })
})

app.get('/api/institution/requisitions', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const institution = await prisma.institutionProfile.findUnique({ where: { organisationId } })
  if (!institution) return res.status(404).json({ message: 'No institution profile found.' })
  const where: Record<string, unknown> = { institutionId: institution.id }
  if (req.query.status) where.status = String(req.query.status).toUpperCase()
  if (req.query.priority) where.priority = String(req.query.priority).toUpperCase()
  if (req.query.budgetId) where.budgetId = String(req.query.budgetId)
  const requisitions = await prisma.procurementRequisition.findMany({
    where,
    orderBy: { createdAt: 'desc' },
  })
  res.json({ requisitions: requisitions.map((r) => ({ ...r, estimatedAmount: r.estimatedAmount ? Number(r.estimatedAmount) : null })) })
})

app.post('/api/institution/requisitions', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const institution = await prisma.institutionProfile.findUnique({ where: { organisationId } })
  if (!institution) return res.status(404).json({ message: 'Create an institution profile first.' })
  const body = req.body as Record<string, unknown>
  const title = String(body.title ?? '').trim()
  if (!title) return res.status(400).json({ message: 'title is required.' })
  if (body.budgetId) {
    const budget = await prisma.procurementBudget.findFirst({ where: { id: String(body.budgetId), institutionId: institution.id } })
    if (!budget) return res.status(404).json({ message: 'Budget not found.' })
  }
  const fullUser = await loadUserWithTeamRole(user.id)
  const institutionOwner = await prisma.organisation.findUnique({ where: { id: organisationId }, select: { ownerId: true, owner: { select: { name: true } } } })
  const initialApprover = institutionOwner?.ownerId !== user.id
    ? await prisma.user.findUnique({ where: { id: institutionOwner?.ownerId ?? '' }, select: { id: true, name: true, teamRole: true } })
    : await prisma.user.findFirst({ where: { activeOrganisationId: organisationId, teamRole: { in: ['ADMIN', 'OWNER'] }, id: { not: user.id } }, select: { id: true, name: true, teamRole: true }, orderBy: { createdAt: 'asc' } })
  const requisition = await prisma.procurementRequisition.create({
    data: {
      institutionId: institution.id,
      budgetId: body.budgetId ? String(body.budgetId) : null,
      title,
      description: body.description ? String(body.description) : null,
      requestedBy: user.id,
      requestedByName: user.name,
      department: body.department ? String(body.department) : null,
      estimatedAmount: body.estimatedAmount ? Number(body.estimatedAmount) : null,
      currency: body.currency ? String(body.currency) : institution.currency,
      priority: body.priority ? String(body.priority).toUpperCase() : 'NORMAL',
      requiredBy: body.requiredBy ? new Date(String(body.requiredBy)) : null,
      lineItems: Array.isArray(body.lineItems) ? body.lineItems : [],
      approvals: {
        create: {
          level: 1,
          approverId: initialApprover?.id ?? institutionOwner?.ownerId ?? user.id,
          approverName: initialApprover?.name ?? institutionOwner?.owner?.name ?? user.name,
          approverRole: initialApprover?.teamRole ?? fullUser?.teamRole ?? 'OWNER',
          status: 'PENDING',
        },
      },
    },
    include: { approvals: true },
  })
  res.status(201).json({ requisition: { ...requisition, estimatedAmount: requisition.estimatedAmount ? Number(requisition.estimatedAmount) : null } })
})

app.get('/api/institution/requisitions/:id', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const institution = await prisma.institutionProfile.findUnique({ where: { organisationId } })
  if (!institution) return res.status(404).json({ message: 'No institution profile found.' })
  const requisition = await prisma.procurementRequisition.findFirst({
    where: { id: String(req.params.id), institutionId: institution.id },
    include: { approvals: { orderBy: { level: 'asc' } }, budget: true },
  })
  if (!requisition) return res.status(404).json({ message: 'Requisition not found.' })
  res.json({ requisition: { ...requisition, estimatedAmount: requisition.estimatedAmount ? Number(requisition.estimatedAmount) : null, budget: requisition.budget ? { ...requisition.budget, totalAmount: Number(requisition.budget.totalAmount), spentAmount: Number(requisition.budget.spentAmount) } : null } })
})

app.post('/api/institution/requisitions/:id/submit', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const institution = await prisma.institutionProfile.findUnique({ where: { organisationId } })
  if (!institution) return res.status(404).json({ message: 'No institution profile found.' })
  const requisition = await prisma.procurementRequisition.findFirst({
    where: { id: String(req.params.id), institutionId: institution.id },
  })
  if (!requisition) return res.status(404).json({ message: 'Requisition not found.' })
  if (requisition.status !== 'DRAFT') return res.status(409).json({ message: 'Only DRAFT requisitions can be submitted.' })
  if (!requisition.title.trim()) return res.status(400).json({ message: 'Requisition must have a title.' })
  const lineItems = Array.isArray(requisition.lineItems) ? requisition.lineItems : []
  if (lineItems.length === 0) return res.status(400).json({ message: 'Requisition must have at least one line item.' })
  if (requisition.budgetId) {
    const budget = await prisma.procurementBudget.findFirst({ where: { id: requisition.budgetId, institutionId: institution.id } })
    if (!budget) return res.status(409).json({ message: 'The linked budget is no longer available.' })
    const remaining = Number(budget.totalAmount) - Number(budget.spentAmount)
    if (budget.status === 'EXHAUSTED' || Number(requisition.estimatedAmount ?? 0) > remaining) return res.status(409).json({ message: 'This requisition exceeds the remaining budget. Update the amount or select another budget before submitting.' })
  }
  const updated = await prisma.procurementRequisition.update({
    where: { id: requisition.id },
    data: { status: 'PENDING_APPROVAL' },
  })
  res.json({ requisition: { ...updated, estimatedAmount: updated.estimatedAmount ? Number(updated.estimatedAmount) : null } })
})

app.post('/api/institution/requisitions/:id/cancel', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const institution = await prisma.institutionProfile.findUnique({ where: { organisationId } })
  if (!institution) return res.status(404).json({ message: 'No institution profile found.' })
  const requisition = await prisma.procurementRequisition.findFirst({ where: { id: String(req.params.id), institutionId: institution.id }, select: { id: true, status: true, budgetId: true } })
  if (!requisition) return res.status(404).json({ message: 'Requisition not found.' })
  if (!['DRAFT', 'PENDING_APPROVAL', 'APPROVED'].includes(requisition.status)) return res.status(409).json({ message: 'Only draft, pending, or approved requisitions can be cancelled.' })
  const updated = await prisma.procurementRequisition.update({ where: { id: requisition.id }, data: { status: 'CANCELLED' } })
  const needsBudgetRefund = requisition.budgetId && await prisma.procurementBudgetTransaction.findFirst({ where: { requisitionId: requisition.id, type: 'DEBIT' }, select: { id: true } }) ? requisition.budgetId : null
  return res.json({ requisition: { ...updated, estimatedAmount: updated.estimatedAmount ? Number(updated.estimatedAmount) : null }, needsBudgetRefund })
})

app.post('/api/institution/requisitions/:id/approve', requireTeamRole('ADMIN', 'OWNER'), async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const institution = await prisma.institutionProfile.findUnique({ where: { organisationId } })
  if (!institution) return res.status(404).json({ message: 'No institution profile found.' })
  const requisition = await prisma.procurementRequisition.findFirst({
    where: { id: String(req.params.id), institutionId: institution.id },
    include: { approvals: { orderBy: { level: 'asc' } } },
  })
  if (!requisition) return res.status(404).json({ message: 'Requisition not found.' })
  if (requisition.status !== 'PENDING_APPROVAL') return res.status(409).json({ message: 'Only PENDING_APPROVAL requisitions can be approved.' })
  // Finding #1: prevent the requisition creator from approving their own request,
  // and prevent the same person from approving multiple levels (self-walking the chain).
  if (user.id === requisition.requestedBy) {
    return res.status(403).json({ message: 'You cannot approve your own requisition.' })
  }
  const alreadyApproved = requisition.approvals.some((a) => a.approverId === user.id && a.status === 'APPROVED')
  if (alreadyApproved) {
    return res.status(403).json({ message: 'You have already approved a previous level of this requisition.' })
  }
  const pendingApproval = requisition.approvals.find((a) => a.status === 'PENDING')
  if (!pendingApproval) return res.status(409).json({ message: 'No pending approval level found.' })
  const approvalOrganisation = await prisma.organisation.findUnique({ where: { id: organisationId }, select: { ownerId: true } })
  if (pendingApproval.approverId !== user.id && approvalOrganisation?.ownerId !== user.id) return res.status(403).json({ message: 'This approval is assigned to another approver.' })
  const body = req.body as Record<string, unknown>
  const comments = body.comments ? String(body.comments).trim() : null
  const approver = await loadUserWithTeamRole(user.id)
  await prisma.procurementApproval.update({
    where: { id: pendingApproval.id },
    data: {
      approverId: user.id,
      approverName: user.name,
      approverRole: approver?.teamRole ?? pendingApproval.approverRole,
      status: 'APPROVED',
      comments,
      decidedAt: new Date(),
    },
  })
  const isFinalLevel = pendingApproval.level >= institution.approvalLevels
  if (isFinalLevel) {
    const updated = await prisma.procurementRequisition.update({ where: { id: requisition.id }, data: { status: 'APPROVED' } })
    return res.json({ requisition: { ...updated, estimatedAmount: updated.estimatedAmount ? Number(updated.estimatedAmount) : null }, approved: true })
  }
  const nextLevel = pendingApproval.level + 1
  // Finding #1: designate the next level's approver instead of re-using the
  // current approver. Prefer the organisation owner, then any other senior
  // member who is neither the requester nor the current approver.
  let designated = approvalOrganisation?.ownerId ?? user.id
  if (designated === requisition.requestedBy || designated === user.id) {
    const alternative = await prisma.user.findFirst({
      where: {
        activeOrganisationId: organisationId,
        teamRole: { in: ['ADMIN', 'OWNER'] },
        id: { notIn: [requisition.requestedBy, user.id] },
      },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
    })
    if (alternative) designated = alternative.id
  }
  if (designated === user.id) {
    return res.status(403).json({ message: 'No other approver available. Please assign a team member as approver.' })
  }
  const designatedUser = await prisma.user.findUnique({ where: { id: designated }, select: { id: true, name: true, teamRole: true } })
  await prisma.procurementApproval.create({
    data: {
      requisitionId: requisition.id,
      level: nextLevel,
      approverId: designatedUser?.id ?? designated,
      approverName: designatedUser?.name ?? 'Designated approver',
      approverRole: (designatedUser?.teamRole as string) ?? 'OWNER',
      status: 'PENDING',
    },
  })
  const updated = await prisma.procurementRequisition.findFirst({ where: { id: requisition.id } })
  res.json({ requisition: { ...updated, estimatedAmount: updated?.estimatedAmount ? Number(updated.estimatedAmount) : null }, approved: false, nextLevel })
})

app.post('/api/institution/requisitions/:id/reject', requireTeamRole('ADMIN', 'OWNER'), async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const institution = await prisma.institutionProfile.findUnique({ where: { organisationId } })
  if (!institution) return res.status(404).json({ message: 'No institution profile found.' })
  const requisition = await prisma.procurementRequisition.findFirst({
    where: { id: String(req.params.id), institutionId: institution.id },
    include: { approvals: { orderBy: { level: 'asc' } } },
  })
  if (!requisition) return res.status(404).json({ message: 'Requisition not found.' })
  if (requisition.status !== 'PENDING_APPROVAL') return res.status(409).json({ message: 'Only PENDING_APPROVAL requisitions can be rejected.' })
  // Finding #1: prevent the requisition creator from rejecting their own request.
  if (user.id === requisition.requestedBy) {
    return res.status(403).json({ message: 'You cannot reject your own requisition.' })
  }
  const pendingApproval = requisition.approvals.find((a) => a.status === 'PENDING')
  if (!pendingApproval) return res.status(409).json({ message: 'No pending approval level found.' })
  const body = req.body as Record<string, unknown>
  const comments = body.comments ? String(body.comments).trim() : null
  if (!comments) return res.status(400).json({ message: 'comments are required when rejecting.' })
  const approver = await loadUserWithTeamRole(user.id)
  await prisma.procurementApproval.update({
    where: { id: pendingApproval.id },
    data: {
      approverId: user.id,
      approverName: user.name,
      approverRole: approver?.teamRole ?? pendingApproval.approverRole,
      status: 'REJECTED',
      comments,
      decidedAt: new Date(),
    },
  })
  const updated = await prisma.procurementRequisition.update({ where: { id: requisition.id }, data: { status: 'REJECTED' } })
  res.json({ requisition: { ...updated, estimatedAmount: updated.estimatedAmount ? Number(updated.estimatedAmount) : null } })
})

app.post('/api/institution/requisitions/:id/convert-to-rfq', requireTeamRole('ADMIN', 'OWNER'), async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const institution = await prisma.institutionProfile.findUnique({ where: { organisationId } })
  if (!institution) return res.status(404).json({ message: 'No institution profile found.' })
  const requisition = await prisma.procurementRequisition.findFirst({
    where: { id: String(req.params.id), institutionId: institution.id },
    include: { budget: true },
  })
  if (!requisition) return res.status(404).json({ message: 'Requisition not found.' })
  if (requisition.status !== 'APPROVED') return res.status(409).json({ message: 'Only APPROVED requisitions can be converted to RFQ.' })
  if (requisition.budgetId && (!requisition.estimatedAmount || Number(requisition.estimatedAmount) === 0)) {
    return res.status(400).json({ message: 'estimatedAmount is required when a budget is linked.' })
  }
  const lineItems = Array.isArray(requisition.lineItems) ? requisition.lineItems as Array<Record<string, unknown>> : []
  const rfqLineItems = lineItems.map((item, index) => ({
    description: String(item.description ?? 'Item'),
    quantity: Number(item.quantity ?? 1),
    unit: String(item.unit ?? 'unit'),
    specification: item.specification ? String(item.specification) : undefined,
    sortPosition: index,
  }))
  const result = await prisma.$transaction(async (tx) => {
    const rfq = await tx.rFQ.create({
      data: {
        organisationId,
        title: requisition.title,
        description: requisition.description ?? null,
        category: 'procurement',
        currency: requisition.currency,
        budgetAmount: requisition.estimatedAmount ?? null,
        status: 'DRAFT',
        lineItems: {
          create: rfqLineItems.map((item) => ({
            description: item.description,
            quantity: item.quantity,
            unit: item.unit,
            specification: item.specification ?? null,
            sortPosition: item.sortPosition,
          })),
        },
      },
    })
    await tx.procurementRequisition.update({
      where: { id: requisition.id },
      data: { rfqId: rfq.id, status: 'ORDERED' },
    })
    if (requisition.budget && requisition.estimatedAmount) {
      const newSpent = roundMoney(Number(requisition.budget.spentAmount) + Number(requisition.estimatedAmount))
      const isExhausted = newSpent >= Number(requisition.budget.totalAmount)
      await tx.procurementBudget.update({
        where: { id: requisition.budget.id },
        data: { spentAmount: newSpent, ...(isExhausted ? { status: 'EXHAUSTED' } : {}) },
      })
      await tx.procurementBudgetTransaction.create({ data: { budgetId: requisition.budget.id, requisitionId: requisition.id, rfqId: rfq.id, type: 'DEBIT', amount: Number(requisition.estimatedAmount), description: `Budget reserved for procurement RFQ ${rfq.id}.` } })
      return { rfq, budgetDebited: true }
    }
    return { rfq, budgetDebited: false }
  })
  // Finding #2: surface budget-debit status so callers know whether a budget was updated.
  res.json({ rfqId: result.rfq.id, budgetDebited: result.budgetDebited, message: result.budgetDebited ? 'Requisition converted to RFQ successfully.' : 'Requisition converted to RFQ successfully. No budget was debited (no linked budget or estimated amount).' })
})

// ---- Phase 5: Scale and ecosystem ----

type Phase5ApiContext = { organisationId: string; userId: string; scopes: string[] | null }
type Phase5ApiRequest = Request & { phase5Api?: Phase5ApiContext }

const API_KEY_SCOPES = ['quotes:read', 'quotes:write', 'products:read'] as const
type ApiKeyScope = (typeof API_KEY_SCOPES)[number]

async function resolvePhase5ApiContext(req: Request, res: Response): Promise<Phase5ApiContext | null> {
  const sessionToken = readTokenFromRequest(req)
  if (sessionToken) {
    const user = await loadUserFromToken(sessionToken)
    if (user) {
      if (user.role === 'SUPERADMIN') {
        if (!(await hasVerifiedSuperadminSession(sessionToken, user.id))) {
          res.status(403).json({ message: 'Verify your authenticator code to continue.', code: 'MFA_REQUIRED' })
          return null
        }
        res.status(403).json({ message: 'Superadmin accounts cannot use workspace API endpoints.' })
        return null
      }
      const workspace = await getWorkspaceSuspension(user.id)
      if (workspace && workspace.status !== 'ACTIVE') {
        res.status(403).json(workspaceAccessError(workspace.status, workspace.suspensionReason))
        return null
      }
      if (!await workspaceBillingIsCurrent(user.id)) {
        res.status(402).json({ message: 'Your trial or subscription has ended. Complete payment to reopen this workspace.', code: 'SUBSCRIPTION_PAYMENT_REQUIRED' })
        return null
      }
      const organisationId = await getOrganisationId(user.id)
      if (!organisationId) {
        res.status(409).json({ message: 'Set up a business workspace first.' })
        return null
      }
      return { organisationId, userId: user.id, scopes: null }
    }
  }

  const authorization = req.get('authorization') ?? ''
  const tokenMatch = /^Bearer (iq_live_[a-f0-9]{64})$/i.exec(authorization)
  if (!tokenMatch) {
    res.status(401).json({ message: 'A valid session or developer API key is required.' })
    return null
  }
  const keyHash = createHash('sha256').update(tokenMatch[1]).digest('hex')
  const apiKey = await prisma.apiKey.findUnique({ where: { keyHash } })
  if (!apiKey || apiKey.revokedAt || (apiKey.expiresAt && apiKey.expiresAt <= new Date())) {
    res.status(401).json({ message: 'The developer API key is invalid, revoked, or expired.' })
    return null
  }
  const organisation = await prisma.organisation.findUnique({
    where: { id: apiKey.organisationId },
    select: { id: true, ownerId: true, status: true, suspensionReason: true },
  })
  if (!organisation) {
    res.status(401).json({ message: 'The developer API key is invalid.' })
    return null
  }
  if (organisation.status !== 'ACTIVE') {
    res.status(403).json(workspaceAccessError(organisation.status, organisation.suspensionReason))
    return null
  }
  if (!await workspaceBillingIsCurrent(organisation.ownerId)) {
    res.status(402).json({ message: 'Your trial or subscription has ended. Complete payment to reopen this workspace.', code: 'SUBSCRIPTION_PAYMENT_REQUIRED' })
    return null
  }
  const scopes = Array.isArray(apiKey.scopes) ? apiKey.scopes.filter((scope): scope is string => typeof scope === 'string') : []
  void prisma.apiKey.update({ where: { id: apiKey.id }, data: { lastUsedAt: new Date() } })
    .catch((error: unknown) => console.error('[developer-api] failed to update key usage:', error instanceof Error ? error.message : 'unknown error'))
  return { organisationId: organisation.id, userId: organisation.ownerId, scopes }
}

const phase5ApiAuth = async (req: Request, res: Response, next: NextFunction) => {
  const context = await resolvePhase5ApiContext(req, res)
  if (!context) return
  ;(req as Phase5ApiRequest).phase5Api = context
  next()
}

function requireApiKeyScope(scope: ApiKeyScope) {
  return (req: Request, res: Response, next: NextFunction) => {
    const context = (req as Phase5ApiRequest).phase5Api
    if (!context) return res.status(401).json({ message: 'Unauthorized' })
    if (context.scopes && !context.scopes.includes(scope)) return res.status(403).json({ message: `This API key does not have the ${scope} scope.` })
    next()
  }
}

app.get('/api/developer/keys', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const apiKeys = await prisma.apiKey.findMany({
    where: { organisationId },
    orderBy: { createdAt: 'desc' },
    select: { id: true, name: true, prefix: true, scopes: true, lastUsedAt: true, expiresAt: true, revokedAt: true, createdAt: true },
  })
  res.json({ apiKeys })
})

app.post('/api/developer/keys', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const entitlements = await getEntitlements(organisationId)
  if (!featureAllowed(entitlements, 'developerApi')) return res.status(403).json({ message: featureUnavailableMessage('developerApi', 'Developer API access'), code: PLAN_FEATURE_CODE })
  const name = String(req.body?.name ?? '').trim()
  const inputScopes = req.body?.scopes
  const scopes = Array.isArray(inputScopes) ? [...new Set(inputScopes.filter((scope): scope is ApiKeyScope => typeof scope === 'string' && API_KEY_SCOPES.includes(scope as ApiKeyScope)))] : []
  if (!name || name.length > 100) return res.status(400).json({ message: 'Enter an API key name (up to 100 characters).' })
  if (!scopes.length || scopes.length !== (Array.isArray(inputScopes) ? new Set(inputScopes).size : 0)) return res.status(400).json({ message: 'Choose one or more valid API key scopes.' })
  const expiresAt = req.body?.expiresAt ? new Date(String(req.body.expiresAt)) : null
  if (expiresAt && (Number.isNaN(expiresAt.getTime()) || expiresAt <= new Date())) return res.status(400).json({ message: 'Enter a valid future expiry date.' })
  const activeKeyCount = await prisma.apiKey.count({ where: { organisationId, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] } })
  if (activeKeyCount >= 20) return res.status(409).json({ message: 'A workspace can have at most 20 active developer keys.' })
  const key = `iq_live_${randomBytes(32).toString('hex')}`
  const apiKey = await prisma.apiKey.create({
    data: {
      organisationId,
      name,
      keyHash: createHash('sha256').update(key).digest('hex'),
      prefix: key.slice(8, 16),
      scopes,
      expiresAt,
    },
    select: { id: true, name: true, prefix: true, scopes: true, expiresAt: true, createdAt: true },
  })
  res.status(201).json({ apiKey: { ...apiKey, key } })
})

app.delete('/api/developer/keys/:id', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const result = await prisma.apiKey.updateMany({
    where: { id: String(req.params.id), organisationId, revokedAt: null },
    data: { revokedAt: new Date() },
  })
  if (!result.count) return res.status(404).json({ message: 'Active API key not found.' })
  res.json({ success: true })
})

app.get('/api/v1/quotes', phase5ApiAuth, requireApiKeyScope('quotes:read'), async (req, res) => {
  const { organisationId } = (req as Phase5ApiRequest).phase5Api!
  const page = Math.max(1, Number(req.query.page) || 1)
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50))
  const [quotes, totalCount] = await Promise.all([
    prisma.quote.findMany({
      where: { organisationId },
      orderBy: { updatedAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true, documentNumber: true, status: true, currency: true, validUntil: true,
        subtotal: true, taxTotal: true, total: true, createdAt: true, updatedAt: true,
        customer: { select: { id: true, name: true } },
        lines: { orderBy: { position: 'asc' } },
      },
    }),
    prisma.quote.count({ where: { organisationId } }),
  ])
  res.json({
    quotes: quotes.map((quote) => ({
      ...serializeQuote(quote),
      lines: quote.lines.map((line) => ({
        id: line.id, description: line.description, quantity: Number(line.quantity),
        unit: line.unit, unitPrice: Number(line.unitPrice), taxRate: line.taxRate === null ? null : Number(line.taxRate),
      })),
    })),
    page,
    limit,
    totalCount,
    hasMore: page * limit < totalCount,
  })
})

app.get('/api/v1/quotes/:id', phase5ApiAuth, requireApiKeyScope('quotes:read'), async (req, res) => {
  const { organisationId } = (req as Phase5ApiRequest).phase5Api!
  const quote = await prisma.quote.findFirst({
    where: { id: String(req.params.id), organisationId },
    select: {
      id: true, documentNumber: true, status: true, currency: true, validUntil: true,
      notes: true, terms: true, subtotal: true, taxTotal: true, total: true, createdAt: true, updatedAt: true,
      customer: { select: { id: true, name: true } },
      lines: { orderBy: { position: 'asc' } },
    },
  })
  if (!quote) return res.status(404).json({ message: 'Quote not found.' })
  res.json({
    quote: {
      ...serializeQuote(quote),
      lines: quote.lines.map((line) => ({
        id: line.id, description: line.description, quantity: Number(line.quantity),
        unit: line.unit, unitPrice: Number(line.unitPrice), taxRate: line.taxRate === null ? null : Number(line.taxRate),
      })),
    },
  })
})

app.get('/api/v1/products', phase5ApiAuth, requireApiKeyScope('products:read'), async (req, res) => {
  const { organisationId } = (req as Phase5ApiRequest).phase5Api!
  const items = await prisma.serviceItem.findMany({
    where: { organisationId, active: true },
    orderBy: [{ category: 'asc' }, { name: 'asc' }],
    select: { id: true, name: true, category: true, kind: true, description: true, unit: true, defaultPrice: true, defaultTaxRate: true, sku: true, updatedAt: true },
  })
  res.json({ products: items.map((item) => ({ ...item, defaultPrice: Number(item.defaultPrice), defaultTaxRate: item.defaultTaxRate === null ? null : Number(item.defaultTaxRate) })) })
})

app.post('/api/v1/quotes', phase5ApiAuth, requireApiKeyScope('quotes:write'), async (req, res) => {
  const context = (req as Phase5ApiRequest).phase5Api!
  const organisation = await prisma.organisation.findUnique({ where: { id: context.organisationId } })
  if (!organisation?.name) return res.status(409).json({ message: 'Complete your business profile before creating a quote.' })
  const customerId = String(req.body?.customerId ?? '')
  const customer = await prisma.customer.findFirst({ where: { id: customerId, organisationId: organisation.id } })
  if (!customer) return res.status(400).json({ message: 'Choose a customer for this quote.' })
  const limits = await getEntitlements(organisation.id)
  if (!quotaState(await countQuotesThisMonth(organisation.id), limits.quotesPerMonth).allowed) {
    return res.status(403).json({ message: limitReachedMessage('quotes', limits.quotesPerMonth), code: PLAN_LIMIT_CODE })
  }
  const amounts = normalizeQuoteLines(req.body?.lines ?? [], Number(organisation.defaultTaxRate ?? 0))
  if (!amounts) return res.status(400).json({ message: 'Quote lines are invalid.' })
  const validUntil = req.body?.validUntil ? new Date(String(req.body.validUntil)) : null
  if (validUntil && Number.isNaN(validUntil.getTime())) return res.status(400).json({ message: 'Enter a valid expiry date.' })
  try {
    const quote = await prisma.$transaction(async (transaction) => {
      await reserveTrialSlot(transaction, organisation.id, 'quotes')
      const year = new Date().getFullYear()
      const sequence = await transaction.quoteSequence.upsert({
        where: { organisationId_year: { organisationId: organisation.id, year } },
        update: { nextNumber: { increment: 1 } },
        create: { organisationId: organisation.id, year, nextNumber: 1 },
      })
      const documentNumber = `${organisation.quotePrefix || 'QT'}-${year}-${String(sequence.nextNumber).padStart(4, '0')}`
      return transaction.quote.create({
        data: {
          organisationId: organisation.id, ownerId: context.userId, customerId, documentNumber,
          currency: organisation.currency, validUntil, notes: String(req.body?.notes ?? '').trim() || null,
          terms: String(req.body?.terms ?? organisation.terms ?? '').trim() || null,
          subtotal: amounts.subtotal, taxTotal: amounts.taxTotal, total: amounts.total,
          lines: { create: amounts.lines },
        },
        include: { customer: { select: { id: true, name: true } }, lines: { orderBy: { position: 'asc' } } },
      })
    })
    res.status(201).json({ quote: serializeQuote(quote) })
  } catch (error) {
    if (error instanceof TrialLimitReachedError) return res.status(403).json({ message: error.message, code: PLAN_LIMIT_CODE, kind: error.kind, limit: TRIAL_LIMITS[error.kind] })
    throw error
  }
})

app.post('/api/notifications/push/subscribe', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const endpoint = String(req.body?.endpoint ?? '').trim()
  const p256dh = String(req.body?.p256dh ?? '').trim()
  const auth = String(req.body?.auth ?? '').trim()
  let endpointUrl: URL
  try { endpointUrl = new URL(endpoint) } catch { return res.status(400).json({ message: 'Enter a valid push subscription endpoint.' }) }
  if (endpointUrl.protocol !== 'https:' || !p256dh || !auth || endpoint.length > 2048) return res.status(400).json({ message: 'A secure endpoint and valid encryption keys are required.' })
  const existing = await prisma.pushSubscription.findUnique({ where: { endpoint }, select: { id: true, userId: true } })
  if (existing && existing.userId !== user.id) return res.status(409).json({ message: 'This push endpoint is already registered to another account.' })
  const subscription = existing
    ? await prisma.pushSubscription.update({ where: { id: existing.id }, data: { p256dh, auth } })
    : await prisma.pushSubscription.create({ data: { userId: user.id, endpoint, p256dh, auth } })
  res.json({ subscription: { id: subscription.id, endpoint: subscription.endpoint } })
})

app.delete('/api/notifications/push/unsubscribe', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const endpoint = String(req.body?.endpoint ?? '').trim()
  if (!endpoint) return res.status(400).json({ message: 'Push subscription endpoint is required.' })
  await prisma.pushSubscription.deleteMany({ where: { userId: user.id, endpoint } })
  res.json({ success: true })
})

const RESTOCKING_FREQUENCIES = ['WEEKLY', 'MONTHLY', 'QUARTERLY'] as const
type RestockingFrequency = (typeof RESTOCKING_FREQUENCIES)[number]

function nextRestockingDate(from: Date, frequency: RestockingFrequency) {
  if (frequency === 'WEEKLY') {
    const next = new Date(from)
    next.setUTCDate(next.getUTCDate() + 7)
    return next
  }
  const months = frequency === 'MONTHLY' ? 1 : 3
  const targetMonth = from.getUTCMonth() + months
  const targetYear = from.getUTCFullYear() + Math.floor(targetMonth / 12)
  const normalizedMonth = targetMonth % 12
  const lastDay = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate()
  return new Date(Date.UTC(
    targetYear,
    normalizedMonth,
    Math.min(from.getUTCDate(), lastDay),
    from.getUTCHours(),
    from.getUTCMinutes(),
    from.getUTCSeconds(),
    from.getUTCMilliseconds(),
  ))
}

function normalizeRestockingLines(input: unknown) {
  if (!Array.isArray(input) || input.length === 0 || input.length > 100) return null
  const lines: Array<{ description: string; quantity: number; unit: string; unitPrice: number }> = []
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') return null
    const item = raw as Record<string, unknown>
    const description = String(item.description ?? '').trim().slice(0, 250)
    const quantity = Number(item.quantity)
    const unitPrice = Number(item.unitPrice)
    const unit = String(item.unit ?? 'unit').trim().slice(0, 24) || 'unit'
    if (!description || !Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitPrice) || unitPrice < 0) return null
    lines.push({ description, quantity, unit, unitPrice })
  }
  return lines
}

async function runRestockingSchedule(scheduleId: string, organisationId: string, scheduled = false) {
  const now = new Date()
  return prisma.$transaction(async (tx) => {
    const schedule = await tx.restockingSchedule.findFirst({ where: { id: scheduleId, organisationId, active: true } })
    if (!schedule || (scheduled && schedule.nextRunAt > now)) return null
    const frequency = schedule.frequency as RestockingFrequency
    const nextRunAt = nextRestockingDate(scheduled ? schedule.nextRunAt : now, frequency)
    const claimed = await tx.restockingSchedule.updateMany({
      where: {
        id: scheduleId,
        organisationId,
        active: true,
        lastRunAt: schedule.lastRunAt,
        AND: [
          { nextRunAt: schedule.nextRunAt },
          ...(scheduled ? [{ nextRunAt: { lte: now } }] : []),
        ],
      },
      data: { lastRunAt: now, nextRunAt },
    })
    if (!claimed.count) return null
    const baseItems = normalizeRestockingLines(schedule.lineItems)
    if (!baseItems) throw new Error(`Restocking schedule ${schedule.id} contains invalid line items.`)
    let result: { type: 'PURCHASE_ORDER' | 'RFQ'; id: string }
    if (schedule.supplierOrgId) {
      const supplierProfile = await tx.marketplaceProfile.findFirst({
        where: { organisationId: schedule.supplierOrgId, role: { in: ['SUPPLIER', 'BOTH'] }, verificationStatus: 'VERIFIED' },
        select: { organisationId: true },
      })
      if (schedule.supplierOrgId === organisationId) throw new Error(`Restocking schedule ${schedule.id} cannot target its own workspace.`)
      if (!supplierProfile) throw new Error(`Restocking schedule ${schedule.id} targets an unverified supplier.`)
      const subtotal = roundMoney(baseItems.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0))
      const poNumber = await generatePoNumber(tx, organisationId)
      const purchaseOrder = await tx.purchaseOrder.create({
        data: {
          organisationId,
          supplierOrgId: schedule.supplierOrgId,
          poNumber,
          status: 'ISSUED',
          lineItems: baseItems,
          currency: schedule.currency,
          subtotal,
          total: subtotal,
          notes: schedule.notes,
          deliveryAddress: schedule.deliveryAddress,
          issuedAt: now,
        },
        select: { id: true },
      })
      result = { type: 'PURCHASE_ORDER', id: purchaseOrder.id }
    } else {
      const rfq = await tx.rFQ.create({
        data: {
          organisationId,
          title: `Restocking: ${schedule.name}`,
          description: schedule.notes,
          category: 'restocking',
          currency: schedule.currency,
          location: schedule.deliveryAddress,
          status: 'OPEN',
          lineItems: {
            create: baseItems.map((item, index) => ({
              description: item.description,
              quantity: item.quantity,
              unit: item.unit,
              sortPosition: index,
            })),
          },
        },
        select: { id: true },
      })
      result = { type: 'RFQ', id: rfq.id }
    }
    return result
  })
}

app.get('/api/restocking', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const schedules = await prisma.restockingSchedule.findMany({
    where: { organisationId },
    orderBy: { nextRunAt: 'asc' },
    include: { supplier: { select: { id: true, name: true } } },
  })
  res.json({ schedules })
})

app.post('/api/restocking', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const entitlements = await getEntitlements(organisationId)
  if (!featureAllowed(entitlements, 'restocking')) return res.status(403).json({ message: featureUnavailableMessage('restocking', 'Recurring restocking'), code: PLAN_FEATURE_CODE })
  const name = String(req.body?.name ?? '').trim()
  const frequency = String(req.body?.frequency ?? '').toUpperCase()
  const nextRunAt = new Date(String(req.body?.nextRunAt ?? ''))
  const lineItems = normalizeRestockingLines(req.body?.lineItems)
  const supplierId = req.body?.supplierId ? String(req.body.supplierId) : null
  const supplierOrgId = req.body?.supplierOrgId ? String(req.body.supplierOrgId) : null
  if (!name || name.length > 120 || !RESTOCKING_FREQUENCIES.includes(frequency as RestockingFrequency)) return res.status(400).json({ message: 'Enter a schedule name and valid frequency.' })
  if (Number.isNaN(nextRunAt.getTime()) || nextRunAt <= new Date()) return res.status(400).json({ message: 'Choose a future next-run date.' })
  if (!lineItems) return res.status(400).json({ message: 'Add at least one valid line item.' })
  if (supplierId) {
    const supplier = await prisma.supplier.findFirst({ where: { id: supplierId, organisationId, active: true } })
    if (!supplier) return res.status(400).json({ message: 'Choose an active supplier from this workspace.' })
  }
  if (supplierOrgId) {
    if (supplierOrgId === organisationId) return res.status(400).json({ message: 'A workspace cannot target itself as a supplier.' })
    const supplier = await prisma.marketplaceProfile.findFirst({ where: { organisationId: supplierOrgId, role: { in: ['SUPPLIER', 'BOTH'] }, verificationStatus: 'VERIFIED' } })
    if (!supplier) return res.status(400).json({ message: 'Choose a verified marketplace supplier.' })
  }
  const currency = String(req.body?.currency ?? 'KES').trim().toUpperCase()
  if (!/^[A-Z]{3}$/.test(currency)) return res.status(400).json({ message: 'Enter a valid three-letter currency code.' })
  const schedule = await prisma.restockingSchedule.create({
    data: {
      organisationId, name, supplierId, supplierOrgId, frequency,
      nextRunAt, lineItems,
      currency,
      deliveryAddress: String(req.body?.deliveryAddress ?? '').trim().slice(0, 1000) || null,
      notes: String(req.body?.notes ?? '').trim().slice(0, 2000) || null,
    },
  })
  res.status(201).json({ schedule })
})

app.put('/api/restocking/:id', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const entitlements = await getEntitlements(organisationId)
  if (!featureAllowed(entitlements, 'restocking')) return res.status(403).json({ message: featureUnavailableMessage('restocking', 'Recurring restocking'), code: PLAN_FEATURE_CODE })
  const existing = await prisma.restockingSchedule.findFirst({ where: { id: String(req.params.id), organisationId } })
  if (!existing) return res.status(404).json({ message: 'Restocking schedule not found.' })
  const name = String(req.body?.name ?? existing.name).trim()
  const frequency = String(req.body?.frequency ?? existing.frequency).toUpperCase()
  const nextRunAt = req.body?.nextRunAt === undefined ? existing.nextRunAt : new Date(String(req.body.nextRunAt))
  const lineItems = req.body?.lineItems === undefined ? normalizeRestockingLines(existing.lineItems) : normalizeRestockingLines(req.body.lineItems)
  if (!name || name.length > 120 || !RESTOCKING_FREQUENCIES.includes(frequency as RestockingFrequency)) return res.status(400).json({ message: 'Enter a schedule name and valid frequency.' })
  if (Number.isNaN(nextRunAt.getTime()) || (req.body?.nextRunAt !== undefined && nextRunAt <= new Date())) return res.status(400).json({ message: 'Choose a future next-run date.' })
  if (!lineItems) return res.status(400).json({ message: 'Add at least one valid line item.' })
  const supplierId = req.body?.supplierId === undefined ? existing.supplierId : req.body.supplierId ? String(req.body.supplierId) : null
  const supplierOrgId = req.body?.supplierOrgId === undefined ? existing.supplierOrgId : req.body.supplierOrgId ? String(req.body.supplierOrgId) : null
  if (supplierId) {
    const supplier = await prisma.supplier.findFirst({ where: { id: supplierId, organisationId, active: true } })
    if (!supplier) return res.status(400).json({ message: 'Choose an active supplier from this workspace.' })
  }
  if (supplierOrgId) {
    if (supplierOrgId === organisationId) return res.status(400).json({ message: 'A workspace cannot target itself as a supplier.' })
    const supplier = await prisma.marketplaceProfile.findFirst({ where: { organisationId: supplierOrgId, role: { in: ['SUPPLIER', 'BOTH'] }, verificationStatus: 'VERIFIED' } })
    if (!supplier) return res.status(400).json({ message: 'Choose a verified marketplace supplier.' })
  }
  const currency = String(req.body?.currency ?? existing.currency).trim().toUpperCase()
  if (!/^[A-Z]{3}$/.test(currency)) return res.status(400).json({ message: 'Enter a valid three-letter currency code.' })
  const schedule = await prisma.restockingSchedule.update({
    where: { id: existing.id },
    data: {
      name, frequency, nextRunAt, lineItems,
      supplierId,
      supplierOrgId,
      currency,
      deliveryAddress: req.body?.deliveryAddress === undefined ? existing.deliveryAddress : String(req.body.deliveryAddress).trim().slice(0, 1000) || null,
      notes: req.body?.notes === undefined ? existing.notes : String(req.body.notes).trim().slice(0, 2000) || null,
    },
  })
  res.json({ schedule })
})

app.post('/api/restocking/:id/pause', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const result = await prisma.restockingSchedule.updateMany({ where: { id: String(req.params.id), organisationId }, data: { active: false } })
  if (!result.count) return res.status(404).json({ message: 'Restocking schedule not found.' })
  res.json({ success: true })
})

app.post('/api/restocking/:id/resume', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const entitlements = await getEntitlements(organisationId)
  if (!featureAllowed(entitlements, 'restocking')) return res.status(403).json({ message: featureUnavailableMessage('restocking', 'Recurring restocking'), code: PLAN_FEATURE_CODE })
  const result = await prisma.restockingSchedule.updateMany({ where: { id: String(req.params.id), organisationId }, data: { active: true } })
  if (!result.count) return res.status(404).json({ message: 'Restocking schedule not found.' })
  res.json({ success: true })
})

app.post('/api/restocking/:id/run-now', requireAuth, async (req, res) => {
  const user = getRequestUser(req)
  if (!user) return res.status(401).json({ message: 'Unauthorized' })
  const organisationId = await getOrganisationId(user.id)
  if (!organisationId) return res.status(409).json({ message: 'Set up a business workspace first.' })
  const schedule = await prisma.restockingSchedule.findFirst({ where: { id: String(req.params.id), organisationId } })
  if (!schedule) return res.status(404).json({ message: 'Restocking schedule not found.' })
  const entitlements = await getEntitlements(organisationId)
  if (!featureAllowed(entitlements, 'restocking')) return res.status(403).json({ message: featureUnavailableMessage('restocking', 'Recurring restocking'), code: PLAN_FEATURE_CODE })
  if (!schedule.active) return res.status(409).json({ message: 'Resume this restocking schedule before running it.' })
  try {
    const result = await runRestockingSchedule(schedule.id, organisationId)
    if (!result) return res.status(409).json({ message: 'This schedule is already being processed.' })
    res.json(result)
  } catch (error) {
    console.error(`[restocking] failed to run ${schedule.id}:`, error instanceof Error ? error.message : 'unknown error')
    return res.status(409).json({ message: error instanceof Error ? error.message : 'Unable to run this restocking schedule.' })
  }
})

async function runDueRestockingSchedules() {
  const due = await prisma.restockingSchedule.findMany({
    where: { active: true, nextRunAt: { lte: new Date() } },
    select: { id: true, organisationId: true },
    take: 100,
    orderBy: { nextRunAt: 'asc' },
  })
  for (const schedule of due) {
    try {
      await runRestockingSchedule(schedule.id, schedule.organisationId, true)
    } catch (error) {
      console.error(`[restocking] scheduled run failed for ${schedule.id}:`, error instanceof Error ? error.message : 'unknown error')
    }
  }
}

function startRestockingScheduler() {
  if (process.env.RESTOCKING_SWEEP_DISABLED === '1') return
  setTimeout(() => { void runDueRestockingSchedules().catch((error) => console.error('[restocking] initial sweep failed:', error)) }, 20_000).unref?.()
  setInterval(() => { void runDueRestockingSchedules().catch((error) => console.error('[restocking] hourly sweep failed:', error)) }, 60 * 60 * 1000).unref?.()
}

// ---- 404 handler (catches all unmatched routes) ----
app.use((_req: Request, res: Response) => {
  res.status(404).json({ message: 'This endpoint does not exist.' })
})

// ---- Global error handler ----
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  // Don't leak internal error details in production
  const isDev = process.env.NODE_ENV !== 'production'
  console.error(`[error] ${err.message}`)
  if (isDev) console.error(err.stack)

  // Prisma known errors
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') return res.status(409).json({ message: 'A record with that value already exists.' })
    if (err.code === 'P2025') return res.status(404).json({ message: 'Record not found.' })
  }

  res.status(500).json({
    message: isDev ? err.message : 'Something went wrong on our end. Please try again.',
  })
})

export { app, prisma, issueSession, hashToken, checkLoginRateLimit, recordFailedLogin, clearLoginAttempts, expireDueTrials, reconcilePendingBillingPayments }

// The sweep is not time-critical, so a slow pass overlapping a fast one is
// harmless. The flag only stops this process from stacking runs.
// Read inside the function: ES imports run before any module body, so
// dotenv/config has not populated process.env at module-evaluation time.
function trialSweepIntervalMs() {
  const configured = Number(process.env.TRIAL_SWEEP_INTERVAL_MS ?? 15 * 60 * 1000)
  return Number.isFinite(configured) && configured >= 60_000 ? configured : 15 * 60 * 1000
}

// Two minutes: a customer who pays and closes the tab should not wait long for
// their plan, and the query is one cheap NCBA call per open payment.
function billingSweepIntervalMs() {
  const configured = Number(process.env.BILLING_SWEEP_INTERVAL_MS ?? 2 * 60 * 1000)
  return Number.isFinite(configured) && configured >= 30_000 ? configured : 2 * 60 * 1000
}

function startBillingReconciliationSweep() {
  if (process.env.BILLING_SWEEP_DISABLED === '1') return
  let running = false
  const run = async () => {
    // A slow pass overlapping a fast one is harmless — activation is a no-op on
    // any row that is no longer PENDING — but the flag keeps this process from
    // stacking runs when NCBA is slow.
    if (running) return
    running = true
    try {
      const result = await reconcilePendingBillingPayments()
      if (result.completed > 0 || result.failed > 0) {
        console.log(`[billing] reconciliation swept ${result.checked} pending payment(s): ${result.completed} completed, ${result.failed} failed, ${result.unreachable} unreachable`)
      }
    } catch (error) {
      console.error('[billing] reconciliation sweep failed', error)
    } finally {
      running = false
    }
  }
  // Run once shortly after boot so a restart catches payments abandoned before it.
  setTimeout(() => { void run() }, 45_000).unref?.()
  setInterval(() => { void run() }, billingSweepIntervalMs()).unref?.()
}

function startTrialExpirySweep() {
  if (process.env.TRIAL_SWEEP_DISABLED === '1') return
  let running = false
  const run = async () => {
    if (running) return
    running = true
    try {
      const result = await expireDueTrials()
      if (result.due > 0) console.log(`[trial] expired ${result.due} trial(s), sent ${result.notified} notice(s)`)
    } catch (error) {
      console.error('[trial] expiry sweep failed', error)
    } finally {
      running = false
    }
  }
  // Run once on boot so restarts catch up, then on a timer. Multiple API
  // instances are safe: the status transition and marker claim are atomic.
  setTimeout(() => { void run() }, 20_000).unref?.()
  setInterval(() => { void run() }, trialSweepIntervalMs()).unref?.()
}

// Start the server only when this file is the entry point (not when imported by tests)
const isMainModule = process.argv[1]?.endsWith('index.js') || process.argv[1]?.endsWith('index.ts') ||
  process.argv[1]?.includes('src/index') || process.argv[1]?.includes('dist/index')
if (isMainModule) {
  if (isProduction && !process.env.PLATFORM_URL) {
    // Quote links in emails would point at http://localhost:5174. Fail loudly in the logs.
    console.error('[config] PLATFORM_URL is not set in production: emailed links will point at localhost. Set it to the public web URL.')
  }
  startTrialExpirySweep()
  startBillingReconciliationSweep()
  startRestockingScheduler()
  void hydratePlatformNcbaConfig().catch((error: unknown) => console.error('[billing] Could not load saved NCBA configuration:', error instanceof Error ? error.message : 'unknown error')).finally(() => {
    const server = app.listen(port, () => {
      console.log(`iQuote API listening on http://localhost:${port}`)
      void whatsapp.startSavedConnections().catch((error) => console.error('[whatsapp] connection restore failed', error))
      void platformWhatsApp.startSavedConnections().catch((error) => console.error('[whatsapp] platform connection restore failed', error))
    })
    // A process that cannot bind its port is useless, but the container would
    // still look alive (dumb-init keeps running) while the health check quietly
    // fails. Exit so the orchestrator restarts or surfaces a broken deploy.
    server.on('error', (error) => {
      console.error('[api] failed to listen:', error)
      process.exit(1)
    })
  })
}
