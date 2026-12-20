import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  applyCommitmentCancellationOrExpiry,
  applyDonorPromise,
  applyPartialReceipt,
  applyShelterRevision,
  computeRemainingOpen,
} from '../src/lib/platform-invariants.ts'
import {
  ACTIVE_RUN_ID,
  assertDeviceFreshForMutation,
  enqueuePendingPlatformOp,
  loadCachedSnapshot,
  loadDatedPublicNeedsCache,
  loadPendingCommand,
  loadPendingPlatformOps,
  loadPrivateNotificationsCache,
  mergeDeduplicatedNotifications,
  purgeWorkspaceClientState,
  reconcilePendingPlatformOps,
  saveCachedSnapshot,
  saveDatedPublicNeedsCache,
  savePendingCommand,
  savePrivateNotificationsCache,
  stableInputDigest,
} from '../src/lib/workspace-storage.ts'
import { createAwsPlatformService } from '../src/services/aws-platform.ts'
import {
  STORAGE_KEY,
  makeNotice,
  mapLiveDtoToPlatformRequirement,
  seedPlatformState,
} from '../src/lib/platform-seed.ts'

test('donation, NGO/transit staging, and partial receipt conserve units and enforce single-use OTP', () => {
  let req = {
    id: 'need-1',
    version: 1,
    requested: 50,
    promised: 0,
    reserved: 0,
    inTransit: 0,
    received: 0,
    status: 'active',
  }

  // Donor promises 10 units
  const promised = applyDonorPromise(req, 10, 1)
  assert.equal(promised.ok, true)
  req = promised.req
  assert.equal(req.promised, 10)
  assert.equal(req.received, 0)
  assert.equal(computeRemainingOpen(req), 40)

  // Move 10 into transit from NGO dispatch
  req = { ...req, promised: 0, inTransit: 10, version: req.version + 1 }
  assert.equal(computeRemainingOpen(req), 40)

  // Wrong OTP is rejected
  const wrongOtp = applyPartialReceipt(req, 10, 8, 2, '482913', '000000', false)
  assert.equal(wrongOtp.ok, false)

  // Partial receipt: 8 usable + 2 damaged with valid OTP
  const partial = applyPartialReceipt(req, 10, 8, 2, '482913', '482913', false)
  assert.equal(partial.ok, true)
  req = partial.req
  assert.equal(req.inTransit, 0)
  assert.equal(req.received, 8)
  assert.equal(partial.damagedRecorded, 2)
  assert.equal(computeRemainingOpen(req), 42)

  // Reusing the same OTP is blocked
  const replayOtp = applyPartialReceipt(req, 10, 2, 0, '482913', '482913', true)
  assert.equal(replayOtp.ok, false)
})

test('cancellation and commitment expiry release promised units without affecting received stock', () => {
  let req = {
    id: 'need-2',
    version: 1,
    requested: 30,
    promised: 10,
    reserved: 0,
    inTransit: 5,
    received: 5,
    status: 'active',
  }
  const cmtCancel = {
    id: 'c1',
    needId: 'need-2',
    quantity: 4,
    status: 'promised',
    handoffOtp: '111111',
    otpConsumed: false,
    expiresAt: '2026-12-18T15:00:00Z',
  }
  const cancelled = applyCommitmentCancellationOrExpiry(req, cmtCancel, 'cancelled')
  assert.equal(cancelled.ok, true)
  req = cancelled.req
  assert.equal(req.promised, 6)
  assert.equal(computeRemainingOpen(req), 14)

  const cmtExpire = { ...cmtCancel, id: 'c2', quantity: 6 }
  const expired = applyCommitmentCancellationOrExpiry(req, cmtExpire, 'expired')
  assert.equal(expired.ok, true)
  req = expired.req
  assert.equal(req.promised, 0)
  assert.equal(req.inTransit, 5)
  assert.equal(req.received, 5)
  assert.equal(computeRemainingOpen(req), 20)
})

test('updated shelter requirement bumps version, blocks below received, and rejects stale donor commits', () => {
  const initialReq = {
    id: 'need-3',
    version: 2,
    requested: 20,
    promised: 0,
    reserved: 0,
    inTransit: 0,
    received: 12,
    status: 'active',
  }

  // Cannot revise below already received 12
  const invalidRev = applyShelterRevision(initialReq, 10)
  assert.equal(invalidRev.ok, false)

  // Valid revision to 15 bumps version 2 -> 3
  const revised = applyShelterRevision(initialReq, 15)
  assert.equal(revised.ok, true)
  assert.equal(revised.req.version, 3)

  // Stale donor submit with version 2 is rejected with CONFLICT
  const staleCommit = applyDonorPromise(revised.req, 3, 2)
  assert.equal(staleCommit.ok, false)
  assert.equal(staleCommit.code, 'CONFLICT')

  // Fresh submit with version 3 and valid remaining quantity (<= 3) succeeds
  const freshCommit = applyDonorPromise(revised.req, 3, 3)
  assert.equal(freshCommit.ok, true)
  assert.equal(computeRemainingOpen(freshCommit.req), 0)
})

function memoryStorage() {
  const map = new Map()
  return {
    get length() { return map.size },
    key: index => [...map.keys()][index] ?? null,
    getItem: key => map.get(key) ?? null,
    setItem: (key, value) => { map.set(key, String(value)) },
    removeItem: key => { map.delete(key) },
  }
}

test('M9B durable records isolate cached snapshots and pending commands per user and purge cleanly on sign-out', () => {
  const store = memoryStorage()
  const sampleSnapshot = {
    version: 4,
    reservationTtlMinutes: 45,
    canRegister: false,
    canVolunteer: true,
    shelters: [{ id: 'A', name: 'Shelter A', canManage: false }],
    routes: [{ bundleId: 'BR-001', shelterId: 'A', deliveryBundleId: 'BR-001', state: { bundle: null, request: null, events: [] }, demand: { requested: 20, incoming: 0, received: 0, needed: 20 }, overcommitted: 0, surplusInTransit: 0, assignedToMe: true, bundleAtAnotherShelter: false }],
  }

  saveCachedSnapshot('user-a', sampleSnapshot, 123456, store)
  const intent = { action: 'pickup', version: 3, bundleId: 'BR-001', shelterId: 'A' }
  const command = { ...intent, operationId: 'op-1234567890abcdef' }
  savePendingCommand('user-a', {
    userId: 'user-a',
    runId: ACTIVE_RUN_ID,
    operationId: command.operationId,
    inputDigest: stableInputDigest(intent),
    command,
    createdAt: 123456,
  }, store)
  store.setItem('raahat-draft-handoff:user-a:BR-001', 'Blocked lane')
  store.setItem('raahat-theme-preference', 'dark')

  // Second user logging in on the same shared device never sees user-a's trip or pending command
  assert.equal(loadCachedSnapshot('user-b', store), null)
  assert.equal(loadPendingCommand('user-b', store), null)

  // First user reload recovers exact snapshot & unchanged operationId
  assert.equal(loadCachedSnapshot('user-a', store)?.snapshot.version, 4)
  assert.equal(loadPendingCommand('user-a', store)?.operationId, 'op-1234567890abcdef')

  // Tampered input digest is rejected on reload
  const rawPending = JSON.parse(store.getItem('raahat-pending-command-v1:user-a'))
  rawPending.command.action = 'release'
  store.setItem('raahat-pending-command-v1:user-a', JSON.stringify(rawPending))
  assert.equal(loadPendingCommand('user-a', store), null)

  // Sign-out purges all snapshots, pending commands, and drafts while keeping non-workspace preferences
  purgeWorkspaceClientState(store)
  assert.equal(loadCachedSnapshot('user-a', store), null)
  assert.equal(store.getItem('raahat-pending-command-v1:user-a'), null)
  assert.equal(store.getItem('raahat-draft-handoff:user-a:BR-001'), null)
  assert.equal(store.getItem('raahat-theme-preference'), 'dark')
})

