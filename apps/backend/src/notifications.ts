import type { Identity } from './dispatch-ledger.ts'
import { resolveEffectiveMembership, type SafeMembershipSummary } from './memberships.ts'
import type {
  ExpiryQueueEntry,
  StoredContribution,
  StoredInventoryBatch,
} from './contributions.ts'
import type { StoredApprovedRequirement } from './unified-requirements.ts'

export type PrivateNotificationKind =
  | 'contribution_confirmed'
  | 'upcoming_dropoff'
  | 'intake_received'
  | 'delivery_assigned'
  | 'in_transit'
  | 'receipt_confirmed'
  | 'contribution_cancelled'
  | 'overdue_task'
  | 'issue_reported'

export type PrivateNotificationCategory = 'donations' | 'deliveries' | 'action_required'

export interface StoredPrivateNotification {
  pk: string
  gsi1pk: string
  gsi1sk: string
  id: string
  eventId: string
  recipientSub: string
  kind: PrivateNotificationKind
  category: PrivateNotificationCategory
  referenceNumber: string
  title: string
  body: string
  createdAtIso: string
  read: boolean
  readAtIso?: string
  destinationPath: string
  version: number
}

export interface SafePrivateNotification {
  id: string
  eventId: string
  recipientSub: string
  kind: PrivateNotificationKind
  category: PrivateNotificationCategory
  referenceNumber: string
  title: string
  body: string
  createdAtIso: string
  read: boolean
  readAtIso?: string
  destinationPath: string
  version: number
}

const ALLOWED_DEST_PREFIXES = ['/dashboard', '/donate', '/explore', '/ngos', '/shelters', '/how-it-works']

export function notificationPk(recipientSub: string, eventId: string): string {
  return `NTF#${recipientSub}#${eventId}`
}

export function notificationUserGsiPk(recipientSub: string): string {
  return `NTF_USER#${recipientSub}`
}

export function shelterInboxSub(shelterId: string): string {
  return `ORG_SHELTER#${shelterId}`
}

export function hubInboxSub(orgId: string): string {
  return `ORG_HUB#${orgId}`
}

export function sanitizeDestinationPath(path?: string | null): string {
  const trimmed = (path ?? '').trim()
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return '/dashboard'
  if (ALLOWED_DEST_PREFIXES.some(prefix => trimmed === prefix || trimmed.startsWith(`${prefix}/`) || trimmed.startsWith(`${prefix}?`))) {
    return trimmed
  }
  return '/dashboard'
}

export function categoryForNotificationKind(kind: PrivateNotificationKind): PrivateNotificationCategory {
  switch (kind) {
    case 'overdue_task':
    case 'issue_reported':
      return 'action_required'
    case 'delivery_assigned':
    case 'in_transit':
    case 'upcoming_dropoff':
      return 'deliveries'
    default:
      return 'donations'
  }
}

export function resolveNotificationRecipientKeys(
  caller: Identity | null,
  membership: SafeMembershipSummary | null,
): string[] {
  if (!caller?.sub) return []
  const effective = resolveEffectiveMembership(caller, undefined)
  const activeMembership =
    membership && membership.status !== 'none'
      ? membership
      : effective
  const keys = new Set<string>([caller.sub])

  if (
    activeMembership &&
    activeMembership.status === 'approved' &&
    activeMembership.role === 'shelter'
  ) {
    for (const shelterId of activeMembership.approvedShelterIds) {
      if (shelterId) keys.add(shelterInboxSub(shelterId))
    }
  }

  if (
    (activeMembership && activeMembership.status === 'approved' && activeMembership.role === 'coordinator') ||
    caller.groups.includes('Coordinator')
  ) {
    if (activeMembership?.orgId) {
      keys.add(hubInboxSub(activeMembership.orgId))
      if (activeMembership.orgId === 'org-saanjh') {
        keys.add(hubInboxSub('ngo-saanjh'))
      }
    }
    if (caller.groups.includes('Coordinator')) {
      keys.add(hubInboxSub('ngo-saanjh'))
      keys.add(hubInboxSub('ngo-asha-kiran'))
      keys.add(hubInboxSub('ngo-hamdard'))
    }
  }

  return Array.from(keys)
}

