import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { DynamoDBDocumentClient, GetCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb'
import { getRun, runCommand } from '../amplify/data/handler.ts'
import { applyAction, initialState } from '../src/workflow.ts'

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
    event: (identity, action, version, bundleId = 'BR-001', shelterId = 'A') => ({
      identity,
      arguments: { action, version, bundleId, shelterId, operationId: `dispatch-test-command-${++commandCount}` },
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
