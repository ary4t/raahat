import {
  itemLabel,
  itemShortLabel,
  type Item,
  type Urgency,
} from '@raahat/workflow'

export type OrgRole = 'Coordinator' | 'Volunteer' | 'ShelterManager'

export interface Organization {
  orgId: string
  name: string
  createdAt: string
}

export interface OrgMember {
  memberId: string
  sub: string
  orgId: string
  displayName: string
  role: OrgRole
  assignedLocationIds: string[]
  status: 'active' | 'invited'
  invitedAt: string
}

export interface ShiftLocation {
  locationId: string
  orgId: string
  kind: 'yard' | 'shelter'
  name: string
  exactAddress?: string
  distanceKm?: number
}

export interface ShiftRecord {
  shiftId: string
  orgId: string
  yardLocationId: string
  label: string
  status: 'open' | 'closed'
  openedAt: string
  closedAt?: string
  openedByMemberId: string
  carriedForwardFromShiftId?: string
  physicalCountVerified?: boolean
  physicalDiscrepancies?: Array<{ item: Item; expected: number; counted: number }>
}

export type LotStatus = 'available' | 'reserved' | 'in_transit' | 'return_pending' | 'delivered' | 'damaged' | 'missing'

export interface StockLot {
  lotId: string
  orgId: string
  shiftId: string
  locationId: string
  bundleLabel: string
  item: Item
  quantity: number
  status: LotStatus
  rootLotId: string
  parentLotId?: string
  childLotIds?: string[]
  ownerMemberId?: string
  targetShelterLocationId?: string
  targetRequestId?: string
  damagedByItem?: number
  createdAt: string
}

export interface ShiftRequest {
  requestId: string
  orgId: string
  shiftId: string
  shelterLocationId: string
  item: Item
  requested: number
  received: number
  urgency: Urgency
  createdAt: string
}

export interface ShiftEvent {
  eventId: string
  seq: number
  orgId: string
  shiftId: string
  actorMemberId: string
  actorName: string
  actorRole: OrgRole
  label: string
  lotId?: string
  requestId?: string
  at: string
}

/**
 * Compact operation receipt: stores outcome & entity references instead of cloning
 * the entire ledger blob per write, preventing 400KB DynamoDB item bloat.
 */
export interface CompactOperationReceipt {
  receiptKey: string
  operationId: string
  orgId: string
  actorSub: string
  action: string
  fingerprint: string
  versionAfter: number
  code: string
  message: string
  lotIds?: string[]
  requestId?: string
  at: string
}

export interface ShiftTelemetry {
  failedWrites: number
  stuckReturns: number
  notificationFailures: number
}

export interface ShiftStore {
  version: number
  orgs: Record<string, Organization>
  members: Record<string, OrgMember>
  locations: Record<string, ShiftLocation>
  shifts: Record<string, ShiftRecord>
  lots: Record<string, StockLot>
  requests: Record<string, ShiftRequest>
  damagedByOrgShiftItem: Record<string, Partial<Record<Item, number>>>
  events: ShiftEvent[]
  receipts: Record<string, CompactOperationReceipt>
  telemetry: ShiftTelemetry
}

export function createEmptyShiftStore(): ShiftStore {
  return {
    version: 0,
    orgs: {},
    members: {},
    locations: {},
    shifts: {},
    lots: {},
    requests: {},
    damagedByOrgShiftItem: {},
    events: [],
    receipts: {},
    telemetry: { failedWrites: 0, stuckReturns: 0, notificationFailures: 0 },
  }
}

export function receiptStorageKey(orgId: string, actorSub: string, operationId: string): string {
  return `OP#${orgId}#${actorSub}#${operationId}`
}

function damageKey(orgId: string, shiftId: string): string {
  return `${orgId}::${shiftId}`
}

/**
 * Derives caller membership and organization strictly from authenticated identity `sub`.
 */
export function resolveMember(store: ShiftStore, callerSub: string, orgIdHint?: string): OrgMember | null {
  const candidates = Object.values(store.members).filter(
    m => m.sub === callerSub && (m.status === 'active' || m.status === 'invited'),
  )
  if (orgIdHint) {
    return candidates.find(m => m.orgId === orgIdHint) ?? null
  }
  return candidates[0] ?? null
}

