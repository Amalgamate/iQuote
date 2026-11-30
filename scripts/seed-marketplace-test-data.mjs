// Seeds test marketplace provider/buyer profiles plus a workspace for a user
// who signed up but never completed business setup. Idempotent: re-running
// updates the same seed records instead of creating duplicates.
//
// Every seeded org is tagged with SEED_TAG and a `seed-` subdomain so it can be
// found and removed later via: node seed-marketplace-test-data.mjs --clean
import { PrismaClient } from '@prisma/client'
import { randomBytes, scryptSync } from 'node:crypto'

const prisma = new PrismaClient()
const CLEAN = process.argv.includes('--clean')
const SEED_TAG = '[TEST]'
const SEED_EMAIL_DOMAIN = 'seed.iquote.test'

// A disabled placeholder hash. Seeded owners are normal USER rows; they simply
// cannot be logged into, which keeps them out of the way of real accounts.
function seedPasswordHash() {
  const salt = randomBytes(16).toString('hex')
  return `scrypt$${salt}$${scryptSync(randomBytes(24).toString('hex'), salt, 64).toString('hex')}`
}

const suppliers = [
  {
    subdomain: 'seed-test-office-hub',
    name: `${SEED_TAG} Nairobi Office Hub`,
    businessType: 'Office supplies',
    email: 'sales@nairobiofficehub.test',
    phone: '+254700100101',
    country: 'Kenya',
    profile: {
      role: 'SUPPLIER',
      verificationStatus: 'UNVERIFIED',
      displayName: 'Nairobi Office Hub',
      description:
        'Wholesale supplier of stationery, printer consumables and general office supplies. Same-day delivery within Nairobi, 2 to 3 working days upcountry.',
      serviceCategories: ['Stationery', 'Office supplies', 'Printer consumables'],
      coverageAreas: ['Nairobi', 'Kiambu', 'Machakos'],
      contactEmail: 'sales@nairobiofficehub.test',
      contactPhone: '+254700100101',
      website: 'https://nairobiofficehub.test',
      capacityPerMonth: 12000,
    },
  },
  {
    subdomain: 'seed-test-classroom-co',
    name: `${SEED_TAG} Classroom Co. Supplies`,
    businessType: 'Education supplies',
    email: 'orders@classroomco.test',
    phone: '+254700100102',
    country: 'Kenya',
    profile: {
      role: 'SUPPLIER',
      verificationStatus: 'VERIFIED',
      displayName: 'Classroom Co. Supplies',
      description:
        'Specialist in school furniture and learning materials. Works with private schools and colleges on termly supply contracts.',
      serviceCategories: ['Furniture', 'Learning materials', 'Education supplies'],
      coverageAreas: ['Nairobi', 'Nakuru', 'Kisumu'],
      contactEmail: 'orders@classroomco.test',
      contactPhone: '+254700100102',
      website: 'https://classroomco.test',
      capacityPerMonth: 8000,
      verified: true,
    },
  },
  {
    subdomain: 'seed-test-highland-paints',
    name: `${SEED_TAG} Highland Paints & Hardware`,
    businessType: 'Hardware and paints',
    email: 'quotes@highlandpaints.test',
    phone: '+254700100103',
    country: 'Kenya',
    profile: {
      role: 'SUPPLIER',
      verificationStatus: 'UNVERIFIED',
      displayName: 'Highland Paints & Hardware',
      description:
        'Paint, primers and general hardware for commercial and institutional projects. Bulk pricing available on request.',
      serviceCategories: ['Paints', 'Hardware', 'Building materials'],
      coverageAreas: ['Nairobi', 'Kajiado', "Murang'a"],
      contactEmail: 'quotes@highlandpaints.test',
      contactPhone: '+254700100103',
      capacityPerMonth: 5000,
    },
  },
  {
    subdomain: 'seed-test-pureflow-water',
    name: `${SEED_TAG} PureFlow Water Solutions`,
    businessType: 'Water solutions',
    email: 'info@pureflowwater.test',
    phone: '+254700100104',
    country: 'Kenya',
    profile: {
      role: 'BOTH',
      verificationStatus: 'REJECTED',
      displayName: 'PureFlow Water Solutions',
      description:
        'Water treatment and dispenser supplier. Also procures consumables from other suppliers for client installs.',
      serviceCategories: ['Water treatment', 'Plumbing', 'Equipment'],
      coverageAreas: ['Nairobi', 'Mombasa'],
      contactEmail: 'info@pureflowwater.test',
      contactPhone: '+254700100104',
      rejected: true,
      rejectionReason: 'Business registration certificate did not match the stated trading name. Requested resubmission.',
    },
  },
  {
    subdomain: 'seed-test-summit-logistics',
    name: `${SEED_TAG} Summit Logistics & Freight`,
    businessType: 'Logistics',
    email: 'dispatch@summitlogistics.test',
    phone: '+254700100105',
    country: 'Kenya',
    profile: {
      role: 'SUPPLIER',
      verificationStatus: 'SUSPENDED',
      displayName: 'Summit Logistics & Freight',
      description: 'Nationwide distribution and freight. Handles bulk deliveries for institutional buyers.',
      serviceCategories: ['Logistics', 'Freight', 'Distribution'],
      coverageAreas: ['Nationwide'],
      contactEmail: 'dispatch@summitlogistics.test',
      contactPhone: '+254700100105',
    },
  },
]

