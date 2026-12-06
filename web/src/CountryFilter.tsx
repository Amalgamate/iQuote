import { useEffect, useId, useRef, useState } from 'react'

export type CountryRegion = { label: string; countries: string[] }

type Props = {
  regions: CountryRegion[]
  value: string
  onChange: (value: string) => void
  id: string
  label: string
}

/**
 * Country picker for the supplier directory.
 *
 * This replaces a native `<select>`. The native control rendered the regions
 * in an OS popup with its own scrollbar, which on a laptop screen showed
 * "All markets", East Africa, Other Africa, and then China, India, UAE and
 * Malaysia — with Japan and the whole of Europe below the popup's fold. It
 * looked like those markets were missing. They were not; the native popup was
 * simply taller than the space it was allowed.
 *
 * A real dropdown in the page keeps every region visible without a nested
 * scroll, and lets the regions be grouped the way the buyer thinks about them.
 */
export default function CountryFilter({ regions, value, onChange, id, label }: Props) {
  const [open, setOpen] = useState(false)
  const [openUp, setOpenUp] = useState(false)
  const [active, setActive] = useState(0)
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const listId = useId()

  // Flat list of every option, so arrow keys move through all of them in the
  // order they are shown, group headings included as separators.
  const options = regions.flatMap((region) => [
    { kind: 'group' as const, label: region.label },
    ...region.countries.map((name) => ({ kind: 'country' as const, value: name, label: name })),
  ])
  const countryIndexes = options
    .map((option, index) => (option.kind === 'country' ? index : -1))
    .filter((index) => index >= 0)

  // Close when the buyer clicks anywhere else.
  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        buttonRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const current = options.find((option) => option.kind === 'country' && option.value === value)

  /**
   * Open the menu, flipping it upward when the field sits near the bottom of
   * the viewport and there would not be room for the full list below.
   */
  const toggleMenu = () => {
    if (open) {
      setOpen(false)
      return
    }
    const field = buttonRef.current?.getBoundingClientRect()
    const spaceBelow = window.innerHeight - (field?.bottom ?? 0)
    const spaceAbove = field?.top ?? 0
    // The list needs roughly this much room to show every region at once.
    const needed = 420
    setOpenUp(spaceBelow < needed && spaceAbove > spaceBelow)
    // Start the keyboard cursor on whatever is selected.
    const selected = countryIndexes.find((index) => options[index].kind === 'country' && options[index].value === value)
    setActive(selected ?? countryIndexes[0])
    setOpen(true)
  }

  const pick = (country: string) => {
    onChange(country)
    setOpen(false)
    buttonRef.current?.focus()
  }

  const onListKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      const position = countryIndexes.indexOf(active)
      const nextPosition = (position + step + countryIndexes.length) % countryIndexes.length
      setActive(countryIndexes[nextPosition])
      return
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      const option = options[active]
      if (option && option.kind === 'country') pick(option.value)
      return
    }
    if (event.key === 'Home') {
      event.preventDefault()
      setActive(countryIndexes[0])
    }
    if (event.key === 'End') {
      event.preventDefault()
      setActive(countryIndexes[countryIndexes.length - 1])
    }
  }

  return (
    <div className="msr-country" ref={rootRef}>
      <label className="msr-country-label" htmlFor={id}>{label}</label>
      <button
        type="button"
        id={id}
        ref={buttonRef}
        className="msr-country-select"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={toggleMenu}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            toggleMenu()
          }
        }}
      >
        <span className="msr-country-value">{current?.label ?? 'All markets'}</span>
        <span className="msr-country-caret" aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className={`msr-country-menu${openUp ? ' msr-country-menu--up' : ''}`} role="listbox" id={listId} tabIndex={-1} onKeyDown={onListKeyDown} ref={(node) => node?.focus()}>
          <button
            type="button"
            role="option"
            aria-selected={value === ''}
            className={`msr-country-option${value === '' ? ' is-selected' : ''}`}
            onClick={() => pick('')}
          >
            All markets
          </button>
          <div className="msr-country-groups">
            {regions.map((region) => (
              <div className="msr-country-group" key={region.label} role="group" aria-label={region.label}>
                <p className="msr-country-group-label">{region.label}</p>
                {region.countries.map((name) => (
                  <button
                    type="button"
                    role="option"
                    aria-selected={value === name}
                    className={`msr-country-option${value === name ? ' is-selected' : ''}`}
                    key={name}
                    onClick={() => pick(name)}
                  >
                    {name}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
      <p className="msr-country-note">Shows the supplier’s registered business country. Shipping availability is confirmed with each supplier.</p>
    </div>
  )
}