export function canAccessNotification(
  caller: Identity | null,
  membership: SafeMembershipSummary | null,
  record: Pick<StoredPrivateNotification, 'recipientSub'>,
): boolean {
  if (!caller?.sub) return false
  if (record.recipientSub === caller.sub) return true
  const allowedKeys = resolveNotificationRecipientKeys(caller, membership)
  return allowedKeys.includes(record.recipientSub)
}

export function toSafePrivateNotification(
  item: Partial<StoredPrivateNotification> | undefined | null,
): SafePrivateNotification | null {
  if (
    !item ||
    !item.id ||
    !item.eventId ||
    !item.recipientSub ||
    !item.kind ||
    !item.title ||
    !item.body ||
    !item.createdAtIso
  ) {
    return null
  }
  return {
    id: item.id,
    eventId: item.eventId,
    recipientSub: item.recipientSub,
    kind: item.kind,
    category: item.category ?? categoryForNotificationKind(item.kind),
    referenceNumber: item.referenceNumber ?? '',
    title: item.title,
    body: item.body,
    createdAtIso: item.createdAtIso,
    read: Boolean(item.read),
    ...(item.readAtIso ? { readAtIso: item.readAtIso } : {}),
    destinationPath: sanitizeDestinationPath(item.destinationPath),
    version: item.version ?? 1,
  }
}

export function buildDeterministicNotificationRecord(params: {
  recipientSub: string
  eventId: string
  kind: PrivateNotificationKind
  referenceNumber: string
  title: string
  body: string
  createdAtIso: string
  destinationPath: string
}): StoredPrivateNotification {
  const recipientSub = params.recipientSub.trim()
  const eventId = params.eventId.trim()
  const id = notificationPk(recipientSub, eventId)
  return {
    pk: id,
    gsi1pk: notificationUserGsiPk(recipientSub),
    gsi1sk: `${params.createdAtIso}#${eventId}`,
    id,
    eventId,
    recipientSub,
    kind: params.kind,
    category: categoryForNotificationKind(params.kind),
    referenceNumber: params.referenceNumber,
    title: params.title,
    body: params.body,
    createdAtIso: params.createdAtIso,
    read: false,
    destinationPath: sanitizeDestinationPath(params.destinationPath),
    version: 1,
  }
}

function resolveShelterTargetSub(
  shelterId: string,
  req?: Pick<StoredApprovedRequirement, 'createdBySub'> | null,
): string {
  const creator = req?.createdBySub?.trim()
  if (creator && creator !== 'seed-system') {
    return creator
  }
  return shelterInboxSub(shelterId)
}

