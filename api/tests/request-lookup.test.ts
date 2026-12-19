import { createHmac, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import { app, prisma } from '../src/index.js'

/**
 * "My requests" phone lookup: a customer who sent a booklist / scope request
 * proves the number with a WhatsApp one-time code and then sees only the
 * requests that number sent. No account, no cookie — the token is the proof.
 */

const TEST_DB = Boolean(process.env.DATABASE_URL)
const appSecret = process.env.JWT_SECRET ?? 'dev-secret-change-me'
const digest = (value: string) => createHmac('sha256', appSecret).update(value).digest('hex')

describe('request lookup by phone (API endpoints)', { skip: !TEST_DB && 'No DATABASE_URL — skipping tests that need PostgreSQL' }, () => {
  const testId = randomUUID()
  const userIds: string[] = []
  const orgIds: string[] = []
  const enquiryIds: string[] = []
  const lookupPhones: string[] = []
  let businessName = ''
  let ownBooklistRef = ''
  let ownScopeRef = ''
  let otherRef = ''
  // Kenyan mobile shapes (74xx / 75xx are valid Safaricom ranges), unique per run
  // so local data never collides.
  const suffix = String(Math.floor(Math.random() * 900000) + 1000000)
  // Valid Kenyan 07-5x numbers built from the same random suffix; the
  // international form is the local form with the trunk 0 replaced by 254.
  // Sliced explicitly: 1 + 5 + 1 digits, so the pair is always 10 / 12 digits.
  const body = `75${suffix.slice(0, 1)}${suffix.slice(1, 6)}${suffix.slice(6, 7)}`
  const testLocal = `0${body}`
  const testDigits = `254${body}`
  const phoneBody = `74${suffix.slice(0, 1)}${suffix.slice(1, 6)}${suffix.slice(6, 7)}`
  const phoneLocal = `0${phoneBody}`
  const phoneDigits = `254${phoneBody}`
  const otherPhone = `076${suffix.slice(0, 1)}${suffix.slice(1, 6)}${suffix.slice(6, 7)}`

  beforeAll(async () => {
    const user = await prisma.user.create({
      data: {
        name: 'Test Request Lookup',
        email: `test-request-lookup-${testId}@example.test`,
        passwordHash: 'unused-request-lookup-test-hash',
        emailVerifiedAt: new Date(),
        role: 'USER',
      },
    })
    userIds.push(user.id)
    const organisation = await prisma.organisation.create({
      data: { name: `TEST-RequestLookup-${testId.slice(0, 8)}`, subdomain: `trl-${testId.slice(0, 12)}`, ownerId: user.id, businessType: 'Bookshop' },
    })
    orgIds.push(organisation.id)
    businessName = `Test Bookshop ${testId.slice(0, 8)}`
    await prisma.marketplaceProfile.create({
      data: { organisationId: organisation.id, role: 'SUPPLIER', verificationStatus: 'VERIFIED', displayName: businessName },
    })

    const booklist = await prisma.bookshopEnquiry.create({
      data: {
        bookshopOrgId: organisation.id,
        reference: `BQ-TRL-${testId.slice(0, 8)}`,
        parentName: 'Jane Kamau',
        phone: phoneLocal, // typed in local form, as the public form allows
        schoolName: 'Riverside Primary',
        grade: 'Grade 4',
        location: 'Westlands',
        status: 'REVIEWING',
      },
    })
    const scope = await prisma.scopeEnquiry.create({
      data: {
        organisationId: organisation.id,
        scope: 'plumbing',
        reference: `PL-TRL-${testId.slice(0, 8)}`,
        contactName: 'Jane Kamau',
        phone: `+${phoneDigits}`, // typed with the country code
        location: 'South B',
        detail: 'Burst pipe under the kitchen sink',
        status: 'QUOTED',
      },
    })
    const other = await prisma.scopeEnquiry.create({
      data: {
        organisationId: organisation.id,
        scope: 'plumbing',
        reference: `PL-TRX-${testId.slice(0, 8)}`,
        contactName: 'Someone Else',
        phone: otherPhone,
        location: 'Kilimani',
        detail: 'Blocked drain',
      },
    })
    ownBooklistRef = booklist.reference
    ownScopeRef = scope.reference
    otherRef = other.reference
    enquiryIds.push(booklist.id, scope.id, other.id)
  })

  afterAll(async () => {
    await prisma.bookshopEnquiry.deleteMany({ where: { id: { in: enquiryIds } } })
    await prisma.scopeEnquiry.deleteMany({ where: { id: { in: enquiryIds } } })
    await prisma.requestLookup.deleteMany({ where: { phone: { in: lookupPhones } } })
    await prisma.marketplaceProfile.deleteMany({ where: { organisationId: { in: orgIds } } })
    await prisma.organisation.deleteMany({ where: { id: { in: orgIds } } })
    await prisma.user.deleteMany({ where: { id: { in: userIds } } })
  })

  const seedCode = async (phone: string, code: string, overrides: { attempts?: number; expired?: boolean } = {}) => {
    if (!lookupPhones.includes(phone)) lookupPhones.push(phone)
    const data = {
      codeHash: digest(`request-lookup:${phone}:${code}`),
      expiresAt: new Date(Date.now() + (overrides.expired ? -60_000 : 10 * 60_000)),
      attempts: overrides.attempts ?? 0,
      lastSentAt: new Date(Date.now() - 5 * 60_000),
    }
    await prisma.requestLookup.upsert({ where: { phone }, update: { ...data, tokenHash: null, tokenExpiresAt: null }, create: { phone, ...data } })
  }

  it('refuses a phone number that is not a real number', async () => {
    const res = await request(app).post('/api/public/request-lookup/start').send({ phone: 'not a phone' })
    expect(res.status).toBe(400)
    expect(res.body.message).toMatch(/phone number/i)
  })

  it('requires a token before showing any requests', async () => {
    const missing = await request(app).get('/api/public/request-lookup/requests')
    expect(missing.status).toBe(401)
    const bogus = await request(app).get('/api/public/request-lookup/requests').set('Authorization', 'Bearer not-a-real-token')
    expect(bogus.status).toBe(401)
  })

  it('rejects a wrong code and counts the attempt', async () => {
    const phone = testDigits
    await seedCode(phone, '123456')
    const res = await request(app).post('/api/public/request-lookup/verify').send({ phone, code: '654321' })
    expect(res.status).toBe(400)
    expect(res.body.code).toBe('CODE_WRONG')
    expect(res.body.attemptsLeft).toBe(4)
    expect(res.body.token).toBeUndefined()
    const row = await prisma.requestLookup.findUnique({ where: { phone } })
    expect(row?.attempts).toBe(1)
  })

  it('locks the code after too many wrong guesses', async () => {
    const phone = testDigits
    await prisma.requestLookup.update({ where: { phone }, data: { attempts: 5 } })
    const res = await request(app).post('/api/public/request-lookup/verify').send({ phone, code: '123456' })
    expect(res.status).toBe(400)
    expect(res.body.code).toBe('CODE_EXPIRED')
  })

  it('rejects an expired code even when it is the right one', async () => {
    const phone = testDigits
    await seedCode(phone, '111222', { expired: true })
    const res = await request(app).post('/api/public/request-lookup/verify').send({ phone, code: '111222' })
    expect(res.status).toBe(400)
    expect(res.body.code).toBe('CODE_EXPIRED')
  })

  it('verifies the code and returns only that number\'s requests, however the phone was typed', async () => {
    // The rows were stored as "074 ..." (local form) and "+25474..." (country code);
    // the customer now verifies with the bare 12-digit number.
    await seedCode(phoneDigits, '246810')
    const verify = await request(app).post('/api/public/request-lookup/verify').send({ phone: phoneDigits, code: '246810' })
    expect(verify.status).toBe(200)
    expect(typeof verify.body.token).toBe('string')
    expect(verify.body.token.length).toBeGreaterThan(20)
    const refs = verify.body.requests.map((item: { reference: string }) => item.reference)
    expect(refs).toContain(ownBooklistRef)
    expect(refs).toContain(ownScopeRef)
    expect(refs).not.toContain(otherRef)
    const booklist = verify.body.requests.find((item: { reference: string }) => item.reference === ownBooklistRef)
    expect(booklist).toMatchObject({ kind: 'BOOKLIST', shopName: businessName, status: 'PREPARING', statusLabel: 'Being prepared' })
    expect(booklist.summary).toBe('Riverside Primary · Grade 4')
    const scope = verify.body.requests.find((item: { reference: string }) => item.reference === ownScopeRef)
    expect(scope).toMatchObject({ kind: 'SCOPE', status: 'QUOTED', statusLabel: 'Quote ready' })
    expect(scope.label).toBe('Plumbing request')

    // The code is single-use.
    const again = await request(app).post('/api/public/request-lookup/verify').send({ phone: `+${phoneDigits}`, code: '246810' })
    expect(again.status).toBe(400)

    // The token lists the same requests without the code.
    const list = await request(app).get('/api/public/request-lookup/requests').set('Authorization', `Bearer ${verify.body.token}`)
    expect(list.status).toBe(200)
    expect(list.body.requests.map((item: { reference: string }) => item.reference).sort()).toEqual([...refs].sort())

    // The token is stored hashed, never in clear text.
    const row = await prisma.requestLookup.findUnique({ where: { phone: phoneDigits } })
    expect(row?.tokenHash).not.toBe(verify.body.token)
    expect(row?.tokenHash).toBe(digest(`request-lookup-token:${verify.body.token}`))
  })

  it('rejects an expired token', async () => {
    const phone = testDigits
    await seedCode(phone, '135790')
    const verify = await request(app).post('/api/public/request-lookup/verify').send({ phone, code: '135790' })
    expect(verify.status).toBe(200)
    await prisma.requestLookup.update({ where: { phone }, data: { tokenExpiresAt: new Date(Date.now() - 1000) } })
    const list = await request(app).get('/api/public/request-lookup/requests').set('Authorization', `Bearer ${verify.body.token}`)
    expect(list.status).toBe(401)
  })

  it('applies a resend cooldown to the same number', async () => {
    const phone = testDigits
    await prisma.requestLookup.update({ where: { phone }, data: { lastSentAt: new Date() } })
    const res = await request(app).post('/api/public/request-lookup/start').send({ phone })
    expect(res.status).toBe(429)
    expect(res.body.retryAfterSeconds).toBeGreaterThan(0)
    expect(res.headers['retry-after']).toBeTruthy()
  })
})
