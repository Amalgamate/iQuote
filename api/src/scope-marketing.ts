// Public marketing copy for each scope, keyed by industry-pack slug.
//
// The *list* of industries on the website is live: it comes from the active
// IndustryPack rows, so switching a pack off in the admin removes its tile.
// This file only supplies the words and grouping for a pack that is live.
// A live pack with no entry here still gets a tile (generic copy), so adding a
// pack never breaks the site; add an entry to give it proper copy.

export type ScopeAudience = 'supplier' | 'institution'

export type ScopeMarketingCopy = {
  /** Directory section heading. */
  group: string
  /** Single glyph for the tile. */
  icon: string
  summary: string
  examples: [string, string, string]
  /** "Title · detail" sample shown on the detail page. */
  quote: string
  /** Shown on the home page tile strip. */
  featured?: boolean
  audience: ScopeAudience
}

const BUILD = 'Build & repair'
const SHOPS = 'Shops & supply'
const FOOD = 'Food, events & creative'
const PERSONAL = 'Personal & vehicle services'
const INSTITUTIONS = 'For institutions'

export const SCOPE_MARKETING: Record<string, ScopeMarketingCopy> = {
  handyman: { group: BUILD, icon: '⚒', audience: 'supplier', summary: 'Price the visit, labour and materials for repairs and small jobs, with a photo-backed request from the customer.', examples: ['Fixtures, hinges and shelving', 'Leaks, locks and small repairs', 'Assembly and installation'], quote: 'Kitchen repairs · tap, hinge, two shelves, labour' },
  plumbing: { group: BUILD, icon: '◉', audience: 'supplier', featured: true, summary: 'Quote installations, repairs and maintenance visits with the right detail on fittings and labour.', examples: ['Pipework and fittings', 'Leak detection and repair', 'Water tanks, pumps and heaters'], quote: 'Water tank installation · 2,000 L tank, pump, fittings, labour' },
  electrical: { group: BUILD, icon: 'ϟ', audience: 'supplier', featured: true, summary: 'Show equipment, wiring, installation, testing and handover as one customer-ready quote.', examples: ['Repairs and rewiring', 'Solar and backup power', 'Lighting and security installation'], quote: 'Backup power · inverter, batteries, cabling, setup' },
  cleaning: { group: BUILD, icon: '✳', audience: 'supplier', summary: 'Set out one-off or recurring services, property size, visit frequency and what is included.', examples: ['Home and office cleaning', 'Deep cleaning and move-outs', 'Maintenance contracts'], quote: 'Office cleaning · 3 visits weekly, supplies included' },
  construction: { group: BUILD, icon: '⌂', audience: 'supplier', featured: true, summary: 'Price projects with clear scopes, materials, labour, milestones and payment terms.', examples: ['Renovation and fit-out works', 'Material supply and installation', 'Repairs and site work'], quote: 'Bathroom renovation · tiles, plumbing, labour, waste removal' },

  retail: { group: SHOPS, icon: '▦', audience: 'supplier', featured: true, summary: 'Turn customer product lists into itemised offers with quantities, variants and delivery.', examples: ['General and specialist retail', 'Wholesale and distribution', 'Corporate and bulk orders'], quote: 'Office supplies · stationery, consumables, delivery' },
  bookshop: { group: SHOPS, icon: '▱', audience: 'supplier', featured: true, summary: 'Turn a school booklist into a priced quote by title, with stock and publisher detail.', examples: ['School booklists', 'Stationery and exercise books', 'Institutional book supply'], quote: 'Form 2 booklist · set books, exercise books, stationery' },
  hardware: { group: SHOPS, icon: '⚙', audience: 'supplier', summary: 'Price building materials, tools and fittings from a customer order list, with delivery.', examples: ['Building materials', 'Tools and fixings', 'Site delivery orders'], quote: 'Site supplies · cement, iron sheets, tools, delivery' },
  pharmacy: { group: SHOPS, icon: '✚', audience: 'supplier', summary: 'Quote approved medicines and supplies by item and quantity for clinics and individual orders.', examples: ['Prescription and OTC orders', 'Clinic restocks', 'Medical consumables'], quote: 'Clinic restock · gloves, dressings, disinfectant' },

  restaurant: { group: FOOD, icon: '◍', audience: 'supplier', summary: 'Present menus, guest counts, service dates and optional extras for catering and food orders.', examples: ['Event and corporate catering', 'Bulk and recurring orders', 'Menu packages'], quote: 'Corporate lunch · catering for 80, service, equipment' },
  events: { group: FOOD, icon: '✦', audience: 'supplier', featured: true, summary: 'Present packages, guest counts, dates, venue needs and optional extras in one quote.', examples: ['Weddings and receptions', 'Corporate events', 'Hire and decor'], quote: 'Wedding package · venue decor, hire, coordination' },
  photography: { group: FOOD, icon: '◎', audience: 'supplier', summary: 'Break shoots into sessions, deliverables, editing and usage terms the client can approve.', examples: ['Event and portrait sessions', 'Product photography', 'Editing and albums'], quote: 'Product shoot · half-day session, edits, usage licence' },
  printing: { group: FOOD, icon: '▤', audience: 'supplier', summary: 'Price print runs by size, quantity, stock and finishing, with turnaround stated up front.', examples: ['Banners and signage', 'Branded merchandise', 'Stationery and packaging'], quote: 'Launch kit · 1,000 T-shirts, 3 roll-up banners' },

  salon: { group: PERSONAL, icon: '✿', audience: 'supplier', summary: 'Share service packages, bookings and occasion plans with clear timing and pricing.', examples: ['Hair and beauty services', 'Bridal and occasion packages', 'Group bookings'], quote: 'Bridal preparation · trial, styling, makeup, travel' },
  tailoring: { group: PERSONAL, icon: '✂', audience: 'supplier', summary: 'Quote made-to-measure garments and alterations by item, fabric and fitting schedule.', examples: ['Made-to-measure garments', 'Uniforms and bulk orders', 'Alterations'], quote: 'Uniform order · 40 shirts, 40 trousers, fittings' },
  auto_repair: { group: PERSONAL, icon: '↗', audience: 'supplier', featured: true, summary: 'Show parts, labour and diagnostics clearly so the vehicle owner can approve the work.', examples: ['Servicing and repairs', 'Parts and tyre supply', 'Diagnostics'], quote: 'Vehicle service · filters, oil, inspection, labour' },

  government: { group: INSTITUTIONS, icon: '▲', audience: 'institution', summary: 'Raise requisitions, compare supplier quotes and keep approvals and budgets in one place.', examples: ['Departmental requisitions', 'Supplier comparison', 'Approval and budget tracking'], quote: 'Office requisition · furniture, stationery, delivery' },
  ngo: { group: INSTITUTIONS, icon: '❋', audience: 'institution', summary: 'Request quotes for programme needs and compare supplier proposals against a budget.', examples: ['Programme supply requests', 'Supplier proposals', 'Budget-aware approvals'], quote: 'Field programme · supplies for 12 sites' },
  university: { group: INSTITUTIONS, icon: '◈', audience: 'institution', summary: 'Let departments request supplies and services, then compare and approve supplier quotes.', examples: ['Department requests', 'Equipment and supplies', 'Approval workflows'], quote: 'Lab supplies · consumables, equipment, delivery' },
  school: { group: INSTITUTIONS, icon: '▱', audience: 'institution', summary: 'Request supplies and services for a school and compare quotes before you approve.', examples: ['Stationery and books', 'Furniture and equipment', 'Term supply requests'], quote: 'Classroom pack · exercise books, pens, rulers, 30 learners' },
  hospital: { group: INSTITUTIONS, icon: '✚', audience: 'institution', summary: 'Request medical and facility supplies, compare supplier quotes and track approvals.', examples: ['Medical supplies', 'Facility maintenance', 'Restock requests'], quote: 'Ward restock · gloves, dressings, disinfectant' },
}

