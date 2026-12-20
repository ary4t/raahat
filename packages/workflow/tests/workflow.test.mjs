import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  RESERVATION_TTL_MS,
  VOLUNTEER_PROBLEM_OPTIONS,
  applyAction,
  assessClosedShelterRecovery,
  buildCoordinatorAllocationPlan,
  buildMidRouteReplanPreview,
  buildProblemsRequiringAttention,
  computeClaimExpiry,
  computeDemandAccounting,
  computeDonorAppointmentDeadline,
  computeOriginDistance,
  computeVolunteerPickupDeadline,
  counts,
  encodeGeohash,
  evaluateDestinationSchedule,
  formatDistanceLabel,
  haversineKm,
  initialState,
  isDeadlineExpired,
  isReservationExpired,
  neighborGeohashes,
  resolveManualOrigin,
  validateSelectedSlot,
  validateShiftCarryForwardConsistency,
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

test('reservation expiry helpers enforce a strict configurable hold window (default 45m)', () => {
  assert.equal(RESERVATION_TTL_MS, 45 * 60 * 1000)
  const claimedAt = '2026-12-17T14:30:00.000Z'
  const expiresAt = computeClaimExpiry(claimedAt)
  assert.equal(expiresAt, '2026-12-17T15:15:00.000Z')
  assert.equal(computeClaimExpiry(claimedAt, 15), '2026-12-17T14:45:00.000Z')
  assert.equal(isReservationExpired(expiresAt, '2026-12-17T15:14:59.999Z'), false)
  assert.equal(isReservationExpired(expiresAt, '2026-12-17T15:15:00.000Z'), true)
  assert.equal(isReservationExpired(undefined, '2026-12-17T15:15:00.000Z'), false)
})

test('M25 enforces Asia/Kolkata 3:03 PM slot cutoff, midnight rollover, closed Sunday, and capacity alternatives even under UTC clock', () => {
  // 09:33 UTC == 3:03 PM IST (15:03 Asia/Kolkata) on Sunday 20 Dec 2026
  const at303PmIst = '2026-12-20T09:33:00.000Z'
  const saanjh = evaluateDestinationSchedule({ destinationId: 'ngo-saanjh', nowIso: at303PmIst, dayCount: 4 })
  assert.equal(saanjh.timeZone, 'Asia/Kolkata')
  assert.equal(saanjh.nowDateIso, '2026-12-20')

  const todayMorning = saanjh.days[0].slots.find(s => s.slotId === 'morning')
  const todayAfternoon = saanjh.days[0].slots.find(s => s.slotId === 'afternoon')
  assert.equal(todayMorning?.available, false)
  assert.equal(todayMorning?.reason, 'past_cutoff')
  assert.equal(todayAfternoon?.available, true)
  assert.equal(saanjh.earliestFeasible?.dateIso, '2026-12-20')
  assert.equal(saanjh.earliestFeasible?.slotId, 'afternoon')

  // Validate rejecting a stale 10 AM - 1 PM booking at 3:03 PM IST
  const staleCheck = validateSelectedSlot({
    destinationId: 'ngo-saanjh',
    slotDate: '2026-12-20',
    slotTime: 'Morning · 10:00 AM – 1:00 PM',
    nowIso: at303PmIst,
  })
  assert.equal(staleCheck.ok, false)
  assert.equal(staleCheck.code, 'CONFLICT')
  assert.equal(staleCheck.alternative?.slotId, 'afternoon')

  // Midnight boundary: 18:35 UTC on Dec 20 == 00:05 AM IST on Dec 21
  const atIstMidnight = '2026-12-20T18:35:00.000Z'
  const midnightSched = evaluateDestinationSchedule({ destinationId: 'ngo-saanjh', nowIso: atIstMidnight, dayCount: 2 })
  assert.equal(midnightSched.nowDateIso, '2026-12-21')
  assert.equal(midnightSched.days[0].dateIso, '2026-12-21')

  // Closed day (ngo-asha-kiran is closed on Sunday 2026-12-20) -> earliest skips to Monday 2026-12-21
  const closedSun = evaluateDestinationSchedule({ destinationId: 'ngo-asha-kiran', nowIso: at303PmIst, dayCount: 3 })
  assert.equal(closedSun.days[0].closed, true)
  assert.equal(closedSun.earliestFeasible?.dateIso, '2026-12-21')

  // Full slot capacity rejects booking & returns earliest alternative
  const fullCheck = validateSelectedSlot({
    destinationId: 'ngo-saanjh',
    slotDate: '2026-12-20',
    slotTime: 'Afternoon · 2:00 PM – 5:00 PM',
    nowIso: at303PmIst,
    bookedBySlotKey: { '2026-12-20#afternoon': 6 },
  })
  assert.equal(fullCheck.ok, false)
  assert.equal(fullCheck.code, 'CONFLICT')
  assert.equal(fullCheck.alternative?.slotId, 'evening')
})

