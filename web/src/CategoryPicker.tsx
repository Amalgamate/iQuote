import { useEffect, useId, useMemo, useRef, useState } from 'react'

type Props = {
  /** Categories that may be picked for this item's kind, in the order the server returns them. */
  options: string[]
  value: string
  onChange: (value: string) => void
  /** Placeholder shown while nothing is selected. */
  placeholder?: string
  /** The field belongs to a form that validates it: a hidden required input blocks submit until a value is picked. */
  required?: boolean
  id?: string
  /** Shown inside the open menu when there is nothing to pick (e.g. no business type yet). */
  emptyLabel?: string
  /** Message shown under the field (e.g. why a category could not be saved). */
  error?: string
  /**
   * Names the field holds but that cannot be picked, with the reason (e.g. an old category
   * from another industry pack). The value is still shown, flagged, and listed last in the
   * menu as a non-selectable marker so it can be seen but not chosen.
   */
  flagged?: string[]
  /** Hint shown under the field while the value is flagged (or nothing is picked yet). */
  hint?: string
}

/**
 * Catalogue category picker for the item form: a searchable listbox drawn in the page instead
 * of a native `<select>`. It follows the two pickers already in the workspace — the customer
 * combobox (a text field filters the list) and `CountryFilter` (a real listbox the mouse and
 * the keyboard both drive).
 *
 * Keyboard: ArrowDown/ArrowUp move the highlight, Enter picks the highlighted option, Escape
 * closes the menu, and Tab leaves. Typing filters. A value only changes when an option is
 * picked, so free text can never become a category: a category the server would refuse
 * (a foreign pack, a category for the other kind) can never be selected.
 */
