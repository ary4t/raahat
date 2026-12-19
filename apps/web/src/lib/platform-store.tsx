import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { cloud, type PublicDiscoverySnapshot } from '../cloud.ts'
import {
  PRESET_ORIGINS,
  computeOriginDistance,
  resolveManualOrigin,
  type CoordinatorAllocationPlan,
  type DestinationAvailabilityResult,
  type DistanceKind,
  type GeoCoordinates,
  type MidRouteReplanPreview,
  type OriginSelection,
} from '@raahat/workflow'
import {
  createAwsPlatformService,
  type AllocationLegInput,
  type AssignHubStockPayload,
  type AwsServiceResult,
  type CommitVerifiedHandoverPayload,
  type DeliverBatchPayload,
  type ExplainSupplyMatchingPayload,
  type HandoverInspectionDTO,
  type IssuedHandoverCredentialDTO,
  type LiveContributionDTO,
  type LiveExternalDonationDTO,
  type LiveInventoryBatchDTO,
  type LiveRequirementDTO,
  type OpsReliabilitySummaryDTO,
  type PublishRequirementPayload,
  type RecordExternalDonationPayload,
  type RecordIntakePayload,
  type RerouteBatchPayload,
  type ResolveDisputePayload,
  type ReviseDemandPayload,
  type SubmitLiveContributionPayload,
  type UpdateLiveContributionPayload,
} from '../services/aws-platform.ts'
import type { ContributionMethod, ItemCondition } from './contributions.ts'
import { computeRemainingOpen } from './platform-invariants.ts'
import {
  loadDatedPublicNeedsCache,
  saveDatedPublicNeedsCache,
  type DatedPublicNeedsCache,
} from './workspace-storage.ts'
import {
  NEARBY_COLLECTION_CENTRES,
  SHELTER_REQUIREMENTS,
  SHELTER_SUMMARIES,
  type NeedCategory,
  type NeedUrgency,
  type VerificationState,
} from './public-data.ts'

export type RequirementStatus = 'active' | 'paused' | 'closed'

export interface TimelineEvent {
  id: string
  label: string
  actorOrg: string
  at: string
  note?: string
}

export interface PlatformRequirement {
  id: string
  version: number
  shelterId: string
  shelterName: string
  area: string
  distanceKm: number | null
  distanceKind?: DistanceKind
  addressPrivacy?: 'public' | 'protected'
  publicCoordinates?: GeoCoordinates | null
  verified: boolean
  verificationStatus: VerificationState
  category: NeedCategory
  itemTitle: string
  conditionAccepted: string
  requested: number
  promised: number
  reserved: number
  inTransit: number
  received: number
  disputed?: number
  surplus?: number
  deadlineLabel: string
  deadlineHours: number
  urgency: NeedUrgency
  addedDaysAgo: number
  imageUrl: string
  imageAlt: string
  mapPosition: { x: number; y: number }
  description?: string
  unit?: string
  directDeliveryAllowed?: boolean
  instructions?: string
  status: RequirementStatus
}

export type CommitmentStage =
  | 'promised'
  | 'dropped_off_ngo'
  | 'received_by_ngo'
  | 'in_transit'
  | 'received'
  | 'expired'
  | 'cancelled'

export interface PlatformCommitment {
  id: string
  referenceNumber: string
  handoffOtp: string
  otpConsumed: boolean
  userId: string
  donorName: string
  needId: string
  shelterId: string
  shelterName: string
  isGeneralNgoDonation?: boolean
  category: NeedCategory
  itemTitle: string
  quantity: number
  condition: ItemCondition
  method: ContributionMethod
  destinationId: string
  destinationName: string
  destinationArea: string
  directions: string
  slotDate: string
  slotTime: string
  status: CommitmentStage
  finalAcknowledgement?: string
  timeline: TimelineEvent[]
  expiresAt: string
  createdAt: string
  updatedAt: string
}

export interface PlatformInventoryEntry {
  category: NeedCategory
  itemLabel: string
  available: number
  reserved: number
  inTransit: number
  distributed: number
  damaged: number
}

export type PlatformDeliveryStatus =
  | 'pending_assignment'
  | 'accepted'
  | 'picked_up'
  | 'delivered'
  | 'return_pending'
  | 'returned'
  | 'issue_reported'

export type DeliveryMode = 'ngo_direct' | 'volunteer_assist'

export interface PlatformDelivery {
  id: string
  handoffOtp: string
  otpConsumed: boolean
  needId: string
  ngoId: string
  ngoName: string
  pickupLocation: string
  pickupInstructions: string
  shelterId: string
  shelterName: string
  shelterArea: string
  distanceKm: number
  category: NeedCategory
  itemTitle: string
  quantity: number
  mode: DeliveryMode
  vehicleRequirement: string
  noVehicleFriendly: boolean
  expectedWindow: string
  reimbursementInfo: string
  handoverInstructions: string
  status: PlatformDeliveryStatus
  assignedVolunteerId?: string
  assignedVolunteerName?: string
  delayNote?: string
  issueNote?: string
  actualReceived?: number
  damagedQuantity?: number
  timeline: TimelineEvent[]
  updatedAt: string
}

export interface PlatformHistoryRecord {
  id: string
  shelterId: string
  sourceLabel: string
  sourceType: 'raahat' | 'outside_raahat' | 'delivery'
  itemTitle: string
  usableQuantity: number
  damagedQuantity: number
  recordedAt: string
  note?: string
  actorUserId?: string
}

export type NotificationKind =
  | 'contribution_confirmed'
  | 'upcoming_dropoff'
  | 'delivery_accepted'
  | 'pickup_confirmed'
  | 'receipt_confirmed'
  | 'cancelled'
  | 'requirement_changed'
  | 'issue_reported'

export interface PlatformNotification {
  id: string
  kind: NotificationKind
  title: string
  body: string
  createdAt: string
  read: boolean
  linkTo?: string
}

export type IssueCategory =
  | 'missing_items'
  | 'damaged_donations'
  | 'unavailable_recipient'
  | 'suspicious_organisation'
  | 'failed_delivery'

export interface PlatformIssue {
  id: string
  category: IssueCategory
  targetName: string
  referenceId?: string
  description: string
  reportedBy: string
  createdAt: string
  status: 'open' | 'resolved'
}

export interface PlatformState {
  version: number
  requirements: PlatformRequirement[]
  commitments: PlatformCommitment[]
  inventory: PlatformInventoryEntry[]
  deliveries: PlatformDelivery[]
  history: PlatformHistoryRecord[]
  notifications: PlatformNotification[]
  issues: PlatformIssue[]
}

export type MutationResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; code: 'CONFLICT' | 'INVALID_INPUT' | 'EXPIRED'; message: string }

const STORAGE_KEY = 'raahat-unified-platform-v2'
const COMMITMENT_TTL_MS = 45 * 60 * 1000

function generateOtp(): string {
  return String(Math.floor(100000 + Math.random() * 900000))
}

function nowLabel(): string {
  return new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
}

