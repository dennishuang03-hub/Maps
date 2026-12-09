import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { createI18n, I18nContext, isLang, LANGS, type Lang } from './i18n'

const LANG_KEY = 'jt-lang'

function initialLang(): Lang {
  const fromUrl = new URLSearchParams(window.location.search).get('lang')
  if (isLang(fromUrl)) return fromUrl
  const stored = localStorage.getItem(LANG_KEY)
  return isLang(stored) ? stored : 'id'
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(initialLang)
  const i18n = useMemo(() => createI18n(lang, setLang), [lang])

  useEffect(() => {
    localStorage.setItem(LANG_KEY, lang)
    document.documentElement.lang = LANGS.find((l) => l.id === lang)!.htmlLang
  }, [lang])

  return <I18nContext.Provider value={i18n}>{children}</I18nContext.Provider>
}
