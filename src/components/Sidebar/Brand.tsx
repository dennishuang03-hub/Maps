import logo from '../../assets/JT-Express-Logo-Font-White.png'
import { LANGS, useI18n } from '../../i18n/i18n'

interface BrandProps {
  theme: 'light' | 'dark'
  onToggleTheme: () => void
  /** Closes the mobile drawer. The button is hidden on desktop. */
  onClose?: () => void
}

const SunIcon = (
  <svg
    viewBox="0 0 24 24"
    width="16"
    height="16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
  >
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4" />
  </svg>
)

const MoonIcon = (
  <svg
    viewBox="0 0 24 24"
    width="16"
    height="16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinejoin="round"
  >
    <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
  </svg>
)

export function Brand({ theme, onToggleTheme, onClose }: BrandProps) {
  const { t, lang, setLang } = useI18n()
  const nextLabel = theme === 'dark' ? t('theme.toLight') : t('theme.toDark')

  return (
    <header className="brand">
      <div className="brand-head">
        <div className="brand-plate">
          <img className="brand-logo" src={logo} alt={t('brand.logo')} decoding="sync" fetchPriority="high" />
        </div>
        <div className="brand-copy">
          <h1 className="brand-title">{t('brand.title')}</h1>
          <p className="brand-sub">{t('brand.sub')}</p>
        </div>
      </div>

      <div className="brand-controls">
        <div className="lang-switch" role="group" aria-label={t('lang.group')}>
          {LANGS.map((option) => (
            <button
              key={option.id}
              type="button"
              lang={option.htmlLang}
              className={`lang-switch__option ${lang === option.id ? 'is-active' : ''}`}
              aria-pressed={lang === option.id}
              onClick={() => setLang(option.id)}
            >
              {option.label}
            </button>
          ))}
        </div>
        <div className="brand-actions">
          <button
            type="button"
            className="icon-btn theme-toggle"
            onClick={onToggleTheme}
            aria-label={nextLabel}
            title={nextLabel}
          >
            {theme === 'dark' ? SunIcon : MoonIcon}
          </button>
          {onClose && (
            <button type="button" className="icon-btn drawer-close" onClick={onClose} aria-label={t('app.closeMenu')}>
              <svg
                viewBox="0 0 24 24"
                width="16"
                height="16"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              >
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          )}
        </div>
      </div>
    </header>
  )
}
