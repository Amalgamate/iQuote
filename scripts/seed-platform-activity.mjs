// Seeds realistic business activity so the superadmin Revenue and Subscriber
// report screens have data to show.
//
// Both screens deliberately exclude trial/simulated workspaces:
//   - Revenue   counts confirmed NCBA subscription payments (BillingPayment,
//               status PAID) belonging to workspaces whose subscription has
//               simulated = false, and ignores admin-recorded (MANUAL:) rows.
//   - Reports   aggregates Quote / Invoice / Payment rows whose subscription is
//               status ACTIVE and simulated = false.
//
// So this script promotes seeded workspaces to real, paid subscribers and then
// writes quotes, invoices and payments against them.
//
// Idempotent: every record carries a deterministic id, so re-running updates
// rather than duplicates. Run with --clean to remove everything it created.
import { PrismaClient } from '@prisma/client'
import { randomBytes, scryptSync } from 'node:crypto'

const prisma = new PrismaClient()
const CLEAN = process.argv.includes('--clean')
const SEED_TAG = '[TEST]'
const SEED_EMAIL_DOMAIN = 'seed.iquote.test'

function seedPasswordHash() {
  const salt = randomBytes(16).toString('hex')
  return `scrypt$${salt}$${scryptSync(randomBytes(24).toString('hex'), salt, 64).toString('hex')}`
}

const day = (n) => new Date(Date.now() - n * 24 * 60 * 60 * 1000)

// ---------------------------------------------------------------------------
// Subscriber workspaces. `subscriber` marks the ones promoted to paying plans;
// `trial` keeps a couple on trial so the screens show a realistic mix.
// ---------------------------------------------------------------------------
const workspaces = [
  {
    key: 'lakeside-academy',
    subdomain: 'seed-test-lakeside-academy',
    name: `${SEED_TAG} Lakeside Academy`,
    businessType: 'Education',
    email: 'procurement@lakesideacademy.test',
    phone: '+254700200201',
    ownerName: 'Lakeside Procurement',
    ownerEmail: 'seed-test-lakeside-academy@seed.iquote.test',
    plan: 'GROWTH',
    subscriber: true,
    currency: 'KES',
    taxRate: 16,
  },
  {
    key: 'vertex-clinics',
    subdomain: 'seed-test-vertex-clinics',
    name: `${SEED_TAG} Vertex Clinics Group`,
    businessType: 'Healthcare',
    email: 'admin@vertexclinics.test',
    phone: '+254700200202',
    ownerName: 'Vertex Admin',
    ownerEmail: 'seed-test-vertex-clinics@seed.iquote.test',
    plan: 'GROWTH',
    subscriber: true,
    currency: 'KES',
    taxRate: 16,
  },
  {
    key: 'office-hub',
    subdomain: 'seed-test-office-hub',
    name: `${SEED_TAG} Nairobi Office Hub`,
    businessType: 'Office supplies',
    email: 'sales@nairobiofficehub.test',
    phone: '+254700100101',
    ownerName: 'Office Hub Sales',
    ownerEmail: 'seed-test-office-hub@seed.iquote.test',
    plan: 'BUSINESS',
    subscriber: true,
    currency: 'KES',
    taxRate: 16,
  },
  {
    key: 'classroom-co',
    subdomain: 'seed-test-classroom-co',
    name: `${SEED_TAG} Classroom Co. Supplies`,
    businessType: 'Education supplies',
    email: 'orders@classroomco.test',
    phone: '+254700100102',
    ownerName: 'Classroom Co Orders',
    ownerEmail: 'seed-test-classroom-co@seed.iquote.test',
    plan: 'STARTER',
    subscriber: true,
    currency: 'KES',
    taxRate: 16,
  },
  {
    key: 'ogopa-studio',
    subdomain: 'seed-ogopakuntaka-workspace',
    name: 'Ogopa Kuntaka Studio',
    businessType: 'Creative studio',
    email: 'ogopakuntaka@gmail.com',
    phone: '+254700300301',
    ownerName: 'Ogopa Kuntaka',
    ownerEmail: 'ogopakuntaka@gmail.com',
    plan: 'GROWTH',
    subscriber: true,
    currency: 'KES',
    taxRate: 16,
    realUser: true,
  },
  {
    key: 'highland-paints',
    subdomain: 'seed-test-highland-paints',
    name: `${SEED_TAG} Highland Paints & Hardware`,
    businessType: 'Hardware and paints',
    email: 'quotes@highlandpaints.test',
    phone: '+254700100103',
    ownerName: 'Highland Quotes',
    ownerEmail: 'seed-test-highland-paints@seed.iquote.test',
    plan: 'STARTER',
    subscriber: false,
    currency: 'KES',
    taxRate: 16,
  },
]

