import { useEffect, useRef } from 'react'
import { MapContainer, TileLayer, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet.markercluster'
import { dropPoints } from '../data/dropPoints'
import type { DropPoint } from '../types/dropPoint'
import type { LatLng } from '../lib/geo'
import type { MapStyle } from '../lib/mapStyles'

export interface MapController {
  focusPoint: (point: DropPoint) => void
  focusHighlighted: (point: DropPoint) => void
  fitPoints: (points: LatLng[]) => void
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
  Franchise: 'var(--franchise)',
  Agent: 'var(--agent)',
  'TC Agent': 'var(--tc)',
  Mitra: 'var(--mitra)',
}

const RANK_RING_VAR = ['var(--gold)', 'var(--silver)', 'var(--bronze)']

// Google-style teardrop on a 28x38 grid, tip at (14, 37).
const PIN_PATH =
  'M14 1C6.8 1 1 6.8 1 14c0 9.2 10.2 14.6 12.2 22.2a.85.85 0 0 0 1.6 0C16.8 28.6 27 23.2 27 14 27 6.8 21.2 1 14 1z'

function pointIcon(model: string) {
  const color = MODEL_COLOR_VAR[model] ?? 'var(--muted)'
  return L.divIcon({
    className: '',
    html: `<svg class="dp-pin" style="--pin:${color}" viewBox="0 0 28 38" aria-hidden="true"><path class="dp-pin__body" d="${PIN_PATH}"/><path class="dp-pin__box" d="M8 8.6h12v3.2H8zM8.9 12.7h10.2v6.9H8.9z"/><path class="dp-pin__tape" d="M12 14.3h4v1.4h-4z"/></svg>`,
    iconSize: [28, 38],
    iconAnchor: [14, 37],
    popupAnchor: [0, -34],
  })
}

/** Business model per marker, so a cluster can show the mix it contains. */
const markerModel = new WeakMap<L.Marker, string>()

/** A disc that grows with the count, ringed by the share of each business model. */
function clusterIcon(cluster: L.MarkerCluster) {
  const count = cluster.getChildCount()
  const size = Math.round(Math.min(66, 36 + 12 * Math.log10(count)))

  const tally = new Map<string, number>()
  for (const marker of cluster.getAllChildMarkers()) {
    const model = markerModel.get(marker) ?? ''
    tally.set(model, (tally.get(model) ?? 0) + 1)
  }
  const mix = Object.keys(MODEL_COLOR_VAR)
    .filter((model) => tally.has(model))
    .map((model) => ({ model, count: tally.get(model)! }))

  const center = size / 2
  const radius = center - 5
  const gap = mix.length > 1 ? 2.5 : 0
  let start = 0
  const segments = mix
    .map(({ model, count: n }) => {
      const share = (n / count) * 100
      const length = Math.max(share - gap, 0.5)
      const segment = `<circle class="dp-cluster__segment" style="stroke:${MODEL_COLOR_VAR[model]}" cx="${center}" cy="${center}" r="${radius}" pathLength="100" stroke-dasharray="${length} ${100 - length}" stroke-dashoffset="${-(start + gap / 2)}"/>`
      start += share
      return segment
    })
    .join('')

  const summary = mix.map(({ model, count: n }) => `${n} ${model}`).join(', ')
  return L.divIcon({
    className: 'dp-cluster',
    html: `<div class="dp-cluster__disc" title="${summary}"><svg viewBox="0 0 ${size} ${size}" aria-hidden="true">${segments}</svg><span style="font-size:${Math.round(size * 0.24 + 3)}px">${count}</span></div>`,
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

function popupHtml(point: DropPoint): string {
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${point.lat},${point.lng}`
  return `
    <div class="dp-popup">
      <span class="dp-popup__badge" style="background:${MODEL_COLOR_VAR[point.model] ?? 'var(--muted)'}">${escapeHtml(point.model)}</span>
      <div class="dp-popup__title">${escapeHtml(point.name)}</div>
      <div class="dp-popup__row"><span>Kode</span><strong>${escapeHtml(point.id)}</strong></div>
      <div class="dp-popup__row"><span>Hub</span><strong>${escapeHtml(point.hub)}</strong></div>
      <div class="dp-popup__row"><span>Provinsi</span><strong>${escapeHtml(point.province)}</strong></div>
      <div class="dp-popup__address">${escapeHtml(point.address)}</div>
      <div class="dp-popup__row"><span>Fungsi</span><strong>${escapeHtml(point.fungsi)}</strong></div>
      <div class="dp-popup__row"><span>Jam</span><strong>${escapeHtml(point.hours)}</strong></div>
      <a class="dp-popup__link" target="_blank" rel="noopener noreferrer" href="${mapsUrl}">Buka di Google Maps</a>
    </div>
  `
}

interface ClusterLayerProps {
  points: DropPoint[]
  highlightPoints: DropPoint[]
  controllerRef: React.MutableRefObject<MapController | null>
}

function ClusterLayer({ points, highlightPoints, controllerRef }: ClusterLayerProps) {
  const map = useMap()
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
      marker.bindPopup(popupHtml(point), popupOptions())
      markersById.current.set(point.key, marker)
      return marker
    })
    cluster.addLayers(markers)
  }, [points])

  useEffect(() => {
    const group = highlightGroupRef.current
    if (!group) return

    group.clearLayers()
    highlightMarkersById.current.clear()

    highlightPoints.forEach((point, rank) => {
      const marker = L.marker([point.lat, point.lng], { icon: highlightIcon(rank), zIndexOffset: 1000 })
      marker.bindPopup(popupHtml(point), popupOptions())
      marker.addTo(group)
      highlightMarkersById.current.set(point.key, marker)
    })
  }, [highlightPoints])

  useEffect(() => {
    controllerRef.current = {
      focusPoint: (point) => {
        const cluster = clusterRef.current
        const marker = markersById.current.get(point.key)
        if (cluster && marker) {
          cluster.zoomToShowLayer(marker, () => marker.openPopup())
        } else {
          map.flyTo([point.lat, point.lng], 15)
        }
      },
      focusHighlighted: (point) => {
        map.flyTo([point.lat, point.lng], 16)
        // Looked up lazily: by the time the flight ends, the highlight
        // layer will have already rebuilt down to just this one marker.
        map.once('moveend', () => {
          highlightMarkersById.current.get(point.key)?.openPopup()
        })
      },
      fitPoints: (pts) => {
        if (pts.length === 0) return
        if (pts.length === 1) {
          map.flyTo([pts[0].lat, pts[0].lng], 15)
          return
        }
        const bounds = L.latLngBounds(pts.map((p) => [p.lat, p.lng] as [number, number]))
        map.flyToBounds(bounds, { ...chromePadding(), maxZoom: 16 })
      },
      resetView: () => {
        map.closePopup()
        map.flyToBounds(ALL_BOUNDS, overviewOptions())
      },
    }
    return () => {
      controllerRef.current = null
    }
  }, [map, controllerRef])

  return null
}

/**
 * Mobile browsers resize the viewport when the keyboard opens or the in-app
 * browser bars slide away. Leaflet caches the container size, so without this
 * the map keeps centering against stale dimensions — pins drift off screen and
 * "center on me" lands in the wrong place.
 */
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
    update()
    map.on('zoomend', update)
    return () => {
      map.off('zoomend', update)
    }
  }, [map])

  return null
}

function UserLocationLayer({ location }: { location: LatLng | null }) {
  const map = useMap()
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
        .bindPopup('Lokasi Anda', popupOptions())
        .addTo(map)
    } else {
      markerRef.current.setLatLng([location.lat, location.lng])
    }
    map.flyTo([location.lat, location.lng], 15)
  }, [location, map])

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
}: MapViewProps) {
  return (
    <MapContainer
      bounds={ALL_BOUNDS}
      boundsOptions={overviewOptions()}
      className="map-view"
      zoomControl={false}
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
      <ZoomTone />
      <ClusterLayer points={points} highlightPoints={highlightPoints} controllerRef={controllerRef} />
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
