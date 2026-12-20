export interface GeoCoordinates {
  lat: number
  lng: number
}

export type DistanceKind = 'straight_line_estimate' | 'road_distance' | 'protected_area' | 'unknown'

export interface OriginSelection {
  id: string
  label: string
  regionLabel: string
  coords: GeoCoordinates
  source: 'gps' | 'manual' | 'preset'
  postcode?: string
}

const BASE32 = '0123456789bcdefghjkmnpqrstuvwxyz'

const NEIGHBORS: Record<'n' | 's' | 'e' | 'w', { even: string; odd: string }> = {
  n: { even: 'p0r21436x8zb9dcf5h7kjnmqesgutwvy', odd: 'bc01fg45238967deuvhjyznpkmstqrwx' },
  s: { even: '14365h7k9dcfesgujnmqp0r2twvyx8zb', odd: '238967debc01fg45kmstqrwxuvhjyznp' },
  e: { even: 'bc01fg45238967deuvhjyznpkmstqrwx', odd: 'p0r21436x8zb9dcf5h7kjnmqesgutwvy' },
  w: { even: '238967debc01fg45kmstqrwxuvhjyznp', odd: '14365h7k9dcfesgujnmqp0r2twvyx8zb' },
}

const BORDERS: Record<'n' | 's' | 'e' | 'w', { even: string; odd: string }> = {
  n: { even: 'prxz', odd: 'bcfguvyz' },
  s: { even: '028b', odd: '0145hjnp' },
  e: { even: 'bcfguvyz', odd: 'prxz' },
  w: { even: '0145hjnp', odd: '028b' },
}

export function isValidCoordinates(coords: GeoCoordinates | null | undefined): coords is GeoCoordinates {
  if (!coords) return false
  return (
    typeof coords.lat === 'number' &&
    typeof coords.lng === 'number' &&
    Number.isFinite(coords.lat) &&
    Number.isFinite(coords.lng) &&
    coords.lat >= -90 &&
    coords.lat <= 90 &&
    coords.lng >= -180 &&
    coords.lng <= 180
  )
}

/** Encodes latitude/longitude into a standard Base32 geohash cell string. */
export function encodeGeohash(lat: number, lng: number, precision = 6): string {
  let idx = 0
  let bit = 0
  let evenBit = true
  let hash = ''

  let latMin = -90
  let latMax = 90
  let lngMin = -180
  let lngMax = 180

  while (hash.length < precision) {
    if (evenBit) {
      const lngMid = (lngMin + lngMax) / 2
      if (lng >= lngMid) {
        idx = idx * 2 + 1
        lngMin = lngMid
      } else {
        idx = idx * 2
        lngMax = lngMid
      }
    } else {
      const latMid = (latMin + latMax) / 2
      if (lat >= latMid) {
        idx = idx * 2 + 1
        latMin = latMid
      } else {
        idx = idx * 2
        latMax = latMid
      }
    }
    evenBit = !evenBit
    bit += 1
    if (bit === 5) {
      hash += BASE32.charAt(idx)
      bit = 0
      idx = 0
    }
  }
  return hash
}

function adjacentGeohash(geohash: string, direction: 'n' | 's' | 'e' | 'w'): string {
  const normalized = geohash.toLowerCase()
  if (!normalized) return ''
  const lastCh = normalized.slice(-1)
  const type = normalized.length % 2 === 0 ? 'even' : 'odd'
  let parent = normalized.slice(0, -1)

  if (BORDERS[direction][type].includes(lastCh) && parent) {
    parent = adjacentGeohash(parent, direction)
  }

  const neighborIndex = NEIGHBORS[direction][type].indexOf(lastCh)
  if (neighborIndex === -1) return normalized
  return `${parent}${BASE32.charAt(neighborIndex)}`
}

/** Returns the target geohash cell plus its 8 surrounding boundary neighbor cells. */
export function neighborGeohashes(geohash: string): string[] {
  const center = geohash.trim().toLowerCase()
  if (!center) return []
  const n = adjacentGeohash(center, 'n')
  const s = adjacentGeohash(center, 's')
  const e = adjacentGeohash(center, 'e')
  const w = adjacentGeohash(center, 'w')
  const ne = n ? adjacentGeohash(n, 'e') : ''
  const nw = n ? adjacentGeohash(n, 'w') : ''
  const se = s ? adjacentGeohash(s, 'e') : ''
  const sw = s ? adjacentGeohash(s, 'w') : ''
  return Array.from(new Set([center, n, s, e, w, ne, nw, se, sw].filter(Boolean)))
}