function makeNotice(
  kind: NotificationKind,
  title: string,
  body: string,
  linkTo?: string,
): PlatformNotification {
  return {
    id: `ntf-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    kind,
    title,
    body,
    createdAt: nowLabel(),
    read: false,
    linkTo,
  }
}

function seedPlatformState(): PlatformState {
  const requirements: PlatformRequirement[] = SHELTER_REQUIREMENTS.map(req => ({
    ...req,
    verificationStatus: req.verificationStatus ?? (req.verified ? 'verified' : 'pending_verification'),
    version: 1,
    reserved: req.id === 'need-basera-jackets' ? 6 : req.id === 'need-basera-blankets' ? 6 : 0,
    inTransit: req.id === 'need-basera-blankets' ? 4 : 0,
    status: 'active',
  }))

  const inventory: PlatformInventoryEntry[] = [
    { category: 'Blankets', itemLabel: 'Heavy woollen blankets', available: 15, reserved: 6, inTransit: 4, distributed: 12, damaged: 0 },
    { category: 'Clothing', itemLabel: 'Winter jackets & sweaters', available: 14, reserved: 6, inTransit: 0, distributed: 14, damaged: 0 },
    { category: 'Food', itemLabel: 'Dry winter ration kits (5 kg)', available: 12, reserved: 0, inTransit: 0, distributed: 18, damaged: 0 },
    { category: 'Medicines', itemLabel: 'First-aid & ORS kits', available: 10, reserved: 0, inTransit: 0, distributed: 5, damaged: 0 },
    { category: 'Hygiene Products', itemLabel: 'Sanitary & winter soap kits', available: 20, reserved: 0, inTransit: 0, distributed: 20, damaged: 0 },
    { category: 'Other Essentials', itemLabel: 'Insulated mats & torches', available: 6, reserved: 0, inTransit: 0, distributed: 4, damaged: 0 },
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
      reimbursementInfo: 'Fuel reimbursement up to ₹150 with receipt',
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
      reimbursementInfo: 'Metro fare reimbursed up to ₹80',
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

  const notifications: PlatformNotification[] = [
    {
      id: 'ntf-seed-1',
      kind: 'upcoming_dropoff',
      title: 'Upcoming drop-off today',
      body: 'Rohan Mehta scheduled 4 × Heavy woollen blankets at Saanjh Relief Hub (2:00 PM – 5:00 PM).',
      createdAt: 'Today, 1:15 PM',
      read: false,
      linkTo: '/dashboard/coordinator',
    },
    {
      id: 'ntf-seed-2',
      kind: 'pickup_confirmed',
      title: 'Pickup confirmed · In transit',
      body: 'Volunteer Arya collected 4 × Heavy woollen blankets for Basera Night Shelter.',
      createdAt: 'Today, 5:10 PM',
      read: false,
      linkTo: '/dashboard/shelter',
    },
  ]

  return {
    version: 2,
    requirements,
    commitments,
    inventory,
    deliveries,
    history,
    notifications,
    issues: [],
  }
}

function loadPlatformState(): PlatformState {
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
    return parsed as PlatformState
  } catch {
    return seedPlatformState()
  }
}

export const remainingOpenForRequirement = computeRemainingOpen

export type PlatformDataMode = 'live' | 'practice'

export interface LiveRequirementsState {
  status: 'idle' | 'loading' | 'ready' | 'unavailable'
  items: PlatformRequirement[]
  error: string
}

function mapLiveDtoToPlatformRequirement(dto: LiveRequirementDTO): PlatformRequirement {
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
    status: dto.status,
  }
}

interface PlatformContextValue {
  state: PlatformState
  cloudConfigured: boolean
  dataMode: PlatformDataMode
  setDataMode: (mode: PlatformDataMode) => void
  simulateOutage: boolean
  setSimulateOutage: (enabled: boolean) => void
  liveRequirementsState: LiveRequirementsState
  refreshLiveRequirements: () => Promise<void>
  publishLiveRequirement: (payload: PublishRequirementPayload) => Promise<AwsServiceResult<PlatformRequirement>>
  myLiveContributions: LiveContributionDTO[]
  refreshMyLiveContributions: () => Promise<void>
  submitLiveContribution: (
    payload: SubmitLiveContributionPayload,
  ) => Promise<AwsServiceResult<{ contribution: LiveContributionDTO; requirement: PlatformRequirement }>>
  listIncomingLiveContributions: (destinationId: string) => Promise<AwsServiceResult<LiveContributionDTO[]>>
  recordLiveContributionIntake: (
    payload: RecordIntakePayload,
  ) => Promise<AwsServiceResult<{ batch: LiveInventoryBatchDTO | null; requirement: PlatformRequirement; contribution: LiveContributionDTO }>>
  listLiveOrgBatches: (orgId: string) => Promise<AwsServiceResult<LiveInventoryBatchDTO[]>>
  deliverLiveBatch: (
    payload: DeliverBatchPayload,
  ) => Promise<AwsServiceResult<{ batch: LiveInventoryBatchDTO; requirement: PlatformRequirement; contribution: LiveContributionDTO | null }>>
  getLiveSlotAvailability: (destinationId: string, dayCount?: number) => Promise<AwsServiceResult<DestinationAvailabilityResult>>
  updateLiveContribution: (
    payload: UpdateLiveContributionPayload,
  ) => Promise<AwsServiceResult<{ contribution: LiveContributionDTO; requirement: PlatformRequirement | null }>>
  assignLiveHubStock: (
    payload: AssignHubStockPayload,
  ) => Promise<AwsServiceResult<{ batch: LiveInventoryBatchDTO; requirement: PlatformRequirement }>>
  resolveLiveBatchDispute: (
    payload: ResolveDisputePayload,
  ) => Promise<AwsServiceResult<{ batch: LiveInventoryBatchDTO; requirement: PlatformRequirement; contribution: LiveContributionDTO | null }>>
  reviseLiveRequirementDemand: (payload: ReviseDemandPayload) => Promise<AwsServiceResult<PlatformRequirement>>
  rerouteLiveBatch: (
    payload: RerouteBatchPayload,
  ) => Promise<AwsServiceResult<{ batch: LiveInventoryBatchDTO; requirement: PlatformRequirement }>>
  listLiveShelterRequirements: (shelterId: string) => Promise<AwsServiceResult<PlatformRequirement[]>>
  recordLiveExternalDonation: (
    payload: RecordExternalDonationPayload,
  ) => Promise<AwsServiceResult<{ donation: LiveExternalDonationDTO; requirement: PlatformRequirement }>>
  listLiveExternalDonations: (shelterId: string) => Promise<AwsServiceResult<LiveExternalDonationDTO[]>>
  issueLiveHandoverCredential: (payload: {
    operationId?: string
    targetKind: 'contribution' | 'batch'
    targetId: string
    ttlSeconds?: number
  }) => Promise<AwsServiceResult<IssuedHandoverCredentialDTO>>
  inspectLiveHandoverCredential: (
    code: string,
    expectedRecipientId?: string,
  ) => Promise<AwsServiceResult<HandoverInspectionDTO>>
  commitLiveVerifiedHandover: (
    payload: CommitVerifiedHandoverPayload,
  ) => Promise<AwsServiceResult<{ batch: LiveInventoryBatchDTO | null; requirement: PlatformRequirement; contribution: LiveContributionDTO | null; audit: Record<string, unknown> | null }>>
  getLiveContributionTracking: (
    contributionId: string,
  ) => Promise<AwsServiceResult<{ contribution: LiveContributionDTO; requirement: PlatformRequirement | null }>>
  explainLiveSupplyMatching: (payload: ExplainSupplyMatchingPayload) => Promise<AwsServiceResult<CoordinatorAllocationPlan>>
  commitLiveExplainableAllocation: (payload: {
    operationId?: string
    orgId: string
    allocations: AllocationLegInput[]
  }) => Promise<AwsServiceResult<{ batches: LiveInventoryBatchDTO[]; requirements: PlatformRequirement[] }>>
  previewLiveMidRouteReplan: (input: {
    batchId: string
    condition?: 'new_sealed' | 'gently_used_clean'
    itemSize?: string
    transportMode?: 'vehicle' | 'foot_only'
  }) => Promise<AwsServiceResult<MidRouteReplanPreview>>
  commitLiveMidRouteReplan: (payload: {
    operationId?: string
    batchId: string
    expectedBatchVersion: number
    sourceRequirementId: string
    expectedSourceVersion: number
    allocations: AllocationLegInput[]
  }) => Promise<AwsServiceResult<{ batches: LiveInventoryBatchDTO[]; requirements: PlatformRequirement[]; contribution: LiveContributionDTO | null }>>
  datedCachedPublicNeeds: DatedPublicNeedsCache<PlatformRequirement> | null
  getLiveOpsReliabilitySummary: (orgId?: string) => Promise<AwsServiceResult<OpsReliabilitySummaryDTO>>
  cloudDiscovery: PublicDiscoverySnapshot | null
  publicRequirements: PlatformRequirement[]
  origin: OriginSelection | null
  originLookupError: string
  originLoadingGps: boolean
  applyManualOrigin: (query: string) => boolean
  selectPresetOrigin: (id: string) => void
  requestGpsOrigin: () => Promise<void>
  clearOrigin: () => void
  unreadNotificationCount: number
  markNotificationRead: (id: string) => void
  markAllNotificationsRead: () => void
  createCommitment: (input: {
    userId: string
    donorName: string
    needId: string
    expectedVersion?: number
    isGeneralNgoDonation?: boolean
    category: NeedCategory
    itemTitle: string
    quantity: number
    condition: ItemCondition
    method: ContributionMethod
    destinationId: string
    slotDate: string
    slotTime: string
  }) => MutationResult<PlatformCommitment>
  modifyCommitmentQuantity: (id: string, userId: string, newQuantity: number) => MutationResult<void>
  cancelUserCommitment: (id: string, userId: string) => MutationResult<void>
  expireCommitment: (id: string) => MutationResult<void>
  publishRequirement: (input: {
    shelterId: string
    category: NeedCategory
    itemTitle: string
    quantity: number
    conditionAccepted: string
    urgency: NeedUrgency
    deadlineLabel: string
    description?: string
    unit?: string
    directDeliveryAllowed?: boolean
    instructions?: string
  }) => MutationResult<PlatformRequirement>
  reviseRequirement: (
    needId: string,
    patch: {
      category?: NeedCategory
      itemTitle?: string
      requested?: number
      conditionAccepted?: string
      urgency?: NeedUrgency
      deadlineLabel?: string
      description?: string
      unit?: string
      directDeliveryAllowed?: boolean
      instructions?: string
      status?: RequirementStatus
    },
  ) => MutationResult<void>
  recordOffPlatformDonation: (shelterId: string, needId: string, sourceLabel: string, quantity: number) => MutationResult<void>
  confirmDirectCommitmentReceipt: (
    commitmentId: string,
    usable: number,
    damaged: number,
    note?: string,
    enteredOtp?: string,
  ) => MutationResult<void>
  acceptNgoDropOff: (
    commitmentId: string,
    acceptedUsable: number,
    rejectedDamaged: number,
    note?: string,
    enteredOtp?: string,
  ) => MutationResult<void>
  registerHubStock: (category: NeedCategory, quantity: number) => void
  allocateHubStockToShelter: (input: {
    needId: string
    ngoId: string
    quantity: number
    mode: DeliveryMode
  }) => MutationResult<PlatformDelivery>
  acceptDeliveryOpportunity: (deliveryId: string, volunteerId: string, volunteerName: string) => MutationResult<void>
  confirmDeliveryPickup: (deliveryId: string, volunteerId: string) => MutationResult<void>
  confirmShelterDeliveryReceipt: (
    deliveryId: string,
    usable: number,
    damaged: number,
    note?: string,
    enteredOtp?: string,
  ) => MutationResult<void>
  reportDeliveryFailure: (deliveryId: string, reason: string) => MutationResult<void>
  reportDeliveryDelay: (deliveryId: string, delayNote: string) => void
  cancelVolunteerTrip: (deliveryId: string, volunteerId: string) => MutationResult<void>
  verifyHubReturn: (deliveryId: string, usable: number, damaged: number) => MutationResult<void>
  rerouteDeliveryToShelter: (deliveryId: string, destinationNeedId: string) => MutationResult<void>
  reportPlatformIssue: (input: {
    category: IssueCategory
    targetName: string
    referenceId?: string
    description: string
    reportedBy: string
    deliveryId?: string
  }) => PlatformIssue
  resolvePlatformIssue: (issueId: string) => void
  resetPlatformDemo: () => void
}

const PlatformContext = createContext<PlatformContextValue | null>(null)

export function PlatformProvider({ children }: { children: ReactNode }) {
  const cloudConfigured = Boolean(cloud)
  const [state, setState] = useState<PlatformState>(() => loadPlatformState())
  const [dataMode, setDataMode] = useState<PlatformDataMode>(() => (cloud ? 'live' : 'practice'))
  const [simulateOutage, setSimulateOutageState] = useState(false)
  const outageRef = useRef(false)
  const awsService = useMemo(
    () => createAwsPlatformService(() => cloud, { isOutageSimulated: () => outageRef.current }),
    [],
  )
  const [liveRequirementsState, setLiveRequirementsState] = useState<LiveRequirementsState>(() => ({
    status: cloud ? 'loading' : 'idle',
    items: [],
    error: '',
  }))
  const [datedCachedPublicNeeds, setDatedCachedPublicNeeds] = useState<DatedPublicNeedsCache<PlatformRequirement> | null>(
    () => loadDatedPublicNeedsCache<PlatformRequirement>(),
  )
  const [myLiveContributions, setMyLiveContributions] = useState<LiveContributionDTO[]>([])
  const [cloudDiscovery, setCloudDiscovery] = useState<PublicDiscoverySnapshot | null>(null)
  const [origin, setOrigin] = useState<OriginSelection | null>(null)
  const [originLookupError, setOriginLookupError] = useState('')
  const [originLoadingGps, setOriginLoadingGps] = useState(false)

  const applyManualOrigin = useCallback((rawQuery: string): boolean => {
    const trimmed = rawQuery.trim()
    if (!trimmed) {
      setOrigin(null)
      setOriginLookupError('')
      return true
    }
    const resolved = resolveManualOrigin(trimmed)
    if (!resolved) {
      setOrigin(null)
      setOriginLookupError(
        `Could not locate "${trimmed}" in known cities or PIN codes — distances stay hidden instead of guessing.`,
      )
      return false
    }
    setOrigin(resolved)
    setOriginLookupError('')
    return true
  }, [])

  const selectPresetOrigin = useCallback((id: string) => {
    const preset = PRESET_ORIGINS.find(entry => entry.id === id) ?? null
    setOrigin(preset)
    setOriginLookupError('')
  }, [])

  const clearOrigin = useCallback(() => {
    setOrigin(null)
    setOriginLookupError('')
  }, [])

  const requestGpsOrigin = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setOriginLookupError(
        'Browser location is unavailable here — enter a city, neighbourhood, or PIN code instead.',
      )
      return
    }
    setOriginLoadingGps(true)
    setOriginLookupError('')
    await new Promise<void>(resolve => {
      navigator.geolocation.getCurrentPosition(
        position => {
          setOrigin({
            id: 'origin-gps-session',
            label: `Current location (${position.coords.latitude.toFixed(2)}, ${position.coords.longitude.toFixed(2)})`,
            regionLabel: 'GPS session',
            coords: { lat: position.coords.latitude, lng: position.coords.longitude },
            source: 'gps',
          })
          setOriginLookupError('')
          setOriginLoadingGps(false)
          resolve()
        },
        () => {
          setOriginLookupError(
            'Location permission was denied — type a city, neighbourhood, or PIN code (such as Hamirpur or Delhi) instead.',
          )
          setOriginLoadingGps(false)
          resolve()
        },
        { timeout: 8000, maximumAge: 60000 },
      )
    })
  }, [])

  const refreshLiveRequirements = useCallback(async () => {
    if (!cloudConfigured) {
      setLiveRequirementsState({
        status: 'unavailable',
        items: [],
        error: 'AWS Amplify configuration is not connected in this environment.',
      })
      return
    }
    setLiveRequirementsState(prev => ({ ...prev, status: 'loading', error: '' }))
    const res = await awsService.listApprovedRequirements()
    if (res.ok) {
      const mapped = res.data.map(mapLiveDtoToPlatformRequirement)
      setLiveRequirementsState({
        status: 'ready',
        items: mapped,
        error: '',
      })
      const cachedAtIso = new Date().toISOString()
      saveDatedPublicNeedsCache(mapped, cachedAtIso)
      setDatedCachedPublicNeeds({ cachedAtIso, items: mapped })
      return
    }
    // Critical M17 rule: NEVER replace a failed live response with sample/practice records.
    setLiveRequirementsState({
      status: 'unavailable',
      items: [],
      error: res.message,
    })
  }, [cloudConfigured, awsService])

  const setSimulateOutage = useCallback(
    (enabled: boolean) => {
      outageRef.current = enabled
      setSimulateOutageState(enabled)
      if (dataMode === 'live') {
        void refreshLiveRequirements()
      }
    },
    [dataMode, refreshLiveRequirements],
  )

  const publishLiveRequirement: PlatformContextValue['publishLiveRequirement'] = useCallback(
    async payload => {
      const res = await awsService.publishApprovedRequirement(payload)
      if (!res.ok) return res
      const mapped = mapLiveDtoToPlatformRequirement(res.data)
      setLiveRequirementsState(prev => {
        const deduped = prev.items.filter(item => item.id !== mapped.id)
        return { status: 'ready', items: [mapped, ...deduped], error: '' }
      })
      return { ok: true, data: mapped, message: res.message }
    },
    [awsService],
  )

  const upsertLiveRequirement = useCallback((dto: LiveRequirementDTO): PlatformRequirement => {
    const mapped = mapLiveDtoToPlatformRequirement(dto)
    setLiveRequirementsState(prev => {
      const exists = prev.items.some(item => item.id === mapped.id)
      const nextItems = exists
        ? prev.items.map(item => (item.id === mapped.id ? mapped : item))
        : [mapped, ...prev.items]
      return { status: 'ready', items: nextItems, error: '' }
    })
    return mapped
  }, [])

  const refreshMyLiveContributions = useCallback(async () => {
    if (!cloudConfigured) {
      setMyLiveContributions([])
      return
    }
    const res = await awsService.listMyContributions()
    if (res.ok) {
      setMyLiveContributions(res.data)
    }
  }, [cloudConfigured, awsService])

  const submitLiveContribution: PlatformContextValue['submitLiveContribution'] = useCallback(
    async payload => {
      const res = await awsService.submitLiveContribution(payload)
      if (!res.ok) {
        if (res.kind === 'conflict') {
          void refreshLiveRequirements()
        }
        return res
      }
      const mappedReq = upsertLiveRequirement(res.data.requirement)
      setMyLiveContributions(prev => [
        res.data.contribution,
        ...prev.filter(item => item.id !== res.data.contribution.id),
      ])
      return {
        ok: true,
        data: { contribution: res.data.contribution, requirement: mappedReq },
        message: res.message,
      }
    },
    [awsService, refreshLiveRequirements, upsertLiveRequirement],
  )

  const listIncomingLiveContributions = useCallback(
    (destinationId: string) => awsService.listIncomingContributions(destinationId),
    [awsService],
  )

  const recordLiveContributionIntake: PlatformContextValue['recordLiveContributionIntake'] = useCallback(
    async payload => {
      const res = await awsService.recordContributionIntake(payload)
      if (!res.ok) return res
      const mappedReq = upsertLiveRequirement(res.data.requirement)
      return {
        ok: true,
        data: {
          batch: res.data.batch,
          requirement: mappedReq,
          contribution: res.data.contribution,
        },
        message: res.message,
      }
    },
    [awsService, upsertLiveRequirement],
  )

  const listLiveOrgBatches = useCallback(
    (orgId: string) => awsService.listOrgInventoryBatches(orgId),
    [awsService],
  )

  const deliverLiveBatch: PlatformContextValue['deliverLiveBatch'] = useCallback(
    async payload => {
      const res = await awsService.deliverAllocatedBatch(payload)
      if (!res.ok) return res
      const mappedReq = upsertLiveRequirement(res.data.requirement)
      return {
        ok: true,
        data: {
          batch: res.data.batch,
          requirement: mappedReq,
          contribution: res.data.contribution,
        },
        message: res.message,
      }
    },
    [awsService, upsertLiveRequirement],
  )

  const getLiveSlotAvailability = useCallback(
    (destinationId: string, dayCount = 4) => awsService.getSlotAvailability(destinationId, dayCount),
    [awsService],
  )

  const updateLiveContribution: PlatformContextValue['updateLiveContribution'] = useCallback(
    async payload => {
      const res = await awsService.updateLiveContribution(payload)
      if (!res.ok) return res
      const mappedReq = res.data.requirement ? upsertLiveRequirement(res.data.requirement) : null
      setMyLiveContributions(prev =>
        prev.map(item => (item.id === res.data.contribution.id ? res.data.contribution : item)),
      )
      return {
        ok: true,
        data: { contribution: res.data.contribution, requirement: mappedReq },
        message: res.message,
      }
    },
    [awsService, upsertLiveRequirement],
  )

  const assignLiveHubStock: PlatformContextValue['assignLiveHubStock'] = useCallback(
    async payload => {
      const res = await awsService.assignHubStockToRequirement(payload)
      if (!res.ok) {
        if (res.kind === 'conflict') void refreshLiveRequirements()
        return res
      }
      const mappedReq = upsertLiveRequirement(res.data.requirement)
      return { ok: true, data: { batch: res.data.batch, requirement: mappedReq }, message: res.message }
    },
    [awsService, refreshLiveRequirements, upsertLiveRequirement],
  )

  const resolveLiveBatchDispute: PlatformContextValue['resolveLiveBatchDispute'] = useCallback(
    async payload => {
      const res = await awsService.resolveBatchDispute(payload)
      if (!res.ok) {
        if (res.kind === 'conflict') void refreshLiveRequirements()
        return res
      }
      const mappedReq = upsertLiveRequirement(res.data.requirement)
      if (res.data.contribution) {
        setMyLiveContributions(prev =>
          prev.map(item => (item.id === res.data.contribution!.id ? res.data.contribution! : item)),
        )
      }
      return {
        ok: true,
        data: { batch: res.data.batch, requirement: mappedReq, contribution: res.data.contribution },
        message: res.message,
      }
    },
    [awsService, refreshLiveRequirements, upsertLiveRequirement],
  )

  const reviseLiveRequirementDemand: PlatformContextValue['reviseLiveRequirementDemand'] = useCallback(
    async payload => {
      const res = await awsService.reviseRequirementDemand(payload)
      if (!res.ok) {
        if (res.kind === 'conflict') void refreshLiveRequirements()
        return res
      }
      const mappedReq = upsertLiveRequirement(res.data)
      return { ok: true, data: mappedReq, message: res.message }
    },
    [awsService, refreshLiveRequirements, upsertLiveRequirement],
  )

  const rerouteLiveBatch: PlatformContextValue['rerouteLiveBatch'] = useCallback(
    async payload => {
      const res = await awsService.rerouteBatchToRequirement(payload)
      if (!res.ok) {
        if (res.kind === 'conflict') void refreshLiveRequirements()
        return res
      }
      const mappedReq = upsertLiveRequirement(res.data.requirement)
      void refreshLiveRequirements()
      return { ok: true, data: { batch: res.data.batch, requirement: mappedReq }, message: res.message }
    },
    [awsService, refreshLiveRequirements, upsertLiveRequirement],
  )

  const listLiveShelterRequirements: PlatformContextValue['listLiveShelterRequirements'] = useCallback(
    async shelterId => {
      const res = await awsService.listShelterRequirements(shelterId)
      if (!res.ok) return res
      const mapped = res.data.map(mapLiveDtoToPlatformRequirement)
      setLiveRequirementsState(prev => {
        const byId = new Map(prev.items.map(item => [item.id, item]))
        for (const item of mapped) byId.set(item.id, item)
        return {
          status: prev.status === 'idle' ? 'ready' : prev.status,
          items: Array.from(byId.values()),
          error: prev.error,
        }
      })
      return { ok: true, data: mapped, message: res.message }
    },
    [awsService],
  )

  const recordLiveExternalDonation: PlatformContextValue['recordLiveExternalDonation'] = useCallback(
    async payload => {
      const res = await awsService.recordExternalDonation(payload)
      if (!res.ok) {
        if (res.kind === 'conflict') void refreshLiveRequirements()
        return res
      }
      const mappedReq = upsertLiveRequirement(res.data.requirement)
      return { ok: true, data: { donation: res.data.donation, requirement: mappedReq }, message: res.message }
    },
    [awsService, refreshLiveRequirements, upsertLiveRequirement],
  )

  const listLiveExternalDonations = useCallback(
    (shelterId: string) => awsService.listShelterExternalDonations(shelterId),
    [awsService],
  )

  const issueLiveHandoverCredential: PlatformContextValue['issueLiveHandoverCredential'] = useCallback(
    payload => awsService.issueHandoverCredential(payload),
    [awsService],
  )

  const inspectLiveHandoverCredential: PlatformContextValue['inspectLiveHandoverCredential'] = useCallback(
    (code, expectedRecipientId) => awsService.inspectHandoverCredential(code, expectedRecipientId),
    [awsService],
  )

  const commitLiveVerifiedHandover: PlatformContextValue['commitLiveVerifiedHandover'] = useCallback(
    async payload => {
      const res = await awsService.commitVerifiedHandover(payload)
      if (!res.ok) {
        if (res.kind === 'conflict') void refreshLiveRequirements()
        return res
      }
      const mappedReq = upsertLiveRequirement(res.data.requirement)
      if (res.data.contribution) {
        setMyLiveContributions(prev =>
          prev.map(item => (item.id === res.data.contribution!.id ? res.data.contribution! : item)),
        )
      }
      return {
        ok: true,
        data: {
          batch: res.data.batch,
          requirement: mappedReq,
          contribution: res.data.contribution,
          audit: res.data.audit,
        },
        message: res.message,
      }
    },
    [awsService, refreshLiveRequirements, upsertLiveRequirement],
  )

  const getLiveContributionTracking: PlatformContextValue['getLiveContributionTracking'] = useCallback(
    async contributionId => {
      const res = await awsService.getContributionTracking(contributionId)
      if (!res.ok) return res
      const mappedReq = res.data.requirement ? upsertLiveRequirement(res.data.requirement) : null
      return {
        ok: true,
        data: { contribution: res.data.contribution, requirement: mappedReq },
        message: res.message,
      }
    },
    [awsService, upsertLiveRequirement],
  )

  const explainLiveSupplyMatching = useCallback(
    (payload: ExplainSupplyMatchingPayload) => awsService.explainSupplyMatching(payload),
    [awsService],
  )

  const commitLiveExplainableAllocation: PlatformContextValue['commitLiveExplainableAllocation'] = useCallback(
    async payload => {
      const res = await awsService.commitExplainableAllocation(payload)
      if (!res.ok) {
        if (res.kind === 'conflict') void refreshLiveRequirements()
        return res
      }
      const mapped = res.data.requirements.map(upsertLiveRequirement)
      return { ok: true, data: { batches: res.data.batches, requirements: mapped }, message: res.message }
    },
    [awsService, refreshLiveRequirements, upsertLiveRequirement],
  )

  const previewLiveMidRouteReplan = useCallback(
    (input: {
      batchId: string
      condition?: 'new_sealed' | 'gently_used_clean'
      itemSize?: string
      transportMode?: 'vehicle' | 'foot_only'
    }) => awsService.previewMidRouteReplan(input),
    [awsService],
  )

  const commitLiveMidRouteReplan: PlatformContextValue['commitLiveMidRouteReplan'] = useCallback(
    async payload => {
      const res = await awsService.commitMidRouteReplan(payload)
      if (!res.ok) {
        if (res.kind === 'conflict') void refreshLiveRequirements()
        return res
      }
      const mapped = res.data.requirements.map(upsertLiveRequirement)
      if (res.data.contribution) {
        setMyLiveContributions(prev =>
          prev.map(item => (item.id === res.data.contribution!.id ? res.data.contribution! : item)),
        )
      }
      return {
        ok: true,
        data: { batches: res.data.batches, requirements: mapped, contribution: res.data.contribution },
        message: res.message,
      }
    },
    [awsService, refreshLiveRequirements, upsertLiveRequirement],
  )

  const getLiveOpsReliabilitySummary = useCallback(
    (orgId?: string) => awsService.getOpsReliabilitySummary(orgId),
    [awsService],
  )

  const commitState = useCallback((updater: (prev: PlatformState) => PlatformState) => {
    setState(prev => {
      const next = updater(prev)
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      } catch {
        // Ignore storage errors.
      }
      return next
    })
  }, [])

  useEffect(() => {
    if (!cloudConfigured || dataMode !== 'live') return
    void refreshLiveRequirements()
  }, [cloudConfigured, dataMode, refreshLiveRequirements])

  useEffect(() => {
    if (!cloud) return
    let active = true
    void cloud.readPublicDiscovery().then(data => {
      if (active && data) setCloudDiscovery(data)
    })
    return () => {
      active = false
    }
  }, [])

  // Auto-release expired promised commitments
  useEffect(() => {
    const nowIso = new Date().toISOString()
    const hasExpired = state.commitments.some(
      c => c.status === 'promised' && Date.parse(c.expiresAt) <= Date.parse(nowIso),
    )
    if (!hasExpired) return

    commitState(prev => {
      const expiredIds = new Set<string>()
      const needAdjust = new Map<string, number>()
      const addedNotices: PlatformNotification[] = []
      for (const c of prev.commitments) {
        if (c.status === 'promised' && Date.parse(c.expiresAt) <= Date.parse(nowIso)) {
          expiredIds.add(c.id)
          if (!c.isGeneralNgoDonation) {
            needAdjust.set(c.needId, (needAdjust.get(c.needId) ?? 0) + c.quantity)
          }
          addedNotices.push(
            makeNotice(
              'cancelled',
              'Commitment window expired',
              `${c.referenceNumber} (${c.quantity} × ${c.itemTitle}) expired and units returned to open need.`,
              '/dashboard/volunteer',
            ),
          )
        }
      }
      if (expiredIds.size === 0) return prev
      return {
        ...prev,
        version: prev.version + 1,
        commitments: prev.commitments.map(c =>
          expiredIds.has(c.id) ? { ...c, status: 'expired', updatedAt: nowIso } : c,
        ),
        requirements: prev.requirements.map(r => {
          const delta = needAdjust.get(r.id) ?? 0
          return delta > 0 ? { ...r, promised: Math.max(0, r.promised - delta), version: r.version + 1 } : r
        }),
        notifications: [...addedNotices, ...prev.notifications].slice(0, 30),
      }
    })
  }, [state.commitments, commitState])

  const publicRequirements = useMemo(() => {
    const active =
      dataMode === 'live'
        ? liveRequirementsState.items.filter(r => r.status === 'active')
        : state.requirements.filter(r => r.status === 'active')

    return active.map(req => {
      const shelter = SHELTER_SUMMARIES[req.shelterId]
      const addressPrivacy = req.addressPrivacy ?? shelter?.addressPrivacy ?? 'public'
      const coords =
        addressPrivacy === 'protected'
          ? null
          : (req.publicCoordinates ?? shelter?.publicCoordinates ?? null)
      const { distanceKm, distanceKind } = computeOriginDistance(origin?.coords, coords, addressPrivacy)
      return {
        ...req,
        addressPrivacy,
        publicCoordinates: coords,
        distanceKm,
        distanceKind,
      }
    })
  }, [dataMode, liveRequirementsState.items, state.requirements, origin])

  const unreadNotificationCount = useMemo(
    () => state.notifications.filter(n => !n.read).length,
    [state.notifications],
  )

  const markNotificationRead = useCallback(
    (id: string) => {
      commitState(prev => ({
        ...prev,
        notifications: prev.notifications.map(n => (n.id === id ? { ...n, read: true } : n)),
      }))
    },
    [commitState],
  )

  const markAllNotificationsRead = useCallback(() => {
    commitState(prev => ({
      ...prev,
      notifications: prev.notifications.map(n => ({ ...n, read: true })),
    }))
  }, [commitState])

  const createCommitment: PlatformContextValue['createCommitment'] = useCallback(
    input => {
      if (!Number.isSafeInteger(input.quantity) || input.quantity <= 0) {
        return { ok: false, code: 'INVALID_INPUT', message: 'Enter a positive whole quantity.' }
      }

      const targetNeed = input.isGeneralNgoDonation
        ? undefined
        : state.requirements.find(r => r.id === input.needId)

      if (!input.isGeneralNgoDonation) {
        if (!targetNeed || targetNeed.status !== 'active') {
          return {
            ok: false,
            code: 'CONFLICT',
            message: 'This shelter requirement was paused or closed while you were reviewing it.',
          }
        }
        if (input.expectedVersion !== undefined && targetNeed.version !== input.expectedVersion) {
          return {
            ok: false,
            code: 'CONFLICT',
            message: 'This requirement changed while you were reviewing it. Check the updated open count.',
          }
        }
        const open = remainingOpenForRequirement(targetNeed)
        if (input.quantity > open) {
          return {
            ok: false,
            code: 'CONFLICT',
            message: `Only ${open} units remain open on this requirement. Adjust your quantity.`,
          }
        }
      }

      const ngo = NEARBY_COLLECTION_CENTRES.find(n => n.id === input.destinationId) ?? NEARBY_COLLECTION_CENTRES[0]
      const shelter = targetNeed ? SHELTER_SUMMARIES[targetNeed.shelterId] : undefined
      const now = Date.now()
      const nowIso = new Date(now).toISOString()
      const referenceNumber = `RHT-${Math.floor(100000 + Math.random() * 900000)}`
      const created: PlatformCommitment = {
        id: crypto.randomUUID ? crypto.randomUUID() : `cmt-${now}`,
        referenceNumber,
        handoffOtp: generateOtp(),
        otpConsumed: false,
        userId: input.userId,
        donorName: input.donorName,
        needId: input.isGeneralNgoDonation ? `general-${ngo.id}` : input.needId,
        shelterId: input.isGeneralNgoDonation ? 'general-ngo' : targetNeed!.shelterId,
        shelterName: input.isGeneralNgoDonation ? `${ngo.name} (General Inventory)` : targetNeed!.shelterName,
        isGeneralNgoDonation: input.isGeneralNgoDonation,
        category: input.category,
        itemTitle: input.itemTitle,
        quantity: input.quantity,
        condition: input.condition,
        method: input.method,
        destinationId: input.method === 'direct' && shelter ? shelter.id : ngo.id,
        destinationName: input.method === 'direct' && shelter ? shelter.name : ngo.name,
        destinationArea: input.method === 'direct' && shelter ? shelter.area : ngo.area,
        directions:
          input.method === 'direct' && shelter
            ? shelter.publicAddressApproved
              ? shelter.directionsText
              : `General area: ${shelter.area}. Present reference at security check-in (${shelter.directDeliveryHours}).`
            : `${ngo.dropOffAddress}. Drop off during ${ngo.hours}.`,
        slotDate: input.slotDate,
        slotTime: input.slotTime,
        status: 'promised',
        timeline: [
          {
            id: `tl-${now}`,
            label: `Contribution confirmed (${input.quantity} × ${input.itemTitle})`,
            actorOrg: `Raahat · ${input.donorName}`,
            at: nowLabel(),
            note: `Single-use handoff OTP issued (${referenceNumber}).`,
          },
        ],
        expiresAt: new Date(now + COMMITMENT_TTL_MS).toISOString(),
        createdAt: nowIso,
        updatedAt: nowIso,
      }

      const notice1 = makeNotice(
        'contribution_confirmed',
        `Contribution confirmed · ${referenceNumber}`,
        `${input.quantity} × ${input.itemTitle} scheduled for ${created.destinationName} (${input.slotDate}).`,
        '/dashboard/volunteer',
      )
      const notice2 = makeNotice(
        'upcoming_dropoff',
        'Upcoming drop-off scheduled',
        `${input.donorName} is bringing ${input.quantity} × ${input.itemTitle} during ${input.slotTime}.`,
        input.method === 'direct' ? '/dashboard/shelter' : '/dashboard/coordinator',
      )

      commitState(prev => ({
        ...prev,
        version: prev.version + 1,
        commitments: [created, ...prev.commitments],
        requirements: prev.requirements.map(r =>
          !input.isGeneralNgoDonation && r.id === input.needId
            ? { ...r, promised: r.promised + input.quantity, version: r.version + 1 }
            : r,
        ),
        notifications: [notice1, notice2, ...prev.notifications].slice(0, 30),
      }))

      return { ok: true, data: created }
    },
    [state.requirements, commitState],
  )

  const modifyCommitmentQuantity: PlatformContextValue['modifyCommitmentQuantity'] = useCallback(
    (id, userId, newQuantity) => {
      const target = state.commitments.find(c => c.id === id && c.userId === userId)
      if (!target || target.status !== 'promised') {
        return { ok: false, code: 'CONFLICT', message: 'Only active promised commitments can be modified.' }
      }
      if (!Number.isSafeInteger(newQuantity) || newQuantity < 1) {
        return { ok: false, code: 'INVALID_INPUT', message: 'Quantity must be at least 1.' }
      }
      const delta = newQuantity - target.quantity
      if (!target.isGeneralNgoDonation && delta > 0) {
        const req = state.requirements.find(r => r.id === target.needId)
        const open = req ? remainingOpenForRequirement(req) : 0
        if (delta > open) {
          return { ok: false, code: 'CONFLICT', message: `Only ${open} additional units remain open.` }
        }
      }

      commitState(prev => ({
        ...prev,
        version: prev.version + 1,
        commitments: prev.commitments.map(c =>
          c.id === id
            ? {
                ...c,
                quantity: newQuantity,
                updatedAt: new Date().toISOString(),
                timeline: [
                  ...c.timeline,
                  {
                    id: `tl-${Date.now()}`,
                    label: `Quantity updated from ${c.quantity} to ${newQuantity}`,
                    actorOrg: c.donorName,
                    at: nowLabel(),
                  },
                ],
              }
            : c,
        ),
        requirements: prev.requirements.map(r =>
          !target.isGeneralNgoDonation && r.id === target.needId
            ? { ...r, promised: Math.max(0, r.promised + delta), version: r.version + 1 }
            : r,
        ),
      }))
      return { ok: true, data: undefined }
    },
    [state.commitments, state.requirements, commitState],
  )

  const cancelUserCommitment: PlatformContextValue['cancelUserCommitment'] = useCallback(
    (id, userId) => {
      const target = state.commitments.find(c => c.id === id && c.userId === userId)
      if (!target || target.status !== 'promised') {
        return { ok: false, code: 'CONFLICT', message: 'Only promised commitments can be cancelled.' }
      }
      const notice = makeNotice(
        'cancelled',
        `Commitment cancelled · ${target.referenceNumber}`,
        `${target.quantity} × ${target.itemTitle} returned to open shelter need.`,
        '/explore',
      )
      commitState(prev => ({
        ...prev,
        version: prev.version + 1,
        commitments: prev.commitments.map(c =>
          c.id === id
            ? {
                ...c,
                status: 'cancelled',
                updatedAt: new Date().toISOString(),
                timeline: [
                  ...c.timeline,
                  { id: `tl-${Date.now()}`, label: 'Cancelled by donor before drop-off', actorOrg: c.donorName, at: nowLabel() },
                ],
              }
            : c,
        ),
        requirements: prev.requirements.map(r =>
          !target.isGeneralNgoDonation && r.id === target.needId
            ? { ...r, promised: Math.max(0, r.promised - target.quantity), version: r.version + 1 }
            : r,
        ),
        notifications: [notice, ...prev.notifications].slice(0, 30),
      }))
      return { ok: true, data: undefined }
    },
    [state.commitments, commitState],
  )

  const expireCommitment: PlatformContextValue['expireCommitment'] = useCallback(
    id => {
      const target = state.commitments.find(c => c.id === id)
      if (!target || target.status !== 'promised') {
        return { ok: false, code: 'CONFLICT', message: 'Only pending promised commitments can expire.' }
      }
      const notice = makeNotice(
        'cancelled',
        `Commitment expired · ${target.referenceNumber}`,
        `${target.quantity} × ${target.itemTitle} released back to open need.`,
        '/explore',
      )
      commitState(prev => ({
        ...prev,
        version: prev.version + 1,
        commitments: prev.commitments.map(c =>
          c.id === id ? { ...c, status: 'expired', updatedAt: new Date().toISOString() } : c,
        ),
        requirements: prev.requirements.map(r =>
          !target.isGeneralNgoDonation && r.id === target.needId
            ? { ...r, promised: Math.max(0, r.promised - target.quantity), version: r.version + 1 }
            : r,
        ),
        notifications: [notice, ...prev.notifications].slice(0, 30),
      }))
      return { ok: true, data: undefined }
    },
    [state.commitments, commitState],
  )

  const publishRequirement: PlatformContextValue['publishRequirement'] = useCallback(
    input => {
      const shelter = SHELTER_SUMMARIES[input.shelterId] ?? SHELTER_SUMMARIES['shelter-basera']
      if (!input.itemTitle.trim() || !Number.isSafeInteger(input.quantity) || input.quantity < 1) {
        return { ok: false, code: 'INVALID_INPUT', message: 'Enter an item name and positive quantity.' }
      }
      const created: PlatformRequirement = {
        id: `need-${Date.now()}`,
        version: 1,
        shelterId: shelter.id,
        shelterName: shelter.name,
        area: shelter.area,
        distanceKm: shelter.distanceKm,
        verified: shelter.verified,
        verificationStatus: shelter.verificationStatus ?? (shelter.verified ? 'verified' : 'pending_verification'),
        category: input.category,
        itemTitle: input.itemTitle.trim(),
        conditionAccepted: input.conditionAccepted.trim() || 'Clean & usable',
        requested: input.quantity,
        promised: 0,
        reserved: 0,
        inTransit: 0,
        received: 0,
        deadlineLabel: input.deadlineLabel.trim() || 'Needed this week',
        deadlineHours: input.urgency === 'critical' ? 24 : input.urgency === 'urgent' ? 72 : 120,
        urgency: input.urgency,
        addedDaysAgo: 0,
        imageUrl: shelter.coverImageUrl,
        imageAlt: `${input.itemTitle.trim()} for ${shelter.name}`,
        mapPosition: { x: 52, y: 26 },
        description: input.description?.trim() || undefined,
        unit: input.unit?.trim() || 'units',
        directDeliveryAllowed: input.directDeliveryAllowed ?? true,
        instructions: input.instructions?.trim() || undefined,
        status: 'active',
      }
      const notice = makeNotice(
        'requirement_changed',
        `New requirement published · ${shelter.name}`,
        `${created.requested} × ${created.itemTitle} is now open on Explore Needs.`,
        `/shelters/${shelter.id}`,
      )
      commitState(prev => ({
        ...prev,
        version: prev.version + 1,
        requirements: [created, ...prev.requirements],
        notifications: [notice, ...prev.notifications].slice(0, 30),
      }))
      return { ok: true, data: created }
    },
    [commitState],
  )

  const reviseRequirement: PlatformContextValue['reviseRequirement'] = useCallback(
    (needId, patch) => {
      const current = state.requirements.find(r => r.id === needId)
      if (!current) return { ok: false, code: 'INVALID_INPUT', message: 'Requirement not found.' }
      if (patch.requested !== undefined && patch.requested < current.received) {
        return {
          ok: false,
          code: 'INVALID_INPUT',
          message: `Requested total cannot be lower than ${current.received} confirmed received units.`,
        }
      }
      const notice = makeNotice(
        'requirement_changed',
        `Requirement updated · ${current.shelterName}`,
        `${patch.itemTitle ?? current.itemTitle}: ${patch.status ? `status ${patch.status}` : `requested ${patch.requested ?? current.requested}`}.`,
        `/shelters/${current.shelterId}`,
      )
      commitState(prev => ({
        ...prev,
        version: prev.version + 1,
        requirements: prev.requirements.map(r =>
          r.id === needId ? { ...r, ...patch, version: r.version + 1 } : r,
        ),
        notifications: [notice, ...prev.notifications].slice(0, 30),
      }))
      return { ok: true, data: undefined }
    },
    [state.requirements, commitState],
  )

  const recordOffPlatformDonation: PlatformContextValue['recordOffPlatformDonation'] = useCallback(
    (shelterId, needId, sourceLabel, quantity) => {
      if (quantity < 1) return { ok: false, code: 'INVALID_INPUT', message: 'Enter a positive quantity.' }
      const req = state.requirements.find(r => r.id === needId && r.shelterId === shelterId)
      if (!req) return { ok: false, code: 'INVALID_INPUT', message: 'Requirement not found.' }

      const entry: PlatformHistoryRecord = {
        id: `hist-${Date.now()}`,
        shelterId,
        sourceLabel: sourceLabel.trim() || 'Walk-in donor',
        sourceType: 'outside_raahat',
        itemTitle: req.itemTitle,
        usableQuantity: quantity,
        damagedQuantity: 0,
        recordedAt: 'Just now',
        note: 'Logged by shelter staff (outside Raahat).',
      }
      commitState(prev => ({
        ...prev,
        version: prev.version + 1,
        requirements: prev.requirements.map(r =>
          r.id === needId ? { ...r, received: r.received + quantity, version: r.version + 1 } : r,
        ),
        history: [entry, ...prev.history],
      }))
      return { ok: true, data: undefined }
    },
    [state.requirements, commitState],
  )

  const confirmDirectCommitmentReceipt: PlatformContextValue['confirmDirectCommitmentReceipt'] = useCallback(
    (commitmentId, usable, damaged, note, enteredOtp) => {
      const cmt = state.commitments.find(c => c.id === commitmentId)
      if (!cmt || cmt.status !== 'promised') {
        return { ok: false, code: 'CONFLICT', message: 'This commitment was already processed.' }
      }
      if (cmt.otpConsumed) {
        return { ok: false, code: 'CONFLICT', message: 'Single-use handoff OTP was already redeemed.' }
      }
      if (enteredOtp !== undefined && enteredOtp.trim() !== cmt.handoffOtp) {
        return { ok: false, code: 'INVALID_INPUT', message: 'Invalid single-use OTP code. Check the donor reference.' }
      }

      const ack = `Thank you from ${cmt.shelterName}: ${usable} × ${cmt.itemTitle} physically verified and received.`
      const entry: PlatformHistoryRecord = {
        id: `hist-${Date.now()}`,
        shelterId: cmt.shelterId,
        sourceLabel: `${cmt.donorName} (${cmt.referenceNumber})`,
        sourceType: 'raahat',
        itemTitle: cmt.itemTitle,
        usableQuantity: usable,
        damagedQuantity: damaged,
        recordedAt: 'Just now',
        note: note?.trim() || 'OTP verified · Direct shelter receipt confirmed.',
        actorUserId: cmt.userId,
      }
      const notice = makeNotice(
        'receipt_confirmed',
        `Final receipt acknowledgement · ${cmt.shelterName}`,
        ack,
        '/dashboard/volunteer',
      )

      commitState(prev => ({
        ...prev,
        version: prev.version + 1,
        commitments: prev.commitments.map(c =>
          c.id === commitmentId
            ? {
                ...c,
                status: 'received',
                otpConsumed: true,
                finalAcknowledgement: ack,
                updatedAt: new Date().toISOString(),
                timeline: [
                  ...c.timeline,
                  {
                    id: `tl-${Date.now()}`,
                    label: `Physically received (${usable} usable${damaged > 0 ? `, ${damaged} damaged` : ''})`,
                    actorOrg: cmt.shelterName,
                    at: nowLabel(),
                    note: 'Single-use OTP verified · Final donor acknowledgement sent.',
                  },
                ],
              }
            : c,
        ),
        requirements: prev.requirements.map(r =>
          r.id === cmt.needId
            ? {
                ...r,
                promised: Math.max(0, r.promised - cmt.quantity),
                received: r.received + usable,
                version: r.version + 1,
              }
            : r,
        ),
        history: [entry, ...prev.history],
        notifications: [notice, ...prev.notifications].slice(0, 30),
      }))
      return { ok: true, data: undefined }
    },
    [state.commitments, commitState],
  )

  const acceptNgoDropOff: PlatformContextValue['acceptNgoDropOff'] = useCallback(
    (commitmentId, acceptedUsable, rejectedDamaged, note, enteredOtp) => {
      const cmt = state.commitments.find(c => c.id === commitmentId)
      if (!cmt || cmt.status !== 'promised') {
        return { ok: false, code: 'CONFLICT', message: 'Drop-off already inspected.' }
      }
      if (cmt.otpConsumed) {
        return { ok: false, code: 'CONFLICT', message: 'Single-use handoff OTP already consumed.' }
      }
      if (enteredOtp !== undefined && enteredOtp.trim() !== cmt.handoffOtp) {
        return { ok: false, code: 'INVALID_INPUT', message: 'Invalid single-use OTP code. Ask donor to show their QR/OTP.' }
      }

      const notice = makeNotice(
        'receipt_confirmed',
        `Dropped off at ${cmt.destinationName}`,
        `${acceptedUsable} × ${cmt.itemTitle} accepted into NGO inventory (${cmt.referenceNumber}).`,
        '/dashboard/volunteer',
      )

      commitState(prev => ({
        ...prev,
        version: prev.version + 1,
        commitments: prev.commitments.map(c =>
          c.id === commitmentId
            ? {
                ...c,
                status: 'received_by_ngo',
                otpConsumed: true,
                updatedAt: new Date().toISOString(),
                timeline: [
                  ...c.timeline,
                  {
                    id: `tl-${Date.now()}`,
                    label: `Dropped off & accepted (${acceptedUsable} usable${rejectedDamaged > 0 ? `, ${rejectedDamaged} rejected` : ''})`,
                    actorOrg: cmt.destinationName,
                    at: nowLabel(),
                    note: note?.trim() || 'Single-use OTP verified at hub intake.',
                  },
                ],
              }
            : c,
        ),
        inventory: prev.inventory.map(inv =>
          inv.category === cmt.category
            ? {
                ...inv,
                available: inv.available + acceptedUsable,
                damaged: inv.damaged + rejectedDamaged,
              }
            : inv,
        ),
        requirements: prev.requirements.map(r =>
          !cmt.isGeneralNgoDonation && r.id === cmt.needId
            ? {
                ...r,
                promised: Math.max(0, r.promised - cmt.quantity),
                version: r.version + 1,
              }
            : r,
        ),
        notifications: [notice, ...prev.notifications].slice(0, 30),
      }))
      return { ok: true, data: undefined }
    },
    [state.commitments, commitState],
  )

  const registerHubStock = useCallback(
    (category: NeedCategory, quantity: number) => {
      if (quantity < 1) return
      commitState(prev => ({
        ...prev,
        version: prev.version + 1,
        inventory: prev.inventory.map(inv =>
          inv.category === category ? { ...inv, available: inv.available + quantity } : inv,
        ),
      }))
    },
    [commitState],
  )

  const allocateHubStockToShelter: PlatformContextValue['allocateHubStockToShelter'] = useCallback(
    ({ needId, ngoId, quantity, mode }) => {
      const req = state.requirements.find(r => r.id === needId && r.status === 'active')
      if (!req) return { ok: false, code: 'CONFLICT', message: 'Requirement is unavailable or closed.' }
      const inv = state.inventory.find(i => i.category === req.category)
      if (!inv || inv.available < quantity) {
        return { ok: false, code: 'CONFLICT', message: 'Insufficient available hub inventory.' }
      }
      const open = remainingOpenForRequirement(req)
      if (quantity < 1 || quantity > open) {
        return { ok: false, code: 'CONFLICT', message: `Allocation must be between 1 and ${open} remaining units.` }
      }

      const ngo = NEARBY_COLLECTION_CENTRES.find(n => n.id === ngoId) ?? NEARBY_COLLECTION_CENTRES[0]
      const shelter = SHELTER_SUMMARIES[req.shelterId]
      const isDirectNgo = mode === 'ngo_direct'
      const otp = generateOtp()

      const created: PlatformDelivery = {
        id: `del-${Date.now()}`,
        handoffOtp: otp,
        otpConsumed: false,
        needId: req.id,
        ngoId: ngo.id,
        ngoName: ngo.name,
        pickupLocation: ngo.dropOffAddress,
        pickupInstructions: `Collect ${quantity} × ${req.itemTitle} from reception desk.`,
        shelterId: req.shelterId,
        shelterName: req.shelterName,
        shelterArea: req.area,
        distanceKm: req.distanceKm ?? 3.5,
        category: req.category,
        itemTitle: req.itemTitle,
        quantity,
        mode,
        vehicleRequirement: quantity <= 8 ? 'Two-wheeler or Car' : 'Hatchback / Van recommended',
        noVehicleFriendly: quantity <= 6 && (req.distanceKm ?? 5) <= 3.5,
        expectedWindow: 'Today · Next available window',
        reimbursementInfo: 'Fuel / local transit reimbursement available with receipt',
        handoverInstructions: `${shelter?.directionsText ?? 'Deliver to reception.'} Use single-use OTP ${otp} on handover.`,
        status: isDirectNgo ? 'picked_up' : 'pending_assignment',
        assignedVolunteerName: isDirectNgo ? `${ngo.name} Van` : undefined,
        timeline: [
          {
            id: `dtl-${Date.now()}`,
            label: isDirectNgo
              ? `${quantity} × ${req.itemTitle} dispatched via NGO vehicle`
              : `${quantity} × ${req.itemTitle} allocated for volunteer transport`,
            actorOrg: ngo.name,
            at: nowLabel(),
          },
        ],
        updatedAt: 'Just now',
      }

      commitState(prev => ({
        ...prev,
        version: prev.version + 1,
        inventory: prev.inventory.map(item =>
          item.category === req.category
            ? {
                ...item,
                available: item.available - quantity,
                reserved: isDirectNgo ? item.reserved : item.reserved + quantity,
                inTransit: isDirectNgo ? item.inTransit + quantity : item.inTransit,
              }
            : item,
        ),
        requirements: prev.requirements.map(r =>
          r.id === req.id
            ? {
                ...r,
                reserved: isDirectNgo ? r.reserved : r.reserved + quantity,
                inTransit: isDirectNgo ? r.inTransit + quantity : r.inTransit,
                version: r.version + 1,
              }
            : r,
        ),
        deliveries: [created, ...prev.deliveries],
      }))

      return { ok: true, data: created }
    },
    [state.requirements, state.inventory, commitState],
  )

  const acceptDeliveryOpportunity: PlatformContextValue['acceptDeliveryOpportunity'] = useCallback(
    (deliveryId, volunteerId, volunteerName) => {
      const target = state.deliveries.find(d => d.id === deliveryId)
      if (!target || target.status !== 'pending_assignment') {
        return {
          ok: false,
          code: 'CONFLICT',
          message: 'This delivery was already claimed by another volunteer.',
        }
      }
      const notice = makeNotice(
        'delivery_accepted',
        `Delivery assigned · ${target.shelterName}`,
        `${volunteerName} accepted ${target.quantity} × ${target.itemTitle} from ${target.ngoName}.`,
        '/dashboard/coordinator',
      )
      commitState(prev => ({
        ...prev,
        version: prev.version + 1,
        deliveries: prev.deliveries.map(d =>
          d.id === deliveryId
            ? {
                ...d,
                status: 'accepted',
                assignedVolunteerId: volunteerId,
                assignedVolunteerName: volunteerName,
                timeline: [
                  ...d.timeline,
                  {
                    id: `dtl-${Date.now()}`,
                    label: `Transport responsibility accepted by ${volunteerName}`,
                    actorOrg: volunteerName,
                    at: nowLabel(),
                  },
                ],
                updatedAt: 'Accepted just now',
              }
            : d,
        ),
        notifications: [notice, ...prev.notifications].slice(0, 30),
      }))
      return { ok: true, data: undefined }
    },
    [state.deliveries, commitState],
  )

  const confirmDeliveryPickup: PlatformContextValue['confirmDeliveryPickup'] = useCallback(
    (deliveryId, volunteerId) => {
      const target = state.deliveries.find(d => d.id === deliveryId)
      if (!target || (target.status !== 'accepted' && target.status !== 'pending_assignment')) {
        return { ok: false, code: 'CONFLICT', message: 'Pickup cannot be confirmed for this trip.' }
      }
      const notice = makeNotice(
        'pickup_confirmed',
        `Pickup confirmed · In transit`,
        `${target.quantity} × ${target.itemTitle} left ${target.ngoName} toward ${target.shelterName}.`,
        '/dashboard/shelter',
      )
      commitState(prev => ({
        ...prev,
        version: prev.version + 1,
        deliveries: prev.deliveries.map(d =>
          d.id === deliveryId
            ? {
                ...d,
                status: 'picked_up',
                assignedVolunteerId: d.assignedVolunteerId ?? volunteerId,
                timeline: [
                  ...d.timeline,
                  {
                    id: `dtl-${Date.now()}`,
                    label: `Picked up from ${target.ngoName} · In transit`,
                    actorOrg: d.assignedVolunteerName ?? 'Volunteer',
                    at: nowLabel(),
                  },
                ],
                updatedAt: 'Picked up just now',
              }
            : d,
        ),
        inventory: prev.inventory.map(item =>
          item.category === target.category
            ? {
                ...item,
                reserved: Math.max(0, item.reserved - target.quantity),
                inTransit: item.inTransit + target.quantity,
              }
            : item,
        ),
        requirements: prev.requirements.map(r =>
          r.id === target.needId
            ? {
                ...r,
                reserved: Math.max(0, r.reserved - target.quantity),
                inTransit: r.inTransit + target.quantity,
                version: r.version + 1,
              }
            : r,
        ),
        notifications: [notice, ...prev.notifications].slice(0, 30),
      }))
      return { ok: true, data: undefined }
    },
    [state.deliveries, commitState],
  )

  const confirmShelterDeliveryReceipt: PlatformContextValue['confirmShelterDeliveryReceipt'] = useCallback(
    (deliveryId, usable, damaged, note, enteredOtp) => {
      const target = state.deliveries.find(d => d.id === deliveryId)
      if (!target || target.status !== 'picked_up') {
        return { ok: false, code: 'CONFLICT', message: 'Confirm pickup before recording receipt.' }
      }
      if (target.otpConsumed) {
        return { ok: false, code: 'CONFLICT', message: 'Single-use handoff OTP already redeemed.' }
      }
      if (enteredOtp !== undefined && enteredOtp.trim() !== target.handoffOtp) {
        return { ok: false, code: 'INVALID_INPUT', message: 'Invalid single-use OTP code. Check with the volunteer.' }
      }

      const historyEntry: PlatformHistoryRecord = {
        id: `hist-${Date.now()}`,
        shelterId: target.shelterId,
        sourceLabel: `${target.assignedVolunteerName ?? target.ngoName} (via ${target.ngoName})`,
        sourceType: 'delivery',
        itemTitle: target.itemTitle,
        usableQuantity: usable,
        damagedQuantity: damaged,
        recordedAt: 'Just now',
        note: note?.trim() || 'OTP verified · Physical shelter receipt confirmed.',
        actorUserId: target.assignedVolunteerId,
      }

      const notice = makeNotice(
        'receipt_confirmed',
        `Receipt confirmed · ${target.shelterName}`,
        `${usable} × ${target.itemTitle} received${damaged > 0 ? ` (${damaged} damaged)` : ''}. Final acknowledgement sent.`,
        '/dashboard/volunteer',
      )

      commitState(prev => ({
        ...prev,
        version: prev.version + 1,
        deliveries: prev.deliveries.map(d =>
          d.id === deliveryId
            ? {
                ...d,
                status: 'delivered',
                otpConsumed: true,
                actualReceived: usable,
                damagedQuantity: damaged,
                timeline: [
                  ...d.timeline,
                  {
                    id: `dtl-${Date.now()}`,
                    label: `Delivered & OTP verified (${usable} usable${damaged > 0 ? `, ${damaged} damaged` : ''})`,
                    actorOrg: target.shelterName,
                    at: nowLabel(),
                    note: note?.trim() || undefined,
                  },
                ],
                updatedAt: 'Delivered just now',
              }
            : d,
        ),
        inventory: prev.inventory.map(item =>
          item.category === target.category
            ? {
                ...item,
                inTransit: Math.max(0, item.inTransit - target.quantity),
                distributed: item.distributed + usable,
                damaged: item.damaged + damaged,
              }
            : item,
        ),
        requirements: prev.requirements.map(r =>
          r.id === target.needId
            ? {
                ...r,
                inTransit: Math.max(0, r.inTransit - target.quantity),
                received: r.received + usable,
                version: r.version + 1,
              }
            : r,
        ),
        history: [historyEntry, ...prev.history],
        notifications: [notice, ...prev.notifications].slice(0, 30),
      }))
      return { ok: true, data: undefined }
    },
    [state.deliveries, commitState],
  )

  const reportDeliveryFailure: PlatformContextValue['reportDeliveryFailure'] = useCallback(
    (deliveryId, reason) => {
      const target = state.deliveries.find(d => d.id === deliveryId)
      if (!target || target.status !== 'picked_up') {
        return { ok: false, code: 'CONFLICT', message: 'Only in-transit deliveries can report a failed handoff.' }
      }
      const cleanReason = reason.trim() || 'Shelter unavailable'
      const notice = makeNotice(
        'issue_reported',
        `Failed handoff · ${target.shelterName}`,
        `${target.quantity} × ${target.itemTitle} entered return-pending (${cleanReason}).`,
        '/dashboard/coordinator',
      )
      const issueRecord: PlatformIssue = {
        id: `iss-${Date.now()}`,
        category: 'failed_delivery',
        targetName: target.shelterName,
        referenceId: target.id,
        description: cleanReason,
        reportedBy: target.assignedVolunteerName ?? 'Participant',
        createdAt: nowLabel(),
        status: 'open',
      }
      commitState(prev => ({
        ...prev,
        version: prev.version + 1,
        deliveries: prev.deliveries.map(d =>
          d.id === deliveryId
            ? {
                ...d,
                status: 'return_pending',
                issueNote: cleanReason,
                timeline: [
                  ...d.timeline,
                  {
                    id: `dtl-${Date.now()}`,
                    label: `Failed handoff reported (${cleanReason}) · Custody retained for return`,
                    actorOrg: d.assignedVolunteerName ?? 'Volunteer',
                    at: nowLabel(),
                  },
                ],
                updatedAt: 'Return pending',
              }
            : d,
        ),
        requirements: prev.requirements.map(r =>
          r.id === target.needId
            ? {
                ...r,
                inTransit: Math.max(0, r.inTransit - target.quantity),
                version: r.version + 1,
              }
            : r,
        ),
        issues: [issueRecord, ...prev.issues],
        notifications: [notice, ...prev.notifications].slice(0, 30),
      }))
      return { ok: true, data: undefined }
    },
    [state.deliveries, commitState],
  )

  const reportDeliveryDelay = useCallback(
    (deliveryId: string, delayNote: string) => {
      commitState(prev => ({
        ...prev,
        deliveries: prev.deliveries.map(d =>
          d.id === deliveryId ? { ...d, delayNote: delayNote.trim(), updatedAt: 'Delay noted' } : d,
        ),
      }))
    },
    [commitState],
  )

  const cancelVolunteerTrip: PlatformContextValue['cancelVolunteerTrip'] = useCallback(
    (deliveryId, volunteerId) => {
      const target = state.deliveries.find(d => d.id === deliveryId)
      if (!target || target.status !== 'accepted' || target.assignedVolunteerId !== volunteerId) {
        return { ok: false, code: 'CONFLICT', message: 'Only uncollected accepted trips can be released.' }
      }
      const notice = makeNotice(
        'cancelled',
        `Volunteer released trip · ${target.ngoName}`,
        `${target.quantity} × ${target.itemTitle} for ${target.shelterName} is open for pickup again.`,
        '/dashboard/coordinator',
      )
      commitState(prev => ({
        ...prev,
        version: prev.version + 1,
        deliveries: prev.deliveries.map(d =>
          d.id === deliveryId
            ? {
                ...d,
                status: 'pending_assignment',
                assignedVolunteerId: undefined,
                assignedVolunteerName: undefined,
                delayNote: undefined,
                updatedAt: 'Returned to open list',
              }
            : d,
        ),
        notifications: [notice, ...prev.notifications].slice(0, 30),
      }))
      return { ok: true, data: undefined }
    },
    [state.deliveries, commitState],
  )

  const verifyHubReturn: PlatformContextValue['verifyHubReturn'] = useCallback(
    (deliveryId, usable, damaged) => {
      const target = state.deliveries.find(d => d.id === deliveryId)
      if (!target || (target.status !== 'return_pending' && target.status !== 'picked_up')) {
        return { ok: false, code: 'CONFLICT', message: 'Only pending returns or active trips can be checked back in.' }
      }
      const wasInTransit = target.status === 'picked_up'
      commitState(prev => ({
        ...prev,
        version: prev.version + 1,
        deliveries: prev.deliveries.map(d =>
          d.id === deliveryId
            ? {
                ...d,
                status: 'returned',
                actualReceived: usable,
                damagedQuantity: damaged,
                timeline: [
                  ...d.timeline,
                  {
                    id: `dtl-${Date.now()}`,
                    label: `Return verified (${usable} usable restored, ${damaged} damaged)`,
                    actorOrg: target.ngoName,
                    at: nowLabel(),
                  },
                ],
                updatedAt: 'Return verified at hub',
              }
            : d,
        ),
        inventory: prev.inventory.map(item =>
          item.category === target.category
            ? {
                ...item,
                inTransit: Math.max(0, item.inTransit - target.quantity),
                available: item.available + usable,
                damaged: item.damaged + damaged,
              }
            : item,
        ),
        requirements: wasInTransit
          ? prev.requirements.map(r =>
              r.id === target.needId
                ? { ...r, inTransit: Math.max(0, r.inTransit - target.quantity), version: r.version + 1 }
                : r,
            )
          : prev.requirements,
      }))
      return { ok: true, data: undefined }
    },
    [state.deliveries, commitState],
  )

  const rerouteDeliveryToShelter: PlatformContextValue['rerouteDeliveryToShelter'] = useCallback(
    (deliveryId, destinationNeedId) => {
      const target = state.deliveries.find(d => d.id === deliveryId)
      const destReq = state.requirements.find(r => r.id === destinationNeedId && r.status === 'active')
      if (!target || !destReq || destReq.category !== target.category) {
        return { ok: false, code: 'INVALID_INPUT', message: 'Choose an active shelter need in the same category.' }
      }
      if (remainingOpenForRequirement(destReq) < target.quantity) {
        return { ok: false, code: 'CONFLICT', message: 'Destination shelter does not have enough remaining need.' }
      }

      commitState(prev => ({
        ...prev,
        version: prev.version + 1,
        deliveries: prev.deliveries.map(d =>
          d.id === deliveryId
            ? {
                ...d,
                needId: destReq.id,
                shelterId: destReq.shelterId,
                shelterName: destReq.shelterName,
                shelterArea: destReq.area,
                distanceKm: destReq.distanceKm ?? d.distanceKm,
                status: 'picked_up',
                issueNote: `Rerouted to ${destReq.shelterName}`,
                timeline: [
                  ...d.timeline,
                  {
                    id: `dtl-${Date.now()}`,
                    label: `Rerouted ${target.quantity} × ${target.itemTitle} to ${destReq.shelterName}`,
                    actorOrg: target.ngoName,
                    at: nowLabel(),
                  },
                ],
                updatedAt: 'Rerouted just now',
              }
            : d,
        ),
        requirements: prev.requirements.map(r => {
          if (r.id === target.needId && target.status === 'picked_up') {
            return { ...r, inTransit: Math.max(0, r.inTransit - target.quantity), version: r.version + 1 }
          }
          if (r.id === destReq.id) {
            return { ...r, inTransit: r.inTransit + target.quantity, version: r.version + 1 }
          }
          return r
        }),
      }))
      return { ok: true, data: undefined }
    },
    [state.deliveries, state.requirements, commitState],
  )

  const reportPlatformIssue: PlatformContextValue['reportPlatformIssue'] = useCallback(
    input => {
      const issue: PlatformIssue = {
        id: `iss-${Date.now()}`,
        category: input.category,
        targetName: input.targetName,
        referenceId: input.referenceId,
        description: input.description.trim(),
        reportedBy: input.reportedBy,
        createdAt: nowLabel(),
        status: 'open',
      }
      const notice = makeNotice(
        'issue_reported',
        `Issue reported · ${input.targetName}`,
        `${input.category.replace(/_/g, ' ')}: ${issue.description}`,
        '/dashboard/coordinator',
      )
      commitState(prev => ({
        ...prev,
        issues: [issue, ...prev.issues],
        notifications: [notice, ...prev.notifications].slice(0, 30),
      }))
      return issue
    },
    [commitState],
  )

  const resolvePlatformIssue = useCallback(
    (issueId: string) => {
      commitState(prev => ({
        ...prev,
        issues: prev.issues.map(i => (i.id === issueId ? { ...i, status: 'resolved' } : i)),
      }))
    },
    [commitState],
  )

  const resetPlatformDemo = useCallback(() => {
    const fresh = seedPlatformState()
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh))
    } catch {
      // Ignore storage errors.
    }
    setState(fresh)
  }, [])

  const value = useMemo<PlatformContextValue>(
    () => ({
      state,
      cloudConfigured,
      dataMode,
      setDataMode,
      simulateOutage,
      setSimulateOutage,
      liveRequirementsState,
      refreshLiveRequirements,
      publishLiveRequirement,
      myLiveContributions,
      refreshMyLiveContributions,
      submitLiveContribution,
      listIncomingLiveContributions,
      recordLiveContributionIntake,
      listLiveOrgBatches,
      deliverLiveBatch,
      getLiveSlotAvailability,
      updateLiveContribution,
      assignLiveHubStock,
      resolveLiveBatchDispute,
      reviseLiveRequirementDemand,
      rerouteLiveBatch,
      listLiveShelterRequirements,
      recordLiveExternalDonation,
      listLiveExternalDonations,
      issueLiveHandoverCredential,
      inspectLiveHandoverCredential,
      commitLiveVerifiedHandover,
      getLiveContributionTracking,
      explainLiveSupplyMatching,
      commitLiveExplainableAllocation,
      previewLiveMidRouteReplan,
      commitLiveMidRouteReplan,
      datedCachedPublicNeeds,
      getLiveOpsReliabilitySummary,
      cloudDiscovery,
      publicRequirements,
      origin,
      originLookupError,
      originLoadingGps,
      applyManualOrigin,
      selectPresetOrigin,
      requestGpsOrigin,
      clearOrigin,
      unreadNotificationCount,
      markNotificationRead,
      markAllNotificationsRead,
      createCommitment,
      modifyCommitmentQuantity,
      cancelUserCommitment,
      expireCommitment,
      publishRequirement,
      reviseRequirement,
      recordOffPlatformDonation,
      confirmDirectCommitmentReceipt,
      acceptNgoDropOff,
      registerHubStock,
      allocateHubStockToShelter,
      acceptDeliveryOpportunity,
      confirmDeliveryPickup,
      confirmShelterDeliveryReceipt,
      reportDeliveryFailure,
      reportDeliveryDelay,
      cancelVolunteerTrip,
      verifyHubReturn,
      rerouteDeliveryToShelter,
      reportPlatformIssue,
      resolvePlatformIssue,
      resetPlatformDemo,
    }),
    [
      state,
      cloudConfigured,
      dataMode,
      simulateOutage,
      setSimulateOutage,
      liveRequirementsState,
      refreshLiveRequirements,
      publishLiveRequirement,
      myLiveContributions,
      refreshMyLiveContributions,
      submitLiveContribution,
      listIncomingLiveContributions,
      recordLiveContributionIntake,
      listLiveOrgBatches,
      deliverLiveBatch,
      getLiveSlotAvailability,
      updateLiveContribution,
      assignLiveHubStock,
      resolveLiveBatchDispute,
      reviseLiveRequirementDemand,
      rerouteLiveBatch,
      listLiveShelterRequirements,
      recordLiveExternalDonation,
      listLiveExternalDonations,
      issueLiveHandoverCredential,
      inspectLiveHandoverCredential,
      commitLiveVerifiedHandover,
      getLiveContributionTracking,
      explainLiveSupplyMatching,
      commitLiveExplainableAllocation,
      previewLiveMidRouteReplan,
      commitLiveMidRouteReplan,
      datedCachedPublicNeeds,
      getLiveOpsReliabilitySummary,
      cloudDiscovery,
      publicRequirements,
      origin,
      originLookupError,
      originLoadingGps,
      applyManualOrigin,
      selectPresetOrigin,
      requestGpsOrigin,
      clearOrigin,
      unreadNotificationCount,
      markNotificationRead,
      markAllNotificationsRead,
      createCommitment,
      modifyCommitmentQuantity,
      cancelUserCommitment,
      expireCommitment,
      publishRequirement,
      reviseRequirement,
      recordOffPlatformDonation,
      confirmDirectCommitmentReceipt,
      acceptNgoDropOff,
      registerHubStock,
      allocateHubStockToShelter,
      acceptDeliveryOpportunity,
      confirmDeliveryPickup,
      confirmShelterDeliveryReceipt,
      reportDeliveryFailure,
      reportDeliveryDelay,
      cancelVolunteerTrip,
      verifyHubReturn,
      rerouteDeliveryToShelter,
      reportPlatformIssue,
      resolvePlatformIssue,
      resetPlatformDemo,
    ],
  )

  return <PlatformContext.Provider value={value}>{children}</PlatformContext.Provider>
}

export function usePlatform(): PlatformContextValue {
  const ctx = useContext(PlatformContext)
  if (!ctx) throw new Error('usePlatform must be used inside PlatformProvider')
  return ctx
}
