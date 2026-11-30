// Seeds a full marketplace buying flow so the superadmin Marketplace > Disputes
// tab and the procurement panels have realistic data.
//
// The chain the platform actually enforces:
//   RFQ -> RFQInvitation -> MarketplaceProposal -> PurchaseOrder -> MarketplaceDispute
//
// Each dispute also gets messages so the admin thread view is populated.
//
// Idempotent: deterministic ids throughout. Run with --clean to remove.
import { PrismaClient } from '@prisma/client'
import { randomBytes, scryptSync } from 'node:crypto'

const prisma = new PrismaClient()
const CLEAN = process.argv.includes('--clean')
const SEED_EMAIL_DOMAIN = 'seed.iquote.test'

const day = (n) => new Date(Date.now() - n * 24 * 60 * 60 * 1000)

function seedPasswordHash() {
  const salt = randomBytes(16).toString('hex')
  return `scrypt$${salt}$${scryptSync(randomBytes(24).toString('hex'), salt, 64).toString('hex')}`
}

const flows = [
  {
    buyer: 'seed-test-lakeside-academy',
    supplier: 'seed-test-office-hub',
    rfqId: 'seed-rfq-lakeside-furniture',
    rfqTitle: 'Classroom furniture for term 2',
    category: 'Furniture',
    items: [['Student desk and chair set', 45, 11800], ['Bookshelf, 5 tier', 12, 22500]],
    poNumber: 'PO-SEED-0001',
    dispute: {
      type: 'QUALITY',
      description:
        'Eight of the 45 desk and chair sets arrived with damaged frames and the supplier has not replaced them within the agreed window.',
      status: 'OPEN',
      messages: [
        ['buyer', 'We received the delivery on Monday. Eight desk and chair sets have damaged frames and chipped surfaces. Photos attached to the original ticket.'],
        ['supplier', 'We have logged the damaged units with our dispatch team and will confirm a replacement date within two working days.'],
        ['buyer', 'Please confirm the replacement date, our term starts next week and we cannot delay the classroom setup.'],
      ],
    },
  },
  {
    buyer: 'seed-test-vertex-clinics',
    supplier: 'seed-test-classroom-co',
    rfqId: 'seed-rfq-vertex-furniture',
    rfqTitle: 'Consultation room fit-out',
    category: 'Furniture',
    items: [['Examination couch', 6, 48000], ['Instrument trolley, stainless', 4, 32000]],
    poNumber: 'PO-SEED-0002',
    dispute: {
      type: 'DELAY',
      description:
        'Delivery is now nine days past the required-by date agreed on the purchase order and the items are needed for a clinic opening.',
      status: 'UNDER_REVIEW',
      messages: [
        ['buyer', 'The purchase order required delivery before the 10th. There is no confirmed delivery date and we open on Monday.'],
        ['supplier', 'Stock for the examination couches finished late. We are aiming for delivery at the end of next week.'],
      ],
    },
  },
  {
    buyer: 'seed-test-vertex-clinics',
    supplier: 'seed-test-classroom-co',
    rfqId: 'seed-rfq-vertex-consumables',
    rfqTitle: 'Clinic consumables restock',
    category: 'Medical supplies',
    items: [['Examination gloves, box of 100', 80, 1150]],
    poNumber: 'PO-SEED-0003',
    dispute: {
      type: 'OTHER',
      description:
        'Invoice totals do not match the amounts agreed on the purchase order and the difference has not been explained.',
      status: 'RESOLVED',
      messages: [
        ['buyer', 'The invoice total is higher than the purchase order total by KES 9,200. Please explain the difference.'],
        ['supplier', 'The difference is the delivery charge for the out-of-town run, which was not itemised on the purchase order.'],
        ['buyer', 'Understood, the invoice is accepted on that basis.'],
      ],
    },
  },
]

async function ensureUser(name, email) {
  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } })
  if (existing) return existing.id
  const created = await prisma.user.create({
    data: { name, email, passwordHash: seedPasswordHash(), teamRole: 'OWNER', emailVerifiedAt: new Date() },
    select: { id: true },
  })
  return created.id
}