test('M26 demand accounting verifies single-counting sequence, disputed hold, surplus, and IST cutoffs', () => {
  const seq = [
    { requested: 50, received: 0, promised: 0, reserved: 0, inTransit: 0 },
    { requested: 50, received: 0, promised: 10, reserved: 0, inTransit: 0 },
    { requested: 50, received: 0, promised: 30, reserved: 0, inTransit: 0 },
    { requested: 50, received: 8, promised: 20, reserved: 0, inTransit: 0 },
    { requested: 50, received: 8, promised: 0, reserved: 0, inTransit: 0 },
    { requested: 50, received: 8, promised: 0, reserved: 15, inTransit: 0 },
    { requested: 50, received: 8, promised: 0, reserved: 0, inTransit: 15 },
    { requested: 50, received: 23, promised: 0, reserved: 0, inTransit: 0 },
  ].map(computeDemandAccounting)

  assert.deepEqual(
    seq.map(s => [s.summaryTuple.received, s.summaryTuple.incoming, s.summaryTuple.open]),
    [
      [0, 0, 50],
      [0, 10, 40],
      [0, 30, 20],
      [8, 20, 22],
      [8, 0, 42],
      [8, 15, 27],
      [8, 15, 27],
      [23, 0, 27],
    ],
  )

  const disputed = computeDemandAccounting({ requested: 50, received: 20, promised: 0, reserved: 0, inTransit: 0, disputed: 3 })
  assert.equal(disputed.disputedCoverage, 3)
  assert.equal(disputed.openContributionCapacity, 27)
  const released = computeDemandAccounting({ requested: 50, received: 20, promised: 0, reserved: 0, inTransit: 0, disputed: 0 })
  assert.equal(released.openContributionCapacity, 30)

  const demandCut = computeDemandAccounting({ requested: 25, received: 8, promised: 10, reserved: 15, inTransit: 0, disputed: 0 })
  assert.equal(demandCut.openContributionCapacity, 0)
  assert.equal(demandCut.surplusCoverage, 8)

  // Evening slot ends at 20:00 IST + 60 min grace = 21:00 IST = 15:30:00Z
  const deadline = computeDonorAppointmentDeadline('2026-12-20', 20 * 60)
  assert.equal(deadline, '2026-12-20T15:30:00.000Z')
  assert.equal(isDeadlineExpired(deadline, '2026-12-20T15:29:59.000Z'), false)
  assert.equal(isDeadlineExpired(deadline, '2026-12-20T15:30:00.000Z'), true)

  const volDeadline = computeVolunteerPickupDeadline('2026-12-20T10:00:00.000Z')
  assert.deepEqual(volDeadline, {
    holdExpiresAt: '2026-12-20T10:45:00.000Z',
    graceExpiresAt: '2026-12-20T11:00:00.000Z',
  })
})

