/**
 * Operational regions, each a group of agents. Add a region here and it shows
 * up in the "Wilayah" filter; agents not listed belong to no region yet.
 */
export const REGIONS: Record<string, readonly string[]> = {
  SUMBAGUT: ['AGENT01', 'AGENT02', 'AGENT03'],
  JABODETABEK: ['AGENT40', 'AGENT14', 'AGENT15', 'AGENT12', 'AGENT13'],
}

export const REGION_NAMES = Object.keys(REGIONS)

export function regionHasAgent(region: string, agent: string): boolean {
  return REGIONS[region]?.includes(agent) ?? false
}