function canAccessLocation(member: OrgMember, locationId: string | undefined): boolean {
  if (!locationId) return true
  if (member.role === 'Coordinator') return true
  return member.assignedLocationIds.includes(locationId)
}

function sanitizeLocationForMember(loc: ShiftLocation, member: OrgMember): ShiftLocation {
  if (canAccessLocation(member, loc.locationId)) return loc
  const { exactAddress: _hidden, ...rest } = loc
  return rest
}

function activeLotsInShift(store: ShiftStore, orgId: string, shiftId: string): StockLot[] {
  return Object.values(store.lots).filter(
    lot => lot.orgId === orgId && lot.shiftId === shiftId && (!lot.childLotIds || lot.childLotIds.length === 0),
  )
}

export function requestFulfillmentCounts(store: ShiftStore, req: ShiftRequest) {
  const leaves = activeLotsInShift(store, req.orgId, req.shiftId).filter(
    lot => lot.targetRequestId === req.requestId && lot.item === req.item,
  )
  const incoming = leaves
    .filter(l => l.status === 'reserved' || l.status === 'in_transit')
    .reduce((sum, l) => sum + l.quantity, 0)
  const needed = Math.max(0, req.requested - req.received - incoming)
  return {
    requestId: req.requestId,
    item: req.item,
    requested: req.requested,
    received: req.received,
    incoming,
    needed,
  }
}

export type ShiftMutationResult =
  | { ok: true; store: ShiftStore; receipt: CompactOperationReceipt }
  | { ok: false; code: 'FORBIDDEN' | 'CONFLICT' | 'INVALID_INPUT' | 'INVALID_TRANSITION'; message: string }

function fail(
  code: 'FORBIDDEN' | 'CONFLICT' | 'INVALID_INPUT' | 'INVALID_TRANSITION',
  message: string,
): ShiftMutationResult {
  return { ok: false, code, message }
}

function commitWithReceipt(
  base: ShiftStore,
  member: OrgMember,
  shiftId: string,
  operationId: string,
  action: string,
  fingerprint: string,
  label: string,
  at: string,
  patch: Partial<ShiftStore>,
  meta?: { lotIds?: string[]; requestId?: string; message?: string },
): ShiftMutationResult {
  const nextVersion = base.version + 1
  const nextSeq = base.events.length + 1
  const event: ShiftEvent = {
    eventId: `evt-${nextSeq}`,
    seq: nextSeq,
    orgId: member.orgId,
    shiftId,
    actorMemberId: member.memberId,
    actorName: member.displayName,
    actorRole: member.role,
    label,
    lotId: meta?.lotIds?.[0],
    requestId: meta?.requestId,
    at,
  }
  const rKey = receiptStorageKey(member.orgId, member.sub, operationId)
  const receipt: CompactOperationReceipt = {
    receiptKey: rKey,
    operationId,
    orgId: member.orgId,
    actorSub: member.sub,
    action,
    fingerprint,
    versionAfter: nextVersion,
    code: 'OK',
    message: meta?.message ?? label,
    ...(meta?.lotIds ? { lotIds: meta.lotIds } : {}),
    ...(meta?.requestId ? { requestId: meta.requestId } : {}),
    at,
  }
  return {
    ok: true,
    receipt,
    store: {
      ...base,
      ...patch,
      version: nextVersion,
      events: [...base.events, event],
      receipts: { ...base.receipts, [rKey]: receipt },
    },
  }
}