const buyers = [
  {
    subdomain: 'seed-test-lakeside-academy',
    name: `${SEED_TAG} Lakeside Academy`,
    businessType: 'Education',
    email: 'procurement@lakesideacademy.test',
    phone: '+254700200201',
    country: 'Kenya',
    profile: {
      role: 'BUYER',
      verificationStatus: 'VERIFIED',
      displayName: 'Lakeside Academy',
      description: 'Private primary and junior secondary school procuring supplies, furniture and services termly.',
      serviceCategories: ['Education'],
      coverageAreas: ['Nairobi'],
      contactEmail: 'procurement@lakesideacademy.test',
      contactPhone: '+254700200201',
      verified: true,
    },
  },
  {
    subdomain: 'seed-test-vertex-clinics',
    name: `${SEED_TAG} Vertex Clinics Group`,
    businessType: 'Healthcare',
    email: 'admin@vertexclinics.test',
    phone: '+254700200202',
    country: 'Kenya',
    profile: {
      role: 'BUYER',
      verificationStatus: 'UNVERIFIED',
      displayName: 'Vertex Clinics Group',
      description: 'Group of outpatient clinics procuring medical consumables, furniture and facility services.',
      serviceCategories: ['Healthcare'],
      coverageAreas: ['Nairobi', 'Thika'],
      contactEmail: 'admin@vertexclinics.test',
      contactPhone: '+254700200202',
    },
  },
]

// The real user who signed up but never completed business setup.
const signupUser = {
  email: 'ogopakuntaka@gmail.com',
  subdomain: 'seed-ogopakuntaka-workspace',
  orgName: 'Ogopa Kuntaka Studio',
  businessType: 'Creative studio',
  profile: {
    role: 'BOTH',
    verificationStatus: 'UNVERIFIED',
    displayName: 'Ogopa Kuntaka Studio',
    description:
      'Creative studio offering design and branding services, and procuring print and production supplies for client projects.',
    serviceCategories: ['Design', 'Branding', 'Print'],
    coverageAreas: ['Nairobi'],
    contactEmail: 'ogopakuntaka@gmail.com',
    contactPhone: '+254700300301',
  },
}

// Every Organisation requires a unique owner (ownerId is @unique), so each
// seeded org gets its own disabled owner user. For the real signup user we
// reuse their existing account instead of creating a placeholder.
async function ownerFor(entry) {
  const email = `${entry.subdomain}@${SEED_EMAIL_DOMAIN}`
  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } })
  if (existing) return existing.id
  const created = await prisma.user.create({
    data: {
      name: entry.profile.displayName,
      email,
      passwordHash: seedPasswordHash(),
      teamRole: 'OWNER',
      emailVerifiedAt: new Date(),
    },
    select: { id: true },
  })
  return created.id
}

