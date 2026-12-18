import { SHELTER_REQUIREMENTS, type NeedCategory, type NeedUrgency } from './public-data.ts'

export type RequirementStatus = 'active' | 'paused' | 'closed'

export interface ShelterManagedRequirement {
  id: string
  category: NeedCategory
  itemTitle: string
  requested: number
  promised: number
  inTransit: number
  received: number
  acceptableCondition: string
  urgency: NeedUrgency
  deadlineLabel: string
  description?: string
  status: RequirementStatus
}

export type IncomingStatus = 'promised' | 'in_transit' | 'received' | 'issue_reported'

export interface IncomingShelterDelivery {
  id: string
  needId: string
  senderName: string
  senderRole: 'Donor' | 'NGO Hub' | 'Volunteer'
  itemTitle: string
  expectedQuantity: number
  etaLabel: string
  status: IncomingStatus
  actualReceived?: number
  damagedQuantity?: number
  notes?: string
  recordedAt?: string
}

export interface DonationHistoryEntry {
  id: string
  sourceLabel: string
  sourceType: 'raahat' | 'outside_raahat'
  itemTitle: string
  usableQuantity: number
  damagedQuantity: number
  recordedAt: string
  note?: string
}

const SHELTER_REQS_KEY = 'raahat-shelter-reqs-v1'
const SHELTER_INCOMING_KEY = 'raahat-shelter-incoming-v1'
const SHELTER_HISTORY_KEY = 'raahat-shelter-history-v1'

const SEED_REQUIREMENTS: ShelterManagedRequirement[] = SHELTER_REQUIREMENTS.filter(
  r => r.shelterId === 'shelter-basera',
).map(r => ({
  id: r.id,
  category: r.category,
  itemTitle: r.itemTitle,
  requested: r.requested,
  promised: r.promised,
  inTransit: r.id === 'need-basera-blankets' ? 4 : 0,
  received: r.received,
  acceptableCondition: r.conditionAccepted,
  urgency: r.urgency,
  deadlineLabel: r.deadlineLabel,
  description: 'Checked at the shelter reception desk on arrival.',
  status: 'active',
}))

const SEED_INCOMING: IncomingShelterDelivery[] = [
  {
    id: 'del-basera-1',
    needId: 'need-basera-blankets',
    senderName: 'Volunteer Arya (via Saanjh Relief Hub)',
    senderRole: 'Volunteer',
    itemTitle: 'Heavy woollen blankets',
    expectedQuantity: 4,
    etaLabel: 'Today · 5:30 PM – 6:30 PM',
    status: 'in_transit',
    notes: 'Packed in 1 labelled bundle; volunteer en route from Connaught Place.',
  },
  {
    id: 'del-basera-2',
    needId: 'need-basera-blankets',
    senderName: 'Meera Kapoor (Direct donor)',
    senderRole: 'Donor',
    itemTitle: 'Heavy woollen blankets',
    expectedQuantity: 6,
    etaLabel: 'Tomorrow · 10:00 AM – 1:00 PM',
    status: 'promised',
    notes: 'Freshly dry-cleaned household blankets.',
  },
  {
    id: 'del-basera-3',
    needId: 'need-basera-jackets',
    senderName: 'Saanjh Relief Hub',
    senderRole: 'NGO Hub',
    itemTitle: 'Adult winter jackets (M/L)',
    expectedQuantity: 3,
    etaLabel: 'Tomorrow · 2:00 PM – 5:00 PM',
    status: 'promised',
  },
]

const SEED_HISTORY: DonationHistoryEntry[] = [
  {
    id: 'hist-1',
    sourceLabel: 'Saanjh Relief Hub',
    sourceType: 'raahat',
    itemTitle: 'Heavy woollen blankets',
    usableQuantity: 12,
    damagedQuantity: 0,
    recordedAt: 'Yesterday, 6:15 PM',
    note: 'Verified at reception desk.',
  },
  {
    id: 'hist-2',
    sourceLabel: 'Walk-in neighbourhood donor',
    sourceType: 'outside_raahat',
    itemTitle: 'Adult winter jackets (M/L)',
    usableQuantity: 5,
    damagedQuantity: 0,
    recordedAt: '2 days ago',
    note: 'Logged by shelter staff (outside Raahat).',
  },
]

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function saveJson<T>(key: string, value: T) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Ignore storage errors.
  }
}

export function loadShelterState() {
  return {
    requirements: loadJson<ShelterManagedRequirement[]>(SHELTER_REQS_KEY, SEED_REQUIREMENTS),
    incoming: loadJson<IncomingShelterDelivery[]>(SHELTER_INCOMING_KEY, SEED_INCOMING),
    history: loadJson<DonationHistoryEntry[]>(SHELTER_HISTORY_KEY, SEED_HISTORY),
  }
}

export function saveShelterRequirements(reqs: ShelterManagedRequirement[]) {
  saveJson(SHELTER_REQS_KEY, reqs)
}

export function saveShelterIncoming(incoming: IncomingShelterDelivery[]) {
  saveJson(SHELTER_INCOMING_KEY, incoming)
}

export function saveShelterHistory(history: DonationHistoryEntry[]) {
  saveJson(SHELTER_HISTORY_KEY, history)
}

export function remainingForRequirement(req: ShelterManagedRequirement): number {
  return Math.max(0, req.requested - req.received - req.promised - req.inTransit)
}

export function reconcileShelterReceipt(params: {
  requirements: ShelterManagedRequirement[]
  incoming: IncomingShelterDelivery[]
  history: DonationHistoryEntry[]
  deliveryId: string
  usableQuantity: number
  damagedQuantity: number
  note?: string
}) {
  const target = params.incoming.find(d => d.id === params.deliveryId)
  if (!target || target.status === 'received') {
    return {
      requirements: params.requirements,
      incoming: params.incoming,
      history: params.history,
    }
  }

  const nextIncoming = params.incoming.map(d =>
    d.id === params.deliveryId
      ? {
          ...d,
          status: 'received' as const,
          actualReceived: params.usableQuantity,
          damagedQuantity: params.damagedQuantity,
          notes: params.note?.trim() || d.notes,
          recordedAt: 'Just now',
        }
      : d,
  )

  const nextRequirements = params.requirements.map(req => {
    if (req.id !== target.needId) return req
    const nextInTransit =
      target.status === 'in_transit' ? Math.max(0, req.inTransit - target.expectedQuantity) : req.inTransit
    const nextPromised =
      target.status === 'promised' ? Math.max(0, req.promised - target.expectedQuantity) : req.promised
    const nextReceived = req.received + params.usableQuantity
    return {
      ...req,
      inTransit: nextInTransit,
      promised: nextPromised,
      received: nextReceived,
    }
  })

  const entry: DonationHistoryEntry = {
    id: `hist-${Date.now()}`,
    sourceLabel: target.senderName,
    sourceType: 'raahat',
    itemTitle: target.itemTitle,
    usableQuantity: params.usableQuantity,
    damagedQuantity: params.damagedQuantity,
    recordedAt: 'Just now',
    note:
      params.damagedQuantity > 0
        ? `${params.damagedQuantity} damaged/unusable item(s) excluded from usable receipts.${params.note ? ` ${params.note}` : ''}`
        : params.note || 'Physical receipt confirmed.',
  }

  const nextHistory = [entry, ...params.history]
  saveShelterRequirements(nextRequirements)
  saveShelterIncoming(nextIncoming)
  saveShelterHistory(nextHistory)

  return {
    requirements: nextRequirements,
    incoming: nextIncoming,
    history: nextHistory,
  }
}