export function buildContributionSubmittedNotifications(
  cmt: StoredContribution,
  req: StoredApprovedRequirement | undefined | null,
  nowIso: string,
): StoredPrivateNotification[] {
  const items: StoredPrivateNotification[] = []
  items.push(
    buildDeterministicNotificationRecord({
      recipientSub: cmt.donorSub,
      eventId: `cmt-confirmed:${cmt.id}`,
      kind: 'contribution_confirmed',
      referenceNumber: cmt.referenceNumber,
      title: `Contribution confirmed · ${cmt.referenceNumber}`,
      body: `${cmt.promisedQuantity} × ${cmt.itemTitle} reserved for ${cmt.intendedDestinationName} (${cmt.slotDate}, ${cmt.slotTime}).`,
      createdAtIso: nowIso,
      destinationPath: '/dashboard/volunteer',
    }),
  )

  if (cmt.method === 'direct') {
    items.push(
      buildDeterministicNotificationRecord({
        recipientSub: resolveShelterTargetSub(cmt.shelterId, req),
        eventId: `shelter-incoming:${cmt.id}`,
        kind: 'upcoming_dropoff',
        referenceNumber: cmt.referenceNumber,
        title: `Incoming direct drop-off · ${cmt.referenceNumber}`,
        body: `${cmt.promisedQuantity} × ${cmt.itemTitle} scheduled for ${cmt.slotDate} (${cmt.slotTime}). Confirm receipt on arrival.`,
        createdAtIso: nowIso,
        destinationPath: '/dashboard/shelter',
      }),
    )
  } else {
    items.push(
      buildDeterministicNotificationRecord({
        recipientSub: hubInboxSub(cmt.intendedDestinationId),
        eventId: `hub-dropoff:${cmt.id}`,
        kind: 'upcoming_dropoff',
        referenceNumber: cmt.referenceNumber,
        title: `Scheduled NGO drop-off · ${cmt.referenceNumber}`,
        body: `${cmt.promisedQuantity} × ${cmt.itemTitle} booked at ${cmt.intendedDestinationName} (${cmt.slotDate}, ${cmt.slotTime}).`,
        createdAtIso: nowIso,
        destinationPath: '/dashboard/coordinator',
      }),
    )
  }
  return items
}

export function buildContributionUpdatedNotifications(
  cmt: StoredContribution,
  req: StoredApprovedRequirement | undefined | null,
  action: 'cancel' | 'reschedule',
  nowIso: string,
): StoredPrivateNotification[] {
  if (action === 'cancel') {
    const destRecipient =
      cmt.method === 'direct'
        ? resolveShelterTargetSub(cmt.shelterId, req)
        : hubInboxSub(cmt.intendedDestinationId)
    const destPath = cmt.method === 'direct' ? '/dashboard/shelter' : '/dashboard/coordinator'
    return [
      buildDeterministicNotificationRecord({
        recipientSub: cmt.donorSub,
        eventId: `cmt-cancelled:${cmt.id}`,
        kind: 'contribution_cancelled',
        referenceNumber: cmt.referenceNumber,
        title: `Commitment cancelled · ${cmt.referenceNumber}`,
        body: `Your reservation for ${cmt.promisedQuantity} × ${cmt.itemTitle} was released back to ${cmt.shelterName}.`,
        createdAtIso: nowIso,
        destinationPath: '/dashboard/volunteer',
      }),
      buildDeterministicNotificationRecord({
        recipientSub: destRecipient,
        eventId: `dest-cancelled:${cmt.id}`,
        kind: 'contribution_cancelled',
        referenceNumber: cmt.referenceNumber,
        title: `Appointment cancelled · ${cmt.referenceNumber}`,
        body: `${cmt.promisedQuantity} × ${cmt.itemTitle} appointment was cancelled and slot capacity released.`,
        createdAtIso: nowIso,
        destinationPath: destPath,
      }),
    ]
  }

  const destRecipient =
    cmt.method === 'direct'
      ? resolveShelterTargetSub(cmt.shelterId, req)
      : hubInboxSub(cmt.intendedDestinationId)
  return [
    buildDeterministicNotificationRecord({
      recipientSub: destRecipient,
      eventId: `dest-rescheduled:${cmt.id}:v${cmt.version}`,
      kind: 'upcoming_dropoff',
      referenceNumber: cmt.referenceNumber,
      title: `Appointment rescheduled · ${cmt.referenceNumber}`,
      body: `${cmt.promisedQuantity} × ${cmt.itemTitle} moved to ${cmt.slotDate} (${cmt.slotTime}).`,
      createdAtIso: nowIso,
      destinationPath: cmt.method === 'direct' ? '/dashboard/shelter' : '/dashboard/coordinator',
    }),
  ]
}