/** Computes Earth-surface straight-line Haversine distance in km (rounded to 0.1 km). */
export function haversineKm(from: GeoCoordinates, to: GeoCoordinates): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const earthRadiusKm = 6371
  const dLat = toRad(to.lat - from.lat)
  const dLng = toRad(to.lng - from.lng)
  const lat1 = toRad(from.lat)
  const lat2 = toRad(to.lat)

  const sinLat = Math.sin(dLat / 2)
  const sinLng = Math.sin(dLng / 2)
  const a = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)))
  return Math.round(earthRadiusKm * c * 10) / 10
}

export interface OriginGazetteerEntry {
  id: string
  label: string
  regionLabel: string
  postcode?: string
  coords: GeoCoordinates
  aliases: string[]
}

export const KNOWN_ORIGIN_GAZETTEER: readonly OriginGazetteerEntry[] = [
  {
    id: 'origin-delhi-kashmere-gate',
    label: 'Kashmere Gate, Delhi',
    regionLabel: 'Delhi NCR',
    postcode: '110006',
    coords: { lat: 28.6675, lng: 77.2286 },
    aliases: ['delhi', 'new delhi', 'kashmere gate', 'north delhi', 'isbt', '110001', '110006'],
  },
  {
    id: 'origin-delhi-anand-vihar',
    label: 'Anand Vihar, East Delhi',
    regionLabel: 'Delhi NCR',
    postcode: '110092',
    coords: { lat: 28.6469, lng: 77.316 },
    aliases: ['anand vihar', 'east delhi', '110092', '110091'],
  },
  {
    id: 'origin-delhi-nizamuddin',
    label: 'Nizamuddin & Lajpat Nagar, South Delhi',
    regionLabel: 'Delhi NCR',
    postcode: '110013',
    coords: { lat: 28.591, lng: 77.2506 },
    aliases: ['nizamuddin', 'lajpat nagar', 'south delhi', 'okhla', '110013', '110024', '110025'],
  },
  {
    id: 'origin-delhi-karol-bagh',
    label: 'Karol Bagh, Central Delhi',
    regionLabel: 'Delhi NCR',
    postcode: '110005',
    coords: { lat: 28.6514, lng: 77.1907 },
    aliases: ['karol bagh', 'central delhi', '110005'],
  },
  {
    id: 'origin-noida-sec18',
    label: 'Noida Sector 18',
    regionLabel: 'Delhi NCR',
    postcode: '201301',
    coords: { lat: 28.5708, lng: 77.3261 },
    aliases: ['noida', 'noida sector 18', 'sector 18', '201301'],
  },
  {
    id: 'origin-hamirpur',
    label: 'Hamirpur, Himachal Pradesh',
    regionLabel: 'Himachal Pradesh',
    postcode: '177001',
    coords: { lat: 31.6862, lng: 76.5213 },
    aliases: ['hamirpur', 'hamirpur hp', '177001', 'nit hamirpur', 'himachal'],
  },
  {
    id: 'origin-shimla',
    label: 'Shimla, Himachal Pradesh',
    regionLabel: 'Himachal Pradesh',
    postcode: '171001',
    coords: { lat: 31.1048, lng: 77.1734 },
    aliases: ['shimla', '171001'],
  },
  {
    id: 'origin-chandigarh',
    label: 'Chandigarh',
    regionLabel: 'Chandigarh Tri-City',
    postcode: '160017',
    coords: { lat: 30.7333, lng: 76.7794 },
    aliases: ['chandigarh', 'sector 17 chandigarh', '160017'],
  },
] as const

export const PRESET_ORIGINS: readonly OriginSelection[] = [
  {
    id: 'origin-delhi-kashmere-gate',
    label: 'Kashmere Gate, Delhi',
    regionLabel: 'Delhi NCR',
    postcode: '110006',
    coords: { lat: 28.6675, lng: 77.2286 },
    source: 'preset',
  },
  {
    id: 'origin-hamirpur',
    label: 'Hamirpur, Himachal Pradesh',
    regionLabel: 'Himachal Pradesh',
    postcode: '177001',
    coords: { lat: 31.6862, lng: 76.5213 },
    source: 'preset',
  },
  {
    id: 'origin-noida-sec18',
    label: 'Noida Sector 18',
    regionLabel: 'Delhi NCR',
    postcode: '201301',
    coords: { lat: 28.5708, lng: 77.3261 },
    source: 'preset',
  },
]

