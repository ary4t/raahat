import { SHELTER_REQUIREMENTS, SHELTER_SUMMARIES } from './public-data.ts'
import type { LiveRequirementDTO, PrivateNotificationDTO } from '../services/aws-platform.ts'
import type {
  NotificationCategory,
  NotificationKind,
  PlatformCommitment,
  PlatformDelivery,
  PlatformHistoryRecord,
  PlatformInventoryEntry,
  PlatformNotification,
  PlatformRequirement,
  PlatformState,
} from '../types/platform.ts'

export const STORAGE_KEY = 'raahat-unified-platform-v2'
export const COMMITMENT_TTL_MS = 45 * 60 * 1000

export function generateOtp(): string {
  return String(Math.floor(100000 + Math.random() * 900000))
}

export function nowLabel(): string {
  return new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
}

export function makeNotice(
  kind: NotificationKind,
  title: string,
  body: string,
  linkTo?: string,
  eventId?: string,
  referenceNumber?: string,
): PlatformNotification {
  const nowIso = new Date().toISOString()
  const category: NotificationCategory =
    kind === 'issue_reported' || kind === 'overdue_task'
      ? 'action_required'
      : kind === 'upcoming_dropoff' || kind === 'delivery_accepted' || kind === 'delivery_assigned' || kind === 'pickup_confirmed' || kind === 'in_transit'
        ? 'deliveries'
        : 'donations'
  return {
    id: eventId ? `ntf-${eventId}` : `ntf-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    ...(eventId ? { eventId } : {}),
    kind,
    category,
    ...(referenceNumber ? { referenceNumber } : {}),
    title,
    body,
    createdAt: nowLabel(),
    createdAtIso: nowIso,
    read: false,
    linkTo,
  }
}

export function mapDtoToPlatformNotification(dto: PrivateNotificationDTO): PlatformNotification {
  const formattedTime = (() => {
    const parsed = Date.parse(dto.createdAtIso)
    if (Number.isNaN(parsed)) return dto.createdAtIso
    return new Date(parsed).toLocaleString('en-IN', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  })()
  return {
    id: dto.id,
    eventId: dto.eventId,
    recipientSub: dto.recipientSub,
    kind: dto.kind,
    category: dto.category,
    referenceNumber: dto.referenceNumber,
    title: dto.title,
    body: dto.body,
    createdAt: formattedTime,
    createdAtIso: dto.createdAtIso,
    read: dto.read,
    ...(dto.readAtIso ? { readAtIso: dto.readAtIso } : {}),
    linkTo: dto.destinationPath,
  }
}

export function seedPlatformState(): PlatformState {
  const requirements: PlatformRequirement[] = SHELTER_REQUIREMENTS.map(req => ({
    ...req,
    verificationStatus: req.verificationStatus ?? (req.verified ? 'verified' : 'pending_verification'),
    version: 1,
    reserved: req.id === 'need-basera-jackets' ? 6 : req.id === 'need-basera-blankets' ? 6 : 0,
    inTransit: req.id === 'need-basera-blankets' ? 4 : 0,
    status: 'active',
  }))

  const inventory: PlatformInventoryEntry[] = [
    { category: 'Blankets', itemLabel: 'Heavy woollen blankets', available: 15, reserved: 6, inTransit: 4, returnedPending: 0, distributed: 12, damaged: 0, sourceReferences: ['RHT-SEED-101'], history: ['Initial checked stock: 15 available'] },
    { category: 'Clothing', itemLabel: 'Winter jackets & sweaters', available: 14, reserved: 6, inTransit: 0, returnedPending: 0, distributed: 14, damaged: 0, sourceReferences: [], history: ['Initial checked stock: 14 available'] },
    { category: 'Food', itemLabel: 'Dry winter ration kits (5 kg)', available: 12, reserved: 0, inTransit: 0, returnedPending: 0, distributed: 18, damaged: 0, sourceReferences: [], history: ['Initial checked stock: 12 available'] },
    { category: 'Medicines', itemLabel: 'First-aid & ORS kits', available: 10, reserved: 0, inTransit: 0, returnedPending: 0, distributed: 5, damaged: 0, sourceReferences: [], history: ['Initial checked stock: 10 available'] },
    { category: 'Hygiene Products', itemLabel: 'Sanitary & winter soap kits', available: 20, reserved: 0, inTransit: 0, returnedPending: 0, distributed: 20, damaged: 0, sourceReferences: [], history: ['Initial checked stock: 20 available'] },
    { category: 'Other Essentials', itemLabel: 'Insulated mats & torches', available: 6, reserved: 0, inTransit: 0, returnedPending: 0, distributed: 4, damaged: 0, sourceReferences: [], history: ['Initial checked stock: 6 available'] },
  ]

  const now = Date.now()
  const commitments: PlatformCommitment[] = [
    {
      id: 'cmt-seed-1',
      referenceNumber: 'RHT-510294',
      handoffOtp: '482913',
      otpConsumed: false,
      userId: 'seed-donor-1',
      donorName: 'Rohan Mehta',
      needId: 'need-basera-blankets',
      shelterId: 'shelter-basera',
      shelterName: 'Basera Night Shelter',
      category: 'Blankets',
      itemTitle: 'Heavy woollen blankets',
      quantity: 4,
      condition: 'gently_used_clean',
      method: 'ngo',
      destinationId: 'ngo-saanjh',
      destinationName: 'Saanjh Relief Hub',
      destinationArea: 'Connaught Place, Central Delhi',
      directions: 'Gate 2 Courtyard, Radial Road 4, Connaught Place',
      slotDate: 'Today',
      slotTime: 'Afternoon · 2:00 PM – 5:00 PM',
      status: 'promised',
      timeline: [
        {
          id: 'tl-seed-1',
          label: 'Contribution confirmed (4 × Heavy woollen blankets)',
          actorOrg: 'Raahat · Donor Rohan Mehta',
          at: 'Today, 1:15 PM',
        },
      ],
      expiresAt: new Date(now + 45 * 60 * 1000).toISOString(),
      createdAt: new Date(now - 5 * 60 * 1000).toISOString(),
      updatedAt: new Date(now - 5 * 60 * 1000).toISOString(),
    },
    {
      id: 'cmt-seed-2',
      referenceNumber: 'RHT-628311',
      handoffOtp: '739204',
      otpConsumed: false,
      userId: 'seed-donor-2',
      donorName: 'Meera Kapoor',
      needId: 'need-basera-blankets',
      shelterId: 'shelter-basera',
      shelterName: 'Basera Night Shelter',
      category: 'Blankets',
      itemTitle: 'Heavy woollen blankets',
      quantity: 2,
      condition: 'new_sealed',
      method: 'direct',
      destinationId: 'shelter-basera',
      destinationName: 'Basera Night Shelter',
      destinationArea: 'Kashmere Gate, North Delhi',
      directions: 'Kashmere Gate Metro Gate 3 reception desk',
      slotDate: 'Tomorrow',
      slotTime: 'Morning · 10:00 AM – 1:00 PM',
      status: 'promised',
      timeline: [
        {
          id: 'tl-seed-2',
          label: 'Contribution confirmed (2 × Heavy woollen blankets)',
          actorOrg: 'Raahat · Donor Meera Kapoor',
          at: 'Today, 2:05 PM',
        },
      ],
      expiresAt: new Date(now + 45 * 60 * 1000).toISOString(),
      createdAt: new Date(now - 2 * 60 * 1000).toISOString(),
      updatedAt: new Date(now - 2 * 60 * 1000).toISOString(),
    },
  ]

  const deliveries: PlatformDelivery[] = [
    {
      id: 'del-seed-1',
      handoffOtp: '519382',
      otpConsumed: false,
      needId: 'need-basera-blankets',
      ngoId: 'ngo-saanjh',
      ngoName: 'Saanjh Relief Hub',
      pickupLocation: 'Gate 2 Courtyard, Connaught Place',
      pickupInstructions: 'Collect sealed 4-blanket bundle from Desk A.',
      shelterId: 'shelter-basera',
      shelterName: 'Basera Night Shelter',
      shelterArea: 'Kashmere Gate, North Delhi',
      distanceKm: 2.1,
      category: 'Blankets',
      itemTitle: 'Heavy woollen blankets',
      quantity: 4,
      mode: 'volunteer_assist',
      vehicleRequirement: 'Two-wheeler or Car',
      noVehicleFriendly: false,
      expectedWindow: 'Today · 5:30 PM – 7:00 PM',
      reimbursementInfo: 'Fuel reimbursement up to ₹140 available',
      handoverInstructions: 'Share OTP 519382 at Gate 3 reception desk for physical count.',
      status: 'picked_up',
      assignedVolunteerId: 'seed-volunteer',
      assignedVolunteerName: 'Volunteer Arya',
      timeline: [
        {
          id: 'dtl-1',
          label: 'Bundle allocated & opened for transport (4 blankets)',
          actorOrg: 'Saanjh Relief Hub',
          at: 'Today, 4:40 PM',
        },
        {
          id: 'dtl-2',
          label: 'Picked up from Gate 2 Courtyard · In transit',
          actorOrg: 'Volunteer Arya',
          at: 'Today, 5:10 PM',
        },
      ],
      updatedAt: 'In transit (20m ago)',
    },
    {
      id: 'del-seed-2',
      handoffOtp: '604218',
      otpConsumed: false,
      needId: 'need-basera-blankets',
      ngoId: 'ngo-saanjh',
      ngoName: 'Saanjh Relief Hub',
      pickupLocation: 'Gate 2 Courtyard, Connaught Place',
      pickupInstructions: 'Ask for Hub Coordinator at Desk A; bundle is pre-labelled.',
      shelterId: 'shelter-basera',
      shelterName: 'Basera Night Shelter',
      shelterArea: 'Kashmere Gate, North Delhi',
      distanceKm: 2.1,
      category: 'Blankets',
      itemTitle: 'Heavy woollen blankets',
      quantity: 6,
      mode: 'volunteer_assist',
      vehicleRequirement: 'Two-wheeler with carrier or hatchback car',
      noVehicleFriendly: false,
      expectedWindow: 'Today · 6:00 PM – 8:00 PM',
      reimbursementInfo: 'Unpaid volunteer opportunity · fuel reimbursement up to ₹150 with receipt',
      durationEstimate: 'Approx. 25 min drive',
      volumeEstimate: '2 medium woollen bundles',
      isUnpaidOpportunity: true,
      handoverInstructions: 'Present OTP 604218 at Basera Gate 3 reception for confirmation.',
      status: 'pending_assignment',
      timeline: [
        {
          id: 'dtl-3',
          label: '6 blankets reserved and ready for volunteer pickup',
          actorOrg: 'Saanjh Relief Hub',
          at: 'Today, 5:00 PM',
        },
      ],
      updatedAt: 'Open for pickup',
    },
    {
      id: 'del-seed-3',
      handoffOtp: '831495',
      otpConsumed: false,
      needId: 'need-basera-jackets',
      ngoId: 'ngo-saanjh',
      ngoName: 'Saanjh Relief Hub',
      pickupLocation: 'Gate 2 Courtyard, Connaught Place',
      pickupInstructions: 'Collect 1 compact carton of sorted jackets from Reception Shelf B.',
      shelterId: 'shelter-basera',
      shelterName: 'Basera Night Shelter',
      shelterArea: 'Kashmere Gate, North Delhi',
      distanceKm: 2.1,
      category: 'Clothing',
      itemTitle: 'Adult winter jackets (M/L)',
      quantity: 6,
      mode: 'volunteer_assist',
      vehicleRequirement: 'No vehicle needed (Metro / backpack)',
      noVehicleFriendly: true,
      expectedWindow: 'Tomorrow · 10:00 AM – 1:00 PM',
      reimbursementInfo: 'Unpaid community run — no stipend or reimbursement',
      durationEstimate: 'Approx. 35 min total',
      volumeEstimate: '1 compact carton (6 kg)',
      isUnpaidOpportunity: true,
      handoverInstructions: 'Confirm physical unit count with OTP 831495 at Basera reception.',
      status: 'pending_assignment',
      timeline: [
        {
          id: 'dtl-4',
          label: '6 jackets packed for transit',
          actorOrg: 'Saanjh Relief Hub',
          at: 'Today, 5:15 PM',
        },
      ],
      updatedAt: 'Open for pickup',
    },
  ]

  const history: PlatformHistoryRecord[] = [
    {
      id: 'hist-seed-1',
      shelterId: 'shelter-basera',
      sourceLabel: 'Saanjh Relief Hub',
      sourceType: 'raahat',
      itemTitle: 'Heavy woollen blankets',
      usableQuantity: 12,
      damagedQuantity: 0,
      recordedAt: 'Yesterday, 6:15 PM',
      note: 'Physical receipt confirmed.',
    },
  ]

  return {
    version: 2,
    requirements,
    commitments,
    inventory,
    deliveries,
    history,
    notifications: [],
    issues: [],
    phoneReports: [],
  }
}

export function loadPlatformState(): PlatformState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return seedPlatformState()
    const parsed = JSON.parse(raw) as Partial<PlatformState> | null
    if (
      !parsed ||
      !Array.isArray(parsed.requirements) ||
      !Array.isArray(parsed.inventory) ||
      !Array.isArray(parsed.notifications) ||
      !Array.isArray(parsed.issues)
    ) {
      return seedPlatformState()
    }
    return { ...(parsed as PlatformState), notifications: [] }
  } catch {
    return seedPlatformState()
  }
}

export function mapLiveDtoToPlatformRequirement(dto: LiveRequirementDTO): PlatformRequirement {
  const knownShelter = SHELTER_SUMMARIES[dto.shelterId]
  const addressPrivacy = dto.addressPrivacy ?? knownShelter?.addressPrivacy ?? 'public'
  const publicCoordinates =
    addressPrivacy === 'protected'
      ? null
      : (dto.publicCoordinates ?? knownShelter?.publicCoordinates ?? null)

  return {
    id: dto.id,
    version: dto.version,
    shelterId: dto.shelterId,
    shelterName: dto.shelterName,
    area: dto.area,
    distanceKm: dto.distanceKm ?? null,
    distanceKind: dto.distanceKind ?? (addressPrivacy === 'protected' ? 'protected_area' : 'unknown'),
    addressPrivacy,
    publicCoordinates,
    verified: dto.verified,
    verificationStatus: dto.verificationStatus,
    category: dto.category,
    itemTitle: dto.itemTitle,
    conditionAccepted: dto.conditionAccepted,
    requested: dto.requested,
    promised: dto.promised,
    reserved: dto.reserved,
    inTransit: dto.inTransit,
    received: dto.received,
    disputed: dto.disputed ?? 0,
    surplus: dto.surplus ?? 0,
    deadlineLabel: dto.deadlineLabel,
    deadlineHours: dto.urgency === 'critical' ? 24 : dto.urgency === 'urgent' ? 72 : 120,
    urgency: dto.urgency,
    addedDaysAgo: 0,
    imageUrl: knownShelter?.coverImageUrl ?? '/images/shelter-blankets-warmth.jpg',
    imageAlt: `${dto.itemTitle} requested by ${dto.shelterName}`,
    mapPosition: { x: 48, y: 34 },
    description: dto.description,
    unit: dto.unit ?? 'units',
    directDeliveryAllowed: dto.directDeliveryAllowed ?? true,
    instructions: dto.instructions,
    acceptsUsed:
      knownShelter?.acceptsUsedItems ??
      !/sealed only|commercially sealed|new only/i.test(dto.conditionAccepted ?? ''),
    status: dto.status,
  }
}
