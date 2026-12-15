import { useMemo, useState } from 'react'
import { dropPoints } from '../data/dropPoints'
import { haversineDistanceKm, type LatLng } from '../lib/geo'
import { REGIONS, REGION_NAMES, regionHasAgent } from '../lib/regions'
import { matchesDropPointQuery } from '../lib/search'
import type { DropPoint } from '../types/dropPoint'

export interface InitialFilters {
  search?: string
  region?: string
  province?: string
  model?: string
  fungsi?: string
  agent?: string
}

/** AGENT01, AGENT02, … — sorted by their numeric suffix, not lexically. */
function agentOrder(value: string): number {
  const digits = value.replace(/\D/g, '')
  return digits ? Number(digits) : Number.MAX_SAFE_INTEGER
}

export function useDropPointFilters(userLocation: LatLng | null, initial: InitialFilters = {}) {
  const [search, setSearch] = useState(initial.search ?? '')
  const [region, setRegionState] = useState(initial.region && REGIONS[initial.region] ? initial.region : '')
  const [province, setProvince] = useState(initial.province ?? '')
  const [model, setModel] = useState(initial.model ?? '')
  const [fungsi, setFungsi] = useState(initial.fungsi ?? '')
  const [agent, setAgent] = useState(initial.agent ?? '')

  // Inside a region, the province and agent lists only offer what that region has.
  const provinces = useMemo(
    () =>
      [...new Set(dropPoints.filter((d) => !region || regionHasAgent(region, d.agent)).map((d) => d.province))].sort(),
    [region],
  )
  const models = useMemo(() => [...new Set(dropPoints.map((d) => d.model))].sort(), [])
  const fungsis = useMemo(() => [...new Set(dropPoints.map((d) => d.fungsi))].sort(), [])
  const agents = useMemo(
    () =>
      [...new Set(dropPoints.map((d) => d.agent))]
        .filter((a) => a && (!region || regionHasAgent(region, a)))
        .sort((a, b) => agentOrder(a) - agentOrder(b)),
    [region],
  )

  // Choosing a region drops a province or agent that lies outside it, so the
  // filters can never combine into an empty map by accident.
  const setRegion = (next: string) => {
    setRegionState(next)
    if (!next) return
    const inside = dropPoints.filter((d) => regionHasAgent(next, d.agent))
    if (province && !inside.some((d) => d.province === province)) setProvince('')
    if (agent && !regionHasAgent(next, agent)) setAgent('')
  }

  const filtered = useMemo(() => {
    const matches = dropPoints.filter((d) => {
      const matchQ = matchesDropPointQuery(d, search)
      const matchR = !region || regionHasAgent(region, d.agent)
      const matchP = !province || d.province === province
      const matchM = !model || d.model === model
      const matchF = !fungsi || d.fungsi === fungsi
      const matchA = !agent || d.agent === agent
      return matchQ && matchR && matchP && matchM && matchF && matchA
    })

    if (!userLocation) return matches

    return [...matches].sort(
      (a, b) => haversineDistanceKm(userLocation, a) - haversineDistanceKm(userLocation, b),
    )
  }, [search, region, province, model, fungsi, agent, userLocation])

  const resetFilters = () => {
    setSearch('')
    setRegionState('')
    setProvince('')
    setModel('')
    setFungsi('')
    setAgent('')
  }

  const hasActiveFilters = Boolean(search || region || province || model || fungsi || agent)

  return {
    search,
    setSearch,
    region,
    setRegion,
    regions: REGION_NAMES,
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
    resetFilters,
    hasActiveFilters,
  }
}

export type DropPointFilters = ReturnType<typeof useDropPointFilters>
export type { DropPoint }