export function bootstrapOrganizationShift(
  store: ShiftStore,
  input: {
    orgId: string
    orgName: string
    coordinatorSub: string
    coordinatorName: string
    yardLocationId: string
    yardName: string
    yardAddress?: string
    shiftId: string
    shiftLabel: string
    at: string
  },
): ShiftStore {
  const memberId = `mem-${input.orgId}-${input.coordinatorSub}`
  return {
    ...store,
    version: store.version + 1,
    orgs: {
      ...store.orgs,
      [input.orgId]: { orgId: input.orgId, name: input.orgName, createdAt: input.at },
    },
    members: {
      ...store.members,
      [memberId]: {
        memberId,
        sub: input.coordinatorSub,
        orgId: input.orgId,
        displayName: input.coordinatorName,
        role: 'Coordinator',
        assignedLocationIds: [input.yardLocationId],
        status: 'active',
        invitedAt: input.at,
      },
    },
    locations: {
      ...store.locations,
      [input.yardLocationId]: {
        locationId: input.yardLocationId,
        orgId: input.orgId,
        kind: 'yard',
        name: input.yardName,
        ...(input.yardAddress ? { exactAddress: input.yardAddress } : {}),
      },
    },
    shifts: {
      ...store.shifts,
      [input.shiftId]: {
        shiftId: input.shiftId,
        orgId: input.orgId,
        yardLocationId: input.yardLocationId,
        label: input.shiftLabel,
        status: 'open',
        openedAt: input.at,
        openedByMemberId: memberId,
      },
    },
  }
}

export type ShiftCommand =
  | {
      action: 'inviteMember'
      operationId: string
      expectedVersion: number
      shiftId: string
      sub: string
      displayName: string
      role: OrgRole
      assignedLocationIds: string[]
    }
  | {
      action: 'addLocation'
      operationId: string
      expectedVersion: number
      shiftId: string
      locationId: string
      kind: 'yard' | 'shelter'
      name: string
      exactAddress?: string
      distanceKm?: number
    }
  | {
      action: 'registerLot'
      operationId: string
      expectedVersion: number
      shiftId: string
      lotId: string
      locationId: string
      bundleLabel: string
      item: Item
      quantity: number
    }
  | {
      action: 'openItemRequest'
      operationId: string
      expectedVersion: number
      shiftId: string
      requestId: string
      shelterLocationId: string
      item: Item
      requested: number
      urgency?: Urgency
    }
  | {
      action: 'claimLot'
      operationId: string
      expectedVersion: number
      shiftId: string
      lotId: string
      requestId: string
    }
  | {
      action: 'pickupLot'
      operationId: string
      expectedVersion: number
      shiftId: string
      lotId: string
    }
  | {
      action: 'splitLot'
      operationId: string
      expectedVersion: number
      shiftId: string
      lotId: string
      transferQuantity: number
      targetRequestId: string
    }
  | {
      action: 'deliverLot'
      operationId: string
      expectedVersion: number
      shiftId: string
      lotId: string
      usableQuantity: number
      damagedQuantity?: number
    }
  | {
      action: 'closeShift'
      operationId: string
      expectedVersion: number
      shiftId: string
      nextShiftId: string
      nextShiftLabel: string
      physicalCountsByItem: Partial<Record<Item, number>>
    }

