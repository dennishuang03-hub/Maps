import { useEffect, useRef, useState } from 'react'
import { useI18n, type MessageKey } from '../../i18n/i18n'
import { CheckIcon, LayersIcon } from '../icons'
import { MAP_STYLES } from '../../lib/mapStyles'

interface MapStyleSwitcherProps {
  value: string
  onChange: (id: string) => void
}

export function MapStyleSwitcher({ value, onChange }: MapStyleSwitcherProps) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKey)
    }
  }, [])

  return (
    <div className={`map-style ${open ? 'is-open' : ''}`} ref={ref}>
      <button
        type="button"
        className="map-style__toggle"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={t('style.menu')}
        title={t('style.menu')}
      >
        <LayersIcon size={20} />
      </button>

      {open && (
        <div className="map-style__menu" role="listbox" aria-label={t('style.menu')}>
          {MAP_STYLES.map((style) => (
            <button
              key={style.id}
              type="button"
              role="option"
              aria-selected={value === style.id}
              className={`map-style__option ${value === style.id ? 'is-active' : ''}`}
              onClick={() => {
                onChange(style.id)
                setOpen(false)
              }}
            >
              {t(`style.${style.id}` as MessageKey)}
              {value === style.id && <CheckIcon size={15} />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