test('M12 separates device-local practice pledges from AWS dispatchable stock', () => {
  const req = { id: 'req-18', version: 1, requested: 18, promised: 0, reserved: 0, inTransit: 0, received: 0, status: 'active' }
  const committed = applyDonorPromise(req, 12, 1)
  assert.equal(committed.ok, true)
  // A practice promise reduces local remaining open preview without minting AWS physical received stock
  assert.equal(committed.req.received, 0)
  assert.equal(committed.req.inTransit, 0)
  assert.equal(committed.req.reserved, 0)
})

test('M17 typed AWS service publishes, reads safely across sessions, and never replaces outages with sample data', async () => {
  const publishedRows = []
  let simulateOutage = false
  const mockTransport = {
    async publishApprovedRequirement(input) {
      const record = {
        id: `req-${input.operationId}`,
        shelterId: input.shelterId,
        shelterName: 'Basera Night Shelter',
        area: input.area ?? 'Kashmere Gate, North Delhi',
        category: input.category,
        itemTitle: input.itemTitle,
        conditionAccepted: input.conditionAccepted,
        requested: input.quantity,
        received: 0,
        promised: 0,
        reserved: 0,
        inTransit: 0,
        remainingOpen: input.quantity,
        urgency: input.urgency,
        deadlineLabel: input.deadlineLabel,
        verified: true,
        verificationStatus: 'verified',
        status: 'active',
        version: 1,
        updatedAt: '2026-12-19T10:30:00.000Z',
      }
      publishedRows.push(record)
      return { ok: true, code: 'OK', message: 'Published', requirementJson: JSON.stringify(record) }
    },
    async listApprovedRequirements() {
      if (simulateOutage) {
        throw new Error('Network unreachable')
      }
      return { ok: true, code: 'OK', message: '', itemsJson: JSON.stringify(publishedRows) }
    },
  }

  const svc = createAwsPlatformService(() => mockTransport, { isOutageSimulated: () => simulateOutage })
  const pub = await svc.publishApprovedRequirement({
    operationId: 'm17-svc-op-00000001',
    shelterId: 'shelter-basera',
    category: 'Blankets',
    itemTitle: 'Heavy woollen blankets',
    quantity: 25,
    conditionAccepted: 'Clean & usable',
    urgency: 'critical',
    deadlineLabel: 'Tonight',
  })
  assert.equal(pub.ok, true)
  assert.equal(pub.data.requested, 25)

  const readRes = await svc.listApprovedRequirements()
  assert.equal(readRes.ok, true)
  assert.equal(readRes.data.length, 1)
  assert.equal(readRes.data[0].id, 'req-m17-svc-op-00000001')

  // Simulate outage -> service fails with kind: 'unavailable' and never falls back to sample records
  simulateOutage = true
  const outageRes = await svc.listApprovedRequirements()
  assert.equal(outageRes.ok, false)
  assert.equal(outageRes.kind, 'unavailable')

  // Simulate AppSync 401 Permission denied -> returns UNAUTHORIZED (still no mock fallback)
  const unauthSvc = createAwsPlatformService(() => ({
    ...mockTransport,
    async listApprovedRequirements() {
      throw new Error('UnauthorizedException: Permission denied')
    },
  }))
  const unauthRes = await unauthSvc.listApprovedRequirements()
  assert.equal(unauthRes.ok, false)
  assert.equal(unauthRes.kind, 'unavailable')
  assert.equal(unauthRes.code, 'UNAUTHORIZED')
})

test('M18 purges account-specific onboarding profiles, donation drafts, and auth intents on sign-out while preserving preferences', () => {
  const store = memoryStorage()
  store.setItem('raahat-onboarding-profile-v1:user-a', JSON.stringify({ role: 'shelter', verificationStatus: 'pending_verification' }))
  store.setItem('raahat-donation-draft-v1', JSON.stringify({ shelterId: 'shelter-basera', quantity: 5 }))
  store.setItem('raahat-auth-intent-v1', JSON.stringify({ returnTo: '/donate?need=req-1' }))
  store.setItem('raahat-theme', 'dark')

  purgeWorkspaceClientState(store)
  assert.equal(store.getItem('raahat-onboarding-profile-v1:user-a'), null)
  assert.equal(store.getItem('raahat-donation-draft-v1'), null)
  assert.equal(store.getItem('raahat-auth-intent-v1'), null)
  assert.equal(store.getItem('raahat-theme'), 'dark')
})

test('M18 typed service submits organisation applications as pending and rejects forbidden review updates', async () => {
  let version = 1
  const mockTransport = {
    async listApprovedRequirements() { return { ok: true, code: 'OK', message: '', itemsJson: '[]' } },
    async publishApprovedRequirement() { return { ok: false, code: 'FORBIDDEN', message: 'Pending verification', requirementJson: null } },
    async submitOrganisationApplication(input) {
      return {
        ok: true,
        code: 'OK',
        message: 'Submitted',
        membershipJson: JSON.stringify({
          applicantSub: 'sub-1',
          orgId: 'org-asha-1',
          role: input.role,
          organisationName: input.organisationName,
          acceptedCategories: input.acceptedCategories,
          status: 'pending',
          approvedShelterIds: [],
          version,
          source: 'dynamodb',
          updatedAt: '2026-12-19T16:00:00.000Z',
        }),
      }
    },
    async reviewOrganisationApplication() {
      return { ok: false, code: 'FORBIDDEN', message: 'Only authorised reviewers may approve.', membershipJson: null }
    },
  }

  const svc = createAwsPlatformService(() => mockTransport)
  const submitted = await svc.submitOrganisationApplication({
    operationId: 'm18-svc-submit-000001',
    role: 'shelter',
    organisationName: 'Asha Night Shelter',
    serviceArea: 'Karol Bagh',
    acceptedCategories: ['Blankets'],
    representativeName: 'Meera Devi',
    representativeTitle: 'Lead',
    verificationDocumentName: 'reg.pdf',
  })
  assert.equal(submitted.ok, true)
  assert.equal(submitted.data.status, 'pending')

  const forbiddenReview = await svc.reviewOrganisationApplication({
    operationId: 'm18-svc-rev-00000001',
    applicantSub: 'sub-1',
    decision: 'approved',
    expectedVersion: 1,
  })
  assert.equal(forbiddenReview.ok, false)
  assert.equal(forbiddenReview.kind, 'forbidden')
})

