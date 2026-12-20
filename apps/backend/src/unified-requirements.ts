import {
  computeDemandAccounting,
  computeOriginDistance,
  encodeGeohash,
  isValidCoordinates,
  neighborGeohashes,
  resolveManualOrigin,
  type DistanceKind,
  type GeoCoordinates,
} from '@raahat/workflow'
import type { Identity } from './dispatch-ledger.ts'
import { resolveEffectiveMembership, type SafeMembershipSummary } from './memberships.ts'

export const APPROVED_REQ_GSI_PK = 'REQ_PUBLIC#APPROVED'
export const EXT_SHELTER_GSI_PREFIX = 'EXT#SHELTER#'

export function externalDonationGsiPk(shelterId: string): string {
  return `${EXT_SHELTER_GSI_PREFIX}${shelterId}`
}

export const REQUIREMENT_CATEGORIES = [
  'Blankets',
  'Clothing',
  'Food',
  'Medicines',
  'Hygiene Products',
  'Other Essentials',
] as const

export type RequirementCategory = (typeof REQUIREMENT_CATEGORIES)[number]
export type RequirementUrgency = 'critical' | 'urgent' | 'normal'

const URGENCY_RANK: Record<RequirementUrgency, string> = {
  critical: '0',
  urgent: '1',
  normal: '2',
}

const KNOWN_SHELTERS: Record<
  string,
  { name: string; defaultArea: string; addressPrivacy?: 'public' | 'protected'; publicCoordinates?: GeoCoordinates | null }
> = {
  'shelter-basera': {
    name: 'Basera Night Shelter',
    defaultArea: 'Kashmere Gate, North Delhi',
    addressPrivacy: 'public',
    publicCoordinates: { lat: 28.6675, lng: 77.2286 },
  },
  'shelter-umeed': {
    name: 'Umeed Family Transit Home',
    defaultArea: 'Anand Vihar, East Delhi',
    addressPrivacy: 'public',
    publicCoordinates: { lat: 28.6469, lng: 77.316 },
  },
  'shelter-seva': {
    name: 'Seva Sadan Women & Child Care',
    defaultArea: 'Nizamuddin West, South Delhi',
    addressPrivacy: 'public',
    publicCoordinates: { lat: 28.591, lng: 77.2506 },
  },
  'shelter-hamirpur': {
    name: 'Shakti Night Shelter Hamirpur',
    defaultArea: 'Hamirpur Bus Stand, Hamirpur',
    addressPrivacy: 'public',
    publicCoordinates: { lat: 31.6862, lng: 76.5213 },
  },
  'shelter-aanchal': {
    name: 'Aanchal Women & Children Safe House',
    defaultArea: 'South Delhi Sanctuary Zone',
    addressPrivacy: 'protected',
    publicCoordinates: null,
  },
  A: {
    name: 'Community night shelter',
    defaultArea: 'Central Relief Zone',
    addressPrivacy: 'public',
    publicCoordinates: { lat: 28.6514, lng: 77.1907 },
  },
  B: {
    name: 'Neighbourhood night shelter',
    defaultArea: 'East Relief Zone',
    addressPrivacy: 'public',
    publicCoordinates: { lat: 28.6469, lng: 77.316 },
  },
}

export interface StoredApprovedRequirement {
  pk: string
  gsi1pk: string
  gsi1sk: string
  id: string
  shelterId: string
  shelterName: string
  area: string
  category: RequirementCategory
  itemTitle: string
  conditionAccepted: string
  requested: number
  received: number
  promised: number
  reserved: number
  inTransit: number
  disputed?: number
  urgency: RequirementUrgency
  deadlineLabel: string
  description?: string
  unit?: string
  directDeliveryAllowed?: boolean
  instructions?: string
  verified: boolean
  verificationStatus: 'verified'
  status: 'active' | 'paused' | 'closed'
  version: number
  createdBySub: string
  updatedAt: string
  expiresAtIso?: string
  addressPrivacy?: 'public' | 'protected'
  publicCoordinates?: GeoCoordinates | null
  geohash?: string
  /** Server-only entrance metadata; strictly omitted by public projections. */
  sensitiveEntrance?: {
    lat: number
    lng: number
    streetAddress?: string
    gatePin?: string
  }
}