export function applyShiftCommand(
  store: ShiftStore,
  callerSub: string,
  command: ShiftCommand,
  at: string,
  orgIdHint?: string,
): ShiftMutationResult {
  const member = resolveMember(store, callerSub, orgIdHint)
  if (!member) return fail('FORBIDDEN', 'No active organization membership for caller.')

  const shift = store.shifts[command.shiftId]
  if (!shift || shift.orgId !== member.orgId) {
    return fail('FORBIDDEN', 'Shift belongs to another organization or does not exist.')
  }

  const fingerprint = JSON.stringify({ ...command, operationId: undefined, expectedVersion: undefined })
  const rKey = receiptStorageKey(member.orgId, callerSub, command.operationId)
  const existingReceipt = store.receipts[rKey]
  if (existingReceipt) {
    if (existingReceipt.fingerprint !== fingerprint) {
      return fail('INVALID_INPUT', 'Reuse a fresh operationId for a different shift action.')
    }
    return { ok: true, store, receipt: existingReceipt }
  }

  if (store.version !== command.expectedVersion) {
    return fail('CONFLICT', 'Shift ledger updated concurrently; refresh before retrying.')
  }

  if (shift.status !== 'open') {
    return fail('INVALID_TRANSITION', 'Prior shift is closed and preserved read-only for review.')
  }

  switch (command.action) {
    case 'inviteMember': {
      if (member.role !== 'Coordinator') return fail('FORBIDDEN', 'Only organization coordinators can invite members.')
      if (!command.displayName.trim() || !command.sub.trim()) return fail('INVALID_INPUT', 'Enter member name and identity.')
      const memberId = `mem-${member.orgId}-${command.sub}`
      const created: OrgMember = {
        memberId,
        sub: command.sub.trim(),
        orgId: member.orgId,
        displayName: command.displayName.trim(),
        role: command.role,
        assignedLocationIds: command.assignedLocationIds.filter(id => store.locations[id]?.orgId === member.orgId),
        status: 'active',
        invitedAt: at,
      }
      return commitWithReceipt(
        store,
        member,
        shift.shiftId,
        command.operationId,
        command.action,
        fingerprint,
        `Member added: ${created.displayName} (${created.role})`,
        at,
        { members: { ...store.members, [memberId]: created } },
      )
    }

    case 'addLocation': {
      if (member.role !== 'Coordinator') return fail('FORBIDDEN', 'Only coordinators can register org hubs or shelters.')
      if (!command.name.trim()) return fail('INVALID_INPUT', 'Enter a location name.')
      if (store.locations[command.locationId]) return fail('CONFLICT', 'Location ID already exists.')
      const loc: ShiftLocation = {
        locationId: command.locationId,
        orgId: member.orgId,
        kind: command.kind,
        name: command.name.trim(),
        ...(command.exactAddress ? { exactAddress: command.exactAddress.trim() } : {}),
        ...(command.distanceKm !== undefined ? { distanceKm: command.distanceKm } : {}),
      }
      return commitWithReceipt(
        store,
        member,
        shift.shiftId,
        command.operationId,
        command.action,
        fingerprint,
        `${command.kind === 'yard' ? 'Yard' : 'Shelter'} added: ${loc.name}`,
        at,
        { locations: { ...store.locations, [loc.locationId]: loc } },
      )
    }

    case 'registerLot': {
      if (member.role !== 'Coordinator') return fail('FORBIDDEN', 'Only coordinators can register stock lots.')
      const loc = store.locations[command.locationId]
      if (!loc || loc.orgId !== member.orgId || loc.kind !== 'yard') {
        return fail('INVALID_INPUT', 'Choose a collection yard within your organization.')
      }
      if (!canAccessLocation(member, loc.locationId)) {
        return fail('FORBIDDEN', 'Caller is not assigned to this hub.')
      }
      if (store.lots[command.lotId]) return fail('CONFLICT', 'Stock lot ID already exists.')
      if (!Number.isSafeInteger(command.quantity) || command.quantity < 1) {
        return fail('INVALID_INPUT', 'Lot quantity must be a positive whole number.')
      }
      const lot: StockLot = {
        lotId: command.lotId,
        orgId: member.orgId,
        shiftId: shift.shiftId,
        locationId: loc.locationId,
        bundleLabel: command.bundleLabel.trim(),
        item: command.item,
        quantity: command.quantity,
        status: 'available',
        rootLotId: command.lotId,
        createdAt: at,
      }
      return commitWithReceipt(
        store,
        member,
        shift.shiftId,
        command.operationId,
        command.action,
        fingerprint,
        `Registered lot ${lot.lotId} (${lot.bundleLabel}): ${lot.quantity} ${itemShortLabel(lot.item)}`,
        at,
        { lots: { ...store.lots, [lot.lotId]: lot } },
        { lotIds: [lot.lotId] },
      )
    }

    case 'openItemRequest': {
      if (member.role !== 'ShelterManager' && member.role !== 'Coordinator') {
        return fail('FORBIDDEN', 'Only assigned shelter managers or coordinators can open requests.')
      }
      const shelter = store.locations[command.shelterLocationId]
      if (!shelter || shelter.orgId !== member.orgId || shelter.kind !== 'shelter') {
        return fail('INVALID_INPUT', 'Choose a shelter within your organization.')
      }
      if (!canAccessLocation(member, shelter.locationId)) {
        return fail('FORBIDDEN', 'Shelter manager is not assigned to this shelter.')
      }
      if (store.requests[command.requestId]) return fail('CONFLICT', 'Request ID already exists.')
      if (!Number.isSafeInteger(command.requested) || command.requested < 1) {
        return fail('INVALID_INPUT', 'Requested quantity must be positive.')
      }
      const req: ShiftRequest = {
        requestId: command.requestId,
        orgId: member.orgId,
        shiftId: shift.shiftId,
        shelterLocationId: shelter.locationId,
        item: command.item,
        requested: command.requested,
        received: 0,
        urgency: command.urgency ?? 'NORMAL',
        createdAt: at,
      }
      return commitWithReceipt(
        store,
        member,
        shift.shiftId,
        command.operationId,
        command.action,
        fingerprint,
        `Opened request ${req.requestId} at ${shelter.name}: ${req.requested} ${itemShortLabel(req.item)}`,
        at,
        { requests: { ...store.requests, [req.requestId]: req } },
        { requestId: req.requestId },
      )
    }

    case 'claimLot': {
      if (member.role !== 'Volunteer') return fail('FORBIDDEN', 'Only volunteers can claim lots.')
      const lot = store.lots[command.lotId]
      const req = store.requests[command.requestId]
      if (!lot || lot.orgId !== member.orgId || lot.shiftId !== shift.shiftId || lot.childLotIds?.length || lot.status !== 'available') {
        return fail('INVALID_TRANSITION', 'Select an available lot in the active shift.')
      }
      if (!req || req.orgId !== member.orgId || req.shiftId !== shift.shiftId) {
        return fail('INVALID_INPUT', 'Target request belongs to another shift or organization.')
      }
      if (lot.item !== req.item) {
        return fail('INVALID_TRANSITION', `Item mismatch: lot holds ${itemLabel(lot.item)} while request asks for ${itemLabel(req.item)}.`)
      }
      const counts = requestFulfillmentCounts(store, req)
      if (lot.quantity > counts.needed) {
        return fail('INVALID_TRANSITION', `Lot quantity (${lot.quantity}) exceeds remaining request need (${counts.needed}).`)
      }
      return commitWithReceipt(
        store,
        member,
        shift.shiftId,
        command.operationId,
        command.action,
        fingerprint,
        `Volunteer ${member.displayName} claimed ${lot.lotId} for ${req.requestId}`,
        at,
        {
          lots: {
            ...store.lots,
            [lot.lotId]: {
              ...lot,
              status: 'reserved',
              ownerMemberId: member.memberId,
              targetShelterLocationId: req.shelterLocationId,
              targetRequestId: req.requestId,
            },
          },
        },
        { lotIds: [lot.lotId], requestId: req.requestId },
      )
    }

    case 'pickupLot': {
      const lot = store.lots[command.lotId]
      if (!lot || lot.orgId !== member.orgId || lot.shiftId !== shift.shiftId || lot.status !== 'reserved') {
        return fail('INVALID_TRANSITION', 'Lot must be reserved before pickup.')
      }
      if (lot.ownerMemberId !== member.memberId) {
        return fail('FORBIDDEN', 'Only the assigned volunteer can pick up this lot.')
      }
      return commitWithReceipt(
        store,
        member,
        shift.shiftId,
        command.operationId,
        command.action,
        fingerprint,
        `Picked up ${lot.lotId} (${lot.quantity} ${itemShortLabel(lot.item)})`,
        at,
        { lots: { ...store.lots, [lot.lotId]: { ...lot, status: 'in_transit' } } },
        { lotIds: [lot.lotId], requestId: lot.targetRequestId },
      )
    }

    case 'splitLot': {
      const parent = store.lots[command.lotId]
      const destReq = store.requests[command.targetRequestId]
      if (!parent || parent.orgId !== member.orgId || parent.shiftId !== shift.shiftId || parent.status !== 'in_transit' || parent.childLotIds?.length) {
        return fail('INVALID_TRANSITION', 'Only unsplit in-transit lots can be split.')
      }
      if (parent.ownerMemberId !== member.memberId) return fail('FORBIDDEN', 'Only the assigned driver can split this lot.')
      if (!destReq || destReq.orgId !== member.orgId || destReq.shiftId !== shift.shiftId || destReq.item !== parent.item) {
        return fail('INVALID_INPUT', 'Choose a compatible request in the same organization and shift.')
      }
      const qty = command.transferQuantity
      if (!Number.isSafeInteger(qty) || qty < 1 || qty >= parent.quantity) {
        return fail('INVALID_INPUT', `Split transfer must be between 1 and ${parent.quantity - 1}.`)
      }
      if (qty > requestFulfillmentCounts(store, destReq).needed) {
        return fail('INVALID_TRANSITION', 'Transfer exceeds destination remaining need.')
      }
      const keepId = `${parent.lotId}-S1`
      const splitId = `${parent.lotId}-S2`
      const childKeep: StockLot = {
        ...parent,
        lotId: keepId,
        parentLotId: parent.lotId,
        rootLotId: parent.rootLotId,
        quantity: parent.quantity - qty,
      }
      const childSplit: StockLot = {
        ...parent,
        lotId: splitId,
        parentLotId: parent.lotId,
        rootLotId: parent.rootLotId,
        quantity: qty,
        targetShelterLocationId: destReq.shelterLocationId,
        targetRequestId: destReq.requestId,
      }
      return commitWithReceipt(
        store,
        member,
        shift.shiftId,
        command.operationId,
        command.action,
        fingerprint,
        `Split lot ${parent.lotId} (root ${parent.rootLotId}) -> ${keepId} (${childKeep.quantity}) + ${splitId} (${childSplit.quantity})`,
        at,
        {
          lots: {
            ...store.lots,
            [parent.lotId]: { ...parent, childLotIds: [keepId, splitId] },
            [keepId]: childKeep,
            [splitId]: childSplit,
          },
        },
        { lotIds: [keepId, splitId], requestId: destReq.requestId },
      )
    }

    case 'deliverLot': {
      const lot = store.lots[command.lotId]
      if (!lot || lot.orgId !== member.orgId || lot.shiftId !== shift.shiftId || lot.status !== 'in_transit' || lot.childLotIds?.length) {
        return fail('INVALID_TRANSITION', 'Only active in-transit leaf lots can be received.')
      }
      if (!canAccessLocation(member, lot.targetShelterLocationId)) {
        return fail('FORBIDDEN', 'Caller is not assigned to this shelter.')
      }
      if (member.role !== 'ShelterManager' && member.role !== 'Coordinator') {
        return fail('FORBIDDEN', 'Only assigned shelter staff or coordinator can confirm receipt.')
      }
      const damaged = command.damagedQuantity ?? 0
      const usable = command.usableQuantity
      if (!Number.isSafeInteger(usable) || usable < 0 || !Number.isSafeInteger(damaged) || damaged < 0 || usable + damaged !== lot.quantity) {
        return fail('INVALID_INPUT', `Usable + damaged must equal lot quantity (${lot.quantity}).`)
      }
      const req = lot.targetRequestId ? store.requests[lot.targetRequestId] : undefined
      const dKey = damageKey(member.orgId, shift.shiftId)
      const currentShiftDamage = store.damagedByOrgShiftItem[dKey] ?? {}
      const nextShiftDamage = {
        ...currentShiftDamage,
        [lot.item]: (currentShiftDamage[lot.item] ?? 0) + damaged,
      }
      const updatedLot: StockLot = {
        ...lot,
        quantity: usable,
        status: usable > 0 ? 'delivered' : 'damaged',
        damagedByItem: damaged,
      }
      return commitWithReceipt(
        store,
        member,
        shift.shiftId,
        command.operationId,
        command.action,
        fingerprint,
        `Delivered ${lot.lotId}: ${usable} usable ${itemShortLabel(lot.item)}${damaged > 0 ? `, ${damaged} damaged` : ''}`,
        at,
        {
          lots: { ...store.lots, [lot.lotId]: updatedLot },
          requests: req
            ? { ...store.requests, [req.requestId]: { ...req, received: req.received + usable } }
            : store.requests,
          damagedByOrgShiftItem: { ...store.damagedByOrgShiftItem, [dKey]: nextShiftDamage },
        },
        { lotIds: [lot.lotId], requestId: req?.requestId },
      )
    }

    case 'closeShift': {
      if (member.role !== 'Coordinator') return fail('FORBIDDEN', 'Only coordinators can close a shift and hand over.')
      if (store.shifts[command.nextShiftId]) return fail('CONFLICT', 'Next shift ID already exists.')

      const currentLeaves = activeLotsInShift(store, member.orgId, shift.shiftId)
      const heldStatuses: LotStatus[] = ['available', 'reserved', 'in_transit', 'return_pending']
      const expectedByItem: Partial<Record<Item, number>> = {}
      for (const lot of currentLeaves) {
        if (heldStatuses.includes(lot.status)) {
          expectedByItem[lot.item] = (expectedByItem[lot.item] ?? 0) + lot.quantity
        }
      }
      const discrepancies: Array<{ item: Item; expected: number; counted: number }> = []
      const itemsChecked = new Set<Item>([
        ...(Object.keys(expectedByItem) as Item[]),
        ...(Object.keys(command.physicalCountsByItem) as Item[]),
      ])
      for (const item of itemsChecked) {
        const expected = expectedByItem[item] ?? 0
        const counted = command.physicalCountsByItem[item] ?? expected
        if (expected !== counted) discrepancies.push({ item, expected, counted })
      }

      const nextShift: ShiftRecord = {
        shiftId: command.nextShiftId,
        orgId: member.orgId,
        yardLocationId: shift.yardLocationId,
        label: command.nextShiftLabel.trim(),
        status: 'open',
        openedAt: at,
        openedByMemberId: member.memberId,
        carriedForwardFromShiftId: shift.shiftId,
      }

      // Carry unresolved lots & unmet request portions cleanly into the next shift without yesterday's receipts!
      const nextRequests: Record<string, ShiftRequest> = { ...store.requests }
      const requestRemap = new Map<string, string>()
      for (const req of Object.values(store.requests)) {
        if (req.orgId !== member.orgId || req.shiftId !== shift.shiftId) continue
        const unmetWithoutReceipts = Math.max(0, req.requested - req.received)
        if (unmetWithoutReceipts > 0) {
          const carriedReqId = `${req.requestId}-${command.nextShiftId}`
          requestRemap.set(req.requestId, carriedReqId)
          nextRequests[carriedReqId] = {
            requestId: carriedReqId,
            orgId: req.orgId,
            shiftId: nextShift.shiftId,
            shelterLocationId: req.shelterLocationId,
            item: req.item,
            requested: unmetWithoutReceipts,
            received: 0,
            urgency: req.urgency,
            createdAt: at,
          }
        }
      }

      const nextLots: Record<string, StockLot> = { ...store.lots }
      for (const lot of currentLeaves) {
        if (!heldStatuses.includes(lot.status)) continue
        const carriedLotId = `${lot.lotId}-${command.nextShiftId}`
        nextLots[carriedLotId] = {
          ...lot,
          lotId: carriedLotId,
          shiftId: nextShift.shiftId,
          parentLotId: lot.lotId,
          rootLotId: lot.rootLotId,
          ownerMemberId: lot.ownerMemberId ?? member.memberId,
          targetRequestId: lot.targetRequestId ? (requestRemap.get(lot.targetRequestId) ?? undefined) : undefined,
          createdAt: at,
        }
      }

      return commitWithReceipt(
        store,
        member,
        shift.shiftId,
        command.operationId,
        command.action,
        fingerprint,
        `Closed shift ${shift.label} -> opened ${nextShift.label}`,
        at,
        {
          shifts: {
            ...store.shifts,
            [shift.shiftId]: {
              ...shift,
              status: 'closed',
              closedAt: at,
              physicalCountVerified: discrepancies.length === 0,
              physicalDiscrepancies: discrepancies,
            },
            [nextShift.shiftId]: nextShift,
          },
          requests: nextRequests,
          lots: nextLots,
        },
      )
    }
  }
}

