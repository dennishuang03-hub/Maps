import { useEffect, useRef } from 'react'
import { MapContainer, TileLayer, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet.markercluster'
import { dropPoints } from '../data/dropPoints'
import { useI18n, type I18n } from '../i18n/i18n'
import type { DropPoint } from '../types/dropPoint'
import type { LatLng } from '../lib/geo'
import type { MapStyle } from '../lib/mapStyles'

export interface MapController {
  focusPoint: (point: DropPoint) => void
  focusHighlighted: (point: DropPoint) => void
  /** `animate: false` jumps straight there, for the opening view. */
  fitPoints: (points: LatLng[], options?: { animate?: boolean }) => void
  /** Back to the view of every Drop Point — the map's "I'm lost" button. */
  resetView: () => void
}

const MOBILE_BREAKPOINT = 780

function isMobileViewport() {
  return window.innerWidth <= MOBILE_BREAKPOINT
}

/**
 * Popups are sized against the live viewport, not a fixed 300px, and their
 * auto-pan keeps clear of the floating chrome (search dock + chip on top, FABs
 * at the bottom) so a popup can never end up under the search bar or off-screen
 * on a phone.
 */
function popupOptions(): L.PopupOptions {
  const mobile = isMobileViewport()
  const width = Math.max(200, Math.min(300, window.innerWidth - 48))
  return {
    maxWidth: width,
    minWidth: Math.min(200, width),
    autoPan: true,
    keepInView: true,
    autoPanPaddingTopLeft: L.point(14, mobile ? 140 : 96),
    autoPanPaddingBottomRight: L.point(14, mobile ? 84 : 40),
  }
}

/** Same idea as `popupOptions`, for `fitBounds`: keep pins out from under the chrome. */
function chromePadding(): L.FitBoundsOptions {
  const mobile = isMobileViewport()
  return {
    paddingTopLeft: mobile ? [28, 150] : [80, 110],
    paddingBottomRight: mobile ? [28, 96] : [80, 80],
  }
}

/** Every Drop Point, so the opening view follows the data as agents are added. */
const ALL_BOUNDS = L.latLngBounds(dropPoints.map((p) => [p.lat, p.lng] as [number, number]))

/** Tighter than `chromePadding`: a phone has no width to spare at country scale. */
function overviewOptions(): L.FitBoundsOptions {
  return isMobileViewport()
    ? { paddingTopLeft: [8, 110], paddingBottomRight: [8, 40] }
    : { paddingTopLeft: [40, 80], paddingBottomRight: [40, 40] }
}

const MODEL_COLOR_VAR: Record<string, string> = {
  Franchise: 'var(--franchise-solid)',
  Agent: 'var(--agent-solid)',
  'TC Agent': 'var(--tc-solid)',
}

const RANK_RING_VAR = ['var(--gold)', 'var(--silver)', 'var(--bronze)']

// Google-style teardrop on a 28x38 grid, tip at (14, 37).
const PIN_PATH =
  'M14 1C6.8 1 1 6.8 1 14c0 9.2 10.2 14.6 12.2 22.2a.85.85 0 0 0 1.6 0C16.8 28.6 27 23.2 27 14 27 6.8 21.2 1 14 1z'

// The basemap is always light, so markers keep the light-theme colours in both themes.
const BUBBLE_COLOR: Record<string, string> = {
  Franchise: '#e11d3c',
  Agent: '#1f3864',
  'TC Agent': '#c98a0c',
}

/** One drop point: a small dot in its model colour. The icon box is larger than the dot so it is easy to tap. */
function pointIcon(model: string) {
  const color = BUBBLE_COLOR[model] ?? '#6b7280'
  return L.divIcon({
    className: 'dp-dot-icon',
    html: `<span class="dp-dot" style="--c:${color}"></span>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    popupAnchor: [0, -9],
  })
}

/** Business model per marker, so a cluster can show the mix it contains. */
const markerModel = new WeakMap<L.Marker, string>()

/** Translates the model names in cluster tooltips; updated when the language changes. */
let clusterLabel: (model: string) => string = (model) => model

/**
 * A bubble whose area grows with the number of drop points inside, filled with the
 * colour of the model most of them belong to. The tooltip gives the full mix.
 */
function clusterIcon(cluster: L.MarkerCluster) {
  const count = cluster.getChildCount()
  const scale = isMobileViewport() ? 0.9 : 1
  const size = Math.round(Math.min(54, 22 + 11 * Math.log10(count)) * scale)

  const tally = new Map<string, number>()
  for (const marker of cluster.getAllChildMarkers()) {
    const model = markerModel.get(marker) ?? ''
    tally.set(model, (tally.get(model) ?? 0) + 1)
  }
  const mix = Object.keys(BUBBLE_COLOR)
    .filter((model) => tally.has(model))
    .map((model) => ({ model, count: tally.get(model)! }))
    .sort((x, y) => y.count - x.count)
  const color = mix.length ? BUBBLE_COLOR[mix[0].model] : '#6b7280'

  const summary = mix.map(({ model, count: n }) => `${n} ${clusterLabel(model)}`).join(', ')
  return L.divIcon({
    className: 'dp-cluster',
    html: `<div class="dp-bubble" style="--c:${color};--s:${size}px;font-size:${Math.round(8 + size * 0.19)}px" title="${summary}"><span>${count}</span></div>`,
    iconSize: [size, size],
  })
}

function userIcon() {
  return L.divIcon({
    className: '',
    html: '<span class="dp-user-dot"></span>',
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  })
}

function highlightIcon(rank: number) {
  const ring = RANK_RING_VAR[rank] ?? 'var(--jt-red)'
  return L.divIcon({
    className: '',
    html: `<span class="dp-highlight-pin" style="--ring:${ring}"><span class="dp-highlight-pin__dot"></span><span class="dp-highlight-pin__rank">${rank + 1}</span></span>`,
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    popupAnchor: [0, -18],
  })
}

function originIcon() {
  return L.divIcon({
    className: '',
    html: `<svg class="dp-origin-pin" viewBox="0 0 28 38" aria-hidden="true"><path class="dp-origin-pin__body" d="${PIN_PATH}"/><circle class="dp-origin-pin__dot" cx="14" cy="14" r="4.6"/></svg>`,
    iconSize: [36, 49],
    iconAnchor: [18, 48],
    popupAnchor: [0, -44],
  })
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function popupHtml(point: DropPoint, { t, label }: I18n): string {
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${point.lat},${point.lng}`
  return `
    <div class="dp-popup">
      <span class="dp-popup__badge" style="background:${MODEL_COLOR_VAR[point.model] ?? 'var(--muted)'}">${escapeHtml(label(point.model))}</span>
      <div class="dp-popup__title">${escapeHtml(point.name)}</div>
      <div class="dp-popup__row"><span>${t('popup.code')}</span><strong>${escapeHtml(point.id)}</strong></div>
      <div class="dp-popup__row"><span>${t('popup.hub')}</span><strong>${escapeHtml(point.hub)}</strong></div>
      <div class="dp-popup__row"><span>${t('popup.province')}</span><strong>${escapeHtml(point.province)}</strong></div>
      <div class="dp-popup__row"><span>${t('popup.address')}</span><div class="dp-popup__address">${escapeHtml(point.address)}</div></div>
      <div class="dp-popup__row"><span>${t('popup.fungsi')}</span><strong>${escapeHtml(label(point.fungsi))}</strong></div>
      <div class="dp-popup__row"><span>${t('popup.hours')}</span><strong>${escapeHtml(label(point.hours))}</strong></div>
      <a class="dp-popup__link" target="_blank" rel="noopener noreferrer" href="${mapsUrl}">${escapeHtml(t('popup.openMaps'))}</a>
    </div>
  `
}

interface ClusterLayerProps {
  points: DropPoint[]
  highlightPoints: DropPoint[]
  controllerRef: React.MutableRefObject<MapController | null>
  onReady: (controller: MapController) => void
}

function ClusterLayer({ points, highlightPoints, controllerRef, onReady }: ClusterLayerProps) {
  const map = useMap()
  const i18n = useI18n()
  const clusterRef = useRef<L.MarkerClusterGroup | null>(null)
  const markersById = useRef<Map<string, L.Marker>>(new Map())
  const highlightGroupRef = useRef<L.LayerGroup | null>(null)
  const highlightMarkersById = useRef<Map<string, L.Marker>>(new Map())

  useEffect(() => {
    const cluster = L.markerClusterGroup({
      maxClusterRadius: 68,
      iconCreateFunction: clusterIcon,
      polygonOptions: { className: 'dp-coverage', weight: 1.5 },
    })
    clusterRef.current = cluster
    map.addLayer(cluster)

    const highlightGroup = L.layerGroup()
    highlightGroupRef.current = highlightGroup
    map.addLayer(highlightGroup)

    return () => {
      map.removeLayer(cluster)
      map.removeLayer(highlightGroup)
      clusterRef.current = null
      highlightGroupRef.current = null
    }
  }, [map])

  useEffect(() => {
    const cluster = clusterRef.current
    if (!cluster) return

    cluster.clearLayers()
    markersById.current.clear()

    const markers = points.map((point) => {
      const marker = L.marker([point.lat, point.lng], { icon: pointIcon(point.model) })
      markerModel.set(marker, point.model)
      marker.bindPopup(popupHtml(point, i18n), popupOptions())
      markersById.current.set(point.key, marker)
      return marker
    })
    clusterLabel = i18n.label
    cluster.addLayers(markers)
  }, [points, i18n])

  useEffect(() => {
    const group = highlightGroupRef.current
    if (!group) return

    group.clearLayers()
    highlightMarkersById.current.clear()

    highlightPoints.forEach((point, rank) => {
      const marker = L.marker([point.lat, point.lng], { icon: highlightIcon(rank), zIndexOffset: 1000 })
      marker.bindPopup(popupHtml(point, i18n), popupOptions())
      marker.addTo(group)
      highlightMarkersById.current.set(point.key, marker)
    })
  }, [highlightPoints, i18n])

  // The point to open once the map arrives. Kept by key, not marker: choosing a
  // point can also change the filter, which rebuilds every marker mid-flight,
  // and markercluster's own zoomToShowLayer then throws on the discarded one.
  const pendingFocus = useRef<string | null>(null)

  useEffect(() => {
    const openPending = () => {
      const cluster = clusterRef.current as (L.MarkerClusterGroup & { _inZoomAnimation?: number }) | null
      const key = pendingFocus.current
      const marker = key ? markersById.current.get(key) : undefined
      if (!cluster || !marker) return
      // Clusters re-form after every zoom; wait until they have settled.
      if (cluster._inZoomAnimation) {
        cluster.once('animationend', openPending)
        return
      }
      pendingFocus.current = null
      const parent = cluster.getVisibleParent(marker) as L.Marker | L.MarkerCluster | null
      if (parent && parent !== marker && 'spiderfy' in parent) {
        // Points in the same building stay grouped even fully zoomed in: fan them out.
        cluster.once('spiderfied', () => marker.openPopup())
        parent.spiderfy()
      } else {
        marker.openPopup()
      }
    }

    controllerRef.current = {
      focusPoint: (point) => {
        pendingFocus.current = point.key
        map.closePopup()
        const zoom = Math.max(map.getZoom(), 17)
        const here = map.getCenter()
        if (map.getZoom() >= zoom && here.distanceTo([point.lat, point.lng]) < 5) {
          openPending()
          return
        }
        map.once('moveend', () => setTimeout(openPending, 0))
        map.flyTo([point.lat, point.lng], zoom, { duration: 1.1 })
      },
      focusHighlighted: (point) => {
        map.flyTo([point.lat, point.lng], 16)
        // Looked up lazily: by the time the flight ends, the highlight
        // layer will have already rebuilt down to just this one marker.
        map.once('moveend', () => {
          highlightMarkersById.current.get(point.key)?.openPopup()
        })
      },
      fitPoints: (pts, { animate = true } = {}) => {
        if (pts.length === 0) return
        if (pts.length === 1) {
          map.flyTo([pts[0].lat, pts[0].lng], 15, { animate })
          return
        }
        const bounds = L.latLngBounds(pts.map((p) => [p.lat, p.lng] as [number, number]))
        map.flyToBounds(bounds, { ...chromePadding(), maxZoom: 16, animate })
      },
      resetView: () => {
        map.closePopup()
        map.flyToBounds(ALL_BOUNDS, overviewOptions())
      },
    }
    onReady(controllerRef.current)
    return () => {
      controllerRef.current = null
    }
  }, [map, controllerRef, onReady])

  return null
}

/**
 * Mobile browsers resize the viewport when the keyboard opens or the in-app
 * browser bars slide away. Leaflet caches the container size, so without this
 * the map keeps centering against stale dimensions — pins drift off screen and
 * "center on me" lands in the wrong place.
 */
function PopupClearance() {
  const map = useMap()
  useEffect(() => {
    // Autopan only knows the map edges. On a phone the search bar, and the
    // nearest-search banner under it, float over the top of the map, so a popup
    // can open hidden beneath them. Once autopan settles, nudge it clear.
    let timer: ReturnType<typeof setTimeout> | undefined
    const onOpen = (event: L.PopupEvent) => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        const popup = event.popup.getElement()
        const dock = document.querySelector('.map-search-dock')
        if (!popup || !dock || !map.hasLayer(event.popup)) return
        const box = popup.getBoundingClientRect()
        const chrome = dock.getBoundingClientRect()
        const overlapsSideways = box.left < chrome.right && box.right > chrome.left
        const overlap = chrome.bottom + 10 - box.top
        if (overlapsSideways && overlap > 0) map.panBy([0, -overlap])
      }, 320)
    }
    map.on('popupopen', onOpen)
    return () => {
      clearTimeout(timer)
      map.off('popupopen', onOpen)
    }
  }, [map])
  return null
}

