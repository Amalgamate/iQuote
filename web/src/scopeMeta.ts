// Client-side mirror of the server's scope registry, kept deliberately small.
//
// The server is the source of truth for forms and prompts. The web app only
// needs enough to label the inbox, build the public link, and open a quote from
// a request. Adding a scope on the server means adding one line here.

export interface ScopeMeta {
  slug: string
  label: string
  requestNoun: string
  lineNoun: string
  requestSlug: string
  /** Keywords that identify the scope from a business type. */
  keywords: string[]
}

export const SCOPE_META: ScopeMeta[] = [
  { slug: 'handyman', label: 'Handyman', requestNoun: 'job', lineNoun: 'job', requestSlug: 'handyman', keywords: ['handyman', 'home repair'] },
  { slug: 'plumbing', label: 'Plumbing', requestNoun: 'job', lineNoun: 'job', requestSlug: 'plumbing', keywords: ['plumb'] },
  { slug: 'electrical', label: 'Electrical', requestNoun: 'job', lineNoun: 'job', requestSlug: 'electrical', keywords: ['electric'] },
  { slug: 'cleaning', label: 'Cleaning', requestNoun: 'clean', lineNoun: 'service', requestSlug: 'cleaning', keywords: ['clean'] },
  { slug: 'construction', label: 'Construction', requestNoun: 'project', lineNoun: 'item', requestSlug: 'construction', keywords: ['construction', 'contract'] },
  { slug: 'retail', label: 'Retail', requestNoun: 'order', lineNoun: 'item', requestSlug: 'order', keywords: ['retail', 'product'] },
  { slug: 'bookshop', label: 'Bookshop', requestNoun: 'booklist', lineNoun: 'title', requestSlug: 'booklist', keywords: ['book', 'stationery', 'bookshop'] },
  { slug: 'hardware', label: 'Hardware', requestNoun: 'order', lineNoun: 'item', requestSlug: 'hardware-order', keywords: ['hardware', 'ironmonger'] },
  { slug: 'pharmacy', label: 'Pharmacy', requestNoun: 'order', lineNoun: 'item', requestSlug: 'medicine-order', keywords: ['pharm', 'chemist', 'drug'] },
  { slug: 'restaurant', label: 'Restaurant / catering', requestNoun: 'order', lineNoun: 'item', requestSlug: 'catering', keywords: ['restaurant', 'cater', 'food', 'cafe'] },
  { slug: 'auto_repair', label: 'Auto repair', requestNoun: 'job', lineNoun: 'job', requestSlug: 'car-repair', keywords: ['auto', 'garage', 'mechanic', 'car repair'] },
  { slug: 'salon', label: 'Salon', requestNoun: 'booking', lineNoun: 'service', requestSlug: 'salon-booking', keywords: ['salon', 'barber', 'beauty'] },
  { slug: 'tailoring', label: 'Tailoring', requestNoun: 'order', lineNoun: 'garment', requestSlug: 'tailoring', keywords: ['tailor', 'fashion', 'sew'] },
  { slug: 'printing', label: 'Printing', requestNoun: 'print job', lineNoun: 'print job', requestSlug: 'print-job', keywords: ['print'] },
  { slug: 'events', label: 'Events', requestNoun: 'event', lineNoun: 'item', requestSlug: 'event', keywords: ['event', 'wedding'] },
  { slug: 'photography', label: 'Photography', requestNoun: 'session', lineNoun: 'item', requestSlug: 'photo-session', keywords: ['photo'] },
  { slug: 'government', label: 'Public agency', requestNoun: 'requisition', lineNoun: 'item', requestSlug: 'requisition', keywords: ['government', 'ministry', 'agency', 'county', 'public sector'] },
  { slug: 'ngo', label: 'NGO', requestNoun: 'request', lineNoun: 'item', requestSlug: 'programme-request', keywords: ['ngo', 'non-profit', 'nonprofit', 'charity', 'foundation'] },
  { slug: 'university', label: 'University', requestNoun: 'request', lineNoun: 'item', requestSlug: 'department-request', keywords: ['university', 'college', 'tertiary', 'campus'] },
  { slug: 'school', label: 'School', requestNoun: 'request', lineNoun: 'item', requestSlug: 'school-request', keywords: ['school', 'academy', 'education institution'] },
  { slug: 'hospital', label: 'Health facility', requestNoun: 'request', lineNoun: 'item', requestSlug: 'supplies-request', keywords: ['hospital', 'clinic', 'health facility', 'medical centre'] },
]

export function scopeMeta(slug: string | null | undefined): ScopeMeta | null {
  if (!slug) return null
  return SCOPE_META.find((scope) => scope.slug === slug) ?? null
}

/**
 * Which scope this business works in. Longest keyword match wins, so
 * "bookshop" beats a generic "product" hit.
 */
export function scopeMetaForBusiness(businessType: string | null | undefined, requestScope?: string | null): ScopeMeta {
  const explicit = scopeMeta(requestScope)
  if (explicit) return explicit

  const haystack = (businessType ?? '').toLowerCase()
  let best: { scope: ScopeMeta; length: number } | null = null
  if (haystack.trim()) {
    for (const scope of SCOPE_META) {
      for (const keyword of scope.keywords) {
        if (haystack.includes(keyword) && (!best || keyword.length > best.length)) {
          best = { scope, length: keyword.length }
        }
      }
    }
  }
  return best?.scope ?? SCOPE_META.find((scope) => scope.slug === 'retail')!
}
