// One-time data normalization for institution profile types.
// Local: cd api && node --env-file=.env scripts/normalize-institution-types.mjs
// Production: do NOT run automatically. Operator review and a planned migration are required.
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()
function canonicalize(value) {
  const text = String(value ?? '').trim().toLowerCase()
  if (text.includes('gov')) return 'GOVERNMENT'
  if (['ngo', 'non-profit', 'nonprofit', 'charity'].some((term) => text.includes(term))) return 'NGO'
  if (text.includes('univers') || text.includes('college')) return 'UNIVERSITY'
  if (text.includes('school')) return 'SCHOOL'
  if (text.includes('hospital') || text.includes('clinic') || text.includes('health')) return 'HOSPITAL'
  return 'CORPORATE'
}

try {
  const profiles = await prisma.institutionProfile.findMany({ select: { id: true, organisationId: true, institutionType: true } })
  let changed = 0
  for (const profile of profiles) {
    const canonical = canonicalize(profile.institutionType)
    if (canonical === profile.institutionType) continue
    await prisma.institutionProfile.update({ where: { id: profile.id }, data: { institutionType: canonical } })
    console.log(`${profile.organisationId}: ${JSON.stringify(profile.institutionType)} -> ${canonical}`)
    changed += 1
  }
  console.log(`Normalized ${changed} of ${profiles.length} institution profile(s).`)
} finally {
  await prisma.$disconnect()
}
