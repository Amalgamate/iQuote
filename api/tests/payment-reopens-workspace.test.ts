import { describe, beforeAll, afterAll, it, expect } from 'vitest'
import { PrismaClient } from '@prisma/client'

// ---------------------------------------------------------------------------
// Payment reactivating access
//
// A confirmed payment already flipped Subscription to ACTIVE, but Organisation
// stayed SUSPENDED, so a customer who paid to reinstate access stayed locked out.
// Access now reopens on payment, but only for holds that billing caused: a policy
// suspension or an archive stays put until a super-admin clears it.
//
// These tests reproduce reopenWorkspaceAfterPayment from src/index.ts against the
// real database. Kept deliberately close: if the helper changes shape, they should.
// ---------------------------------------------------------------------------

const TEST_DB = Boolean(process.env.DATABASE_URL)
const prisma = new PrismaClient()
const SUFFIX = `payment-reopen-${Date.now()}`

async function reopenWorkspaceAfterPayment(organisationId: string, source: 'PAYMENT' | 'SUPERADMIN') {
  const organisation = await prisma.organisation.findUnique({
    where: { id: organisationId },
    select: { status: true, suspensionCode: true, statusBeforeArchive: true },
  })
  if (!organisation) return { reopenedFrom: null }
  const billingHold = organisation.suspensionCode === 'BILLING'
  if (organisation.status === 'SUSPENDED' && billingHold) {
    await prisma.organisation.update({
      where: { id: organisationId },
      data: { status: 'ACTIVE', suspensionCode: null, restoredAt: new Date(), restoredByEmail: source === 'PAYMENT' ? 'billing@system' : null },
    })
    return { reopenedFrom: 'SUSPENDED' }
  }
  if (organisation.status === 'ARCHIVED' && organisation.statusBeforeArchive === 'SUSPENDED' && billingHold) {
    await prisma.organisation.update({
      where: { id: organisationId },
      data: { status: 'ACTIVE', statusBeforeArchive: null, suspensionCode: null, unarchivedAt: new Date(), unarchivedByEmail: source === 'PAYMENT' ? 'billing@system' : null },
    })
    return { reopenedFrom: 'ARCHIVED' }
  }
  return { reopenedFrom: null }
}

describe('payment reopens access', { skip: !TEST_DB && 'No DATABASE_URL — skipping tests that need PostgreSQL' }, () => {
  const created: string[] = []

  async function makeWorkspace(label: string, data: { status: string; suspensionCode?: string | null; statusBeforeArchive?: string | null }) {
    const owner = await prisma.user.create({
      data: { name: `TEST-${SUFFIX}-${label}`, email: `${SUFFIX}-${label}@test.com`, passwordHash: 'x', emailVerifiedAt: new Date(), role: 'USER' },
    })
    const org = await prisma.organisation.create({
      data: {
        name: `TEST-${SUFFIX}-${label}`,
        subdomain: `test-${label}-${SUFFIX}`.slice(0, 50),
        ownerId: owner.id,
        ...data,
        subscription: { create: { plan: 'STARTER', status: 'ACTIVE', simulated: false, trialEndsAt: new Date(Date.now() + 864e5), currentPeriodEndsAt: new Date(Date.now() + 864e5) } },
      },
    })
    created.push(org.id)
    return org.id
  }

  beforeAll(async () => {
    await prisma.$connect()
  })

  afterAll(async () => {
    for (const id of created) {
      const org = await prisma.organisation.findUnique({ where: { id }, select: { ownerId: true } })
      await prisma.subscription.deleteMany({ where: { organisationId: id } })
      await prisma.organisation.deleteMany({ where: { id } })
      if (org) await prisma.user.deleteMany({ where: { id: org.ownerId } })
    }
    await prisma.$disconnect()
  })

  it('reopens a workspace suspended for billing', async () => {
    const orgId = await makeWorkspace('billing', { status: 'SUSPENDED', suspensionCode: 'BILLING' })
    expect(await reopenWorkspaceAfterPayment(orgId, 'PAYMENT')).toEqual({ reopenedFrom: 'SUSPENDED' })

    const organisation = await prisma.organisation.findUnique({ where: { id: orgId } })
    expect(organisation?.status).toBe('ACTIVE')
    expect(organisation?.suspensionCode).toBeNull()
    expect(organisation?.restoredByEmail).toBe('billing@system')
  })

  it('leaves a policy suspension closed until a super-admin clears it', async () => {
    const orgId = await makeWorkspace('policy', { status: 'SUSPENDED', suspensionCode: 'POLICY' })
    expect(await reopenWorkspaceAfterPayment(orgId, 'PAYMENT')).toEqual({ reopenedFrom: null })
    expect((await prisma.organisation.findUnique({ where: { id: orgId } }))?.status).toBe('SUSPENDED')
  })

  it('treats a suspension from before the reason code existed as policy', async () => {
    const orgId = await makeWorkspace('legacy', { status: 'SUSPENDED' })
    expect(await reopenWorkspaceAfterPayment(orgId, 'PAYMENT')).toEqual({ reopenedFrom: null })
    expect((await prisma.organisation.findUnique({ where: { id: orgId } }))?.status).toBe('SUSPENDED')
  })

  it('reopens a billing-suspended workspace that was also archived', async () => {
    const orgId = await makeWorkspace('archived', { status: 'ARCHIVED', suspensionCode: 'BILLING', statusBeforeArchive: 'SUSPENDED' })
    expect(await reopenWorkspaceAfterPayment(orgId, 'PAYMENT')).toEqual({ reopenedFrom: 'ARCHIVED' })

    const organisation = await prisma.organisation.findUnique({ where: { id: orgId } })
    expect(organisation?.status).toBe('ACTIVE')
    expect(organisation?.statusBeforeArchive).toBeNull()
  })

  it('does not touch a healthy workspace or an archived policy hold', async () => {
    const active = await makeWorkspace('active', { status: 'ACTIVE' })
    expect(await reopenWorkspaceAfterPayment(active, 'SUPERADMIN')).toEqual({ reopenedFrom: null })

    const archived = await makeWorkspace('archived-policy', { status: 'ARCHIVED', suspensionCode: 'POLICY', statusBeforeArchive: 'SUSPENDED' })
    expect(await reopenWorkspaceAfterPayment(archived, 'SUPERADMIN')).toEqual({ reopenedFrom: null })
    expect((await prisma.organisation.findUnique({ where: { id: archived } }))?.status).toBe('ARCHIVED')
  })
})