function ViewportSync() {
  const map = useMap()

  useEffect(() => {
    let frame = 0
    const sync = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => map.invalidateSize({ animate: false }))
    }

    window.addEventListener('resize', sync)
    window.addEventListener('orientationchange', sync)
    window.visualViewport?.addEventListener('resize', sync)

    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', sync)
      window.removeEventListener('orientationchange', sync)
      window.visualViewport?.removeEventListener('resize', sync)
    }
  }, [map])

  return null
}

/**
 * Marks the map as close-up from city zoom onwards. The basemap needs richer
 * colour when zoomed out, but the same grade turns street-level buildings orange.
 */
function ZoomTone() {
  const map = useMap()

  useEffect(() => {
    const update = () => map.getContainer().classList.toggle('is-close-up', map.getZoom() >= 13)
    // Leaflet scales drawn lines like an image while zooming, which blows the
    // connectors up into blobs; CSS hides them until the zoom has finished.
    const zoomStart = () => map.getContainer().classList.add('is-zooming')
    const zoomEnd = () => {
      map.getContainer().classList.remove('is-zooming')
      update()
    }
    update()
    map.on('zoomstart', zoomStart)
    map.on('zoomend', zoomEnd)
    return () => {
      map.off('zoomstart', zoomStart)
      map.off('zoomend', zoomEnd)
    }
  }, [map])

  return null
}