export interface SafePublicRequirement {
  id: string
  shelterId: string
  shelterName: string
  area: string
  category: RequirementCategory
  itemTitle: string
  conditionAccepted: string
  requested: number
  received: number
  promised: number
  reserved: number
  inTransit: number
  disputed: number
  surplus: number
  remainingOpen: number
  urgency: RequirementUrgency
  deadlineLabel: string
  description?: string
  unit?: string
  directDeliveryAllowed?: boolean
  instructions?: string
  verified: boolean
  verificationStatus: 'verified'
  status: 'active'
  version: number
  updatedAt: string
  addressPrivacy: 'public' | 'protected'
  publicCoordinates?: GeoCoordinates | null
  geohash?: string
  distanceKm?: number | null
  distanceKind?: DistanceKind
}

export type SafeShelterRequirement = Omit<SafePublicRequirement, 'status'> & {
  status: 'active' | 'paused' | 'closed'
}

export interface StoredExternalDonation {
  pk: string
  gsi1pk: string
  gsi1sk: string
  id: string
  operationId: string
  shelterId: string
  requirementId: string
  itemTitle: string
  unit: string
  sourceLabel: string
  quantity: number
  note?: string
  recordedBySub: string
  recordedAt: string
}

export interface SafeExternalDonation {
  id: string
  shelterId: string
  requirementId: string
  itemTitle: string
  unit: string
  sourceLabel: string
  quantity: number
  note?: string
  recordedAt: string
}

export interface PublishRequirementArgs {
  operationId: string
  shelterId: string
  category: string
  itemTitle: string
  quantity: number
  conditionAccepted: string
  urgency: string
  deadlineLabel: string
  description?: string | null
  area?: string | null
  unit?: string | null
  directDeliveryAllowed?: boolean | null
  instructions?: string | null
}

function isCategory(val: string): val is RequirementCategory {
  return (REQUIREMENT_CATEGORIES as readonly string[]).includes(val)
}

function isUrgency(val: string): val is RequirementUrgency {
  return val === 'critical' || val === 'urgent' || val === 'normal'
}

export function authorizePublisherForShelter(
  caller: Identity | null,
  membership: SafeMembershipSummary | null,
  shelterId: string,
): { ok: true } | { ok: false; message: string } {
  if (!caller || !membership) {
    return { ok: false, message: 'Sign in with an approved organisation account before publishing requirements.' }
  }
  if (membership.status === 'suspended' || membership.status === 'rejected') {
    return { ok: false, message: 'Your organisation permissions are suspended. Contact Raahat administrators.' }
  }
  if (membership.status !== 'approved') {
    return { ok: false, message: 'Your organisation application is still pending verification and cannot publish live requirements yet.' }
  }
  if (membership.role === 'coordinator' || membership.approvedShelterIds.includes('*')) {
    return { ok: true }
  }
  if (membership.role === 'shelter' && membership.approvedShelterIds.includes(shelterId)) {
    return { ok: true }
  }
  return { ok: false, message: 'You are not authorised to publish requirements for this shelter.' }
}

export function canPublishForShelter(caller: Identity, shelterId: string): boolean {
  return authorizePublisherForShelter(caller, resolveEffectiveMembership(caller, undefined), shelterId).ok
}

