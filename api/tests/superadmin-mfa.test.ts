import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { describe, beforeAll, afterAll, it, expect } from 'vitest'
import request from 'supertest'
import { app, prisma } from '../src/index.js'

const TEST_DB = Boolean(process.env.DATABASE_URL)

async function createSessionCookie(userId: string, mfaVerifiedAt?: Date): Promise<string> {
  const token = randomBytes(32).toString('hex')
  await prisma.session.create({
    data: {
      userId,
      token: createHash('sha256').update(token).digest('hex'),
      expiresAt: new Date(Date.now() + 7 * 86400000),
      mfaVerifiedAt,
    },
  })
  return `iquote_session=${token}`
}

describe('Superadmin MFA-less session', { skip: !TEST_DB && 'No DATABASE_URL — skipping tests that need PostgreSQL' }, () => {
  const testId = randomUUID()
  const userIds: string[] = []
  let adminId!: string
  let adminCookie!: string
  let mfaAdminId!: string
  let mfaAdminCookie!: string

  beforeAll(async () => {
    const admin = await prisma.user.create({
      data: {
        name: 'No-MFA Admin',
        email: `test-no-mfa-admin-${testId}@example.test`,
        passwordHash: 'unused-test-hash',
        emailVerifiedAt: new Date(),
        role: 'SUPERADMIN',
        mfaEnabled: false,
      },
    })
    adminId = admin.id
    userIds.push(admin.id)
    adminCookie = await createSessionCookie(admin.id)

    const mfaAdmin = await prisma.user.create({
      data: {
        name: 'MFA Admin',
        email: `test-mfa-admin-${testId}@example.test`,
        passwordHash: 'unused-test-hash',
        emailVerifiedAt: new Date(),
        role: 'SUPERADMIN',
        mfaEnabled: true,
        mfaEnabledAt: new Date(Date.now() - 60_000),
      },
    })
    mfaAdminId = mfaAdmin.id
    userIds.push(mfaAdmin.id)
    mfaAdminCookie = await createSessionCookie(mfaAdmin.id)
  })

  afterAll(async () => {
    await prisma.session.deleteMany({ where: { userId: { in: [adminId, mfaAdminId] } } })
    await prisma.user.deleteMany({ where: { id: { in: userIds } } })
  })

  it('treats a superadmin with MFA disabled as fully signed in', async () => {
    const res = await request(app).get('/api/auth/me').set('Cookie', adminCookie).expect(200)
    expect(res.body.user?.role).toBe('SUPERADMIN')
    expect(res.body.mfaRequired).toBeUndefined()
    expect(res.body.mfaSetupRequired).toBeUndefined()
  })

  it('still requires MFA for a superadmin with MFA enabled', async () => {
    const res = await request(app).get('/api/auth/me').set('Cookie', mfaAdminCookie).expect(200)
    expect(res.body.mfaRequired).toBe(true)
    expect(res.body.mfaSetupRequired).toBe(false)
  })

  it('allows superadmin routes for an MFA-less superadmin session', async () => {
    await request(app).get('/api/superadmin/act-as').set('Cookie', adminCookie).expect(200)
  })

  it('blocks superadmin routes for an MFA-enabled session that has not verified', async () => {
    const res = await request(app).get('/api/superadmin/act-as').set('Cookie', mfaAdminCookie).expect(403)
    expect(res.body.code).toBe('MFA_REQUIRED')
  })
})