/**
 * Resolves a manual city, neighbourhood, or 6-digit PIN code without external geocoders.
 * Never fabricates coordinates for unknown addresses (returns null).
 */
export function resolveManualOrigin(query: string): OriginSelection | null {
  const cleaned = query.trim().toLowerCase()
  if (!cleaned) return null

  const exactMatch = KNOWN_ORIGIN_GAZETTEER.find(
    entry =>
      entry.label.toLowerCase() === cleaned ||
      entry.postcode === cleaned ||
      entry.aliases.some(alias => alias === cleaned),
  )
  if (exactMatch) {
    return {
      id: exactMatch.id,
      label: exactMatch.label,
      regionLabel: exactMatch.regionLabel,
      postcode: exactMatch.postcode,
      coords: exactMatch.coords,
      source: 'manual',
    }
  }

  const partialMatch = KNOWN_ORIGIN_GAZETTEER.find(entry =>
    entry.aliases.some(alias => alias.length >= 4 && (cleaned.includes(alias) || alias.includes(cleaned))),
  )
  if (partialMatch) {
    return {
      id: partialMatch.id,
      label: partialMatch.label,
      regionLabel: partialMatch.regionLabel,
      postcode: partialMatch.postcode,
      coords: partialMatch.coords,
      source: 'manual',
    }
  }

  return null
}

/** Computes transparent origin-to-destination distance without inventing unknown locations. */
export function computeOriginDistance(
  origin: GeoCoordinates | null | undefined,
  targetCoords: GeoCoordinates | null | undefined,
  addressPrivacy?: 'public' | 'protected' | string,
): { distanceKm: number | null; distanceKind: DistanceKind } {
  if (addressPrivacy === 'protected') {
    return { distanceKm: null, distanceKind: 'protected_area' }
  }
  if (!isValidCoordinates(origin) || !isValidCoordinates(targetCoords)) {
    return { distanceKm: null, distanceKind: 'unknown' }
  }
  return {
    distanceKm: haversineKm(origin, targetCoords),
    distanceKind: 'straight_line_estimate',
  }
}

/** Formats straight-line estimates separately from road distance or unknown locations. */
export function formatDistanceLabel(distanceKm: number | null, distanceKind: DistanceKind): string {
  if (distanceKind === 'protected_area') {
    return 'Approximate neighbourhood · address protected'
  }
  if (typeof distanceKm !== 'number' || !Number.isFinite(distanceKm)) {
    return 'Distance unavailable (unknown location)'
  }
  if (distanceKind === 'road_distance') {
    return `${distanceKm} km by road`
  }
  return `~${distanceKm} km straight-line`
}

/** Projects real lat/lng points onto a 10%..90% canvas box centred around active results/origin. */
export function projectCoordinatesToMap(
  points: ReadonlyArray<{ id: string; coords: GeoCoordinates | null | undefined }>,
  origin?: GeoCoordinates | null,
): Record<string, { x: number; y: number }> {
  const valid = points.filter((p): p is { id: string; coords: GeoCoordinates } => isValidCoordinates(p.coords))
  if (valid.length === 0) return {}

  const allLats = valid.map(v => v.coords.lat).concat(isValidCoordinates(origin) ? [origin.lat] : [])
  const allLngs = valid.map(v => v.coords.lng).concat(isValidCoordinates(origin) ? [origin.lng] : [])

  const minLat = Math.min(...allLats)
  const maxLat = Math.max(...allLats)
  const minLng = Math.min(...allLngs)
  const maxLng = Math.max(...allLngs)

  const latSpan = Math.max(0.06, maxLat - minLat)
  const lngSpan = Math.max(0.06, maxLng - minLng)

  const out: Record<string, { x: number; y: number }> = {}
  for (const item of valid) {
    const nx = (item.coords.lng - minLng) / lngSpan
    const ny = (maxLat - item.coords.lat) / latSpan // higher lat = higher up (smaller y%)
    out[item.id] = {
      x: Math.round((14 + nx * 72) * 10) / 10,
      y: Math.round((16 + ny * 68) * 10) / 10,
    }
  }
  return out
}