test('M33 rules-based supply matching excludes incompatible candidates, leaves remainder, handles missing distances, and computes mid-route splits', () => {
  const plan = buildCoordinatorAllocationPlan(
    {
      availableUnits: 50,
      category: 'Blankets',
      condition: 'gently_used_clean',
      earliestArrivalHours: 4,
    },
    [
      {
        requirementId: 'req-basera',
        version: 1,
        shelterId: 'shelter-basera',
        shelterName: 'Basera Night Shelter',
        category: 'Blankets',
        itemTitle: 'Heavy blankets',
        conditionAccepted: 'Clean gently used',
        requested: 20,
        received: 0,
        promised: 0,
        reserved: 0,
        inTransit: 0,
        urgency: 'critical',
        status: 'active',
        distanceKm: 2.1,
      },
      {
        requirementId: 'req-umeed',
        version: 1,
        shelterId: 'shelter-umeed',
        shelterName: 'Umeed Family Transit Home',
        category: 'Blankets',
        itemTitle: 'Warm blankets',
        conditionAccepted: 'Clean',
        requested: 15,
        received: 0,
        promised: 0,
        reserved: 0,
        inTransit: 0,
        urgency: 'urgent',
        status: 'active',
        distanceKm: null, // missing distance explicitly explained
      },
      {
        requirementId: 'req-food-sealed',
        version: 1,
        shelterId: 'shelter-seva',
        shelterName: 'Seva Sadan',
        category: 'Food',
        itemTitle: 'Ration kits',
        conditionAccepted: 'Commercially sealed only',
        requested: 25,
        received: 0,
        promised: 0,
        reserved: 0,
        inTransit: 0,
        urgency: 'critical',
        status: 'active',
      },
      {
        requirementId: 'req-paused',
        version: 1,
        shelterId: 'shelter-paused',
        shelterName: 'Paused Shelter',
        category: 'Blankets',
        itemTitle: 'Blankets',
        conditionAccepted: 'Clean',
        requested: 10,
        received: 0,
        promised: 0,
        reserved: 0,
        inTransit: 0,
        urgency: 'critical',
        status: 'paused',
      },
    ],
  )

  assert.equal(plan.method, 'rules_based_ranking')
  assert.equal(plan.recommendations.length, 2)
  assert.equal(plan.recommendations[0].shelterId, 'shelter-basera')
  assert.equal(plan.recommendations[0].recommendedQuantity, 20)
  assert.equal(plan.recommendations[1].shelterId, 'shelter-umeed')
  assert.equal(plan.recommendations[1].recommendedQuantity, 15)
  assert.equal(plan.recommendations[1].distanceKnown, false)
  assert.match(plan.recommendations[1].distanceLabel, /Distance data unavailable/)
  assert.equal(plan.unallocatedRemaining, 15)
  assert.equal(plan.excludedCandidates.length, 2)

  // Mid-route demand reduction: 20 travelling to A -> A cuts to 5 -> B needs 18 -> keep 5, reroute 15, leaving 3 open at B
  const split = buildMidRouteReplanPreview({
    batchId: 'lot-m33',
    batchVersion: 1,
    totalInTransitUnits: 20,
    sourceNeed: {
      requirementId: 'req-A',
      version: 2,
      shelterId: 'A',
      shelterName: 'Shelter A',
      category: 'Blankets',
      itemTitle: 'Blankets',
      conditionAccepted: 'Clean',
      requested: 5,
      received: 0,
      promised: 0,
      reserved: 0,
      inTransit: 20,
      urgency: 'urgent',
      status: 'active',
      distanceKm: 1.4,
    },
    offer: { category: 'Blankets', condition: 'gently_used_clean' },
    otherCandidates: [
      {
        requirementId: 'req-B',
        version: 1,
        shelterId: 'B',
        shelterName: 'Shelter B',
        category: 'Blankets',
        itemTitle: 'Blankets',
        conditionAccepted: 'Clean',
        requested: 18,
        received: 0,
        promised: 0,
        reserved: 0,
        inTransit: 0,
        urgency: 'urgent',
        status: 'active',
        distanceKm: 2.8,
      },
    ],
  })
  assert.equal(split.retainedAtSource, 5)
  assert.equal(split.surplusUnits, 15)
  assert.equal(split.feasible, true)
  assert.equal(split.reroutedLegs[0].quantity, 15)
  assert.equal(split.reroutedLegs[0].openAfter, 3)

  // Repeat with no feasible alternative -> preserves all 20
  const infeasible = buildMidRouteReplanPreview({
    batchId: 'lot-m33',
    batchVersion: 1,
    totalInTransitUnits: 20,
    sourceNeed: {
      requirementId: 'req-A',
      version: 2,
      shelterId: 'A',
      shelterName: 'Shelter A',
      category: 'Blankets',
      itemTitle: 'Blankets',
      conditionAccepted: 'Clean',
      requested: 5,
      received: 0,
      promised: 0,
      reserved: 0,
      inTransit: 20,
      urgency: 'urgent',
      status: 'active',
    },
    offer: { category: 'Blankets', condition: 'gently_used_clean' },
    otherCandidates: [],
  })
  assert.equal(infeasible.feasible, false)
  assert.equal(infeasible.unabsorbedUnits, 15)
  assert.match(infeasible.declineOutcome, /20 units/)
})

test('M22 geohash neighbors preserve boundary points, labels straight-line vs unknown distances, and protects shelters', () => {
  const hamirpur = resolveManualOrigin('177001')
  const delhi = resolveManualOrigin('Kashmere Gate')
  const unknown = resolveManualOrigin('Nonexistent Village 999999')
  assert.ok(hamirpur && delhi)
  assert.equal(unknown, null)

  // Boundary check across precision-4 longitude seam near 77.34375 deg (North Delhi / Ghaziabad border)
  const westOfSeam = { lat: 28.65, lng: 77.342 }
  const eastOfSeam = { lat: 28.65, lng: 77.345 }
  const westHash4 = encodeGeohash(westOfSeam.lat, westOfSeam.lng, 4)
  const eastHash4 = encodeGeohash(eastOfSeam.lat, eastOfSeam.lng, 4)
  assert.notEqual(westHash4, eastHash4, 'Boundary seam points should sit in distinct geohash4 cells')
  assert.ok(neighborGeohashes(westHash4).includes(eastHash4), 'Adjacent cell list must include boundary neighbor')
  assert.ok(haversineKm(westOfSeam, eastOfSeam) < 1)

  const straight = computeOriginDistance(hamirpur.coords, delhi.coords, 'public')
  assert.equal(straight.distanceKind, 'straight_line_estimate')
  assert.ok(typeof straight.distanceKm === 'number' && straight.distanceKm > 250)
  assert.match(formatDistanceLabel(straight.distanceKm, straight.distanceKind), /straight-line/)

  const protectedDist = computeOriginDistance(hamirpur.coords, delhi.coords, 'protected')
  assert.equal(protectedDist.distanceKm, null)
  assert.equal(protectedDist.distanceKind, 'protected_area')
  assert.match(formatDistanceLabel(protectedDist.distanceKm, protectedDist.distanceKind), /address protected/)
})

