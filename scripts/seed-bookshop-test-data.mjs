// Seeds 5 verified bookshop suppliers with the Grade 7 sample booklist.
// Each shop stocks the same three titles at different prices so verified
// supplier RFQ/proposal flows can be tested against a realistic booklist.
//
// Sample list:
//   1. Oxford Kiswahili Kitukuzwe x 40
//   2. Longhorn Mathematics Learner x 120
//   3. KLB Secondary Physics x 35
//
// Idempotent: re-running updates existing records.
// Remove all seeded bookshops: node --env-file=api/.env scripts/seed-bookshop-test-data.mjs --clean
//
// Usage:
//   node --env-file=api/.env scripts/seed-bookshop-test-data.mjs
//   node --env-file=api/.env scripts/seed-bookshop-test-data.mjs --clean

import { createRequire } from 'node:module'
import { randomBytes, scryptSync } from 'node:crypto'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolve, dirname } from 'node:path'

const __dirname = dirname(fileURLToPath(import.meta.url))
const require = createRequire(pathToFileURL(resolve(__dirname, '../api/node_modules/@prisma/client/package.json')).href)
const { PrismaClient } = await import(pathToFileURL(resolve(__dirname, '../api/node_modules/@prisma/client/default.js')).href)

const prisma = new PrismaClient()
const CLEAN = process.argv.includes('--clean')
const SEED_TAG = '[TEST]'
const SEED_EMAIL_DOMAIN = 'test.iquote.bookshop'

function seedPasswordHash() {
  const salt = randomBytes(16).toString('hex')
  return `scrypt$${salt}$${scryptSync(randomBytes(24).toString('hex'), salt, 64).toString('hex')}`
}

// The three titles from the Grade 7 sample booklist.
// Each bookshop gets a different price for every title.
const SAMPLE_BOOKS = [
  {
    name: 'Oxford Kiswahili Kitukuzwe',
    category: 'Textbooks',
    subcategory: 'Kiswahili',
    kind: 'PRODUCT',
    unit: 'book',
    publisher: 'Oxford',
    gradeLevel: 'Grade 7',
    stockQty: 40,
    prices: [520, 550, 495, 575, 510],
  },
  {
    name: 'Longhorn Mathematics Learner',
    category: 'Textbooks',
    subcategory: 'Mathematics',
    kind: 'PRODUCT',
    unit: 'book',
    publisher: 'Longhorn',
    gradeLevel: 'Grade 7',
    stockQty: 120,
    prices: [480, 510, 465, 525, 490],
  },
  {
    name: 'KLB Secondary Physics',
    category: 'Textbooks',
    subcategory: 'Physics',
    kind: 'PRODUCT',
    unit: 'book',
    publisher: 'KLB',
    gradeLevel: 'Grade 7',
    stockQty: 35,
    prices: [450, 470, 430, 490, 455],
  },
]

const bookshops = [
  {
    subdomain: 'seed-test-mombasa-road-books',
    name: `${SEED_TAG} Mombasa Road Books`,
    businessType: 'Bookshop / Stationery',
    email: 'orders@mombasaroadbooks.test',
    phone: '+254711000101',
    country: 'Kenya',
    coverageAreas: ['Nairobi', 'Mombasa Road', 'Athi River'],
    capacityPerMonth: 6000,
    priceIndex: 0,
  },
  {
    subdomain: 'seed-test-academy-books',
    name: `${SEED_TAG} Academy Books & Stationery`,
    businessType: 'Bookshop / Stationery',
    email: 'sales@academybooks.test',
    phone: '+254711000102',
    country: 'Kenya',
    coverageAreas: ['Nairobi', 'Kiambu', 'Thika'],
    capacityPerMonth: 8000,
    priceIndex: 1,
  },
  {
    subdomain: 'seed-test-textbook-hub',
    name: `${SEED_TAG} Textbook Hub`,
    businessType: 'Bookshop / Stationery',
    email: 'info@textbookhub.test',
    phone: '+254711000103',
    country: 'Kenya',
    coverageAreas: ['Nairobi', 'Machakos', 'Kajiado'],
    capacityPerMonth: 10000,
    priceIndex: 2,
  },
  {
    subdomain: 'seed-test-school-supplies-kenya',
    name: `${SEED_TAG} School Supplies Kenya`,
    businessType: 'Bookshop / Stationery',
    email: 'quotes@schoolsupplieskenya.test',
    phone: '+254711000104',
    country: 'Kenya',
    coverageAreas: ['Nairobi', 'Nakuru', 'Kisumu'],
    capacityPerMonth: 12000,
    priceIndex: 3,
  },
  {
    subdomain: 'seed-test-premier-bookshop',
    name: `${SEED_TAG} Premier Bookshop`,
    businessType: 'Bookshop / Stationery',
    email: 'shop@premierbookshop.test',
    phone: '+254711000105',
    country: 'Kenya',
    coverageAreas: ['Nairobi', 'Mombasa', 'Kilifi'],
    capacityPerMonth: 9000,
    priceIndex: 4,
  },
]

async function ownerFor(entry) {
  const email = `${entry.subdomain}@${SEED_EMAIL_DOMAIN}`
  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } })
  if (existing) return existing.id
  const created = await prisma.user.create({
    data: {
      name: entry.name.replace(SEED_TAG, '').trim(),
      email,
      passwordHash: seedPasswordHash(),
      teamRole: 'OWNER',
      emailVerifiedAt: new Date(),
    },
    select: { id: true },
  })
  return created.id
}

