import { describe, expect, it } from 'vitest'
import { canonicalInstitutionType, INSTITUTION_TYPES, modulesForInstitutionType } from '../src/institution-types.js'

describe('institution module mapping', () => {
  it('exposes the canonical institution set', () => {
    expect(INSTITUTION_TYPES).toEqual(['GOVERNMENT', 'NGO', 'UNIVERSITY', 'SCHOOL', 'HOSPITAL', 'CORPORATE'])
  })

  it.each(['GOVERNMENT', 'NGO', 'UNIVERSITY', 'SCHOOL', 'HOSPITAL'])('enables procurement for %s institutions', (type) => {
    const modules = modulesForInstitutionType(type)
    expect(modules).toEqual(expect.arrayContaining(['procurement', 'budgets', 'requisitions']))
    expect(modules).not.toContain('marketplace')
  })

  it.each([null, 'CORPORATE', 'Bookshop / Stationery'])('enables marketplace modules for non-institution type %s', (type) => {
    const modules = modulesForInstitutionType(type)
    expect(modules).toEqual(expect.arrayContaining(['marketplace', 'suppliers', 'restocking']))
    expect(modules).not.toContain('procurement')
  })

  it('recognizes institution types from existing business profile labels', () => {
    expect(canonicalInstitutionType('Public University')).toBe('UNIVERSITY')
    expect(canonicalInstitutionType('Community Hospital')).toBe('HOSPITAL')
    expect(canonicalInstitutionType('Retail Bookshop')).toBeNull()
  })
})
