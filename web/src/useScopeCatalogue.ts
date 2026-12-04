import { useEffect, useState } from 'react'
import { apiRequest } from './api'

export type Industry = {
  slug: string
  name: string
  group: string
  icon: string
  summary: string
  examples: string[]
  quote: string
  featured: boolean
  audience: 'supplier' | 'institution'
}

export type ScopeCatalogue = {
  scopes: Industry[]
  /** Old marketing slug -> current scope slug, for redirects. */
  legacySlugs: Record<string, string>
}

export type ScopeCatalogueState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; data: ScopeCatalogue }

// One request per page load, shared by every component that needs the list.
let cached: ScopeCatalogue | null = null
let inflight: Promise<ScopeCatalogue> | null = null

function loadCatalogue(): Promise<ScopeCatalogue> {
  if (cached) return Promise.resolve(cached)
  if (!inflight) {
    inflight = apiRequest<ScopeCatalogue>('/api/public/scopes')
      .then((data) => { cached = data; return data })
      .finally(() => { inflight = null })
  }
  return inflight
}

/** The live industry list. No static fallback: the site never shows invented tiles. */
export function useScopeCatalogue(): ScopeCatalogueState {
  const [state, setState] = useState<ScopeCatalogueState>(cached ? { status: 'ready', data: cached } : { status: 'loading' })
  useEffect(() => {
    if (cached) return
    let cancelled = false
    loadCatalogue()
      .then((data) => { if (!cancelled) setState({ status: 'ready', data }) })
      .catch(() => { if (!cancelled) setState({ status: 'error' }) })
    return () => { cancelled = true }
  }, [])
  return state
}