async function upsertBookshop(entry) {
  const ownerId = await ownerFor(entry)
  const displayName = entry.name.replace(SEED_TAG, '').trim()

  const org = await prisma.organisation.upsert({
    where: { subdomain: entry.subdomain },
    update: {
      name: entry.name,
      businessType: entry.businessType,
      email: entry.email,
      phone: entry.phone,
      country: entry.country,
    },
    create: {
      subdomain: entry.subdomain,
      name: entry.name,
      businessType: entry.businessType,
      email: entry.email,
      phone: entry.phone,
      country: entry.country,
      currency: 'KES',
      quotePrefix: 'QT',
      defaultTaxRate: 16,
      ownerId,
    },
  })

  const now = new Date()
  const profileData = {
    role: 'SUPPLIER',
    verificationStatus: 'VERIFIED',
    displayName,
    description: `Verified bookshop supplying school textbooks, stationery and educational materials. ${displayName} carries the Mombasa Road Academy Grade 7 booklist and delivers to ${entry.coverageAreas.slice(0, 2).join(' and ')}.`,
    serviceCategories: ['Bookshop / Stationery'],
    coverageAreas: entry.coverageAreas,
    contactEmail: entry.email,
    contactPhone: entry.phone,
    capacityPerMonth: entry.capacityPerMonth,
    pilotCohort: true,
    rfqEmailOptIn: true,
    rfqWhatsAppOptIn: true,
    verifiedAt: now,
    verifiedBy: 'seed-script',
  }

  await prisma.marketplaceProfile.upsert({
    where: { organisationId: org.id },
    update: profileData,
    create: { organisationId: org.id, ...profileData },
  })

  const trialEndsAt = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000)
  await prisma.subscription.upsert({
    where: { organisationId: org.id },
    update: {},
    create: { organisationId: org.id, plan: 'GROWTH', status: 'ACTIVE', trialEndsAt, simulated: true },
  })

  await prisma.user.update({ where: { id: ownerId }, data: { activeOrganisationId: org.id } })
  await prisma.organisationMembership.upsert({
    where: { userId_organisationId: { userId: ownerId, organisationId: org.id } },
    update: { role: 'OWNER' },
    create: { userId: ownerId, organisationId: org.id, role: 'OWNER', invitedBy: 'seed-script' },
  })

  // Seed the three sample-list titles at this shop's price point.
  const priceIndex = entry.priceIndex
  const items = SAMPLE_BOOKS.map((book) => ({
    organisationId: org.id,
    name: book.name,
    category: book.category,
    subcategory: book.subcategory,
    kind: book.kind,
    unit: book.unit,
    defaultPrice: book.prices[priceIndex],
    publisher: book.publisher,
    gradeLevel: book.gradeLevel,
    trackStock: true,
    stockQty: book.stockQty,
    active: true,
    isStarter: false,
  }))

  await prisma.serviceItem.deleteMany({ where: { organisationId: org.id, isStarter: false } })
  await prisma.serviceItem.createMany({ data: items, skipDuplicates: true })

  const priceSummary = items.map((i) => `${i.name}: KES ${i.defaultPrice}`).join(', ')
  console.log(`  ✓ VERIFIED  BOOKSHOP  ${displayName} — ${priceSummary}`)
  return org
}

async function clean() {
  const orgs = await prisma.organisation.findMany({
    where: { subdomain: { startsWith: 'seed-test-' }, businessType: 'Bookshop / Stationery' },
    select: { id: true, name: true, subdomain: true, ownerId: true },
  })
  console.log(`Found ${orgs.length} seeded bookshop organisation(s) to remove.`)
  for (const org of orgs) {
    await prisma.user.updateMany({ where: { activeOrganisationId: org.id }, data: { activeOrganisationId: null } })
    await prisma.marketplaceProfile.deleteMany({ where: { organisationId: org.id } })
    await prisma.serviceItem.deleteMany({ where: { organisationId: org.id } })
    await prisma.organisationMembership.deleteMany({ where: { organisationId: org.id } })
    try {
      await prisma.organisation.delete({ where: { id: org.id } })
      const owner = await prisma.user.findUnique({ where: { id: org.ownerId }, select: { email: true } })
      if (owner?.email.endsWith(`@${SEED_EMAIL_DOMAIN}`)) {
        await prisma.user.delete({ where: { id: org.ownerId } }).catch(() => {})
      }
      console.log(`  removed ${org.name ?? org.subdomain}`)
    } catch (err) {
      console.log(`  SKIPPED ${org.name ?? org.subdomain}: ${err.code ?? err.message}`)
    }
  }
  await prisma.$disconnect()
}

async function main() {
  if (CLEAN) return clean()

  console.log('Seeding verified bookshop test data...\n')
  let count = 0
  for (const entry of bookshops) {
    try {
      await upsertBookshop(entry)
      count++
    } catch (err) {
      console.error(`  ✗ FAILED  ${entry.name}: ${err.message}`)
    }
  }

  console.log(`\nDone. ${count}/${bookshops.length} verified bookshops seeded.`)
  console.log('Each bookshop carries the 3 sample-list titles at a different price point.')
  console.log('\nTo remove: node --env-file=api/.env scripts/seed-bookshop-test-data.mjs --clean')
  await prisma.$disconnect()
}

main().catch(async (err) => {
  console.error(err)
  await prisma.$disconnect()
  process.exit(1)
})