export type ScopeCatalogueEntry = {
  slug: string
  name: string
  group: string
  icon: string
  summary: string
  examples: string[]
  quote: string
  featured: boolean
  audience: ScopeAudience
}

const GENERIC_GROUP = 'More industries'

/**
 * Join the live packs to their marketing copy. Order follows the packs'
 * sortOrder, so the admin controls tile order too.
 */
export function publicScopeCatalogue(packs: Array<{ slug: string; name: string }>): ScopeCatalogueEntry[] {
  return packs.map((pack) => {
    const copy = SCOPE_MARKETING[pack.slug]
    if (copy) return { slug: pack.slug, name: pack.name, ...copy, featured: Boolean(copy.featured) }
    return {
      slug: pack.slug,
      name: pack.name,
      group: GENERIC_GROUP,
      icon: '◆',
      summary: `Prepare and share clear quotes for ${pack.name.toLowerCase()} work.`,
      examples: ['Itemised quotes', 'One customer review link', 'Approval and follow-up'],
      quote: `${pack.name} · scope, items, price`,
      featured: false,
      audience: 'supplier' as const,
    }
  })
}

/** Old marketing slugs that were published before tiles followed scope slugs. */
export const LEGACY_INDUSTRY_SLUGS: Record<string, string> = {
  'electrical-solar': 'electrical',
  'cleaning-facilities': 'cleaning',
  'retail-wholesale': 'retail',
  'education-supplies': 'bookshop',
  'health-wellness': 'pharmacy',
  'beauty-personal-care': 'salon',
  'automotive-transport': 'auto_repair',
  'events-hospitality': 'events',
}