export function buildIntakeRecordedNotifications(
  cmt: StoredContribution,
  req: StoredApprovedRequirement | undefined | null,
  batch: StoredInventoryBatch | null,
  nowIso: string,
): StoredPrivateNotification[] {
  const items: StoredPrivateNotification[] = []
  if (cmt.method === 'ngo') {
    items.push(
      buildDeterministicNotificationRecord({
        recipientSub: cmt.donorSub,
        eventId: `intake-donor:${cmt.id}:v${cmt.version}`,
        kind: 'intake_received',
        referenceNumber: cmt.referenceNumber,
        title: `Received by ${cmt.intendedDestinationName} · ${cmt.referenceNumber}`,
        body: `${cmt.acceptedQuantity} × ${cmt.itemTitle} inspected and checked in for delivery to ${cmt.shelterName}.`,
        createdAtIso: nowIso,
        destinationPath: '/dashboard/volunteer',
      }),
    )
    if (batch) {
      items.push(
        buildDeterministicNotificationRecord({
          recipientSub: resolveShelterTargetSub(cmt.shelterId, req),
          eventId: `intake-shelter:${batch.id}`,
          kind: 'delivery_assigned',
          referenceNumber: cmt.referenceNumber,
          title: `Allocated stock ready for dispatch · ${cmt.referenceNumber}`,
          body: `${batch.quantity} × ${batch.itemTitle} received at ${cmt.intendedDestinationName} and allocated for your shelter.`,
          createdAtIso: nowIso,
          destinationPath: '/dashboard/shelter',
        }),
      )
    }
  } else {
    items.push(
      buildDeterministicNotificationRecord({
        recipientSub: cmt.donorSub,
        eventId: `receipt-donor:${cmt.id}:v${cmt.version}`,
        kind: 'receipt_confirmed',
        referenceNumber: cmt.referenceNumber,
        title: `Final receipt confirmed · ${cmt.shelterName}`,
        body: `${cmt.acceptedQuantity} × ${cmt.itemTitle} verified and received by ${cmt.shelterName}.`,
        createdAtIso: nowIso,
        destinationPath: '/dashboard/volunteer',
      }),
    )
  }

  if (cmt.rejectedQuantity > 0 && cmt.method === 'ngo') {
    items.push(
      buildDeterministicNotificationRecord({
        recipientSub: hubInboxSub(cmt.intendedDestinationId),
        eventId: `intake-shortfall:${cmt.id}:v${cmt.version}`,
        kind: 'issue_reported',
        referenceNumber: cmt.referenceNumber,
        title: `Intake discrepancy logged · ${cmt.referenceNumber}`,
        body: `${cmt.acceptedQuantity} accepted, ${cmt.rejectedQuantity} rejected/unfulfilled (${cmt.shortfallReason || 'Condition or quantity mismatch'}).`,
        createdAtIso: nowIso,
        destinationPath: '/dashboard/coordinator',
      }),
    )
  }
  return items
}

