import { useEffect } from 'react'
import { formatDistance } from '../../lib/geo'
import { useI18n } from '../../i18n/i18n'
import type { DropPoint } from '../../types/dropPoint'

const MODEL_BADGE_CLASS: Record<string, string> = {
  Franchise: 'nearest-card__badge--franchise',
  Agent: 'nearest-card__badge--agent',
  'TC Agent': 'nearest-card__badge--tc',
  Mitra: 'nearest-card__badge--mitra',
}

const FUNGSI_ICON: Record<string, string> = {
  'Pickup Delivery': '⇄',
  Delivery: '\u{1F4E5}',
  Pickup: '\u{1F4E4}',
}

/** Rendering every point inside a wide radius would stall the modal. */
const MAX_RENDERED = 60

export interface NearestResult {
  point: DropPoint
  distanceKm: number
}

interface ResultsModalProps {
  open: boolean
  onClose: () => void
  originLabel: string
  originSecondary?: string
  radiusKm: number | null
  results: NearestResult[]
  onSelectPoint: (point: DropPoint) => void
}

export function ResultsModal({
  open,
  onClose,
  originLabel,
  originSecondary,
  radiusKm,
  results,
  onSelectPoint,
}: ResultsModalProps) {
  const { t, label, num } = useI18n()
  useEffect(() => {
    if (!open) return
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [open, onClose])

  if (!open) return null

  const isRadius = radiusKm !== null
  const visible = results.slice(0, MAX_RENDERED)
  const eyebrow = isRadius
    ? t('modal.radiusTitle', { n: num(results.length), km: radiusKm ?? '' })
    : t('modal.nearestTitle')

  return (
    <div className="nearest-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="nearest-modal" role="dialog" aria-modal="true" aria-label={t('modal.aria')}>
        <div className="nearest-modal__header">
          <div className="nearest-modal__heading">
            <span className="nearest-modal__eyebrow">{eyebrow}</span>
            <span className="nearest-modal__origin">{originLabel}</span>
            {originSecondary && <span className="nearest-modal__origin-sub">{originSecondary}</span>}
          </div>
          <button type="button" className="nearest-modal__close" aria-label={t('modal.close')} onClick={onClose}>
            &#10005;
          </button>
        </div>

        <div className="nearest-modal__list">
          {results.length === 0 && (
            <div className="nearest-modal__empty">
              {isRadius
                ? t('modal.emptyRadius', { km: radiusKm ?? '' })
                : t('modal.empty')}
            </div>
          )}

          {visible.map((result, i) => (
            <button
              type="button"
              key={result.point.key}
              className={`nearest-card ${isRadius ? 'nearest-card--plain' : `nearest-card--rank${i + 1}`}`}
              onClick={() => onSelectPoint(result.point)}
            >
              <span className="nearest-card__rank">{i + 1}</span>
              <span className="nearest-card__body">
                <span className="nearest-card__top">
                  <span className={`nearest-card__badge ${MODEL_BADGE_CLASS[result.point.model] ?? ''}`}>
                    {label(result.point.model)}
                  </span>
                  <span className="nearest-card__distance">{formatDistance(result.distanceKm)}</span>
                </span>
                <span className="nearest-card__name">{result.point.name}</span>
                <span className="nearest-card__meta">
                  {result.point.id} · {result.point.hub} · {result.point.province}
                </span>
                <span className="nearest-card__address">{result.point.address}</span>
                <span className="nearest-card__tags">
                  <span className="nearest-card__tag">
                    <span aria-hidden="true">{FUNGSI_ICON[result.point.fungsi] ?? '\u{1F4E6}'}</span>{' '}
                    {label(result.point.fungsi)}
                  </span>
                  <span className="nearest-card__tag">&#128337; {label(result.point.hours)}</span>
                  <span className="nearest-card__tag">{result.point.agent}</span>
                </span>
                <span className="nearest-card__footer">
                  <span className="nearest-card__cta">{t('modal.cta')} &rarr;</span>
                </span>
              </span>
            </button>
          ))}

          {results.length > MAX_RENDERED && (
            <div className="nearest-modal__more">
              {t('modal.more', { shown: MAX_RENDERED, total: num(results.length) })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
