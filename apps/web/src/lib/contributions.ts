import type { ShelterRequirement } from './public-data.ts'

export type ContributionMethod = 'direct' | 'ngo'
export type ItemCondition = 'new_sealed' | 'gently_used_clean'
export type CommitmentStatus = 'promised' | 'received' | 'cancelled'

export interface DonationCommitment {
  id: string
  referenceNumber: string
  userId: string
  needId: string
  shelterId: string
  shelterName: string
  isGeneralNgoDonation?: boolean
  itemTitle: string
  category: string
  quantity: number
  condition: ItemCondition
  method: ContributionMethod
  destinationId: string
  destinationName: string
  destinationArea: string
  directions: string
  slotDate: string
  slotTime: string
  status: CommitmentStatus
  createdAt: string
  updatedAt: string
}

const COMMITMENTS_KEY = 'raahat-commitments-v1'
const DRAFT_KEY = 'raahat-donation-draft-v1'

export interface DonationDraft {
  shelterId: string
  needId: string
  mode: 'supplies' | 'delivery' | null
  generalNgoDonation?: boolean
  step: 1 | 2 | 3 | 4
  quantity: number
  condition: ItemCondition
  method: ContributionMethod
  ngoId: string
  slotDate: string
  slotTime: string
}

export function loadCommitments(): DonationCommitment[] {
  try {
    const raw = localStorage.getItem(COMMITMENTS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? (parsed as DonationCommitment[]) : []
  } catch {
    return []
  }
}

export function saveCommitments(list: DonationCommitment[]) {
  try {
    localStorage.setItem(COMMITMENTS_KEY, JSON.stringify(list))
  } catch {
    // Ignore storage errors.
  }
}

export function addCommitment(
  input: Omit<DonationCommitment, 'id' | 'referenceNumber' | 'status' | 'createdAt' | 'updatedAt'>,
): DonationCommitment {
  const now = new Date().toISOString()
  const randomDigits = Math.floor(100000 + Math.random() * 900000)
  const created: DonationCommitment = {
    ...input,
    id: crypto.randomUUID ? crypto.randomUUID() : `cmt-${Date.now()}`,
    referenceNumber: `RHT-${randomDigits}`,
    status: 'promised',
    createdAt: now,
    updatedAt: now,
  }
  const existing = loadCommitments()
  saveCommitments([created, ...existing])
  return created
}

export function updateCommitment(
  id: string,
  userId: string,
  patch: Partial<Pick<DonationCommitment, 'quantity' | 'slotDate' | 'slotTime'>>,
): DonationCommitment[] {
  const next = loadCommitments().map(item => {
    if (item.id !== id || item.userId !== userId || item.status !== 'promised') return item
    return {
      ...item,
      ...patch,
      updatedAt: new Date().toISOString(),
    }
  })
  saveCommitments(next)
  return next
}

export function cancelCommitment(id: string, userId: string): DonationCommitment[] {
  const next = loadCommitments().map(item => {
    if (item.id !== id || item.userId !== userId || item.status !== 'promised') return item
    return {
      ...item,
      status: 'cancelled' as const,
      updatedAt: new Date().toISOString(),
    }
  })
  saveCommitments(next)
  return next
}

export function getPromisedDeltaForNeed(needId: string, commitments: DonationCommitment[]): number {
  return commitments
    .filter(c => c.needId === needId && c.status === 'promised')
    .reduce((sum, c) => sum + c.quantity, 0)
}

export function getEffectiveNeedCounts(need: ShelterRequirement, commitments: DonationCommitment[]) {
  const promisedExtra = getPromisedDeltaForNeed(need.id, commitments)
  const confirmed = need.received
  const promised = Math.min(Math.max(0, need.requested - confirmed), need.promised + promisedExtra)
  const remaining = Math.max(0, need.requested - confirmed - promised)
  return {
    requested: need.requested,
    confirmed,
    promised,
    remaining,
  }
}

export function saveDonationDraft(draft: DonationDraft) {
  try {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft))
  } catch {
    // Ignore storage errors.
  }
}

export function loadDonationDraft(): DonationDraft | null {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY)
    if (!raw) return null
    return JSON.parse(raw) as DonationDraft
  } catch {
    return null
  }
}

export function clearDonationDraft() {
  try {
    sessionStorage.removeItem(DRAFT_KEY)
  } catch {
    // Ignore storage errors.
  }
}
