import { createContext, useContext } from 'react'

export type Lang = 'id' | 'zh'

export const LANGS: { id: Lang; label: string; htmlLang: string; locale: string }[] = [
  { id: 'id', label: 'Bahasa', htmlLang: 'id', locale: 'id-ID' },
  { id: 'zh', label: '中文', htmlLang: 'zh-CN', locale: 'zh-CN' },
]

export function isLang(value: string | null | undefined): value is Lang {
  return value === 'id' || value === 'zh'
}

// Chinese terms follow the workbook's own bilingual headers where it has one
// (网点编号, 网点功能, 加盟/直营, 营业时间), so both teams read the same words.
const MESSAGES = {
  'brand.title': { id: 'Drop Point Map', zh: '网点地图' },
  'brand.sub': { id: 'Jaringan operasional nasional', zh: '全国运营网络' },
  'brand.logo': { id: 'J&T Express', zh: 'J&T 极兔速递' },
  'theme.toLight': { id: 'Ganti ke mode terang', zh: '切换到浅色模式' },
  'theme.toDark': { id: 'Ganti ke mode gelap', zh: '切换到深色模式' },
  'lang.group': { id: 'Bahasa tampilan', zh: '显示语言' },

  'filter.heading': { id: 'Filter', zh: '筛选' },
  'filter.groupArea': { id: 'Lokasi', zh: '地区' },
  'filter.groupType': { id: 'Jenis Drop Point', zh: '网点类型' },
  'filter.reset': { id: 'Reset', zh: '重置' },
  'filter.region': { id: 'Wilayah', zh: '区域' },
  'filter.regionAll': { id: 'Semua wilayah', zh: '所有区域' },
  'filter.province': { id: 'Provinsi', zh: '省份' },
  'filter.provinceAll': { id: 'Semua provinsi', zh: '所有省份' },
  'filter.model': { id: 'Model bisnis', zh: '加盟/直营' },
  'filter.modelAll': { id: 'Semua model', zh: '所有类型' },
  'filter.fungsi': { id: 'Fungsi DP', zh: '网点功能' },
  'filter.fungsiAll': { id: 'Semua fungsi', zh: '所有功能' },
  'filter.agent': { id: 'Agent', zh: '代理区' },
  'filter.agentAll': { id: 'Semua agent', zh: '所有代理区' },

  'summary.unit': { id: 'Drop Point', zh: '个网点' },
  'summary.ofTotal': { id: 'dari {total} total', zh: '共 {total} 个' },
  'summary.mix': { id: 'Komposisi model bisnis', zh: '加盟/直营构成' },

  'results.heading': { id: 'Daftar Drop Point', zh: '网点列表' },
  'results.count': { id: '{n} titik', zh: '{n} 个' },
  'results.showing': { id: '{shown} dari {total}', zh: '{shown} / {total}' },
  'results.showFirst': { id: 'Tampilkan {n} Drop Point', zh: '显示 {n} 个网点' },
  'results.hide': { id: 'Sembunyikan semua', zh: '隐藏列表' },
  'results.hideShort': { id: 'Sembunyikan', zh: '隐藏' },
  'results.more': { id: 'Tampilkan {n} lagi', zh: '再显示 {n} 个' },
  'results.remaining': { id: '{n} belum ditampilkan', zh: '还有 {n} 个未显示' },
  'results.empty': { id: 'Tidak ada Drop Point yang cocok dengan filter ini.', zh: '没有符合筛选条件的网点。' },

  'app.chip': { id: 'Nasional · {n} titik', zh: '全国 · {n} 个网点' },
  'app.chipScope': { id: '{scope} · {n} titik', zh: '{scope} · {n} 个网点' },
  'app.menu': { id: 'Buka daftar Drop Point', zh: '打开网点列表' },
  'app.closeMenu': { id: 'Tutup panel', zh: '关闭面板' },
  'app.recenter': { id: 'Kembali ke tampilan semua titik', zh: '显示所有网点' },
  'app.nearest': { id: 'DP/CP Terdekat', zh: '最近网点' },
  'app.nearestTitle': { id: 'Cari DP/CP terdekat', zh: '查找最近的网点' },
  'locate.idle': { id: 'Gunakan lokasi saya', zh: '使用我的位置' },
  'locate.locating': { id: 'Mencari lokasi…', zh: '正在定位…' },
  'locate.located': { id: 'Lokasi Anda ditemukan', zh: '已找到您的位置' },
  'locate.denied': { id: 'Lokasi tidak tersedia — coba lagi', zh: '无法获取位置，请重试' },
  'origin.saved': { id: 'Lokasi tersimpan', zh: '已保存的位置' },
  'origin.here': { id: 'Lokasi Anda saat ini', zh: '您当前的位置' },

  'style.menu': { id: 'Ganti tampilan peta', zh: '切换地图样式' },
  'style.streets': { id: 'Jalan', zh: '街道' },
  'style.light': { id: 'Minimal', zh: '简洁' },
  'style.standard': { id: 'Standar', zh: '标准' },

  'popup.code': { id: 'Kode', zh: '网点编号' },
  'popup.hub': { id: 'Hub', zh: '区域' },
  'popup.province': { id: 'Provinsi', zh: '省份' },
  'popup.address': { id: 'Alamat', zh: '地址' },
  'popup.fungsi': { id: 'Fungsi', zh: '网点功能' },
  'popup.hours': { id: 'Jam', zh: '营业时间' },
  'popup.openMaps': { id: 'Buka di Google Maps', zh: '在谷歌地图中打开' },
  'map.you': { id: 'Lokasi Anda', zh: '您的位置' },

  'search.placeholder': {
    id: 'Cari kelurahan, kabupaten, jalan, atau nama Drop Point…',
    zh: '搜索地区、街道或网点名称…',
  },
  'search.placeholderShort': { id: 'Cari lokasi atau Drop Point…', zh: '搜索地点或网点…' },
  'search.aria': { id: 'Cari lokasi atau Drop Point', zh: '搜索地点或网点' },
  'search.clear': { id: 'Bersihkan pencarian', zh: '清除搜索' },
  'search.points': { id: 'Drop Point & Collection Point', zh: '网点' },
  'search.places': { id: 'Lokasi', zh: '地点' },
  'search.minChars': { id: 'Ketik minimal 3 huruf untuk mencari lokasi…', zh: '请至少输入 3 个字符以搜索地点…' },
  'search.none': { id: 'Tidak ada hasil yang cocok.', zh: '没有匹配的结果。' },

  'banner.nearestCount': { id: '{n} terdekat', zh: '最近 {n} 个' },
  'banner.radiusCount': { id: '{n} DP/CP · radius {km} km', zh: '{n} 个网点 · 半径 {km} 公里' },
  'banner.exit': { id: 'Keluar dari mode pencarian terdekat', zh: '退出附近搜索' },
  'banner.radius': { id: 'Radius pencarian', zh: '搜索半径' },
  'banner.nearest3': { id: '3 Terdekat', zh: '最近 3 个' },
  'banner.km': { id: '{km} km', zh: '{km} 公里' },
  'banner.back': { id: 'Kembali ke hasil', zh: '返回结果' },
  'banner.list': { id: 'Lihat daftar', zh: '查看列表' },

  'modal.radiusTitle': { id: '{n} DP/CP dalam radius {km} km', zh: '半径 {km} 公里内共 {n} 个网点' },
  'modal.nearestTitle': { id: 'Drop Point / Collection Point Terdekat', zh: '最近的网点' },
  'modal.aria': { id: 'Hasil Drop Point', zh: '网点结果' },
  'modal.close': { id: 'Tutup', zh: '关闭' },
  'modal.emptyRadius': { id: 'Tidak ada Drop Point dalam radius {km} km.', zh: '半径 {km} 公里内没有网点。' },
  'modal.empty': { id: 'Tidak ada Drop Point yang ditemukan.', zh: '未找到网点。' },
  'modal.cta': { id: 'Lihat di peta & detail', zh: '在地图上查看详情' },
  'modal.more': {
    id: 'Menampilkan {shown} terdekat dari {total} hasil. Perkecil radius untuk hasil yang lebih spesifik.',
    zh: '显示最近的 {shown} 个，共 {total} 个结果。缩小半径可获得更精确的结果。',
  },

  'hours.none': { id: 'Tidak tersedia', zh: '暂无' },
} as const satisfies Record<string, Record<Lang, string>>

