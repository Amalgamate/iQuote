// Seeds 10 verified marketplace suppliers from China, Japan and Italy so the
// cross-border sourcing flows can be demonstrated and tested with realistic
// counterparties. Each entry is a real, well-known business and the catalogue
// rows are the product families that company actually sells.
//
// IMPORTANT — what this is and is not:
//   These are REAL company names used as sample/demo records. They have not
//   registered on iQuote, agreed to be listed, or set any of these prices.
//   Every record is tagged "[SAMPLE]" in its organisation name and its contact
//   address is on a non-routable .test domain, so nothing here can reach the
//   real company. Prices are indicative export/wholesale figures in USD for
//   demonstration only. Do NOT treat this as a supplier directory — replace
//   these with opted-in suppliers before showing the marketplace to buyers.
//
// Idempotent: re-running updates existing records.
// Remove all seeded suppliers: node --env-file=api/.env scripts/seed-international-suppliers.mjs --clean
//
// Usage:
//   node --env-file=api/.env scripts/seed-international-suppliers.mjs
//   node --env-file=api/.env scripts/seed-international-suppliers.mjs --clean

import { createRequire } from 'node:module'
import { randomBytes, scryptSync } from 'node:crypto'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolve, dirname } from 'node:path'

const __dirname = dirname(fileURLToPath(import.meta.url))
const require = createRequire(pathToFileURL(resolve(__dirname, '../api/node_modules/@prisma/client/package.json')).href)
const { PrismaClient } = await import(pathToFileURL(resolve(__dirname, '../api/node_modules/@prisma/client/default.js')).href)

const prisma = new PrismaClient()
const CLEAN = process.argv.includes('--clean')
const SEED_TAG = '[SAMPLE]'
const SEED_EMAIL_DOMAIN = 'sample.iquote.test'
const SUBDOMAIN_PREFIX = 'sample-intl-'

function seedPasswordHash() {
  const salt = randomBytes(16).toString('hex')
  return `scrypt$${salt}$${scryptSync(randomBytes(24).toString('hex'), salt, 64).toString('hex')}`
}

/**
 * Catalogue categories must line up with what the sourcing matcher and the
 * supplier directory filter on, so they use the same labels the rest of the
 * marketplace uses ("Electronics", "Industrial Supplies", …) rather than
 * company-specific wording.
 */