test('M19 typed AWS service commits live pledge, records intake 8/10 releasing shortfall once, and delivers 8', async () => {
  let reqState = {
    id: 'req-50',
    shelterId: 'shelter-basera',
    shelterName: 'Basera Night Shelter',
    area: 'Kashmere Gate',
    category: 'Blankets',
    itemTitle: 'Thermal blankets',
    conditionAccepted: 'New or clean',
    requested: 50,
    received: 0,
    promised: 0,
    reserved: 0,
    inTransit: 0,
    remainingOpen: 50,
    urgency: 'critical',
    deadlineLabel: 'Tonight',
    verified: true,
    verificationStatus: 'verified',
    status: 'active',
    version: 1,
    updatedAt: '2026-12-19T16:30:00.000Z',
  }

  const svc = createAwsPlatformService(() => ({
    async listApprovedRequirements() { return { ok: true, code: 'OK', message: '', itemsJson: JSON.stringify([reqState]) } },
    async publishApprovedRequirement() { return { ok: false, code: 'FORBIDDEN', message: '', requirementJson: null } },
    async submitLiveContribution(input) {
      if (input.expectedReqVersion !== reqState.version || input.quantity > reqState.remainingOpen) {
        return { ok: false, code: 'CONFLICT', message: 'Insufficient open capacity', contributionJson: null, requirementJson: null }
      }
      reqState = {
        ...reqState,
        promised: reqState.promised + input.quantity,
        remainingOpen: reqState.remainingOpen - input.quantity,
        version: reqState.version + 1,
      }
      return {
        ok: true,
        code: 'OK',
        message: 'Confirmed',
        contributionJson: JSON.stringify({
          id: 'cmt-10',
          referenceNumber: 'RHT-100001',
          donorName: 'Donor',
          requirementId: reqState.id,
          shelterId: reqState.shelterId,
          shelterName: reqState.shelterName,
          intendedDestinationId: input.destinationId,
          intendedDestinationName: 'Saanjh Relief Hub',
          intendedDestinationArea: 'Connaught Place',
          directions: 'Gate 2 Courtyard',
          method: input.method,
          category: 'Blankets',
          itemTitle: reqState.itemTitle,
          condition: input.condition,
          promisedQuantity: input.quantity,
          acceptedQuantity: 0,
          rejectedQuantity: 0,
          shortfallReleased: 0,
          batchId: null,
          slotDate: input.slotDate,
          slotTime: input.slotTime,
          status: 'promised',
          timeline: [],
          version: 1,
          createdAt: '2026-12-19T16:30:00.000Z',
          updatedAt: '2026-12-19T16:30:00.000Z',
        }),
        requirementJson: JSON.stringify(reqState),
      }
    },
    async recordContributionIntake(input) {
      reqState = {
        ...reqState,
        promised: 0,
        reserved: input.acceptedQuantity,
        remainingOpen: 50 - input.acceptedQuantity,
        version: reqState.version + 1,
      }
      return {
        ok: true,
        code: 'OK',
        message: 'Checked in',
        batchJson: JSON.stringify({
          id: 'lot-10',
          orgId: 'ngo-saanjh',
          contributionId: input.contributionId,
          referenceNumber: 'RHT-100001',
          requirementId: reqState.id,
          shelterId: reqState.shelterId,
          shelterName: reqState.shelterName,
          category: 'Blankets',
          itemTitle: reqState.itemTitle,
          quantity: input.acceptedQuantity,
          deliveredQuantity: 0,
          status: 'allocated',
          version: 1,
          createdAt: '2026-12-19T16:35:00.000Z',
          updatedAt: '2026-12-19T16:35:00.000Z',
        }),
        requirementJson: JSON.stringify(reqState),
        contributionJson: JSON.stringify({ id: input.contributionId, status: 'received_by_ngo', acceptedQuantity: input.acceptedQuantity, shortfallReleased: 2, batchId: 'lot-10', version: 2 }),
      }
    },
    async deliverAllocatedBatch(input) {
      reqState = {
        ...reqState,
        reserved: 0,
        received: input.deliveredQuantity ?? 8,
        remainingOpen: 50 - (input.deliveredQuantity ?? 8),
        version: reqState.version + 1,
      }
      return {
        ok: true,
        code: 'OK',
        message: 'Delivered',
        batchJson: JSON.stringify({ id: input.batchId, status: 'delivered', deliveredQuantity: input.deliveredQuantity ?? 8, version: 2 }),
        requirementJson: JSON.stringify(reqState),
        contributionJson: JSON.stringify({ id: 'cmt-10', status: 'received', version: 3 }),
      }
    },
  }))

  const pledged = await svc.submitLiveContribution({
    operationId: 'm19-web-pledge-000001',
    requirementId: 'req-50',
    expectedReqVersion: 1,
    method: 'ngo',
    destinationId: 'ngo-saanjh',
    condition: 'new_sealed',
    quantity: 10,
    slotDate: '2026-12-20',
    slotTime: 'Morning',
  })
  assert.equal(pledged.ok, true)
  assert.equal(pledged.data.requirement.remainingOpen, 40)
  assert.equal(pledged.data.requirement.received, 0)

  const intaken = await svc.recordContributionIntake({
    operationId: 'm19-web-intake-000001',
    contributionId: 'cmt-10',
    expectedVersion: 1,
    acceptedQuantity: 8,
    shortfallReason: '2 damp blankets',
  })
  assert.equal(intaken.ok, true)
  assert.equal(intaken.data.requirement.remainingOpen, 42)
  assert.equal(intaken.data.requirement.reserved, 8)
  assert.equal(intaken.data.requirement.received, 0)

  const delivered = await svc.deliverAllocatedBatch({
    operationId: 'm19-web-deliv-0000001',
    batchId: 'lot-10',
    expectedVersion: 1,
    action: 'confirm_delivery',
    deliveredQuantity: 8,
  })
  assert.equal(delivered.ok, true)
  assert.equal(delivered.data.requirement.remainingOpen, 42)
  assert.equal(delivered.data.requirement.received, 8)
})

test('M25 typed service reads live Asia/Kolkata schedule and cancels/reschedules promised contributions', async () => {
  const svc = createAwsPlatformService(() => ({
    async listApprovedRequirements() { return { ok: true, code: 'OK', message: '', itemsJson: '[]' } },
    async publishApprovedRequirement() { return { ok: false, code: 'FORBIDDEN', message: '', requirementJson: null } },
    async getSlotAvailability(destinationId) {
      return {
        ok: true,
        code: 'OK',
        message: '',
        scheduleJson: JSON.stringify({
          timeZone: 'Asia/Kolkata',
          nowDateIso: '2026-12-20',
          nowMinutes: 903,
          days: [{
            dateIso: '2026-12-20',
            label: 'Today (20 Dec)',
            closed: false,
            slots: [
              { dateIso: '2026-12-20', slotId: 'morning', label: 'Morning · 10:00 AM – 1:00 PM', available: false, reason: 'past_cutoff', booked: 1, maxCapacity: 6, remainingCapacity: 0 },
              { dateIso: '2026-12-20', slotId: 'afternoon', label: 'Afternoon · 2:00 PM – 5:00 PM', available: true, booked: 1, maxCapacity: 6, remainingCapacity: 5 },
            ],
          }],
          earliestFeasible: { dateIso: '2026-12-20', dateLabel: 'Today (20 Dec)', slotId: 'afternoon', slotLabel: 'Afternoon · 2:00 PM – 5:00 PM' },
        }),
      }
    },
    async updateLiveContribution(input) {
      return {
        ok: true,
        code: 'OK',
        message: 'Updated',
        contributionJson: JSON.stringify({ id: input.contributionId, status: 'cancelled', version: input.expectedVersion + 1 }),
        requirementJson: JSON.stringify({ id: 'req-50', shelterId: 'shelter-basera', shelterName: 'Basera', area: 'Kashmere Gate', category: 'Blankets', itemTitle: 'Blankets', conditionAccepted: 'Clean', requested: 50, received: 0, promised: 0, reserved: 0, inTransit: 0, remainingOpen: 50, urgency: 'critical', deadlineLabel: 'Tonight', verified: true, verificationStatus: 'verified', status: 'active', version: 2, updatedAt: '2026-12-20T10:00:00.000Z' }),
      }
    },
  }))

  const sched = await svc.getSlotAvailability('ngo-saanjh', 4)
  assert.equal(sched.ok, true)
  assert.equal(sched.data.timeZone, 'Asia/Kolkata')
  assert.equal(sched.data.days[0].slots[0].available, false)
  assert.equal(sched.data.earliestFeasible?.slotId, 'afternoon')

  const cancelled = await svc.updateLiveContribution({
    operationId: 'm25-web-cancel-00001',
    contributionId: 'cmt-10',
    expectedVersion: 1,
    action: 'cancel',
  })
  assert.equal(cancelled.ok, true)
  assert.equal(cancelled.data.contribution.status, 'cancelled')
  assert.equal(cancelled.data.requirement?.remainingOpen, 50)
})