function UserLocationLayer({ location }: { location: LatLng | null }) {
  const map = useMap()
  const { t } = useI18n()
  const youLabel = t('map.you')
  const markerRef = useRef<L.Marker | null>(null)

  useEffect(() => {
    if (!location) {
      if (markerRef.current) {
        map.removeLayer(markerRef.current)
        markerRef.current = null
      }
      return
    }
    if (!markerRef.current) {
      markerRef.current = L.marker([location.lat, location.lng], { icon: userIcon() })
        .bindPopup(youLabel, popupOptions())
        .addTo(map)
    } else {
      markerRef.current.setLatLng([location.lat, location.lng])
    }
    map.flyTo([location.lat, location.lng], 15)
  }, [location, map]) // eslint-disable-line react-hooks/exhaustive-deps -- the label is kept current below, not by re-flying the map

  useEffect(() => {
    markerRef.current?.setPopupContent(youLabel)
  }, [youLabel])

  useEffect(
    () => () => {
      if (markerRef.current) {
        map.removeLayer(markerRef.current)
        markerRef.current = null
      }
    },
    [map],
  )

  return null
}

interface NearestOverlayLayerProps {
  origin: LatLng | null
  originLabel: string
  showOriginPin: boolean
  /** Points to draw dashed connectors to; empty in radius mode. */
  targets: DropPoint[]
  radiusKm: number | null
}