const customers = [
  { key: 'lakeside-academy', name: 'Happy Cow Ltd', email: 'accounts@happycow.test', phone: '+254711000001' },
  { key: 'lakeside-academy', name: 'Riverside Medical Centre', email: 'procurement@riversidemed.test', phone: '+254711000002' },
  { key: 'vertex-clinics', name: 'Amani Health Group', email: 'finance@amanihealth.test', phone: '+254711000003' },
  { key: 'vertex-clinics', name: 'Sunrise Schools Trust', email: 'admin@sunrisetrust.test', phone: '+254711000004' },
  { key: 'office-hub', name: 'Tulip Ventures Ltd', email: 'billing@tulipventures.test', phone: '+254711000005' },
  { key: 'office-hub', name: 'Kibo Retail Stores', email: 'purchasing@kibostores.test', phone: '+254711000006' },
  { key: 'classroom-co', name: 'Greenfield Academy', email: 'supplies@greenfieldacademy.test', phone: '+254711000007' },
  { key: 'ogopa-studio', name: 'Splash Media Agency', email: 'accounts@splashmedia.test', phone: '+254711000008' },
]

// quote lines per workspace key
const quoteSpecs = [
  { key: 'lakeside-academy', customer: 'Happy Cow Ltd', daysAgo: 2, currency: 'KES', status: 'APPROVED', items: [['Classroom desks and chairs', 40, 4500], ['Whiteboard markers, box of 12', 20, 950]] },
  { key: 'lakeside-academy', customer: 'Riverside Medical Centre', daysAgo: 6, currency: 'KES', status: 'SENT', items: [['Examination gloves, box of 100', 60, 1200], ['Sanitiser, 5 litre', 25, 850]] },
  { key: 'vertex-clinics', customer: 'Amani Health Group', daysAgo: 3, currency: 'KES', status: 'APPROVED', items: [['Consultation room furniture set', 8, 68000], ['Privacy screen, 2 metre', 12, 4200]] },
  { key: 'vertex-clinics', customer: 'Sunrise Schools Trust', daysAgo: 9, currency: 'KES', status: 'EXPIRED', items: [['First aid kit refill', 30, 3200], ['Thermal scanner', 6, 18500]] },
  { key: 'office-hub', customer: 'Tulip Ventures Ltd', daysAgo: 1, currency: 'KES', status: 'APPROVED', items: [['A4 printing paper,ream', 120, 680], ['Toner cartridge, HP 26A', 15, 7200]] },
  { key: 'office-hub', customer: 'Kibo Retail Stores', daysAgo: 5, currency: 'KES', status: 'DRAFT', items: [['POS receipt rolls', 200, 240], ['Barcode scanner', 10, 14500]] },
  { key: 'classroom-co', customer: 'Greenfield Academy', daysAgo: 4, currency: 'KES', status: 'APPROVED', items: [['Student desk, single', 60, 12500], ['Storage cabinet, 2 door', 8, 38000]] },
  { key: 'ogopa-studio', customer: 'Splash Media Agency', daysAgo: 2, currency: 'KES', status: 'SENT', items: [['Brand identity design package', 1, 250000], ['Social media templates, 20 set', 1, 45000]] },
  { key: 'ogopa-studio', customer: 'Splash Media Agency', daysAgo: 8, currency: 'KES', status: 'APPROVED', items: [['Large format banner printing, per sqm', 45, 1200], ['Roll-up stand, 85x200', 6, 9500]] },
  { key: 'office-hub', customer: 'Tulip Ventures Ltd', daysAgo: 12, currency: 'KES', status: 'APPROVED', items: [['Ergonomic office chair', 25, 16500], ['Filing cabinet, 4 drawer', 10, 28000]] },
  { key: 'vertex-clinics', customer: 'Amani Health Group', daysAgo: 15, currency: 'KES', status: 'APPROVED', items: [['Hospital bed, adjustable', 6, 145000], ['IV pole, stainless', 12, 8900]] },
  { key: 'lakeside-academy', customer: 'Happy Cow Ltd', daysAgo: 21, currency: 'KES', status: 'APPROVED', items: [['Library books, set of 50', 12, 42000]] },
]

