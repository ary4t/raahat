import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  IN_TRANSIT_ESCALATION_MS,
  RESERVATION_TTL_MS,
  applyAction,
  computeClaimExpiry,
  computeInTransitElapsedMinutes,
  counts,
  initialState,
  isInTransitLate,
  isReservationExpired,
  resolveReservationTtlMs,
} from '../src/workflow.ts'

const at = '2026-12-17T14:30:00Z'
const fixtureAction = (type, quantity = 20, item = 'BLANKET') => ({ type, quantity, item })

function commit(state, action) {
  const result = applyAction(state, action, at)
  assert.equal(result.ok, true, result.message)
  return result.state
}

function setup(item = 'BLANKET', requested = 20) {
  const stocked = commit(initialState, fixtureAction('register', 20))
  return commit(stocked, fixtureAction('request', requested, item))
}

test('the complete run conserves all 20 blankets and counts receipt once', () => {
  let state = setup()
  const tally = () => {
    const { available, reserved, inTransit, received, incoming, needed } = counts(state)
    assert.equal(available + reserved + inTransit + received, 20)
    return [available, reserved, inTransit, received, incoming, needed]
  }
  assert.deepEqual(tally(), [20, 0, 0, 0, 0, 20])
  state = commit(state, { type: 'claim' })
  assert.deepEqual(tally(), [0, 20, 0, 0, 20, 0])
  state = commit(state, { type: 'pickup' })
  assert.deepEqual(tally(), [0, 0, 20, 0, 20, 0])
  state = commit(state, { type: 'receive' })
  assert.deepEqual(tally(), [0, 0, 0, 20, 0, 0])
  assert.deepEqual(state.events.map(({ actor }) => actor), [
    'Coordinator', 'Shelter manager', 'Volunteer', 'Volunteer', 'Shelter manager',
  ])
  assert.equal(applyAction(state, { type: 'receive' }, at).ok, false)
})

test('registration and requests reject invalid quantities', () => {
  for (const quantity of [-1, 0, 1.5, Infinity, NaN]) {
    for (const type of ['register', 'request']) {
      assert.equal(applyAction(initialState, fixtureAction(type, quantity), at).ok, false)
    }
  }
  assert.equal(initialState.events.length, 0)
})

test('claims require a matching request with room for the entire bundle', () => {
  for (const state of [setup('JACKET:ADULT:M'), setup('BLANKET', 19)]) {
    assert.equal(applyAction(state, { type: 'claim' }, at).ok, false)
    assert.equal(counts(state).available, 20)
  }
  const jacket = commit(initialState, fixtureAction('register', 20, 'JACKET:ADULT:M'))
  const wrongSize = commit(jacket, fixtureAction('request', 20, 'JACKET:ADULT:L'))
  assert.equal(applyAction(wrongSize, { type: 'claim' }, at).ok, false)
})

test('pickup requires a reservation and cannot be repeated', () => {
  const stocked = setup()
  assert.equal(applyAction(stocked, { type: 'pickup' }, at).ok, false)
  const reserved = commit(stocked, { type: 'claim' })
  assert.equal(applyAction(reserved, { type: 'claim' }, at).ok, false)
  assert.equal(applyAction(reserved, { type: 'receive' }, at).ok, false)
  const collected = commit(reserved, { type: 'pickup' })
  assert.equal(applyAction(collected, { type: 'pickup' }, at).ok, false)
  assert.equal(applyAction(collected, { type: 'release' }, at).ok, false)
  assert.equal(counts(collected).inTransit, 20)
})

test('releasing a reservation restores available stock and unmet demand', () => {
  const reserved = commit(setup(), { type: 'claim' })
  const released = commit(reserved, { type: 'release' })
  assert.equal(counts(released).available, 20)
  assert.equal(counts(released).incoming, 0)
  assert.equal(counts(released).needed, 20)
  assert.equal(commit(released, { type: 'claim' }).bundle.status, 'reserved')
})

test('failed handoff enters return-pending and physical return verification conserves usable and damaged units', () => {
  const transit = commit(commit(setup(), { type: 'claim' }), { type: 'pickup' })
  const pending = commit(transit, { type: 'reportFailedHandoff', reason: 'Shelter closed' })
  assert.equal(pending.bundle.status, 'return-pending')
  assert.equal(counts(pending).returnPending, 20)
  assert.equal(counts(pending).incoming, 0)
  assert.equal(counts(pending).needed, 20)

  assert.equal(applyAction(pending, { type: 'receive' }, at).ok, false)
  assert.equal(applyAction(pending, { type: 'verifyReturn', returnedQuantity: 21 }, at).ok, false)

  const verified = commit(pending, { type: 'verifyReturn', returnedQuantity: 17 })
  assert.equal(verified.bundle.status, 'available')
  assert.equal(counts(verified).available, 17)
  assert.equal(counts(verified).damaged, 3)
  assert.equal(counts(verified).returnPending, 0)
})

test('smart item matching blocks jacket size mismatches and preserves request urgency', () => {
  const childJackets = commit(initialState, { type: 'register', item: 'JACKET:CHILD:S', quantity: 20 })
  const adultReq = commit(childJackets, { type: 'request', item: 'JACKET:ADULT:L', quantity: 20, urgency: 'CRITICAL' })
  const blocked = applyAction(adultReq, { type: 'claim' }, at)
  assert.equal(blocked.ok, false)
  assert.match(blocked.message, /Child jackets \(S\).*Adult jackets \(L\)/)

  const exactReq = commit(childJackets, { type: 'request', item: 'JACKET:CHILD:S', quantity: 25, urgency: 'CRITICAL' })
  assert.equal(exactReq.request.urgency, 'CRITICAL')
  const claimed = commit(exactReq, { type: 'claim' })
  assert.equal(claimed.bundle.status, 'reserved')
})

test('reservation expiry helpers enforce a strict 45-minute window', () => {
  assert.equal(RESERVATION_TTL_MS, 45 * 60 * 1000)
  const claimedAt = '2026-12-17T14:30:00.000Z'
  const expiresAt = computeClaimExpiry(claimedAt)
  assert.equal(expiresAt, '2026-12-17T15:15:00.000Z')
  assert.equal(isReservationExpired(expiresAt, '2026-12-17T15:14:59.999Z'), false)
  assert.equal(isReservationExpired(expiresAt, '2026-12-17T15:15:00.000Z'), true)
  assert.equal(isReservationExpired(undefined, '2026-12-17T15:15:00.000Z'), false)

  // Configurable trial TTL & late in-transit escalation check
  const trialTtlMs = resolveReservationTtlMs(15)
  assert.equal(trialTtlMs, 15 * 60 * 1000)
  assert.equal(resolveReservationTtlMs('invalid'), RESERVATION_TTL_MS)
  assert.equal(computeClaimExpiry(claimedAt, trialTtlMs), '2026-12-17T14:45:00.000Z')

  const pickedUpAt = '2026-12-17T15:00:00.000Z'
  assert.equal(isInTransitLate(pickedUpAt, '2026-12-17T15:44:59.000Z'), false)
  assert.equal(isInTransitLate(pickedUpAt, '2026-12-17T15:45:00.000Z', IN_TRANSIT_ESCALATION_MS), true)
  assert.equal(computeInTransitElapsedMinutes(pickedUpAt, '2026-12-17T15:52:00.000Z'), 52)
})
