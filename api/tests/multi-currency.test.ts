import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import { app, prisma } from '../src/index.js'

/**
 * Multi-currency quotes, Phase A (API):
 *  - GET /api/currencies returns the registry with minor-unit digits.
 *  - GET/PUT /api/exchange-rates: per-organisation rate book, append-only, stale after 3 days,
 *    OWNER/ADMIN only to write.
 *  - POST /api/quotes/:id/currency: converts a DRAFT quote (409 once sent), reverts to the base
 *    currency when asked for it, needs a rate for a foreign currency (400 otherwise), and is
 *    tenant-scoped (another organisation's quote is invisible).
 *  - M-Pesa STK is refused on a non-KES invoice.
 */

const TEST_DB = Boolean(process.env.DATABASE_URL)

async function createSessionCookie(userId: string) {
  const token = randomBytes(32).toString('hex')
  await prisma.session.create({
    data: {
      userId,
      token: createHash('sha256').update(token).digest('hex'),
      expiresAt: new Date(Date.now() + 7 * 86400000),
    },
  })
  return `iquote_session=${token}`
}

describe('multi-currency quotes (API endpoints)', { skip: !TEST_DB && 'No DATABASE_URL — skipping tests that need PostgreSQL' }, () => {
  const testId = randomUUID()
  const userIds: string[] = []
  const organisationIds: string[] = []
  let cookie = ''
  let memberCookie = ''
  let otherCookie = ''
  let customerId = ''
  let otherCustomerId = ''
  let draftId = ''
  let otherDraftId = ''
  let otherOrgId = ''
  const baseDraft = {
    customerId: '',
    notes: '',
    lines: [
      { description: 'Strategy workshop', quantity: 2, unit: 'day', unitPrice: 1000, taxRate: 0 },
      { description: 'Handover notes', quantity: 1, unit: 'job', unitPrice: 500, taxRate: 10 },
    ],
  }

  const call = (sessionCookie = cookie) => ({
    get: (url: string) => request(app).get(url).set('Cookie', sessionCookie),
    post: (url: string, body: object = {}) => request(app).post(url).set('Cookie', sessionCookie).send(body),
    put: (url: string, body: object) => request(app).put(url).set('Cookie', sessionCookie).send(body),
  })

  async function createOwner(tag: string, currency = 'KES') {
    const user = await prisma.user.create({
      data: {
        name: `Test FX ${tag}`,
        email: `test-fx-${tag}-${testId}@example.test`,
        passwordHash: 'unused-multi-currency-test-hash',
        emailVerifiedAt: new Date(),
        role: 'USER',
        teamRole: 'OWNER',
      },
    })
    userIds.push(user.id)
    const organisation = await prisma.organisation.create({
      data: {
        name: `TEST-Fx-${tag}-${testId}`,
        subdomain: `tfx-${tag}-${testId}`.slice(0, 60),
        ownerId: user.id,
        businessType: 'Consulting',
        currency,
        country: 'Kenya',
        subscription: {
          create: {
            plan: 'GROWTH',
            status: 'ACTIVE',
            trialEndsAt: new Date(Date.now() + 30 * 86400000),
            simulated: true,
          },
        },
      },
    })
    organisationIds.push(organisation.id)
    await prisma.organisationMembership.create({ data: { userId: user.id, organisationId: organisation.id, role: 'OWNER' } })
    await prisma.user.update({ where: { id: user.id }, data: { activeOrganisationId: organisation.id } })
    return { user, organisation }
  }

  beforeAll(async () => {
    const owner = await createOwner('a')
    cookie = await createSessionCookie(owner.user.id)

    // A workspace member (role MEMBER) shares the organisation: may read quotes, may not write rates.
    const member = await prisma.user.create({
      data: {
        name: 'Test FX Member',
        email: `test-fx-member-${testId}@example.test`,
        passwordHash: 'unused-multi-currency-test-hash',
        emailVerifiedAt: new Date(),
        role: 'USER',
        teamRole: 'MEMBER',
        activeOrganisationId: owner.organisation.id,
      },
    })
    userIds.push(member.id)
    await prisma.organisationMembership.create({ data: { userId: member.id, organisationId: owner.organisation.id, role: 'MEMBER' } })
    memberCookie = await createSessionCookie(member.id)

    // A second, unrelated organisation for tenant-isolation checks.
    const other = await createOwner('b', 'USD')
    otherOrgId = other.organisation.id
    otherCookie = await createSessionCookie(other.user.id)

    const customer = await prisma.customer.create({ data: { organisationId: owner.organisation.id, ownerId: owner.user.id, name: 'Test FX Customer', phone: '+254700000010' } })
    customerId = customer.id
    const otherCustomer = await prisma.customer.create({ data: { organisationId: other.organisation.id, ownerId: other.user.id, name: 'Other FX Customer', phone: '+254700000011' } })
    otherCustomerId = otherCustomer.id

    const created = await call().post('/api/quotes', { ...baseDraft, customerId })
    expect(created.status).toBe(201)
    draftId = created.body.quote.id
    const otherCreated = await call(otherCookie).post('/api/quotes', { ...baseDraft, customerId: otherCustomerId })
    expect(otherCreated.status).toBe(201)
    otherDraftId = otherCreated.body.quote.id
  })

  afterAll(async () => {
    if (!organisationIds.length) return
    const where = { organisationId: { in: organisationIds } }
    const quotes = await prisma.quote.findMany({ where, select: { id: true } })
    const quoteIds = quotes.map((quote) => quote.id)
    await prisma.quoteLine.deleteMany({ where: { quoteId: { in: quoteIds } } })
    await prisma.quote.deleteMany({ where: { id: { in: quoteIds } } })
    const invoices = await prisma.invoice.findMany({ where, select: { id: true } })
    await prisma.invoice.deleteMany({ where: { id: { in: invoices.map((invoice) => invoice.id) } } })
    await prisma.exchangeRate.deleteMany({ where })
    await prisma.customer.deleteMany({ where })
    await prisma.organisationMembership.deleteMany({ where })
    await prisma.subscription.deleteMany({ where })
    await prisma.user.updateMany({ where: { id: { in: userIds } }, data: { activeOrganisationId: null } })
    await prisma.organisation.deleteMany({ where: { id: { in: organisationIds } } })
    await prisma.user.deleteMany({ where: { id: { in: userIds } } })
  })

  it('lists the currency registry with minor-unit digits for any signed-in user', async () => {
    const response = await call(memberCookie).get('/api/currencies')
    expect(response.status).toBe(200)
    const zar = response.body.currencies.find((item: { code: string }) => item.code === 'ZAR')
    const ugx = response.body.currencies.find((item: { code: string }) => item.code === 'UGX')
    expect(zar).toMatchObject({ code: 'ZAR', name: 'South African Rand', digits: 2 })
    expect(ugx).toMatchObject({ code: 'UGX', digits: 0 })
  })

  it('refuses a conversion when no rate exists for the currency (missing rate)', async () => {
    const response = await call().post(`/api/quotes/${draftId}/currency`, { currency: 'ZAR' })
    expect(response.status).toBe(400)
    expect(response.body.message).toMatch(/No exchange rate for ZAR/i)
    const unchanged = await prisma.quote.findUnique({ where: { id: draftId } })
    expect(unchanged?.currency).toBe('KES')
    expect(unchanged?.exchangeRate).toBeNull()
  })

  it('rejects unknown currencies and invalid rates/margins', async () => {
    expect((await call().post(`/api/quotes/${draftId}/currency`, { currency: 'XYZ', rate: 1 })).status).toBe(400)
    expect((await call().post(`/api/quotes/${draftId}/currency`, { currency: 'ZAR', rate: 0 })).status).toBe(400)
    expect((await call().post(`/api/quotes/${draftId}/currency`, { currency: 'ZAR', rate: 7, marginPercent: 80 })).status).toBe(400)
    expect((await call().put('/api/exchange-rates', { quoteCurrency: 'KES', rate: 1 })).status).toBe(400)
    expect((await call().put('/api/exchange-rates', { quoteCurrency: 'ZAR', rate: -3 })).status).toBe(400)
  })

  it('only OWNER/ADMIN can save a rate; rates are append-only and scoped to the organisation', async () => {
    const denied = await call(memberCookie).put('/api/exchange-rates', { quoteCurrency: 'ZAR', rate: 7.12 })
    expect(denied.status).toBe(403)

    const saved = await call().put('/api/exchange-rates', { quoteCurrency: 'ZAR', rate: 7.12, note: 'First rate' })
    expect(saved.status).toBe(201)
    expect(saved.body.rate).toMatchObject({ baseCurrency: 'KES', quoteCurrency: 'ZAR', rate: 7.12, source: 'MANUAL' })
    expect(saved.body.rate.stale).toBe(false)

    const second = await call().put('/api/exchange-rates', { quoteCurrency: 'ZAR', rate: 7.2 })
    expect(second.status).toBe(201)
    const rows = await prisma.exchangeRate.findMany({ where: { organisationId: organisationIds[0], quoteCurrency: 'ZAR' } })
    // Append-only: the second PUT added a row; the first was not edited.
    expect(rows).toHaveLength(2)
    expect(rows.map((row) => Number(row.rate)).sort()).toEqual([7.12, 7.2])

    // The other organisation sees none of these rates.
    const otherRates = await call(otherCookie).get('/api/exchange-rates?quoteCurrency=ZAR')
    expect(otherRates.status).toBe(200)
    expect(otherRates.body.baseCurrency).toBe('USD')
    expect(otherRates.body.rate).toBeNull()
    expect(otherRates.body.rates).toHaveLength(0)

    // Our own lookup returns the latest rate for the pair.
    const latest = await call().get('/api/exchange-rates?quoteCurrency=zar')
    expect(latest.status).toBe(200)
    expect(latest.body.rate.rate).toBe(7.2)
    expect(latest.body.rates).toHaveLength(2)
    expect(latest.body.rate.stale).toBe(false)
  })

  it('flags a rate as stale after three days', async () => {
    const old = await call().put('/api/exchange-rates', { quoteCurrency: 'GBP', rate: 118.5, asOf: new Date(Date.now() - 4 * 86400000).toISOString() })
    expect(old.status).toBe(201)
    expect(old.body.rate.stale).toBe(true)
    const lookup = await call().get('/api/exchange-rates?quoteCurrency=GBP')
    expect(lookup.body.rate.rate).toBe(118.5)
    expect(lookup.body.rate.stale).toBe(true)
    expect((await call().get('/api/exchange-rates')).status).toBe(400)
  })

  it('does not let another organisation convert or read our quote (tenant isolation)', async () => {
    const attempt = await call(otherCookie).post(`/api/quotes/${draftId}/currency`, { currency: 'USD', rate: 1 })
    expect(attempt.status).toBe(404)
    const mine = await call().post(`/api/quotes/${draftId}/currency`, { currency: 'ZAR', rate: 7.12 })
    expect(mine.status).toBe(200)
    expect((await call(otherCookie).post(`/api/quotes/${draftId}/currency`, { currency: 'USD', rate: 1 })).status).toBe(404)
    // Our cookie cannot touch the other organisation's quote either, and our rate book never converts their quote.
    expect((await call().post(`/api/quotes/${otherDraftId}/currency`, { currency: 'USD', rate: 1 })).status).toBe(404)
    const otherQuote = await prisma.quote.findUnique({ where: { id: otherDraftId } })
    expect(otherQuote?.currency).toBe('USD')
  })

  it('converts a draft with an explicit rate, keeping the base-currency source price on each line', async () => {
    const response = await call().post(`/api/quotes/${draftId}/currency`, { currency: 'ZAR', rate: 7.12, marginPercent: 5 })
    expect(response.status).toBe(200)
    const quote = response.body.quote
    expect(quote.currency).toBe('ZAR')
    expect(quote.baseCurrency).toBe('KES')
    expect(quote.exchangeRate).toBe(7.12)
    expect(quote.fxMarginPercent).toBe(5)
    expect(quote.exchangeRateSource).toBe('MANUAL')
    expect(quote.exchangeRateAsOf).toBeTruthy()
    // 1000 KES -> 1000 / 7.12 * 1.05 = 147.47 ZAR; 500 KES -> 73.74 ZAR
    expect(quote.lines[0].unitPrice).toBe(147.47)
    expect(quote.lines[0].fxSourceUnitPrice).toBe(1000)
    expect(quote.lines[1].unitPrice).toBe(73.74)
    expect(quote.lines[1].fxSourceUnitPrice).toBe(500)
    // Subtotal 2*147.47 + 73.74 = 368.68; tax 10% of 73.74 = 7.37
    expect(quote.subtotal).toBe(368.68)
    expect(quote.taxTotal).toBe(7.37)
    expect(quote.total).toBe(376.05)
    expect(response.body.rate).toMatchObject({ rate: 7.12, marginPercent: 5, source: 'MANUAL', stale: false })
    expect(response.body.rate.asOf).toBeTruthy()
    expect(response.body.rateLine).toMatch(/^1 ZAR = 7\.12 KES, \d{1,2} \w{3} \d{4}$/)

    // GET returns the FX line and the decimals as numbers.
    const fetched = await call().get(`/api/quotes/${draftId}`)
    expect(fetched.body.quote.currency).toBe('ZAR')
    expect(fetched.body.quote.exchangeRate).toBe(7.12)
    expect(fetched.body.quote.fxMarginPercent).toBe(5)
    expect(fetched.body.quote.fxLine).toBe(response.body.rateLine)
  })

  it('an ordinary draft save after conversion does not strip the converted prices or FX source', async () => {
    const fetched = await call().get(`/api/quotes/${draftId}`)
    const q = fetched.body.quote
    const saved = await call().put(`/api/quotes/${draftId}`, {
      customerId,
      notes: 'Added after conversion',
      lines: q.lines.map((line: { description: string; quantity: number; unit: string; unitPrice: number; fxSourceUnitPrice: number | null; taxRate: number | null }) => ({
        description: line.description, quantity: line.quantity, unit: line.unit, unitPrice: line.unitPrice, fxSourceUnitPrice: line.fxSourceUnitPrice, taxRate: line.taxRate,
      })),
    })
    expect(saved.status).toBe(200)
    expect(saved.body.quote.currency).toBe('ZAR')
    expect(saved.body.quote.lines[0].unitPrice).toBe(147.47)
    expect(saved.body.quote.lines[0].fxSourceUnitPrice).toBe(1000)
  })

  it('uses the latest saved rate when no rate is sent, and keeps the margin for the same currency', async () => {
    // Latest saved ZAR rate is 7.2. Converting with no rate uses it.
    const response = await call().post(`/api/quotes/${draftId}/currency`, { currency: 'ZAR' })
    expect(response.status).toBe(200)
    expect(response.body.quote.exchangeRate).toBe(7.2)
    // The quote was already in ZAR with a 5% margin: it is kept rather than reset.
    expect(response.body.quote.fxMarginPercent).toBe(5)
    // Source prices were kept, so the conversion starts again from the KES figures.
    expect(response.body.quote.lines[0].fxSourceUnitPrice).toBe(1000)
    expect(response.body.quote.lines[0].unitPrice).toBe(Math.round((1000 / 7.2) * 1.05 * 100) / 100)
  })

  it('reverts to the base currency: prices return to the source values and FX fields are cleared', async () => {
    const reverted = await call().post(`/api/quotes/${draftId}/currency`, { currency: 'KES' })
    expect(reverted.status).toBe(200)
    const quote = reverted.body.quote
    expect(quote.currency).toBe('KES')
    expect(quote.baseCurrency).toBeNull()
    expect(quote.exchangeRate).toBeNull()
    expect(quote.exchangeRateAsOf).toBeNull()
    expect(quote.exchangeRateSource).toBeNull()
    expect(quote.fxMarginPercent).toBeNull()
    expect(reverted.body.rateLine).toBeNull()
    expect(quote.lines.map((line: { unitPrice: number }) => line.unitPrice)).toEqual([1000, 500])
    expect(quote.lines.map((line: { fxSourceUnitPrice: number | null }) => line.fxSourceUnitPrice)).toEqual([null, null])
    expect(quote.subtotal).toBe(2500)
    expect(quote.taxTotal).toBe(50)
    expect(quote.total).toBe(2550)
    const fetched = await call().get(`/api/quotes/${draftId}`)
    expect(fetched.body.quote.fxLine).toBeNull()
  })

  it('converts and then reverts back to the original KES prices', async () => {
    const converted = await call().post(`/api/quotes/${draftId}/currency`, { currency: 'ZAR', rate: 7.12 })
    expect(converted.status).toBe(200)
    expect(converted.body.quote.exchangeRate).toBe(7.12)
    expect(converted.body.quote.fxMarginPercent).toBe(0)
    const reverted = await call().post(`/api/quotes/${draftId}/currency`, { currency: 'KES' })
    expect(reverted.status).toBe(200)
    expect(reverted.body.quote.lines.map((line: { unitPrice: number }) => line.unitPrice)).toEqual([1000, 500])
    expect(reverted.body.quote.total).toBe(2550)
  })

  it('refuses to change the currency of a quote that has been sent (draft-only)', async () => {
    // A second draft becomes "SENT" directly, the way the send handler leaves it.
    const created = await call().post('/api/quotes', { ...baseDraft, customerId })
    expect(created.status).toBe(201)
    const sentId = created.body.quote.id as string
    await prisma.quote.update({ where: { id: sentId }, data: { status: 'SENT', publishedVersionId: sentId, publicToken: `tfx-${testId}-sent` } })
    const attempt = await call().post(`/api/quotes/${sentId}/currency`, { currency: 'ZAR', rate: 7.12 })
    expect(attempt.status).toBe(409)
    const after = await prisma.quote.findUnique({ where: { id: sentId } })
    expect(after?.currency).toBe('KES')
    expect(after?.exchangeRate).toBeNull()
    expect(Number(after?.total)).toBe(2550)
  })

  it('derives a customer preferred currency from their country and validates explicit values', async () => {
    const created = await call().post('/api/customers', { name: 'Jozi Buyer', phone: '+27000000001', country: 'South Africa' })
    expect(created.status).toBe(201)
    expect(created.body.customer.preferredCurrency).toBe('ZAR')
    expect(created.body.customer.country).toBe('South Africa')

    const explicit = await call().post('/api/customers', { name: 'Dollar Buyer', preferredCurrency: 'usd', country: 'Kenya' })
    expect(explicit.status).toBe(201)
    expect(explicit.body.customer.preferredCurrency).toBe('USD')

    const bad = await call().post('/api/customers', { name: 'Bad Buyer', preferredCurrency: 'QQQ' })
    expect(bad.status).toBe(400)

    const moved = await call().put(`/api/customers/${created.body.customer.id}`, { name: 'Jozi Buyer', phone: '+27000000001', country: 'Uganda' })
    expect(moved.status).toBe(200)
    expect(moved.body.customer.preferredCurrency).toBe('UGX')

    const list = await call().get('/api/customers')
    const listed = list.body.customers.find((item: { id: string }) => item.id === created.body.customer.id)
    expect(listed).toMatchObject({ country: 'Uganda', preferredCurrency: 'UGX' })
  })

  it('refuses M-Pesa STK on an invoice that is not in KES', async () => {
    const invoice = await prisma.invoice.create({
      data: {
        organisationId: organisationIds[0],
        customerId,
        invoiceNumber: `INV-FX-${testId.slice(0, 8)}`,
        status: 'SENT',
        currency: 'ZAR',
        subtotal: 147.47,
        taxTotal: 0,
        total: 147.47,
        balanceDue: 147.47,
        sentAt: new Date(),
      },
    })
    const response = await call().post(`/api/invoices/${invoice.id}/mpesa/stk`, { phone: '+254700000010' })
    expect(response.status).toBe(409)
    expect(response.body.message).toMatch(/KES invoices only/i)
  })

  it('prints the conversion line and the country-appropriate tax label on a converted quote PDF', async () => {
    const { inflateSync } = await import('node:zlib')
    const { renderDocumentPdf } = await import('../src/pdf-service.js')
    const { defaultDesignFor } = await import('../src/document-design.js')
    const textOf = (pdf: Buffer) => {
      const source = pdf.toString('latin1')
      const text: string[] = []
      for (const match of source.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
        try { text.push(inflateSync(Buffer.from(match[1], 'latin1')).toString('latin1')) } catch { /* not a text stream */ }
      }
      const raw = text.join('\n')
      // Fonts are subset with custom encodings: each text run is a TJ array like
      // [<45> 0 <78616d> 0 ...] whose small kerning offsets join into the words the customer sees.
      return [...raw.matchAll(/\[([^\]]*)\]\s*TJ/g)]
        .map((array) => {
          let line = ''
          for (const part of array[1].matchAll(/<([\da-f\s]*)>|(-?\d+(?:\.\d+)?)/gi)) {
            if (part[1] !== undefined) {
              const hex = part[1].replace(/\s+/g, '')
              line += Buffer.from(hex.length % 2 === 0 ? hex : `0${hex}`, 'hex').toString('latin1')
            } else if (Number(part[2]) <= -120) line += ' '
          }
          return line
        })
        .join('\n')
    }
    const design = { ...defaultDesignFor('modern'), show: { ...defaultDesignFor('modern').show, qr: false } }
    const normalise = (value: string) => value.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ')

    const converted = await renderDocumentPdf({
      kind: 'quote', documentNumber: 'QT-FX-0001', createdAt: '2026-12-18T10:00:00.000Z', currency: 'ZAR',
      fxLine: '1 ZAR = 7.12 KES, 18 Dec 2026',
      subtotal: 147.47, taxTotal: 0, total: 147.47, notes: null, terms: null,
      lines: [{ description: 'Strategy workshop', quantity: 1, unit: 'day', unitPrice: 147.47, taxRate: 0, amount: 147.47 }],
      customer: { name: 'Cape Town Buyer' },
      business: { name: 'Example Services Ltd', email: 'hello@example.com', country: 'South Africa', kraPin: '4123456789' },
    }, design)
    const convertedText = normalise(textOf(converted.buffer))
    expect(convertedText).toContain('Converted at 1 ZAR = 7.12 KES, 18 Dec 2026')
    // A South African business is not shown a KRA PIN label.
    expect(convertedText).not.toContain('KRA PIN')
    expect(convertedText).toContain('VAT No: 4123456789')
    // Amount in words uses the currency's Intl name.
    expect(convertedText).toContain('South African Rand One Hundred and Forty-Seven and Forty-Seven Cents Only')

    const kenyan = await renderDocumentPdf({
      kind: 'quote', documentNumber: 'QT-FX-0002', createdAt: '2026-12-18T10:00:00.000Z', currency: 'KES',
      subtotal: 1000, taxTotal: 0, total: 1000, notes: null, terms: null,
      lines: [{ description: 'Consulting', quantity: 1, unit: 'day', unitPrice: 1000, taxRate: 0, amount: 1000 }],
      customer: { name: 'Nairobi Buyer' },
      business: { name: 'Example Services Ltd', email: 'hello@example.com', country: 'Kenya', kraPin: 'P051234567X' },
    }, design)
    const kenyanText = normalise(textOf(kenyan.buffer))
    expect(kenyanText).toContain('KRA PIN: P051234567X')
    expect(kenyanText).not.toContain('Converted at')
    expect(kenyanText).toContain('KES One Thousand Only')
  })
})