async function ensureOwner(ws) {
  const existing = await prisma.user.findUnique({ where: { email: ws.ownerEmail }, select: { id: true } })
  if (existing) return existing.id
  const created = await prisma.user.create({
    data: {
      name: ws.ownerName,
      email: ws.ownerEmail,
      passwordHash: seedPasswordHash(),
      teamRole: 'OWNER',
      emailVerifiedAt: new Date(),
    },
    select: { id: true },
  })
  return created.id
}

async function ensureOrg(ws) {
  const ownerId = await ensureOwner(ws)
  const org = await prisma.organisation.upsert({
    where: { subdomain: ws.subdomain },
    update: {
      name: ws.name,
      businessType: ws.businessType,
      email: ws.email,
      phone: ws.phone,
      country: 'Kenya',
      currency: ws.currency,
      defaultTaxRate: ws.taxRate,
    },
    create: {
      subdomain: ws.subdomain,
      name: ws.name,
      businessType: ws.businessType,
      email: ws.email,
      phone: ws.phone,
      country: 'Kenya',
      currency: ws.currency,
      quotePrefix: 'QT',
      defaultTaxRate: ws.taxRate,
      ownerId,
    },
  })
  await prisma.user.update({ where: { id: ownerId }, data: { activeOrganisationId: org.id } })
  await prisma.organisationMembership.upsert({
    where: { userId_organisationId: { userId: ownerId, organisationId: org.id } },
    update: { role: 'OWNER' },
    create: { userId: ownerId, organisationId: org.id, role: 'OWNER', invitedBy: 'seed-script' },
  })
  return { org, ownerId }
}

