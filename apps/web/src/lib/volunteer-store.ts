export type OpportunityStatus =
  | 'open'
  | 'accepted'
  | 'picked_up'
  | 'delivered'
  | 'issue_reported'

export interface DeliveryOpportunity {
  id: string
  ngoName: string
  pickupLocation: string
  pickupInstructions: string
  destinationName: string
  destinationArea: string
  distanceKm: number
  itemType: string
  quantity: number
  vehicleRequirement: string
  noVehicleFriendly: boolean
  expectedWindow: string
  reimbursementInfo: string
  handoverInstructions: string
  status: OpportunityStatus
  acceptedByUserId?: string
  delayNote?: string
  issueNote?: string
  updatedAt: string
}

export interface VerifiedImpactEntry {
  id: string
  kind: 'donation' | 'delivery'
  title: string
  partnerName: string
  completedAt: string
  summary: string
}

const OPP_KEY = 'raahat-volunteer-opps-v1'
const IMPACT_KEY = 'raahat-volunteer-impact-v1'

const SEED_OPPORTUNITIES: DeliveryOpportunity[] = [
  {
    id: 'opp-1',
    ngoName: 'Saanjh Relief Hub',
    pickupLocation: 'Gate 2 Courtyard, Connaught Place',
    pickupInstructions: 'Ask for Hub Coordinator at Desk A; show trip ID and inspect seal on the 6-blanket bundle.',
    destinationName: 'Umeed Women & Child Shelter',
    destinationArea: 'Lajpat Nagar II, South Delhi',
    distanceKm: 6.4,
    itemType: 'Heavy woollen blankets',
    quantity: 6,
    vehicleRequirement: 'Two-wheeler with carrier or hatchback car',
    noVehicleFriendly: false,
    expectedWindow: 'Today · 5:00 PM – 7:00 PM',
    reimbursementInfo: 'Fuel reimbursement up to ₹180 available with receipt',
    handoverInstructions: 'Check in at Umeed security desk. Shelter supervisor counts units and signs physical receipt.',
    status: 'open',
    updatedAt: 'Updated 20 mins ago',
  },
  {
    id: 'opp-2',
    ngoName: 'Saanjh Relief Hub',
    pickupLocation: 'Gate 2 Courtyard, Connaught Place',
    pickupInstructions: 'Collect 2 compact sealed first-aid cartons (under 4 kg total) from Reception Shelf B.',
    destinationName: 'Navjyoti Care Residence',
    destinationArea: 'Sarai Rohilla, Central Delhi',
    distanceKm: 3.1,
    itemType: 'Basic first-aid & ORS kits',
    quantity: 10,
    vehicleRequirement: 'No vehicle needed (Metro / short auto / backpack)',
    noVehicleFriendly: true,
    expectedWindow: 'Tomorrow · 10:00 AM – 1:00 PM',
    reimbursementInfo: 'Metro / local transit fare reimbursed up to ₹100',
    handoverInstructions: 'Deliver to Clinic Annex Reception ground-floor window and await physical unit count.',
    status: 'open',
    updatedAt: 'Updated 45 mins ago',
  },
  {
    id: 'opp-3',
    ngoName: 'Hamdard Care Point',
    pickupLocation: 'Plot 19 Ground Bay, Okhla Phase II',
    pickupInstructions: 'Loading bay team will hand over 2 waterproof sacks of winter jackets.',
    destinationName: 'Seva Kunj Community Home',
    destinationArea: 'Mayur Vihar Phase 1, East Delhi',
    distanceKm: 7.8,
    itemType: 'Winter jackets (Adult M/L)',
    quantity: 12,
    vehicleRequirement: 'Car / Hatchback recommended',
    noVehicleFriendly: false,
    expectedWindow: 'Tomorrow · 2:30 PM – 5:30 PM',
    reimbursementInfo: 'Fuel reimbursement up to ₹220 available',
    handoverInstructions: 'Unload at Community Hall Courtyard Block B and confirm count with evening coordinator.',
    status: 'open',
    updatedAt: 'Updated 1 hour ago',
  },
]

const SEED_IMPACT: VerifiedImpactEntry[] = [
  {
    id: 'imp-1',
    kind: 'donation',
    title: '4 × Heavy woollen blankets',
    partnerName: 'Basera Night Shelter',
    completedAt: 'Last week',
    summary: 'Physical receipt confirmed at reception desk.',
  },
  {
    id: 'imp-2',
    kind: 'delivery',
    title: 'Delivered 10 × Dry winter ration kits',
    partnerName: 'Aasha Kiran Collection Centre → Basera Night Shelter',
    completedAt: '2 weeks ago',
    summary: 'All 10 kits handed over intact.',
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

export function loadVolunteerState() {
  return {
    opportunities: loadJson<DeliveryOpportunity[]>(OPP_KEY, SEED_OPPORTUNITIES),
    impact: loadJson<VerifiedImpactEntry[]>(IMPACT_KEY, SEED_IMPACT),
  }
}

export function saveVolunteerOpportunities(opps: DeliveryOpportunity[]) {
  saveJson(OPP_KEY, opps)
}

export function saveVolunteerImpact(impact: VerifiedImpactEntry[]) {
  saveJson(IMPACT_KEY, impact)
}
