import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'

interface FilterSelectProps {
  label: string
  value: string
  options: string[]
  /** On-screen text for an option; the value itself is what gets filtered on. */
  optionLabel?: (value: string) => string
  /** Optional colour swatch per option, e.g. the map colour of a business model. */
  optionColor?: (value: string) => string | undefined
  allLabel: string
  onChange: (value: string) => void
}

/**
 * A select-only combobox (WAI-ARIA APG pattern): focus stays on the trigger and
 * the highlighted option is announced through aria-activedescendant.
 */
export function FilterSelect({
  label,
  value,
  options,
  optionLabel,
  optionColor,
  allLabel,
  onChange,
}: FilterSelectProps) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const typeahead = useRef({ text: '', at: 0 })

  const items = [
    { value: '', text: allLabel },
    ...options.map((option) => ({ value: option, text: optionLabel ? optionLabel(option) : option })),
  ]
  const selectedIndex = Math.max(
    0,
    items.findIndex((item) => item.value === value),
  )
  const optionId = (index: number) => `${id}-option-${index}`

  // Close on any press outside the control.
  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])

  // Keep the highlighted option in view while moving through a long list.
  useEffect(() => {
    if (!open) return
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [open, active])

  // A list opened near the bottom of the panel scrolls the panel until it fits.
  useEffect(() => {
    if (open) listRef.current?.scrollIntoView({ block: 'nearest' })
  }, [open])

  const openList = () => {
    setActive(selectedIndex)
    setOpen(true)
  }

  const choose = (index: number) => {
    setOpen(false)
    triggerRef.current?.focus()
    if (items[index].value !== value) onChange(items[index].value)
  }

  const jumpToTyped = (char: string) => {
    const now = Date.now()
    const state = typeahead.current
    state.text = now - state.at < 600 ? state.text + char : char
    state.at = now
    const query = state.text.toLowerCase()
    // A repeated single letter cycles through matches; a longer string refines the current one.
    const from = (open ? active : selectedIndex) + (state.text.length > 1 ? 0 : 1)
    for (let step = 0; step < items.length; step++) {
      const candidate = (from + step) % items.length
      if (items[candidate].text.toLowerCase().startsWith(query)) {
        if (open) setActive(candidate)
        else if (items[candidate].value !== value) onChange(items[candidate].value)
        return
      }
    }
  }

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const last = items.length - 1
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
        event.preventDefault()
        openList()
      } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
        jumpToTyped(event.key)
      }
      return
    }
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault()
        setActive((index) => Math.min(last, index + 1))
        break
      case 'ArrowUp':
        event.preventDefault()
        setActive((index) => Math.max(0, index - 1))
        break
      case 'Home':
        event.preventDefault()
        setActive(0)
        break
      case 'End':
        event.preventDefault()
        setActive(last)
        break
      case 'Enter':
      case ' ':
        event.preventDefault()
        choose(active)
        break
      case 'Escape':
        event.preventDefault()
        setOpen(false)
        break
      case 'Tab':
        setOpen(false)
        break
      default:
        if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) jumpToTyped(event.key)
    }
  }

  const selectedColor = value ? optionColor?.(value) : undefined

  return (
    <div ref={rootRef} className={`filter-group ${open ? 'is-open' : ''} ${value ? 'is-filtered' : ''}`}>
      <label id={`${id}-label`} htmlFor={`${id}-trigger`}>
        {label}
      </label>
      <button
        ref={triggerRef}
        id={`${id}-trigger`}
        type="button"
        role="combobox"
        className="fs-trigger"
        aria-labelledby={`${id}-label`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={open ? optionId(active) : undefined}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={onKeyDown}
      >
        <span className="fs-trigger__value">
          {selectedColor && <span className="fs-swatch" style={{ background: selectedColor }} aria-hidden="true" />}
          {items[selectedIndex].text}
        </span>
        <svg className="fs-trigger__chevron" viewBox="0 0 12 8" width="12" height="8" aria-hidden="true">
          <path
            d="M1.5 1.75l4.5 4.5 4.5-4.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {open && (
        <ul ref={listRef} id={`${id}-list`} className="fs-popover" role="listbox" aria-labelledby={`${id}-label`}>
          {items.map((item, index) => {
            const color = item.value ? optionColor?.(item.value) : undefined
            const selected = index === selectedIndex
            return (
              <li
                key={item.value || '__all'}
                id={optionId(index)}
                data-index={index}
                role="option"
                aria-selected={selected}
                className={`fs-option ${index === active ? 'is-active' : ''} ${selected ? 'is-selected' : ''} ${
                  item.value ? '' : 'fs-option--all'
                }`}
                // Keep focus on the trigger so keyboard and screen readers stay in step.
                onMouseDown={(event) => event.preventDefault()}
                onPointerEnter={() => setActive(index)}
                onClick={() => choose(index)}
              >
                {color && <span className="fs-swatch" style={{ background: color }} aria-hidden="true" />}
                <span className="fs-option__text">{item.text}</span>
                {selected && (
                  <svg className="fs-option__check" viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
                    <path
                      d="M3.5 8.5l3 3 6-7"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
