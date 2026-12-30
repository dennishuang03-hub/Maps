import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { MapView, type MapController } from './components/MapView'
import { Sidebar } from './components/Sidebar/Sidebar'
import { TopSearchBar } from './components/Search/TopSearchBar'
import { DiscoveryBanner } from './components/Search/DiscoveryBanner'
import { ResultsModal, type NearestResult } from './components/Search/ResultsModal'
import { PinIcon } from './components/icons'
import { MapStyleSwitcher } from './components/Map/MapStyleSwitcher'
import { dropPoints } from './data/dropPoints'
import { useDropPointFilters } from './hooks/useDropPointFilters'
import type { GeocodeResult } from './lib/geocode'
import { haversineDistanceKm, type LatLng } from './lib/geo'
import { regionHasAgent } from './lib/regions'
import { DEFAULT_STYLE, resolveMapStyle } from './lib/mapStyles'
import { useI18n, type MessageKey } from './i18n/i18n'
import { readUrlState, writeUrlState } from './lib/urlState'
import type { DropPoint } from './types/dropPoint'
import './App.css'

const NEAREST_COUNT = 3
const THEME_KEY = 'jt-theme'
const MAP_STYLE_KEY = 'jt-map-style'

type Theme = 'light' | 'dark'

interface Discovery {
  origin: LatLng
  originLabel: string
  originSecondary?: string
  /** GPS results already have the blue "you are here" dot, so they skip the landmark pin. */
  showOriginPin: boolean
  /** null = "3 nearest" mode; a number = show everything inside that radius. */
  radiusKm: number | null
  selectedId: string | null
}

type LocateStatus = 'idle' | 'locating' | 'located' | 'denied'

const LOCATE_TITLE: Record<LocateStatus, MessageKey> = {
  idle: 'locate.idle',
  locating: 'locate.locating',
  located: 'locate.located',
  denied: 'locate.denied',
}

function LocateIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="2" />
      <path d="M12 2v3M12 19v3M22 12h-3M5 12H2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

function RecenterIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12" r="2.5" stroke="currentColor" strokeWidth="2" />
    </svg>
  )
}