export function buildBatchDeliveryNotifications(
  batch: StoredInventoryBatch,
  req: StoredApprovedRequirement | undefined | null,
  cmt: StoredContribution | undefined | null,
  action: 'start_transit' | 'confirm_delivery',
  nowIso: string,
): StoredPrivateNotification[] {
  const items: StoredPrivateNotification[] = []
  const shelterSub = resolveShelterTargetSub(batch.shelterId, req)

  if (action === 'start_transit') {
    items.push(
      buildDeterministicNotificationRecord({
        recipientSub: shelterSub,
        eventId: `batch-transit-shelter:${batch.id}:v${batch.version}`,
        kind: 'in_transit',
        referenceNumber: batch.referenceNumber,
        title: `Supplies in transit · ${batch.referenceNumber}`,
        body: `${batch.quantity} × ${batch.itemTitle} left the relief hub for ${batch.shelterName}. Prepare receipt confirmation.`,
        createdAtIso: nowIso,
        destinationPath: '/dashboard/shelter',
      }),
    )
    if (cmt?.donorSub) {
      items.push(
        buildDeterministicNotificationRecord({
          recipientSub: cmt.donorSub,
          eventId: `batch-transit-donor:${batch.id}:v${batch.version}`,
          kind: 'in_transit',
          referenceNumber: batch.referenceNumber,
          title: `Your contribution is in transit · ${batch.referenceNumber}`,
          body: `${batch.quantity} × ${batch.itemTitle} is now on the way to ${batch.shelterName}.`,
          createdAtIso: nowIso,
          destinationPath: '/dashboard/volunteer',
        }),
      )
    }
    return items
  }

  items.push(
    buildDeterministicNotificationRecord({
      recipientSub: shelterSub,
      eventId: `batch-delivered-shelter:${batch.id}:v${batch.version}`,
      kind: 'receipt_confirmed',
      referenceNumber: batch.referenceNumber,
      title: `Delivery confirmed · ${batch.referenceNumber}`,
      body: `${batch.deliveredQuantity} × ${batch.itemTitle} confirmed received at ${batch.shelterName}.`,
      createdAtIso: nowIso,
      destinationPath: '/dashboard/shelter',
    }),
  )
  if (cmt?.donorSub) {
    items.push(
      buildDeterministicNotificationRecord({
        recipientSub: cmt.donorSub,
        eventId: `batch-delivered-donor:${batch.id}:v${batch.version}`,
        kind: 'receipt_confirmed',
        referenceNumber: batch.referenceNumber,
        title: `Final receipt from ${batch.shelterName} · ${batch.referenceNumber}`,
        body: `${batch.shelterName} confirmed receiving ${batch.deliveredQuantity} × ${batch.itemTitle}. Thank you for your help.`,
        createdAtIso: nowIso,
        destinationPath: '/dashboard/volunteer',
      }),
    )
  }
  if ((batch.disputedQuantity ?? 0) > 0) {
    items.push(
      buildDeterministicNotificationRecord({
        recipientSub: hubInboxSub(batch.orgId),
        eventId: `batch-disputed-hub:${batch.id}:v${batch.version}`,
        kind: 'issue_reported',
        referenceNumber: batch.referenceNumber,
        title: `Delivery discrepancy requires resolution · ${batch.referenceNumber}`,
        body: `${batch.disputedQuantity} × ${batch.itemTitle} reported disputed at ${batch.shelterName} (${batch.disputeNote || 'Quantity mismatch'}).`,
        createdAtIso: nowIso,
        destinationPath: '/dashboard/coordinator',
      }),
    )
  }
  return items
}

export function buildOverdueContributionNotification(
  cmt: StoredContribution,
  req: StoredApprovedRequirement | undefined | null,
  nowIso: string,
): StoredPrivateNotification[] {
  const dayBucket = nowIso.slice(0, 10)
  const destSub =
    cmt.method === 'direct'
      ? resolveShelterTargetSub(cmt.shelterId, req)
      : hubInboxSub(cmt.intendedDestinationId)
  return [
    buildDeterministicNotificationRecord({
      recipientSub: cmt.donorSub,
      eventId: `overdue-donor:${cmt.id}:${dayBucket}`,
      kind: 'overdue_task',
      referenceNumber: cmt.referenceNumber,
      title: `Appointment window expired · ${cmt.referenceNumber}`,
      body: `${cmt.promisedQuantity} × ${cmt.itemTitle} was released back to open need after the drop-off window passed.`,
      createdAtIso: nowIso,
      destinationPath: '/dashboard/volunteer',
    }),
    buildDeterministicNotificationRecord({
      recipientSub: destSub,
      eventId: `overdue-dest:${cmt.id}:${dayBucket}`,
      kind: 'overdue_task',
      referenceNumber: cmt.referenceNumber,
      title: `Missed drop-off released · ${cmt.referenceNumber}`,
      body: `${cmt.promisedQuantity} × ${cmt.itemTitle} expired and returned to open shelter capacity.`,
      createdAtIso: nowIso,
      destinationPath: cmt.method === 'direct' ? '/dashboard/shelter' : '/dashboard/coordinator',
    }),
  ]
}