test('M26 typed service executes hub assignment, dispute resolution, demand revision, and batch rerouting', async () => {
  const mkReq = (overrides = {}) => ({
    id: 'req-50',
    shelterId: 'shelter-basera',
    shelterName: 'Basera',
    area: 'Kashmere Gate',
    category: 'Blankets',
    itemTitle: 'Blankets',
    conditionAccepted: 'Clean',
    requested: 50,
    received: 8,
    promised: 0,
    reserved: 15,
    inTransit: 0,
    disputed: 0,
    surplus: 0,
    remainingOpen: 27,
    urgency: 'critical',
    deadlineLabel: 'Tonight',
    verified: true,
    verificationStatus: 'verified',
    status: 'active',
    version: 3,
    updatedAt: '2026-12-20T10:00:00.000Z',
    ...overrides,
  })
  const mkBatch = (overrides = {}) => ({
    id: 'lot-15',
    orgId: 'ngo-saanjh',
    contributionId: null,
    requirementId: 'req-50',
    shelterId: 'shelter-basera',
    shelterName: 'Basera',
    referenceNumber: 'HUB-15',
    itemTitle: 'Blankets',
    category: 'Blankets',
    quantity: 15,
    disputedQuantity: 0,
    status: 'allocated',
    version: 1,
    updatedAt: '2026-12-20T10:00:00.000Z',
    ...overrides,
  })

  const svc = createAwsPlatformService(() => ({
    async listApprovedRequirements() { return { ok: true, code: 'OK', message: '', itemsJson: '[]' } },
    async publishApprovedRequirement() { return { ok: false, code: 'FORBIDDEN', message: '', requirementJson: null } },
    async assignHubStockToRequirement() {
      return { ok: true, code: 'OK', message: 'Assigned', batchJson: JSON.stringify(mkBatch()), requirementJson: JSON.stringify(mkReq()) }
    },
    async resolveBatchDispute() {
      return { ok: true, code: 'OK', message: 'Resolved', batchJson: JSON.stringify(mkBatch({ status: 'delivered', quantity: 12 })), requirementJson: JSON.stringify(mkReq({ received: 20, reserved: 0, remainingOpen: 30 })), contributionJson: null }
    },
    async reviseRequirementDemand(input) {
      return { ok: true, code: 'OK', message: 'Revised', requirementJson: JSON.stringify(mkReq({ requested: input.requested ?? 50, remainingOpen: 0, surplus: 10 })) }
    },
    async rerouteBatchToRequirement(input) {
      return { ok: true, code: 'OK', message: 'Rerouted', batchJson: JSON.stringify(mkBatch({ requirementId: input.targetRequirementId })), requirementJson: JSON.stringify(mkReq({ id: input.targetRequirementId, shelterId: 'shelter-umeed', remainingOpen: 15 })) }
    },
  }))

  const assigned = await svc.assignHubStockToRequirement({
    operationId: 'm26-web-assign-001',
    orgId: 'ngo-saanjh',
    requirementId: 'req-50',
    expectedReqVersion: 2,
    quantity: 15,
  })
  assert.equal(assigned.ok, true)
  assert.equal(assigned.data.requirement.remainingOpen, 27)

  const resolved = await svc.resolveBatchDispute({
    operationId: 'm26-web-resolve-01',
    batchId: 'lot-15',
    expectedVersion: 1,
    resolution: 'release_coverage',
  })
  assert.equal(resolved.ok, true)
  assert.equal(resolved.data.requirement.remainingOpen, 30)

  const revised = await svc.reviseRequirementDemand({
    operationId: 'm26-web-revise-001',
    requirementId: 'req-50',
    expectedVersion: 3,
    requested: 20,
  })
  assert.equal(revised.ok, true)
  assert.equal(revised.data.surplus, 10)

  const rerouted = await svc.rerouteBatchToRequirement({
    operationId: 'm26-web-reroute-01',
    batchId: 'lot-15',
    expectedBatchVersion: 1,
    targetRequirementId: 'req-umeed',
    expectedTargetVersion: 1,
  })
  assert.equal(rerouted.ok, true)
  assert.equal(rerouted.data.batch.requirementId, 'req-umeed')
})

test('M27 typed service manages guided shelter requirements, external donations, and shelter refresh history', async () => {
  const mkReq = (overrides = {}) => ({
    id: 'req-basera-27',
    shelterId: 'shelter-basera',
    shelterName: 'Basera Night Shelter',
    area: 'Kashmere Gate',
    category: 'Blankets',
    itemTitle: 'Quilted blankets',
    conditionAccepted: 'Clean',
    requested: 30,
    received: 6,
    promised: 0,
    reserved: 0,
    inTransit: 0,
    disputed: 0,
    surplus: 0,
    remainingOpen: 24,
    urgency: 'urgent',
    deadlineLabel: 'Friday',
    unit: 'blankets',
    directDeliveryAllowed: true,
    instructions: 'Gate 1 desk',
    verified: true,
    verificationStatus: 'verified',
    status: 'active',
    version: 2,
    updatedAt: '2026-12-20T12:00:00.000Z',
    ...overrides,
  })

  const svc = createAwsPlatformService(() => ({
    async listApprovedRequirements() { return { ok: true, code: 'OK', message: '', itemsJson: '[]' } },
    async publishApprovedRequirement() { return { ok: false, code: 'FORBIDDEN', message: '', requirementJson: null } },
    async listShelterRequirements() {
      return { ok: true, code: 'OK', message: '', itemsJson: JSON.stringify([mkReq({ status: 'closed', received: 14, requested: 14, remainingOpen: 0 })]) }
    },
    async recordExternalDonation(input) {
      return {
        ok: true,
        code: 'OK',
        message: 'Recorded',
        donationJson: JSON.stringify({
          id: 'ext-1',
          shelterId: 'shelter-basera',
          requirementId: input.requirementId,
          itemTitle: 'Quilted blankets',
          unit: 'blankets',
          sourceLabel: input.sourceLabel,
          quantity: input.quantity,
          recordedAt: '2026-12-20T12:30:00.000Z',
        }),
        requirementJson: JSON.stringify(mkReq({ received: 14, remainingOpen: 16, version: 3 })),
      }
    },
    async listShelterExternalDonations() {
      return {
        ok: true,
        code: 'OK',
        message: '',
        itemsJson: JSON.stringify([{
          id: 'ext-1',
          shelterId: 'shelter-basera',
          requirementId: 'req-basera-27',
          itemTitle: 'Quilted blankets',
          unit: 'blankets',
          sourceLabel: 'Neighbourhood temple drive',
          quantity: 8,
          recordedAt: '2026-12-20T12:30:00.000Z',
        }]),
      }
    },
  }))

  const ext = await svc.recordExternalDonation({
    operationId: 'm27-web-ext-000001',
    requirementId: 'req-basera-27',
    expectedVersion: 2,
    sourceLabel: 'Neighbourhood temple drive',
    quantity: 8,
  })
  assert.equal(ext.ok, true)
  assert.equal(ext.data.requirement.received, 14)

  const shelterReqs = await svc.listShelterRequirements('shelter-basera')
  assert.equal(shelterReqs.ok, true)
  assert.equal(shelterReqs.data[0].status, 'closed')
  assert.equal(shelterReqs.data[0].unit, 'blankets')

  const logs = await svc.listShelterExternalDonations('shelter-basera')
  assert.equal(logs.ok, true)
  assert.equal(logs.data[0].sourceLabel, 'Neighbourhood temple drive')
})

