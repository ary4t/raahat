import { SHELTER_REQUIREMENTS, type NeedCategory, type NeedUrgency } from './public-data.ts'

export interface InventoryCategoryEntry {
  category: NeedCategory
  itemLabel: string
  available: number
  reserved: number
  inTransit: number
  distributed: number
  damaged: number
}

export interface PendingDonorDropOff {
  id: string
  reference: string
  donorName: string
  category: NeedCategory
  itemLabel: string
  promisedQuantity: number
  expectedWindow: string
  claimedCondition: string
  status: 'pending' | 'accepted'
  acceptedQuantity?: number
  rejectedQuantity?: number
  inspectionNote?: string
}

export type CoordinatorDeliveryStatus =
  | 'pending_assignment'
  | 'pickup_scheduled'
  | 'in_transit'
  | 'completed'
  | 'returned'

export type DeliveryMode = 'ngo_direct' | 'volunteer_assist'

export interface CoordinatorDelivery {
  id: string
  shelterId: string
  shelterName: string
  shelterArea: string
  distanceKm: number
  category: NeedCategory
  itemLabel: string
  quantity: number
  mode: DeliveryMode
  assignedVolunteer?: string
  status: CoordinatorDeliveryStatus
  updatedAt: string
  note?: string
}

export interface HubVolunteer {
  id: string
  name: string
  area: string
  transportNote: string
  availableToday: boolean
  activeTrips: number
}

export interface PlainMatchRecommendation {
  needId: string
  shelterId: string
  shelterName: string
  shelterArea: string
  distanceKm: number
  category: NeedCategory
  itemTitle: string
  urgency: NeedUrgency
  shelterNeeded: number
  hubAvailable: number
  recommendedQuantity: number
  sentence: string
}

const INV_KEY = 'raahat-coord-inventory-v1'
const DROPOFFS_KEY = 'raahat-coord-dropoffs-v1'
const DELIVERIES_KEY = 'raahat-coord-deliveries-v1'

const SEED_INVENTORY: InventoryCategoryEntry[] = [
  { category: 'Blankets', itemLabel: 'Heavy woollen blankets', available: 15, reserved: 6, inTransit: 4, distributed: 22, damaged: 1 },
  { category: 'Clothing', itemLabel: 'Winter jackets & sweaters', available: 14, reserved: 0, inTransit: 5, distributed: 18, damaged: 0 },
  { category: 'Food', itemLabel: 'Dry winter ration kits (5 kg)', available: 12, reserved: 4, inTransit: 0, distributed: 16, damaged: 0 },
  { category: 'Medicines', itemLabel: 'First-aid & ORS kits', available: 10, reserved: 0, inTransit: 0, distributed: 8, damaged: 0 },
  { category: 'Hygiene Products', itemLabel: 'Sanitary & winter soap kits', available: 20, reserved: 0, inTransit: 0, distributed: 12, damaged: 0 },
  { category: 'Other Essentials', itemLabel: 'Insulated mats & torches', available: 6, reserved: 0, inTransit: 0, distributed: 4, damaged: 0 },
]

const SEED_DROPOFFS: PendingDonorDropOff[] = [
  {
    id: 'drop-1',
    reference: 'RHT-510294',
    donorName: 'Rohan Mehta',
    category: 'Blankets',
    itemLabel: 'Heavy woollen blankets',
    promisedQuantity: 5,
    expectedWindow: 'Today · 2:00 PM – 5:00 PM',
    claimedCondition: 'Gently used & freshly cleaned',
    status: 'pending',
  },
  {
    id: 'drop-2',
    reference: 'RHT-628311',
    donorName: 'Ananya Verma',
    category: 'Blankets',
    itemLabel: 'Heavy woollen blankets',
    promisedQuantity: 10,
    expectedWindow: 'Today · 5:30 PM – 7:30 PM',
    claimedCondition: 'New / sealed',
    status: 'pending',
  },
  {
    id: 'drop-3',
    reference: 'RHT-741008',
    donorName: 'Vikram Singh',
    category: 'Clothing',
    itemLabel: 'Adult & kids winter jackets',
    promisedQuantity: 8,
    expectedWindow: 'Tomorrow · 10:00 AM – 1:00 PM',
    claimedCondition: 'Gently used & intact',
    status: 'pending',
  },
]