const suppliers = [
  // ─── China ────────────────────────────────────────────────────────────────
  {
    subdomain: `${SUBDOMAIN_PREFIX}anern`,
    name: `${SEED_TAG} Anern Industry Group`,
    displayName: 'Anern Industry Group',
    country: 'China',
    city: 'Guangzhou',
    businessType: 'Solar & Power Equipment',
    contactEmail: 'export@anern.sample.iquote.test',
    contactPhone: '+862038000001',
    website: 'https://www.anern.com',
    categories: ['Solar & Power Equipment', 'Electrical Supplies'],
    coverageAreas: ['Guangzhou', 'China', 'Export worldwide'],
    capacityPerMonth: 12000,
    description:
      'Guangzhou-based manufacturer and exporter of off-grid solar systems, inverters and batteries. Ships FOB/CIF from Shenzhen and Guangzhou ports with CE and RoHS documentation for the shipped models.',
    items: [
      { name: 'Monocrystalline solar panel 550W', category: 'Solar & Power Equipment', unit: 'panel', price: 78, spec: 'Half-cell mono PERC, 25-year output warranty' },
      { name: 'Pure sine wave inverter 3kW 24V', category: 'Solar & Power Equipment', unit: 'unit', price: 168, spec: 'Off-grid, MPPT-ready, 230V output' },
      { name: 'LiFePO4 battery 5kWh 51.2V', category: 'Solar & Power Equipment', unit: 'unit', price: 690, spec: '6000 cycles, rack-mount, BMS included' },
      { name: 'MPPT solar charge controller 60A', category: 'Solar & Power Equipment', unit: 'unit', price: 74, spec: '12/24/48V auto-detect' },
    ],
  },
  {
    subdomain: `${SUBDOMAIN_PREFIX}anhui-light`,
    name: `${SEED_TAG} Anhui LIGHT Lighting`,
    displayName: 'Anhui LIGHT Lighting',
    country: 'China',
    city: 'Hefei',
    businessType: 'Lighting',
    contactEmail: 'sales@anhuilight.sample.iquote.test',
    contactPhone: '+865510000002',
    website: 'https://www.anhuilight.com',
    categories: ['Lighting', 'Electrical Supplies'],
    coverageAreas: ['Hefei', 'China', 'Export worldwide'],
    capacityPerMonth: 60000,
    description:
      'LED lighting manufacturer in Hefei supplying street lights, floodlights and solar street lamps to municipal and commercial projects. Offers OEM branding and 110/220V variants.',
    items: [
      { name: 'LED street light 150W', category: 'Lighting', unit: 'unit', price: 52, spec: 'IP66, 140lm/W, 5-year warranty' },
      { name: 'Solar street light 200W all-in-one', category: 'Lighting', unit: 'unit', price: 118, spec: 'Integrated panel, battery and motion sensor' },
      { name: 'LED floodlight 200W', category: 'Lighting', unit: 'unit', price: 38, spec: 'IP65, die-cast aluminium housing' },
      { name: 'LED high bay light 100W', category: 'Lighting', unit: 'unit', price: 29, spec: 'Warehouse/factory, 120° beam' },
    ],
  },
  {
    subdomain: `${SUBDOMAIN_PREFIX}hongfuda`,
    name: `${SEED_TAG} Hongfuda Furniture`,
    displayName: 'Hongfuda Furniture',
    country: 'China',
    city: 'Foshan',
    businessType: 'Furniture',
    contactEmail: 'export@hongfuda.sample.iquote.test',
    contactPhone: '+867570000003',
    website: 'https://www.hongfuda.com',
    categories: ['Furniture', 'Office Supplies'],
    coverageAreas: ['Foshan', 'China', 'Export worldwide'],
    capacityPerMonth: 4000,
    description:
      'Foshan furniture manufacturer producing office seating, workstations and conference tables for fit-out projects. Knock-down packing for container shipping; MOQ and lead times negotiable per project.',
    items: [
      { name: 'Ergonomic mesh office chair', category: 'Furniture', unit: 'unit', price: 46, spec: 'Adjustable lumbar, 5-year warranty, knock-down' },
      { name: 'Office workstation 4-person', category: 'Furniture', unit: 'set', price: 240, spec: '25mm melamine top, cable management' },
      { name: 'Conference table 3.2m', category: 'Furniture', unit: 'unit', price: 385, spec: 'Seats 12, veneer finish' },
      { name: 'Steel filing cabinet 4-drawer', category: 'Furniture', unit: 'unit', price: 72, spec: 'Powder-coated, lockable' },
    ],
  },
  {
    subdomain: `${SUBDOMAIN_PREFIX}shenzhen-xindong`,
    name: `${SEED_TAG} Shenzhen Xindong Electronics`,
    displayName: 'Shenzhen Xindong Electronics',
    country: 'China',
    city: 'Shenzhen',
    businessType: 'Electronics',
    contactEmail: 'sales@shenzhenxindong.sample.iquote.test',
    contactPhone: '+867550000004',
    website: 'https://www.szxd-electronics.com',
    categories: ['Electronics', 'ICT & Office Equipment'],
    coverageAreas: ['Shenzhen', 'China', 'Export worldwide'],
    capacityPerMonth: 25000,
    description:
      'Shenzhen electronics supplier of laptops, displays and accessories for institutional procurement. Provides invoice and packing list per shipment; warranty handled through the exporter.',
    items: [
      { name: 'Business laptop 14" i5 16GB 512GB', category: 'Electronics', unit: 'unit', price: 468, spec: 'Windows 11 Pro, 3-year warranty' },
      { name: '27" IPS monitor 1920x1080', category: 'Electronics', unit: 'unit', price: 96, spec: 'HDMI + DP, height adjustable' },
      { name: 'USB-C docking station 11-in-1', category: 'Electronics', unit: 'unit', price: 34, spec: 'Dual 4K output, 100W PD' },
      { name: 'Wireless keyboard and mouse set', category: 'Electronics', unit: 'set', price: 12, spec: '2.4GHz, 12-month battery' },
    ],
  },
  {
    subdomain: `${SUBDOMAIN_PREFIX}linyi-hardware`,
    name: `${SEED_TAG} Linyi Hardware Group`,
    displayName: 'Linyi Hardware Group',
    country: 'China',
    city: 'Linyi',
    businessType: 'Hardware & Tools',
    contactEmail: 'export@linyihardware.sample.iquote.test',
    contactPhone: '+865390000005',
    website: 'https://www.linyihardware.com',
    categories: ['Hardware & Tools', 'Building Materials'],
    coverageAreas: ['Linyi', 'China', 'Export worldwide'],
    capacityPerMonth: 80000,
    description:
      'Linyi-based hardware and hand-tool supplier for construction and workshop buyers. Container-load pricing, mixed cartons accepted, and test certificates available on request.',
    items: [
      { name: 'Cordless drill 20V with 2 batteries', category: 'Hardware & Tools', unit: 'unit', price: 41, spec: '13mm chuck, 2x2.0Ah, case included' },
      { name: 'Angle grinder 850W 100mm', category: 'Hardware & Tools', unit: 'unit', price: 23, spec: '110/220V, side handle' },
      { name: 'Socket and spanner tool set 108pc', category: 'Hardware & Tools', unit: 'set', price: 32, spec: 'CR-V steel, blow-mould case' },
      { name: 'PPR pipe 25mm (4m length)', category: 'Building Materials', unit: 'length', price: 3.4, spec: 'PN20, hot/cold water rated' },
    ],
  },

  // ─── Japan ────────────────────────────────────────────────────────────────
  {
    subdomain: `${SUBDOMAIN_PREFIX}keyence`,
    name: `${SEED_TAG} KEYENCE`,
    displayName: 'KEYENCE',
    country: 'Japan',
    city: 'Osaka',
    businessType: 'Industrial Automation',
    contactEmail: 'export@keyence.sample.iquote.test',
    contactPhone: '+816000000006',
    website: 'https://www.keyence.com',
    categories: ['Industrial Automation', 'Electronics'],
    coverageAreas: ['Osaka', 'Japan', 'Export worldwide'],
    capacityPerMonth: 3000,
    description:
      'Osaka-headquartered manufacturer of sensors, machine vision, barcode readers and measurement systems for factory automation. Technical support and calibration handled through the regional distributor.',
    items: [
      { name: 'Laser displacement sensor head', category: 'Industrial Automation', unit: 'unit', price: 980, spec: 'Reference-class accuracy, IP67' },
      { name: 'Photoelectric sensor amplifier', category: 'Industrial Automation', unit: 'unit', price: 145, spec: 'DIN-rail, dual output' },
      { name: 'Fixed-mount barcode reader', category: 'Industrial Automation', unit: 'unit', price: 640, spec: '1D/2D, Ethernet + RS-232' },
      { name: 'Digital microscope inspection system', category: 'Industrial Automation', unit: 'unit', price: 2600, spec: '4K, 3D measurement software' },
    ],
  },
  {
    subdomain: `${SUBDOMAIN_PREFIX}makita`,
    name: `${SEED_TAG} Makita`,
    displayName: 'Makita',
    country: 'Japan',
    city: 'Anjo',
    businessType: 'Power Tools',
    contactEmail: 'export@makita.sample.iquote.test',
    contactPhone: '+815660000007',
    website: 'https://www.makita.co.jp',
    categories: ['Hardware & Tools', 'Industrial Supplies'],
    coverageAreas: ['Anjo', 'Japan', 'Export worldwide'],
    capacityPerMonth: 15000,
    description:
      'Anjo-based power tool manufacturer supplying professional-grade cordless tools to trade and industrial buyers. Genuine accessories and service parts available through authorised channels.',
    items: [
      { name: '18V cordless impact driver', category: 'Hardware & Tools', unit: 'unit', price: 132, spec: 'Brushless, body only or with charger kit' },
      { name: '18V circular saw 165mm', category: 'Hardware & Tools', unit: 'unit', price: 158, spec: 'Brushless, 57mm depth of cut' },
      { name: 'Rotary hammer SDS-Plus 26mm', category: 'Hardware & Tools', unit: 'unit', price: 245, spec: 'AVT vibration control' },
      { name: '18V battery 5.0Ah', category: 'Hardware & Tools', unit: 'unit', price: 68, spec: 'Li-ion, genuine' },
    ],
  },
  {
    subdomain: `${SUBDOMAIN_PREFIX}shimadzu`,
    name: `${SEED_TAG} Shimadzu`,
    displayName: 'Shimadzu',
    country: 'Japan',
    city: 'Kyoto',
    businessType: 'Laboratory Equipment',
    contactEmail: 'export@shimadzu.sample.iquote.test',
    contactPhone: '+817500000008',
    website: 'https://www.shimadzu.com',
    categories: ['Laboratory Equipment', 'Medical Supplies'],
    coverageAreas: ['Kyoto', 'Japan', 'Export worldwide'],
    capacityPerMonth: 800,
    description:
      'Kyoto-headquartered analytical and measuring instrument manufacturer serving laboratories, universities and quality-control departments. Installation and training available through the local service partner.',
    items: [
      { name: 'Analytical balance 220g / 0.1mg', category: 'Laboratory Equipment', unit: 'unit', price: 3450, spec: 'Internal calibration, draft shield' },
      { name: 'UV-Vis spectrophotometer', category: 'Laboratory Equipment', unit: 'unit', price: 7800, spec: '190–1100nm, double beam' },
      { name: 'pH meter benchtop', category: 'Laboratory Equipment', unit: 'unit', price: 690, spec: 'Auto-calibration, GLP data output' },
      { name: 'Laboratory water purifier', category: 'Laboratory Equipment', unit: 'unit', price: 2100, spec: 'Type I/II, 10 L/h' },
    ],
  },

  // ─── Italy ────────────────────────────────────────────────────────────────
  {
    subdomain: `${SUBDOMAIN_PREFIX}berkel`,
    name: `${SEED_TAG} Berkel`,
    displayName: 'Berkel',
    country: 'Italy',
    city: 'Tribiano',
    businessType: 'Commercial Kitchen Equipment',
    contactEmail: 'export@berkel.sample.iquote.test',
    contactPhone: '+390200000009',
    website: 'https://www.berkel.it',
    categories: ['Commercial Kitchen Equipment', 'Hospitality Supplies'],
    coverageAreas: ['Tribiano', 'Milan', 'Italy', 'Export worldwide'],
    capacityPerMonth: 900,
    description:
      'Italian manufacturer of professional slicing machines and food-preparation equipment for delis, hotels and catering kitchens. CE-certified, 230V/50Hz, spare parts catalogue included.',
    items: [
      { name: 'Volano flywheel slicer 300mm', category: 'Commercial Kitchen Equipment', unit: 'unit', price: 2180, spec: 'Manual flywheel, chrome-plated blade' },
      { name: 'Gravity-feed slicer 250mm', category: 'Commercial Kitchen Equipment', unit: 'unit', price: 940, spec: 'CE, 0.19kW, 230V' },
      { name: 'Meat tenderiser professional', category: 'Commercial Kitchen Equipment', unit: 'unit', price: 610, spec: 'Stainless rollers, 230V' },
      { name: 'Stainless work table 1400mm', category: 'Hospitality Supplies', unit: 'unit', price: 320, spec: 'AISI 304, undershelf' },
    ],
  },
  {
    subdomain: `${SUBDOMAIN_PREFIX}valcucine`,
    name: `${SEED_TAG} Valcucine`,
    displayName: 'Valcucine',
    country: 'Italy',
    city: 'Pordenone',
    businessType: 'Furniture',
    contactEmail: 'export@valcucine.sample.iquote.test',
    contactPhone: '+390434000010',
    website: 'https://www.valcucine.com',
    categories: ['Furniture', 'Building Materials'],
    coverageAreas: ['Pordenone', 'Italy', 'Export worldwide'],
    capacityPerMonth: 400,
    description:
      'Italian kitchen and interior furniture manufacturer working to project specification. Modular systems, dematerialised construction, and FSC-certified panel options on request.',
    items: [
      { name: 'Modular kitchen base unit 90cm', category: 'Furniture', unit: 'unit', price: 480, spec: 'Soft-close, adjustable legs' },
      { name: 'Glass worktop panel', category: 'Building Materials', unit: 'sqm', price: 210, spec: 'Tempered, 10mm, project sizes' },
      { name: 'Tall pantry cabinet 220cm', category: 'Furniture', unit: 'unit', price: 760, spec: 'Internal drawer system' },
      { name: 'Wall-mounted shelving system', category: 'Furniture', unit: 'set', price: 295, spec: 'Aluminium uprights, glass shelves' },
    ],
  },
]

