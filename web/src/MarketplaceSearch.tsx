import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { publicApiUrl } from './api'

/**
 * Global marketplace search.
 *
 * Type-ahead over `GET /api/public/marketplace/search`, which returns three groups
 * capped at ten results in total. Debounced at 150 ms and cancelled on each new
 * keystroke, so a slow response can never overwrite a newer one.
 *
 * Two variants share all the logic: `nav` (compact, in the top bar) and `hero`
 * (large, in the landing hero). Keyboard: ↑/↓ move, Enter selects or submits, Esc closes.
 */

export type SearchSupplier = {
  orgId: string
  displayName: string
  description: string | null
  categories: string[]
  businessType: string | null
  country: string | null
  logoUrl: string | null
}
export type SearchCategory = { slug: string; name: string }
export type SearchProduct = {
  id: string
  supplierOrgId: string
  supplierName: string
  name: string
  category: string | null
  defaultPrice: number | null
}

type SearchResponse = {
  suppliers: SearchSupplier[]
  categories: SearchCategory[]
  products: SearchProduct[]
}

type Suggestion =
  | { kind: 'supplier'; id: string; label: string; detail: string; href: string }
  | { kind: 'category'; id: string; label: string; detail: string; href: string }
  | { kind: 'product'; id: string; label: string; detail: string; href: string }
  | { kind: 'all'; id: string; label: string; detail: string; href: string }

const DEBOUNCE_MS = 150
const MIN_QUERY = 2
const EMPTY: SearchResponse = { suppliers: [], categories: [], products: [] }

type Props = {
  variant?: 'nav' | 'hero'
  placeholder?: string
  autoFocus?: boolean
  /** Called when a suggestion is chosen. Defaults to navigating. */
  onSelect?: (suggestion: Suggestion) => void
  className?: string
}

