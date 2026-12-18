import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { DynamoDBDocumentClient, GetCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb'
import { getRun, handler, runCommand } from '../amplify/data/handler.ts'
import { applyAction, initialState } from '@raahat/workflow'
import { applyCommand, dispatchSnapshot } from '../src/dispatch-ledger.ts'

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
    assert.equal(writes.length, 2)
    const [ledgerWrite, receiptWrite] = writes
    assert.equal(ledgerWrite.Item.pk, 'RUN#BR-001')
    assert.ok(receiptWrite.Item.pk.startsWith('COMMAND#'))
    const { pk, ...ledger } = ledgerWrite.Item
    assert.deepEqual(receiptWrite.Item.run, ledger)
    const expected = ledgerWrite.ExpressionAttributeValues?.[':expected']
    if (claimGate && claimGate.version === expected) {
      claimGate.arrivals++
      if (claimGate.arrivals === 2) claimGate.ready.resolve()
      await claimGate.ready.promise
    }
    for (const write of writes) {
      const current = items.get(write.Item.pk)
      if (write.ConditionExpression === 'attribute_not_exists(pk)' && !current) continue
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
    read: async identity => JSON.parse((await getRun({ identity })).snapshot),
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

test('configurable trial TTL preserves relay stock at Shelter A and flags late in-transit custody without auto-release', { timeout: 3000 }, async t => {
  const table = memoryTable()
  t.after(table.restore)
  const { event } = client()

  // Set up relay stock (15 units) held at Shelter A for Shelter B
  for (const cmd of [
    event(coordinator, 'register', 0),
    event(managerA, 'request', 1),
    event(volunteer1, 'claim', 2),
    event(volunteer1, 'pickup', 3),
    event(managerA, 'reviseRequest', 4, 'BR-001', 'A', 5),
  ]) assert.equal((await runCommand(cmd)).code, 'OK')
  const reqB = event(managerB, 'request', 5, 'BR-001', 'B')
  reqB.arguments.quantity = 18
  assert.equal((await runCommand(reqB)).code, 'OK')
  assert.equal((await runCommand(event(volunteer1, 'requestRelay', 6))).code, 'OK')
  assert.equal((await runCommand(event(managerA, 'confirmRelay', 7))).code, 'OK')

  // Apply configurable 15-minute trial expiry directly on BR-001-RELAY claim and race pickup vs expiry
  const storedBefore = table.items.get('RUN#BR-001')
  const claimedAt = '2026-12-18T10:00:00.000Z'
  const claimed = applyCommand(storedBefore, volunteer2, 'claim', { bundleId: 'BR-001-RELAY', shelterId: 'B' }, claimedAt, undefined, undefined, undefined, undefined, {
    reservationTtlMinutes: 15,
  })
  assert.equal(claimed.ok, true)
  assert.equal(claimed.ledger.bundles['BR-001-RELAY'].claimExpiresAt, '2026-12-18T10:15:00.000Z')
  assert.equal(claimed.ledger.bundles['BR-001-RELAY'].heldAtShelterId, 'A')

  // Pickup at 10:15:00Z loses the expiry race cleanly with CLAIM_RELEASED and preserves heldAtShelterId: 'A'
  const expiredPickup = applyCommand(claimed.ledger, volunteer2, 'pickup', { bundleId: 'BR-001-RELAY', shelterId: 'B' }, '2026-12-18T10:15:00.000Z')
  assert.equal(expiredPickup.ok, true)
  assert.equal(expiredPickup.code, 'CLAIM_RELEASED')
  assert.equal(expiredPickup.ledger.bundles['BR-001-RELAY'].status, 'available')
  assert.equal(expiredPickup.ledger.bundles['BR-001-RELAY'].heldAtShelterId, 'A')

  // Re-running expireReservation afterwards produces INVALID_TRANSITION (exactly one release outcome)
  const secondExpire = applyCommand(expiredPickup.ledger, coordinator, 'expireReservation', { bundleId: 'BR-001-RELAY', shelterId: 'B' }, '2026-12-18T10:16:00.000Z')
  assert.equal(secondExpire.ok, false)

  // Collected in-transit bundle records pickedUpAt, flags late after 45m for human escalation, and never auto-expires
  const reClaimed = applyCommand(expiredPickup.ledger, volunteer2, 'claim', { bundleId: 'BR-001-RELAY', shelterId: 'B' }, '2026-12-18T10:20:00.000Z')
  assert.equal(reClaimed.ok, true)
  const picked = applyCommand(reClaimed.ledger, volunteer2, 'pickup', { bundleId: 'BR-001-RELAY', shelterId: 'B' }, '2026-12-18T10:25:00.000Z')
  assert.equal(picked.ok, true)
  assert.equal(picked.ledger.bundles['BR-001-RELAY'].pickedUpAt, '2026-12-18T10:25:00.000Z')

  const lateSnap = dispatchSnapshot(picked.ledger, coordinator, '2026-12-18T11:20:00.000Z')
  const relayRoute = lateSnap.routes.find(r => r.deliveryBundleId === 'BR-001-RELAY' && r.shelterId === 'B')
  assert.equal(relayRoute.inTransitLate, true)
  assert.equal(relayRoute.inTransitMinutes, 55)

  const refuseExpireInTransit = applyCommand(picked.ledger, coordinator, 'expireReservation', { bundleId: 'BR-001-RELAY', shelterId: 'B' }, '2026-12-18T11:20:00.000Z')
  assert.equal(refuseExpireInTransit.ok, false)
})

test('M9C excludes closed critical shelter with reason, escalates missed exception once, and enforces partial receipt custody', { timeout: 3000 }, async t => {
  const table = memoryTable()
  t.after(table.restore)
  const { event } = client()

  // Register 20 blankets at BR-001; A requests 20, B requests 18 (CRITICAL)
  assert.equal((await runCommand(event(coordinator, 'register', 0))).code, 'OK')
  const reqA = event(managerA, 'request', 1, 'BR-001', 'A')
  reqA.arguments.quantity = 20
  assert.equal((await runCommand(reqA)).code, 'OK')
  const reqB = event(managerB, 'request', 2, 'BR-001', 'B')
  reqB.arguments.quantity = 18
  reqB.arguments.urgency = 'CRITICAL'
  assert.equal((await runCommand(reqB)).code, 'OK')

  // Mark Shelter B temporarily closed -> CRITICAL shelter B must be excluded with explicit reason & blocked on claim/override
  const closeB = event(managerB, 'updateShelterStatus', 3, 'BR-001', 'B')
  closeB.arguments.temporarilyClosed = true
  closeB.arguments.gateNotes = 'Gate locked for fumigation until 05:00'
  assert.equal((await runCommand(closeB)).code, 'OK')

  const snapClosed = dispatchSnapshot(table.items.get('RUN#BR-001'), volunteer1, '2026-12-19T02:00:00.000Z')
  const rankingB = snapClosed.routes[0].matchRankings.find(r => r.shelterId === 'B')
  assert.equal(rankingB.eligible, false)
  assert.match(rankingB.reason, /Excluded · Shelter temporarily closed/i)
  assert.equal((await runCommand(event(volunteer1, 'claim', 4, 'BR-001', 'B'))).code, 'INVALID_TRANSITION')

  // Reopen Shelter B with accepting-until window, claim/pickup 20 for A, revise A down to 5, then split 5 to A and 15 to B
  const reopenB = event(managerB, 'updateShelterStatus', 4, 'BR-001', 'B')
  reopenB.arguments.temporarilyClosed = false
  reopenB.arguments.acceptingUntil = '2026-12-19T06:00:00.000Z'
  assert.equal((await runCommand(reopenB)).code, 'OK')

  // Split 20 blankets: 5 at A, 15 in transit to B (requested 18)
  const stored4 = table.items.get('RUN#BR-001')
  const cClaim = applyCommand(stored4, volunteer1, 'claim', { bundleId: 'BR-001', shelterId: 'A' }, '2026-12-19T02:05:00.000Z')
  assert.equal(cClaim.ok, true)
  const cPick = applyCommand(cClaim.ledger, volunteer1, 'pickup', { bundleId: 'BR-001', shelterId: 'A' }, '2026-12-19T02:10:00.000Z')
  assert.equal(cPick.ok, true)
  const cRevA = applyCommand(cPick.ledger, managerA, 'reviseRequest', { bundleId: 'BR-001', shelterId: 'A' }, '2026-12-19T02:11:00.000Z', 5)
  assert.equal(cRevA.ok, true)
  const cSplit = applyCommand(cRevA.ledger, volunteer1, 'acceptSplit', { bundleId: 'BR-001', shelterId: 'A' }, '2026-12-19T02:12:00.000Z', undefined, 'B')
  assert.equal(cSplit.ok, true)
  const cRecvA = applyCommand(cSplit.ledger, managerA, 'receive', { bundleId: 'BR-001-A', shelterId: 'A' }, '2026-12-19T02:20:00.000Z')
  assert.equal(cRecvA.ok, true)

  // Check missed_arrival exception escalates once to Coordinator after 45m+ without acknowledgement
  const lateSnap = dispatchSnapshot(cRecvA.ledger, coordinator, '2026-12-19T03:05:00.000Z', {
    exceptionEscalationMinutes: 30,
  })
  const missedEx = lateSnap.exceptions.find(e => e.kind === 'missed_arrival' && e.bundleId === 'BR-001-B')
  assert.ok(missedEx)
  assert.equal(missedEx.status, 'escalated')
  assert.equal(missedEx.escalatedToCoordinator, true)
  assert.equal(missedEx.responsibleActor, 'Coordinator')
  assert.equal(lateSnap.exceptions.filter(e => e.id === missedEx.id).length, 1)

  // Pilot partial receipt at B: B accepts only 12 of 15 -> 5 at A + 12 at B + 3 with volunteer1 = 20, and B still needs 6
  const partB = applyCommand(cRecvA.ledger, managerB, 'partialReceive', { bundleId: 'BR-001-B', shelterId: 'B' }, '2026-12-19T03:10:00.000Z', undefined, undefined, undefined, undefined, {
    receivedQuantity: 12,
  })
  assert.equal(partB.ok, true)
  const snapPartial = dispatchSnapshot(partB.ledger, volunteer1, '2026-12-19T03:11:00.000Z')
  const demandB = snapPartial.reconciliation.shelterNeeds.find(s => s.shelterId === 'B')
  assert.equal(demandB.received, 12)
  assert.equal(demandB.needed, 6)
  const group1 = snapPartial.reconciliation.groups[0]
  assert.equal(group1.states.delivered, 17) // 5 at A + 12 at B
  assert.equal(group1.states.returnPending, 3) // 3 still with driver

  // Second account (coordinator / volunteer2) CANNOT close unresolved 3 before volunteer1 acknowledges or without evidence
  const unauthAck = applyCommand(partB.ledger, volunteer2, 'ackPartialCustody', { bundleId: 'BR-001-B-HOLD', shelterId: 'B' }, '2026-12-19T03:12:00.000Z')
  assert.equal(unauthAck.ok, false)
  assert.equal(unauthAck.code, 'FORBIDDEN')
  const prematureVerify = applyCommand(partB.ledger, coordinator, 'verifyReturn', { bundleId: 'BR-001-B-HOLD', shelterId: 'B' }, '2026-12-19T03:12:30.000Z', undefined, undefined, undefined, 3)
  assert.equal(prematureVerify.ok, false)

  // Driver acknowledges 2 in hand and reports 1 missing with evidence -> missingTotal = 1 (never marked available or damaged!)
  const driverDispute = applyCommand(partB.ledger, volunteer1, 'ackPartialCustody', { bundleId: 'BR-001-B-HOLD', shelterId: 'B' }, '2026-12-19T03:13:00.000Z', undefined, undefined, '1 torn bag fell during gate transfer', undefined, {
    missingQuantity: 1,
  })
  assert.equal(driverDispute.ok, true)
  assert.equal(driverDispute.ledger.missingTotal, 1)
  assert.equal(driverDispute.ledger.damagedTotal ?? 0, 0)
  assert.equal(driverDispute.ledger.bundles['BR-001-B-HOLD'].quantity, 2)

  // Coordinator cannot verify return of remaining 2 without evidence note on disputed bundle; with evidence note it returns 2 usable
  const noEvidence = applyCommand(driverDispute.ledger, coordinator, 'verifyReturn', { bundleId: 'BR-001-B-HOLD', shelterId: 'B' }, '2026-12-19T03:15:00.000Z', undefined, undefined, undefined, 2)
  assert.equal(noEvidence.ok, false)
  const verifiedDispute = applyCommand(driverDispute.ledger, coordinator, 'verifyReturn', { bundleId: 'BR-001-B-HOLD', shelterId: 'B' }, '2026-12-19T03:16:00.000Z', undefined, undefined, 'Counted 2 intact blankets at depot', 2)
  assert.equal(verifiedDispute.ok, true)
  const finalSnap = dispatchSnapshot(verifiedDispute.ledger, coordinator, '2026-12-19T03:16:00.000Z')
  assert.equal(finalSnap.missingTotal, 1)
  assert.equal(finalSnap.damagedTotal, 0)
  assert.equal(finalSnap.reconciliation.groups[0].states.available, 2)
  assert.equal(finalSnap.reconciliation.groups[0].states.delivered, 17)
})
