import { useState } from 'react'
import { haversineDistanceKm, formatDistance, type LatLng } from '../../lib/geo'
import { useI18n } from '../../i18n/i18n'
import type { DropPoint } from '../../types/dropPoint'

// Rows added per "show more" press. Rendering all ~900 at once makes the sidebar sluggish.
const PAGE_SIZE = 50

const MODEL_DOT: Record<string, string> = {
  Franchise: 'franchise',
  Agent: 'agent',
  Mitra: 'mitra',
}

interface ResultsListProps {
  points: DropPoint[]
  userLocation: LatLng | null
  onSelect: (point: DropPoint) => void
}

export function ResultsList({ points, userLocation, onSelect }: ResultsListProps) {
  const { t, num } = useI18n()
  // The list starts collapsed; each press reveals the next page.
  const [limit, setLimit] = useState(0)
  // A new filter result collapses the list again.
  const [shownFor, setShownFor] = useState(points)
  if (shownFor !== points) {
    setShownFor(points)
    setLimit(0)
  }

  const visible = points.slice(0, limit)
  const remaining = points.length - visible.length
  const nextBatch = Math.min(PAGE_SIZE, remaining)

  return (
    <section className="results">
      <div className="results-header">
        <h2>{t('results.heading')}</h2>
        <div className="results-header__side">
          <span className="results-count">
            {remaining > 0 && visible.length > 0
              ? t('results.showing', { shown: num(visible.length), total: num(points.length) })
              : t('results.count', { n: num(points.length) })}
          </span>
          {/* The header stays pinned while scrolling, so hiding is always one click away */}
          {visible.length > 0 && (
            <button type="button" className="results-hide" onClick={() => setLimit(0)}>
              {t('results.hideShort')}
            </button>
          )}
        </div>
      </div>
      {(visible.length > 0 || points.length === 0) && (
        <ul className="results-list">
          {visible.map((point) => (
            <li key={point.key}>
              <button type="button" className="result-item" onClick={() => onSelect(point)}>
                <span className={`result-dot result-dot--${MODEL_DOT[point.model] ?? 'tc'}`} />
                <span className="result-item__body">
                  <span className="result-item__name">{point.name}</span>
                  <span className="result-item__meta">
                    <span className="result-item__code">{point.id}</span>
                    {point.hub}
                  </span>
                </span>
                {userLocation && (
                  <span className="result-item__distance">
                    {formatDistance(haversineDistanceKm(userLocation, point))}
                  </span>
                )}
              </button>
            </li>
          ))}
          {points.length === 0 && <li className="results-empty">{t('results.empty')}</li>}
        </ul>
      )}
      {(remaining > 0 || visible.length > 0) && (
        <div className="results-more">
          {remaining > 0 && (
            <button type="button" className="results-more__btn" onClick={() => setLimit((n) => n + PAGE_SIZE)}>
              {visible.length === 0
                ? t('results.showFirst', { n: num(nextBatch) })
                : t('results.more', { n: num(nextBatch) })}
              <svg viewBox="0 0 12 8" width="11" height="8" aria-hidden="true">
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
          )}
          {visible.length > 0 && (
            <div className="results-more__foot">
              {remaining > 0 && (
                <span className="results-more__note">{t('results.remaining', { n: num(remaining) })}</span>
              )}
              <button type="button" className="results-hide" onClick={() => setLimit(0)}>
                {t('results.hide')}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
