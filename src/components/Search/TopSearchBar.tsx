import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { searchPlaces, type GeocodeResult } from '../../lib/geocode'
import { searchDropPoints } from '../../lib/search'
import { useI18n } from '../../i18n/i18n'
import { CloseIcon, PinIcon, SearchIcon } from '../icons'
import type { DropPoint } from '../../types/dropPoint'

// Phones only have room for the short prompt; the long one gets cut mid-word.
const NARROW = '(max-width: 780px)'
const subscribeNarrow = (onChange: () => void) => {
  const query = window.matchMedia(NARROW)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}
const isNarrow = () => window.matchMedia(NARROW).matches

type SuggestionItem =
  | { kind: 'point'; key: string; point: DropPoint }
  | { kind: 'place'; key: string; place: GeocodeResult }

const MODEL_DOT_CLASS: Record<string, string> = {
  Franchise: 'result-dot--franchise',
  Agent: 'result-dot--agent',
  'TC Agent': 'result-dot--tc',
}

interface TopSearchBarProps {
  /** External filter value (e.g. cleared by the sidebar's "reset filter"). */
  value: string
  /** Drives live map/sidebar filtering — only fed with real Drop Point queries. */
  onChange: (value: string) => void
  allPoints: DropPoint[]
  onSelectPoint: (point: DropPoint) => void
  onSelectPlace: (place: GeocodeResult) => void
  onClear: () => void
}