function NearestOverlayLayer({ origin, originLabel, showOriginPin, targets, radiusKm }: NearestOverlayLayerProps) {
  const map = useMap()
  const groupRef = useRef<L.LayerGroup | null>(null)

  useEffect(() => {
    const group = L.layerGroup()
    groupRef.current = group
    map.addLayer(group)
    return () => {
      map.removeLayer(group)
      groupRef.current = null
    }
  }, [map])

  useEffect(() => {
    const group = groupRef.current
    if (!group) return

    group.clearLayers()
    if (!origin) return

    if (radiusKm !== null) {
      L.circle([origin.lat, origin.lng], {
        radius: radiusKm * 1000,
        className: 'dp-radius-circle',
        weight: 2,
        dashArray: '7 7',
        interactive: false,
      }).addTo(group)
    }

    targets.forEach((point) => {
      const path: [number, number][] = [
        [origin.lat, origin.lng],
        [point.lat, point.lng],
      ]
      // A soft, wider "halo" line under the real dashed line gives a subtle
      // 3D lift without relying on an SVG drop-shadow filter, which renders
      // as a solid smear on tightly-dashed long paths in Chromium.
      L.polyline(path, {
        className: 'dp-connector-halo',
        weight: 7,
        lineCap: 'round',
        interactive: false,
      }).addTo(group)
      L.polyline(path, {
        className: 'dp-connector-line',
        weight: 5,
        dashArray: '0.1 10',
        lineCap: 'round',
        interactive: false,
      }).addTo(group)
    })

    if (showOriginPin) {
      L.marker([origin.lat, origin.lng], { icon: originIcon(), zIndexOffset: 900 })
        .bindPopup(`<div class="dp-popup"><div class="dp-popup__title">${escapeHtml(originLabel)}</div></div>`, popupOptions())
        .addTo(group)
    }
  }, [origin, originLabel, showOriginPin, targets, radiusKm])

  return null
}

