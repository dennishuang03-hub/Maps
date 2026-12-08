export interface MapStyle {
  id: string
  label: string
  url: string
  attribution: string
  subdomains?: string
  maxZoom: number
  /** Extra class on the tile images, for colour grading in CSS. */
  className?: string
}

const CARTO_API_KEY = import.meta.env.VITE_CARTO_API_KEY ?? ''

// CARTO stamps an "API KEY REQUIRED" watermark on every keyless basemap tile.
// Free key (5M tiles/month): https://carto.com/basemaps/apikey
function carto(url: string): string {
  return CARTO_API_KEY ? `${url}?key=${CARTO_API_KEY}` : url
}

// The first entry is also the fallback for ids that no longer exist, so browsers
// that remembered the old 'minimal' default move to the new one.
export const MAP_STYLES: MapStyle[] = [
  {
    id: 'streets',
    label: 'Jalan',
    url: carto('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png'),
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
    subdomains: 'abcd',
    maxZoom: 20,
    className: 'map-tiles--streets',
  },
  {
    id: 'light',
    label: 'Minimal',
    url: carto('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png'),
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
    subdomains: 'abcd',
    maxZoom: 20,
  },
  {
    id: 'standard',
    label: 'Standar',
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19,
  },
  {
    id: 'dark',
    label: 'Gelap',
    url: carto('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'),
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
    subdomains: 'abcd',
    maxZoom: 20,
  },
  {
    id: 'satellite',
    label: 'Satelit',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri, Maxar, Earthstar Geographics',
    maxZoom: 19,
  },
]

export const DEFAULT_LIGHT_STYLE = 'streets'
export const DEFAULT_DARK_STYLE = 'dark'

export function resolveMapStyle(id: string): MapStyle {
  return MAP_STYLES.find((s) => s.id === id) ?? MAP_STYLES[0]
}