function initialTheme(fromUrl: string): Theme {
  if (fromUrl === 'light' || fromUrl === 'dark') return fromUrl
  const stored = localStorage.getItem(THEME_KEY)
  if (stored === 'light' || stored === 'dark') return stored
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function initialMapStyle(fromUrl: string): string {
  if (fromUrl) return resolveMapStyle(fromUrl).id
  const stored = localStorage.getItem(MAP_STYLE_KEY)
  if (stored) return resolveMapStyle(stored).id
  return DEFAULT_STYLE
}

function pointsInArea(province: string, agent: string, region: string): DropPoint[] {
  return dropPoints.filter(
    (d) =>
      (!province || d.province === province) &&
      (!agent || d.agent === agent) &&
      (!region || regionHasAgent(region, d.agent)),
  )
}

function App() {
  const { t, num, lang } = useI18n()
  const [initialUrl] = useState(readUrlState)

  const [userLocation, setUserLocation] = useState<LatLng | null>(null)
  const [locateStatus, setLocateStatus] = useState<LocateStatus>('idle')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const controllerRef = useRef<MapController | null>(null)

  const [theme, setTheme] = useState<Theme>(() => initialTheme(initialUrl.theme))
  const [mapStyleId, setMapStyleId] = useState(() => initialMapStyle(initialUrl.map))

  const [discovery, setDiscovery] = useState<Discovery | null>(() => {
    if (initialUrl.lat === null || initialUrl.lng === null) return null
    return {
      origin: { lat: initialUrl.lat, lng: initialUrl.lng },
      originLabel: initialUrl.loc || t('origin.saved'),
      originSecondary: initialUrl.loc2 || undefined,
      showOriginPin: true,
      radiusKm: initialUrl.radius,
      selectedId: initialUrl.dp || null,
    }
  })

  const filters = useDropPointFilters(userLocation, {
    search: initialUrl.q,
    region: initialUrl.region,
    province: initialUrl.province,
    model: initialUrl.model,
    fungsi: initialUrl.fungsi,
    agent: initialUrl.agent,
  })

  const mapStyle = useMemo(() => resolveMapStyle(mapStyleId), [mapStyleId])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem(THEME_KEY, theme)
  }, [theme])

  useEffect(() => {
    localStorage.setItem(MAP_STYLE_KEY, mapStyleId)
  }, [mapStyleId])

  // Every result for the active discovery session, nearest first.
  const discoveryResults = useMemo<NearestResult[]>(() => {
    if (!discovery) return []
    const ranked = dropPoints
      .map((point) => ({ point, distanceKm: haversineDistanceKm(discovery.origin, point) }))
      .sort((a, b) => a.distanceKm - b.distanceKm)
    if (discovery.radiusKm === null) return ranked.slice(0, NEAREST_COUNT)
    return ranked.filter((r) => r.distanceKm <= discovery.radiusKm!)
  }, [discovery])

  const selectedResult = useMemo(() => {
    if (!discovery?.selectedId) return null
    return discoveryResults.find((r) => r.point.key === discovery.selectedId) ?? null
  }, [discovery, discoveryResults])

  const isRadiusMode = discovery !== null && discovery.radiusKm !== null
  const hasDrilledIn = Boolean(selectedResult)

  // Ranked pins with connectors — only in "3 nearest" mode, or the single
  // drilled-into point. Radius mode uses ordinary clustered pins instead, so a
  // point is never drawn twice (which previously stacked two markers).
  const highlightPoints = useMemo(() => {
    if (!discovery) return []
    if (selectedResult) return [selectedResult.point]
    if (isRadiusMode) return []
    return discoveryResults.map((r) => r.point)
  }, [discovery, selectedResult, isRadiusMode, discoveryResults])

  const mapPoints = useMemo(() => {
    if (!discovery) return filters.filtered
    if (selectedResult) return []
    if (isRadiusMode) return discoveryResults.map((r) => r.point)
    return []
  }, [discovery, selectedResult, isRadiusMode, discoveryResults, filters.filtered])

  // The origin pin, radius circle and connectors all disappear once the user
  // drills into a single result. Connectors additionally need `highlightPoints`
  // to be non-empty, which radius mode already guarantees is the case.
  const overlayOrigin = discovery && !hasDrilledIn ? discovery.origin : null
  const showOriginPin = Boolean(overlayOrigin && discovery?.showOriginPin)
  const circleRadiusKm = overlayOrigin ? discovery!.radiusKm : null

  // Keep the address bar in sync so the current view is always shareable.
  useEffect(() => {
    writeUrlState({
      q: filters.search,
      region: filters.region,
      province: filters.province,
      model: filters.model,
      fungsi: filters.fungsi,
      agent: filters.agent,
      lat: discovery?.origin.lat ?? null,
      lng: discovery?.origin.lng ?? null,
      loc: discovery?.originLabel ?? '',
      loc2: discovery?.originSecondary ?? '',
      radius: discovery?.radiusKm ?? null,
      dp: discovery?.selectedId ?? '',
      theme,
      map: mapStyleId,
      lang,
    })
  }, [
    filters.search,
    filters.region,
    filters.province,
    filters.model,
    filters.fungsi,
    filters.agent,
    discovery,
    theme,
    mapStyleId,
    lang,
  ])

  // Choosing a province, agent or region frames it on the map; clearing them all goes
  // back to the whole country.
  const { region, province, agent } = filters
  const lastArea = useRef(`${province}|${agent}|${region}`)
  useEffect(() => {
    const area = `${province}|${agent}|${region}`
    if (lastArea.current === area) return
    lastArea.current = area
    if (province || agent || region) controllerRef.current?.fitPoints(pointsInArea(province, agent, region))
    else controllerRef.current?.resetView()
  }, [province, agent, region])

  // A shared link opens on what it describes, not on the whole country. Built once,
  // from the state the link produced.
  const [frameInitialView] = useState(() => (controller: MapController) => {
    if (selectedResult) controller.focusHighlighted(selectedResult.point)
    else if (discovery) controller.fitPoints([discovery.origin, ...discoveryResults.map((r) => r.point)], { animate: false })
    else if (province || agent || region) controller.fitPoints(pointsInArea(province, agent, region), { animate: false })
  })

  const requestLocation = useCallback((onSuccess: (loc: LatLng) => void) => {
    if (!('geolocation' in navigator)) {
      setLocateStatus('denied')
      return
    }
    setLocateStatus('locating')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude }
        setUserLocation(loc)
        setLocateStatus('located')
        onSuccess(loc)
      },
      () => setLocateStatus('denied'),
      { timeout: 8000 },
    )
  }, [])

  const handleLocateMe = useCallback(() => requestLocation(() => {}), [requestLocation])

  const handleRecenter = useCallback(() => controllerRef.current?.resetView(), [])

  const closeSidebar = useCallback(() => setSidebarOpen(false), [])

  // Pinch on a trackpad (and Ctrl + wheel) normally zooms the whole page, which shrinks or
  // enlarges the sidebar. Over the map Leaflet already turns it into a map zoom; everywhere
  // else we stop it, so the layout keeps its size. Ctrl +/- from the keyboard still works.
  useEffect(() => {
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey) event.preventDefault()
    }
    // Safari on Mac and iOS reports pinches as gesture events instead.
    const onGesture = (event: Event) => event.preventDefault()
    window.addEventListener('wheel', onWheel, { passive: false })
    document.addEventListener('gesturestart', onGesture)
    return () => {
      window.removeEventListener('wheel', onWheel)
      document.removeEventListener('gesturestart', onGesture)
    }
  }, [])

  // Escape closes the mobile drawer, like any other overlay.
  useEffect(() => {
    if (!sidebarOpen) return
    const onKey = (event: KeyboardEvent) => {
      // An open dropdown uses Escape to close itself first.
      if (event.key === 'Escape' && !event.defaultPrevented) setSidebarOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [sidebarOpen])

  // A leftward swipe on the drawer closes it. Mostly-vertical drags are list scrolling.
  const swipeStart = useRef<{ x: number; y: number } | null>(null)
  const handleDrawerTouchStart = useCallback((event: React.TouchEvent) => {
    const touch = event.touches[0]
    swipeStart.current = { x: touch.clientX, y: touch.clientY }
  }, [])
  const handleDrawerTouchEnd = useCallback((event: React.TouchEvent) => {
    const start = swipeStart.current
    swipeStart.current = null
    if (!start) return
    const touch = event.changedTouches[0]
    const dx = touch.clientX - start.x
    const dy = touch.clientY - start.y
    if (dx < -60 && Math.abs(dx) > Math.abs(dy) * 1.5) setSidebarOpen(false)
  }, [])

  const exitDiscovery = useCallback(() => {
    setDiscovery(null)
    setModalOpen(false)
  }, [])

  const { resetFilters } = filters
  const handleReset = () => {
    exitDiscovery()
    resetFilters()
    controllerRef.current?.resetView()
  }

  const handleSelectPoint = useCallback((point: DropPoint) => {
    controllerRef.current?.focusPoint(point)
    setSidebarOpen(false)
    setModalOpen(false)
    setDiscovery(null)
  }, [])

  const handleSelectResultCard = useCallback((point: DropPoint) => {
    setDiscovery((prev) => (prev ? { ...prev, selectedId: point.key } : prev))
    controllerRef.current?.focusHighlighted(point)
    setModalOpen(false)
  }, [])

  const openDiscovery = useCallback(
    (loc: LatLng, originLabel: string, originSecondary: string | undefined, showPin: boolean) => {
      setDiscovery({
        origin: loc,
        originLabel,
        originSecondary,
        showOriginPin: showPin,
        radiusKm: null,
        selectedId: null,
      })
      setModalOpen(true)
      const nearest = dropPoints
        .map((point) => ({ point, distanceKm: haversineDistanceKm(loc, point) }))
        .sort((a, b) => a.distanceKm - b.distanceKm)
        .slice(0, NEAREST_COUNT)
        .map((r) => r.point)
      // Deferred so this fit wins over any in-flight flyTo triggered by a
      // userLocation update from the same gesture (e.g. first-time GPS locate).
      setTimeout(() => controllerRef.current?.fitPoints([loc, ...nearest]), 0)
    },
    [],
  )

  const handleFindNearest = useCallback(() => {
    if (userLocation) {
      openDiscovery(userLocation, t('origin.here'), undefined, false)
    } else {
      requestLocation((loc) => openDiscovery(loc, t('origin.here'), undefined, false))
    }
  }, [openDiscovery, requestLocation, userLocation, t])

  const handleSelectPlace = useCallback(
    (place: GeocodeResult) => {
      openDiscovery({ lat: place.lat, lng: place.lng }, place.label, place.secondary, true)
    },
    [openDiscovery],
  )

  const handleChangeRadius = useCallback(
    (radiusKm: number | null) => {
      setDiscovery((prev) => (prev ? { ...prev, radiusKm, selectedId: null } : prev))
      setModalOpen(true)
      if (!discovery) return
      const origin = discovery.origin
      const ranked = dropPoints
        .map((point) => ({ point, distanceKm: haversineDistanceKm(origin, point) }))
        .sort((a, b) => a.distanceKm - b.distanceKm)
      const inScope =
        radiusKm === null
          ? ranked.slice(0, NEAREST_COUNT)
          : ranked.filter((r) => r.distanceKm <= radiusKm)
      const targets: LatLng[] = [origin, ...inScope.map((r) => r.point)]
      setTimeout(() => controllerRef.current?.fitPoints(targets), 0)
    },
    [discovery],
  )

  const handleShowList = useCallback(() => {
    setDiscovery((prev) => (prev ? { ...prev, selectedId: null } : prev))
    setModalOpen(true)
  }, [])

  const resultCountLabel = useMemo(
    () => num(filters.filtered.length),
    [filters.filtered.length, num],
  )

  const areaLabel = [province || region, agent].filter(Boolean).join(' · ')

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))
  }, [])

  return (
    <div className="app">
      <div
        className={`sidebar-shell ${sidebarOpen ? 'open' : ''}`}
        onTouchStart={handleDrawerTouchStart}
        onTouchEnd={handleDrawerTouchEnd}
      >
        <Sidebar
          filters={filters}
          userLocation={userLocation}
          theme={theme}
          onToggleTheme={toggleTheme}
          onSelectPoint={handleSelectPoint}
          onFilterInteract={exitDiscovery}
          onReset={handleReset}
          onClose={closeSidebar}
        />
      </div>

      {sidebarOpen && <div className="sidebar-scrim" onClick={closeSidebar} />}

      <button
        type="button"
        className="menu-btn"
        aria-label={t('app.menu')}
        aria-controls="sidebar"
        aria-expanded={sidebarOpen}
        onClick={() => setSidebarOpen((v) => !v)}
      >
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M4 7h16M4 12h16M4 17h10" />
        </svg>
      </button>

      <div className="map-wrap">
        <div className="map-topbar">
          <div className="updated-chip">
            {areaLabel
              ? t('app.chipScope', { scope: areaLabel, n: resultCountLabel })
              : t('app.chip', { n: resultCountLabel })}
          </div>
        </div>

        <div className="map-search-dock">
          <TopSearchBar
            value={filters.search}
            onChange={filters.setSearch}
            allPoints={dropPoints}
            onSelectPoint={handleSelectPoint}
            onSelectPlace={handleSelectPlace}
            onClear={exitDiscovery}
          />
          {discovery && (
            <DiscoveryBanner
              label={discovery.originLabel}
              resultCount={discoveryResults.length}
              radiusKm={discovery.radiusKm}
              selectedName={selectedResult?.point.name ?? null}
              onChangeRadius={handleChangeRadius}
              onShowList={handleShowList}
              onExit={exitDiscovery}
            />
          )}
        </div>

        {/* Remounts on every failed attempt, so the message shows again each time */}
        {locateStatus === 'denied' && (
          <div className="map-toast" role="alert">
            {t('locate.denied')}
          </div>
        )}

        <div className="map-fabs">
          <MapStyleSwitcher value={mapStyleId} onChange={setMapStyleId} />
          <button
            type="button"
            className="fab-btn fab-btn--nearest"
            onClick={handleFindNearest}
            disabled={locateStatus === 'locating'}
            title={t('app.nearestTitle')}
            aria-label={t('app.nearestTitle')}
          >
            <PinIcon size={20} />
            <span>{t('app.nearest')}</span>
          </button>
          <button
            type="button"
            className="fab-btn fab-btn--icon"
            onClick={handleRecenter}
            title={t('app.recenter')}
            aria-label={t('app.recenter')}
          >
            <RecenterIcon />
          </button>
          <button
            type="button"
            className={`fab-btn fab-btn--icon locate-fab--${locateStatus}`}
            onClick={handleLocateMe}
            disabled={locateStatus === 'locating'}
            title={t(LOCATE_TITLE[locateStatus])}
            aria-label={t(LOCATE_TITLE[locateStatus])}
          >
            <LocateIcon />
          </button>
        </div>

        <MapView
          points={mapPoints}
          highlightPoints={highlightPoints}
          userLocation={userLocation}
          origin={overlayOrigin}
          originLabel={discovery?.originLabel ?? ''}
          showOriginPin={showOriginPin}
          radiusKm={circleRadiusKm}
          mapStyle={mapStyle}
          controllerRef={controllerRef}
          onReady={frameInitialView}
        />
      </div>

      <ResultsModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        originLabel={discovery?.originLabel ?? ''}
        originSecondary={discovery?.originSecondary}
        radiusKm={discovery?.radiusKm ?? null}
        results={discoveryResults}
        onSelectPoint={handleSelectResultCard}
      />
    </div>
  )
}

export default App
