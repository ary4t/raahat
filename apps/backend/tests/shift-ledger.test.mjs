import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  applyShiftCommand,
  bootstrapOrganizationShift,
  createEmptyShiftStore,
  exportShiftHandover,
  readShiftEventsPage,
  readShiftWorkspace,
  restoreShiftStoreFromBackup,
} from '../src/shift-ledger.ts'

function exec(store, sub, cmd, at = '2026-12-19T02:00:00.000Z', orgIdHint = undefined) {
  const res = applyShiftCommand(store, sub, { ...cmd, expectedVersion: store.version }, at, orgIdHint)
  assert.equal(res.ok, true, res.message)
  return res
}

test('M10A supports multi-shift at one yard, event 101+ pagination, org isolation, multi-item requests, export and restore', () => {
  let store = createEmptyShiftStore()

  // Bootstrap Org A (North Relief) and Org B (South Aid) both using bundle label 'BR-001'
  store = bootstrapOrganizationShift(store, {
    orgId: 'org-north',
    orgName: 'North Relief Collective',
    coordinatorSub: 'coord-north',
    coordinatorName: 'Meera Coord',
    yardLocationId: 'yard-central',
    yardName: 'Central Night Yard',
    yardAddress: 'Gate 2, Kashmere Depot (restricted)',
    shiftId: 'shift-1',
    shiftLabel: 'Night Shift 1 (Dec 18)',
    at: '2026-12-18T20:00:00.000Z',
  })

  store = bootstrapOrganizationShift(store, {
    orgId: 'org-south',
    orgName: 'South Aid Partner',
    coordinatorSub: 'coord-south',
    coordinatorName: 'Kabir Lead',
    yardLocationId: 'yard-south',
    yardName: 'South Yard',
    yardAddress: 'Sector 4 Annex (restricted)',
    shiftId: 'shift-south-1',
    shiftLabel: 'South Shift 1',
    at: '2026-12-18T20:05:00.000Z',
  })

  // Org North invites Shelter Manager + Volunteer and adds Shelter X
  store = exec(store, 'coord-north', {
    action: 'addLocation',
    operationId: 'op-loc-1',
    shiftId: 'shift-1',
    locationId: 'shelter-x',
    kind: 'shelter',
    name: 'ISBT Night Shelter',
    exactAddress: 'Gate 3 Secret Lane',
    distanceKm: 1.5,
  }).store

  store = exec(store, 'coord-north', {
    action: 'inviteMember',
    operationId: 'op-mem-1',
    shiftId: 'shift-1',
    sub: 'mgr-x',
    displayName: 'Asha Manager',
    role: 'ShelterManager',
    assignedLocationIds: ['shelter-x'],
  }).store

  store = exec(store, 'coord-north', {
    action: 'inviteMember',
    operationId: 'op-mem-2',
    shiftId: 'shift-1',
    sub: 'vol-x',
    displayName: 'Arya Volunteer',
    role: 'Volunteer',
    assignedLocationIds: ['yard-central', 'shelter-x'],
  }).store

  // Register multiple lots of BLANKET at the SAME yard, plus HOT_MEALS, both using shared label patterns
  store = exec(store, 'coord-north', {
    action: 'registerLot',
    operationId: 'op-lot-1',
    shiftId: 'shift-1',
    lotId: 'lot-blanket-1',
    locationId: 'yard-central',
    bundleLabel: 'BR-001',
    item: 'BLANKET',
    quantity: 20,
  }).store

  store = exec(store, 'coord-north', {
    action: 'registerLot',
    operationId: 'op-lot-2',
    shiftId: 'shift-1',
    lotId: 'lot-blanket-2',
    locationId: 'yard-central',
    bundleLabel: 'BR-001',
    item: 'BLANKET',
    quantity: 10,
  }).store

  // Org South also registers bundleLabel 'BR-001' independently
  store = exec(store, 'coord-south', {
    action: 'registerLot',
    operationId: 'op-south-lot-1',
    shiftId: 'shift-south-1',
    lotId: 'lot-south-1',
    locationId: 'yard-south',
    bundleLabel: 'BR-001',
    item: 'BLANKET',
    quantity: 15,
  }, '2026-12-18T20:10:00.000Z', 'org-south').store

  // Cross-org isolation: Org South CANNOT see Org North's lots or export Org North's shift
  const southWorkspace = readShiftWorkspace(store, 'coord-south', 'org-south')
  assert.equal(southWorkspace.lots.length, 1)
  assert.equal(southWorkspace.lots[0].lotId, 'lot-south-1')
  assert.equal(exportShiftHandover(store, 'coord-south', 'shift-1', 'org-south').ok, false)

  // Unassigned volunteer sees masked address for unrelated yards, while assigned volunteer sees it
  store = exec(store, 'coord-north', {
    action: 'inviteMember',
    operationId: 'op-mem-3',
    shiftId: 'shift-1',
    sub: 'vol-roam',
    displayName: 'Roam Helper',
    role: 'Volunteer',
    assignedLocationIds: [],
  }).store
  const roamWs = readShiftWorkspace(store, 'vol-roam', 'org-north')
  assert.equal(roamWs.locations.find(l => l.locationId === 'shelter-x').exactAddress, undefined)
  const assignedWs = readShiftWorkspace(store, 'vol-x', 'org-north')
  assert.equal(assignedWs.locations.find(l => l.locationId === 'shelter-x').exactAddress, 'Gate 3 Secret Lane')

  // One shelter opens INDEPENDENT requests for BLANKET and JACKET:ADULT:M in Shift 1
  store = exec(store, 'mgr-x', {
    action: 'openItemRequest',
    operationId: 'op-req-blanket',
    shiftId: 'shift-1',
    requestId: 'req-b-1',
    shelterLocationId: 'shelter-x',
    item: 'BLANKET',
    requested: 25,
    urgency: 'CRITICAL',
  }).store

  store = exec(store, 'mgr-x', {
    action: 'openItemRequest',
    operationId: 'op-req-jacket',
    shiftId: 'shift-1',
    requestId: 'req-j-1',
    shelterLocationId: 'shelter-x',
    item: 'JACKET:ADULT:M',
    requested: 10,
  }).store

  // Meal packs NEVER fulfill blanket request; claiming with wrong item blocks
  store = exec(store, 'coord-north', {
    action: 'registerLot',
    operationId: 'op-lot-meals',
    shiftId: 'shift-1',
    lotId: 'lot-meals-1',
    locationId: 'yard-central',
    bundleLabel: 'MEAL-001',
    item: 'HOT_MEALS',
    quantity: 20,
  }).store
  const badMatch = applyShiftCommand(store, 'vol-x', {
    action: 'claimLot',
    expectedVersion: store.version,
    operationId: 'op-bad-match',
    shiftId: 'shift-1',
    lotId: 'lot-meals-1',
    requestId: 'req-b-1',
  }, '2026-12-18T21:00:00.000Z')
  assert.equal(badMatch.ok, false)

  // Deliver 18 usable + 2 damaged blankets in Shift 1, keeping 7 unmet blankets + 10 unmet jackets
  store = exec(store, 'vol-x', {
    action: 'claimLot',
    operationId: 'op-claim-1',
    shiftId: 'shift-1',
    lotId: 'lot-blanket-1',
    requestId: 'req-b-1',
  }).store
  store = exec(store, 'vol-x', {
    action: 'pickupLot',
    operationId: 'op-pick-1',
    shiftId: 'shift-1',
    lotId: 'lot-blanket-1',
  }).store
  store = exec(store, 'mgr-x', {
    action: 'deliverLot',
    operationId: 'op-deliv-1',
    shiftId: 'shift-1',
    lotId: 'lot-blanket-1',
    usableQuantity: 18,
    damagedQuantity: 2,
  }).store

  // Replay compact receipt cleanly (no full-ledger blob inside receipt!)
  const replay = exec(store, 'mgr-x', {
    action: 'deliverLot',
    operationId: 'op-deliv-1',
    shiftId: 'shift-1',
    lotId: 'lot-blanket-1',
    usableQuantity: 18,
    damagedQuantity: 2,
  })
  assert.equal(replay.receipt.code, 'OK')
  assert.equal('store' in replay.receipt, false)

  // Close Shift 1 with physical verification and open Shift 2 at same yard
  store = exec(store, 'coord-north', {
    action: 'closeShift',
    operationId: 'op-close-1',
    shiftId: 'shift-1',
    nextShiftId: 'shift-2',
    nextShiftLabel: 'Night Shift 2 (Dec 19)',
    physicalCountsByItem: { BLANKET: 10, HOT_MEALS: 20 },
  }).store

  // Prior shift stays closed/immutable; Shift 2 receives new donations and yesterday's 18 received do NOT satisfy Shift 2!
  const closedWrite = applyShiftCommand(store, 'coord-north', {
    action: 'registerLot',
    expectedVersion: store.version,
    operationId: 'op-closed-reject',
    shiftId: 'shift-1',
    lotId: 'lot-fail',
    locationId: 'yard-central',
    bundleLabel: 'BR-999',
    item: 'BLANKET',
    quantity: 5,
  }, '2026-12-19T02:00:00.000Z')
  assert.equal(closedWrite.ok, false)

  const wsShift2 = readShiftWorkspace(store, 'coord-north', 'org-north')
  const carriedBlanketReq = wsShift2.requests.find(r => r.requestId === 'req-b-1-shift-2')
  assert.equal(carriedBlanketReq.requested, 7)
  assert.equal(carriedBlanketReq.received, 0)

  // Push store past 101+ events to prove unbounded event log & cursor pagination
  for (let i = 0; i < 95; i += 1) {
    store = exec(store, 'coord-north', {
      action: 'registerLot',
      operationId: `op-bulk-${i}`,
      shiftId: 'shift-2',
      lotId: `lot-s2-${i}`,
      locationId: 'yard-central',
      bundleLabel: `S2-${i}`,
      item: 'BLANKET',
      quantity: 1,
    }).store
  }
  const page1 = readShiftEventsPage(store, 'coord-north', { orgIdHint: 'org-north', cursor: 0, limit: 60 })
  assert.equal(page1.ok, true)
  assert.ok(page1.totalCount >= 101, `Expected >= 101 events, got ${page1.totalCount}`)
  assert.equal(page1.events.length, 60)
  const page2 = readShiftEventsPage(store, 'coord-north', { orgIdHint: 'org-north', cursor: page1.nextCursor, limit: 60 })
  assert.equal(page2.ok, true)
  assert.equal(page1.events.length + page2.events.length, page1.totalCount)

  // End-of-shift CSV/JSON export & backup restore reconciliation match original counts
  const exported = exportShiftHandover(store, 'coord-north', 'shift-1', 'org-north')
  assert.equal(exported.ok, true)
  assert.equal(exported.damageByItem.BLANKET, 2)
  assert.match(exported.csv, /lot-blanket-1/)

  const backupJson = JSON.stringify(store)
  const restored = restoreShiftStoreFromBackup(backupJson)
  assert.equal(restored.ok, true)
  assert.equal(restored.store.version, store.version)
  assert.equal(restored.totalUnitsByOrgShiftItem['org-north::shift-1'].BLANKET, 30)
  assert.equal(restored.totalUnitsByOrgShiftItem['org-north::shift-2'].BLANKET, 105)
  assert.equal(restored.totalUnitsByOrgShiftItem['org-south::shift-south-1'].BLANKET, 15)
})