export function validateAndBuildRequirementRecord(
  caller: Identity | null,
  args: PublishRequirementArgs,
  nowIso: string,
  membership?: SafeMembershipSummary | null,
): { ok: true; record: StoredApprovedRequirement; fingerprint: string } | { ok: false; code: 'FORBIDDEN' | 'INVALID_INPUT'; message: string } {
  const effectiveMembership = membership === undefined ? resolveEffectiveMembership(caller, undefined) : membership
  const shelterId = args.shelterId.trim()
  if (!shelterId) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Select a valid shelter before publishing.' }
  }
  const authCheck = authorizePublisherForShelter(caller, effectiveMembership, shelterId)
  if (!caller || !authCheck.ok) {
    return { ok: false, code: 'FORBIDDEN', message: authCheck.ok ? 'Sign in required.' : authCheck.message }
  }
  if (!/^[a-zA-Z0-9-]{16,64}$/.test(args.operationId)) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Valid operationId (16–64 chars) is required.' }
  }
  if (!isCategory(args.category)) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Select a valid supply category.' }
  }
  const itemTitle = args.itemTitle.trim()
  if (itemTitle.length < 2 || itemTitle.length > 120) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Enter an item name between 2 and 120 characters.' }
  }
  if (!Number.isSafeInteger(args.quantity) || args.quantity < 1 || args.quantity > 100_000) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Quantity must be a whole number between 1 and 100,000.' }
  }
  if (!isUrgency(args.urgency)) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Select a valid urgency level.' }
  }
  const conditionAccepted = args.conditionAccepted.trim() || 'Clean & usable'
  const deadlineLabel = args.deadlineLabel.trim() || 'Needed this week'
  const shelterMeta = KNOWN_SHELTERS[shelterId] ?? { name: shelterId, defaultArea: 'Delhi NCR' }
  const area = args.area?.trim() || shelterMeta.defaultArea
  const description = args.description?.trim() || undefined
  const unit = args.unit?.trim() || 'units'
  const directDeliveryAllowed = args.directDeliveryAllowed ?? true
  const instructions = args.instructions?.trim() || undefined
  const addressPrivacy = shelterMeta.addressPrivacy ?? 'public'
  const publicCoordinates =
    addressPrivacy === 'protected' ? null : (shelterMeta.publicCoordinates ?? null)
  const geohash =
    addressPrivacy === 'protected' || !isValidCoordinates(publicCoordinates)
      ? undefined
      : encodeGeohash(publicCoordinates.lat, publicCoordinates.lng, 6)

  const id = `req-${args.operationId.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 32)}`
  const record: StoredApprovedRequirement = {
    pk: `REQ#${id}`,
    gsi1pk: APPROVED_REQ_GSI_PK,
    gsi1sk: `${URGENCY_RANK[args.urgency]}#${nowIso}#${id}`,
    id,
    shelterId,
    shelterName: shelterMeta.name,
    area,
    category: args.category,
    itemTitle,
    conditionAccepted,
    requested: args.quantity,
    received: 0,
    promised: 0,
    reserved: 0,
    inTransit: 0,
    disputed: 0,
    urgency: args.urgency,
    deadlineLabel,
    unit,
    directDeliveryAllowed,
    ...(instructions ? { instructions } : {}),
    ...(description ? { description } : {}),
    addressPrivacy,
    ...(publicCoordinates ? { publicCoordinates } : {}),
    ...(geohash ? { geohash } : {}),
    verified: true,
    verificationStatus: 'verified',
    status: 'active',
    version: 1,
    createdBySub: caller.sub,
    updatedAt: nowIso,
  }
  const fingerprint = `${shelterId}|${args.category}|${itemTitle}|${args.quantity}|${args.urgency}|${conditionAccepted}|${deadlineLabel}`
  return { ok: true, record, fingerprint }
}

/**
 * Explicit public allow-list projection — excludes DynamoDB keys, createdBySub, and internal metadata.
 */
export function toSafeShelterRequirement(item: Partial<StoredApprovedRequirement>): SafeShelterRequirement | null {
  if (
    !item.id ||
    !item.shelterId ||
    !item.shelterName ||
    !item.category ||
    !item.itemTitle ||
    typeof item.requested !== 'number' ||
    (item.status !== 'active' && item.status !== 'paused' && item.status !== 'closed')
  ) {
    return null
  }
  const received = item.received ?? 0
  const promised = item.promised ?? 0
  const reserved = item.reserved ?? 0
  const inTransit = item.inTransit ?? 0
  const disputed = item.disputed ?? 0
  const acct = computeDemandAccounting({
    requested: item.requested,
    received,
    promised,
    reserved,
    inTransit,
    disputed,
  })
  const shelterMeta = KNOWN_SHELTERS[item.shelterId]
  const addressPrivacy: 'public' | 'protected' =
    item.addressPrivacy === 'protected' || shelterMeta?.addressPrivacy === 'protected' ? 'protected' : 'public'
  const candidateCoords = item.publicCoordinates ?? shelterMeta?.publicCoordinates ?? null
  const safePublicCoords =
    addressPrivacy === 'protected' || !isValidCoordinates(candidateCoords) ? null : candidateCoords
  const safeGeohash =
    addressPrivacy === 'protected' || !safePublicCoords
      ? undefined
      : item.geohash ?? encodeGeohash(safePublicCoords.lat, safePublicCoords.lng, 6)

  return {
    id: item.id,
    shelterId: item.shelterId,
    shelterName: item.shelterName,
    area: item.area ?? 'Delhi NCR',
    category: item.category,
    itemTitle: item.itemTitle,
    conditionAccepted: item.conditionAccepted ?? 'Clean & usable',
    requested: item.requested,
    received,
    promised,
    reserved,
    inTransit,
    disputed,
    surplus: acct.surplusCoverage,
    remainingOpen: acct.openContributionCapacity,
    urgency: item.urgency ?? 'normal',
    deadlineLabel: item.deadlineLabel ?? 'Needed this week',
    unit: item.unit ?? 'units',
    directDeliveryAllowed: item.directDeliveryAllowed ?? true,
    ...(item.instructions ? { instructions: item.instructions } : {}),
    ...(item.description ? { description: item.description } : {}),
    verified: Boolean(item.verified ?? true),
    verificationStatus: 'verified',
    status: item.status,
    version: item.version ?? 1,
    updatedAt: item.updatedAt ?? new Date().toISOString(),
    addressPrivacy,
    ...(safePublicCoords ? { publicCoordinates: safePublicCoords } : { publicCoordinates: null }),
    ...(safeGeohash ? { geohash: safeGeohash } : {}),
  }
}

