import pkg from '@prisma/client'
import { getLegacyIndustryPackDefinitions } from './industry-packs.js'

const { PrismaClient } = pkg
const prisma = new PrismaClient()

async function main() {
  const definitions = getLegacyIndustryPackDefinitions()
  for (const [sortOrder, definition] of definitions.entries()) {
    // `update` used to be `{}`, which meant keywords edited in this file never reached
    // packs that already existed — the exact gap that left "healthcare" unmapped in
    // production. Only keywords and sortOrder are refreshed: pack name and services
    // may have been edited by a workspace owner through the superadmin editor, and the
    // seed script must not overwrite those.
    const pack = await prisma.industryPack.upsert({
      where: { slug: definition.slug },
      update: {
        matchKeywords: definition.matchKeywords,
        sortOrder,
      },
      create: {
        slug: definition.slug,
        name: definition.name,
        matchKeywords: definition.matchKeywords,
        sortOrder,
        items: {
          create: definition.services.map((item, itemOrder) => ({
            name: item.name,
            category: item.category,
            subcategory: item.subcategory,
            kind: item.kind,
            unit: item.unit,
            defaultPrice: item.defaultPrice ?? 0,
            description: item.description,
            publisher: item.publisher,
            gradeLevel: item.gradeLevel,
            source: 'SYSTEM',
            sortOrder: itemOrder,
          })),
        },
        templates: {
          create: definition.templates.map((template) => ({
            name: template.name,
            description: template.description,
            workflow: template.workflow,
            lineItems: template.lineItems,
            defaultNotes: template.defaultNotes,
            defaultTerms: template.defaultTerms,
          })),
        },
      },
    })
    const [itemCount, templateCount] = await Promise.all([
      prisma.industryPackItem.count({ where: { packId: pack.id } }),
      prisma.industryPackTemplate.count({ where: { packId: pack.id } }),
    ])
    if (!itemCount) await prisma.industryPackItem.createMany({ data: definition.services.map((item, itemOrder) => ({ packId: pack.id, name: item.name, category: item.category, subcategory: item.subcategory, kind: item.kind, unit: item.unit, defaultPrice: item.defaultPrice ?? 0, description: item.description, publisher: item.publisher, gradeLevel: item.gradeLevel, source: 'SYSTEM', sortOrder: itemOrder })) })
    if (!templateCount) await prisma.industryPackTemplate.createMany({ data: definition.templates.map((template) => ({ packId: pack.id, name: template.name, description: template.description, workflow: template.workflow, lineItems: template.lineItems, defaultNotes: template.defaultNotes, defaultTerms: template.defaultTerms })) })
  }
  console.log(`Seeded metadata for ${definitions.length} industry packs.`)
}

main()
  .catch((error: unknown) => {
    console.error('Could not seed industry packs.', error)
    process.exitCode = 1
  })
  .finally(async () => prisma.$disconnect())