async function main() {
  if (CLEAN) {
    const removed = await prisma.marketplaceDispute.deleteMany({ where: { id: { startsWith: 'seed-dispute-' } } })
    console.log(`Removed ${removed.count} seeded disputes.`)
    return
  }

  console.log('Seeding marketplace buying flow...\n')

  for (const flow of flows) {
    const buyerOrg = await prisma.organisation.findUnique({ where: { subdomain: flow.buyer }, select: { id: true, name: true } })
    const supplierOrg = await prisma.organisation.findUnique({ where: { subdomain: flow.supplier }, select: { id: true, name: true } })
    if (!buyerOrg || !supplierOrg) {
      console.log(`  SKIPPED ${flow.rfqId}: workspace not found`)
      continue
    }

    const supplierProfile = await prisma.marketplaceProfile.findUnique({ where: { organisationId: supplierOrg.id }, select: { id: true } })
    if (!supplierProfile) {
      console.log(`  SKIPPED ${flow.rfqId}: supplier has no marketplace profile`)
      continue
    }

    const buyerOwner = await prisma.user.findFirst({ where: { activeOrganisationId: buyerOrg.id }, select: { id: true, name: true, email: true } })
    const supplierOwner = await prisma.user.findFirst({ where: { activeOrganisationId: supplierOrg.id }, select: { id: true, name: true, email: true } })
    if (!buyerOwner || !supplierOwner) {
      console.log(`  SKIPPED ${flow.rfqId}: owner not found`)
      continue
    }

    const subtotal = flow.items.reduce((sum, [, qty, price]) => sum + qty * price, 0)
    const taxTotal = Math.round(subtotal * 0.16 * 100) / 100
    const total = Math.round((subtotal + taxTotal) * 100) / 100
    const createdAt = day(14)

    // RFQ
    await prisma.rFQ.upsert({
      where: { id: flow.rfqId },
      update: { title: flow.rfqTitle },
      create: {
        id: flow.rfqId,
        organisationId: buyerOrg.id,
        title: flow.rfqTitle,
        description: `Seeded request for ${flow.category.toLowerCase()} supply.`,
        category: flow.category,
        location: 'Nairobi',
        currency: 'KES',
        budgetAmount: total,
        budgetVisible: true,
        status: 'AWARDED',
        deadline: day(10),
        createdAt,
        updatedAt: createdAt,
      },
    })

    // Invitation to the supplier
    const invitationId = `seed-invitation-${flow.rfqId}`
    await prisma.rFQInvitation.upsert({
      where: { id: invitationId },
      update: { status: 'ACCEPTED' },
      create: {
        id: invitationId,
        rfqId: flow.rfqId,
        supplierOrgId: supplierOrg.id,
        supplierProfileId: supplierProfile.id,
        status: 'ACCEPTED',
        sentAt: createdAt,
        respondedAt: createdAt,
        acceptedAt: createdAt,
        createdBy: buyerOwner.id,
      },
    })

    // Supplier proposal
    const proposalId = `seed-proposal-${flow.rfqId}`
    await prisma.marketplaceProposal.upsert({
      where: { id: proposalId },
      update: { total, subtotal, taxTotal },
      create: {
        id: proposalId,
        rfqId: flow.rfqId,
        supplierOrgId: supplierOrg.id,
        invitationId,
        status: 'ACCEPTED',
        lineItems: flow.items.map(([description, quantity, unitPrice]) => ({ description, quantity, unitPrice, total: Math.round(quantity * unitPrice * 100) / 100 })),
        notes: 'Proposal submitted through the marketplace.',
        currency: 'KES',
        subtotal,
        taxTotal,
        total,
        submittedAt: createdAt,
        createdAt,
        updatedAt: createdAt,
      },
    })

    // Purchase order
    const poId = `seed-po-${flow.poNumber}`
    await prisma.purchaseOrder.upsert({
      where: { id: poId },
      update: { total, subtotal, taxTotal },
      create: {
        id: poId,
        organisationId: buyerOrg.id,
        rfqId: flow.rfqId,
        supplierOrgId: supplierOrg.id,
        proposalId,
        poNumber: flow.poNumber,
        status: 'ISSUED',
        lineItems: flow.items.map(([description, quantity, unitPrice]) => ({ description, quantity, unitPrice, total: Math.round(quantity * unitPrice * 100) / 100 })),
        currency: 'KES',
        subtotal,
        taxTotal,
        total,
        notes: 'Seeded purchase order.',
        deliveryAddress: 'Nairobi, Kenya',
        requiredBy: day(4),
        issuedAt: createdAt,
        createdAt,
        updatedAt: createdAt,
      },
    })

    // The dispute
    const disputeId = `seed-dispute-${flow.poNumber}`
    await prisma.marketplaceDispute.upsert({
      where: { id: disputeId },
      update: { status: flow.dispute.status, description: flow.dispute.description },
      create: {
        id: disputeId,
        purchaseOrderId: poId,
        raisedByOrganisationId: buyerOrg.id,
        raisedByUserId: buyerOwner.id,
        type: flow.dispute.type,
        description: flow.dispute.description,
        status: flow.dispute.status,
        resolvedAt: flow.dispute.status === 'RESOLVED' ? day(2) : null,
        createdAt: day(6),
        updatedAt: day(2),
      },
    })

    // Thread messages, alternating between buyer and supplier.
    await prisma.marketplaceDisputeMessage.deleteMany({ where: { disputeId } })
    for (const [index, [side, body]] of flow.dispute.messages.entries()) {
      const author = side === 'buyer' ? buyerOwner : supplierOwner
      const authorOrg = side === 'buyer' ? buyerOrg : supplierOrg
      await prisma.marketplaceDisputeMessage.create({
        data: {
          disputeId,
          authorUserId: author.id,
          authorOrganisationId: authorOrg.id,
          authorName: author.name,
          authorRole: side === 'buyer' ? 'BUYER' : 'SUPPLIER',
          body,
          createdAt: day(6 - index),
        },
      })
    }

    console.log(`  ${flow.poNumber} ${flow.dispute.status.padEnd(13)} ${flow.dispute.type.padEnd(9)} ${flow.rfqTitle}`)
  }

  const disputes = await prisma.marketplaceDispute.groupBy({ by: ['status'], _count: true })
  console.log(`\nDisputes now: ${disputes.map((d) => `${d.status}=${d._count}`).join(", ")}`)
  console.log(`Purchase orders: ${await prisma.purchaseOrder.count()}`)
  console.log(`RFQs: ${await prisma.rFQ.count()}`)
}

main()
  .catch((error) => {
    console.error('Seed failed:', error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
