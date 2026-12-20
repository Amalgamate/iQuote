import type { MarketplaceRole } from './MarketplaceSetup'

export type MarketplacePage =
  | 'marketplace'
  | 'marketplace-rfqs'
  | 'marketplace-applications'
  | 'marketplace-invitations'
  | 'marketplace-listings'
  | 'marketplace-purchase-orders'
  | 'marketplace-settings'

export type MarketplaceSectionPage = Exclude<MarketplacePage, 'marketplace'>
export type MarketplaceSection = { key: MarketplaceSectionPage; label: string }

const marketplacePages = new Set<string>([
  'marketplace',
  'marketplace-rfqs',
  'marketplace-applications',
  'marketplace-invitations',
  'marketplace-listings',
  'marketplace-purchase-orders',
  'marketplace-settings',
])

export function isMarketplacePage(page: string): page is MarketplacePage {
  return marketplacePages.has(page)
}

export function marketplaceSectionsForRole(role: MarketplaceRole): MarketplaceSection[] {
  const sections: MarketplaceSection[] = []
  if (role === 'BUYER' || role === 'BOTH') {
    sections.push({ key: 'marketplace-rfqs', label: 'RFQs' })
  }
  if (role === 'SUPPLIER' || role === 'BOTH') {
    sections.push(
      { key: 'marketplace-applications', label: 'My applications' },
      { key: 'marketplace-invitations', label: 'RFQ invitations' },
      { key: 'marketplace-listings', label: 'My listings' },
    )
  }
  sections.push(
    { key: 'marketplace-purchase-orders', label: 'Purchase Orders' },
    { key: 'marketplace-settings', label: 'Settings' },
  )
  return sections
}

export function marketplacePageAvailableForRole(page: MarketplacePage, role: MarketplaceRole): boolean {
  if (page === 'marketplace' || page === 'marketplace-purchase-orders' || page === 'marketplace-settings') return true
  if (page === 'marketplace-rfqs') return role === 'BUYER' || role === 'BOTH'
  return role === 'SUPPLIER' || role === 'BOTH'
}