async function main() {
  if (CLEAN) {
    console.log('Removing seeded activity...')
    // Billing payments and activity are removed by cascading from the org.
    const orgs = await prisma.organisation.findMany({
      where: { OR: [{ name: { startsWith: SEED_TAG } }, { subdomain: { startsWith: 'seed-' } }] },
      select: { id: true, name: true, ownerId: true },
    })
    for (const org of orgs) {
      await prisma.user.updateMany({ where: { activeOrganisationId: org.id }, data: { activeOrganisationId: null } })
      await prisma.marketplaceProfile.deleteMany({ where: { organisationId: org.id } })
      await prisma.organisationMembership.deleteMany({ where: { organisationId: org.id } })
      try {
        await prisma.organisation.delete({ where: { id: org.id } })
        const owner = await prisma.user.findUnique({ where: { id: org.ownerId }, select: { email: true } })
        if (owner?.email.endsWith(`@${SEED_EMAIL_DOMAIN}`)) {
          await prisma.user.delete({ where: { id: org.ownerId } }).catch(() => {})
        }
        console.log(`  removed ${org.name ?? org.id}`)
      } catch (error) {
        console.log(`  SKIPPED ${org.name ?? org.id}: ${error.code ?? error.message}`)
      }
    }
    return
  }

  console.log('Seeding business activity...\n')

  // --- Workspaces, subscriptions and provider payments ---------------------
  const orgByKey = new Map()
  for (const ws of workspaces) {
    const { org, ownerId } = await ensureOrg(ws)
    orgByKey.set(ws.key, { ws, org, ownerId })

    const periodEndsAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
    const trialEndsAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000)

    await prisma.subscription.upsert({
      where: { organisationId: org.id },
      update: {
        plan: ws.plan,
        // Paying workspaces become real subscribers (simulated false), which is
        // what the Revenue and Reports screens filter on.
        status: ws.subscriber ? 'ACTIVE' : 'TRIALING',
        simulated: !ws.subscriber,
        currentPeriodEndsAt: ws.subscriber ? periodEndsAt : null,
        trialEndsAt,
      },
      create: {
        organisationId: org.id,
        plan: ws.plan,
        status: ws.subscriber ? 'ACTIVE' : 'TRIALING',
        simulated: !ws.subscriber,
        trialEndsAt,
        currentPeriodEndsAt: ws.subscriber ? periodEndsAt : null,
      },
    })

    if (ws.subscriber) {
      // A confirmed NCBA payment is what flips a workspace to a paying
      // subscriber, and it is the only thing Revenue counts.
      const key = `seed-billing-${ws.key}`
      await prisma.billingPayment.upsert({
        where: { idempotencyKey: key },
        update: { status: 'PAID', paidAt: day(20), amount: planAmount(ws.plan), plan: ws.plan },
        create: {
          organisationId: org.id,
          plan: ws.plan,
          amount: planAmount(ws.plan),
          currency: 'KES',
          phone: ws.phone,
          status: 'PAID',
          idempotencyKey: key,
          transactionId: `seed-txn-${ws.key}`,
          providerReference: `NCBA-SEED-${ws.key.toUpperCase()}`,
          statusDescription: 'Payment confirmed by NCBA.',
          paidAt: day(20),
          periodEndsAt,
        },
      })
      // A second, older payment so the revenue period filter has more than one
      // data point and the "activity over time" chart is not a single spike.
      const key2 = `seed-billing-${ws.key}-renewal`
      await prisma.billingPayment.upsert({
        where: { idempotencyKey: key2 },
        update: { status: 'PAID', paidAt: day(45), amount: planAmount(ws.plan), plan: ws.plan },
        create: {
          organisationId: org.id,
          plan: ws.plan,
          amount: planAmount(ws.plan),
          currency: 'KES',
          phone: ws.phone,
          status: 'PAID',
          idempotencyKey: key2,
          transactionId: `seed-txn-${ws.key}-renewal`,
          providerReference: `NCBA-SEED-${ws.key.toUpperCase()}-R`,
          statusDescription: 'Payment confirmed by NCBA.',
          paidAt: day(45),
          periodEndsAt: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000),
        },
      })
    }
    console.log(`  workspace ${ws.name} (${ws.plan}, ${ws.subscriber ? 'subscriber' : 'trial'})`)
  }

  // --- Customers ------------------------------------------------------------
  const customerByKey = new Map()
  for (const spec of customers) {
    const entry = orgByKey.get(spec.key)
    if (!entry) continue
    const { org, ownerId } = entry
    const id = `seed-customer-${spec.key}-${spec.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
    const customer = await prisma.customer.upsert({
      where: { id },
      update: { name: spec.name, email: spec.email, phone: spec.phone },
      create: {
        id,
        organisationId: org.id,
        ownerId,
        name: spec.name,
        email: spec.email,
        phone: spec.phone,
      },
    })
    customerByKey.set(`${spec.key}|${spec.name}`, customer)
  }
  console.log(`  ${customerByKey.size} customers`)

  // --- Quotes, invoices and payments ---------------------------------------
  let quoteCount = 0
  let invoiceCount = 0
  let paymentCount = 0

  for (const spec of quoteSpecs) {
    const entry = orgByKey.get(spec.key)
    if (!entry) continue
    const { org, ownerId } = entry
    const customer = customerByKey.get(`${spec.key}|${spec.customer}`)
    if (!customer) continue

    const subtotal = spec.items.reduce((sum, [, qty, price]) => sum + qty * price, 0)
    const taxTotal = Math.round(subtotal * (entry.ws.taxRate / 100) * 100) / 100
    const total = Math.round((subtotal + taxTotal) * 100) / 100
    const createdAt = day(spec.daysAgo)
    const quoteId = `seed-quote-${spec.key}-${spec.daysAgo}-${spec.customer.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`

    await prisma.quote.upsert({
      where: { id: quoteId },
      update: { total, subtotal, taxTotal, status: spec.status },
      create: {
        id: quoteId,
        organisationId: org.id,
        ownerId,
        customerId: customer.id,
        documentNumber: `QT-SEED-${String(quoteCount + 1).padStart(4, '0')}`,
        status: spec.status,
        currency: spec.currency,
        subtotal,
        taxTotal,
        total,
        notes: 'Seeded activity for platform reporting.',
        createdAt,
        updatedAt: createdAt,
      },
    })
    quoteCount++

    // Replace the line items for this quote so re-runs stay idempotent.
    await prisma.quoteLine.deleteMany({ where: { quoteId } })
    await prisma.quoteLine.createMany({
      data: spec.items.map(([description, quantity, unitPrice], index) => ({
        quoteId,
        description,
        quantity,
        unit: 'each',
        unitPrice,
        position: index,
      })),
    })

    // Approved quotes become invoices, and invoices get payments.
    if (spec.status !== 'APPROVED') continue

    const invoiceId = `seed-invoice-${quoteId}`
    const invoiceNumber = `INV-SEED-${String(invoiceCount + 1).padStart(4, '0')}`
    // Some invoices are fully settled, some partly paid, some still unpaid, so
    // the receivables column and invoice reconciliation have real variety.
    const paymentRatio = spec.daysAgo % 3 === 0 ? 0 : spec.daysAgo % 3 === 1 ? 0.5 : 1
    const amountPaid = Math.round(total * paymentRatio * 100) / 100
    const balanceDue = Math.round((total - amountPaid) * 100) / 100

    await prisma.invoice.upsert({
      where: { id: invoiceId },
      update: { total, subtotal, taxTotal, amountPaid, balanceDue },
      create: {
        id: invoiceId,
        organisationId: org.id,
        customerId: customer.id,
        sourceQuoteId: quoteId,
        invoiceNumber,
        status: balanceDue === 0 ? 'PAID' : paymentRatio > 0 ? 'PARTIALLY_PAID' : 'SENT',
        currency: spec.currency,
        subtotal,
        taxTotal,
        total,
        amountPaid,
        balanceDue,
        issueDate: createdAt,
        dueDate: new Date(createdAt.getTime() + 30 * 24 * 60 * 60 * 1000),
        createdAt,
        updatedAt: createdAt,
      },
    })
    invoiceCount++

    if (amountPaid > 0) {
      const paymentId = `seed-payment-${invoiceId}`
      await prisma.payment.upsert({
        where: { id: paymentId },
        update: { amount: amountPaid },
        create: {
          id: paymentId,
          receiptNumber: `RCT-SEED-${String(paymentCount + 1).padStart(4, '0')}`,
          invoiceId,
          organisationId: org.id,
          amount: amountPaid,
          currency: spec.currency,
          method: 'BANK_TRANSFER',
          reference: `SEED-REF-${paymentCount + 1}`,
          paymentDate: createdAt,
          receivedBy: 'seed-script',
          createdAt,
        },
      })
      paymentCount++
    }
  }

  console.log(`  ${quoteCount} quotes, ${invoiceCount} invoices, ${paymentCount} payments`)

  // --- Summary --------------------------------------------------------------
  const [subs, profiles, quotes, invoices, payments, billing] = await Promise.all([
    prisma.subscription.count({ where: { simulated: false, status: 'ACTIVE' } }),
    prisma.marketplaceProfile.count(),
    prisma.quote.count(),
    prisma.invoice.count(),
    prisma.payment.count(),
    prisma.billingPayment.count({ where: { status: 'PAID' } }),
  ])
  console.log('\nNow visible to the superadmin screens:')
  console.log(`  active non-simulated subscribers: ${subs}`)
  console.log(`  marketplace profiles:              ${profiles}`)
  console.log(`  quotes / invoices / payments:      ${quotes} / ${invoices} / ${payments}`)
  console.log(`  confirmed billing payments:        ${billing}`)
}

function planAmount(plan) {
  return plan === 'BUSINESS' ? 4500 : plan === 'GROWTH' ? 2500 : 1200
}

main()
  .catch((error) => {
    console.error('Seed failed:', error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
