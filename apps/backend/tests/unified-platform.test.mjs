import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { DynamoDBDocumentClient, GetCommand, QueryCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb'
import { handler } from '../amplify/data/handler.ts'

function createUnifiedMemoryDb() {
  const store = new Map()
  let failReads = false
  const stub = mock.method(DynamoDBDocumentClient.prototype, 'send', async command => {
    if (command instanceof GetCommand) {
      if (failReads) throw new Error('Simulated DynamoDB read outage')
      return { Item: store.get(command.input.Key.pk) }
    }
    if (command instanceof QueryCommand) {
      if (failReads) throw new Error('Simulated DynamoDB GSI query outage')
      assert.equal(command.input.IndexName, 'gsi1')
      const targetPk = command.input.ExpressionAttributeValues[':pk']
      const matched = [...store.values()]
        .filter(item => item.gsi1pk === targetPk)
        .sort((a, b) => String(a.gsi1sk).localeCompare(String(b.gsi1sk)))
      return { Items: matched }
    }
    if (command instanceof TransactWriteCommand) {
      for (const write of command.input.TransactItems) {
        const put = write.Put
        if (put.ConditionExpression === 'attribute_not_exists(pk)' && store.has(put.Item.pk)) {
          const err = new Error('ConditionalCheckFailedException')
          err.name = 'ConditionalCheckFailedException'
          throw err
        }
      }
      for (const write of command.input.TransactItems) {
        const put = write.Put
        store.set(put.Item.pk, structuredClone(put.Item))
      }
      return {}
    }
    throw new Error(`Unexpected command: ${command.constructor?.name}`)
  })
  return {
    store,
    setFailReads: value => { failReads = value },
    restore: () => stub.mock.restore(),
  }
}

test('M17 publishes approved requirement in one session, retrieves safe public fields in another via GSI query, and handles outages honestly', async t => {
  const mem = createUnifiedMemoryDb()
  t.after(mem.restore)

  const managerBasera = { sub: 'shelter-mgr-sub-1', groups: ['ShelterManager'] }
  const volunteerCaller = { sub: 'vol-sub-9', groups: ['Volunteer'] }

  // 1. Unprivileged volunteer cannot publish
  const forbiddenRes = await handler({
    identity: volunteerCaller,
    info: { fieldName: 'publishApprovedRequirement' },
    arguments: {
      operationId: 'm17-op-forbidden-0001',
      shelterId: 'shelter-basera',
      category: 'Blankets',
      itemTitle: 'Heavy woollen blankets',
      quantity: 40,
      conditionAccepted: 'Clean & usable',
      urgency: 'critical',
      deadlineLabel: 'Tonight',
    },
  })
  assert.equal(forbiddenRes.ok, false)
  assert.equal(forbiddenRes.code, 'FORBIDDEN')

  // 2. Cross-shelter manager (Basera manager targeting Umeed) is forbidden
  const crossShelterRes = await handler({
    identity: managerBasera,
    info: { fieldName: 'publishApprovedRequirement' },
    arguments: {
      operationId: 'm17-op-cross-shelter-0001',
      shelterId: 'shelter-umeed',
      category: 'Blankets',
      itemTitle: 'Blankets',
      quantity: 10,
      conditionAccepted: 'Clean',
      urgency: 'urgent',
      deadlineLabel: 'Tomorrow',
    },
  })
  assert.equal(crossShelterRes.ok, false)
  assert.equal(crossShelterRes.code, 'FORBIDDEN')

  // 3. Session 1 publishes approved requirement -> persisted atomically with receipt
  const pubRes = await handler({
    identity: managerBasera,
    info: { fieldName: 'publishApprovedRequirement' },
    arguments: {
      operationId: 'm17-op-basera-req-0001',
      shelterId: 'shelter-basera',
      category: 'Blankets',
      itemTitle: 'Heavy woollen blankets',
      quantity: 35,
      conditionAccepted: 'New or freshly washed clean',
      urgency: 'critical',
      deadlineLabel: 'Needed tonight',
      description: 'Urgent night-shelter winter distribution.',
    },
  })
  assert.equal(pubRes.ok, true)
  const published = JSON.parse(pubRes.requirementJson)
  assert.equal(published.shelterId, 'shelter-basera')
  assert.equal(published.requested, 35)
  assert.equal(published.remainingOpen, 35)

  // Idempotent retry with identical operationId returns saved receipt without error
  const retryRes = await handler({
    identity: managerBasera,
    info: { fieldName: 'publishApprovedRequirement' },
    arguments: {
      operationId: 'm17-op-basera-req-0001',
      shelterId: 'shelter-basera',
      category: 'Blankets',
      itemTitle: 'Heavy woollen blankets',
      quantity: 35,
      conditionAccepted: 'New or freshly washed clean',
      urgency: 'critical',
      deadlineLabel: 'Needed tonight',
      description: 'Urgent night-shelter winter distribution.',
    },
  })
  assert.equal(retryRes.ok, true)
  assert.equal(JSON.parse(retryRes.requirementJson).id, published.id)

  // 4. Separate unauthenticated/guest session retrieves ONLY safe public fields via GSI1 QueryCommand
  const listRes = await handler({
    identity: null,
    info: { fieldName: 'listApprovedRequirements' },
    arguments: { category: 'Blankets' },
  })
  assert.equal(listRes.ok, true)
  const listed = JSON.parse(listRes.itemsJson)
  assert.equal(listed.length, 1)
  assert.equal(listed[0].id, published.id)
  assert.equal(listed[0].requested, 35)
  assert.equal(listed[0].remainingOpen, 35)
  // Private fields MUST NOT leak
  assert.equal(listRes.itemsJson.includes('shelter-mgr-sub-1'), false)
  assert.equal(listRes.itemsJson.includes('gsi1pk'), false)
  assert.equal(listRes.itemsJson.includes('createdBySub'), false)

  // 5. Simulated DynamoDB outage returns UNAVAILABLE and empty array (never sample data!)
  mem.setFailReads(true)
  const outageRes = await handler({
    identity: null,
    info: { fieldName: 'listApprovedRequirements' },
    arguments: {},
  })
  assert.equal(outageRes.ok, false)
  assert.equal(outageRes.code, 'UNAVAILABLE')
  assert.deepEqual(JSON.parse(outageRes.itemsJson), [])
})
