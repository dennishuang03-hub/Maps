import { haversineDistanceKm, formatDistance, type LatLng } from '../../lib/geo'
import { useI18n } from '../../i18n/i18n'
import type { DropPoint } from '../../types/dropPoint'

const MAX_VISIBLE = 200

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
  const visible = points.slice(0, MAX_VISIBLE)

  return (
    <section className="results">
      <div className="results-header">
        <h2>{t('results.heading')}</h2>
        <span className="results-count">
          {points.length > MAX_VISIBLE
            ? t('results.showing', { shown: num(MAX_VISIBLE), total: num(points.length) })
            : t('results.count', { n: num(points.length) })}
        </span>
      </div>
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
        {visible.length === 0 && <li className="results-empty">{t('results.empty')}</li>}
      </ul>
    </section>
  )
}