export function readShiftEventsPage(
  store: ShiftStore,
  callerSub: string,
  options: { orgIdHint?: string; shiftId?: string; cursor?: number; limit?: number } = {},
): { ok: true; events: ShiftEvent[]; nextCursor: number | null; totalCount: number } | { ok: false; code: 'FORBIDDEN'; message: string } {
  const member = resolveMember(store, callerSub, options.orgIdHint)
  if (!member) return { ok: false, code: 'FORBIDDEN', message: 'Organization membership required.' }
  const scoped = store.events.filter(
    evt => evt.orgId === member.orgId && (!options.shiftId || evt.shiftId === options.shiftId),
  )
  const start = Math.max(0, options.cursor ?? 0)
  const pageSize = Math.min(100, Math.max(1, options.limit ?? 25))
  const events = scoped.slice(start, start + pageSize)
  const nextCursor = start + events.length < scoped.length ? start + events.length : null
  return { ok: true, events, nextCursor, totalCount: scoped.length }
}

export function readShiftWorkspace(store: ShiftStore, callerSub: string, orgIdHint?: string) {
  const member = resolveMember(store, callerSub, orgIdHint)
  if (!member) return null
  const org = store.orgs[member.orgId]
  const shifts = Object.values(store.shifts).filter(s => s.orgId === member.orgId)
  const locations = Object.values(store.locations)
    .filter(l => l.orgId === member.orgId)
    .map(l => sanitizeLocationForMember(l, member))
  const lots = Object.values(store.lots).filter(l => l.orgId === member.orgId)
  const requests = Object.values(store.requests)
    .filter(r => r.orgId === member.orgId)
    .map(r => requestFulfillmentCounts(store, r))
  return { org, member, shifts, locations, lots, requests, telemetry: store.telemetry }
}

