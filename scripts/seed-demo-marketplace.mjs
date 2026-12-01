// Seeds demo marketplace supplier profiles across all 11 industry categories.
// Makes the public marketplace homepage and category pages look alive.
//
// All demo records are tagged [DEMO] and use seed-demo- subdomain prefix.
// Idempotent: re-running updates existing records, never creates duplicates.
// Remove all demo data: node seed-demo-marketplace.mjs --clean
//
// Usage:
//   node --env-file=api/.env scripts/seed-demo-marketplace.mjs
//   node --env-file=api/.env scripts/seed-demo-marketplace.mjs --clean

// Run from project root:
//   NODE_PATH=./api/node_modules node --env-file=api/.env scripts/seed-demo-marketplace.mjs
// Or from api/ directory:
//   cd api && node --env-file=.env ../scripts/seed-demo-marketplace.mjs
import { createRequire } from 'node:module'
import { randomBytes, scryptSync } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { resolve, dirname } from 'node:path'

// Resolve @prisma/client from api/node_modules regardless of where the script runs from
const __dirname = dirname(fileURLToPath(import.meta.url))
const require = createRequire(resolve(__dirname, '../api/node_modules/@prisma/client/package.json'))
const { PrismaClient } = await import(resolve(__dirname, '../api/node_modules/@prisma/client/default.js'))

const prisma = new PrismaClient()
const CLEAN = process.argv.includes('--clean')
const SEED_TAG = '[DEMO]'
const SEED_EMAIL_DOMAIN = 'demo.iquote.test'

function seedPasswordHash() {
  const salt = randomBytes(16).toString('hex')
  return `scrypt$${salt}$${scryptSync(randomBytes(24).toString('hex'), salt, 64).toString('hex')}`
}