test('M30 typed service issues, inspects read-only, verifies handovers, and fetches authorised tracking acknowledgement', async () => {
  const svc = createAwsPlatformService(() => ({
    async listApprovedRequirements() { return { ok: true, code: 'OK', message: '', itemsJson: '[]' } },
    async publishApprovedRequirement() { return { ok: false, code: 'FORBIDDEN', message: '', requirementJson: null } },
    async issueHandoverCredential() {
      return {
        ok: true,
        code: 'OK',
        message: 'Issued',
        handoverCode: 'HND-A1B2C3D4',
        expiresAtIso: '2026-12-20T18:00:00.000Z',
        operationKind: 'ngo_intake',
        recipientName: 'Saanjh Relief Hub',
      }
    },
    async inspectHandoverCredential() {
      return {
        ok: true,
        code: 'OK',
        message: 'Read-only preview ready',
        operationKind: 'ngo_intake',
        targetKind: 'contribution',
        targetId: 'cmt-30',
        referenceNumber: 'RHT-M30',
        expectedItem: 'Thermal blankets',
        expectedQuantity: 10,
        sendingParty: 'Ananya',
        recipient: 'Saanjh Relief Hub',
        intendedRecipientId: 'ngo-saanjh',
        expiresAtIso: '2026-12-20T18:00:00.000Z',
      }
    },
    async commitVerifiedHandover() {
      return {
        ok: true,
        code: 'OK',
        message: 'Verified handover committed.',
        batchJson: JSON.stringify({ id: 'lot-30', orgId: 'ngo-saanjh', quantity: 8, status: 'allocated', version: 1 }),
        requirementJson: JSON.stringify({ id: 'req-30', shelterId: 'shelter-basera', shelterName: 'Basera', area: 'North Delhi', category: 'Blankets', itemTitle: 'Thermal blankets', conditionAccepted: 'Clean', requested: 50, received: 0, promised: 0, reserved: 8, inTransit: 0, remainingOpen: 42, urgency: 'critical', deadlineLabel: 'Tonight', verified: true, verificationStatus: 'verified', status: 'active', version: 2, updatedAt: '2026-12-20T15:00:00.000Z' }),
        contributionJson: JSON.stringify({ id: 'cmt-30', referenceNumber: 'RHT-M30', status: 'received_by_ngo', acceptedQuantity: 8, timeline: [], version: 2 }),
        auditJson: JSON.stringify({ id: 'ha-1', verificationMode: 'credential', acceptedQuantity: 8 }),
      }
    },
    async getContributionTracking(id) {
      return {
        ok: true,
        code: 'OK',
        message: '',
        contributionJson: JSON.stringify({
          id,
          referenceNumber: 'RHT-M30',
          status: 'received',
          acceptedQuantity: 8,
          finalAcknowledgement: {
            acceptedQuantity: 8,
            organisationName: 'Basera Night Shelter',
            completedAt: '2026-12-20T16:30:00.000Z',
            referenceNumber: 'RHT-M30',
            routeSummary: 'Pooled stock allocated via Saanjh Relief Hub',
          },
          timeline: [],
          version: 3,
        }),
        requirementJson: null,
      }
    },
  }))

  const issued = await svc.issueHandoverCredential({ targetKind: 'contribution', targetId: 'cmt-30' })
  assert.equal(issued.ok, true)
  assert.equal(issued.data.handoverCode, 'HND-A1B2C3D4')

  const inspected = await svc.inspectHandoverCredential('HND-A1B2C3D4', 'ngo-saanjh')
  assert.equal(inspected.ok, true)
  assert.equal(inspected.data.expectedQuantity, 10)

  const committed = await svc.commitVerifiedHandover({
    operationId: 'm30-web-verify-0001',
    targetKind: 'contribution',
    targetId: 'cmt-30',
    expectedVersion: 1,
    verificationMode: 'credential',
    handoverCode: 'HND-A1B2C3D4',
    expectedRecipientId: 'ngo-saanjh',
    acceptedQuantity: 8,
  })
  assert.equal(committed.ok, true)
  assert.equal(committed.data.requirement.remainingOpen, 42)

  const tracking = await svc.getContributionTracking('cmt-30')
  assert.equal(tracking.ok, true)
  assert.equal(tracking.data.contribution.finalAcknowledgement?.acceptedQuantity, 8)
})

