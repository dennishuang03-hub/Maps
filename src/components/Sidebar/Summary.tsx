import { useI18n } from '../../i18n/i18n'
import type { DropPoint } from '../../types/dropPoint'

const MODELS: { model: string; color: string }[] = [
  { model: 'Franchise', color: 'var(--franchise)' },
  { model: 'Agent', color: 'var(--agent)' },
  { model: 'Mitra', color: 'var(--mitra)' },
  { model: 'TC Agent', color: 'var(--tc)' },
]

interface SummaryProps {
  points: DropPoint[]
  total: number
}

/** How many Drop Points match, and how they split by business model. */
export function Summary({ points, total }: SummaryProps) {
  const { t, label, num } = useI18n()
  const count = points.length
  const mix = MODELS.map((m) => ({ ...m, count: points.filter((p) => p.model === m.model).length })).filter(
    (m) => m.count > 0,
  )
  const share = (n: number) => (count ? (n / count) * 100 : 0)

  return (
    <section className="summary">
      <div className="summary__total">
        <span className="summary__num">{num(count)}</span>
        <span className="summary__unit">{t('summary.unit')}</span>
        {count !== total && <span className="summary__of">{t('summary.ofTotal', { total: num(total) })}</span>}
      </div>

      <div
        className="summary__bar"
        role="img"
        aria-label={`${t('summary.mix')}: ${mix.map((m) => `${label(m.model)} ${num(m.count)}`).join(', ')}`}
      >
        {mix.map((m) => (
          <span key={m.model} style={{ flexGrow: m.count, background: m.color }} />
        ))}
      </div>

      <ul className="summary__mix">
        {mix.map((m) => (
          <li key={m.model}>
            <span className="summary__swatch" style={{ background: m.color }} />
            <span className="summary__label">{label(m.model)}</span>
            <span className="summary__count">{num(m.count)}</span>
            <span className="summary__pct">{share(m.count) > 0 && share(m.count) < 1 ? '<1' : Math.round(share(m.count))}%</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