const suppliers = [
  // ── BOOKSHOPS & SCHOOLS ────────────────────────────────────────────────────
  {
    subdomain: 'seed-demo-wapendwa-bookshop',
    name: `${SEED_TAG} Wapendwa Bookshop`,
    businessType: 'Bookshop / Stationery',
    email: 'orders@wapendwabookshop.test',
    phone: '+254712345601',
    country: 'Kenya',
    profile: {
      role: 'SUPPLIER',
      displayName: 'Wapendwa Bookshop',
      description: 'School textbooks, stationery and school supplies for all grades. Serving Meru and surrounding areas for over 20 years. Submit your booklist and we will quote you within 24 hours.',
      serviceCategories: ['Bookshop / Stationery'],
      coverageAreas: ['Meru', 'Maua', 'Nkubu', 'Meru Town'],
      contactEmail: 'orders@wapendwabookshop.test',
      contactPhone: '+254712345601',
      capacityPerMonth: 5000,
    },
    items: [
      { name: 'Oxford Primary Science Grade 1', category: 'Textbooks', subcategory: 'Grade 1', kind: 'PRODUCT', unit: 'book', defaultPrice: 450, publisher: 'Oxford', gradeLevel: 'Grade 1' },
      { name: 'KLB Mathematics Grade 4', category: 'Textbooks', subcategory: 'Grade 4', kind: 'PRODUCT', unit: 'book', defaultPrice: 380, publisher: 'KLB', gradeLevel: 'Grade 4' },
      { name: 'Longhorn English Grade 7', category: 'Textbooks', subcategory: 'Grade 7', kind: 'PRODUCT', unit: 'book', defaultPrice: 420, publisher: 'Longhorn', gradeLevel: 'Grade 7' },
      { name: 'Spotlight Social Studies Grade 5', category: 'Textbooks', subcategory: 'Grade 5', kind: 'PRODUCT', unit: 'book', defaultPrice: 390, publisher: 'Spotlight', gradeLevel: 'Grade 5' },
      { name: 'Exercise books 100 pages', category: 'Stationery', kind: 'PRODUCT', unit: 'piece', defaultPrice: 45 },
      { name: 'Geometry set', category: 'Stationery', kind: 'PRODUCT', unit: 'set', defaultPrice: 180 },
      { name: 'School bag', category: 'School Supplies', kind: 'PRODUCT', unit: 'piece', defaultPrice: 1200 },
      { name: 'Pencils box 12', category: 'Stationery', kind: 'PRODUCT', unit: 'box', defaultPrice: 85 },
      { name: 'Oxford Kamusi Sanifu (Swahili Dictionary)', category: 'Reference Books', kind: 'PRODUCT', unit: 'book', defaultPrice: 650, publisher: 'Oxford' },
    ],
  },
  {
    subdomain: 'seed-demo-nairobi-book-centre',
    name: `${SEED_TAG} Nairobi Book Centre`,
    businessType: 'Bookshop / Stationery',
    email: 'sales@nairobibookcentre.test',
    phone: '+254712345602',
    country: 'Kenya',
    profile: {
      role: 'SUPPLIER',
      displayName: 'Nairobi Book Centre',
      description: 'Largest bookshop in Nairobi CBD. Textbooks for primary, secondary, college and university. Same-day delivery available within Nairobi.',
      serviceCategories: ['Bookshop / Stationery'],
      coverageAreas: ['Nairobi', 'Kiambu', 'Machakos', 'Kajiado'],
      contactEmail: 'sales@nairobibookcentre.test',
      contactPhone: '+254712345602',
      capacityPerMonth: 15000,
    },
    items: [
      { name: 'KLB Primary Science Grade 6', category: 'Textbooks', subcategory: 'Grade 6', kind: 'PRODUCT', unit: 'book', defaultPrice: 410, publisher: 'KLB', gradeLevel: 'Grade 6' },
      { name: 'Oxford Mathematics Grade 8', category: 'Textbooks', subcategory: 'Grade 8', kind: 'PRODUCT', unit: 'book', defaultPrice: 480, publisher: 'Oxford', gradeLevel: 'Grade 8' },
      { name: 'Longhorn Biology Form 2', category: 'Textbooks', subcategory: 'Form 2', kind: 'PRODUCT', unit: 'book', defaultPrice: 520, publisher: 'Longhorn', gradeLevel: 'Form 2' },
      { name: 'Ballpoint pens box 50', category: 'Stationery', kind: 'PRODUCT', unit: 'box', defaultPrice: 450 },
      { name: 'Ruler 30cm', category: 'Stationery', kind: 'PRODUCT', unit: 'piece', defaultPrice: 35 },
      { name: 'Scientific calculator', category: 'School Supplies', kind: 'PRODUCT', unit: 'piece', defaultPrice: 1800 },
    ],
  },
  {
    subdomain: 'seed-demo-mombasa-edu-supplies',
    name: `${SEED_TAG} Mombasa Educational Supplies`,
    businessType: 'Bookshop / Stationery',
    email: 'info@mombasaedu.test',
    phone: '+254712345603',
    country: 'Kenya',
    profile: {
      role: 'SUPPLIER',
      displayName: 'Mombasa Educational Supplies',
      description: 'School supplies specialist for Coast region schools. Booklist fulfillment for primary and secondary schools. We deliver to all Coast counties.',
      serviceCategories: ['Bookshop / Stationery'],
      coverageAreas: ['Mombasa', 'Kilifi', 'Kwale', 'Taita Taveta', 'Tana River'],
      contactEmail: 'info@mombasaedu.test',
      contactPhone: '+254712345603',
      capacityPerMonth: 8000,
    },
    items: [
      { name: 'Spotlight English Grade 3', category: 'Textbooks', subcategory: 'Grade 3', kind: 'PRODUCT', unit: 'book', defaultPrice: 360, publisher: 'Spotlight', gradeLevel: 'Grade 3' },
      { name: 'Exercise books 200 pages', category: 'Stationery', kind: 'PRODUCT', unit: 'piece', defaultPrice: 85 },
      { name: 'School uniform set', category: 'School Supplies', kind: 'PRODUCT', unit: 'set', defaultPrice: 2200 },
    ],
  },

  // ── CONSTRUCTION & HARDWARE ────────────────────────────────────────────────
  {
    subdomain: 'seed-demo-buildmart-kenya',
    name: `${SEED_TAG} Buildmart Kenya`,
    businessType: 'Hardware Store',
    email: 'quotes@buildmart.test',
    phone: '+254712345610',
    country: 'Kenya',
    profile: {
      role: 'SUPPLIER',
      displayName: 'Buildmart Kenya',
      description: 'Wholesale building materials, hardware and tools. Serving contractors and construction companies across Kenya. Competitive bulk pricing and reliable delivery.',
      serviceCategories: ['Hardware Store', 'Construction & contracting'],
      coverageAreas: ['Nairobi', 'Kiambu', 'Kajiado', 'Machakos', 'Nationwide'],
      contactEmail: 'quotes@buildmart.test',
      contactPhone: '+254712345610',
      capacityPerMonth: 20000,
    },
    items: [
      { name: 'Portland cement 50kg', category: 'Building Materials', kind: 'PRODUCT', unit: 'bag', defaultPrice: 950 },
      { name: 'Steel rebar 12mm 12m', category: 'Building Materials', kind: 'PRODUCT', unit: 'piece', defaultPrice: 1200 },
      { name: 'River sand per tonne', category: 'Building Materials', kind: 'PRODUCT', unit: 'tonne', defaultPrice: 2500 },
      { name: 'Roofing sheets gauge 30', category: 'Roofing', kind: 'PRODUCT', unit: 'piece', defaultPrice: 850 },
      { name: 'Paint 20L (white)', category: 'Paint & Finishing', kind: 'PRODUCT', unit: 'tin', defaultPrice: 3200 },
      { name: 'Nails assorted 5kg', category: 'Hardware', kind: 'PRODUCT', unit: 'kg', defaultPrice: 450 },
    ],
  },
  {
    subdomain: 'seed-demo-kisumu-hardware',
    name: `${SEED_TAG} Kisumu Hardware & Building`,
    businessType: 'Hardware Store',
    email: 'sales@kisumuhardware.test',
    phone: '+254712345611',
    country: 'Kenya',
    profile: {
      role: 'SUPPLIER',
      displayName: 'Kisumu Hardware & Building',
      description: 'Building materials, plumbing fittings and electrical supplies for Western Kenya contractors and developers.',
      serviceCategories: ['Hardware Store'],
      coverageAreas: ['Kisumu', 'Siaya', 'Homa Bay', 'Migori', 'Vihiga'],
      contactEmail: 'sales@kisumuhardware.test',
      contactPhone: '+254712345611',
      capacityPerMonth: 8000,
    },
    items: [
      { name: 'PVC pipe 110mm 6m', category: 'Plumbing', kind: 'PRODUCT', unit: 'piece', defaultPrice: 1800 },
      { name: 'Electrical cable 2.5mm 100m', category: 'Electrical', kind: 'PRODUCT', unit: 'roll', defaultPrice: 4500 },
      { name: 'Portland cement 50kg', category: 'Building Materials', kind: 'PRODUCT', unit: 'bag', defaultPrice: 980 },
    ],
  },

  // ── MEDICAL & HEALTHCARE ───────────────────────────────────────────────────
  {
    subdomain: 'seed-demo-medisupply-kenya',
    name: `${SEED_TAG} MediSupply Kenya`,
    businessType: 'Medical / Laboratory Supplies',
    email: 'orders@medisupplykenya.test',
    phone: '+254712345620',
    country: 'Kenya',
    profile: {
      role: 'SUPPLIER',
      displayName: 'MediSupply Kenya',
      description: 'Medical consumables, laboratory supplies and health equipment for clinics, hospitals and schools. Cold chain logistics available for temperature-sensitive items.',
      serviceCategories: ['Medical / Laboratory Supplies'],
      coverageAreas: ['Nairobi', 'Kiambu', 'Nakuru', 'Nationwide'],
      contactEmail: 'orders@medisupplykenya.test',
      contactPhone: '+254712345620',
      capacityPerMonth: 10000,
    },
    items: [
      { name: 'Examination gloves box 100', category: 'Consumables', kind: 'PRODUCT', unit: 'box', defaultPrice: 850 },
      { name: 'Surgical masks box 50', category: 'Consumables', kind: 'PRODUCT', unit: 'box', defaultPrice: 650 },
      { name: 'Rapid malaria test box 25', category: 'Diagnostics', kind: 'PRODUCT', unit: 'box', defaultPrice: 3500 },
      { name: 'Blood glucose strips box 50', category: 'Diagnostics', kind: 'PRODUCT', unit: 'box', defaultPrice: 2800 },
      { name: 'First aid kit complete', category: 'First Aid', kind: 'PRODUCT', unit: 'kit', defaultPrice: 3500 },
    ],
  },

  // ── PRINTING & BRANDING ───────────────────────────────────────────────────
  {
    subdomain: 'seed-demo-printhub-nairobi',
    name: `${SEED_TAG} PrintHub Nairobi`,
    businessType: 'Printing Services',
    email: 'hello@printhubnairobi.test',
    phone: '+254712345630',
    country: 'Kenya',
    profile: {
      role: 'SUPPLIER',
      displayName: 'PrintHub Nairobi',
      description: 'Commercial printing, branding and signage. Business cards, banners, brochures, branded merchandise. Fast turnaround and competitive pricing.',
      serviceCategories: ['Printing Services'],
      coverageAreas: ['Nairobi', 'Kiambu', 'Machakos'],
      contactEmail: 'hello@printhubnairobi.test',
      contactPhone: '+254712345630',
      capacityPerMonth: 5000,
    },
    items: [
      { name: 'Business cards 500 pieces', category: 'Print Jobs', kind: 'SERVICE', unit: 'batch', defaultPrice: 1500 },
      { name: 'A4 flyers 1000 pieces', category: 'Print Jobs', kind: 'SERVICE', unit: 'batch', defaultPrice: 2800 },
      { name: 'Roll-up banner 85x200cm', category: 'Signage', kind: 'PRODUCT', unit: 'piece', defaultPrice: 4500 },
      { name: 'Branded T-shirt (screen print)', category: 'Branded Merchandise', kind: 'PRODUCT', unit: 'piece', defaultPrice: 650 },
      { name: 'Company letterhead 500 sheets', category: 'Print Jobs', kind: 'SERVICE', unit: 'batch', defaultPrice: 2200 },
    ],
  },

  // ── ELECTRONICS & ICT ─────────────────────────────────────────────────────
  {
    subdomain: 'seed-demo-techpoint-kenya',
    name: `${SEED_TAG} TechPoint Kenya`,
    businessType: 'Electronics & ICT',
    email: 'sales@techpointkenya.test',
    phone: '+254712345640',
    country: 'Kenya',
    profile: {
      role: 'SUPPLIER',
      displayName: 'TechPoint Kenya',
      description: 'Computer hardware, networking equipment and ICT supplies for businesses and schools. Installation and support services available.',
      serviceCategories: ['Electronics & ICT'],
      coverageAreas: ['Nairobi', 'Kiambu', 'Machakos', 'Nationwide'],
      contactEmail: 'sales@techpointkenya.test',
      contactPhone: '+254712345640',
      capacityPerMonth: 3000,
    },
    items: [
      { name: 'Laptop (Core i5, 8GB RAM)', category: 'Computers', kind: 'PRODUCT', unit: 'piece', defaultPrice: 65000 },
      { name: 'Network switch 8-port', category: 'Networking', kind: 'PRODUCT', unit: 'piece', defaultPrice: 4500 },
      { name: 'Printer cartridge black', category: 'Consumables', kind: 'PRODUCT', unit: 'piece', defaultPrice: 2800 },
      { name: 'USB flash drive 32GB', category: 'Accessories', kind: 'PRODUCT', unit: 'piece', defaultPrice: 850 },
      { name: 'UPS 650VA', category: 'Power', kind: 'PRODUCT', unit: 'piece', defaultPrice: 8500 },
    ],
  },

  // ── AGRICULTURE & FOOD ────────────────────────────────────────────────────
  {
    subdomain: 'seed-demo-agroserve-kenya',
    name: `${SEED_TAG} AgroServe Kenya`,
    businessType: 'Agrovet / Farm Supplies',
    email: 'orders@agroservekenya.test',
    phone: '+254712345650',
    country: 'Kenya',
    profile: {
      role: 'SUPPLIER',
      displayName: 'AgroServe Kenya',
      description: 'Seeds, fertilizers, pesticides and animal health products. Serving small and large-scale farmers in Central Kenya and beyond.',
      serviceCategories: ['Agrovet / Farm Supplies'],
      coverageAreas: ['Kiambu', "Murang'a", 'Kirinyaga', 'Nyeri', 'Thika', 'Nairobi'],
      contactEmail: 'orders@agroservekenya.test',
      contactPhone: '+254712345650',
      capacityPerMonth: 8000,
    },
    items: [
      { name: 'Maize seeds certified 2kg', category: 'Seeds', kind: 'PRODUCT', unit: 'bag', defaultPrice: 650 },
      { name: 'DAP fertilizer 50kg', category: 'Fertilizers', kind: 'PRODUCT', unit: 'bag', defaultPrice: 6500 },
      { name: 'Hand sprayer 16L', category: 'Equipment', kind: 'PRODUCT', unit: 'piece', defaultPrice: 2800 },
      { name: 'Dewormer cattle 500ml', category: 'Animal Health', kind: 'PRODUCT', unit: 'bottle', defaultPrice: 1800 },
      { name: 'CAN fertilizer 50kg', category: 'Fertilizers', kind: 'PRODUCT', unit: 'bag', defaultPrice: 4200 },
    ],
  },

  // ── AUTOMOTIVE & SPARES ───────────────────────────────────────────────────
  {
    subdomain: 'seed-demo-spare-parts-central',
    name: `${SEED_TAG} Spare Parts Central`,
    businessType: 'Auto Repair / Garage',
    email: 'parts@sparepartscentral.test',
    phone: '+254712345660',
    country: 'Kenya',
    profile: {
      role: 'SUPPLIER',
      displayName: 'Spare Parts Central',
      description: 'Genuine and aftermarket spare parts for Japanese, European and American vehicles. Fast delivery nationally. Competitive pricing for fleet buyers.',
      serviceCategories: ['Auto Repair / Garage'],
      coverageAreas: ['Nairobi', 'Kiambu', 'Nationwide'],
      contactEmail: 'parts@sparepartscentral.test',
      contactPhone: '+254712345660',
      capacityPerMonth: 5000,
    },
    items: [
      { name: 'Engine oil 5L (5W-30)', category: 'Consumables', kind: 'PRODUCT', unit: 'bottle', defaultPrice: 2800 },
      { name: 'Brake pads per set', category: 'Brakes', kind: 'PRODUCT', unit: 'set', defaultPrice: 3500 },
      { name: 'Car battery 60Ah', category: 'Electrical', kind: 'PRODUCT', unit: 'piece', defaultPrice: 8500 },
      { name: 'Tyre 185/65R15', category: 'Tyres', kind: 'PRODUCT', unit: 'piece', defaultPrice: 6500 },
      { name: 'Air filter', category: 'Engine', kind: 'PRODUCT', unit: 'piece', defaultPrice: 1200 },
    ],
  },

  // ── RESTAURANT & CATERING ─────────────────────────────────────────────────
  {
    subdomain: 'seed-demo-gathigia-catering',
    name: `${SEED_TAG} Gathigia Catering Services`,
    businessType: 'Restaurant / Catering',
    email: 'bookings@gathigiacatering.test',
    phone: '+254712345670',
    country: 'Kenya',
    profile: {
      role: 'SUPPLIER',
      displayName: 'Gathigia Catering Services',
      description: 'Corporate event catering, school feeding programs and institutional meal services. HACCP certified kitchen. Delivery available across Nairobi.',
      serviceCategories: ['Restaurant / Catering'],
      coverageAreas: ['Nairobi', 'Kiambu'],
      contactEmail: 'bookings@gathigiacatering.test',
      contactPhone: '+254712345670',
      capacityPerMonth: 3000,
    },
    items: [
      { name: 'Buffet lunch per person', category: 'Catering Packages', kind: 'SERVICE', unit: 'person', defaultPrice: 850 },
      { name: 'Tea break per person', category: 'Catering Packages', kind: 'SERVICE', unit: 'person', defaultPrice: 350 },
      { name: 'Wedding reception per person', category: 'Events', kind: 'SERVICE', unit: 'person', defaultPrice: 2500 },
      { name: 'School lunch per pupil per day', category: 'School Feeding', kind: 'SERVICE', unit: 'day', defaultPrice: 150 },
    ],
  },

  // ── OFFICE & INSTITUTIONAL ────────────────────────────────────────────────
  {
    subdomain: 'seed-demo-office-direct-kenya',
    name: `${SEED_TAG} Office Direct Kenya`,
    businessType: 'Office & Institutional Supplies',
    email: 'orders@officedirectkenya.test',
    phone: '+254712345680',
    country: 'Kenya',
    profile: {
      role: 'SUPPLIER',
      displayName: 'Office Direct Kenya',
      description: 'Office supplies, furniture and consumables delivered to your door. Bulk pricing for institutions. Same-day delivery in Nairobi.',
      serviceCategories: ['Office & Institutional Supplies'],
      coverageAreas: ['Nairobi', 'Kiambu', 'Machakos'],
      contactEmail: 'orders@officedirectkenya.test',
      contactPhone: '+254712345680',
      capacityPerMonth: 10000,
    },
    items: [
      { name: 'A4 paper ream 80gsm', category: 'Paper & Printing', kind: 'PRODUCT', unit: 'ream', defaultPrice: 650 },
      { name: 'Whiteboard markers box 10', category: 'Writing Instruments', kind: 'PRODUCT', unit: 'box', defaultPrice: 850 },
      { name: 'Stapler heavy duty', category: 'Office Equipment', kind: 'PRODUCT', unit: 'piece', defaultPrice: 1800 },
      { name: 'Box files box 10', category: 'Storage & Filing', kind: 'PRODUCT', unit: 'box', defaultPrice: 2200 },
      { name: 'Office chair ergonomic', category: 'Furniture', kind: 'PRODUCT', unit: 'piece', defaultPrice: 18500 },
    ],
  },

  // ── FASHION & BEAUTY ─────────────────────────────────────────────────────
  {
    subdomain: 'seed-demo-style-studio-nairobi',
    name: `${SEED_TAG} Style Studio Nairobi`,
    businessType: 'Tailoring / Fashion',
    email: 'studio@stylestudionairobi.test',
    phone: '+254712345690',
    country: 'Kenya',
    profile: {
      role: 'SUPPLIER',
      displayName: 'Style Studio Nairobi',
      description: 'Corporate uniforms, branded workwear and tailoring services for companies and institutions. Minimum order 20 pieces. Embroidery and screen printing available.',
      serviceCategories: ['Tailoring / Fashion'],
      coverageAreas: ['Nairobi', 'Kiambu', 'Nationwide'],
      contactEmail: 'studio@stylestudionairobi.test',
      contactPhone: '+254712345690',
      capacityPerMonth: 2000,
    },
    items: [
      { name: 'Branded polo shirt', category: 'Corporate Wear', kind: 'PRODUCT', unit: 'piece', defaultPrice: 850 },
      { name: 'Corporate trousers', category: 'Corporate Wear', kind: 'PRODUCT', unit: 'piece', defaultPrice: 1800 },
      { name: 'School uniform set', category: 'School Uniforms', kind: 'PRODUCT', unit: 'set', defaultPrice: 2200 },
      { name: 'Embroidery per piece', category: 'Finishing', kind: 'SERVICE', unit: 'piece', defaultPrice: 250 },
    ],
  },
]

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

