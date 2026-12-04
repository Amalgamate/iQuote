import { describe, expect, it } from 'vitest'
import {
  SCOPES,
  publicScopeSummary,
  resolveScopeForBusiness,
  scopeByRequestSlug,
  scopeBySlug,
} from '../src/scope-forms.js'

describe('scope registry', () => {
  it('covers every industry pack scope', () => {
    expect(SCOPES.length).toBeGreaterThanOrEqual(20)
  })

  it('has unique slugs and request slugs', () => {
    const slugs = SCOPES.map((scope) => scope.slug)
    const requestSlugs = SCOPES.map((scope) => scope.requestSlug)
    expect(new Set(slugs).size).toBe(slugs.length)
    expect(new Set(requestSlugs).size).toBe(requestSlugs.length)
  })

  it('keeps every public form short: at most three required fields', () => {
    for (const scope of SCOPES) {
      const required = scope.fields.filter((field) => field.required)
      expect(required.length, `${scope.slug} asks too much up front`).toBeLessThanOrEqual(3)
    }
  })

  it('always requires a name and a phone, and never requires the detail box', () => {
    for (const scope of SCOPES) {
      const requiredKeys = scope.fields.filter((field) => field.required).map((field) => field.key)
      expect(requiredKeys, scope.slug).toContain('contactName')
      expect(requiredKeys, scope.slug).toContain('phone')
      // A required free-text box is the single biggest drop-off on a public form.
      expect(scope.detailRequired, `${scope.slug} requires the detail box`).toBe(false)
    }
  })

  it('gives every scope usable prompt copy', () => {
    for (const scope of SCOPES) {
      expect(scope.label.length, scope.slug).toBeGreaterThan(2)
      expect(scope.requestNoun.length, scope.slug).toBeGreaterThan(2)
      expect(scope.replyGuidance.length, scope.slug).toBeGreaterThan(10)
      expect(scope.detailPlaceholder.length, scope.slug).toBeGreaterThan(5)
      expect(scope.heroIcon.length, scope.slug).toBeGreaterThan(1)
    }
  })

  it('tells the customer what is missing when they send nothing', () => {
    for (const scope of SCOPES) {
      // Must read as a full sentence, not a stitched-together label.
      expect(scope.emptyRequestMessage.length, scope.slug).toBeGreaterThan(20)
      expect(scope.emptyRequestMessage, scope.slug).toMatch(/\.$/)
      expect(scope.emptyRequestMessage, scope.slug).not.toMatch(/^Please your/)
    }
  })

  it('declares a parser and at least one match field per scope', () => {
    for (const scope of SCOPES) {
      expect(['item-list', 'job-list', 'brief'], scope.slug).toContain(scope.parser)
      expect(scope.matchFields.length, scope.slug).toBeGreaterThan(0)
    }
  })
})

describe('scope lookup', () => {
  it('finds a scope by slug and by request slug', () => {
    expect(scopeBySlug('bookshop')?.requestSlug).toBe('booklist')
    expect(scopeByRequestSlug('booklist')?.slug).toBe('bookshop')
    expect(scopeByRequestSlug('plumbing')?.slug).toBe('plumbing')
  })

  it('normalises case and whitespace, and rejects unknown slugs', () => {
    expect(scopeBySlug('  BookShop ')?.slug).toBe('bookshop')
    expect(scopeBySlug('not-a-scope')).toBeNull()
    expect(scopeBySlug(null)).toBeNull()
    expect(scopeByRequestSlug(undefined)).toBeNull()
  })
})

describe('resolveScopeForBusiness', () => {
  it('lets explicit configuration win', () => {
    expect(resolveScopeForBusiness({ requestScope: 'pharmacy', businessType: 'Bookshop' }).slug).toBe('pharmacy')
  })

  it('infers the scope from the business type', () => {
    expect(resolveScopeForBusiness({ businessType: 'Bookshop & Stationery' }).slug).toBe('bookshop')
    expect(resolveScopeForBusiness({ businessType: 'Plumbing Services' }).slug).toBe('plumbing')
    expect(resolveScopeForBusiness({ businessType: 'Community Pharmacy' }).slug).toBe('pharmacy')
    expect(resolveScopeForBusiness({ businessType: 'Motor Garage' }).slug).toBe('auto_repair')
  })

  it('prefers the longest keyword so a specific pack beats a generic one', () => {
    // "bookshop" contains "book" but "bookshop" is longer and must win.
    expect(resolveScopeForBusiness({ businessType: 'Bookshop' }).slug).toBe('bookshop')
    // A medical centre is a hospital, not a pharmacy, despite "medical" vs "pharm".
    expect(resolveScopeForBusiness({ businessType: 'Medical Centre' }).slug).toBe('hospital')
  })

  it('reads service categories too', () => {
    expect(resolveScopeForBusiness({ businessType: 'General trader', serviceCategories: ['Tailoring'] }).slug).toBe('tailoring')
  })

  it('falls back to retail when nothing matches', () => {
    expect(resolveScopeForBusiness({ businessType: 'Something Unheard Of' }).slug).toBe('retail')
    expect(resolveScopeForBusiness({}).slug).toBe('retail')
  })
})

describe('publicScopeSummary', () => {
  it('exposes the form shape but no prompt internals', () => {
    const summary = publicScopeSummary(scopeBySlug('bookshop')!)
    expect(summary.slug).toBe('bookshop')
    expect(summary.requestSlug).toBe('booklist')
    expect(summary.fields.length).toBeGreaterThan(0)
    expect(Object.keys(summary)).not.toContain('replyGuidance')
    expect(Object.keys(summary)).not.toContain('matchFields')
    expect(Object.keys(summary)).not.toContain('parser')
  })
})
