import type { Identity } from './dispatch-ledger.ts'

export const APPROVED_REQ_GSI_PK = 'REQ_PUBLIC#APPROVED'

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

const KNOWN_SHELTERS: Record<string, { name: string; defaultArea: string }> = {
  'shelter-basera': { name: 'Basera Night Shelter', defaultArea: 'Kashmere Gate, North Delhi' },
  'shelter-umeed': { name: 'Umeed Family Transit Home', defaultArea: 'Anand Vihar, East Delhi' },
  'shelter-seva': { name: 'Seva Sadan Women & Child Care', defaultArea: 'Nizamuddin West, South Delhi' },
  A: { name: 'Community night shelter', defaultArea: 'Central Relief Zone' },
  B: { name: 'Neighbourhood night shelter', defaultArea: 'East Relief Zone' },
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
  urgency: RequirementUrgency
  deadlineLabel: string
  description?: string
  verified: boolean
  verificationStatus: 'verified'
  status: 'active' | 'paused' | 'closed'
  version: number
  createdBySub: string
  updatedAt: string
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
  remainingOpen: number
  urgency: RequirementUrgency
  deadlineLabel: string
  description?: string
  verified: boolean
  verificationStatus: 'verified'
  status: 'active'
  version: number
  updatedAt: string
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
}

function isCategory(val: string): val is RequirementCategory {
  return (REQUIREMENT_CATEGORIES as readonly string[]).includes(val)
}

function isUrgency(val: string): val is RequirementUrgency {
  return val === 'critical' || val === 'urgent' || val === 'normal'
}

export function canPublishForShelter(caller: Identity, shelterId: string): boolean {
  if (caller.groups.includes('Coordinator')) return true
  if (caller.groups.includes('ShelterManager')) {
    return shelterId === 'shelter-basera' || shelterId === 'A'
  }
  if (caller.groups.includes('ShelterManagerB')) {
    return shelterId === 'shelter-umeed' || shelterId === 'B'
  }
  return false
}

export function validateAndBuildRequirementRecord(
  caller: Identity | null,
  args: PublishRequirementArgs,
  nowIso: string,
): { ok: true; record: StoredApprovedRequirement; fingerprint: string } | { ok: false; code: 'FORBIDDEN' | 'INVALID_INPUT'; message: string } {
  if (!caller || (!caller.groups.includes('Coordinator') && !caller.groups.includes('ShelterManager') && !caller.groups.includes('ShelterManagerB'))) {
    return { ok: false, code: 'FORBIDDEN', message: 'Only authorised shelter representatives or coordinators can publish live requirements.' }
  }
  const shelterId = args.shelterId.trim()
  if (!shelterId || !canPublishForShelter(caller, shelterId)) {
    return { ok: false, code: 'FORBIDDEN', message: 'You are not authorised to publish requirements for this shelter.' }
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
    urgency: args.urgency,
    deadlineLabel,
    ...(description ? { description } : {}),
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
export function toSafePublicRequirement(item: Partial<StoredApprovedRequirement>): SafePublicRequirement | null {
  if (
    !item.id ||
    !item.shelterId ||
    !item.shelterName ||
    !item.category ||
    !item.itemTitle ||
    typeof item.requested !== 'number' ||
    item.status !== 'active'
  ) {
    return null
  }
  const received = item.received ?? 0
  const promised = item.promised ?? 0
  const reserved = item.reserved ?? 0
  const inTransit = item.inTransit ?? 0
  const remainingOpen = Math.max(0, item.requested - received - promised - reserved - inTransit)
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
    remainingOpen,
    urgency: item.urgency ?? 'normal',
    deadlineLabel: item.deadlineLabel ?? 'Needed this week',
    ...(item.description ? { description: item.description } : {}),
    verified: Boolean(item.verified ?? true),
    verificationStatus: 'verified',
    status: 'active',
    version: item.version ?? 1,
    updatedAt: item.updatedAt ?? new Date().toISOString(),
  }
}