export default function CategoryPicker({ options, value, onChange, placeholder = 'Select a category', required = false, id, emptyLabel, error, flagged = [], hint }: Props) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeName, setActiveName] = useState<string | null>(null)
  // Set when the menu closes because an option was picked: the button only exists again
  // after the re-render, so focus is handed back to it from the effect below.
  const [focusAfterClose, setFocusAfterClose] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listId = useId()
  const errorId = `${listId}-error`
  const hintId = `${listId}-hint`
  const fieldId = id ?? `${listId}-button`
  const describedBy = [hint ? hintId : '', error ? errorId : ''].filter(Boolean).join(' ') || undefined

  // A flagged value (e.g. a category from another industry pack that an old item still
  // uses) is shown but never selectable: it is kept out of the list so the keyboard and
  // the filter never reach it, and the menu only shows it as a non-selectable marker.
  const flaggedValue = flagged.find((name) => name.toLowerCase() === value.trim().toLowerCase())
  const isFlagged = Boolean(flaggedValue)
  const menuItems = useMemo(() => {
    const byKey = new Map<string, string>()
    for (const name of options) {
      const key = name.toLowerCase()
      if (!byKey.has(key)) byKey.set(key, name)
    }
    // The item's legacy category (a custom one, not a pack category) stays pickable: the
    // server accepts it while the business has items under it. Matching is case-insensitive
    // so the list never shows two spellings of the same category.
    const current = value.trim()
    if (current && !isFlagged && !byKey.has(current.toLowerCase())) byKey.set(current.toLowerCase(), current)
    return [...byKey.values()]
  }, [options, value, isFlagged])

  const term = query.trim().toLowerCase()
  const filtered = useMemo(() => (term ? menuItems.filter((name) => name.toLowerCase().includes(term)) : menuItems), [menuItems, term])
  // While the menu is open the highlight is tracked by name (not index) so it survives
  // filtering changing the list under it.
  const activeIndex = activeName === null ? -1 : filtered.indexOf(activeName)
  const optionId = (name: string, index: number) => `${listId}-option-${index}-${name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`

  const close = () => {
    setOpen(false)
    setQuery('')
    setActiveName(null)
  }

  const openMenu = () => {
    setOpen(true)
    setQuery('')
    // Start on the saved category so Enter keeps it instead of silently switching to the
    // first one — unless that category is flagged and cannot be saved anyway.
    const saved = menuItems.find((name) => name.toLowerCase() === value.trim().toLowerCase())
    setActiveName(saved ?? menuItems[0] ?? null)
  }

  const pick = (name: string) => {
    onChange(name)
    close()
    setFocusAfterClose(true)
  }

  // The filter field only exists while the menu is open, so focus is placed on it after
  // the render that mounts it (not in the handler that opens it).
  useEffect(() => {
    if (open) inputRef.current?.focus()
  }, [open])

  // Close when the user clicks anywhere else.
  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) close()
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])

  // Keep the highlighted option in view when the list scrolls.
  useEffect(() => {
    if (!open || activeIndex < 0) return
    const name = filtered[activeIndex]
    if (name) document.getElementById(optionId(name, activeIndex))?.scrollIntoView({ block: 'nearest' })
    // optionId is derived from listId and the name; re-running on the name and index is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activeIndex, activeName, filtered.length])

  // Hand focus back to the button once a pick has closed the menu and the button is mounted again.
  useEffect(() => {
    if (open || !focusAfterClose) return
    buttonRef.current?.focus()
    setFocusAfterClose(false)
  }, [open, focusAfterClose])

  const move = (step: number) => {
    if (!filtered.length) return
    const next = activeIndex < 0 ? (step > 0 ? 0 : filtered.length - 1) : (activeIndex + step + filtered.length) % filtered.length
    setActiveName(filtered[next])
  }

  const onButtonKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!open) {
        openMenu()
        return
      }
      move(event.key === 'ArrowDown' ? 1 : -1)
      return
    }
    if ((event.key === 'Enter' || event.key === ' ') && open) {
      // While the menu is open Enter picks the highlighted option instead of submitting the form.
      event.preventDefault()
      const choice = activeIndex >= 0 ? filtered[activeIndex] : undefined
      if (choice) pick(choice)
      return
    }
    if (event.key === 'Escape' && open) {
      event.preventDefault()
      event.stopPropagation()
      close()
      return
    }
    // Any other printable key: open the menu and start filtering with that key.
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault()
      openMenu()
      setQuery(event.key)
    }
  }

  const onInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      move(event.key === 'ArrowDown' ? 1 : -1)
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      const choice = activeIndex >= 0 ? filtered[activeIndex] : undefined
      if (choice) pick(choice)
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      close()
      setFocusAfterClose(true)
      return
    }
    if (event.key === 'Tab') close()
  }

  const onInputChange = (text: string) => {
    setQuery(text)
    const needle = text.trim().toLowerCase()
    const next = needle ? menuItems.filter((name) => name.toLowerCase().includes(needle)) : menuItems
    setActiveName(next[0] ?? null)
  }

  return (
    <div className="combobox-container category-picker" ref={rootRef}>
      {open ? (
        <input
          ref={inputRef}
          id={fieldId}
          className="input-control combobox-input category-picker-input"
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeIndex >= 0 ? optionId(filtered[activeIndex], activeIndex) : undefined}
          aria-label={placeholder}
          aria-invalid={Boolean(error || isFlagged)}
          aria-describedby={describedBy}
          autoComplete="off"
          placeholder={placeholder}
          value={query}
          onKeyDown={onInputKeyDown}
          onChange={(event) => onInputChange(event.target.value)}
        />
      ) : (
        <button
          type="button"
          id={fieldId}
          ref={buttonRef}
          className={`input-control category-picker-button${value ? '' : ' is-placeholder'}${isFlagged ? ' is-flagged' : ''}`}
          aria-haspopup="listbox"
          aria-expanded={false}
          aria-invalid={Boolean(error || isFlagged)}
          aria-describedby={describedBy}
          onClick={openMenu}
          onKeyDown={onButtonKeyDown}
        >
          <span className="category-picker-value">{value || placeholder}</span>
          {isFlagged && <span className="category-picker-flag">Not available</span>}
          <span className="category-picker-caret" aria-hidden="true">▾</span>
        </button>
      )}
      {/* Keeps native form validation working: the chosen value (never free text) is the field's value. */}
      {required && <input type="hidden" name="category" value={value} />}
      {open && (
        <div className="combobox-dropdown category-picker-menu" role="listbox" id={listId} aria-label="Catalogue categories">
          {flaggedValue && (
            <div className="category-picker-flagged-item" aria-disabled="true">
              <span className="combobox-item-title">{flaggedValue}</span>
              <span className="muted-text">Not available for your business type</span>
            </div>
          )}
          {filtered.map((name, index) => (
            <div
              key={name}
              id={optionId(name, index)}
              role="option"
              aria-selected={name.toLowerCase() === value.trim().toLowerCase()}
              className={`combobox-item${name.toLowerCase() === value.trim().toLowerCase() ? ' active' : ''}${index === activeIndex ? ' is-keyboard-active' : ''}`}
              // mousedown (not click) keeps focus where it is so nothing closes the menu before the pick lands.
              onMouseDown={(event) => {
                event.preventDefault()
                pick(name)
              }}
            >
              <span className="combobox-item-title">{name}</span>
            </div>
          ))}
          {!flaggedValue && filtered.length === 0 && (
            <div className="combobox-item muted-text">{menuItems.length === 0 ? emptyLabel ?? 'No categories available' : `No category matches “${query.trim()}”`}</div>
          )}
        </div>
      )}
      {error ? <p className="workspace-field-error" id={errorId} role="alert">{error}</p> : hint ? <small className="field-hint category-picker-hint" id={hintId}>{hint}</small> : null}
    </div>
  )
}