test('M32 recovery rules evaluate closed-shelter cutoffs, urgency-ordered problems, unverified phone reports, and carry-forward consistency', () => {
  const beforePickupChoices = VOLUNTEER_PROBLEM_OPTIONS.filter(o => o.allowedStatuses.includes('accepted')).map(o => o.choice)
  const afterPickupChoices = VOLUNTEER_PROBLEM_OPTIONS.filter(o => o.allowedStatuses.includes('picked_up')).map(o => o.choice)
  assert.ok(beforePickupChoices.includes('cancel_before_pickup'))
  assert.ok(!afterPickupChoices.includes('cancel_before_pickup'))
  assert.ok(afterPickupChoices.includes('closed_shelter'))
  assert.ok(afterPickupChoices.includes('damaged_or_wrong'))

  // Reopens after departure cutoff -> offers authorised alternative shelter or supervised hub return
  const closedMissedCutoff = assessClosedShelterRecovery({
    sourceRequirementId: 'req-a',
    shelterName: 'Basera Night Shelter',
    category: 'Blankets',
    quantity: 10,
    reopensAtIso: '2026-12-20T22:00:00.000Z',
    departureCutoffIso: '2026-12-20T20:00:00.000Z',
    nowIso: '2026-12-20T18:00:00.000Z',
    candidates: [
      {
        requirementId: 'req-b',
        shelterId: 'shelter-umeed',
        shelterName: 'Umeed Family Transit Home',
        area: 'Anand Vihar',
        category: 'Blankets',
        status: 'active',
        verified: true,
        requested: 25,
        received: 10,
        promised: 0,
        reserved: 0,
        inTransit: 0,
      },
    ],
  })
  assert.equal(closedMissedCutoff.canWaitForReopen, false)
  assert.equal(closedMissedCutoff.recommendedAction, 'reroute_alternative')
  assert.equal(closedMissedCutoff.safeAlternatives[0].absorbableUnits, 10)
  assert.match(closedMissedCutoff.custodyOwner, /responsibility preserved/i)

  const problems = buildProblemsRequiringAttention({
    returnPendingDeliveries: [
      {
        id: 'del-9',
        itemTitle: 'Blankets',
        quantity: 6,
        shelterName: 'Basera Night Shelter',
        ngoName: 'Saanjh Relief Hub',
        assignedVolunteerName: 'Vikram',
        issueNote: 'Shelter closed at gate',
        updatedAt: 'Now',
      },
    ],
    openIssues: [
      {
        id: 'iss-1',
        category: 'missing_items',
        targetName: 'Saanjh Relief Hub',
        description: 'Minor tag issue',
        reportedBy: 'Donor',
        createdAt: 'Now',
      },
    ],
    disputedBatches: [],
    excessRequirements: [
      {
        id: 'req-a',
        itemTitle: 'Blankets',
        shelterName: 'Basera Night Shelter',
        surplusUnits: 4,
        deadlineLabel: 'Tonight',
      },
    ],
    phoneReports: [
      {
        id: 'phr-1',
        targetName: 'Umeed Shelter',
        reportedBy: 'Phone caller',
        summary: 'Reports water pipe leak near store',
        createdAt: 'Now',
        status: 'unverified_phone_report',
      },
    ],
  })
  assert.equal(problems.length, 4)
  assert.equal(problems[0].urgency, 'critical')
  assert.equal(problems[0].kind, 'closed_shelter')
  assert.ok(problems[0].safeAlternatives.length >= 2)

  const carryForward = validateShiftCarryForwardConsistency({
    deliveries: [{ status: 'return_pending' }, { status: 'picked_up' }],
    problems,
  })
  assert.equal(carryForward.returnPendingCount, 1)
  assert.equal(carryForward.activeInTransitCount, 1)
  assert.equal(carryForward.unverifiedPhoneCount, 1)
  assert.equal(carryForward.excessCount, 1)
  assert.equal(carryForward.requiresExplicitAcceptance, true)
})