export function buildOverdueSweepSummaryNotification(
  orgId: string,
  overdueEntries: Partial<ExpiryQueueEntry>[],
  nowIso: string,
): StoredPrivateNotification | null {
  if (overdueEntries.length === 0) return null
  const dayBucket = nowIso.slice(0, 10)
  return buildDeterministicNotificationRecord({
    recipientSub: hubInboxSub(orgId),
    eventId: `overdue-sweep:${orgId}:${dayBucket}:${overdueEntries.length}`,
    kind: 'overdue_task',
    referenceNumber: `SWEEP-${dayBucket}`,
    title: `${overdueEntries.length} overdue item(s) need attention`,
    body: `Scheduled EventBridge check found ${overdueEntries.length} overdue drop-off or pickup commitment(s).`,
    createdAtIso: nowIso,
    destinationPath: '/dashboard/coordinator',
  })
}

export function buildBatchReturnPendingNotifications(
  batch: StoredInventoryBatch,
  req: StoredApprovedRequirement | undefined | null,
  reason: string,
  summary: string,
  nowIso: string,
): StoredPrivateNotification[] {
  return [
    buildDeterministicNotificationRecord({
      recipientSub: hubInboxSub(batch.orgId),
      eventId: `return-pending-hub:${batch.id}:v${batch.version}`,
      kind: 'issue_reported',
      referenceNumber: batch.referenceNumber,
      title: `Handoff paused · ${batch.shelterName} (${batch.referenceNumber})`,
      body: `${batch.quantity} × ${batch.itemTitle}: ${reason}. ${summary}`,
      createdAtIso: nowIso,
      destinationPath: '/dashboard/coordinator',
    }),
    buildDeterministicNotificationRecord({
      recipientSub: resolveShelterTargetSub(batch.shelterId, req),
      eventId: `return-pending-shelter:${batch.id}:v${batch.version}`,
      kind: 'issue_reported',
      referenceNumber: batch.referenceNumber,
      title: `Delivery paused · ${batch.referenceNumber}`,
      body: `${batch.quantity} × ${batch.itemTitle} held with volunteer/coordinator (${reason}).`,
      createdAtIso: nowIso,
      destinationPath: '/dashboard/shelter',
    }),
  ]
}

export function buildExternalExcessNotification(
  req: StoredApprovedRequirement,
  sourceLabel: string,
  surplusUnits: number,
  nowIso: string,
): StoredPrivateNotification {
  return buildDeterministicNotificationRecord({
    recipientSub: hubInboxSub('ngo-saanjh'),
    eventId: `ext-excess:${req.id}:v${req.version}`,
    kind: 'issue_reported',
    referenceNumber: req.id,
    title: `Reassess ${surplusUnits} surplus units · ${req.shelterName}`,
    body: `External donation from ${sourceLabel} created ${surplusUnits} covered surplus units on ${req.itemTitle}. Reassign or pause in-transit stock.`,
    createdAtIso: nowIso,
    destinationPath: '/dashboard/coordinator',
  })
}

export function validateMarkNotificationRead(
  caller: Identity | null,
  membership: SafeMembershipSummary | null,
  record: StoredPrivateNotification | undefined,
  nowIso: string,
): { ok: true; updated: StoredPrivateNotification } | { ok: false; code: 'FORBIDDEN' | 'INVALID_INPUT'; message: string } {
  if (!caller?.sub) {
    return { ok: false, code: 'FORBIDDEN', message: 'Sign in required to update notifications.' }
  }
  if (!record) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Notification record not found.' }
  }
  if (!canAccessNotification(caller, membership, record)) {
    return { ok: false, code: 'FORBIDDEN', message: 'You can only modify your own private notifications.' }
  }
  if (record.read) {
    return { ok: true, updated: record }
  }
  return {
    ok: true,
    updated: {
      ...record,
      read: true,
      readAtIso: nowIso,
      version: (record.version ?? 1) + 1,
    },
  }
}