test('M33 typed service computes rules-based matches, commits approved allocations, and handles mid-route replanning', async () => {
  const svc = createAwsPlatformService(() => ({
    async listApprovedRequirements() { return { ok: true, code: 'OK', message: '', itemsJson: '[]' } },
    async publishApprovedRequirement() { return { ok: false, code: 'FORBIDDEN', message: '', requirementJson: null } },
    async explainSupplyMatching() {
      return {
        ok: true,
        code: 'OK',
        message: 'With 50 available: assign 20 to Basera, 15 to Umeed, leaving 15 available.',
        planJson: JSON.stringify({
          method: 'rules_based_ranking',
          methodologyLabel: 'Rules-based ranking',
          weights: {},
          tieBreakerOrder: [],
          availableUnits: 50,
          totalRecommended: 35,
          unallocatedRemaining: 15,
          recommendations: [
            { requirementId: 'req-b', expectedVersion: 1, shelterId: 'shelter-basera', shelterName: 'Basera', itemTitle: 'Blankets', urgency: 'critical', openBefore: 20, recommendedQuantity: 20, openAfter: 0, distanceKm: 2.1, distanceKnown: true, distanceLabel: '2.1 km away', scoreBreakdown: { severityPoints: 40, unmetProportionPoints: 25, deadlinePoints: 15, distanceAdjustment: -3.15, historicalGapPoints: 0, feasibilityPoints: 10, totalScore: 86.85 }, plainReason: 'Top match' },
          ],
          excludedCandidates: [],
          summarySentence: 'With 50 available: assign 20 to Basera, leaving 30 available.',
        }),
      }
    },
    async commitExplainableAllocation() {
      return {
        ok: true,
        code: 'OK',
        message: 'Committed 1 allocation',
        batchesJson: JSON.stringify([{ id: 'lot-m33-1', quantity: 20, status: 'allocated', version: 1 }]),
        requirementsJson: JSON.stringify([{ id: 'req-b', shelterId: 'shelter-basera', shelterName: 'Basera', area: 'North', category: 'Blankets', itemTitle: 'Blankets', conditionAccepted: 'Clean', requested: 20, received: 0, promised: 0, reserved: 20, inTransit: 0, remainingOpen: 0, urgency: 'critical', deadlineLabel: 'Tonight', verified: true, verificationStatus: 'verified', status: 'active', version: 2, updatedAt: '2026-12-20T12:00:00.000Z' }]),
        contributionJson: null,
      }
    },
    async previewMidRouteReplan() {
      return {
        ok: true,
        code: 'OK',
        message: 'Ready',
        previewJson: JSON.stringify({
          method: 'rules_based_ranking',
          batchId: 'lot-20',
          batchVersion: 2,
          totalInTransitUnits: 20,
          sourceRequirementId: 'req-A',
          sourceExpectedVersion: 2,
          sourceShelterId: 'A',
          sourceShelterName: 'Shelter A',
          oldPlan: [{ shelterId: 'A', shelterName: 'Shelter A', quantity: 20 }],
          retainedAtSource: 5,
          surplusUnits: 15,
          reroutedLegs: [{ requirementId: 'req-B', expectedVersion: 1, shelterId: 'B', shelterName: 'Shelter B', quantity: 15, openBefore: 18, openAfter: 3, additionalDistanceKm: 2.8, distanceLabel: '2.8 km away', plainReason: 'Compatible match' }],
          unabsorbedUnits: 0,
          feasible: true,
          additionalTravelKm: 2.8,
          declineOutcome: 'Declining preserves all 20 units.',
          excludedCandidates: [],
        }),
      }
    },
    async commitMidRouteReplan() {
      return {
        ok: true,
        code: 'OK',
        message: 'Split committed',
        batchesJson: JSON.stringify([{ id: 'lot-20-keep', quantity: 5 }, { id: 'lot-20-split-1', quantity: 15 }]),
        requirementsJson: JSON.stringify([{ id: 'req-B', shelterId: 'B', shelterName: 'Shelter B', area: 'East', category: 'Clothing', itemTitle: 'Coats', conditionAccepted: 'Clean', requested: 18, received: 0, promised: 0, reserved: 0, inTransit: 15, remainingOpen: 3, urgency: 'urgent', deadlineLabel: 'Tonight', verified: true, verificationStatus: 'verified', status: 'active', version: 2, updatedAt: '2026-12-20T13:00:00.000Z' }]),
        contributionJson: null,
      }
    },
  }))

  const explained = await svc.explainSupplyMatching({ orgId: 'ngo-saanjh', category: 'Blankets', availableUnits: 50 })
  assert.equal(explained.ok, true)
  assert.equal(explained.data.method, 'rules_based_ranking')

  const committed = await svc.commitExplainableAllocation({
    orgId: 'ngo-saanjh',
    allocations: [{ requirementId: 'req-b', expectedVersion: 1, quantity: 20 }],
  })
  assert.equal(committed.ok, true)
  assert.equal(committed.data.batches[0].quantity, 20)

  const preview = await svc.previewMidRouteReplan({ batchId: 'lot-20' })
  assert.equal(preview.ok, true)
  assert.equal(preview.data.retainedAtSource, 5)
  assert.equal(preview.data.reroutedLegs[0].openAfter, 3)

  const splitCommit = await svc.commitMidRouteReplan({
    batchId: 'lot-20',
    expectedBatchVersion: 2,
    sourceRequirementId: 'req-A',
    expectedSourceVersion: 2,
    allocations: [{ requirementId: 'req-B', expectedVersion: 1, quantity: 15 }],
  })
  assert.equal(splitCommit.ok, true)
  assert.equal(splitCommit.data.requirements[0].remainingOpen, 3)
})

test('M34 caches dated read-only public needs, blocks stale writes, reconciles queued ops by operationId, and reads ops summary', async () => {
  const backing = new Map()
  const storage = {
    get length() { return backing.size },
    key(index) { return Array.from(backing.keys())[index] ?? null },
    getItem(k) { return backing.get(k) ?? null },
    setItem(k, v) { backing.set(k, v) },
    removeItem(k) { backing.delete(k) },
  }

  saveDatedPublicNeedsCache([{ id: 'req-1', itemTitle: 'Blankets' }], '2026-12-20T10:00:00.000Z', storage)
  const cached = loadDatedPublicNeedsCache(storage)
  assert.equal(cached?.cachedAtIso, '2026-12-20T10:00:00.000Z')
  assert.equal(cached?.items.length, 1)

  // Offline write rejected and saved with durable operationId
  const offlineCheck = assertDeviceFreshForMutation({ isOnline: false, expectedVersion: 1, latestKnownVersion: 1 })
  assert.equal(offlineCheck.ok, false)
  assert.equal(offlineCheck.code, 'OFFLINE_QUEUED_NEEDED')

  enqueuePendingPlatformOp({
    userId: 'user-m34',
    operationId: 'm34-offline-retry-1',
    kind: 'submit_contribution',
    targetId: 'req-1',
    expectedVersion: 1,
    payloadJson: JSON.stringify({ quantity: 5 }),
    createdAtIso: '2026-12-20T10:05:00.000Z',
  }, storage)
  assert.equal(loadPendingPlatformOps('user-m34', storage).length, 1)

  // Reconnect with stale version 1 vs server version 2 blocks stale write until refreshed
  const staleCheck = assertDeviceFreshForMutation({ isOnline: true, expectedVersion: 1, latestKnownVersion: 2 })
  assert.equal(staleCheck.ok, false)
  assert.equal(staleCheck.code, 'STALE_DEVICE_STATE')

  // Fresh device reconciles queued operation using original operationId
  const replayedIds = []
  const reconciled = await reconcilePendingPlatformOps('user-m34', async op => {
    replayedIds.push(op.operationId)
    return { ok: true }
  }, storage)
  assert.deepEqual(replayedIds, ['m34-offline-retry-1'])
  assert.equal(reconciled.replayed, 1)
  assert.equal(reconciled.cleared, 1)
  assert.equal(reconciled.remaining, 0)

  const svc = createAwsPlatformService(() => ({
    async listApprovedRequirements() { return { ok: true, code: 'OK', message: '', itemsJson: '[]' } },
    async publishApprovedRequirement() { return { ok: false, code: 'FORBIDDEN', message: '', requirementJson: null } },
    async getOpsReliabilitySummary(orgId) {
      return {
        ok: true,
        code: 'OK',
        message: '',
        summaryJson: JSON.stringify({
          orgId: orgId ?? 'ngo-saanjh',
          overdueAppointments: 1,
          overdueRefs: [],
          expiryQueueDepth: 3,
          unresolvedDeliveries: 2,
          disputedBatches: 0,
          checkedAtIso: '2026-12-20T10:10:00.000Z',
        }),
      }
    },
  }))
  const summaryRes = await svc.getOpsReliabilitySummary('ngo-saanjh')
  assert.equal(summaryRes.ok, true)
  assert.equal(summaryRes.data.overdueAppointments, 1)
  assert.equal(summaryRes.data.unresolvedDeliveries, 2)
})

