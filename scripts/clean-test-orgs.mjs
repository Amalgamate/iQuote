// Removes every [TEST]-tagged organisation and everything that belongs to it.
//
// The [TEST] records come from several seed scripts that were run separately:
//   seed-bookshop-test-data.mjs      → seed-test-* (bookshops)
//   seed-marketplace-test-data.mjs   → seed-test-* (suppliers + buyers)
//   seed-marketplace-flow.mjs         → RFQ/quote flows between the above
//   seed-platform-activity.mjs        → activity + session rows
//   seed-platform-sessions.mjs        → session rows
// Each of those scripts has its own --clean flag, but each one only knows about
// the orgs it created and each one skips an organisation it cannot delete. Run
// one after another they leave orphans behind, so this script sweeps them all
// in a single pass.
//
// SAFETY — what is never touched:
//   * The "iQuote Guest Buyers" system organisation. It is not seed data: the
//     API creates it on demand (GUEST_BUYER_EMAIL in api/src/index.ts) to own
//     every guest-sourced RFQ. It holds real customer leads, so it is excluded
//     explicitly and never matched by the patterns below.
//   * Any organisation whose subdomain does not start with "seed-test-" and
//     whose name does not start with "[TEST]". Note the deliberately narrow
//     prefix: "seed-demo-*" organisations are tagged [DEMO], not [TEST], and
//     are a separate set of records that this script leaves alone.
//
// Usage:
//   node --env-file=api/.env scripts/clean-test-orgs.mjs
//   node --env-file=api/.env scripts/clean-test-orgs.mjs --dry-run

import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolve, dirname } from 'node:path'

const __dirname = dirname(fileURLToPath(import.meta.url))
const require = createRequire(pathToFileURL(resolve(__dirname, '../api/node_modules/@prisma/client/package.json')).href)
const { PrismaClient } = await import(pathToFileURL(resolve(__dirname, '../api/node_modules/@prisma/client/default.js')).href)

const prisma = new PrismaClient()
const DRY_RUN = process.argv.includes('--dry-run')

const SEED_TAG = '[TEST]'
const SEED_SUBDOMAIN_PREFIX = 'seed-test-'
const SEED_EMAIL_DOMAINS = ['seed.iquote.test', 'test.iquote.bookshop']

/**
 * The guest-buyer workspace owns real customer RFQs. Its organisation row has a
 * NULL email (only the owning User carries the address), so it is matched by
 * owner email rather than by org email — and it must never be swept.
 */
async function guestBuyerOrganisationIds() {
  const guestUsers = await prisma.user.findMany({
    where: { email: 'guest-buyer@iquote.internal' },
    select: { id: true },
  })
  const guestUserIds = guestUsers.map((u) => u.id)
  if (!guestUserIds.length) return []
  const orgs = await prisma.organisation.findMany({
    where: { ownerId: { in: guestUserIds } },
    select: { id: true },
  })
  return orgs.map((o) => o.id)
}

