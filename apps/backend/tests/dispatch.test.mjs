import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { DynamoDBDocumentClient, GetCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb'
import { getRun, handler, runCommand } from '../amplify/data/handler.ts'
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