export function TopSearchBar({ value, onChange, allPoints, onSelectPoint, onSelectPlace, onClear }: TopSearchBarProps) {
  // Text shown in the input. Kept separate from `value` so picking a
  // geocoded place can show its label without filtering every Drop Point
  // off the map (the place text won't match any point's fields).
  const { t, lang } = useI18n()
  const narrow = useSyncExternalStore(subscribeNarrow, isNarrow)
  const [text, setText] = useState(value)
  const [open, setOpen] = useState(false)
  const [places, setPlaces] = useState<GeocodeResult[]>([])
  const [loadingPlaces, setLoadingPlaces] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)

  const containerRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Tracks the last value *we* pushed via onChange, so the sync below can
  // tell a genuinely external reset (e.g. sidebar "reset filter") apart
  // from our own onChange('') when a place is selected (which intentionally
  // clears the filter while keeping the place label on screen).
  const [lastPushed, setLastPushed] = useState(value)

  // Mirror external resets into the visible text, without looping back on
  // our own pushes — updating state during render like this is React's
  // documented way to sync from props.
  const [prevValue, setPrevValue] = useState(value)
  if (value !== prevValue) {
    setPrevValue(value)
    if (value !== lastPushed) setText(value)
  }

  function pushChange(next: string) {
    setLastPushed(next)
    onChange(next)
  }

  const pointMatches = useMemo(() => searchDropPoints(allPoints, text, 5), [allPoints, text])

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  useEffect(
    () => () => {
      abortRef.current?.abort()
      if (debounceRef.current) clearTimeout(debounceRef.current)
    },
    [],
  )

  function runPlaceSearch(q: string, delayMs: number) {
    abortRef.current?.abort()
    if (debounceRef.current) clearTimeout(debounceRef.current)

    setLoadingPlaces(true)
    debounceRef.current = setTimeout(() => {
      const controller = new AbortController()
      abortRef.current = controller
      searchPlaces(q, lang, controller.signal)
        .then((results) => {
          setPlaces(results)
          setActiveIndex(-1)
        })
        .catch((err) => {
          if ((err as Error)?.name !== 'AbortError') setPlaces([])
        })
        .finally(() => setLoadingPlaces(false))
    }, delayMs)
  }

  function handleValueChange(next: string) {
    setText(next)
    pushChange(next)
    setOpen(true)
    setActiveIndex(-1)

    const q = next.trim()
    if (q.length === 0) {
      onClear()
    }
    if (q.length < 3) {
      abortRef.current?.abort()
      if (debounceRef.current) clearTimeout(debounceRef.current)
      setPlaces([])
      setLoadingPlaces(false)
      return
    }

    runPlaceSearch(q, 400)
  }

  // Re-opening the dropdown must never dead-end on "Tidak ada hasil yang
  // cocok": a place picked earlier leaves its label in the box, which matches
  // no Drop Point, so if the cached place list is gone we fetch it again.
  function handleFocus() {
    setOpen(true)
    const q = text.trim()
    if (q.length >= 3 && places.length === 0 && !loadingPlaces) {
      runPlaceSearch(q, 0)
    }
  }

  const items: SuggestionItem[] = useMemo(
    () => [
      ...pointMatches.map((point): SuggestionItem => ({ kind: 'point', key: `p-${point.key}`, point })),
      ...places.map((place): SuggestionItem => ({ kind: 'place', key: `l-${place.id}`, place })),
    ],
    [pointMatches, places],
  )

  const showDropdown = open && text.trim().length > 0

  function selectItem(item: SuggestionItem) {
    if (item.kind === 'point') {
      setText(item.point.name)
      pushChange(item.point.name)
      onSelectPoint(item.point)
    } else {
      // A place is a map location, not a Drop Point filter — keep the
      // underlying list/map filter untouched so every pin stays visible.
      setText(item.place.label)
      pushChange('')
      onSelectPlace(item.place)
    }
    // Put the phone keyboard away so the map and popup get the whole screen.
    inputRef.current?.blur()
    // The place list is kept, not cleared: after leaving discovery mode the
    // user can re-open the box and tap the same place to get the 3 nearest
    // DP/CP back without retyping.
    setOpen(false)
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!showDropdown || items.length === 0) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIndex((i) => (i + 1) % items.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIndex((i) => (i - 1 + items.length) % items.length)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const item = items[activeIndex] ?? items[0]
      if (item) selectItem(item)
    } else if (e.key === 'Escape') {
      setOpen(false)
    }
  }

  return (
    <div className="top-search" ref={containerRef}>
      <div className="top-search__box">
        <span className="top-search__icon">
          <SearchIcon />
        </span>
        <input
          ref={inputRef}
          type="search"
          enterKeyHint="search"
          value={text}
          placeholder={t(narrow ? 'search.placeholderShort' : 'search.placeholder')}
          onChange={(e) => handleValueChange(e.target.value)}
          onFocus={handleFocus}
          onKeyDown={handleKeyDown}
          aria-label={t('search.aria')}
          aria-expanded={showDropdown}
          role="combobox"
          aria-autocomplete="list"
        />
        {loadingPlaces && <span className="top-search__spinner" aria-hidden="true" />}
        {text && !loadingPlaces && (
          <button
            type="button"
            className="top-search__clear"
            aria-label={t('search.clear')}
            onClick={() => {
              setText('')
              pushChange('')
              setPlaces([])
              setOpen(false)
              onClear()
            }}
          >
            <CloseIcon size={14} />
          </button>
        )}
      </div>

      {showDropdown && (
        <div className="top-search__panel" role="listbox">
          {pointMatches.length > 0 && (
            <div className="top-search__section">
              <div className="top-search__section-title">{t('search.points')}</div>
              {pointMatches.map((point, i) => {
                const idx = i
                return (
                  <button
                    type="button"
                    key={`p-${point.key}`}
                    className={`top-search__item ${activeIndex === idx ? 'is-active' : ''}`}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => selectItem({ kind: 'point', key: point.key, point })}
                  >
                    <span className={`result-dot ${MODEL_DOT_CLASS[point.model] ?? 'result-dot--tc'}`} />
                    <span className="top-search__item-body">
                      <span className="top-search__item-title">{point.name}</span>
                      <span className="top-search__item-sub">
                        {point.id} · {point.hub} · {point.province}
                      </span>
                    </span>
                  </button>
                )
              })}
            </div>
          )}

          {places.length > 0 && (
            <div className="top-search__section">
              <div className="top-search__section-title">{t('search.places')}</div>
              {places.map((place, i) => {
                const idx = pointMatches.length + i
                return (
                  <button
                    type="button"
                    key={`l-${place.id}`}
                    className={`top-search__item ${activeIndex === idx ? 'is-active' : ''}`}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => selectItem({ kind: 'place', key: place.id, place })}
                  >
                    <span className="top-search__pin">
                      <PinIcon size={16} />
                    </span>
                    <span className="top-search__item-body">
                      <span className="top-search__item-title">
                        {place.label}
                        {place.category && <span className="top-search__category">{place.category}</span>}
                      </span>
                      <span className="top-search__item-sub">{place.secondary}</span>
                    </span>
                  </button>
                )
              })}
            </div>
          )}

          {pointMatches.length === 0 && !loadingPlaces && places.length === 0 && (
            <div className="top-search__empty">
              {text.trim().length < 3
                ? t('search.minChars')
                : t('search.none')}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