export function toSafePublicRequirement(
  item: Partial<StoredApprovedRequirement>,
  nowIso: string = new Date().toISOString(),
): SafePublicRequirement | null {
  const safe = toSafeShelterRequirement(item)
  if (!safe || safe.status !== 'active' || !safe.verified) {
    return null
  }
  if (item.expiresAtIso) {
    const expMs = Date.parse(item.expiresAtIso)
    const nowMs = Date.parse(nowIso)
    if (Number.isFinite(expMs) && Number.isFinite(nowMs) && expMs <= nowMs) {
      return null
    }
  }
  return { ...safe, status: 'active' }
}

/**
 * Applies DynamoDB geohash candidate + adjacent-cell boundary filtering and Lambda Haversine distance
 * without inventing distances for unknown origins or leaking protected shelter coordinates.
 */
export function filterAndSortPublicRequirementsByOrigin(
  items: ReadonlyArray<SafePublicRequirement>,
  options: {
    originLat?: number | null
    originLng?: number | null
    originQuery?: string | null
    radiusKm?: number | null
  },
): SafePublicRequirement[] {
  const explicitOrigin =
    typeof options.originLat === 'number' &&
    typeof options.originLng === 'number' &&
    isValidCoordinates({ lat: options.originLat, lng: options.originLng })
      ? { lat: options.originLat, lng: options.originLng }
      : null
  const manualOrigin = !explicitOrigin && options.originQuery ? resolveManualOrigin(options.originQuery)?.coords ?? null : null
  const origin = explicitOrigin ?? manualOrigin

  const radiusKm =
    typeof options.radiusKm === 'number' && Number.isFinite(options.radiusKm) && options.radiusKm > 0
      ? options.radiusKm
      : null

  const candidateCells = origin
    ? new Set(neighborGeohashes(encodeGeohash(origin.lat, origin.lng, 4)))
    : null

  const enriched: SafePublicRequirement[] = []
  for (const item of items) {
    const { distanceKm, distanceKind } = computeOriginDistance(
      origin,
      item.publicCoordinates ?? null,
      item.addressPrivacy,
    )

    if (radiusKm !== null && origin) {
      if (item.addressPrivacy === 'protected' || distanceKm === null) {
        continue
      }
      if (radiusKm <= 25 && candidateCells && item.geohash) {
        const cell4 = item.geohash.slice(0, 4).toLowerCase()
        if (!candidateCells.has(cell4)) {
          continue
        }
      }
      if (distanceKm > radiusKm) {
        continue
      }
    }

    enriched.push({
      ...item,
      publicCoordinates: item.addressPrivacy === 'protected' ? null : (item.publicCoordinates ?? null),
      distanceKm,
      distanceKind,
    })
  }

  if (origin) {
    enriched.sort((a, b) => {
      const da = typeof a.distanceKm === 'number' ? a.distanceKm : Number.POSITIVE_INFINITY
      const db = typeof b.distanceKm === 'number' ? b.distanceKm : Number.POSITIVE_INFINITY
      return da - db || a.id.localeCompare(b.id)
    })
  }
  return enriched
}