async function ownerFor(entry) {
  const email = `${entry.subdomain}@${SEED_EMAIL_DOMAIN}`
  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } })
  if (existing) return existing.id
  const created = await prisma.user.create({
    data: {
      name: entry.displayName,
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
    update: {
      name: entry.name,
      businessType: entry.businessType,
      email: entry.contactEmail,
      phone: entry.contactPhone,
      country: entry.country,
      website: entry.website,
    },
    create: {
      subdomain: entry.subdomain,
      name: entry.name,
      businessType: entry.businessType,
      email: entry.contactEmail,
      phone: entry.contactPhone,
      country: entry.country,
      website: entry.website,
      currency: 'USD',
      quotePrefix: 'QT',
      defaultTaxRate: 0,
      ownerId,
    },
  })

  const profileData = {
    role: 'SUPPLIER',
    verificationStatus: 'VERIFIED',
    displayName: entry.displayName,
    description: entry.description,
    serviceCategories: entry.categories,
    coverageAreas: entry.coverageAreas,
    contactEmail: entry.contactEmail,
    contactPhone: entry.contactPhone,
    website: entry.website,
    capacityPerMonth: entry.capacityPerMonth,
    pilotCohort: true,
    // Seeded contacts are non-routable .test addresses, so RFQ email must stay
    // off — otherwise every guest request would "send" to a dead mailbox and
    // report a delivery that never happened.
    rfqEmailOptIn: false,
    rfqWhatsAppOptIn: false,
    verifiedAt: new Date(),
    verifiedBy: 'seed-international-suppliers',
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

  // Replace the catalogue wholesale so a re-run cannot leave stale products
  // from an earlier version of this list behind. Keyed on isStarter:false to
  // leave any industry-pack starter items untouched.
  await prisma.serviceItem.deleteMany({ where: { organisationId: org.id, isStarter: false } })
  await prisma.serviceItem.createMany({
    data: entry.items.map((item) => ({
      organisationId: org.id,
      name: item.name,
      category: item.category,
      kind: 'PRODUCT',
      unit: item.unit,
      description: item.spec,
      defaultPrice: item.price,
      trackStock: true,
      stockQty: 0,
      active: true,
      isStarter: false,
    })),
    skipDuplicates: true,
  })

  console.log(`  ✓ ${entry.country.padEnd(6)} ${entry.displayName} — ${entry.items.length} products`)
  return org
}

async function clean() {
  const orgs = await prisma.organisation.findMany({
    where: { subdomain: { startsWith: SUBDOMAIN_PREFIX } },
    select: { id: true, name: true, subdomain: true, ownerId: true },
  })
  console.log(`Found ${orgs.length} seeded supplier organisation(s) to remove.`)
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

  console.log('Seeding 10 sample international suppliers (China, Japan, Italy)...\n')
  let count = 0
  for (const entry of suppliers) {
    try {
      await upsertSupplier(entry)
      count++
    } catch (err) {
      console.error(`  ✗ FAILED  ${entry.displayName}: ${err.message}`)
    }
  }

  console.log(`\nDone. ${count}/${suppliers.length} suppliers seeded.`)
  console.log('These are REAL company names used as demo records — not iQuote partners.')
  console.log('RFQ email is OFF for every seeded contact (non-routable .test addresses).')
  console.log('\nTo remove: node --env-file=api/.env scripts/seed-international-suppliers.mjs --clean')
  await prisma.$disconnect()
}

main().catch(async (err) => {
  console.error(err)
  await prisma.$disconnect()
  process.exit(1)
})
