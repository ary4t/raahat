import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { DynamoDBDocumentClient, GetCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb'
import { getRun, handler, runCommand } from '../amplify/data/handler.ts'
import { applyCommand, dispatchSnapshot, emptyLedger, exportShiftCloseout, normalizeLedger, reconcileShiftFromEvents } from '../src/dispatch-ledger.ts'
import { applyAction, initialState } from '@raahat/workflow'

const coordinator = { sub: 'coordinator', groups: ['Coordinator'] }
const managerA = { sub: 'manager-a', groups: ['ShelterManager'] }
const managerB = { sub: 'manager-b', groups: ['ShelterManagerB'] }
const volunteer1 = { sub: 'volunteer-1', groups: ['Volunteer'] }
const volunteer2 = { sub: 'volunteer-2', groups: ['Volunteer'] }
const at = '2026-12-17T14:30:00Z'

function memoryTable(items = new Map()) {
  let claimGate
  let dropResponse = false
  const requests = mock.method(DynamoDBDocumentClient.prototype, 'send', async command => {
    if (command instanceof GetCommand) {
      assert.equal(command.input.ConsistentRead, true)
      return { Item: items.get(command.input.Key.pk) }
    }
    assert.ok(command instanceof TransactWriteCommand)
    const writes = command.input.TransactItems.map(entry => entry.Put)
    assert.ok(writes.length === 1 || writes.length === 2)
    const [ledgerWrite, receiptWrite] = writes
    assert.ok(ledgerWrite.Item.pk.startsWith('RUN#'))
    const { pk, ...ledger } = ledgerWrite.Item
    if (receiptWrite) {
      assert.ok(receiptWrite.Item.pk.startsWith('COMMAND#'))
      assert.equal(receiptWrite.Item.run, undefined)
      assert.equal(receiptWrite.Item.resultingVersion, ledger.version)
      assert.ok(receiptWrite.Item.expiresAt > Math.floor(Date.now() / 1000))
    }
    const expected = ledgerWrite.ExpressionAttributeValues?.[':expected']
    if (claimGate && claimGate.version === expected) {
      claimGate.arrivals++
      if (claimGate.arrivals === 2) claimGate.ready.resolve()
      await claimGate.ready.promise
    }
    for (const write of writes) {
      const current = items.get(write.Item.pk)
      if (write.ConditionExpression === 'attribute_not_exists(pk)' && !current) continue
      if (write.ConditionExpression === 'attribute_not_exists(pk) OR #version = :expected' && (!current || current?.version === expected)) continue
      if (write.ConditionExpression === '#version = :expected' && current?.version === expected) continue
      throw new Error('TransactionCanceledException')
    }
    for (const write of writes) items.set(write.Item.pk, structuredClone(write.Item))
    if (dropResponse) {
      dropResponse = false
      throw new Error('Response lost after commit')
    }
    return {}
  })
  return {
    items,
    restore: () => requests.mock.restore(),
    waitForTwoClaims: version => { claimGate = { version, arrivals: 0, ready: Promise.withResolvers() } },
    loseNextResponse: () => { dropResponse = true },
  }
}

function client() {
  let commandCount = 0
  return {
    read: async (identity, orgId, shiftId) => JSON.parse((await getRun({
      identity,
      arguments: { ...(orgId ? { orgId } : {}), ...(shiftId ? { shiftId } : {}) },
    })).snapshot),
    preview: (identity = volunteer1) => handler({
      identity, info: { fieldName: 'previewSplit' }, arguments: { bundleId: 'BR-001', shelterId: 'A' },
    }),
    event: (identity, action, version, bundleId = 'BR-001', shelterId = 'A', requestedTotal) => ({
      identity,
      arguments: {
        action, version, bundleId, shelterId, requestedTotal, operationId: `dispatch-test-command-${++commandCount}`,
      },
    }),
  }
}

const route = (snapshot, bundleId = 'BR-001', shelterId = 'A') =>
  snapshot.routes.find(item => item.bundleId === bundleId && item.shelterId === shelterId)

test('simultaneous claims share the same durable stock and shelter capacity', { timeout: 3000 }, async t => {
  const table = memoryTable()
  t.after(table.restore)
  const { read, event } = client()

  for (const command of [
    event(coordinator, 'register', 0),
    event(coordinator, 'register', 1, 'BR-002'),
    event(managerA, 'request', 2),
  ]) assert.equal((await runCommand(command)).code, 'OK')

  const competing = [
    event(volunteer1, 'claim', 3),
    event(volunteer2, 'claim', 3, 'BR-002'),
  ]
  table.waitForTwoClaims(3)
  const outcomes = await Promise.all(competing.map(runCommand))
  assert.deepEqual(outcomes.map(result => result.code).sort(), ['CONFLICT', 'OK'])
  const winner = outcomes.findIndex(result => result.ok)
  const loser = 1 - winner
  const claimed = competing[winner]
  const unclaimed = competing[loser]
  const winnerId = claimed.arguments.bundleId
  const loserId = unclaimed.arguments.bundleId
  const fresh = await read(volunteer1)
  assert.equal(route(fresh, winnerId).state.bundle.status, 'reserved')
  assert.equal(route(fresh, loserId).state.bundle.status, 'available')
  assert.deepEqual(route(fresh, loserId).demand, { requested: 20, incoming: 20, received: 0, needed: 0 })
  assert.equal((await runCommand(event(unclaimed.identity, 'claim', 4, loserId))).code, 'INVALID_TRANSITION')
  assert.equal((await runCommand(event(unclaimed.identity, 'pickup', 4, winnerId))).code, 'FORBIDDEN')

  table.loseNextResponse()
  const pickup = event(claimed.identity, 'pickup', 4, winnerId)
  assert.equal((await runCommand(pickup)).code, 'OK')
  assert.equal((await runCommand(pickup)).code, 'OK')
  assert.equal((await runCommand({ ...pickup, arguments: { ...pickup.arguments, bundleId: loserId } })).code, 'INVALID_INPUT')
  assert.equal((await runCommand(event(managerB, 'receive', 5, winnerId, 'A'))).code, 'FORBIDDEN')
  assert.equal((await runCommand(event(managerB, 'receive', 5, winnerId, 'B'))).code, 'INVALID_TRANSITION')
  assert.equal((await runCommand(event(managerA, 'receive', 5, winnerId))).code, 'OK')

  const managerView = await read(managerB)
  assert.deepEqual(managerView.shelters.map(item => item.id), ['B'])
  assert.ok(managerView.routes.every(item => !item.state.events.some(entry => entry.label.includes('collected'))))
  const delivered = route(await read(managerA), winnerId)
  assert.deepEqual(delivered.demand, { requested: 20, incoming: 0, received: 20, needed: 0 })
  assert.equal(delivered.state.events.filter(entry => entry.label.includes('collected')).length, 1)

  assert.equal((await runCommand(event(managerB, 'request', 6, loserId, 'B'))).code, 'OK')
  assert.equal((await runCommand(event(unclaimed.identity, 'claim', 7, loserId, 'B'))).code, 'OK')
  assert.equal(route(await read(managerB), loserId, 'B').demand.incoming, 20)
})

test('the original ledger and its operation receipts still work', async t => {
  const state = applyAction(initialState, { type: 'register', item: 'BLANKET', quantity: 20 }, at).state
  const legacy = { version: 1, state, owner: null }
  const table = memoryTable(new Map([
    ['RUN#BR-001', { pk: 'RUN#BR-001', ...legacy }],
    ['COMMAND#coordinator#dispatch-test-command-1', { fingerprint: 'register:0', run: legacy }],
  ]))
  t.after(table.restore)
  const { event, read } = client()
  assert.equal(route(await read(managerA)).state.bundle.status, 'available')
  assert.equal((await runCommand(event(coordinator, 'register', 0))).code, 'OK')
  assert.equal((await runCommand(event(managerA, 'request', 1))).code, 'OK')
  assert.equal(route(await read(managerA)).demand.needed, 20)
})

test('two volunteers see one owner and one event after claiming the same bundle', { timeout: 3000 }, async t => {
  const table = memoryTable()
  t.after(table.restore)
  const { event, read } = client()
  assert.equal((await runCommand(event(coordinator, 'register', 0))).code, 'OK')
  assert.equal((await runCommand(event(managerA, 'request', 1))).code, 'OK')
  table.waitForTwoClaims(2)
  const volunteers = [volunteer1, volunteer2]
  const outcomes = await Promise.all(volunteers.map(identity => runCommand(event(identity, 'claim', 2))))
  assert.deepEqual(outcomes.map(result => result.code).sort(), ['CONFLICT', 'OK'])
  const views = await Promise.all(volunteers.map(identity => read(identity).then(snapshot => route(snapshot))))
  assert.deepEqual(views.map(view => view.assignedToMe), outcomes.map(result => result.ok))
  assert.deepEqual(views[0].state, views[1].state)
  assert.equal(views[0].state.events.filter(entry => entry.label.includes('claimed')).length, 1)
})

test('an in-transit demand revision preserves custody and blocks an oversized receipt', async t => {
  const table = memoryTable()
  t.after(table.restore)
  const { event, read } = client()
  for (const command of [
    event(coordinator, 'register', 0),
    event(managerA, 'request', 1),
    event(volunteer1, 'claim', 2),
    event(volunteer1, 'pickup', 3),
  ]) assert.equal((await runCommand(command)).code, 'OK')

  const revise = (manager, quantity, version = 4) => event(manager, 'reviseRequest', version, 'BR-001', 'A', quantity)
  assert.equal((await runCommand(revise(managerB, 5))).code, 'FORBIDDEN')
  for (const invalid of [undefined, -1, 1.5]) {
    assert.equal((await runCommand(revise(managerA, invalid))).code, 'INVALID_INPUT')
  }

  const revision = revise(managerA, 5)
  table.loseNextResponse()
  assert.equal((await runCommand(revision)).code, 'OK')
  assert.equal((await runCommand(revision)).code, 'OK')
  assert.equal((await runCommand({
    ...revision, arguments: { ...revision.arguments, requestedTotal: 6 },
  })).code, 'INVALID_INPUT')

  const updated = route(await read(volunteer1))
  assert.equal(updated.state.bundle.status, 'in transit')
  assert.equal(updated.state.bundle.quantity, 20)
  assert.equal(updated.assignedToMe, true)
  assert.deepEqual(updated.demand, { requested: 5, incoming: 20, received: 0, needed: 0 })
  assert.equal(updated.overcommitted, 15)
  assert.equal(updated.surplusInTransit, 15)
  assert.equal(updated.state.events.filter(entry => entry.label.startsWith('Request revised')).length, 1)
  assert.equal((await runCommand(event(managerA, 'receive', 4))).code, 'CONFLICT')
  assert.equal((await runCommand(event(managerA, 'receive', 5))).code, 'INVALID_TRANSITION')
  assert.equal((await runCommand(revise(managerA, 0, 5))).code, 'OK')
  assert.equal(route(await read(volunteer1)).surplusInTransit, 20)
  assert.equal((await runCommand(revise(managerA, 20, 6))).code, 'OK')
  assert.equal((await runCommand(event(managerA, 'receive', 7))).code, 'OK')
  assert.equal((await runCommand(revise(managerA, 19, 8))).code, 'INVALID_INPUT')
  assert.equal(route(await read(managerA)).demand.received, 20)
})

test('a revision releases reservations that no longer fit and keeps collected stock assigned', async t => {
  const table = memoryTable()
  t.after(table.restore)
  const { event, read } = client()
  for (const command of [
    event(coordinator, 'register', 0),
    event(coordinator, 'register', 1, 'BR-002'),
    event(managerA, 'request', 2),
    event(managerA, 'reviseRequest', 3, 'BR-001', 'A', 40),
    event(volunteer1, 'claim', 4),
    event(volunteer2, 'claim', 5, 'BR-002'),
    event(volunteer2, 'pickup', 6, 'BR-002'),
    event(managerA, 'reviseRequest', 7, 'BR-001', 'A', 20),
  ]) assert.equal((await runCommand(command)).code, 'OK')

  const updated = await read(volunteer1)
  const released = route(updated)
  const collected = route(updated, 'BR-002')
  assert.equal(released.state.bundle.status, 'available')
  assert.equal(released.assignedToMe, false)
  assert.equal(released.state.events.at(-1).label, 'Reservation released after the shelter request changed')
  assert.equal(collected.state.bundle.status, 'in transit')
  assert.equal(collected.surplusInTransit, 0)
  assert.equal(collected.overcommitted, 0)
  assert.equal(collected.demand.incoming, 20)
  assert.equal((await runCommand(event(volunteer1, 'pickup', 7))).code, 'CONFLICT')
  assert.equal((await runCommand(event(volunteer1, 'pickup', 8))).code, 'FORBIDDEN')
  assert.equal((await runCommand(event(managerA, 'receive', 8, 'BR-002'))).code, 'OK')
})

async function prepareSplit(event) {
  for (const command of [
    event(coordinator, 'register', 0),
    event(managerA, 'request', 1),
    event(managerB, 'request', 2, 'BR-001', 'B'),
    event(managerB, 'reviseRequest', 3, 'BR-001', 'B', 18),
    event(volunteer1, 'claim', 4),
    event(volunteer1, 'pickup', 5),
    event(managerA, 'reviseRequest', 6, 'BR-001', 'A', 5),
  ]) assert.equal((await runCommand(command)).code, 'OK')
}

function acceptEvent(event, plan, identity = volunteer1) {
  const command = event(identity, 'acceptSplit', plan.version, plan.bundleId, plan.sourceShelterId)
  command.info = { fieldName: 'runCommand' }
  command.arguments.destinationShelterId = plan.destinationShelterId
  return command
}

test('a preview reserves no stock and acceptance makes two independently receivable deliveries', async t => {
  const table = memoryTable()
  t.after(table.restore)
  const { event, read, preview } = client()
  await prepareSplit(event)

  const before = new Map(table.items)
  const proposed = await preview()
  assert.deepEqual(proposed.plan, {
    version: 7, bundleId: 'BR-001', sourceShelterId: 'A', sourceQuantity: 5,
    destinationShelterId: 'B', destinationQuantity: 15,
  })
  assert.equal(proposed.code, 'OK')
  assert.equal((await preview(volunteer2)).code, 'FORBIDDEN')
  assert.equal((await preview(managerA)).code, 'FORBIDDEN')
  assert.deepEqual(table.items, before)
  assert.equal(route(await read(managerB), 'BR-001', 'B').demand.needed, 18)
  assert.equal((await handler(acceptEvent(event, proposed.plan, volunteer2))).code, 'FORBIDDEN')
  const wrongDestination = acceptEvent(event, { ...proposed.plan, destinationShelterId: 'A' })
  assert.equal((await handler(wrongDestination)).code, 'INVALID_INPUT')
  assert.deepEqual(table.items, before)

  const acceptance = acceptEvent(event, proposed.plan)
  table.loseNextResponse()
  assert.equal((await handler(acceptance)).code, 'OK')
  assert.equal((await handler(acceptance)).code, 'OK')
  assert.equal((await handler({
    ...acceptance, arguments: { ...acceptance.arguments, destinationShelterId: 'A' },
  })).code, 'INVALID_INPUT')
  const accepted = await read(volunteer1)
  const first = route(accepted)
  const second = route(accepted, 'BR-001', 'B')
  assert.equal(accepted.version, 8)
  assert.equal(first.deliveryBundleId, 'BR-001-A')
  assert.equal(second.deliveryBundleId, 'BR-001-B')
  assert.equal(first.state.bundle.quantity + second.state.bundle.quantity, 20)
  assert.equal(first.state.bundle.status, 'in transit')
  assert.equal(second.state.bundle.status, 'in transit')
  assert.equal(first.assignedToMe && second.assignedToMe, true)
  assert.equal(first.demand.incoming, 5)
  assert.equal(second.demand.incoming, 15)
  assert.equal(second.demand.needed, 3)
  assert.equal(route(await read(managerB), 'BR-001', 'A'), undefined)
  const stored = table.items.get('RUN#BR-001')
  assert.deepEqual(stored.bundles['BR-001'].childIds, ['BR-001-A', 'BR-001-B'])
  assert.equal(stored.events.filter(entry => entry.event.label.startsWith('Split accepted')).length, 2)

  assert.equal((await runCommand(event(managerA, 'receive', 8))).code, 'INVALID_TRANSITION')
  assert.equal((await runCommand(event(managerA, 'receive', 8, second.deliveryBundleId, 'B'))).code, 'FORBIDDEN')
  assert.equal((await runCommand(event(managerA, 'receive', 8, second.deliveryBundleId, 'A'))).code, 'INVALID_TRANSITION')
  assert.equal((await runCommand(event(managerA, 'receive', 8, first.deliveryBundleId))).code, 'OK')
  const halfway = await read(volunteer1)
  assert.equal(route(halfway).demand.received, 5)
  assert.equal(route(halfway, 'BR-001', 'B').state.bundle.status, 'in transit')
  assert.equal((await runCommand(event(managerB, 'receive', 9, second.deliveryBundleId, 'B'))).code, 'OK')
  const finished = await read(volunteer1)
  assert.deepEqual(route(finished).demand, { requested: 5, incoming: 0, received: 5, needed: 0 })
  assert.deepEqual(route(finished, 'BR-001', 'B').demand, { requested: 18, incoming: 0, received: 15, needed: 3 })
})

test('changed destination demand rejects the stale plan and keeps all 20 blankets in custody', async t => {
  const table = memoryTable()
  t.after(table.restore)
  const { event, read, preview } = client()
  await prepareSplit(event)
  const offered = await preview()
  assert.equal(offered.code, 'OK')
  assert.equal((await runCommand(event(managerB, 'reviseRequest', 7, 'BR-001', 'B', 12))).code, 'OK')
  const before = new Map(table.items)
  assert.equal((await handler(acceptEvent(event, offered.plan))).code, 'CONFLICT')
  assert.equal((await preview()).code, 'NO_MATCH')
  assert.equal((await handler(acceptEvent(event, { ...offered.plan, version: 8 }))).code, 'NO_MATCH')
  assert.deepEqual(table.items, before)

  const active = await read(volunteer1)
  assert.deepEqual(route(active).state.bundle, { item: 'BLANKET', status: 'in transit', quantity: 20 })
  assert.equal(route(active).assignedToMe, true)
  assert.equal(route(active).surplusInTransit, 15)
  assert.equal(route(active, 'BR-001', 'B').demand.incoming, 0)

  assert.equal((await runCommand(event(managerB, 'reviseRequest', 8, 'BR-001', 'B', 18))).code, 'OK')
  const refreshed = await preview()
  assert.equal(refreshed.plan.version, 9)
  assert.equal((await handler(acceptEvent(event, refreshed.plan))).code, 'OK')
})

test('handler accepts Amplify Gen 2 top-level fieldName events as well as info.fieldName', async t => {
  const table = memoryTable()
  t.after(table.restore)
  const initial = await handler({ fieldName: 'getRun', identity: coordinator })
  assert.equal(initial.code, 'OK')
  assert.equal(JSON.parse(initial.snapshot).version, 0)

  const reg = await handler({
    fieldName: 'runCommand',
    identity: coordinator,
    arguments: { operationId: 'amplify-top-level-01', version: 0, action: 'register', bundleId: 'BR-001', shelterId: 'A' },
  })
  assert.equal(reg.code, 'OK')
  assert.equal(JSON.parse(reg.snapshot).version, 1)

  const prev = await handler({
    fieldName: 'previewSplit',
    identity: volunteer1,
    arguments: { bundleId: 'BR-001', shelterId: 'A' },
  })
  assert.equal(prev.code, 'INVALID_TRANSITION')
})

test('relay through shelter A transfers 15 surplus to shelter B with second volunteer and preserves all 20 units', async t => {
  const table = memoryTable()
  t.after(table.restore)
  const { event, read } = client()
  await prepareSplit(event)

  // Only assigned volunteer can request relay; Shelter A cannot self-approve before request
  assert.equal((await runCommand(event(volunteer2, 'requestRelay', 7))).code, 'FORBIDDEN')
  assert.equal((await runCommand(event(managerA, 'confirmRelay', 7))).code, 'INVALID_TRANSITION')

  assert.equal((await runCommand(event(volunteer1, 'requestRelay', 7))).code, 'OK')
  assert.equal(route(await read(managerA)).relayStatus, 'requested')
  // Volunteer cannot confirm storage; Shelter B cannot confirm Shelter A storage
  assert.equal((await runCommand(event(volunteer1, 'confirmRelay', 8))).code, 'FORBIDDEN')
  assert.equal((await runCommand(event(managerB, 'confirmRelay', 8))).code, 'FORBIDDEN')

  // Shelter A accepts 5 for its request + 15 transferable storage; Volunteer 1 is released from custody
  assert.equal((await runCommand(event(managerA, 'confirmRelay', 8))).code, 'OK')
  const stored = await read(volunteer1)
  assert.equal(route(stored).demand.received, 5)
  assert.equal(route(stored).demand.needed, 0)
  assert.equal(route(stored).assignedToMe, false)
  assert.equal(route(stored).relayHeldQuantity, 15)

  const relayViewB = route(await read(volunteer2), 'BR-001', 'B')
  assert.equal(relayViewB.deliveryBundleId, 'BR-001-RELAY')
  assert.equal(relayViewB.heldAtShelterId, 'A')
  assert.deepEqual(relayViewB.state.bundle, { item: 'BLANKET', status: 'available', quantity: 15 })

  // Two volunteers race to claim the 15 held at Shelter A; only one wins
  table.waitForTwoClaims(9)
  const [claim1, claim2] = await Promise.all([
    runCommand(event(volunteer1, 'claim', 9, 'BR-001-RELAY', 'B')),
    runCommand(event(volunteer2, 'claim', 9, 'BR-001-RELAY', 'B')),
  ])
  assert.deepEqual([claim1.code, claim2.code].sort(), ['CONFLICT', 'OK'])
  const relayOwner = claim1.ok ? volunteer1 : volunteer2

  // Reserved stock remains held at A until pickup is confirmed
  assert.equal(route(await read(managerA)).relayHeldQuantity, 15)
  assert.equal(route(await read(relayOwner), 'BR-001', 'B').state.bundle.status, 'reserved')
  assert.equal(route(await read(relayOwner), 'BR-001', 'B').heldAtShelterId, 'A')

  // Pickup moves relay stock into transit and clears storage at A
  assert.equal((await runCommand(event(relayOwner, 'pickup', 10, 'BR-001-RELAY', 'B'))).code, 'OK')
  assert.equal(route(await read(managerA)).relayHeldQuantity, 0)
  assert.equal(route(await read(relayOwner), 'BR-001', 'B').state.bundle.status, 'in transit')

  // Shelter B confirms receipt independently -> A=5, B=15, total=20
  assert.equal((await runCommand(event(managerB, 'receive', 11, 'BR-001-RELAY', 'B'))).code, 'OK')
  const done = await read(coordinator)
  assert.deepEqual(route(done).demand, { requested: 5, incoming: 0, received: 5, needed: 0 })
  assert.deepEqual(route(done, 'BR-001', 'B').demand, { requested: 18, incoming: 0, received: 15, needed: 3 })
})

test('shelter A refusal keeps surplus in volunteer custody and destination change releases relay reservation', async t => {
  const table = memoryTable()
  t.after(table.restore)
  const { event, read, preview } = client()
  await prepareSplit(event)

  // Case 1: Shelter A declines temporary storage -> Volunteer 1 keeps 20 in transit; direct split still allowed
  assert.equal((await runCommand(event(volunteer1, 'requestRelay', 7))).code, 'OK')
  assert.equal((await runCommand(event(managerA, 'refuseRelay', 8))).code, 'OK')
  const afterRefusal = await read(coordinator)
  assert.equal(route(afterRefusal).relayStatus, 'refused')
  assert.deepEqual(route(afterRefusal).state.bundle, { item: 'BLANKET', status: 'in transit', quantity: 20 })
  assert.equal(route(afterRefusal).surplusInTransit, 15)
  assert.equal((await preview()).code, 'OK')

  // Case 2: If A accepts storage on a fresh relay request, reducing B below 15 releases relay claim back to A
  assert.equal((await runCommand(event(volunteer1, 'requestRelay', 9))).code, 'OK')
  assert.equal((await runCommand(event(managerA, 'confirmRelay', 10))).code, 'OK')
  assert.equal((await runCommand(event(volunteer2, 'claim', 11, 'BR-001-RELAY', 'B'))).code, 'OK')
  assert.equal((await runCommand(event(managerB, 'reviseRequest', 12, 'BR-001', 'B', 10))).code, 'OK')

  const afterBShrink = await read(volunteer2)
  const releasedRoute = route(afterBShrink, 'BR-001', 'B')
  assert.equal(releasedRoute.heldAtShelterId, 'A')
  assert.deepEqual(releasedRoute.state.bundle, { item: 'BLANKET', status: 'available', quantity: 15 })
  assert.equal(route(afterBShrink).relayHeldQuantity, 15)
})

test('partial split failure preserves custody in return-pending and verifies physical return with idempotency', async t => {
  const table = memoryTable()
  t.after(table.restore)
  const { event, read, preview } = client()
  await prepareSplit(event)

  const proposed = await preview()
  const acceptCmd = event(volunteer1, 'acceptSplit', proposed.plan.version, proposed.plan.bundleId, proposed.plan.sourceShelterId)
  acceptCmd.arguments.destinationShelterId = proposed.plan.destinationShelterId
  assert.equal((await runCommand(acceptCmd)).code, 'OK')

  // Shelter A receives its 5 units cleanly
  assert.equal((await runCommand(event(managerA, 'receive', 8, 'BR-001-A', 'A'))).code, 'OK')

  // Only assigned volunteer can report failed handoff for BR-001-B (15 units); empty reason rejected
  const unauthFail = event(volunteer2, 'reportFailedHandoff', 9, 'BR-001-B', 'B')
  unauthFail.arguments.returnReason = 'Shelter closed'
  assert.equal((await runCommand(unauthFail)).code, 'FORBIDDEN')

  const blankFail = event(volunteer1, 'reportFailedHandoff', 9, 'BR-001-B', 'B')
  blankFail.arguments.returnReason = '   '
  assert.equal((await runCommand(blankFail)).code, 'INVALID_INPUT')

  const failedB = event(volunteer1, 'reportFailedHandoff', 9, 'BR-001-B', 'B')
  failedB.arguments.returnReason = 'Shelter closed'
  assert.equal((await runCommand(failedB)).code, 'OK')

  // Custody remains with volunteer1 in return-pending; Shelter B incoming drops back to 0 (needed: 18)
  const pendingSnap = await read(volunteer1)
  const routeB = route(pendingSnap, 'BR-001', 'B')
  assert.deepEqual(routeB.state.bundle, { item: 'BLANKET', status: 'return-pending', quantity: 15 })
  assert.equal(routeB.assignedToMe, true)
  assert.equal(routeB.returnReason, 'Shelter closed')
  assert.deepEqual(routeB.demand, { requested: 18, incoming: 0, received: 0, needed: 18 })

  // Non-coordinator cannot verify return; coordinator invalid quantity rejected
  const volVerify = event(volunteer1, 'verifyReturn', 10, 'BR-001-B', 'B')
  volVerify.arguments.returnedQuantity = 15
  assert.equal((await runCommand(volVerify)).code, 'FORBIDDEN')

  const badVerify = event(coordinator, 'verifyReturn', 10, 'BR-001-B', 'B')
  badVerify.arguments.returnedQuantity = 16
  assert.equal((await runCommand(badVerify)).code, 'INVALID_INPUT')

  // Coordinator verifies return (12 usable, 3 damaged) with lost response -> retry same operationId is idempotent!
  const verifyCmd = event(coordinator, 'verifyReturn', 10, 'BR-001-B', 'B')
  verifyCmd.fieldName = 'runCommand'
  verifyCmd.arguments.returnedQuantity = 12
  table.loseNextResponse()
  assert.equal((await handler(verifyCmd)).code, 'OK')
  assert.equal((await handler(verifyCmd)).code, 'OK')

  // Duplicate verifyReturn with a NEW operationId is rejected cleanly
  const dupVerify = event(coordinator, 'verifyReturn', 10, 'BR-001-B', 'B')
  dupVerify.arguments.returnedQuantity = 12
  assert.equal((await runCommand(dupVerify)).code, 'CONFLICT')

  const dupNewVer = event(coordinator, 'verifyReturn', 11, 'BR-001-B', 'B')
  dupNewVer.arguments.returnedQuantity = 12
  assert.equal((await runCommand(dupNewVer)).code, 'INVALID_TRANSITION')

  // Total conserved: A received 5 + BR-001-B available 12 + damagedTotal 3 = 20
  const finalSnap = await read(coordinator)
  assert.equal(finalSnap.damagedTotal, 3)
  assert.deepEqual(route(finalSnap, 'BR-001', 'A').demand.received, 5)
  assert.deepEqual(route(finalSnap, 'BR-001', 'B').state.bundle, { item: 'BLANKET', status: 'available', quantity: 12 })
})

test('dynamic hubs, smart attribute matching, priority ranking, and coordinator override work end-to-end', async t => {
  const table = memoryTable()
  t.after(table.restore)
  const { event, read } = client()

  // Non-coordinator cannot add hubs or shelters
  const unauthPoint = event(volunteer1, 'addPoint', 0)
  unauthPoint.arguments.hubName = 'Railway Station Yard'
  assert.equal((await runCommand(unauthPoint)).code, 'FORBIDDEN')

  // Coordinator dynamically adds 3rd collection point BR-003 and shelters C (1.8 km) & D (3.5 km)
  const addYard = event(coordinator, 'addPoint', 0)
  addYard.arguments.hubName = 'Railway Station Relief Yard'
  assert.equal((await runCommand(addYard)).code, 'OK')

  const addShelterC = event(coordinator, 'addShelter', 1)
  addShelterC.arguments.hubName = 'Metro Overpass Shelter'
  addShelterC.arguments.distanceKm = 1.8
  addShelterC.arguments.managerGroup = 'ShelterManager'
  assert.equal((await runCommand(addShelterC)).code, 'OK')

  const addShelterD = event(coordinator, 'addShelter', 2)
  addShelterD.arguments.hubName = 'ISBT Emergency Tent'
  addShelterD.arguments.distanceKm = 3.5
  addShelterD.arguments.managerGroup = 'ShelterManagerB'
  assert.equal((await runCommand(addShelterD)).code, 'OK')

  // Register 20 Child Jackets (S) at dynamic yard BR-003
  const regJackets = event(coordinator, 'register', 3, 'BR-003', 'A')
  regJackets.arguments.item = 'JACKET:CHILD:S'
  regJackets.arguments.quantity = 20
  assert.equal((await runCommand(regJackets)).code, 'OK')

  // Shelter A requests Adult Jackets (L) Critical -> incompatible size mismatch
  const reqA = event(managerA, 'request', 4, 'BR-003', 'A')
  reqA.arguments.item = 'JACKET:ADULT:L'
  reqA.arguments.quantity = 20
  reqA.arguments.urgency = 'CRITICAL'
  assert.equal((await runCommand(reqA)).code, 'OK')

  // Shelter B (2.8 km) requests 25 Child Jackets (S) Normal
  const reqB = event(managerB, 'request', 5, 'BR-003', 'B')
  reqB.arguments.item = 'JACKET:CHILD:S'
  reqB.arguments.quantity = 25
  reqB.arguments.urgency = 'NORMAL'
  assert.equal((await runCommand(reqB)).code, 'OK')

  // Shelter C (1.8 km, authorized under ShelterManager) requests 25 Child Jackets (S) Critical
  const reqC = event(managerA, 'request', 6, 'BR-003', 'C')
  reqC.arguments.item = 'JACKET:CHILD:S'
  reqC.arguments.quantity = 25
  reqC.arguments.urgency = 'CRITICAL'
  assert.equal((await runCommand(reqC)).code, 'OK')

  // Smart matching ranks C #1 (Critical + 1.8 km), B #2 (Normal + 2.8 km), and blocks A (size mismatch)
  const snap = await read(volunteer1)
  assert.equal(snap.points.some(p => p.id === 'BR-003'), true)
  assert.equal(snap.shelters.some(s => s.id === 'C' && s.distanceKm === 1.8), true)
  const br3Route = route(snap, 'BR-003', 'C')
  assert.equal(br3Route.matchRankings[0].shelterId, 'C')
  assert.equal(br3Route.matchRankings[0].rank, 1)
  assert.match(br3Route.matchRankings[0].reason, /Top match.*Child jackets \(S\).*Critical urgency.*1\.8 km/)
  assert.equal(br3Route.matchRankings[1].shelterId, 'B')
  assert.equal(br3Route.matchRankings[1].rank, 2)
  const blockedA = br3Route.matchRankings.find(r => r.shelterId === 'A')
  assert.equal(blockedA.eligible, false)
  assert.match(blockedA.reason, /mismatch/i)

  // Claim against mismatched Shelter A is blocked
  assert.equal((await runCommand(event(volunteer1, 'claim', 7, 'BR-003', 'A'))).code, 'INVALID_TRANSITION')

  // Coordinator pins manual priority override to Shelter B
  assert.equal((await runCommand(event(volunteer1, 'overridePriority', 7, 'BR-003', 'B'))).code, 'FORBIDDEN')
  assert.equal((await runCommand(event(coordinator, 'overridePriority', 7, 'BR-003', 'B'))).code, 'OK')
  const overridden = route(await read(volunteer1), 'BR-003', 'B')
  assert.equal(overridden.matchRankings[0].shelterId, 'B')
  assert.equal(overridden.matchRankings[0].overridden, true)
  assert.match(overridden.matchRankings[0].reason, /Coordinator override/)

  // Manager B isolation: sees B and D (both ShelterManagerB), never sees A or C (ShelterManager)
  const mgrBView = await read(managerB)
  assert.deepEqual(mgrBView.shelters.map(s => s.id), ['B', 'D'])
})

test('pre-pickup yard repack and orphan surplus buffer recovery conserve 100% of units', async t => {
  const table = memoryTable()
  t.after(table.restore)
  const { event, read, preview } = client()

  // Part 1: Pre-pickup yard bundle repack (20 -> 10 + 10 for BR-001)
  assert.equal((await runCommand(event(coordinator, 'register', 0, 'BR-001', 'A'))).code, 'OK')
  const reqA10 = event(managerA, 'request', 1, 'BR-001', 'A')
  reqA10.arguments.item = 'BLANKET'
  reqA10.arguments.quantity = 10
  assert.equal((await runCommand(reqA10)).code, 'OK')
  const reqB10 = event(managerB, 'request', 2, 'BR-001', 'B')
  reqB10.arguments.item = 'BLANKET'
  reqB10.arguments.quantity = 10
  assert.equal((await runCommand(reqB10)).code, 'OK')

  const repack = event(coordinator, 'repackBundle', 3, 'BR-001', 'A')
  repack.arguments.splitQuantity = 10
  assert.equal((await runCommand(repack)).code, 'OK')

  const afterRepack = await read(volunteer1)
  assert.equal(route(afterRepack, 'BR-001-P1', 'A').state.bundle.quantity, 10)
  assert.equal(route(afterRepack, 'BR-001-P2', 'B').state.bundle.quantity, 10)
  assert.equal((await runCommand(event(volunteer1, 'claim', 4, 'BR-001-P1', 'A'))).code, 'OK')
  assert.equal((await runCommand(event(volunteer1, 'pickup', 5, 'BR-001-P1', 'A'))).code, 'OK')
  assert.equal((await runCommand(event(managerA, 'receive', 6, 'BR-001-P1', 'A'))).code, 'OK')
  assert.equal((await runCommand(event(volunteer2, 'claim', 7, 'BR-001-P2', 'B'))).code, 'OK')
  assert.equal((await runCommand(event(volunteer2, 'pickup', 8, 'BR-001-P2', 'B'))).code, 'OK')
  assert.equal((await runCommand(event(managerB, 'receive', 9, 'BR-001-P2', 'B'))).code, 'OK')

  // Part 2: Orphan surplus routed to yard emergency buffer on BR-002 (20 HOT_MEALS, A shrinks to 5, B has BLANKET so no split match)
  const regMeals = event(coordinator, 'register', 10, 'BR-002', 'A')
  regMeals.arguments.item = 'HOT_MEALS'
  regMeals.arguments.quantity = 20
  assert.equal((await runCommand(regMeals)).code, 'OK')

  // Register a dynamic yard BR-003 for Shelter C with HOT_MEALS cleanly to verify orphan surplus -> buffer recovery
  const addYard = event(coordinator, 'addPoint', 11)
  addYard.arguments.hubName = 'Community Kitchen'
  assert.equal((await runCommand(addYard)).code, 'OK')
  const addShelC = event(coordinator, 'addShelter', 12)
  addShelC.arguments.hubName = 'East Gate Shelter'
  addShelC.arguments.distanceKm = 2.0
  assert.equal((await runCommand(addShelC)).code, 'OK')

  const reqCMeals = event(managerA, 'request', 13, 'BR-003', 'C')
  reqCMeals.arguments.item = 'HOT_MEALS'
  reqCMeals.arguments.quantity = 20
  assert.equal((await runCommand(reqCMeals)).code, 'OK')

  const regKitchen = event(coordinator, 'register', 14, 'BR-003', 'C')
  regKitchen.arguments.item = 'HOT_MEALS'
  regKitchen.arguments.quantity = 20
  assert.equal((await runCommand(regKitchen)).code, 'OK')

  assert.equal((await runCommand(event(volunteer1, 'claim', 15, 'BR-003', 'C'))).code, 'OK')
  assert.equal((await runCommand(event(volunteer1, 'pickup', 16, 'BR-003', 'C'))).code, 'OK')
  assert.equal((await runCommand(event(managerA, 'reviseRequest', 17, 'BR-003', 'C', 5))).code, 'OK')

  // No other shelter requests HOT_MEALS -> split returns NO_MATCH, orphanSurplus = 15
  assert.equal((await handler({
    identity: volunteer1, info: { fieldName: 'previewSplit' }, arguments: { bundleId: 'BR-003', shelterId: 'C' },
  })).code, 'NO_MATCH')
  const orphanView = route(await read(coordinator), 'BR-003', 'C')
  assert.equal(orphanView.orphanSurplus, 15)

  // Coordinator routes 15 orphan surplus as supervised return-pending back to yard (claims blocked until counted!)
  assert.equal((await runCommand(event(volunteer1, 'routeToBuffer', 18, 'BR-003', 'C'))).code, 'FORBIDDEN')
  assert.equal((await runCommand(event(coordinator, 'routeToBuffer', 18, 'BR-003', 'C'))).code, 'OK')

  const buffered = await read(coordinator)
  assert.deepEqual(route(buffered, 'BR-003', 'C').state.bundle, { item: 'HOT_MEALS', status: 'in transit', quantity: 5 })
  assert.deepEqual(route(buffered, 'BR-003-BUFFER', 'C').state.bundle, { item: 'HOT_MEALS', status: 'return-pending', quantity: 15 })
  assert.equal(route(buffered, 'BR-003-BUFFER', 'C').bufferPool, true)
  assert.equal(route(await read(volunteer1), 'BR-003-BUFFER', 'C').assignedToMe, true)

  // C receives 5, D requests 15 HOT_MEALS, and Volunteer 2 cannot claim BR-003-BUFFER before Coordinator verifies physical return!
  assert.equal((await runCommand(event(managerA, 'receive', 19, 'BR-003-C', 'C'))).code, 'OK')
  const addShelD = event(coordinator, 'addShelter', 20)
  addShelD.arguments.hubName = 'South Ring Shelter'
  addShelD.arguments.distanceKm = 2.4
  addShelD.arguments.managerGroup = 'ShelterManagerB'
  assert.equal((await runCommand(addShelD)).code, 'OK')
  const reqD = event(managerB, 'request', 21, 'BR-003-BUFFER', 'D')
  reqD.arguments.item = 'HOT_MEALS'
  reqD.arguments.quantity = 15
  assert.equal((await runCommand(reqD)).code, 'OK')
  assert.equal((await runCommand(event(volunteer2, 'claim', 22, 'BR-003-BUFFER', 'D'))).code, 'INVALID_TRANSITION')

  // Coordinator counts return at yard (15 usable) -> unlocks BR-003-BUFFER to available -> D receives 15 -> 5 + 15 = 20 conserved!
  const verifyBuf = event(coordinator, 'verifyReturn', 22, 'BR-003-BUFFER', 'C')
  verifyBuf.arguments.returnedQuantity = 15
  assert.equal((await runCommand(verifyBuf)).code, 'OK')
  assert.equal((await runCommand(event(volunteer2, 'claim', 23, 'BR-003-BUFFER', 'D'))).code, 'OK')
  assert.equal((await runCommand(event(volunteer2, 'pickup', 24, 'BR-003-BUFFER', 'D'))).code, 'OK')
  assert.equal((await runCommand(event(managerB, 'receive', 25, 'BR-003-BUFFER', 'D'))).code, 'OK')

  const settled = await read(coordinator)
  assert.equal(route(settled, 'BR-003', 'C').demand.received, 5)
  assert.equal(route(settled, 'BR-003-BUFFER', 'D').demand.received, 15)
})

test('45-minute reservation expiry releases uncollected claims race-safely while in-transit stock never expires', async t => {
  const { applyCommand, dispatchSnapshot, emptyLedger, findTarget } = await import('../src/dispatch-ledger.ts')
  const t0 = '2026-12-17T10:00:00.000Z'
  const t30m = '2026-12-17T10:30:00.000Z'
  const t46m = '2026-12-17T10:46:00.000Z'
  const t2h = '2026-12-17T12:00:00.000Z'
  const target = findTarget('BR-001', 'A')

  let ledger = emptyLedger
  for (const [who, action] of [
    [coordinator, 'register'],
    [managerA, 'request'],
    [volunteer1, 'claim'],
  ]) {
    const res = applyCommand(ledger, who, action, target, t0)
    assert.equal(res.ok, true)
    ledger = res.ledger
  }

  // Before 45m: still active, cannot expire
  const snap30 = dispatchSnapshot(ledger, volunteer1, t30m)
  const route30 = route(snap30, 'BR-001', 'A')
  assert.equal(route30.state.bundle.status, 'reserved')
  assert.equal(route30.reservationExpired, false)
  assert.equal(applyCommand(ledger, coordinator, 'expireReservation', target, t30m).code, 'INVALID_TRANSITION')

  // After 45m: marked expired in snapshot and race-safely released via expireReservation
  const snap46 = dispatchSnapshot(ledger, coordinator, t46m)
  assert.equal(route(snap46, 'BR-001', 'A').reservationExpired, true)
  const expiredRes = applyCommand(ledger, coordinator, 'expireReservation', target, t46m)
  assert.equal(expiredRes.ok, true)
  assert.equal(expiredRes.ledger.bundles['BR-001'].status, 'available')
  assert.equal(expiredRes.ledger.bundles['BR-001'].owner, null)

  // DynamoDB TransactWriteCommand path: expired reservation in table cannot bypass version lock against concurrent handler calls
  const table = memoryTable(new Map([['RUN#BR-001', { pk: 'RUN#BR-001', ...ledger }]]))
  t.after(table.restore)
  const { event, read } = client()
  const v = ledger.version
  table.waitForTwoClaims(v)
  const outcomes = await Promise.all([
    runCommand(event(coordinator, 'expireReservation', v)),
    runCommand(event(volunteer2, 'expireReservation', v)),
  ])
  assert.deepEqual(outcomes.map(o => o.code).sort(), ['CONFLICT', 'OK'])
  const releasedSnap = await read(volunteer2)
  assert.equal(route(releasedSnap, 'BR-001', 'A').state.bundle.status, 'available')
  assert.equal(route(releasedSnap, 'BR-001', 'A').demand.needed, 20)

  // Once picked up (in transit), stock NEVER auto-expires even after 2+ hours
  assert.equal((await runCommand(event(volunteer2, 'claim', v + 1))).code, 'OK')
  assert.equal((await runCommand(event(volunteer2, 'pickup', v + 2))).code, 'OK')
  const transitLedger = table.items.get('RUN#BR-001')
  assert.equal(transitLedger.bundles['BR-001'].status, 'in transit')
  assert.equal(transitLedger.bundles['BR-001'].claimExpiresAt, undefined)
  const expireTransit = applyCommand(transitLedger, coordinator, 'expireReservation', target, t2h)
  assert.equal(expireTransit.ok, false)
  assert.equal(expireTransit.code, 'INVALID_TRANSITION')
  assert.match(expireTransit.message, /never auto-expires/i)
})

test('pickup when destination demand shrinks returns structured CLAIM_RELEASED outcome on execute and replay', async t => {
  const table = memoryTable()
  t.after(table.restore)
  const { event, read } = client()
  await prepareSplit(event)

  // Relay via A -> volunteer2 claims 15 held at A for B (B needs 18)
  assert.equal((await runCommand(event(volunteer1, 'requestRelay', 7))).code, 'OK')
  assert.equal((await runCommand(event(managerA, 'confirmRelay', 8))).code, 'OK')
  assert.equal((await runCommand(event(volunteer2, 'claim', 9, 'BR-001-RELAY', 'B'))).code, 'OK')

  // B shrinks from 18 to 10 (wait: in-transit releases reserved on reviseRequest if > remaining; instead test 18 -> 12 for reserved)
  assert.equal((await runCommand(event(managerB, 'reviseRequest', 10, 'BR-001', 'B', 12))).code, 'OK')

  // Now simulate B shrinking at the exact moment volunteer2 sends pickup with version 9 vs re-claim scenario:
  // Stale version prompts CONFLICT
  assert.equal((await runCommand(event(volunteer2, 'pickup', 9, 'BR-001-RELAY', 'B'))).code, 'CONFLICT')

  // Test pickup auto-release when destination shrinks on a direct claim racing pickup OR legacy mismatched reserved state:
  const { applyCommand, emptyLedger, findTarget } = await import('../src/dispatch-ledger.ts')
  const shrunkLedger = applyCommand(
    table.items.get('RUN#BR-001'),
    volunteer2,
    'claim',
    findTarget('BR-001-RELAY', 'B'),
    at,
  )
  // Force B request down on the ledger directly (simulating another shelter demand drop leaving reserved bundle oversized)
  assert.equal(shrunkLedger.ok, false) // claim correctly blocked at 12

  // Increase B back to 15, claim at v11, then test direct pickup release when destination holds different item or shrinks
  assert.equal((await runCommand(event(managerB, 'reviseRequest', 11, 'BR-001', 'B', 15))).code, 'OK')
  assert.equal((await runCommand(event(volunteer2, 'claim', 12, 'BR-001-RELAY', 'B'))).code, 'OK')
  // Swap B request item on DB item directly to create an un-released mismatch before pickup
  const raw = table.items.get('RUN#BR-001')
  raw.requests.B = { item: 'HOT_MEALS', requested: 15 }
  table.items.set('RUN#BR-001', raw)

  const pickupCmd = event(volunteer2, 'pickup', 13, 'BR-001-RELAY', 'B')
  pickupCmd.fieldName = 'runCommand'
  table.loseNextResponse()
  const firstOutcome = await handler(pickupCmd)
  assert.equal(firstOutcome.ok, true)
  assert.equal(firstOutcome.code, 'CLAIM_RELEASED')
  assert.equal(firstOutcome.message, 'Claim released. Leave the bundle at the pickup point.')

  // Lost-response replay with exact same operationId preserves CLAIM_RELEASED and message!
  const replayOutcome = await handler(pickupCmd)
  assert.equal(replayOutcome.ok, true)
  assert.equal(replayOutcome.code, 'CLAIM_RELEASED')
  assert.equal(replayOutcome.message, 'Claim released. Leave the bundle at the pickup point.')

  const after = await read(volunteer2)
  const relayB = route(after, 'BR-001', 'B')
  assert.equal(relayB.state.bundle.status, 'available')
  assert.equal(relayB.heldAtShelterId, 'A')
  assert.equal(relayB.demand.incoming, 0)
  // Leaf-bundle reconciliation counts 15 relay stock ONCE at Shelter A and 5 delivered at Shelter A
  assert.deepEqual(after.reconciliation.groups[0].states, {
    available: 15, reserved: 0, inTransit: 0, returnPending: 0, delivered: 5,
  })
})

test('full cancellation after pickup reroutes cleanly or uses supervised return with zero-unit child prevention', async t => {
  const table = memoryTable()
  t.after(table.restore)
  const { event, read, preview } = client()

  // Case 1: Full-to-zero cancellation with compatible Shelter B -> full reroute with NO zero-unit BR-001-A child
  for (const cmd of [
    event(coordinator, 'register', 0),
    event(managerA, 'request', 1),
    event(managerB, 'request', 2, 'BR-001', 'B'),
    event(volunteer1, 'claim', 3),
    event(volunteer1, 'pickup', 4),
    event(managerA, 'reviseRequest', 5, 'BR-001', 'A', 0),
  ]) assert.equal((await runCommand(cmd)).code, 'OK')

  const reroutePlan = await preview()
  assert.equal(reroutePlan.code, 'OK')
  assert.deepEqual(reroutePlan.plan, {
    version: 6, bundleId: 'BR-001', sourceShelterId: 'A', sourceQuantity: 0,
    destinationShelterId: 'B', destinationQuantity: 20,
  })
  assert.equal((await handler(acceptEvent(event, reroutePlan.plan))).code, 'OK')
  const storedAfterReroute = table.items.get('RUN#BR-001')
  assert.deepEqual(storedAfterReroute.bundles['BR-001'].childIds, ['BR-001-B'])
  assert.equal(storedAfterReroute.bundles['BR-001-A'], undefined)
  const rerouteSnap = await read(volunteer1)
  assert.equal(route(rerouteSnap, 'BR-001', 'A').bundleAtAnotherShelter, true)
  assert.equal(route(rerouteSnap, 'BR-001', 'B').state.bundle.quantity, 20)
  assert.deepEqual(rerouteSnap.reconciliation.groups[0].states, {
    available: 0, reserved: 0, inTransit: 20, returnPending: 0, delivered: 0,
  })

  // Case 2: Full-to-zero cancellation on BR-002 when no shelter fits -> supervised return BR-002-BUFFER without zero-unit child
  const reg2 = event(coordinator, 'register', 7, 'BR-002', 'A')
  reg2.arguments.item = 'HOT_MEALS'
  reg2.arguments.quantity = 20
  assert.equal((await runCommand(reg2)).code, 'OK')
  const addC = event(coordinator, 'addShelter', 8)
  addC.arguments.hubName = 'Gate 3 Tent'
  addC.arguments.distanceKm = 1.2
  assert.equal((await runCommand(addC)).code, 'OK')
  const reqC = event(managerA, 'request', 9, 'BR-002', 'C')
  reqC.arguments.item = 'HOT_MEALS'
  reqC.arguments.quantity = 20
  assert.equal((await runCommand(reqC)).code, 'OK')
  assert.equal((await runCommand(event(volunteer1, 'claim', 10, 'BR-002', 'C'))).code, 'OK')
  assert.equal((await runCommand(event(volunteer1, 'pickup', 11, 'BR-002', 'C'))).code, 'OK')
  assert.equal((await runCommand(event(managerA, 'reviseRequest', 12, 'BR-002', 'C', 0))).code, 'OK')

  assert.equal((await runCommand(event(coordinator, 'routeToBuffer', 13, 'BR-002', 'C'))).code, 'OK')
  const stored2 = table.items.get('RUN#BR-001')
  assert.deepEqual(stored2.bundles['BR-002'].childIds, ['BR-002-BUFFER'])
  assert.equal(stored2.bundles['BR-002-C'], undefined)
  const snap2 = await read(volunteer1)
  assert.equal(route(snap2, 'BR-002-BUFFER', 'C').state.bundle.status, 'return-pending')
  assert.equal(route(snap2, 'BR-002-BUFFER', 'C').assignedToMe, true)
  const br2Group = snap2.reconciliation.groups.find(g => g.rootId === 'BR-002')
  assert.deepEqual(br2Group.states, { available: 0, reserved: 0, inTransit: 0, returnPending: 20, delivered: 0 })
  assert.match(br2Group.nextAction, /count pending return/i)
})

test('getPublicDiscovery exposes approved shelter needs without private owner or event details', { timeout: 3000 }, async t => {
  const table = memoryTable()
  t.after(table.restore)
  const { event } = client()

  for (const cmd of [
    event(coordinator, 'register', 0),
    event(managerA, 'request', 1),
    event(volunteer1, 'claim', 2),
  ]) assert.equal((await runCommand(cmd)).code, 'OK')

  const publicResult = await handler({
    identity: null,
    info: { fieldName: 'getPublicDiscovery' },
    arguments: {},
  })
  assert.equal(publicResult.ok, true)
  const parsed = JSON.parse(publicResult.snapshot)
  assert.equal(parsed.version, 3)
  assert.equal(parsed.shelterNeeds.length, 1)
  assert.equal(parsed.shelterNeeds[0].shelterId, 'A')
  assert.equal(parsed.shelterNeeds[0].requested, 20)
  assert.equal(parsed.shelterNeeds[0].reserved, 20)
  assert.equal(parsed.shelterNeeds[0].inTransit, 0)
  assert.equal(parsed.shelterNeeds[0].received, 0)
  assert.equal(parsed.shelterNeeds[0].needed, 0)

  const rawText = publicResult.snapshot
  assert.equal(rawText.includes('volunteer-1'), false)
  assert.equal(rawText.includes('events'), false)
  assert.equal(rawText.includes('claimVersion'), false)
  assert.equal(rawText.includes('returnReason'), false)
})

test('M9B server-timed expiry respects RESERVATION_TTL_MINUTES, claimId atomic guard, relay preservation, and pickup race', { timeout: 3000 }, async t => {
  const prevTtl = process.env.RESERVATION_TTL_MINUTES
  process.env.RESERVATION_TTL_MINUTES = '15'
  t.after(() => {
    if (prevTtl === undefined) delete process.env.RESERVATION_TTL_MINUTES
    else process.env.RESERVATION_TTL_MINUTES = prevTtl
  })

  // Step 1: applyCommand with configurable 15-minute TTL + relay stock stored at A
  let ledger = normalizeLedger(emptyLedger)
  const targetA = { bundleId: 'BR-001', shelterId: 'A' }
  const targetB = { bundleId: 'BR-001', shelterId: 'B' }
  ledger = applyCommand(ledger, coordinator, 'register', targetA, '2026-12-18T10:00:00Z', null, undefined, null, null, { item: 'BLANKET', quantity: 20 }).ledger
  ledger = applyCommand(ledger, managerA, 'request', targetA, '2026-12-18T10:01:00Z', null, undefined, null, null, { item: 'BLANKET', quantity: 20 }).ledger
  ledger = applyCommand(ledger, volunteer1, 'claim', targetA, '2026-12-18T10:02:00Z').ledger
  ledger = applyCommand(ledger, volunteer1, 'pickup', targetA, '2026-12-18T10:03:00Z').ledger
  ledger = applyCommand(ledger, managerA, 'reviseRequest', targetA, '2026-12-18T10:04:00Z', 10).ledger
  ledger = applyCommand(ledger, volunteer1, 'requestRelay', targetA, '2026-12-18T10:05:00Z').ledger
  ledger = applyCommand(ledger, managerA, 'confirmRelay', targetA, '2026-12-18T10:06:00Z').ledger
  ledger = applyCommand(ledger, managerB, 'request', targetB, '2026-12-18T10:07:00Z', null, undefined, null, null, { item: 'BLANKET', quantity: 10 }).ledger

  const relayTarget = { bundleId: 'BR-001-RELAY', shelterId: 'B' }
  const claimedRelay = applyCommand(ledger, volunteer1, 'claim', relayTarget, '2026-12-18T10:10:00Z')
  assert.equal(claimedRelay.ok, true)
  const relayClaimId = claimedRelay.ledger.bundles['BR-001-RELAY'].claimId
  assert.ok(relayClaimId)
  assert.equal(claimedRelay.ledger.bundles['BR-001-RELAY'].claimExpiresAt, '2026-12-18T10:25:00.000Z')

  // Before 15m TTL expires -> rejected
  const tooEarly = applyCommand(claimedRelay.ledger, coordinator, 'expireReservation', relayTarget, '2026-12-18T10:24:00Z', null, undefined, null, null, { claimId: relayClaimId })
  assert.equal(tooEarly.ok, false)
  assert.equal(tooEarly.code, 'INVALID_TRANSITION')

  // Mismatched claimId -> rejected with CONFLICT
  const wrongClaimId = applyCommand(claimedRelay.ledger, coordinator, 'expireReservation', relayTarget, '2026-12-18T10:26:00Z', null, undefined, null, null, { claimId: 'CLAIM#999' })
  assert.equal(wrongClaimId.ok, false)
  assert.equal(wrongClaimId.code, 'CONFLICT')

  // Matching claimId after 15m TTL -> expired and relay stock stays heldAtShelterId 'A'
  const expiredRelay = applyCommand(claimedRelay.ledger, coordinator, 'expireReservation', relayTarget, '2026-12-18T10:26:00Z', null, undefined, null, null, { claimId: relayClaimId })
  assert.equal(expiredRelay.ok, true)
  assert.equal(expiredRelay.ledger.bundles['BR-001-RELAY'].status, 'available')
  assert.equal(expiredRelay.ledger.bundles['BR-001-RELAY'].heldAtShelterId, 'A')

  // Step 2: Concurrent pickup vs expireReservation in DynamoDB -> only 1 outcome commits
  const table = memoryTable()
  t.after(table.restore)
  const { event } = client()
  for (const cmd of [
    event(coordinator, 'register', 0),
    event(managerA, 'request', 1),
    event(volunteer1, 'claim', 2),
  ]) assert.equal((await runCommand(cmd)).code, 'OK')

  // Backdate claimExpiresAt slightly in stored table so expiry would be eligible if it wins the race
  const stored = table.items.get('RUN#BR-001')
  const storedClaimId = stored.bundles['BR-001'].claimId
  stored.bundles['BR-001'].claimExpiresAt = new Date(Date.now() - 60_000).toISOString()

  table.waitForTwoClaims(3)
  const pickupOp = event(volunteer1, 'pickup', 3)
  const expireCmd = event(coordinator, 'expireReservation', 3)
  expireCmd.arguments.claimId = storedClaimId
  const outcomes = await Promise.all([runCommand(pickupOp), runCommand(expireCmd)])
  const codes = outcomes.map(r => r.code).sort()
  assert.ok(codes.includes('CONFLICT'), `Expected one CONFLICT loser, got ${codes.join(', ')}`)
  assert.equal(outcomes.filter(r => r.ok).length, 1)
  const afterRace = table.items.get('RUN#BR-001')
  assert.equal(afterRace.events.length, 4)
  assert.equal(afterRace.bundles['BR-001'].status, 'available')
})

test('M9B late in-transit stock never auto-expires and escalates cleanly to human follow-up', () => {
  let ledger = normalizeLedger(emptyLedger)
  const targetA = { bundleId: 'BR-001', shelterId: 'A' }
  ledger = applyCommand(ledger, coordinator, 'register', targetA, '2026-12-18T10:00:00Z', null, undefined, null, null, { item: 'BLANKET', quantity: 20 }).ledger
  ledger = applyCommand(ledger, managerA, 'request', targetA, '2026-12-18T10:01:00Z', null, undefined, null, null, { item: 'BLANKET', quantity: 20 }).ledger
  ledger = applyCommand(ledger, volunteer1, 'claim', targetA, '2026-12-18T10:02:00Z').ledger
  ledger = applyCommand(ledger, volunteer1, 'pickup', targetA, '2026-12-18T10:05:00Z').ledger

  // Late snapshot (60m later) marks route lateInTransit without expiring stock
  const lateSnap = dispatchSnapshot(ledger, coordinator, '2026-12-18T11:05:00Z')
  assert.equal(lateSnap.reservationTtlMinutes, 45)
  assert.equal(lateSnap.routes[0].lateInTransit, true)
  assert.equal(lateSnap.routes[0].escalatedToHuman, false)

  // Expiry attempt on late in-transit stock must reject and never auto-release
  const expireAttempt = applyCommand(ledger, coordinator, 'expireReservation', targetA, '2026-12-18T11:05:00Z')
  assert.equal(expireAttempt.ok, false)
  assert.match(expireAttempt.message, /never auto-expires/i)

  // Escalate late transit alerts human while preserving in-transit volunteer custody
  const escalated = applyCommand(ledger, coordinator, 'escalateLateTransit', targetA, '2026-12-18T11:05:00Z')
  assert.equal(escalated.ok, true)
  assert.equal(escalated.ledger.bundles['BR-001'].status, 'in transit')
  assert.equal(escalated.ledger.bundles['BR-001'].owner, volunteer1.sub)
  const afterSnap = dispatchSnapshot(escalated.ledger, coordinator, '2026-12-18T11:06:00Z')
  assert.equal(afterSnap.routes[0].escalatedToHuman, true)
  assert.match(afterSnap.reconciliation.groups[0].nextAction, /late trip escalated/i)
})

test('M9B lost pickup response with exact operationId replay records one pickup event', { timeout: 3000 }, async t => {
  const table = memoryTable()
  t.after(table.restore)
  const { event } = client()

  for (const cmd of [
    event(coordinator, 'register', 0),
    event(managerA, 'request', 1),
    event(volunteer1, 'claim', 2),
  ]) assert.equal((await runCommand(cmd)).code, 'OK')

  table.loseNextResponse()
  const pickupOp = event(volunteer1, 'pickup', 3)
  const firstAttempt = await runCommand(pickupOp)
  assert.equal(firstAttempt.code, 'OK')

  const replayed = await runCommand(pickupOp)
  assert.equal(replayed.code, 'OK')
  assert.equal(replayed.ok, true)
  const parsed = JSON.parse(replayed.snapshot)
  assert.equal(parsed.version, 4)
  assert.equal(parsed.state.bundle.status, 'in transit')
  assert.equal(table.items.get('RUN#BR-001').events.length, 4)
})

test('M9C excludes closed shelters with reason, protects pickup notes, deduplicates exception escalation, and enforces partial receipt custody', { timeout: 3000 }, async t => {
  const table = memoryTable()
  t.after(table.restore)
  const { read, preview, event } = client()

  // Setup: register 20 blankets, open CRITICAL request at Shelter B (18), NORMAL at A (20), pick up to A, revise A -> 5
  const reqB = event(managerB, 'request', 1, 'BR-001', 'B')
  reqB.arguments.quantity = 18
  reqB.arguments.urgency = 'CRITICAL'
  for (const cmd of [
    event(coordinator, 'register', 0),
    reqB,
    event(managerA, 'request', 2, 'BR-001', 'A'),
    event(volunteer1, 'claim', 3, 'BR-001', 'A'),
    event(volunteer1, 'pickup', 4, 'BR-001', 'A'),
    event(managerA, 'reviseRequest', 5, 'BR-001', 'A', 5),
  ]) assert.equal((await runCommand(cmd)).code, 'OK')

  // Coordinator updates private pickup gate notes & landmark; public discovery hides them
  const instrCmd = event(coordinator, 'updatePointInstructions', 6)
  instrCmd.arguments.pickupHours = '19:00-01:00 IST'
  instrCmd.arguments.landmark = 'Behind North Clinic'
  instrCmd.arguments.gateNotes = 'Ask watchman Raju at gate 3'
  assert.equal((await runCommand(instrCmd)).code, 'OK')

  const pubRes = await handler({ identity: null, info: { fieldName: 'getPublicDiscovery' }, arguments: {} })
  assert.equal(pubRes.snapshot.includes('Behind North Clinic'), false)
  assert.equal(pubRes.snapshot.includes('gate 3'), false)

  // Temporarily close Shelter B -> excluded with reason; overridePriority on closed B rejects; acceptSplit blocks detour to closed B
  const closeB = event(managerB, 'updateShelterStatus', 7, 'BR-001', 'B')
  closeB.arguments.temporarilyClosed = true
  closeB.arguments.reason = 'Gate locked for maintenance'
  assert.equal((await runCommand(closeB)).code, 'OK')

  const previewWhileClosed = await preview(volunteer1)
  assert.equal(previewWhileClosed.ok, false)
  assert.equal(previewWhileClosed.code, 'NO_MATCH')

  const snapClosed = await read(coordinator)
  const bRankRoute = snapClosed.routes.find(r => r.bundleId === 'BR-001' && r.shelterId === 'B')
  assert.equal(bRankRoute.pickupInstructions.landmark, 'Behind North Clinic')

  // Exception queue contains changed-trip for BR-001; escalateException deduplicates by (key, revision)
  const changedEx = snapClosed.exceptions.find(ex => ex.key === 'changed-trip:BR-001')
  assert.ok(changedEx)
  const esc1 = event(coordinator, 'escalateException', 8)
  esc1.arguments.exceptionKey = changedEx.key
  assert.equal((await runCommand(esc1)).code, 'OK')
  const esc2 = event(coordinator, 'escalateException', 9)
  esc2.arguments.exceptionKey = changedEx.key
  assert.equal((await runCommand(esc2)).code, 'INVALID_TRANSITION')

  // Reopen Shelter B, run split 5/15 -> A receives 5 -> B partially receives 12 of 15
  const reopenB = event(managerB, 'updateShelterStatus', 9, 'BR-001', 'B')
  reopenB.arguments.temporarilyClosed = false
  assert.equal((await runCommand(reopenB)).code, 'OK')

  // Confirm match ranking on BR-002 shows closed/open explanation cleanly before split
  const reg2 = event(coordinator, 'register', 10, 'BR-002', 'A')
  reg2.arguments.quantity = 5
  assert.equal((await runCommand(reg2)).code, 'OK')
  const snap2 = await read(volunteer1)
  const bRank = route(snap2, 'BR-002', 'B').matchRankings.find(r => r.shelterId === 'B')
  assert.equal(bRank.eligible, true)
  const aRank = route(snap2, 'BR-002', 'A').matchRankings.find(r => r.shelterId === 'A')
  assert.equal(aRank.eligible, false)
  assert.match(aRank.reason, /Excluded · Remaining need/i)

  // Override priority on BR-002 -> B with recorded reason succeeds
  const ovr = event(coordinator, 'overridePriority', 11, 'BR-002', 'B')
  ovr.arguments.reason = 'Night shift priority dispatch'
  assert.equal((await runCommand(ovr)).code, 'OK')
  const snapOvr = await read(volunteer1)
  assert.equal(route(snapOvr, 'BR-002', 'B').matchRankings.find(r => r.shelterId === 'B').overriddenReason, 'Night shift priority dispatch')

  // Accept 5/15 split on BR-001 -> A receives 5, B records partial receipt of 12 (leaving 3 with driver)
  const splitCmd = event(volunteer1, 'acceptSplit', 12, 'BR-001', 'A')
  splitCmd.arguments.destinationShelterId = 'B'
  assert.equal((await runCommand(splitCmd)).code, 'OK')
  assert.equal((await runCommand(event(managerA, 'receive', 13, 'BR-001-A', 'A'))).code, 'OK')

  const partialB = event(managerB, 'receive', 14, 'BR-001-B', 'B')
  partialB.arguments.acceptedQuantity = 12
  partialB.arguments.reason = 'Only 12 fit in shelter rack tonight'
  assert.equal((await runCommand(partialB)).code, 'OK')

  // Check exact M9C conservation & demand: 5 at A + 12 at B + 3 still with driver = 20; B asked 18 so still needs 6
  const snapPartial = await read(coordinator)
  const br1Group = snapPartial.reconciliation.groups.find(g => g.rootId === 'BR-001')
  assert.deepEqual(br1Group.states, { available: 0, reserved: 0, inTransit: 0, returnPending: 3, delivered: 17 })
  assert.equal(snapPartial.reconciliation.shelterNeeds.find(s => s.shelterId === 'B').needed, 6)
  assert.equal(snapPartial.handoffSummary.includes('volunteer-1'), false)
  assert.equal(snapPartial.handoffSummary.includes('Behind North Clinic'), false)

  // Driver acknowledges 3 remaining in hand
  assert.equal((await runCommand(event(volunteer1, 'acknowledgePartialRemaining', 15, 'BR-001-B-REM', 'B'))).code, 'OK')

  // Second account (coordinator / volunteer2) CANNOT close unresolved 3 without physical evidence
  const badResolve = event(coordinator, 'resolveDiscrepancy', 16, 'BR-001-B-REM', 'B')
  badResolve.arguments.discrepancyStatus = 'missing'
  badResolve.arguments.reason = 'no'
  assert.equal((await runCommand(badResolve)).code, 'FORBIDDEN')

  // Coordinator resolves with verifiable evidence -> missingTotal tracks 3 separately from damagedTotal, and missing cannot become available
  const goodResolve = event(coordinator, 'resolveDiscrepancy', 16, 'BR-001-B-REM', 'B')
  goodResolve.arguments.discrepancyStatus = 'missing'
  goodResolve.arguments.reason = 'Signed bay tally #44 confirms 3 unaccounted'
  assert.equal((await runCommand(goodResolve)).code, 'OK')
  const snapResolved = await read(coordinator)
  assert.equal(snapResolved.missingTotal, 3)
  assert.equal(snapResolved.damagedTotal, 0)
})

test('M10A supports event 101+, pagination, multi-lot and multi-item requests without cross-item mixing, shift closeout carry-forward, org isolation, and backup restore', { timeout: 5000 }, async t => {
  const table = memoryTable()
  t.after(table.restore)
  const { read, event } = client()

  // 1. Multi-lot at one yard + independent blankets & child jackets + item-specific damage at Shelter A
  const regBlankets = event(coordinator, 'registerLot', 0, 'BR-001', 'A')
  regBlankets.arguments.item = 'BLANKET'
  regBlankets.arguments.quantity = 20
  regBlankets.arguments.lotId = 'BR-001'
  assert.equal((await runCommand(regBlankets)).code, 'OK')

  const regBlankets2 = event(coordinator, 'registerLot', 1, 'BR-001', 'A')
  regBlankets2.arguments.item = 'BLANKET'
  regBlankets2.arguments.quantity = 10
  regBlankets2.arguments.lotId = 'BR-001-LOT-2'
  assert.equal((await runCommand(regBlankets2)).code, 'OK')

  const regJackets = event(coordinator, 'registerLot', 2, 'BR-001', 'A')
  regJackets.arguments.item = 'JACKET:CHILD:S'
  regJackets.arguments.quantity = 12
  regJackets.arguments.lotId = 'BR-001-LOT-3'
  assert.equal((await runCommand(regJackets)).code, 'OK')

  // Shelter A opens BOTH blankets (20) AND child jackets (12) requests independently
  const reqBlanketA = event(managerA, 'request', 3, 'BR-001', 'A')
  reqBlanketA.arguments.item = 'BLANKET'
  reqBlanketA.arguments.quantity = 20
  assert.equal((await runCommand(reqBlanketA)).code, 'OK')

  const reqJacketA = event(managerA, 'request', 4, 'BR-001', 'A')
  reqJacketA.arguments.item = 'JACKET:CHILD:S'
  reqJacketA.arguments.quantity = 12
  assert.equal((await runCommand(reqJacketA)).code, 'OK')

  // Claim, pickup, and deliver blankets on BR-001 -> child jackets still unmet (12 needed), never mixed!
  for (const cmd of [
    event(volunteer1, 'claim', 5, 'BR-001', 'A'),
    event(volunteer1, 'pickup', 6, 'BR-001', 'A'),
    event(managerA, 'receive', 7, 'BR-001', 'A'),
  ]) assert.equal((await runCommand(cmd)).code, 'OK')

  const snapAfterBlankets = await read(coordinator)
  assert.equal(snapAfterBlankets.itemTotals.BLANKET.delivered, 20)
  assert.equal(snapAfterBlankets.itemTotals.BLANKET.available, 10)
  assert.equal(snapAfterBlankets.itemTotals['JACKET:CHILD:S'].available, 12)
  assert.equal(snapAfterBlankets.reconciliation.shelterNeeds.find(n => n.shelterId === 'A' && n.item === 'BLANKET').needed, 0)
  assert.equal(snapAfterBlankets.reconciliation.shelterNeeds.find(n => n.shelterId === 'A' && n.item === 'JACKET:CHILD:S').needed, 12)

  // 2. Named member scoping & revoked member protection + contact data minimization
  const badInvite = event(coordinator, 'inviteMember', 8)
  badInvite.arguments.memberId = 'partner-c'
  badInvite.arguments.displayName = 'rita@example.org'
  badInvite.arguments.memberRole = 'ShelterManager'
  badInvite.arguments.assignedShelterIds = ['B']
  assert.equal((await runCommand(badInvite)).code, 'INVALID_INPUT')

  const goodInvite = event(coordinator, 'inviteMember', 8)
  goodInvite.arguments.memberId = 'partner-b'
  goodInvite.arguments.displayName = 'Asha B.'
  goodInvite.arguments.memberRole = 'ShelterManager'
  goodInvite.arguments.assignedShelterIds = ['B']
  assert.equal((await runCommand(goodInvite)).code, 'OK')

  // Invited partner-b can open Shelter B request WITHOUT Cognito group ShelterManagerB, and only sees Shelter B
  const partnerIdentity = { sub: 'partner-b', groups: ['Volunteer'] }
  const reqB = event(partnerIdentity, 'request', 9, 'BR-001', 'B')
  reqB.arguments.item = 'BLANKET'
  reqB.arguments.quantity = 15
  assert.equal((await runCommand(reqB)).code, 'OK')
  const partnerView = await read(partnerIdentity)
  assert.deepEqual(partnerView.shelters.map(s => s.id), ['B'])

  // 3. Exceed 100 events (event 101+ succeeds) & verify event pagination
  let ver = 10
  for (let i = 0; i < 96; i += 1) {
    const rev = event(managerA, 'reviseRequest', ver, 'BR-001', 'A', 20 + (i % 2 === 0 ? 1 : 0))
    rev.arguments.item = 'BLANKET'
    const res = await runCommand(rev)
    assert.equal(res.code, 'OK')
    ver += 1
  }
  const page1Res = await getRun({ identity: coordinator, arguments: { eventOffset: 0, eventLimit: 50 } })
  const page1 = JSON.parse(page1Res.snapshot)
  assert.ok(page1.eventPagination.totalEvents > 100, `Expected > 100 events, got ${page1.eventPagination.totalEvents}`)
  assert.equal(page1.eventPagination.hasMore, true)
  assert.equal(page1.paginatedEvents.length, 50)

  // 4. Close Shift 1 with physical audit -> export closeout -> open Shift 2 -> yesterday's delivered 20 BLANKET do NOT satisfy Shift 2!
  const closeCmd = event(coordinator, 'closeShift', ver)
  closeCmd.arguments.physicalCount = 22 // 10 blankets + 12 child jackets
  closeCmd.arguments.reason = 'Midnight physical tally matches ledger'
  assert.equal((await runCommand(closeCmd)).code, 'OK')

  const exportedShift1 = await handler({
    identity: coordinator,
    info: { fieldName: 'exportShift' },
    arguments: { shiftId: 'SHIFT#1' },
  })
  assert.equal(exportedShift1.ok, true)
  assert.match(exportedShift1.csv, /shelterNeed,B,BLANKET/)

  const openNextCmd = event(coordinator, 'openNextShift', ver + 1)
  openNextCmd.arguments.nextShiftId = 'SHIFT#2'
  openNextCmd.arguments.shiftLabel = 'Night Shift 2'
  const nextShiftRes = await runCommand(openNextCmd)
  assert.equal(nextShiftRes.code, 'OK')
  const shift2 = JSON.parse(nextShiftRes.snapshot)
  assert.equal(shift2.shiftId, 'SHIFT#2')
  // Yesterday's delivered 20 blankets at A did NOT carry into Shift 2, while unmet 15 at B and 12 jackets at A did carry!
  assert.equal(shift2.reconciliation.shelterNeeds.find(n => n.shelterId === 'B' && n.item === 'BLANKET').needed, 15)
  assert.equal(shift2.reconciliation.shelterNeeds.find(n => n.shelterId === 'A' && n.item === 'JACKET:CHILD:S').needed, 12)
  assert.equal(shift2.reconciliation.shelterNeeds.find(n => n.shelterId === 'A' && n.item === 'BLANKET'), undefined)

  // Shelter A places a repeat request for 10 blankets on Shift 2; only Shift 2 donations (BR-001-LOT-2 = 10) satisfy it!
  const repeatReqA = event(managerA, 'request', 0, 'BR-001', 'A')
  repeatReqA.arguments.shiftId = 'SHIFT#2'
  repeatReqA.arguments.item = 'BLANKET'
  repeatReqA.arguments.quantity = 10
  assert.equal((await runCommand(repeatReqA)).code, 'OK')
  const s2Snap = JSON.parse((await getRun({ identity: coordinator, arguments: { shiftId: 'SHIFT#2' } })).snapshot)
  assert.equal(s2Snap.reconciliation.shelterNeeds.find(n => n.shelterId === 'A' && n.item === 'BLANKET').received, 0)
  assert.equal(s2Snap.reconciliation.shelterNeeds.find(n => n.shelterId === 'A' && n.item === 'BLANKET').needed, 10)

  // 5. Organization isolation: ORG#ALPHA & ORG#BETA both use bundle label 'BR-001' without seeing each other's records
  const alphaInvite = {
    version: 0,
    orgId: 'ORG#ALPHA',
    shiftId: 'SHIFT#1',
    bundles: {},
    requests: {},
    members: {
      'alpha-coord': {
        memberId: 'alpha-coord',
        displayName: 'Alpha Coord',
        orgId: 'ORG#ALPHA',
        role: 'Coordinator',
        assignedHubIds: [],
        assignedShelterIds: [],
        status: 'active',
        invitedAt: at,
        invitedBy: 'system',
      },
    },
    events: [],
  }
  const betaLedger = {
    ...alphaInvite,
    orgId: 'ORG#BETA',
    members: {
      'beta-coord': {
        ...alphaInvite.members['alpha-coord'],
        memberId: 'beta-coord',
        displayName: 'Beta Coord',
        orgId: 'ORG#BETA',
      },
    },
  }
  table.items.set('RUN#ORG#ALPHA#SHIFT#1', alphaInvite)
  table.items.set('RUN#ORG#BETA#SHIFT#1', betaLedger)

  const alphaCoord = { sub: 'alpha-coord', groups: ['Coordinator'] }
  const betaCoord = { sub: 'beta-coord', groups: ['Coordinator'] }

  const regAlpha = event(alphaCoord, 'register', 0, 'BR-001', 'A')
  regAlpha.arguments.orgId = 'ORG#ALPHA'
  regAlpha.arguments.quantity = 14
  assert.equal((await runCommand(regAlpha)).code, 'OK')

  const regBeta = event(betaCoord, 'register', 0, 'BR-001', 'A')
  regBeta.arguments.orgId = 'ORG#BETA'
  regBeta.arguments.quantity = 9
  assert.equal((await runCommand(regBeta)).code, 'OK')

  const crossRead = await getRun({ identity: alphaCoord, arguments: { orgId: 'ORG#BETA', shiftId: 'SHIFT#1' } })
  assert.equal(crossRead.code, 'FORBIDDEN')
  const crossExport = await handler({
    identity: alphaCoord,
    info: { fieldName: 'exportShift' },
    arguments: { orgId: 'ORG#BETA', shiftId: 'SHIFT#1' },
  })
  assert.equal(crossExport.code, 'FORBIDDEN')

  // 6. Backup restore verification: restore ORG#ALPHA backup into verification shift and assert counts reconcile identically
  const origAlpha = table.items.get('RUN#ORG#ALPHA#SHIFT#1')
  const restoreRes = await handler({
    identity: alphaCoord,
    info: { fieldName: 'restoreShift' },
    arguments: { orgId: 'ORG#ALPHA', shiftId: 'SHIFT#VERIFY', backupJson: JSON.stringify(origAlpha) },
  })
  assert.equal(restoreRes.ok, true)
  const restoredSnap = JSON.parse(restoreRes.snapshot)
  const origAlphaSnap = JSON.parse((await getRun({ identity: alphaCoord, arguments: { orgId: 'ORG#ALPHA', shiftId: 'SHIFT#1' } })).snapshot)
  assert.deepEqual(restoredSnap.itemTotals, origAlphaSnap.itemTotals)
  assert.deepEqual(restoredSnap.reconciliation, origAlphaSnap.reconciliation)
})

test('M10B enforces blanket-only pilot scope and exports redacted shift report without leaking member IDs', async t => {
  const table = memoryTable()
  t.after(table.restore)
  const { read, event } = client()

  const enablePilot = event(coordinator, 'setPilotMode', 0, 'BR-001', 'A')
  enablePilot.arguments.pilotMode = 'blanket-only'
  const pilotRes = await runCommand(enablePilot)
  assert.equal(pilotRes.ok, true)
  assert.equal(JSON.parse(pilotRes.snapshot).pilotMode, 'blanket-only')

  // Food and medical items are blocked while blanket-only shadow pilot is active
  const foodReg = event(coordinator, 'register', 1, 'BR-001', 'A')
  foodReg.arguments.item = 'HOT_MEALS'
  foodReg.arguments.quantity = 20
  assert.equal((await runCommand(foodReg)).code, 'PILOT_SCOPE_BLOCKED')

  const medReq = event(managerA, 'request', 1, 'BR-001', 'A')
  medReq.arguments.item = 'MEDICAL_KIT'
  medReq.arguments.quantity = 10
  assert.equal((await runCommand(medReq)).code, 'PILOT_SCOPE_BLOCKED')

  // Blankets proceed end-to-end under shadow pilot
  const blanketReg = event(coordinator, 'register', 1, 'BR-001', 'A')
  blanketReg.arguments.item = 'BLANKET'
  blanketReg.arguments.quantity = 20
  assert.equal((await runCommand(blanketReg)).code, 'OK')

  const blanketReq = event(managerA, 'request', 2, 'BR-001', 'A')
  blanketReq.arguments.item = 'BLANKET'
  blanketReq.arguments.quantity = 20
  assert.equal((await runCommand(blanketReq)).code, 'OK')

  assert.equal((await runCommand(event(volunteer1, 'claim', 3, 'BR-001', 'A'))).code, 'OK')

  const exp = await handler({
    identity: coordinator,
    info: { fieldName: 'exportShift' },
    arguments: { orgId: 'ORG#DEFAULT', shiftId: 'SHIFT#1' },
  })
  assert.equal(exp.ok, true)
  assert.match(exp.redactedReport, /Pilot Mode: \*\*blanket-only\*\*/)
  assert.match(exp.redactedReport, /Assigned Volunteer \(redacted\)/)
  assert.equal(exp.redactedReport.includes('v1@'), false)

  // Verify snapshot continues reporting pilotMode
  const latest = await read(coordinator)
  assert.equal(latest.pilotMode, 'blanket-only')
})

test('M11 supports verified entrance pins, non-mutating handoff codes with guards, bounded 2-stop combined claims, and dock leases without locking stock', async t => {
  const table = memoryTable()
  t.after(table.restore)
  const { read, event } = client()

  // 1. Verified entrance pin saved & exposed to authorized members, hidden from getPublicDiscovery
  const pinCmd = event(coordinator, 'updatePointInstructions', 0, 'BR-001', 'A')
  pinCmd.arguments.pickupHours = '19:00-01:30 IST'
  pinCmd.arguments.landmark = 'North gate opposite metro pillar 4'
  pinCmd.arguments.gateNotes = 'Ask watchman for rack B'
  pinCmd.arguments.entrancePin = '28.6139,77.2090'
  assert.equal((await runCommand(pinCmd)).code, 'OK')

  const pubRes = await handler({ info: { fieldName: 'getPublicDiscovery' }, arguments: {} })
  const pubSnap = JSON.parse(pubRes.snapshot)
  assert.equal(JSON.stringify(pubSnap).includes('28.6139,77.2090'), false)

  // 2. Bounded 2-stop combined claim (8 at A + 7 at B = 15 blankets at BR-001)
  const reg15 = event(coordinator, 'register', 1, 'BR-001', 'A')
  reg15.arguments.item = 'BLANKET'
  reg15.arguments.quantity = 15
  assert.equal((await runCommand(reg15)).code, 'OK')

  const reqA8 = event(managerA, 'request', 2, 'BR-001', 'A')
  reqA8.arguments.item = 'BLANKET'
  reqA8.arguments.quantity = 8
  assert.equal((await runCommand(reqA8)).code, 'OK')

  const reqB7 = event(managerB, 'request', 3, 'BR-001', 'B')
  reqB7.arguments.item = 'BLANKET'
  reqB7.arguments.quantity = 7
  assert.equal((await runCommand(reqB7)).code, 'OK')

  const previewCombined = await handler({
    identity: volunteer1,
    info: { fieldName: 'previewCombinedPlan' },
    arguments: { bundleId: 'BR-001', shelterId: 'A', destinationShelterId: 'B' },
  })
  assert.equal(previewCombined.ok, true)
  assert.equal(previewCombined.combinedPlan.totalQuantity, 15)
  assert.deepEqual(
    previewCombined.combinedPlan.stops.map(s => [s.shelterId, s.quantity]),
    [['A', 8], ['B', 7]],
  )
  // Preview changed zero state (BR-001 still available)
  assert.equal((await read(volunteer1)).routes.find(r => r.bundleId === 'BR-001' && r.shelterId === 'A').state.bundle.status, 'available')

  // If Shelter B shrinks from 7 -> 4 before commit, stale acceptCombinedPlan rejects atomically
  const shrinkB = event(managerB, 'reviseRequest', 4, 'BR-001', 'B')
  shrinkB.arguments.requestedTotal = 4
  assert.equal((await runCommand(shrinkB)).code, 'OK')

  const staleAccept = event(volunteer1, 'acceptCombinedPlan', 5, 'BR-001', 'A')
  staleAccept.arguments.destinationShelterId = 'B'
  assert.equal((await runCommand(staleAccept)).code, 'CONFLICT')
  assert.equal((await read(volunteer1)).routes.find(r => r.bundleId === 'BR-001' && r.shelterId === 'A').state.bundle.status, 'available')

  // Restore B to 7 and accept combined plan -> two reserved child deliveries with verification codes
  const restoreB = event(managerB, 'reviseRequest', 5, 'BR-001', 'B')
  restoreB.arguments.requestedTotal = 7
  assert.equal((await runCommand(restoreB)).code, 'OK')

  const acceptCombined = event(volunteer1, 'acceptCombinedPlan', 6, 'BR-001', 'A')
  acceptCombined.arguments.destinationShelterId = 'B'
  const combinedRes = await runCommand(acceptCombined)
  assert.equal(combinedRes.ok, true)
  const combinedSnap = JSON.parse(combinedRes.snapshot)
  const routeA = combinedSnap.routes.find(r => r.shelterId === 'A' && r.deliveryBundleId === 'BR-001-A')
  const routeB = combinedSnap.routes.find(r => r.shelterId === 'B' && r.deliveryBundleId === 'BR-001-B')
  assert.equal(routeA.state.bundle.quantity, 8)
  assert.equal(routeB.state.bundle.quantity, 7)
  assert.equal(routeA.pickupInstructions.entrancePin, '28.6139,77.2090')
  assert.ok(routeA.handoffCode && routeB.handoffCode)

  // 3. Handoff code inspect (non-mutating) rejects parent bundle, wrong shelter, and duplicate after confirm
  const versionBeforeScan = combinedSnap.version
  const parentCheck = await handler({
    identity: managerA,
    info: { fieldName: 'inspectHandoffCode' },
    arguments: { code: 'BR-001', shelterId: 'A' },
  })
  assert.equal(parentCheck.code, 'INVALID_PARENT_CODE')

  const wrongShelterCheck = await handler({
    identity: managerB,
    info: { fieldName: 'inspectHandoffCode' },
    arguments: { code: routeA.handoffCode, shelterId: 'B' },
  })
  assert.equal(wrongShelterCheck.code, 'WRONG_SHELTER')

  const validScanA = await handler({
    identity: managerA,
    info: { fieldName: 'inspectHandoffCode' },
    arguments: { code: routeA.handoffCode, shelterId: 'A' },
  })
  assert.equal(validScanA.ok, true)
  assert.equal(validScanA.quantity, 8)
  // Scan alone does not change ledger version or state
  assert.equal((await read(coordinator)).version, versionBeforeScan)

  // Wrong code on receive rejects; right code on receive confirms and subsequent duplicate fails cleanly
  assert.equal((await runCommand(event(volunteer1, 'pickup', 7, 'BR-001-A', 'A'))).code, 'OK')
  const badRecv = event(managerA, 'receive', 8, 'BR-001-A', 'A')
  badRecv.arguments.handoffCode = routeB.handoffCode
  assert.equal((await runCommand(badRecv)).code, 'WRONG_SHELTER')

  const goodRecv = event(managerA, 'receive', 8, 'BR-001-A', 'A')
  goodRecv.arguments.handoffCode = routeA.handoffCode
  assert.equal((await runCommand(goodRecv)).code, 'OK')

  const dupScan = await handler({
    identity: managerA,
    info: { fieldName: 'inspectHandoffCode' },
    arguments: { code: routeA.handoffCode, shelterId: 'A' },
  })
  assert.equal(dupScan.code, 'DUPLICATE_HANDOFF')

  // Expired child reservation reports EXPIRED_CODE
  const rawRun = table.items.get('RUN#BR-001')
  rawRun.bundles['BR-001-B'].claimExpiresAt = '2020-01-01T00:00:00.000Z'
  const expScan = await handler({
    identity: managerB,
    info: { fieldName: 'inspectHandoffCode' },
    arguments: { code: routeB.handoffCode, shelterId: 'B' },
  })
  assert.equal(expScan.code, 'EXPIRED_CODE')

  // 4. Shared dock slot lease: blocks contending holder, keeps read-only views open, expiry never releases stock
  const lease1 = event(volunteer1, 'acquireDockLease', 9, 'BR-001', 'A')
  lease1.arguments.dockSlotId = 'DOCK#BR-001'
  assert.equal((await runCommand(lease1)).code, 'OK')

  const lease2Conflict = event(volunteer2, 'acquireDockLease', 10, 'BR-001', 'A')
  lease2Conflict.arguments.dockSlotId = 'DOCK#BR-001'
  assert.equal((await runCommand(lease2Conflict)).code, 'CONFLICT')

  // Read-only views still succeed while dock slot is leased
  assert.equal((await getRun({ identity: volunteer2, arguments: {} })).ok, true)

  // Simulate lost phone (expired dock lease): volunteer2 acquires cleanly without altering any bundle custody
  table.items.get('RUN#BR-001').dockLeases['DOCK#BR-001'].expiresAt = '2020-01-01T00:00:00.000Z'
  const lease2Takeover = event(volunteer2, 'acquireDockLease', 10, 'BR-001', 'A')
  lease2Takeover.arguments.dockSlotId = 'DOCK#BR-001'
  const takeoverRes = await runCommand(lease2Takeover)
  assert.equal(takeoverRes.ok, true)
  const postTakeoverSnap = JSON.parse(takeoverRes.snapshot)
  assert.equal(postTakeoverSnap.routes.find(r => r.deliveryBundleId === 'BR-001-B').state.bundle.status, 'reserved')
})

test('M12 verifies two independent accounts reconcile dropped pickup with zero duplicate custody change and zero credential/pledge leaks', async t => {
  const table = memoryTable()
  t.after(table.restore)
  const { read, event } = client()

  // Start at physically checked stock at yard BR-001 (18 blanket need at Shelter A, 12 checked in)
  const reg12 = event(coordinator, 'register', 0, 'BR-001', 'A')
  reg12.arguments.item = 'BLANKET'
  reg12.arguments.quantity = 12
  assert.equal((await runCommand(reg12)).code, 'OK')

  const req18 = event(managerA, 'request', 1, 'BR-001', 'A')
  req18.arguments.item = 'BLANKET'
  req18.arguments.quantity = 18
  assert.equal((await runCommand(req18)).code, 'OK')

  // Phone A (volunteer1) claims and submits pickup whose response drops before receipt is read by client
  assert.equal((await runCommand(event(volunteer1, 'claim', 2, 'BR-001', 'A'))).code, 'OK')
  const droppedPickup = event(volunteer1, 'pickup', 3, 'BR-001', 'A')
  const firstPickupOutcome = await runCommand(droppedPickup)
  assert.equal(firstPickupOutcome.code, 'OK')

  // Phone A reloads and reconciles using the EXACT operationId -> idempotent replay produces ONE pickup event (version unchanged)
  const replayOutcome = await runCommand(droppedPickup)
  assert.equal(replayOutcome.code, 'OK')
  const afterReplay = JSON.parse(replayOutcome.snapshot)
  assert.equal(afterReplay.version, 4)
  assert.equal(afterReplay.routes.find(r => r.bundleId === 'BR-001' && r.shelterId === 'A').state.events.filter(e => e.label.includes('collected the bundle')).length, 1)

  // Phone B (managerA, separate account) performs a fresh read -> sees exact same bundle, version 4, quantity 12, then confirms receipt
  const phoneBSnap = await read(managerA)
  assert.equal(phoneBSnap.version, 4)
  const routeOnB = phoneBSnap.routes.find(r => r.bundleId === 'BR-001' && r.shelterId === 'A')
  assert.equal(routeOnB.state.bundle.status, 'in transit')
  assert.equal(routeOnB.state.bundle.quantity, 12)

  assert.equal((await runCommand(event(managerA, 'receive', 4, 'BR-001', 'A'))).code, 'OK')

  // Signed-out / public discovery read sees no private user IDs, credentials, or donor pledges
  const pubRaw = (await handler({ info: { fieldName: 'getPublicDiscovery' }, arguments: {} })).snapshot
  assert.equal(pubRaw.includes('v1@'), false)
  assert.equal(pubRaw.includes('operationId'), false)
  const pubSnap = JSON.parse(pubRaw)
  assert.equal(pubSnap.shelterNeeds.find(n => n.shelterId === 'A').received, 12)
  assert.equal(pubSnap.shelterNeeds.find(n => n.shelterId === 'A').needed, 6)
})

test('M13 assesses reopen cutoff (15m+5m+5m), blocks missed cutoff / unknown estimate cleanly, and preserves custody if missed in transit', async t => {
  const table = memoryTable()
  t.after(table.restore)
  const { read, event } = client()

  // Setup: A received 5 of 20; B closed; 15 failed return -> 12 usable + 3 damaged at yard
  const reg20 = event(coordinator, 'register', 0, 'BR-001', 'A')
  reg20.arguments.item = 'BLANKET'
  reg20.arguments.quantity = 20
  assert.equal((await runCommand(reg20)).code, 'OK')
  const reqA20 = event(managerA, 'request', 1, 'BR-001', 'A')
  reqA20.arguments.item = 'BLANKET'
  reqA20.arguments.quantity = 20
  assert.equal((await runCommand(reqA20)).code, 'OK')
  const reqB18 = event(managerB, 'request', 2, 'BR-001', 'B')
  reqB18.arguments.item = 'BLANKET'
  reqB18.arguments.quantity = 18
  assert.equal((await runCommand(reqB18)).code, 'OK')
  assert.equal((await runCommand(event(volunteer1, 'claim', 3, 'BR-001', 'A'))).code, 'OK')
  assert.equal((await runCommand(event(volunteer1, 'pickup', 4, 'BR-001', 'A'))).code, 'OK')
  const revA = event(managerA, 'reviseRequest', 5, 'BR-001', 'A')
  revA.arguments.requestedTotal = 5
  assert.equal((await runCommand(revA)).code, 'OK')
  // Split 5 to A + 15 to B -> then receive A (5), close B, fail handoff BR-001-B, verify 12 usable + 3 damaged
  const split = event(volunteer1, 'acceptSplit', 6, 'BR-001', 'A')
  split.arguments.destinationShelterId = 'B'
  assert.equal((await runCommand(split)).code, 'OK')
  assert.equal((await runCommand(event(managerA, 'receive', 7, 'BR-001-A', 'A'))).code, 'OK')
  const failB = event(volunteer1, 'reportFailedHandoff', 8, 'BR-001-B', 'B')
  failB.arguments.returnReason = 'Shelter B gate closed'
  assert.equal((await runCommand(failB)).code, 'OK')
  const closeB = event(managerB, 'updateShelterStatus', 9, 'BR-001-B', 'B')
  closeB.arguments.temporarilyClosed = true
  closeB.arguments.reason = 'Gate shut'
  assert.equal((await runCommand(closeB)).code, 'OK')
  const verify12 = event(coordinator, 'verifyReturn', 10, 'BR-001-B', 'B')
  verify12.arguments.returnedQuantity = 12
  assert.equal((await runCommand(verify12)).code, 'OK')

  // B reopens with window until 21:40Z -> 15m travel + 5m handoff + 5m delay = leave by 21:15Z
  const reopenB = event(managerB, 'updateShelterStatus', 11, 'BR-001-B', 'B')
  reopenB.arguments.temporarilyClosed = false
  reopenB.arguments.acceptingUntil = '2026-12-19T21:40:00.000Z'
  assert.equal((await runCommand(reopenB)).code, 'OK')

  // Check checkpoint 1 at 21:05Z (before 21:15 cutoff)
  const snapBefore = dispatchSnapshot(table.items.get('RUN#BR-001'), coordinator, '2026-12-19T21:05:00.000Z')
  const reopenEx = snapBefore.exceptions.find(ex => ex.kind === 'reopen-window' && ex.shelterId === 'B')
  assert.ok(reopenEx?.cutoff)
  assert.equal(reopenEx.cutoff.feasible, true)
  assert.equal(reopenEx.cutoff.travelMinutes, 15)
  assert.equal(reopenEx.cutoff.leaveByIso, '2026-12-19T21:15:00.000Z')
  assert.equal(snapBefore.damagedTotal, 3)

  // Branch A: Claim or pickup AFTER cutoff (21:16Z) refuses/releases safely keeping 12 at yard
  const lateClaim = applyCommand(
    table.items.get('RUN#BR-001'),
    volunteer1,
    'claim',
    { bundleId: 'BR-001-B', shelterId: 'B' },
    '2026-12-19T21:16:00.000Z',
  )
  assert.equal(lateClaim.ok, false)
  assert.match(lateClaim.message, /Missed leave-by cutoff/)

  // Also test pickup-time cutoff check: claim at 21:10Z succeeds, then clock hits 21:16Z before pickup -> CLAIM_RELEASED keeps 12 at yard
  const timelyClaim = applyCommand(
    table.items.get('RUN#BR-001'),
    volunteer1,
    'claim',
    { bundleId: 'BR-001-B', shelterId: 'B' },
    '2026-12-19T21:10:00.000Z',
  )
  assert.equal(timelyClaim.ok, true)
  const latePickup = applyCommand(
    timelyClaim.ledger,
    volunteer1,
    'pickup',
    { bundleId: 'BR-001-B', shelterId: 'B' },
    '2026-12-19T21:16:00.000Z',
  )
  assert.equal(latePickup.ok, true)
  assert.equal(latePickup.code, 'CLAIM_RELEASED')
  assert.equal(latePickup.ledger.bundles['BR-001-B'].status, 'available')
  assert.equal(latePickup.ledger.bundles['BR-001-B'].quantity, 12)

  // Branch B: Timely pickup at 21:10Z puts 12 with driver -> A=5, B=0, yard=0, driver=12, damaged=3, B needs=18
  const timelyPickup = applyCommand(
    timelyClaim.ledger,
    volunteer1,
    'pickup',
    { bundleId: 'BR-001-B', shelterId: 'B' },
    '2026-12-19T21:12:00.000Z',
  )
  assert.equal(timelyPickup.ok, true)
  // If clock crosses 21:16Z while already in transit -> missed-cutoff exception opens while preserving driver custody (12)
  const snapMissedTransit = dispatchSnapshot(timelyPickup.ledger, coordinator, '2026-12-19T21:16:00.000Z')
  assert.ok(snapMissedTransit.exceptions.some(ex => ex.kind === 'missed-cutoff'))
  assert.equal(snapMissedTransit.routes.find(r => r.deliveryBundleId === 'BR-001-B').state.bundle.status, 'in transit')
  assert.equal(snapMissedTransit.routes.find(r => r.deliveryBundleId === 'BR-001-B').state.bundle.quantity, 12)

  // When B confirms receipt of 12 -> A=5, B=12, yard=0, driver=0, damaged=3, B still needs=6 (total 20)
  const recvB12 = applyCommand(
    timelyPickup.ledger,
    managerB,
    'receive',
    { bundleId: 'BR-001-B', shelterId: 'B' },
    '2026-12-19T21:30:00.000Z',
  )
  assert.equal(recvB12.ok, true)
  const finalSnap = dispatchSnapshot(recvB12.ledger, coordinator, '2026-12-19T21:31:00.000Z')
  assert.equal(finalSnap.itemTotals.BLANKET.delivered, 17)
  assert.equal(finalSnap.damagedTotal, 3)
  assert.equal(finalSnap.reconciliation.shelterNeeds.find(n => n.shelterId === 'B').needed, 6)
  assert.equal(finalSnap.reconciliation.shelterNeeds.find(n => n.shelterId === 'A').received, 5)
  assert.equal(finalSnap.reconciliation.shelterNeeds.find(n => n.shelterId === 'B').received, 12)
})

test('M15 links donor promise to partial yard intake, dispatch delivery, counts-only private view, racing pledges, and no-show expiry', async t => {
  const table = memoryTable()
  t.after(table.restore)
  const { read, event } = client()

  // 1. Shelter B asks for 18 blankets. Donor 1 (volunteer1) promises 12 -> only 6 open for a second pledge.
  const reqB18 = event(managerB, 'request', 0, 'BR-001', 'B')
  reqB18.arguments.item = 'BLANKET'
  reqB18.arguments.quantity = 18
  assert.equal((await runCommand(reqB18)).code, 'OK')

  const pledge1 = event(volunteer1, 'pledgeDonation', 1, 'BR-001', 'B')
  pledge1.arguments.item = 'BLANKET'
  pledge1.arguments.quantity = 12
  pledge1.arguments.pledgeId = 'PLG-M15-1'
  assert.equal((await runCommand(pledge1)).code, 'OK')

  // Racing second donor trying to promise 8 (> remaining 6) fails with CONFLICT
  const racePledge = event(volunteer2, 'pledgeDonation', 2, 'BR-001', 'B')
  racePledge.arguments.item = 'BLANKET'
  racePledge.arguments.quantity = 8
  racePledge.arguments.pledgeId = 'PLG-M15-RACE'
  assert.equal((await runCommand(racePledge)).code, 'CONFLICT')

  // 2. Yard accepts 10 of PLG-M15-1 and closes unused 2 with reason; lost intake response replays cleanly (1 lot only!)
  const intakeCmd = event(coordinator, 'acceptPledgeIntake', 2, 'BR-001', 'B')
  intakeCmd.arguments.pledgeId = 'PLG-M15-1'
  intakeCmd.arguments.acceptedQuantity = 10
  intakeCmd.arguments.reason = 'Donor dropped off 10 blankets; 2 held back'
  const firstIntake = await runCommand(intakeCmd)
  assert.equal(firstIntake.code, 'OK')
  const replayIntake = await runCommand(intakeCmd)
  assert.equal(replayIntake.code, 'OK')
  assert.equal(replayIntake.snapshot, firstIntake.snapshot)

  // Before delivery: 10 checked in at yard, 0 received at B, 18 still needed at B, only 8 open for another allocation!
  const beforeDeliverySnap = await read(coordinator)
  assert.equal(beforeDeliverySnap.itemTotals.BLANKET.available, 10)
  assert.equal(beforeDeliverySnap.reconciliation.shelterNeeds.find(n => n.shelterId === 'B').received, 0)
  assert.equal(beforeDeliverySnap.reconciliation.shelterNeeds.find(n => n.shelterId === 'B').needed, 18)
  assert.equal(beforeDeliverySnap.openAllocationByShelter['B:BLANKET'], 8)
  assert.equal(beforeDeliverySnap.pledges.find(p => p.pledgeId === 'PLG-M15-1').unusedClosedQuantity, 2)

  // Now Donor 2 can pledge 8 (never 10, because unused 2 never became stock and 10 are allocated!)
  const raceOver9 = event(volunteer2, 'pledgeDonation', 3, 'BR-001', 'B')
  raceOver9.arguments.item = 'BLANKET'
  raceOver9.arguments.quantity = 9
  raceOver9.arguments.pledgeId = 'PLG-M15-9'
  assert.equal((await runCommand(raceOver9)).code, 'CONFLICT')

  // Claim, pick up, and deliver the 10-unit lot to B -> B still needs 8; original 12 promise stays in history
  const lotId = beforeDeliverySnap.pledges.find(p => p.pledgeId === 'PLG-M15-1').lotId
  assert.equal((await runCommand(event(volunteer1, 'claim', 3, lotId, 'B'))).code, 'OK')
  assert.equal((await runCommand(event(volunteer1, 'pickup', 4, lotId, 'B'))).code, 'OK')
  assert.equal((await runCommand(event(managerB, 'receive', 5, lotId, 'B'))).code, 'OK')
  assert.equal((await read(managerB)).reconciliation.shelterNeeds.find(n => n.shelterId === 'B').needed, 8)

  // Restricted status view: donor (volunteer1) sees counts-only history (no gate notes/codes), stranger (volunteer2) gets FORBIDDEN
  const donorView = await handler({
    identity: volunteer1,
    info: { fieldName: 'getDonorPledgeStatus' },
    arguments: { pledgeId: 'PLG-M15-1' },
  })
  assert.equal(donorView.ok, true)
  assert.equal(donorView.promisedQuantity, 12)
  assert.equal(donorView.acceptedQuantity, 10)
  assert.equal(donorView.unusedClosedQuantity, 2)
  assert.equal(donorView.deliveredQuantity, 10)
  assert.equal(JSON.stringify(donorView).includes('gateNotes'), false)

  const strangerView = await handler({
    identity: volunteer2,
    info: { fieldName: 'getDonorPledgeStatus' },
    arguments: { pledgeId: 'PLG-M15-1' },
  })
  assert.equal(strangerView.code, 'FORBIDDEN')

  // Already checked-in stock can NEVER expire as a no-show
  const badExpire = event(coordinator, 'expirePledge', 6, 'BR-001', 'B')
  badExpire.arguments.pledgeId = 'PLG-M15-1'
  assert.equal((await runCommand(badExpire)).code, 'INVALID_TRANSITION')

  // 3. No-show expiry: un-delivered promised pledge expires after timeout, releasing capacity; late intake fails cleanly
  const pledge2 = event(volunteer2, 'pledgeDonation', 6, 'BR-001', 'B')
  pledge2.arguments.item = 'BLANKET'
  pledge2.arguments.quantity = 5
  pledge2.arguments.pledgeId = 'PLG-M15-NOSHOW'
  assert.equal((await runCommand(pledge2)).code, 'OK')
  assert.equal((await read(coordinator)).openAllocationByShelter['B:BLANKET'], 3)

  table.items.get('RUN#BR-001').pledges['PLG-M15-NOSHOW'].expiresAt = '2020-01-01T00:00:00.000Z'
  // Late donor cannot bypass expiry without fresh capacity check
  const lateIntake = event(coordinator, 'acceptPledgeIntake', 7, 'BR-001', 'B')
  lateIntake.arguments.pledgeId = 'PLG-M15-NOSHOW'
  lateIntake.arguments.acceptedQuantity = 5
  assert.equal((await runCommand(lateIntake)).code, 'CONFLICT')

  const expireCmd = event(coordinator, 'expirePledge', 7, 'BR-001', 'B')
  expireCmd.arguments.pledgeId = 'PLG-M15-NOSHOW'
  assert.equal((await runCommand(expireCmd)).code, 'OK')
  assert.equal((await read(coordinator)).openAllocationByShelter['B:BLANKET'], 8)
})

test('M16 enforces explicit shift handover acceptance, unverified phone reports without moving inventory, late driver retry rejection, and cross-shift event rebuild', async t => {
  const table = memoryTable()
  t.after(table.restore)
  const { read, event } = client()

  // Setup: SHIFT#1 closes while driver volunteer1 holds 15 blankets in transit for B (A already received 5)
  const reg20 = event(coordinator, 'register', 0, 'BR-001', 'A')
  reg20.arguments.item = 'BLANKET'
  reg20.arguments.quantity = 20
  assert.equal((await runCommand(reg20)).code, 'OK')
  const reqA20 = event(managerA, 'request', 1, 'BR-001', 'A')
  reqA20.arguments.item = 'BLANKET'
  reqA20.arguments.quantity = 20
  assert.equal((await runCommand(reqA20)).code, 'OK')
  const reqB18 = event(managerB, 'request', 2, 'BR-001', 'B')
  reqB18.arguments.item = 'BLANKET'
  reqB18.arguments.quantity = 18
  assert.equal((await runCommand(reqB18)).code, 'OK')
  assert.equal((await runCommand(event(volunteer1, 'claim', 3, 'BR-001', 'A'))).code, 'OK')
  assert.equal((await runCommand(event(volunteer1, 'pickup', 4, 'BR-001', 'A'))).code, 'OK')
  const revA5 = event(managerA, 'reviseRequest', 5, 'BR-001', 'A')
  revA5.arguments.requestedTotal = 5
  assert.equal((await runCommand(revA5)).code, 'OK')
  const split = event(volunteer1, 'acceptSplit', 6, 'BR-001', 'A')
  split.arguments.destinationShelterId = 'B'
  assert.equal((await runCommand(split)).code, 'OK')
  assert.equal((await runCommand(event(managerA, 'receive', 7, 'BR-001-A', 'A'))).code, 'OK')

  // Close SHIFT#1 and open SHIFT#2 with 15 unresolved blankets carried forward on driver's dead phone
  const close1 = event(coordinator, 'closeShift', 8, 'BR-001', 'A')
  close1.arguments.physicalCount = 0
  assert.equal((await runCommand(close1)).code, 'OK')

  const open2 = event(coordinator, 'openNextShift', 9, 'BR-001', 'A')
  open2.arguments.nextShiftId = 'SHIFT#2'
  open2.arguments.shiftLabel = 'Night Shift 2'
  assert.equal((await runCommand(open2)).code, 'OK')

  const snap2Init = await read(coordinator, 'ORG#DEFAULT', 'SHIFT#2')
  assert.equal(snap2Init.handover.status, 'pending-acceptance')
  assert.equal(snap2Init.handover.responsibleOwner, coordinator.sub)
  assert.equal(snap2Init.handover.unresolvedCount, 15)
  assert.match(snap2Init.handover.lastVerifiedHolder, /Driver/)

  // Recording an unverified phone report logs the call without moving any blankets out of driver's custody!
  const callCmd = event(coordinator, 'recordUnverifiedPhoneReport', 0, 'BR-001-B', 'B')
  callCmd.arguments.orgId = 'ORG#DEFAULT'
  callCmd.arguments.shiftId = 'SHIFT#2'
  callCmd.arguments.reason = 'Watchman called: driver near gate B, phone battery 1%'
  const callRes = await runCommand(callCmd)
  assert.equal(callRes.code, 'OK')
  const afterCall = JSON.parse(callRes.snapshot)
  assert.equal(afterCall.handover.unverifiedReports.length, 1)
  assert.equal(afterCall.routes.find(r => r.deliveryBundleId === 'BR-001-B').state.bundle.status, 'in transit')
  assert.equal(afterCall.routes.find(r => r.deliveryBundleId === 'BR-001-B').state.bundle.quantity, 15)

  // Two incoming coordinators race to accept handover simultaneously at version 1 -> strictly ONE wins, second gets CONFLICT
  const coord2 = { sub: 'coord-2', groups: ['Coordinator'] }
  const accept1 = event(coord2, 'acceptShiftHandover', 1, 'BR-001', 'B')
  accept1.arguments.orgId = 'ORG#DEFAULT'
  accept1.arguments.shiftId = 'SHIFT#2'
  const accept2Race = event(coordinator, 'acceptShiftHandover', 1, 'BR-001', 'B')
  accept2Race.arguments.orgId = 'ORG#DEFAULT'
  accept2Race.arguments.shiftId = 'SHIFT#2'

  assert.equal((await runCommand(accept1)).code, 'OK')
  assert.equal((await runCommand(accept2Race)).code, 'CONFLICT')

  const afterAccept = await read(coord2, 'ORG#DEFAULT', 'SHIFT#2')
  assert.equal(afterAccept.handover.status, 'accepted')
  assert.equal(afterAccept.handover.responsibleOwner, 'coord-2')

  // Shelter B confirms physical receipt of all 15 during SHIFT#2 -> resolves handover cleanly
  const recv2 = event(managerB, 'receive', 2, 'BR-001-B', 'B')
  recv2.arguments.orgId = 'ORG#DEFAULT'
  recv2.arguments.shiftId = 'SHIFT#2'
  const recv2Res = await runCommand(recv2)
  assert.equal(recv2Res.code, 'OK')
  const resolvedSnap2 = JSON.parse(recv2Res.snapshot)
  assert.equal(resolvedSnap2.handover.unresolvedCount, 0)
  assert.ok(resolvedSnap2.handover.resolutionSummary)

  // Late driver reconnect retry CANNOT reopen a resolved trip
  const lateDriverRetry = event(volunteer1, 'reportFailedHandoff', 1, 'BR-001-B', 'B')
  lateDriverRetry.arguments.orgId = 'ORG#DEFAULT'
  lateDriverRetry.arguments.shiftId = 'SHIFT#2'
  lateDriverRetry.arguments.returnReason = 'Delayed offline retry'
  const lateRes = await runCommand(lateDriverRetry)
  assert.equal(lateRes.code, 'CONFLICT')

  // Export reconciles 1:1 with eventRebuiltTotals
  const export2 = await handler({
    identity: coord2,
    info: { fieldName: 'exportShift' },
    arguments: { orgId: 'ORG#DEFAULT', shiftId: 'SHIFT#2' },
  })
  assert.equal(export2.ok, true)
  const expPayload = JSON.parse(export2.json)
  assert.equal(expPayload.eventRebuiltTotals.delivered, 15)
  assert.equal(expPayload.linkedResolution, resolvedSnap2.handover.resolutionSummary)
})

test('M36 characterisation locks representative dispatch event histories, snapshot reconciliation, and shift export equivalence', () => {
  const stepAt = '2026-12-20T11:00:00.000Z'
  const target = { bundleId: 'BR-001', shelterId: 'A' }
  const seq = [
    { caller: coordinator, action: 'register', extra: { item: 'BLANKET', quantity: 20 } },
    { caller: managerA, action: 'request', requestedTotal: 25, extra: { item: 'BLANKET', requestedTotal: 25, urgency: 'CRITICAL' } },
    { caller: volunteer1, action: 'claim' },
    { caller: volunteer1, action: 'pickup' },
    { caller: volunteer1, action: 'reportFailedHandoff', returnReason: 'Shelter closed' },
    { caller: coordinator, action: 'verifyReturn', returnedQuantity: 17 },
    { caller: volunteer2, action: 'claim' },
    { caller: volunteer2, action: 'pickup' },
    { caller: managerA, action: 'receive' },
  ]

  let ledger = emptyLedger
  for (const step of seq) {
    const res = applyCommand(
      ledger,
      step.caller,
      step.action,
      target,
      stepAt,
      step.requestedTotal ?? null,
      undefined,
      step.returnReason ?? null,
      step.returnedQuantity ?? null,
      step.extra,
    )
    assert.equal(res.ok, true, `${step.action} failed: ${res.message ?? res.code}`)
    ledger = res.ledger
  }

  assert.equal(ledger.version, seq.length)
  assert.equal(ledger.events.length, seq.length)
  const eventActors = ledger.events.map(e => e.event.actor)
  assert.deepEqual(eventActors, [
    'Coordinator',
    'Shelter manager',
    'Volunteer',
    'Volunteer',
    'Volunteer',
    'Coordinator',
    'Volunteer',
    'Volunteer',
    'Shelter manager',
  ])
  const snap = dispatchSnapshot(ledger, coordinator, stepAt)
  assert.equal(snap.state.bundle.status, 'delivered')
  assert.equal(snap.state.bundle.quantity, 17)
  assert.equal(snap.damagedTotal, 3)

  const rebuilt = reconcileShiftFromEvents(ledger)
  assert.equal(rebuilt.delivered, 17)
  assert.equal(rebuilt.damaged, 3)
  assert.equal(rebuilt.totalAccounted, 20)

  const exported = exportShiftCloseout(ledger, coordinator, stepAt)
  assert.equal(exported.ok, true)
  const parsedExport = JSON.parse(exported.json)
  assert.equal(parsedExport.version, seq.length)
  assert.equal(parsedExport.eventRebuiltTotals.delivered, 17)
  assert.equal(parsedExport.eventRebuiltTotals.damaged, 3)
})