interface MapViewProps {
  points: DropPoint[]
  highlightPoints: DropPoint[]
  userLocation: LatLng | null
  origin: LatLng | null
  originLabel: string
  showOriginPin: boolean
  radiusKm: number | null
  mapStyle: MapStyle
  controllerRef: React.MutableRefObject<MapController | null>
  /** Called once the map can be steered. Must be a stable function. */
  onReady: (controller: MapController) => void
}

export function MapView({
  points,
  highlightPoints,
  userLocation,
  origin,
  originLabel,
  showOriginPin,
  radiusKm,
  mapStyle,
  controllerRef,
  onReady,
}: MapViewProps) {
  return (
    <MapContainer
      bounds={ALL_BOUNDS}
      boundsOptions={overviewOptions()}
      className="map-view"
      zoomControl={false}
      // Quarter steps let the overview fit Indonesia snugly instead of jumping a
      // whole level out; buttons and the wheel still move a full level.
      zoomSnap={0.25}
    >
      <TileLayer
        key={mapStyle.id}
        attribution={mapStyle.attribution}
        url={mapStyle.url}
        maxZoom={mapStyle.maxZoom}
        {...(mapStyle.className ? { className: mapStyle.className } : {})}
        {...(mapStyle.subdomains ? { subdomains: mapStyle.subdomains } : {})}
      />
      <ViewportSync />
      <PopupClearance />
      <ZoomTone />
      <ClusterLayer points={points} highlightPoints={highlightPoints} controllerRef={controllerRef} onReady={onReady} />
      <UserLocationLayer location={userLocation} />
      <NearestOverlayLayer
        origin={origin}
        originLabel={originLabel}
        showOriginPin={showOriginPin}
        targets={highlightPoints}
        radiusKm={radiusKm}
      />
    </MapContainer>
  )
}