async function main() {
  const protectedIds = await guestBuyerOrganisationIds()

  const orgs = await prisma.organisation.findMany({
    where: {
      OR: [{ name: { startsWith: SEED_TAG } }, { subdomain: { startsWith: SEED_SUBDOMAIN_PREFIX } }],
    },
    select: { id: true, name: true, subdomain: true, ownerId: true, email: true },
  })

  const targets = orgs.filter((o) => !protectedIds.includes(o.id))
  const skipped = orgs.filter((o) => protectedIds.includes(o.id))

  console.log(`Found ${orgs.length} [TEST]/seed- organisation(s); ${targets.length} to remove.`)
  if (skipped.length) {
    console.log(`  PROTECTED (guest-buyer system workspace): ${skipped.map((o) => o.name).join(', ')}`)
  }

  const ownerIds = [...new Set(targets.map((o) => o.ownerId).filter(Boolean))]
  const orgIds = targets.map((o) => o.id)

  // Seeded placeholder accounts. A real person's account is never removed —
  // only accounts whose email sits on one of the reserved .test domains.
  const seedUsers = ownerIds.length
    ? await prisma.user.findMany({
        where: {
          id: { in: ownerIds },
          OR: SEED_EMAIL_DOMAINS.map((d) => ({ email: { endsWith: `@${d}` } })),
        },
        select: { id: true, email: true },
      })
    : []
  const seedUserIds = seedUsers.map((u) => u.id)

  // Some seeded accounts are left orphaned: their organisation was removed by
  // an earlier per-script --clean run, but the placeholder user survived. They
  // are matched by the reserved .test email domain and are safe to remove once
  // we have confirmed they own nothing and belong to no organisation.
  const orphanedSeedUsers = await prisma.user.findMany({
    where: {
      OR: SEED_EMAIL_DOMAINS.map((d) => ({ email: { endsWith: `@${d}` } })),
      id: { notIn: seedUserIds },
    },
    select: { id: true, email: true },
  })
  const removableOrphans = []
  for (const user of orphanedSeedUsers) {
    const owned = await prisma.organisation.count({ where: { ownerId: user.id } })
    const memberOf = await prisma.organisationMembership.count({ where: { userId: user.id } })
    const activeOrg = await prisma.user.count({ where: { id: user.id, activeOrganisationId: { not: null } } })
    if (owned || memberOf || activeOrg) {
      console.log(`  KEEPING orphaned seed user ${user.email} (owns ${owned} org(s), ${memberOf} membership(s), active org: ${activeOrg > 0})`)
      continue
    }
    removableOrphans.push(user)
  }

  if (DRY_RUN) {
    console.log('\n--- DRY RUN, nothing deleted ---')
    for (const org of targets) {
      console.log(`  would remove: ${org.name ?? org.subdomain} (${org.subdomain})`)
    }
    console.log(`  would remove ${seedUsers.length} seeded user account(s): ${seedUsers.map((u) => u.email).join(', ') || 'none'}`)
    console.log(`  would remove ${removableOrphans.length} orphaned seed user(s): ${removableOrphans.map((u) => u.email).join(', ') || 'none'}`)
    await prisma.$disconnect()
    return
  }

  const rfqs = orgIds.length
    ? await prisma.rFQ.count({ where: { organisationId: { in: orgIds } } })
    : 0
  const quotes = orgIds.length
    ? await prisma.quote.count({ where: { organisationId: { in: orgIds } } })
    : 0
  const items = orgIds.length
    ? await prisma.serviceItem.count({ where: { organisationId: { in: orgIds } } })
    : 0
  console.log(`\nWill delete: ${orgIds.length} orgs, ${rfqs} RFQs, ${quotes} quotes, ${items} service items, ${seedUsers.length} seeded users, ${removableOrphans.length} orphaned seed user(s).`)

  for (const org of targets) {
    // Null the workspace link first — the user's activeOrganisationId is a
    // nullable pointer, not a cascade.
    await prisma.user.updateMany({
      where: { activeOrganisationId: org.id },
      data: { activeOrganisationId: null },
    })
    await prisma.user.updateMany({
      where: { id: org.ownerId },
      data: { activeOrganisationId: null },
    })

    // Delete the rows that the seeded org owns. Everything else cascades from
    // the organisation delete (or is SetNull / nullable).
    await prisma.rFQ.deleteMany({ where: { organisationId: org.id } })
    await prisma.quote.deleteMany({ where: { organisationId: org.id } })
    await prisma.marketplaceProfile.deleteMany({ where: { organisationId: org.id } })
    await prisma.serviceItem.deleteMany({ where: { organisationId: org.id } })
    await prisma.organisationMembership.deleteMany({ where: { organisationId: org.id } })
    await prisma.subscription.deleteMany({ where: { organisationId: org.id } })

    try {
      await prisma.organisation.delete({ where: { id: org.id } })
      console.log(`  removed ${org.name ?? org.subdomain}`)
    } catch (err) {
      console.log(`  SKIPPED ${org.name ?? org.subdomain}: still referenced (${err.code ?? err.message})`)
    }
  }

  // Sessions belonging to the seeded accounts.
  if (seedUserIds.length) {
    await prisma.session.deleteMany({ where: { userId: { in: seedUserIds } } })
  }

  // Finally the placeholder accounts themselves.
  for (const user of [...seedUsers, ...removableOrphans]) {
    try {
      await prisma.user.delete({ where: { id: user.id } })
      console.log(`  removed user ${user.email}`)
    } catch (err) {
      console.log(`  SKIPPED user ${user.email}: ${err.code ?? err.message}`)
    }
  }

  const remaining = await prisma.organisation.count({
    where: {
      OR: [{ name: { startsWith: SEED_TAG } }, { subdomain: { startsWith: SEED_SUBDOMAIN_PREFIX } }],
    },
  })
  const remainingUsers = await prisma.user.count({
    where: { OR: SEED_EMAIL_DOMAINS.map((d) => ({ email: { endsWith: `@${d}` } })) },
  })
  console.log(`\nDone. ${remaining} [TEST]/seed- organisation(s) and ${remainingUsers} seeded user(s) remaining.`)
  await prisma.$disconnect()
}

main().catch(async (err) => {
  console.error(err)
  await prisma.$disconnect()
  process.exit(1)
})
