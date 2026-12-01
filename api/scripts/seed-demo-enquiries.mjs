// Seeds sample booklist enquiry records to show the enquiry system working.
// All records use status 'NEW' and reference format BQ-20261205-XXXX.
// Idempotent: uses upsert on reference field.
//
// Usage:
//   node --env-file=api/.env scripts/seed-demo-enquiries.mjs
//   node --env-file=api/.env scripts/seed-demo-enquiries.mjs --clean

import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()
const CLEAN = process.argv.includes('--clean')
const DEMO_REFERENCES = ['BQ-20261205-DEMO1', 'BQ-20261205-DEMO2', 'BQ-20261205-DEMO3', 'BQ-20261205-DEMO4', 'BQ-20261205-DEMO5']

async function findBookshopOrgId(subdomain) {
  const org = await prisma.organisation.findUnique({ where: { subdomain }, select: { id: true } })
  return org?.id ?? null
}

async function main() {
  if (CLEAN) {
    const deleted = await prisma.bookshopEnquiry.deleteMany({
      where: { reference: { in: DEMO_REFERENCES } },
    })
    console.log(`Removed ${deleted.count} demo enquiry record(s).`)
    await prisma.$disconnect()
    return
  }

  console.log('Seeding demo booklist enquiries...\n')

  // Resolve bookshop org IDs from demo seed
  const nairobiBcOrgId = await findBookshopOrgId('seed-demo-nairobi-book-centre')
  const mombasaEduOrgId = await findBookshopOrgId('seed-demo-mombasa-edu-supplies')
  const wapendwaOrgId = await findBookshopOrgId('seed-demo-wapendwa-bookshop')

  const enquiries = [
    {
      reference: 'BQ-20261205-DEMO1',
      bookshopOrgId: nairobiBcOrgId ?? 'placeholder',
      parentName: 'Sarah Kamau',
      phone: '0712 000 101',
      schoolName: 'Mwangi Primary School',
      grade: 'Grade 5',
      location: 'Westlands, Nairobi',
      instructions: 'Please include Oxford editions where available. Need delivery.',
      status: 'NEW',
    },
    {
      reference: 'BQ-20261205-DEMO2',
      bookshopOrgId: nairobiBcOrgId ?? 'placeholder',
      parentName: 'James Otieno',
      phone: '0723 000 102',
      schoolName: 'St. Joseph Boys Secondary',
      grade: 'Form 2',
      location: 'South B, Nairobi',
      instructions: 'Prefer KLB textbooks. Can collect from shop.',
      status: 'NEW',
    },
    {
      reference: 'BQ-20261205-DEMO3',
      bookshopOrgId: mombasaEduOrgId ?? 'placeholder',
      parentName: 'Fatuma Ali',
      phone: '0734 000 103',
      schoolName: 'Coast Academy Primary',
      grade: 'Grade 3',
      location: 'Nyali, Mombasa',
      instructions: null,
      status: 'NEW',
    },
    {
      reference: 'BQ-20261205-DEMO4',
      bookshopOrgId: nairobiBcOrgId ?? 'placeholder',
      parentName: 'Peter Njoroge',
      phone: '0745 000 104',
      schoolName: "St. Peter's Primary",
      grade: 'Grade 8',
      location: 'Thika Town',
      instructions: 'Booklist attached via WhatsApp. Please check.',
      status: 'NEW',
    },
    {
      reference: 'BQ-20261205-DEMO5',
      bookshopOrgId: wapendwaOrgId ?? 'placeholder',
      parentName: 'Grace Wanjiku',
      phone: '0756 000 105',
      schoolName: 'Little Stars Pre-School',
      grade: 'Pre-Primary 2',
      location: 'Karen, Nairobi',
      instructions: null,
      status: 'NEW',
    },
  ]

  let count = 0
  for (const e of enquiries) {
    if (!e.bookshopOrgId || e.bookshopOrgId === 'placeholder') {
      console.log(`  ⚠ SKIPPED  ${e.reference} — bookshop org not found (run seed-demo-marketplace.mjs first)`)
      continue
    }
    try {
      await prisma.bookshopEnquiry.upsert({
        where: { reference: e.reference },
        update: { status: e.status },
        create: e,
      })
      console.log(`  ✓ ${e.reference}  ${e.parentName} → ${e.schoolName} (${e.grade})`)
      count++
    } catch (err) {
      console.error(`  ✗ FAILED  ${e.reference}: ${err.message}`)
    }
  }

  console.log(`\nDone. ${count}/${enquiries.length} demo enquiries seeded.`)
  console.log('Note: Run seed-demo-marketplace.mjs first to ensure bookshop orgs exist.')
  await prisma.$disconnect()
}

main().catch(async err => {
  console.error(err)
  await prisma.$disconnect()
  process.exit(1)
})