export function exportShiftHandover(
  store: ShiftStore,
  callerSub: string,
  shiftId: string,
  orgIdHint?: string,
) {
  const member = resolveMember(store, callerSub, orgIdHint)
  const shift = store.shifts[shiftId]
  if (!member || !shift || shift.orgId !== member.orgId) {
    return { ok: false as const, code: 'FORBIDDEN' as const, message: 'Cannot export another organization’s shift.' }
  }
  const leaves = activeLotsInShift(store, member.orgId, shiftId)
  const shiftRequests = Object.values(store.requests)
    .filter(r => r.orgId === member.orgId && r.shiftId === shiftId)
    .map(r => requestFulfillmentCounts(store, r))
  const damageByItem = store.damagedByOrgShiftItem[damageKey(member.orgId, shiftId)] ?? {}
  const rows = leaves.map(lot => {
    const ownerName = lot.ownerMemberId ? (store.members[lot.ownerMemberId]?.displayName ?? 'Assigned') : 'Yard pool'
    return {
      lotId: lot.lotId,
      rootLotId: lot.rootLotId,
      bundleLabel: lot.bundleLabel,
      item: lot.item,
      quantity: lot.quantity,
      status: lot.status,
      owner: ownerName,
    }
  })
  const csvHeader = 'lotId,rootLotId,bundleLabel,item,quantity,status,owner'
  const csvLines = rows.map(r => `${r.lotId},${r.rootLotId},"${r.bundleLabel}",${r.item},${r.quantity},${r.status},"${r.owner}"`)
  const csv = [csvHeader, ...csvLines].join('\n')
  const json = JSON.stringify({
    orgId: member.orgId,
    shift,
    lots: rows,
    requests: shiftRequests,
    damageByItem,
    telemetry: store.telemetry,
  }, null, 2)
  return {
    ok: true as const,
    summary: `Shift ${shift.label}: ${rows.length} active lots · ${shiftRequests.length} item requests`,
    csv,
    json,
    rows,
    requests: shiftRequests,
    damageByItem,
  }
}

export function restoreShiftStoreFromBackup(
  backupJson: string,
): {
  ok: true
  store: ShiftStore
  totalUnitsByOrgShiftItem: Record<string, Partial<Record<Item, number>>>
} | { ok: false; message: string } {
  try {
    const parsed = JSON.parse(backupJson) as Partial<ShiftStore> | null
    if (!parsed || typeof parsed.version !== 'number' || !parsed.orgs || !parsed.shifts || !parsed.lots) {
      return { ok: false, message: 'Invalid backup snapshot payload.' }
    }
    const restored = parsed as ShiftStore
    const totalUnitsByOrgShiftItem: Record<string, Partial<Record<Item, number>>> = {}
    for (const lot of Object.values(restored.lots)) {
      if (lot.childLotIds?.length) continue
      const key = `${lot.orgId}::${lot.shiftId}`
      const bucket = (totalUnitsByOrgShiftItem[key] ??= {})
      bucket[lot.item] = (bucket[lot.item] ?? 0) + lot.quantity + (lot.damagedByItem ?? 0)
    }
    return { ok: true, store: restored, totalUnitsByOrgShiftItem }
  } catch {
    return { ok: false, message: 'Corrupt backup JSON.' }
  }
}