async function upsertSeed(entry, { ownerId = null } = {}) {
  const resolvedOwnerId = ownerId ?? (await ownerFor(entry))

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
      ownerId: resolvedOwnerId,
    },
  })

  const now = new Date()
  const profileData = {
    role: entry.profile.role,
    verificationStatus: entry.profile.verificationStatus,
    displayName: entry.profile.displayName,
    description: entry.profile.description,
    serviceCategories: entry.profile.serviceCategories,
    coverageAreas: entry.profile.coverageAreas,
    contactEmail: entry.profile.contactEmail,
    contactPhone: entry.profile.contactPhone ?? null,
    website: entry.profile.website ?? null,
    capacityPerMonth: entry.profile.capacityPerMonth ?? null,
    verifiedAt: entry.profile.verified ? now : null,
    verifiedBy: entry.profile.verified ? 'seed-script' : null,
    rejectedAt: entry.profile.rejected ? now : null,
    rejectionReason: entry.profile.rejectionReason ?? null,
  }

  const profile = await prisma.marketplaceProfile.upsert({
    where: { organisationId: org.id },
    update: profileData,
    create: { organisationId: org.id, ...profileData },
  })

  // Seeded orgs get a trial subscription so they behave like real workspaces.
  const trialEndsAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000)
  await prisma.subscription.upsert({
    where: { organisationId: org.id },
    update: {},
    create: { organisationId: org.id, plan: 'GROWTH', status: 'TRIALING', trialEndsAt, simulated: true },
  })

  // Give the owning user an active workspace so the account is functional.
  await prisma.user.update({ where: { id: resolvedOwnerId }, data: { activeOrganisationId: org.id } })
  await prisma.organisationMembership.upsert({
    where: { userId_organisationId: { userId: resolvedOwnerId, organisationId: org.id } },
    update: { role: 'OWNER' },
    create: { userId: resolvedOwnerId, organisationId: org.id, role: 'OWNER', invitedBy: 'seed-script' },
  })

  console.log(
    `  ${profile.verificationStatus.padEnd(11)} ${profile.role.padEnd(9)} ${entry.profile.displayName}`,
  )
  return { org, profile }
}

async function clean() {
  const orgs = await prisma.organisation.findMany({
    where: { OR: [{ name: { startsWith: SEED_TAG } }, { subdomain: { startsWith: 'seed-' } }] },
    select: { id: true, name: true, subdomain: true, ownerId: true },
  })
  console.log(`Found ${orgs.length} seeded organisation(s).`)

  for (const org of orgs) {
    // Real users keep their account but lose the seeded workspace link.
    await prisma.user.updateMany({ where: { activeOrganisationId: org.id }, data: { activeOrganisationId: null } })
    await prisma.marketplaceProfile.deleteMany({ where: { organisationId: org.id } })
    await prisma.organisationMembership.deleteMany({ where: { organisationId: org.id } })
    try {
      await prisma.organisation.delete({ where: { id: org.id } })
      // Remove the placeholder owner, but never a real account.
      const owner = await prisma.user.findUnique({ where: { id: org.ownerId }, select: { email: true } })
      if (owner?.email.endsWith(`@${SEED_EMAIL_DOMAIN}`)) {
        await prisma.organisationMembership.deleteMany({ where: { userId: org.ownerId } })
        await prisma.user.delete({ where: { id: org.ownerId } }).catch(() => {})
      }
      console.log(`  removed ${org.name ?? org.subdomain}`)
    } catch (error) {
      console.log(`  SKIPPED ${org.name ?? org.subdomain}: still referenced (${error.code ?? error.message})`)
    }
  }
}

async function main() {
  if (CLEAN) {
    await clean()
    return
  }

  console.log('Seeding marketplace test data...\n')

  console.log('Suppliers:')
  for (const entry of suppliers) await upsertSeed(entry)

  console.log('\nBuyers:')
  for (const entry of buyers) await upsertSeed(entry)

  console.log('\nSignup user workspace:')
  const user = await prisma.user.findUnique({
    where: { email: signupUser.email },
    select: { id: true, email: true },
  })
  if (!user) {
    console.log(`  SKIPPED: no user with email ${signupUser.email}`)
  } else {
    await upsertSeed(
      {
        subdomain: signupUser.subdomain,
        name: signupUser.orgName,
        businessType: signupUser.businessType,
        email: signupUser.email,
        phone: '+254700300301',
        country: 'Kenya',
        profile: signupUser.profile,
      },
      { ownerId: user.id },
    )
    console.log(`  linked ${user.email} to the workspace`)
  }

  const [total, byStatus] = await Promise.all([
    prisma.marketplaceProfile.count(),
    prisma.marketplaceProfile.groupBy({ by: ['verificationStatus'], _count: true }),
  ])
  console.log(`\nTotal marketplace profiles now: ${total}`)
  for (const row of byStatus) console.log(`  ${row.verificationStatus}: ${row._count}`)
}

main()
  .catch((error) => {
    console.error('Seed failed:', error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