export function toSafeExternalDonation(item: Partial<StoredExternalDonation>): SafeExternalDonation | null {
  if (!item.id || !item.shelterId || !item.requirementId || !item.itemTitle || !item.sourceLabel || typeof item.quantity !== 'number') {
    return null
  }
  return {
    id: item.id,
    shelterId: item.shelterId,
    requirementId: item.requirementId,
    itemTitle: item.itemTitle,
    unit: item.unit ?? 'units',
    sourceLabel: item.sourceLabel,
    quantity: item.quantity,
    ...(item.note ? { note: item.note } : {}),
    recordedAt: item.recordedAt ?? new Date().toISOString(),
  }
}

export function validateAndBuildDemandRevision(
  caller: Identity | null,
  membership: SafeMembershipSummary | null,
  req: StoredApprovedRequirement | undefined,
  args: {
    operationId: string
    expectedVersion: number
    requested?: number | null
    status?: string | null
    category?: string | null
    itemTitle?: string | null
    unit?: string | null
    conditionAccepted?: string | null
    urgency?: string | null
    deadlineLabel?: string | null
    directDeliveryAllowed?: boolean | null
    instructions?: string | null
  },
  nowIso: string,
):
  | { ok: true; updatedReq: StoredApprovedRequirement; surplusUnits: number; fingerprint: string }
  | { ok: false; code: 'FORBIDDEN' | 'INVALID_INPUT' | 'CONFLICT'; message: string } {
  if (!caller || !req) {
    return { ok: false, code: !caller ? 'FORBIDDEN' : 'INVALID_INPUT', message: 'Requirement not found or not signed in.' }
  }
  const auth = authorizePublisherForShelter(caller, membership, req.shelterId)
  if (!auth.ok) {
    return { ok: false, code: 'FORBIDDEN', message: auth.message }
  }
  if (!/^[a-zA-Z0-9-]{16,64}$/.test(args.operationId)) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Valid operationId (16–64 chars) is required.' }
  }
  if (req.version !== args.expectedVersion) {
    return { ok: false, code: 'CONFLICT', message: 'Requirement changed concurrently. Refresh and retry.' }
  }
  const nextRequested = args.requested != null ? args.requested : req.requested
  if (!Number.isSafeInteger(nextRequested) || nextRequested < req.received || nextRequested > 100_000) {
    return {
      ok: false,
      code: 'INVALID_INPUT',
      message: `Requested quantity cannot be reduced below already received units (${req.received}).`,
    }
  }
  const nextStatus = (args.status?.trim() || req.status) as StoredApprovedRequirement['status']
  if (nextStatus !== 'active' && nextStatus !== 'paused' && nextStatus !== 'closed') {
    return { ok: false, code: 'INVALID_INPUT', message: 'Status must be active, paused, or closed.' }
  }
  const nextCategory = args.category?.trim() || req.category
  if (!isCategory(nextCategory)) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Select a valid supply category.' }
  }
  const nextItemTitle = args.itemTitle != null ? args.itemTitle.trim() : req.itemTitle
  if (nextItemTitle.length < 2 || nextItemTitle.length > 120) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Item title must be between 2 and 120 characters.' }
  }
  const nextUrgency = (args.urgency?.trim() || req.urgency) as RequirementUrgency
  if (!isUrgency(nextUrgency)) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Select a valid urgency level.' }
  }
  const nextUnit = args.unit !== undefined && args.unit !== null ? (args.unit.trim() || 'units') : (req.unit ?? 'units')
  const nextCondition = args.conditionAccepted != null ? (args.conditionAccepted.trim() || req.conditionAccepted) : req.conditionAccepted
  const nextDeadline = args.deadlineLabel != null ? (args.deadlineLabel.trim() || req.deadlineLabel) : req.deadlineLabel
  const nextDirect = args.directDeliveryAllowed != null ? args.directDeliveryAllowed : (req.directDeliveryAllowed ?? true)
  const nextInstructions = args.instructions !== undefined ? (args.instructions?.trim() || undefined) : req.instructions

  const acct = computeDemandAccounting({
    requested: nextRequested,
    received: req.received,
    promised: req.promised,
    reserved: req.reserved,
    inTransit: req.inTransit,
    disputed: req.disputed ?? 0,
  })
  const updatedReq: StoredApprovedRequirement = {
    ...req,
    gsi1sk: `${URGENCY_RANK[nextUrgency]}#${req.gsi1sk.split('#')[1] ?? nowIso}#${req.id}`,
    category: nextCategory,
    itemTitle: nextItemTitle,
    unit: nextUnit,
    conditionAccepted: nextCondition,
    urgency: nextUrgency,
    deadlineLabel: nextDeadline,
    directDeliveryAllowed: nextDirect,
    ...(nextInstructions ? { instructions: nextInstructions } : {}),
    requested: nextRequested,
    status: nextStatus,
    version: req.version + 1,
    updatedAt: nowIso,
  }
  const fingerprint = `${req.id}|${args.expectedVersion}|${nextRequested}|${nextStatus}|${nextCategory}|${nextItemTitle}|${nextUnit}|${nextUrgency}|${nextDirect}`
  return { ok: true, updatedReq, surplusUnits: acct.surplusCoverage, fingerprint }
}

