import { useI18n } from '../../i18n/i18n'
import { CloseIcon, PinIcon } from '../icons'

const RADIUS_OPTIONS = [1, 3, 5, 10] as const

interface DiscoveryBannerProps {
  label: string
  resultCount: number
  radiusKm: number | null
  /** Set while the user has drilled into a single Drop Point. */
  selectedName: string | null
  onChangeRadius: (radius: number | null) => void
  onShowList: () => void
  onExit: () => void
}

export function DiscoveryBanner({
  label,
  resultCount,
  radiusKm,
  selectedName,
  onChangeRadius,
  onShowList,
  onExit,
}: DiscoveryBannerProps) {
  const { t, num } = useI18n()
  return (
    <div className="discovery-banner">
      <div className="discovery-banner__main">
        <span className="discovery-banner__pin">
          <PinIcon />
        </span>
        <div className="discovery-banner__text">
          <span className="discovery-banner__label">{label}</span>
          <span className="discovery-banner__meta">
            {selectedName
              ? selectedName
              : radiusKm === null
                ? t('banner.nearestCount', { n: resultCount })
                : t('banner.radiusCount', { n: num(resultCount), km: radiusKm })}
          </span>
        </div>

        <button
          type="button"
          className="discovery-banner__exit"
          onClick={onExit}
          aria-label={t('banner.exit')}
          title={t('banner.exit')}
        >
          <CloseIcon size={14} />
        </button>
      </div>

      <div className="discovery-banner__controls">
        <div className="discovery-banner__radius" role="group" aria-label={t('banner.radius')}>
          <button
            type="button"
            className={`radius-chip ${radiusKm === null ? 'is-active' : ''}`}
            aria-pressed={radiusKm === null}
            onClick={() => onChangeRadius(null)}
          >
            {t('banner.nearest3')}
          </button>
          {RADIUS_OPTIONS.map((km) => (
            <button
              key={km}
              type="button"
              className={`radius-chip ${radiusKm === km ? 'is-active' : ''}`}
              aria-pressed={radiusKm === km}
              onClick={() => onChangeRadius(km)}
            >
              {t('banner.km', { km })}
            </button>
          ))}
        </div>

        <button type="button" className="discovery-banner__list" onClick={onShowList}>
          {selectedName ? t('banner.back') : t('banner.list')}
        </button>
      </div>
    </div>
  )
}
