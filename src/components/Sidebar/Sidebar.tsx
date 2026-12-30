import { dropPoints } from '../../data/dropPoints'
import { useI18n } from '../../i18n/i18n'
import type { DropPointFilters } from '../../hooks/useDropPointFilters'
import type { LatLng } from '../../lib/geo'
import type { DropPoint } from '../../types/dropPoint'
import { Brand } from './Brand'
import { FilterSelect } from './FilterSelect'
import { Summary } from './Summary'
import { ResultsList } from './ResultsList'

// Same colours as the map pins, so the model filter doubles as a legend.
const MODEL_COLOR: Record<string, string> = {
  Franchise: 'var(--franchise)',
  Agent: 'var(--agent)',
  'TC Agent': 'var(--tc)',
}
const modelColor = (model: string) => MODEL_COLOR[model]

interface SidebarProps {
  filters: DropPointFilters
  userLocation: LatLng | null
  theme: 'light' | 'dark'
  onToggleTheme: () => void
  onSelectPoint: (point: DropPoint) => void
  /** Called before any filter change so the app can leave nearest-search mode. */
  onFilterInteract: () => void
  /** Clears every filter and returns the map to the full view. */
  onReset: () => void
  /** Closes the mobile drawer. */
  onClose?: () => void
}

export function Sidebar({
  filters,
  userLocation,
  theme,
  onToggleTheme,
  onSelectPoint,
  onFilterInteract,
  onReset,
  onClose,
}: SidebarProps) {
  const { t, label } = useI18n()
  const {
    region,
    setRegion,
    regions,
    province,
    setProvince,
    model,
    setModel,
    fungsi,
    setFungsi,
    agent,
    setAgent,
    provinces,
    models,
    fungsis,
    agents,
    filtered,
    hasActiveFilters,
  } = filters

  // Every filter change also drops the user out of nearest-search mode, so the
  // map can never be left showing 3 pins while the dropdowns say otherwise.
  const withExit =
    <T,>(setter: (value: T) => void) =>
    (value: T) => {
      onFilterInteract()
      setter(value)
    }

  return (
    <div className="sidebar" id="sidebar">
      <Brand theme={theme} onToggleTheme={onToggleTheme} onClose={onClose} />

      <section className="filters">
        <div className="section-head">
          <h2>{t('filter.heading')}</h2>
          {hasActiveFilters && (
            <button
              type="button"
              className="reset-btn"
              onClick={onReset}
            >
              {t('filter.reset')}
            </button>
          )}
        </div>
        <div className="filter-section" role="group" aria-labelledby="filter-area">
          <h3 id="filter-area">{t('filter.groupArea')}</h3>
          <div className="filters-group">
            <FilterSelect
              label={t('filter.province')}
              value={province}
              options={provinces}
              allLabel={t('filter.provinceAll')}
              onChange={withExit(setProvince)}
            />
            <FilterSelect
              label={t('filter.agent')}
              value={agent}
              options={agents}
              allLabel={t('filter.agentAll')}
              onChange={withExit(setAgent)}
            />
            <FilterSelect
              label={t('filter.region')}
              value={region}
              options={regions}
              optionLabel={label}
              allLabel={t('filter.regionAll')}
              onChange={withExit(setRegion)}
            />
          </div>
        </div>

        <div className="filter-section" role="group" aria-labelledby="filter-type">
          <h3 id="filter-type">{t('filter.groupType')}</h3>
          <div className="filters-group">
            <FilterSelect
              label={t('filter.model')}
              value={model}
              options={models}
              optionLabel={label}
              optionColor={modelColor}
              allLabel={t('filter.modelAll')}
              onChange={withExit(setModel)}
            />
            <FilterSelect
              label={t('filter.fungsi')}
              value={fungsi}
              options={fungsis}
              optionLabel={label}
              allLabel={t('filter.fungsiAll')}
              onChange={withExit(setFungsi)}
            />
          </div>
        </div>
      </section>

      <Summary points={filtered} total={dropPoints.length} />
      <ResultsList points={filtered} userLocation={userLocation} onSelect={onSelectPoint} />
    </div>
  )
}