export function validateAndBuildExternalDonation(
  caller: Identity | null,
  membership: SafeMembershipSummary | null,
  req: StoredApprovedRequirement | undefined,
  args: {
    operationId: string
    expectedVersion: number
    sourceLabel: string
    quantity: number
    note?: string | null
  },
  nowIso: string,
):
  | {
      ok: true
      donation: StoredExternalDonation
      updatedReq: StoredApprovedRequirement
      surplusUnits: number
      fingerprint: string
    }
  | { ok: false; code: 'FORBIDDEN' | 'INVALID_INPUT' | 'CONFLICT'; message: string } {
  if (!caller || !req) {
    return { ok: false, code: !caller ? 'FORBIDDEN' : 'INVALID_INPUT', message: 'Requirement not found or sign in required.' }
  }
  const auth = authorizePublisherForShelter(caller, membership, req.shelterId)
  if (!auth.ok) {
    return { ok: false, code: 'FORBIDDEN', message: auth.message }
  }
  if (!/^[a-zA-Z0-9-]{16,64}$/.test(args.operationId)) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Valid operationId (16–64 chars) is required.' }
  }
  if (req.version !== args.expectedVersion) {
    return { ok: false, code: 'CONFLICT', message: 'Requirement changed concurrently. Refresh and retry.' }
  }
  if (req.status === 'closed') {
    return { ok: false, code: 'INVALID_INPUT', message: 'Closed requirement cannot accept new offline donations.' }
  }
  const sourceLabel = args.sourceLabel.trim()
  if (sourceLabel.length < 2 || sourceLabel.length > 120) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Enter an external source label (2–120 characters).' }
  }
  if (!Number.isSafeInteger(args.quantity) || args.quantity < 1 || args.quantity > 100_000) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Quantity must be a whole number between 1 and 100,000.' }
  }
  const note = args.note?.trim() || undefined
  const id = `ext-${args.operationId.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 32)}`
  const donation: StoredExternalDonation = {
    pk: `EXT#${id}`,
    gsi1pk: externalDonationGsiPk(req.shelterId),
    gsi1sk: `${nowIso}#${id}`,
    id,
    operationId: args.operationId,
    shelterId: req.shelterId,
    requirementId: req.id,
    itemTitle: req.itemTitle,
    unit: req.unit ?? 'units',
    sourceLabel,
    quantity: args.quantity,
    ...(note ? { note } : {}),
    recordedBySub: caller.sub,
    recordedAt: nowIso,
  }
  const updatedReq: StoredApprovedRequirement = {
    ...req,
    received: req.received + args.quantity,
    version: req.version + 1,
    updatedAt: nowIso,
  }
  const acct = computeDemandAccounting({
    requested: updatedReq.requested,
    received: updatedReq.received,
    promised: updatedReq.promised,
    reserved: updatedReq.reserved,
    inTransit: updatedReq.inTransit,
    disputed: updatedReq.disputed,
  })
  const fingerprint = `${req.id}|${args.expectedVersion}|${sourceLabel}|${args.quantity}`
  return { ok: true, donation, updatedReq, surplusUnits: acct.surplusCoverage, fingerprint }
}