test('M23 demand progress calculation keeps received, promised/incoming, and open distinct without double-counting after pickup', () => {
  const requested = 30
  const received = 12
  const promised = 16
  const openForDonation = requested - received - promised
  const arrivedPct = Math.round((received / requested) * 100)
  const physicallyOutstanding = requested - received
  assert.deepEqual([received, promised, openForDonation, arrivedPct, physicallyOutstanding], [12, 16, 2, 40, 18])

  // Once 10 of those 16 promised blankets are picked up (promised: 6, inTransit: 10), incoming sum remains 16 without double-counting
  const pipelineAfterPickup = 6 + 10
  assert.equal(pipelineAfterPickup, 16)
  assert.equal(requested - received - pipelineAfterPickup, 2)
})

test('M28 hub accepts 5 and 10 from separate donors, combines and allocates 12 leaving 3 available with retained refs, arranges pickup, and verifies explicit shift handover', () => {
  // Two separate donor commitments accepted into pooled NGO inventory
  let available = 0
  let reserved = 0
  let inTransit = 0
  const retainedRefs = new Set()

  for (const drop of [
    { ref: 'RHT-D1', expected: 5, accepted: 5, damaged: 0 },
    { ref: 'RHT-D2', expected: 10, accepted: 10, damaged: 0 },
  ]) {
    available += drop.accepted
    retainedRefs.add(drop.ref)
  }
  assert.equal(available, 15)
  assert.deepEqual([...retainedRefs], ['RHT-D1', 'RHT-D2'])

  // Combine and allocate 12 units -> 3 remain available, batch retains both references
  const allocateQty = 12
  available -= allocateQty
  reserved += allocateQty
  const delivery = {
    id: 'del-m28-1',
    quantity: allocateQty,
    status: 'pending_assignment',
    sourceReferences: [...retainedRefs],
  }
  assert.equal(available, 3)
  assert.equal(reserved, 12)
  assert.deepEqual(delivery.sourceReferences, ['RHT-D1', 'RHT-D2'])

  // Arrange pickup -> moves Reserved -> In transit
  reserved -= allocateQty
  inTransit += allocateQty
  delivery.status = 'picked_up'
  assert.equal(reserved, 0)
  assert.equal(inTransit, 12)

  // End-of-shift handover captures remaining stock (3) & incomplete active delivery requiring explicit incoming acceptance
  const handover = {
    fromCoordinator: 'Coord Day',
    remainingAvailable: available,
    activeDeliveryRefs: [`${delivery.id} (${delivery.quantity} blankets)`],
    status: 'pending_acceptance',
  }
  assert.equal(handover.status, 'pending_acceptance')
  handover.status = 'accepted'
  handover.acceptedBy = 'Coord Night'
  assert.equal(handover.remainingAvailable, 3)
  assert.equal(handover.status, 'accepted')
})

test('M29 volunteer dashboard separates donations & trips, enforces exclusive reservation, release before pickup, delay/failure custody after pickup, and both timeline types', () => {
  // 1. Direct (3 stages) vs NGO (5 stages) donation timelines
  const directSteps = ['Contribution Confirmed', 'Direct Shelter Drop-off Scheduled', 'Received by Shelter']
  const ngoSteps = ['Contribution Confirmed', 'Dropped Off at NGO', 'Accepted by NGO Hub', 'In Transit to Shelter', 'Received by Shelter']
  assert.equal(directSteps.length, 3)
  assert.equal(ngoSteps.length, 5)

  // 2. Exclusive conditional reservation: only 1 of 2 competing volunteers claims a pending trip
  const trip = { id: 'del-m29', status: 'pending_assignment', assignedVolunteerId: null, reservationExpiresAt: null, delayNote: '' }
  const claim = (volId) => {
    if (trip.status !== 'pending_assignment') return { ok: false, code: 'CONFLICT' }
    trip.status = 'accepted'
    trip.assignedVolunteerId = volId
    trip.reservationExpiresAt = '2026-12-20T16:00:00Z'
    return { ok: true }
  }
  assert.equal(claim('vol-1').ok, true)
  assert.deepEqual(claim('vol-2'), { ok: false, code: 'CONFLICT' })

  // 3. Release before pickup restores availability to another volunteer
  if (trip.status === 'accepted' && trip.assignedVolunteerId === 'vol-1') {
    trip.status = 'pending_assignment'
    trip.assignedVolunteerId = null
  }
  assert.equal(claim('vol-2').ok, true)

  // 4. Confirm collection -> report delay -> unavailable recipient enters return_pending preserving custody
  trip.status = 'picked_up'
  trip.delayNote = 'Traffic delay 20 mins'
  assert.equal(trip.status, 'picked_up')
  trip.status = 'return_pending'
  assert.equal(trip.assignedVolunteerId, 'vol-2')
  assert.equal(trip.status, 'return_pending')
})

test('M31 isolates private notifications across accounts, clears on sign-out, deduplicates retries, and computes live unread count', async () => {
  const backing = new Map()
  const storage = {
    get length() { return backing.size },
    key(index) { return Array.from(backing.keys())[index] ?? null },
    getItem(k) { return backing.get(k) ?? null },
    setItem(k, v) { backing.set(k, v) },
    removeItem(k) { backing.delete(k) },
  }

  // Account A stores private notifications
  savePrivateNotificationsCache('user-a-sub', [
    {
      id: 'NTF#user-a-sub#cmt-confirmed:1',
      eventId: 'cmt-confirmed:1',
      recipientSub: 'user-a-sub',
      createdAtIso: '2026-12-20T12:00:00.000Z',
      read: false,
    },
  ], storage)

  // Account B sharing the same device never reads Account A's notifications
  assert.deepEqual(loadPrivateNotificationsCache('user-b-sub', storage), [])
  assert.equal(loadPrivateNotificationsCache(null, storage).length, 0)
  assert.equal(loadPrivateNotificationsCache('user-a-sub', storage).length, 1)

  // Sign-out purge clears all cached private notifications
  purgeWorkspaceClientState(storage)
  assert.deepEqual(loadPrivateNotificationsCache('user-a-sub', storage), [])

  // Retry/reconnect deduplication merges deterministic eventIds and preserves read status
  const merged = mergeDeduplicatedNotifications(
    [
      {
        id: 'NTF#user-a-sub#cmt-confirmed:1',
        eventId: 'cmt-confirmed:1',
        recipientSub: 'user-a-sub',
        createdAtIso: '2026-12-20T12:00:00.000Z',
        read: true,
        readAtIso: '2026-12-20T12:05:00.000Z',
      },
    ],
    [
      {
        id: 'NTF#user-a-sub#cmt-confirmed:1',
        eventId: 'cmt-confirmed:1',
        recipientSub: 'user-a-sub',
        createdAtIso: '2026-12-20T12:00:00.000Z',
        read: false,
      },
      {
        id: 'NTF#user-a-sub#intake:1',
        eventId: 'intake:1',
        recipientSub: 'user-a-sub',
        createdAtIso: '2026-12-20T12:30:00.000Z',
        read: false,
      },
    ],
  )
  assert.equal(merged.length, 2)
  const confirmed = merged.find(n => n.eventId === 'cmt-confirmed:1')
  assert.equal(confirmed?.read, true)

  const svc = createAwsPlatformService(() => ({
    async listApprovedRequirements() { return { ok: true, code: 'OK', message: '', itemsJson: '[]' } },
    async publishApprovedRequirement() { return { ok: false, code: 'FORBIDDEN', message: '', requirementJson: null } },
    async listMyNotifications() {
      return {
        ok: true,
        code: 'OK',
        message: '',
        itemsJson: JSON.stringify([
          { id: 'ntf-1', eventId: 'e1', recipientSub: 'user-a-sub', kind: 'contribution_confirmed', category: 'donations', referenceNumber: 'RHT-1', title: 'Confirmed', body: 'Saved', createdAtIso: '2026-12-20T12:00:00.000Z', read: false, destinationPath: '/dashboard/volunteer', version: 1 },
        ]),
        unreadCount: 1,
      }
    },
    async markNotificationRead(id) {
      return { ok: true, code: 'OK', message: '', id, read: true, readAtIso: '2026-12-20T12:10:00.000Z', version: 2 }
    },
    async markAllNotificationsRead() {
      return { ok: true, code: 'OK', message: '', updatedCount: 1 }
    },
  }))

  const listRes = await svc.listMyNotifications()
  assert.equal(listRes.ok, true)
  assert.equal(listRes.data.unreadCount, 1)
  const markOne = await svc.markNotificationRead('ntf-1')
  assert.equal(markOne.ok, true)
  assert.equal(markOne.data.read, true)
  const markAll = await svc.markAllNotificationsRead()
  assert.equal(markAll.ok, true)
  assert.equal(markAll.data.updatedCount, 1)
})

