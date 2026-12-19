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
  loadCachedSnapshot,
  loadPendingCommand,
  purgeWorkspaceClientState,
  saveCachedSnapshot,
  savePendingCommand,
  stableInputDigest,
} from '../src/lib/workspace-storage.ts'
import { createAwsPlatformService } from '../src/services/aws-platform.ts'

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