export type MessageKey = keyof typeof MESSAGES

// Data values stay as stored (filters and shared links use them); only their
// on-screen label changes.
const VALUE_LABELS: Record<string, Record<Lang, string>> = {
  Franchise: { id: 'Franchise', zh: '加盟' },
  Agent: { id: 'Agent', zh: '直营' },
  'TC Agent': { id: 'TC Agent', zh: 'TC 直营' },
  'Pickup Delivery': { id: 'Pickup Delivery', zh: '揽件 + 派件' },
  Pickup: { id: 'Pickup', zh: '揽件' },
  Delivery: { id: 'Delivery', zh: '派件' },
  'Transit Centre': { id: 'Transit Centre', zh: '转运中心' },
  SUMBAGUT: { id: 'SUMBAGUT', zh: 'SUMBAGUT（北苏门答腊）' },
  JABODETABEK: { id: 'JABODETABEK', zh: 'JABODETABEK（大雅加达）' },
  'Tidak tersedia': MESSAGES['hours.none'],
}

export interface I18n {
  lang: Lang
  setLang: (lang: Lang) => void
  /** Message for the current language, with `{name}` placeholders filled in. */
  t: (key: MessageKey, vars?: Record<string, string | number>) => string
  /** Display label for a stored data value such as a business model or function. */
  label: (value: string) => string
  /** Number formatted for the current language. */
  num: (value: number) => string
}

export function createI18n(lang: Lang, setLang: (lang: Lang) => void): I18n {
  const locale = LANGS.find((l) => l.id === lang)!.locale
  return {
    lang,
    setLang,
    t: (key, vars) =>
      MESSAGES[key][lang].replace(/\{(\w+)\}/g, (_, name: string) => String(vars?.[name] ?? '')),
    label: (value) => VALUE_LABELS[value]?.[lang] ?? value,
    num: (value) => value.toLocaleString(locale),
  }
}

export const I18nContext = createContext<I18n>(createI18n('id', () => {}))

export function useI18n(): I18n {
  return useContext(I18nContext)
}