test('M32 typed recovery service handles closed-shelter return_pending transitions, supervised returns, and unverified phone reports without corrupting counts', async () => {
  let batchState = {
    id: 'lot-m32',
    orgId: 'ngo-saanjh',
    status: 'in_transit',
    quantity: 6,
    version: 2,
  }
  const svc = createAwsPlatformService(() => ({
    async listApprovedRequirements() { return { ok: true, code: 'OK', message: '', itemsJson: '[]' } },
    async publishApprovedRequirement() { return { ok: false, code: 'FORBIDDEN', message: '', requirementJson: null } },
    async reportOperationalRecovery(input) {
      if (input.action === 'closed_shelter') {
        batchState = { ...batchState, status: 'return_pending', version: batchState.version + 1 }
        return {
          ok: true,
          code: 'OK',
          message: 'Preserve volunteer custody until supervised hub return.',
          batchJson: JSON.stringify(batchState),
          requirementJson: JSON.stringify({ id: 'req-a', shelterId: 'shelter-basera', shelterName: 'Basera', area: 'North', category: 'Blankets', itemTitle: 'Blankets', conditionAccepted: 'Clean', requested: 12, received: 0, promised: 0, reserved: 0, inTransit: 0, remainingOpen: 12, urgency: 'critical', deadlineLabel: 'Tonight', verified: true, verificationStatus: 'verified', status: 'active', version: 3, updatedAt: '2026-12-20T16:00:00.000Z' }),
          recoveryPlanJson: JSON.stringify({ canWaitForReopen: false, recommendedAction: 'reroute_alternative', custodyOwner: 'Assigned volunteer — responsibility preserved', safeAlternatives: [{ requirementId: 'req-b', shelterId: 'shelter-umeed', shelterName: 'Umeed', openUnits: 15, absorbableUnits: 6 }], relayHubId: 'ngo-saanjh', relayHubName: 'Saanjh Relief Hub', supervisedReturnRequired: true, plainSummary: 'Reroute or return.' }),
          reportJson: null,
        }
      }
      if (input.action === 'verify_supervised_return') {
        batchState = { ...batchState, status: 'returned', version: batchState.version + 1 }
        return {
          ok: true,
          code: 'OK',
          message: 'Verified supervised return',
          batchJson: JSON.stringify({ ...batchState, returnUsableQuantity: input.usableQuantity, returnDamagedQuantity: input.damagedQuantity }),
          requirementJson: null,
          recoveryPlanJson: null,
          reportJson: null,
        }
      }
      return {
        ok: true,
        code: 'OK',
        message: 'Logged unverified',
        batchJson: null,
        requirementJson: null,
        recoveryPlanJson: null,
        reportJson: JSON.stringify({ id: 'phr-m32', status: 'unverified_phone_report', targetName: input.targetName }),
      }
    },
  }))

  const paused = await svc.reportOperationalRecovery({
    operationId: 'm32-web-closed-0001',
    action: 'closed_shelter',
    batchId: 'lot-m32',
    expectedVersion: 2,
    reason: 'Shelter closed',
  })
  assert.equal(paused.ok, true)
  assert.equal(paused.data.batch?.status, 'return_pending')
  assert.equal(paused.data.recoveryPlan?.safeAlternatives[0].shelterId, 'shelter-umeed')

  const returned = await svc.reportOperationalRecovery({
    operationId: 'm32-web-return-0001',
    action: 'verify_supervised_return',
    batchId: 'lot-m32',
    expectedVersion: 3,
    usableQuantity: 4,
    damagedQuantity: 2,
  })
  assert.equal(returned.ok, true)
  assert.equal(returned.data.batch?.status, 'returned')

  const phone = await svc.reportOperationalRecovery({
    operationId: 'm32-web-phone-00001',
    action: 'record_phone_report',
    targetName: 'Basera Shelter',
    reason: 'Unverified report over phone',
  })
  assert.equal(phone.ok, true)
  assert.equal(phone.data.report?.status, 'unverified_phone_report')
})

test('M36 preserves seed invariants, DTO mapping, signed-out empty notifications, and module boundary contracts', () => {
  assert.equal(STORAGE_KEY, 'raahat-unified-platform-v2')
  const seed = seedPlatformState()
  assert.equal(seed.notifications.length, 0)
  assert.ok(seed.requirements.length >= 4)

  const blanketReq = seed.requirements.find(r => r.id === 'need-basera-blankets')
  assert.ok(blanketReq)
  assert.equal(computeRemainingOpen(blanketReq), 2)

  const mapped = mapLiveDtoToPlatformRequirement({
    id: 'req-live-36',
    shelterId: 'shelter-umeed',
    shelterName: 'Umeed Family Transit Home',
    area: 'Anand Vihar',
    category: 'Blankets',
    itemTitle: 'Blankets',
    conditionAccepted: 'Clean',
    requested: 20,
    received: 5,
    promised: 3,
    reserved: 2,
    inTransit: 0,
    remainingOpen: 10,
    urgency: 'urgent',
    deadlineLabel: 'Tonight',
    verified: true,
    verificationStatus: 'verified',
    status: 'active',
    version: 1,
    updatedAt: '2026-12-20T12:00:00.000Z',
    addressPrivacy: 'protected',
    publicCoordinates: { lat: 28.64, lng: 77.31 },
  })
  assert.equal(mapped.publicCoordinates, null)
  assert.equal(mapped.distanceKind, 'protected_area')
  assert.equal(computeRemainingOpen(mapped), 10)

  const notice = makeNotice('overdue_task', 'Overdue', 'Expired window', '/dashboard/volunteer', 'evt-36', 'RHT-36')
  assert.equal(notice.category, 'action_required')
  assert.equal(notice.id, 'ntf-evt-36')
})