const SEED_DELIVERIES: CoordinatorDelivery[] = [
  {
    id: 'cdel-1',
    shelterId: 'shelter-basera',
    shelterName: 'Basera Night Shelter',
    shelterArea: 'Kashmere Gate, North Delhi',
    distanceKm: 2.1,
    category: 'Blankets',
    itemLabel: 'Heavy woollen blankets',
    quantity: 4,
    mode: 'volunteer_assist',
    assignedVolunteer: 'Volunteer Arya',
    status: 'in_transit',
    updatedAt: '25 mins ago',
  },
  {
    id: 'cdel-2',
    shelterId: 'shelter-umeed',
    shelterName: 'Umeed Women & Child Shelter',
    shelterArea: 'Lajpat Nagar II, South Delhi',
    distanceKm: 4.6,
    category: 'Blankets',
    itemLabel: 'Heavy woollen blankets',
    quantity: 6,
    mode: 'volunteer_assist',
    status: 'pending_assignment',
    updatedAt: '1 hour ago',
  },
  {
    id: 'cdel-3',
    shelterId: 'shelter-seva-kunj',
    shelterName: 'Seva Kunj Community Home',
    shelterArea: 'Mayur Vihar Phase 1, East Delhi',
    distanceKm: 5.8,
    category: 'Food',
    itemLabel: 'Dry winter ration kits (5 kg)',
    quantity: 4,
    mode: 'ngo_direct',
    assignedVolunteer: 'Saanjh Hub Van',
    status: 'pickup_scheduled',
    updatedAt: '2 hours ago',
  },
]

export const HUB_VOLUNTEERS: HubVolunteer[] = [
  {
    id: 'vol-1',
    name: 'Volunteer Arya',
    area: 'Civil Lines / Kashmere Gate',
    transportNote: 'Hatchback car · Up to 25 blankets',
    availableToday: true,
    activeTrips: 1,
  },
  {
    id: 'vol-2',
    name: 'Kabir Sharma',
    area: 'Connaught Place',
    transportNote: 'Two-wheeler with carrier · Up to 10 items',
    availableToday: true,
    activeTrips: 0,
  },
  {
    id: 'vol-3',
    name: 'Neha Joshi',
    area: 'Lajpat Nagar',
    transportNote: 'Public transit / On-foot · Small kits only',
    availableToday: false,
    activeTrips: 0,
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

export function loadCoordinatorState() {
  return {
    inventory: loadJson<InventoryCategoryEntry[]>(INV_KEY, SEED_INVENTORY),
    dropOffs: loadJson<PendingDonorDropOff[]>(DROPOFFS_KEY, SEED_DROPOFFS),
    deliveries: loadJson<CoordinatorDelivery[]>(DELIVERIES_KEY, SEED_DELIVERIES),
  }
}

export function saveCoordinatorInventory(inventory: InventoryCategoryEntry[]) {
  saveJson(INV_KEY, inventory)
}

export function saveCoordinatorDropOffs(dropOffs: PendingDonorDropOff[]) {
  saveJson(DROPOFFS_KEY, dropOffs)
}

export function saveCoordinatorDeliveries(deliveries: CoordinatorDelivery[]) {
  saveJson(DELIVERIES_KEY, deliveries)
}

const URGENCY_SCORE: Record<NeedUrgency, number> = {
  critical: 0,
  urgent: 1,
  normal: 2,
}

export function computePlainMatches(inventory: InventoryCategoryEntry[]): PlainMatchRecommendation[] {
  const byCategory = new Map(inventory.map(entry => [entry.category, entry]))
  const matches: PlainMatchRecommendation[] = []

  for (const req of SHELTER_REQUIREMENTS) {
    const entry = byCategory.get(req.category)
    const hubAvailable = entry?.available ?? 0
    const shelterNeeded = Math.max(0, req.requested - req.received - req.promised)
    if (hubAvailable <= 0 || shelterNeeded <= 0) continue

    const distanceKm = req.distanceKm ?? 5
    const recommendedQuantity = Math.min(hubAvailable, shelterNeeded)
    const unitNoun = req.category.toLowerCase()

    matches.push({
      needId: req.id,
      shelterId: req.shelterId,
      shelterName: req.shelterName,
      shelterArea: req.area,
      distanceKm,
      category: req.category,
      itemTitle: req.itemTitle,
      urgency: req.urgency,
      shelterNeeded,
      hubAvailable,
      recommendedQuantity,
      sentence: `You have ${hubAvailable} ${unitNoun} available. ${req.shelterName} needs ${shelterNeeded} ${unitNoun} and is ${distanceKm.toFixed(1)} km away.`,
    })
  }

  return matches.sort((a, b) => {
    const urgDiff = URGENCY_SCORE[a.urgency] - URGENCY_SCORE[b.urgency]
    return urgDiff !== 0 ? urgDiff : a.distanceKm - b.distanceKm
  })
}
