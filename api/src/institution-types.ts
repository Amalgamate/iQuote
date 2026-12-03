export const INSTITUTION_TYPES = [
  'GOVERNMENT', 'NGO', 'UNIVERSITY', 'SCHOOL', 'HOSPITAL', 'CORPORATE',
] as const

export type InstitutionType = (typeof INSTITUTION_TYPES)[number]

export function canonicalInstitutionType(value: string | null | undefined): InstitutionType | null {
  const normalized = String(value ?? '').trim().toLowerCase()
  if (!normalized) return null
  if (INSTITUTION_TYPES.includes(normalized.toUpperCase() as InstitutionType)) return normalized.toUpperCase() as InstitutionType
  if (normalized.includes('gov')) return 'GOVERNMENT'
  if (normalized.includes('ngo') || normalized.includes('non-profit') || normalized.includes('nonprofit') || normalized.includes('charity')) return 'NGO'
  if (normalized.includes('univers') || normalized.includes('college') || normalized.includes('tertiary')) return 'UNIVERSITY'
  if (normalized.includes('school') || normalized.includes('education')) return 'SCHOOL'
  if (normalized.includes('hospital') || normalized.includes('clinic') || normalized.includes('health')) return 'HOSPITAL'
  return null
}

export function modulesForInstitutionType(type: string | null | undefined): string[] {
  const baseline = ['dashboard', 'quotes', 'customers', 'contacts', 'inbox', 'services', 'jobs', 'invoices', 'reports', 'team', 'settings']
  const normalized = canonicalInstitutionType(type)
  if (normalized && normalized !== 'CORPORATE') {
    return [...baseline, 'procurement', 'budgets', 'requisitions']
  }
  return [...baseline, 'marketplace', 'suppliers', 'restocking']
}