async function upsertSupplier(entry) {
  const ownerId = await ownerFor(entry)

  const org = await prisma.organisation.upsert({
    where: { subdomain: entry.subdomain },
    update: { name: entry.name, businessType: entry.businessType, email: entry.email, phone: entry.phone, country: entry.country },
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
    role: entry.profile.role,
    verificationStatus: 'VERIFIED',
    displayName: entry.profile.displayName,
    description: entry.profile.description,
    serviceCategories: entry.profile.serviceCategories,
    coverageAreas: entry.profile.coverageAreas,
    contactEmail: entry.profile.contactEmail,
    contactPhone: entry.profile.contactPhone,
    website: entry.profile.website ?? null,
    capacityPerMonth: entry.profile.capacityPerMonth ?? null,
    pilotCohort: true,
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

  // Seed service items
  if (entry.items?.length) {
    await prisma.serviceItem.deleteMany({ where: { organisationId: org.id, isStarter: false } })
    await prisma.serviceItem.createMany({
      data: entry.items.map(item => ({
        organisationId: org.id,
        name: item.name,
        category: item.category,
        subcategory: item.subcategory ?? null,
        kind: item.kind,
        unit: item.unit,
        defaultPrice: item.defaultPrice,
        description: item.description ?? null,
        publisher: item.publisher ?? null,
        gradeLevel: item.gradeLevel ?? null,
        active: true,
        isStarter: false,
      })),
      skipDuplicates: true,
    })
  }

  console.log(`  ✓ VERIFIED  SUPPLIER  ${entry.profile.displayName} (${entry.profile.coverageAreas[0]})`)
  return org
}

async function clean() {
  const orgs = await prisma.organisation.findMany({
    where: { subdomain: { startsWith: 'seed-demo-' } },
    select: { id: true, name: true, subdomain: true, ownerId: true },
  })
  console.log(`Found ${orgs.length} demo organisation(s) to remove.`)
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

  console.log('Seeding demo marketplace suppliers...\n')
  let count = 0
  for (const entry of suppliers) {
    try {
      await upsertSupplier(entry)
      count++
    } catch (err) {
      console.error(`  ✗ FAILED  ${entry.profile.displayName}: ${err.message}`)
    }
  }
  console.log(`\nDone. ${count}/${suppliers.length} demo suppliers seeded.`)
  console.log('All profiles are VERIFIED and pilotCohort=true — they appear in public marketplace results.')
  console.log('\nTo remove all demo data: node --env-file=api/.env scripts/seed-demo-marketplace.mjs --clean')
  await prisma.$disconnect()
}

main().catch(async err => {
  console.error(err)
  await prisma.$disconnect()
  process.exit(1)
})