export default function MarketplaceSearch({
  variant = 'nav',
  placeholder = 'Search suppliers, products, services...',
  autoFocus = false,
  onSelect,
  className,
}: Props) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchResponse>(EMPTY)
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)

  const inputRef = useRef<HTMLInputElement>(null)
  const listboxId = useId()
  const requestRef = useRef<AbortController | null>(null)
  const timerRef = useRef<number | undefined>(undefined)

  const trimmed = query.trim()

  useEffect(() => {
    window.clearTimeout(timerRef.current)
    requestRef.current?.abort()

    if (trimmed.length < MIN_QUERY) {
      setResults(EMPTY)
      setLoading(false)
      setActiveIndex(-1)
      return
    }

    setLoading(true)
    timerRef.current = window.setTimeout(() => {
      const controller = new AbortController()
      requestRef.current = controller
      fetch(publicApiUrl(`/api/public/marketplace/search?q=${encodeURIComponent(trimmed)}`), { signal: controller.signal })
        .then((response) => (response.ok ? response.json() : EMPTY))
        .then((data: Partial<SearchResponse>) => {
          setResults({ suppliers: data.suppliers ?? [], categories: data.categories ?? [], products: data.products ?? [] })
          setActiveIndex(-1)
        })
        .catch((error: unknown) => {
          if (error instanceof DOMException && error.name === 'AbortError') return
          setResults(EMPTY)
        })
        .finally(() => setLoading(false))
    }, DEBOUNCE_MS)

    return () => {
      window.clearTimeout(timerRef.current)
    }
  }, [trimmed])

  useEffect(() => () => {
    requestRef.current?.abort()
    window.clearTimeout(timerRef.current)
  }, [])

  const suggestions: Suggestion[] = (() => {
    if (trimmed.length < MIN_QUERY) return []
    const list: Suggestion[] = []
    for (const supplier of results.suppliers) {
      list.push({
        kind: 'supplier',
        id: `supplier:${supplier.orgId}`,
        label: supplier.displayName,
        detail: supplier.categories[0] ?? supplier.businessType ?? 'Verified supplier',
        href: `/suppliers/${supplier.orgId}`,
      })
    }
    for (const category of results.categories) {
      list.push({ kind: 'category', id: `category:${category.slug}`, label: category.name, detail: 'Category', href: `/marketplace/${category.slug}` })
    }
    for (const product of results.products) {
      list.push({
        kind: 'product',
        id: `product:${product.id}`,
        label: product.name,
        detail: `${product.supplierName}${product.category ? ` · ${product.category}` : ''}`,
        href: `/suppliers/${product.supplierOrgId}`,
      })
    }
    list.push({ kind: 'all', id: 'all', label: `See all results for “${trimmed}”`, detail: 'Suppliers · Categories · Products', href: `/marketplace/search?q=${encodeURIComponent(trimmed)}` })
    return list
  })()

  const go = useCallback((suggestion: Suggestion) => {
    setOpen(false)
    if (onSelect) onSelect(suggestion)
    else window.location.href = suggestion.href
  }, [onSelect])

  const submit = () => {
    if (trimmed.length < MIN_QUERY) return
    if (activeIndex >= 0 && suggestions[activeIndex]) return go(suggestions[activeIndex])
    go({ kind: 'all', id: 'all', label: trimmed, detail: '', href: `/marketplace/search?q=${encodeURIComponent(trimmed)}` })
  }

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setOpen(true)
      setActiveIndex((index) => (suggestions.length ? (index + 1) % suggestions.length : -1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((index) => (suggestions.length ? (index - 1 + suggestions.length) % suggestions.length : -1))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      submit()
    } else if (event.key === 'Escape') {
      setOpen(false)
      setActiveIndex(-1)
    }
  }

  const showPanel = open && trimmed.length >= MIN_QUERY
  const groups: Array<{ key: 'supplier' | 'category' | 'product'; heading: string }> = [
    { key: 'supplier', heading: 'Suppliers' },
    { key: 'category', heading: 'Categories' },
    { key: 'product', heading: 'Products' },
  ]

  // Grouped rows come first, then the "see all" row. Indexes are computed from
  // position in `suggestions` so the keyboard highlight and the mouse highlight
  // always agree.
  const optionIndex = (suggestion: Suggestion) => suggestions.findIndex((entry) => entry.id === suggestion.id)
  const seeAll = suggestions[suggestions.length - 1]
  const seeAllIndex = seeAll && seeAll.kind === 'all' ? suggestions.length - 1 : -1

  return (
    <div className={`ms-search ms-search--${variant}${className ? ` ${className}` : ''}`}>
      <form
        className="ms-search-form"
        onSubmit={(event) => { event.preventDefault(); submit() }}
        role="search"
      >
        <svg className="ms-search-icon" viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <circle cx="8.5" cy="8.5" r="5.5" />
          <path d="M17 17l-3.5-3.5" />
        </svg>
        <input
          ref={inputRef}
          type="search"
          className="ms-search-input"
          placeholder={placeholder}
          value={query}
          autoFocus={autoFocus}
          autoComplete="off"
          role="combobox"
          aria-expanded={showPanel}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={activeIndex >= 0 && suggestions[activeIndex] ? `${listboxId}-${activeIndex}` : undefined}
          onChange={(event) => { setQuery(event.target.value); setOpen(true) }}
          onFocus={() => setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 120)}
          onKeyDown={onKeyDown}
        />
        {loading && <span className="ms-search-spinner" aria-hidden="true" />}
      </form>

      {showPanel && (
        <div className="ms-search-panel" id={listboxId} role="listbox">
          {trimmed.length >= MIN_QUERY && results.suppliers.length === 0 && results.categories.length === 0 && results.products.length === 0 && !loading && (
            <p className="ms-search-empty">No matches yet. Try a different word, or describe what you need on the homepage.</p>
          )}
          {groups.map((group) => {
            const items = suggestions.filter((suggestion) => suggestion.kind === group.key)
            if (!items.length) return null
            return (
              <div className="ms-search-group" key={group.key}>
                <p className="ms-search-group-title">{group.heading}</p>
                {items.map((item) => {
                  const index = optionIndex(item)
                  return (
                    <button
                      key={item.id}
                      id={`${listboxId}-${index}`}
                      type="button"
                      role="option"
                      aria-selected={index === activeIndex}
                      className={`ms-search-option${index === activeIndex ? ' is-active' : ''}`}
                      onMouseDown={(event) => { event.preventDefault(); go(item) }}
                      onMouseEnter={() => setActiveIndex(index)}
                    >
                      <span className="ms-search-option-label">{item.label}</span>
                      <span className="ms-search-option-detail">{item.detail}</span>
                    </button>
                  )
                })}
              </div>
            )
          })}
          {seeAll && seeAll.kind === 'all' && (
            <button
              type="button"
              role="option"
              id={`${listboxId}-${seeAllIndex}`}
              aria-selected={seeAllIndex === activeIndex}
              className={`ms-search-all${seeAllIndex === activeIndex ? ' is-active' : ''}`}
              onMouseDown={(event) => { event.preventDefault(); go(seeAll) }}
              onMouseEnter={() => setActiveIndex(seeAllIndex)}
            >
              See all results for “{trimmed}” →
            </button>
          )}
        </div>
      )}
    </div>
  )
}
