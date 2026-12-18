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
  clearScopedDispatchStorage,
  commandFingerprint,
  loadScopedDraft,
  loadScopedPendingCommand,
  loadScopedSnapshotCache,
  saveScopedDraft,
  saveScopedPendingCommand,
  saveScopedSnapshotCache,
} from '../src/lib/dispatch-recovery.ts'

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

test('M9B scoped dispatch recovery isolates cache/pending commands across shared-phone users and wipes on sign-out', () => {
  const store = new Map()
  const memStorage = {
    getItem: key => (store.has(key) ? store.get(key) : null),
    setItem: (key, val) => store.set(key, String(val)),
    removeItem: key => store.delete(key),
  }

  const snapA = { version: 7, canRegister: false, canVolunteer: true, shelters: [], routes: [] }
  const cmdA = {
    action: 'pickup',
    version: 7,
    bundleId: 'BR-001',
    shelterId: 'A',
    operationId: 'op-1234-5678-9012-3456',
  }

  saveScopedSnapshotCache('vol-1', 'RUN#BR-001', snapA, 1700000000000, memStorage)
  saveScopedPendingCommand('vol-1', 'RUN#BR-001', cmdA, 1700000001000, memStorage)
  saveScopedDraft('vol-1', 'RUN#BR-001', 'Gate 2 landmark verified', memStorage)

  // Reload as same user restores cache, draft, and exact operationId + unchanged fingerprint
  const loadedSnapA = loadScopedSnapshotCache('vol-1', 'RUN#BR-001', memStorage)
  assert.equal(loadedSnapA.snapshot.version, 7)
  const loadedPendingA = loadScopedPendingCommand('vol-1', 'RUN#BR-001', memStorage)
  assert.equal(loadedPendingA.command.operationId, 'op-1234-5678-9012-3456')
  assert.equal(loadedPendingA.fingerprint, commandFingerprint(cmdA))
  assert.equal(loadScopedDraft('vol-1', 'RUN#BR-001', memStorage), 'Gate 2 landmark verified')

  // Second user logging in on the same device sees zero cached trip, zero pending command, zero draft
  assert.equal(loadScopedSnapshotCache('vol-2', 'RUN#BR-001', memStorage), null)
  assert.equal(loadScopedPendingCommand('vol-2', 'RUN#BR-001', memStorage), null)
  assert.equal(loadScopedDraft('vol-2', 'RUN#BR-001', memStorage), '')

  // Different run key also stays isolated
  assert.equal(loadScopedSnapshotCache('vol-1', 'RUN#SHIFT-2', memStorage), null)

  // Tampered pending command input (fingerprint mismatch) is rejected instead of replayed
  const keyPendingA = 'raahat-dispatch-pending-v2:vol-1'
  const rawTampered = JSON.parse(memStorage.getItem(keyPendingA))
  rawTampered.command.bundleId = 'BR-999'
  memStorage.setItem(keyPendingA, JSON.stringify(rawTampered))
  assert.equal(loadScopedPendingCommand('vol-1', 'RUN#BR-001', memStorage), null)

  // Sign-out wipes scoped cache, pending record, and draft cleanly
  clearScopedDispatchStorage('vol-1', memStorage)
  assert.equal(loadScopedSnapshotCache('vol-1', 'RUN#BR-001', memStorage), null)
  assert.equal(loadScopedDraft('vol-1', 'RUN#BR-001', memStorage), '')
})
