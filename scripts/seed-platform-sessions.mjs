// Seeds active sessions and device records so the superadmin "Users & devices"
// screen and the Revenue screen's session/device counters show realistic data.
//
// The Revenue screen counts sessions with expiresAt > now, grouped by
// deviceType, so seeded sessions must be live (not expired).
//
// Idempotent: sessions use deterministic ids, so re-running refreshes them
// instead of creating duplicates. Run with --clean to remove them.
import { PrismaClient } from '@prisma/client'
import { createHash } from 'node:crypto'

const prisma = new PrismaClient()
const CLEAN = process.argv.includes('--clean')

const day = (n) => new Date(Date.now() - n * 24 * 60 * 60 * 1000)

const sessions = [
  { subdomain: 'seed-test-lakeside-academy', deviceType: 'DESKTOP', deviceLabel: 'Chrome on Windows', ipAddress: '197.232.94.18', daysAgo: 3 },
  { subdomain: 'seed-test-lakeside-academy', deviceType: 'MOBILE', deviceLabel: 'Safari on iPhone', ipAddress: '197.232.94.21', daysAgo: 1 },
  { subdomain: 'seed-test-vertex-clinics', deviceType: 'DESKTOP', deviceLabel: 'Edge on Windows', ipAddress: '102.135.11.72', daysAgo: 6 },
  { subdomain: 'seed-test-vertex-clinics', deviceType: 'MOBILE', deviceLabel: 'Chrome on Android', ipAddress: '102.135.11.90', daysAgo: 2 },
  { subdomain: 'seed-test-office-hub', deviceType: 'DESKTOP', deviceLabel: 'Firefox on Ubuntu', ipAddress: '41.223.14.7', daysAgo: 9 },
  { subdomain: 'seed-test-classroom-co', deviceType: 'MOBILE', deviceLabel: 'Chrome on Android', ipAddress: '197.232.100.33', daysAgo: 4 },
  { subdomain: 'seed-ogopakuntaka-workspace', deviceType: 'DESKTOP', deviceLabel: 'Chrome on macOS', ipAddress: '102.135.44.5', daysAgo: 1 },
  { subdomain: 'seed-ogopakuntaka-workspace', deviceType: 'MOBILE', deviceLabel: 'Safari on iPad', ipAddress: '102.135.44.61', daysAgo: 5 },
]

async function main() {
  if (CLEAN) {
    const removed = await prisma.session.deleteMany({ where: { id: { startsWith: 'seed-session-' } } })
    console.log(`Removed ${removed.count} seeded sessions.`)
    return
  }

  console.log('Seeding sessions and devices...\n')
  let created = 0

  for (const spec of sessions) {
    const org = await prisma.organisation.findFirst({
      where: { subdomain: spec.subdomain },
      select: { id: true, name: true, ownerId: true },
    })
    if (!org) {
      console.log(`  SKIPPED ${spec.subdomain}: workspace not found`)
      continue
    }

    const id = `seed-session-${spec.subdomain}-${spec.deviceType.toLowerCase()}`
    // A token that is unique but not usable for authentication: the seeder
    // only needs the row to exist for the counters.
    const token = createHash('sha256').update(`seed-session:${id}`).digest('hex')
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)

    await prisma.session.upsert({
      where: { id },
      update: {
        deviceType: spec.deviceType,
        deviceLabel: spec.deviceLabel,
        ipAddress: spec.ipAddress,
        lastSeenAt: day(spec.daysAgo),
        expiresAt,
      },
      create: {
        id,
        userId: org.ownerId,
        token,
        deviceType: spec.deviceType,
        deviceLabel: spec.deviceLabel,
        ipAddress: spec.ipAddress,
        lastSeenAt: day(spec.daysAgo),
        createdAt: day(spec.daysAgo),
        expiresAt,
        mfaVerifiedAt: day(spec.daysAgo),
      },
    })
    created++
    console.log(`  ${spec.deviceType.padEnd(8)} ${spec.deviceLabel.padEnd(22)} ${org.name}`)
  }

  const now = new Date()
  const devices = await prisma.session.groupBy({
    by: ['deviceType'],
    where: { expiresAt: { gt: now } },
    _count: { _all: true },
  })
  const activeUsers = await prisma.session.groupBy({ by: ['userId'], where: { expiresAt: { gt: now } }, _count: { _all: true } })

  console.log(`\n${created} sessions seeded`)
  console.log(`  live devices: ${devices.map((d) => `${d.deviceType}=${d._count._all}`).join(', ')}`)
  console.log(`  active users: ${activeUsers.length}`)

  // Delivery incidents feed the "Issues to review" panel on the Revenue screen
  // and the operations table in Platform settings.
  const incidentQuotes = await prisma.quote.findMany({
    take: 3,
    select: { id: true, documentNumber: true, customer: { select: { email: true, name: true } } },
    orderBy: { createdAt: 'desc' },
  })
  const incidentStates = [
    { status: 'FAILED', errorMessage: 'SMTP provider rejected the recipient address: mailbox does not exist.' },
    { status: 'BOUNCED', errorMessage: 'The recipient address bounced after delivery was attempted.' },
    { status: 'FAILED', errorMessage: 'The message could not be sent because the sending domain was rejected.' },
  ]
  let incidents = 0
  for (const [index, quote] of incidentQuotes.entries()) {
    const state = incidentStates[index % incidentStates.length]
    const id = `seed-delivery-${quote.id}`
    await prisma.quoteDelivery.upsert({
      where: { id },
      update: { status: state.status, errorMessage: state.errorMessage },
      create: {
        id,
        quoteId: quote.id,
        recipientEmail: quote.customer.email ?? 'recipient@example.test',
        recipientName: quote.customer.name,
        status: state.status,
        errorMessage: state.errorMessage,
        createdAt: day(index + 1),
      },
    })
    incidents++
  }
  console.log(`  delivery incidents: ${incidents}`)
}

main()
  .catch((error) => {
    console.error('Seed failed:', error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
