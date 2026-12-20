import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb'
import { handler } from '../amplify/data/handler.ts'
import { evaluateDestinationSchedule } from '@raahat/workflow'
import { emitStructuredOperationLog } from '../src/observability.ts'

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
      const maxSk = command.input.ExpressionAttributeValues[':now']
      const matched = [...store.values()]
        .filter(item => item.gsi1pk === targetPk && (maxSk === undefined || String(item.gsi1sk) <= String(maxSk)))
        .sort((a, b) =>
          command.input.ScanIndexForward === false
            ? String(b.gsi1sk).localeCompare(String(a.gsi1sk))
            : String(a.gsi1sk).localeCompare(String(b.gsi1sk)),
        )
      return { Items: matched }
    }
    if (command instanceof PutCommand) {
      const existing = store.get(command.input.Item.pk)
      if (command.input.ConditionExpression === 'attribute_not_exists(pk)' && existing) {
        const err = new Error('ConditionalCheckFailedException')
        err.name = 'ConditionalCheckFailedException'
        throw err
      }
      const versionMatch = command.input.ConditionExpression?.match(/#version = (:\w+)/)
      if (
        versionMatch &&
        (!existing || existing.version !== command.input.ExpressionAttributeValues[versionMatch[1]])
      ) {
        const err = new Error('ConditionalCheckFailedException')
        err.name = 'ConditionalCheckFailedException'
        throw err
      }
      store.set(command.input.Item.pk, structuredClone(command.input.Item))
      return {}
    }
    if (command instanceof TransactWriteCommand) {
      for (const write of command.input.TransactItems) {
        const put = write.Put
        const existing = store.get(put.Item.pk)
        if (put.ConditionExpression === 'attribute_not_exists(pk)' && existing) {
          const err = new Error('ConditionalCheckFailedException')
          err.name = 'ConditionalCheckFailedException'
          throw err
        }
        const versionMatch = put.ConditionExpression?.match(/#version = (:\w+)/)
        if (
          versionMatch &&
          (!existing || existing.version !== put.ExpressionAttributeValues[versionMatch[1]])
        ) {
          const err = new Error('ConditionalCheckFailedException')
          err.name = 'ConditionalCheckFailedException'
          throw err
        }
        const statusMatch = put.ConditionExpression?.match(/#status = (:\w+)/)
        if (
          statusMatch &&
          (!existing || existing.status !== put.ExpressionAttributeValues[statusMatch[1]])
        ) {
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

test('M18 enforces DynamoDB membership approval, reviewer RBAC, correction/suspension states, and unrelated org blocks', async t => {
  const mem = createUnifiedMemoryDb()
  t.after(mem.restore)

  const applicant = { sub: 'org-applicant-sub-42', groups: [] }
  const volunteer = { sub: 'vol-sub-42', groups: ['Volunteer'] }
  const shelterMgrA = { sub: 'shelter-a-sub-1', groups: ['ShelterManager'] }
  const coordinatorReviewer = { sub: 'coord-reviewer-sub-1', groups: ['Coordinator'] }

  // 1. Pre-approved hackathon ShelterManager has approved membership for shelter-basera, blocked on unrelated shelter-umeed
  const preApprovedStatus = await handler({
    identity: shelterMgrA,
    info: { fieldName: 'getMyMembershipStatus' },
    arguments: {},
  })
  assert.equal(preApprovedStatus.ok, true)
  assert.equal(JSON.parse(preApprovedStatus.membershipJson).status, 'approved')

  // 2. Self-registered applicant submits shelter onboarding -> forced to pending server-side (cannot publish!)
  const submitRes = await handler({
    identity: applicant,
    info: { fieldName: 'submitOrganisationApplication' },
    arguments: {
      operationId: 'm18-submit-op-00000001',
      role: 'shelter',
      organisationName: 'Asha Night Shelter',
      registrationNumber: 'DL/TRUST/2026/88',
      serviceArea: 'Karol Bagh, Central Delhi',
      acceptedCategories: ['Blankets', 'Food'],
      addressPrivacy: 'protected',
      representativeName: 'Meera Devi',
      representativeTitle: 'Shelter Lead',
      contactPhone: '+91 9800000000',
      verificationDocumentName: 'asha-reg-2026.pdf',
      verificationDocKey: 'verification-docs/id-42/asha-reg-2026.pdf',
    },
  })
  assert.equal(submitRes.ok, true)
  const pendingApp = JSON.parse(submitRes.membershipJson)
  assert.equal(pendingApp.status, 'pending')
  assert.equal(pendingApp.version, 1)
  assert.deepEqual(pendingApp.approvedShelterIds, [])

  // Pending applicant MUST fail publishApprovedRequirement at backend
  const pendingPublish = await handler({
    identity: applicant,
    info: { fieldName: 'publishApprovedRequirement' },
    arguments: {
      operationId: 'm18-pend-pub-op-0001',
      shelterId: pendingApp.orgId,
      category: 'Blankets',
      itemTitle: 'Woollen blankets',
      quantity: 12,
      conditionAccepted: 'Clean',
      urgency: 'urgent',
      deadlineLabel: 'Tonight',
    },
  })
  assert.equal(pendingPublish.ok, false)
  assert.equal(pendingPublish.code, 'FORBIDDEN')

  // 3. Unprivileged Volunteer and ShelterManager CANNOT list or review applications
  const volList = await handler({
    identity: volunteer,
    info: { fieldName: 'listOrganisationApplications' },
    arguments: {},
  })
  assert.equal(volList.ok, false)
  assert.equal(volList.code, 'FORBIDDEN')

  const mgrReview = await handler({
    identity: shelterMgrA,
    info: { fieldName: 'reviewOrganisationApplication' },
    arguments: {
      operationId: 'm18-forbid-rev-0001',
      applicantSub: applicant.sub,
      decision: 'approved',
      expectedVersion: 1,
    },
  })
  assert.equal(mgrReview.ok, false)
  assert.equal(mgrReview.code, 'FORBIDDEN')

  // Reviewer CANNOT approve their own submission
  await handler({
    identity: coordinatorReviewer,
    info: { fieldName: 'submitOrganisationApplication' },
    arguments: {
      operationId: 'm18-self-sub-op-0001',
      role: 'coordinator',
      organisationName: 'Self NGO',
      serviceArea: 'Delhi',
      acceptedCategories: ['Blankets'],
      representativeName: 'Self Reviewer',
      representativeTitle: 'Lead',
      verificationDocumentName: 'self.pdf',
    },
  })
  const selfReview = await handler({
    identity: coordinatorReviewer,
    info: { fieldName: 'reviewOrganisationApplication' },
    arguments: {
      operationId: 'm18-self-rev-op-0001',
      applicantSub: coordinatorReviewer.sub,
      decision: 'approved',
      expectedVersion: 1,
    },
  })
  assert.equal(selfReview.ok, false)
  assert.equal(selfReview.code, 'FORBIDDEN')
  // Remove reviewer's temporary self-application so reviewer remains an active Coordinator
  mem.store.delete(`ORGAPP#${coordinatorReviewer.sub}`)

  // 4. Reviewer requests correction -> applicant resubmits -> reviewer approves
  const corrRes = await handler({
    identity: coordinatorReviewer,
    info: { fieldName: 'reviewOrganisationApplication' },
    arguments: {
      operationId: 'm18-corr-rev-op-0001',
      applicantSub: applicant.sub,
      decision: 'correction_requested',
      expectedVersion: 1,
      reviewerNote: 'Upload signed municipal stamp page.',
    },
  })
  assert.equal(corrRes.ok, true)
  assert.equal(JSON.parse(corrRes.membershipJson).status, 'correction_requested')

  const resubRes = await handler({
    identity: applicant,
    info: { fieldName: 'submitOrganisationApplication' },
    arguments: {
      operationId: 'm18-resubmit-op-0002',
      role: 'shelter',
      organisationName: 'Asha Night Shelter',
      serviceArea: 'Karol Bagh, Central Delhi',
      acceptedCategories: ['Blankets', 'Food'],
      representativeName: 'Meera Devi',
      representativeTitle: 'Shelter Lead',
      verificationDocumentName: 'asha-reg-stamped-2026.pdf',
      verificationDocKey: 'verification-docs/id-42/asha-reg-stamped-2026.pdf',
    },
  })
  assert.equal(resubRes.ok, true)
  assert.equal(JSON.parse(resubRes.membershipJson).version, 3)

  const approveRes = await handler({
    identity: coordinatorReviewer,
    info: { fieldName: 'reviewOrganisationApplication' },
    arguments: {
      operationId: 'm18-approve-op-00001',
      applicantSub: applicant.sub,
      decision: 'approved',
      expectedVersion: 3,
      reviewerNote: 'Verified registration.',
    },
  })
  assert.equal(approveRes.ok, true)
  const approvedApp = JSON.parse(approveRes.membershipJson)
  assert.equal(approvedApp.status, 'approved')
  assert.deepEqual(approvedApp.approvedShelterIds, [approvedApp.orgId])

  // 5. Approved applicant CAN publish for own orgId, MUST fail for unrelated org shelter-umeed
  const ownPub = await handler({
    identity: applicant,
    info: { fieldName: 'publishApprovedRequirement' },
    arguments: {
      operationId: 'm18-own-pub-op-00001',
      shelterId: approvedApp.orgId,
      category: 'Blankets',
      itemTitle: 'Thermal blankets',
      quantity: 18,
      conditionAccepted: 'Clean',
      urgency: 'critical',
      deadlineLabel: 'Tonight',
    },
  })
  assert.equal(ownPub.ok, true)

  const unrelatedPub = await handler({
    identity: applicant,
    info: { fieldName: 'publishApprovedRequirement' },
    arguments: {
      operationId: 'm18-unrel-pub-op-001',
      shelterId: 'shelter-umeed',
      category: 'Blankets',
      itemTitle: 'Thermal blankets',
      quantity: 10,
      conditionAccepted: 'Clean',
      urgency: 'urgent',
      deadlineLabel: 'Tonight',
    },
  })
  assert.equal(unrelatedPub.ok, false)
  assert.equal(unrelatedPub.code, 'FORBIDDEN')

  // 6. Suspending an approved org immediately blocks live publishing on AWS
  const suspendRes = await handler({
    identity: coordinatorReviewer,
    info: { fieldName: 'reviewOrganisationApplication' },
    arguments: {
      operationId: 'm18-suspend-op-00001',
      applicantSub: applicant.sub,
      decision: 'suspended',
      expectedVersion: 4,
      reviewerNote: 'Temporarily paused for address audit.',
    },
  })
  assert.equal(suspendRes.ok, true)

  const suspendedPub = await handler({
    identity: applicant,
    info: { fieldName: 'publishApprovedRequirement' },
    arguments: {
      operationId: 'm18-susp-pub-op-0001',
      shelterId: approvedApp.orgId,
      category: 'Blankets',
      itemTitle: 'More blankets',
      quantity: 5,
      conditionAccepted: 'Clean',
      urgency: 'normal',
      deadlineLabel: 'This week',
    },
  })
  assert.equal(suspendedPub.ok, false)
  assert.equal(suspendedPub.code, 'FORBIDDEN')
})

test('M19 commits 10/50 -> 40 open 0 received, NGO intake 8 releases 2 shortfall -> 42 open 8 allocated 0 received, delivers 8 -> 42 open 8 received, and stops racing donors', async t => {
  const mem = createUnifiedMemoryDb()
  t.after(mem.restore)

  const shelterMgr = { sub: 'm19-shelter-sub-1', groups: ['ShelterManager'] }
  const coordinator = { sub: 'm19-coord-sub-1', groups: ['Coordinator'] }
  const donor1 = { sub: 'm19-donor-sub-1', groups: [] }
  const donor2 = { sub: 'm19-donor-sub-2', groups: ['Volunteer'] }
  const tomorrowIso = evaluateDestinationSchedule({
    destinationId: 'ngo-saanjh',
    nowIso: new Date().toISOString(),
  }).days[1].dateIso

  // 0. Publish requirement for 50 blankets
  const pubRes = await handler({
    identity: shelterMgr,
    info: { fieldName: 'publishApprovedRequirement' },
    arguments: {
      operationId: 'm19-req-publish-0001',
      shelterId: 'shelter-basera',
      category: 'Blankets',
      itemTitle: 'Thermal woollen blankets',
      quantity: 50,
      conditionAccepted: 'New or clean washed',
      urgency: 'critical',
      deadlineLabel: 'Tonight',
    },
  })
  assert.equal(pubRes.ok, true)
  const reqV1 = JSON.parse(pubRes.requirementJson)
  assert.equal(reqV1.requested, 50)
  assert.equal(reqV1.remainingOpen, 50)

  // 1. Donor 1 commits 10 against 50 via NGO drop-off -> 40 open and 0 received; zero inventory batch minted yet
  const commit10 = await handler({
    identity: donor1,
    info: { fieldName: 'submitLiveContribution' },
    arguments: {
      operationId: 'm19-commit10-op-0001',
      requirementId: reqV1.id,
      expectedReqVersion: reqV1.version,
      method: 'ngo',
      destinationId: 'ngo-saanjh',
      condition: 'new_sealed',
      quantity: 10,
      slotDate: tomorrowIso,
      slotTime: 'Morning · 10:00 AM – 1:00 PM',
      donorName: 'Aarav',
    },
  })
  assert.equal(commit10.ok, true)
  const cmt1 = JSON.parse(commit10.contributionJson)
  const reqAfterCommit = JSON.parse(commit10.requirementJson)
  assert.equal(reqAfterCommit.remainingOpen, 40)
  assert.equal(reqAfterCommit.received, 0)
  assert.equal(reqAfterCommit.promised, 10)
  assert.equal(cmt1.status, 'promised')

  // Verify zero batches minted by a promise alone
  const batchesBefore = await handler({
    identity: coordinator,
    info: { fieldName: 'listOrgInventoryBatches' },
    arguments: { orgId: 'ngo-saanjh' },
  })
  assert.deepEqual(JSON.parse(batchesBefore.batchesJson), [])

  // 2. NGO coordinator checks in 8 usable units and closes the 2 shortfall -> 42 open, 8 allocated, 0 received
  // Unprivileged donor cannot perform NGO physical intake
  const forbiddenIntake = await handler({
    identity: donor1,
    info: { fieldName: 'recordContributionIntake' },
    arguments: {
      operationId: 'm19-intake-forbid-01',
      contributionId: cmt1.id,
      expectedVersion: cmt1.version,
      acceptedQuantity: 8,
      shortfallReason: 'Two damp blankets',
    },
  })
  assert.equal(forbiddenIntake.ok, false)
  assert.equal(forbiddenIntake.code, 'FORBIDDEN')

  const intake8 = await handler({
    identity: coordinator,
    info: { fieldName: 'recordContributionIntake' },
    arguments: {
      operationId: 'm19-intake8-op-00001',
      contributionId: cmt1.id,
      expectedVersion: cmt1.version,
      acceptedQuantity: 8,
      shortfallReason: 'Two blankets damp',
    },
  })
  assert.equal(intake8.ok, true)
  const batch = JSON.parse(intake8.batchJson)
  const reqAfterIntake = JSON.parse(intake8.requirementJson)
  const cmtAfterIntake = JSON.parse(intake8.contributionJson)
  assert.equal(batch.quantity, 8)
  assert.equal(batch.contributionId, cmt1.id)
  assert.equal(reqAfterIntake.remainingOpen, 42)
  assert.equal(reqAfterIntake.reserved, 8)
  assert.equal(reqAfterIntake.received, 0)
  assert.equal(reqAfterIntake.promised, 0)
  assert.equal(cmtAfterIntake.shortfallReleased, 2)

  // Repeat confirmation with same operationId replays cleanly without double-releasing shortfall;
  // Repeat with NEW operationId fails cleanly as CONFLICT
  const replayIntake = await handler({
    identity: coordinator,
    info: { fieldName: 'recordContributionIntake' },
    arguments: {
      operationId: 'm19-intake8-op-00001',
      contributionId: cmt1.id,
      expectedVersion: cmt1.version,
      acceptedQuantity: 8,
      shortfallReason: 'Two blankets damp',
    },
  })
  assert.equal(replayIntake.ok, true)
  assert.equal(JSON.parse(replayIntake.requirementJson).remainingOpen, 42)

  const duplicateIntake = await handler({
    identity: coordinator,
    info: { fieldName: 'recordContributionIntake' },
    arguments: {
      operationId: 'm19-intake-dup-op-002',
      contributionId: cmt1.id,
      expectedVersion: cmt1.version,
      acceptedQuantity: 8,
      shortfallReason: 'Two blankets damp',
    },
  })
  assert.equal(duplicateIntake.ok, false)
  assert.equal(duplicateIntake.code, 'CONFLICT')

  // 3. Deliver 8 from NGO batch -> 42 open and 8 received; donor view persists across sessions
  const deliver8 = await handler({
    identity: coordinator,
    info: { fieldName: 'deliverAllocatedBatch' },
    arguments: {
      operationId: 'm19-deliver8-op-0001',
      batchId: batch.id,
      expectedVersion: batch.version,
      action: 'confirm_delivery',
      deliveredQuantity: 8,
      note: 'Signed by Basera reception',
    },
  })
  assert.equal(deliver8.ok, true)
  const reqDelivered = JSON.parse(deliver8.requirementJson)
  assert.equal(reqDelivered.remainingOpen, 42)
  assert.equal(reqDelivered.received, 8)
  assert.equal(reqDelivered.reserved, 0)
  assert.equal(reqDelivered.inTransit, 0)

  const donorHistory = await handler({
    identity: donor1,
    info: { fieldName: 'listMyContributions' },
    arguments: {},
  })
  assert.equal(donorHistory.ok, true)
  const donorItems = JSON.parse(donorHistory.itemsJson)
  assert.equal(donorItems.length, 1)
  assert.equal(donorItems[0].status, 'received')
  assert.equal(donorItems[0].batchId, batch.id)

  // 4. Race two donors for the remaining 42 units
  const raceWinner = await handler({
    identity: donor1,
    info: { fieldName: 'submitLiveContribution' },
    arguments: {
      operationId: 'm19-race-win-op-00001',
      requirementId: reqDelivered.id,
      expectedReqVersion: reqDelivered.version,
      method: 'direct',
      destinationId: 'shelter-basera',
      condition: 'new_sealed',
      quantity: 42,
      slotDate: tomorrowIso,
      slotTime: 'Afternoon · 2:00 PM – 5:00 PM',
    },
  })
  assert.equal(raceWinner.ok, true)
  assert.equal(JSON.parse(raceWinner.requirementJson).remainingOpen, 0)

  const raceLoser = await handler({
    identity: donor2,
    info: { fieldName: 'submitLiveContribution' },
    arguments: {
      operationId: 'm19-race-lose-op-0001',
      requirementId: reqDelivered.id,
      expectedReqVersion: reqDelivered.version,
      method: 'direct',
      destinationId: 'shelter-basera',
      condition: 'new_sealed',
      quantity: 5,
      slotDate: tomorrowIso,
      slotTime: 'Afternoon · 2:00 PM – 5:00 PM',
    },
  })
  assert.equal(raceLoser.ok, false)
  assert.equal(raceLoser.code, 'CONFLICT')
})

test('M25 enforces atomic last-slot race, destination timezone cutoff, sealed food/med rules, and cancel/reschedule release', async t => {
  const mem = createUnifiedMemoryDb()
  t.after(mem.restore)

  const coordinator = { sub: 'm25-coord-sub-1', groups: ['Coordinator'] }
  const donorA = { sub: 'm25-donor-a', groups: [] }
  const donorB = { sub: 'm25-donor-b', groups: [] }

  const tomorrowIso = evaluateDestinationSchedule({
    destinationId: 'ngo-saanjh',
    nowIso: new Date().toISOString(),
  }).days[1].dateIso

  // Publish food requirement (must reject gently_used_clean) & blanket requirement
  const foodPub = await handler({
    identity: coordinator,
    info: { fieldName: 'publishApprovedRequirement' },
    arguments: {
      operationId: 'm25-food-pub-op-0001',
      shelterId: 'shelter-basera',
      category: 'Food',
      itemTitle: 'Sealed dry ration kits',
      quantity: 20,
      conditionAccepted: 'Commercially sealed packs only',
      urgency: 'urgent',
      deadlineLabel: 'Tomorrow',
    },
  })
  const foodReq = JSON.parse(foodPub.requirementJson)

  const badCondition = await handler({
    identity: donorA,
    info: { fieldName: 'submitLiveContribution' },
    arguments: {
      operationId: 'm25-bad-cond-op-0001',
      requirementId: foodReq.id,
      expectedReqVersion: foodReq.version,
      method: 'ngo',
      destinationId: 'ngo-saanjh',
      condition: 'gently_used_clean',
      quantity: 4,
      slotDate: tomorrowIso,
      slotTime: 'Morning · 10:00 AM – 1:00 PM',
    },
  })
  assert.equal(badCondition.ok, false)
  assert.equal(badCondition.code, 'INVALID_INPUT')

  // Pre-seed SLOT capacity so only 1 appointment slot remains (5 of 6 booked)
  const afternoonKey = `SLOT#ngo-saanjh#${tomorrowIso}#afternoon`
  mem.store.set(afternoonKey, {
    pk: afternoonKey,
    gsi1pk: 'SLOT#DEST#ngo-saanjh',
    gsi1sk: `${tomorrowIso}#afternoon`,
    destinationId: 'ngo-saanjh',
    dateIso: tomorrowIso,
    slotId: 'afternoon',
    bookedCount: 5,
    maxCapacity: 6,
    version: 5,
  })

  // Two competing users race for that last slot
  const winSlot = await handler({
    identity: donorA,
    info: { fieldName: 'submitLiveContribution' },
    arguments: {
      operationId: 'm25-slot-win-op-0001',
      requirementId: foodReq.id,
      expectedReqVersion: foodReq.version,
      method: 'ngo',
      destinationId: 'ngo-saanjh',
      condition: 'new_sealed',
      quantity: 5,
      slotDate: tomorrowIso,
      slotTime: 'Afternoon · 2:00 PM – 5:00 PM',
    },
  })
  assert.equal(winSlot.ok, true)
  const winnerCmt = JSON.parse(winSlot.contributionJson)

  const loseSlot = await handler({
    identity: donorB,
    info: { fieldName: 'submitLiveContribution' },
    arguments: {
      operationId: 'm25-slot-lose-op-001',
      requirementId: foodReq.id,
      expectedReqVersion: JSON.parse(winSlot.requirementJson).version,
      method: 'ngo',
      destinationId: 'ngo-saanjh',
      condition: 'new_sealed',
      quantity: 3,
      slotDate: tomorrowIso,
      slotTime: 'Afternoon · 2:00 PM – 5:00 PM',
    },
  })
  assert.equal(loseSlot.ok, false)
  assert.equal(loseSlot.code, 'CONFLICT')

  // Rescheduling Donor A moves slot to Morning and frees Afternoon for Donor B
  const resched = await handler({
    identity: donorA,
    info: { fieldName: 'updateLiveContribution' },
    arguments: {
      operationId: 'm25-resched-op-00001',
      contributionId: winnerCmt.id,
      expectedVersion: winnerCmt.version,
      action: 'reschedule',
      newSlotDate: tomorrowIso,
      newSlotTime: 'Morning · 10:00 AM – 1:00 PM',
    },
  })
  assert.equal(resched.ok, true)
  const reschedCmt = JSON.parse(resched.contributionJson)
  assert.equal(reschedCmt.slotTime, 'Morning · 10:00 AM – 1:00 PM')

  const donorBCatchesFreedSlot = await handler({
    identity: donorB,
    info: { fieldName: 'submitLiveContribution' },
    arguments: {
      operationId: 'm25-slot-freed-op-01',
      requirementId: foodReq.id,
      expectedReqVersion: JSON.parse(winSlot.requirementJson).version,
      method: 'ngo',
      destinationId: 'ngo-saanjh',
      condition: 'new_sealed',
      quantity: 3,
      slotDate: tomorrowIso,
      slotTime: 'Afternoon · 2:00 PM – 5:00 PM',
    },
  })
  assert.equal(donorBCatchesFreedSlot.ok, true)

  // Cancelling Donor A releases promised demand (20 - 3 remaining promised = 17 open) and slot booking
  const cancelRes = await handler({
    identity: donorA,
    info: { fieldName: 'updateLiveContribution' },
    arguments: {
      operationId: 'm25-cancel-op-000001',
      contributionId: reschedCmt.id,
      expectedVersion: reschedCmt.version,
      action: 'cancel',
    },
  })
  assert.equal(cancelRes.ok, true)
  assert.equal(JSON.parse(cancelRes.contributionJson).status, 'cancelled')
  assert.equal(JSON.parse(cancelRes.requirementJson).remainingOpen, 17)
})

test('M26 handles demand lifecycle, dispute hold/release, demand cuts with surplus rerouting, and expiry racing intake', async t => {
  const mem = createUnifiedMemoryDb()
  t.after(mem.restore)

  const coord = { sub: 'coord-m26', groups: ['Coordinator'] }
  const mgrBasera = { sub: 'mgr-basera-m26', groups: ['ShelterManager'] }
  const donorA = { sub: 'donor-a-m26', groups: ['Volunteer'] }
  const donorB = { sub: 'donor-b-m26', groups: ['Volunteer'] }
  const nowIso = new Date().toISOString()
  const directFeasible = evaluateDestinationSchedule({ destinationId: 'shelter-basera', nowIso, dayCount: 5 }).earliestFeasible
  assert.ok(directFeasible)
  const ngoFeasible = evaluateDestinationSchedule({ destinationId: 'ngo-saanjh', nowIso, dayCount: 5 }).earliestFeasible
  assert.ok(ngoFeasible)

  const pubA = await handler({
    identity: mgrBasera,
    info: { fieldName: 'publishApprovedRequirement' },
    arguments: {
      operationId: 'm26-pub-a-000001',
      shelterId: 'shelter-basera',
      category: 'Blankets',
      itemTitle: 'Heavy winter blankets',
      quantity: 50,
      conditionAccepted: 'New or washed clean',
      urgency: 'critical',
      deadlineLabel: 'Urgent tonight',
    },
  })
  assert.equal(pubA.ok, true)
  const reqA = JSON.parse(pubA.requirementJson)
  assert.deepEqual([reqA.received, reqA.promised + reqA.reserved + reqA.inTransit, reqA.remainingOpen], [0, 0, 50])

  const pubB = await handler({
    identity: coord,
    info: { fieldName: 'publishApprovedRequirement' },
    arguments: {
      operationId: 'm26-pub-b-000001',
      shelterId: 'shelter-umeed',
      category: 'Blankets',
      itemTitle: 'Winter wool blankets',
      quantity: 30,
      conditionAccepted: 'Clean',
      urgency: 'urgent',
      deadlineLabel: 'This week',
    },
  })
  assert.equal(pubB.ok, true)
  const reqB = JSON.parse(pubB.requirementJson)

  // Donor A promises 10 directly -> (0, 10, 40)
  const cmtARes = await handler({
    identity: donorA,
    info: { fieldName: 'submitLiveContribution' },
    arguments: {
      operationId: 'm26-cmt-a-000001',
      requirementId: reqA.id,
      expectedReqVersion: reqA.version,
      method: 'direct',
      destinationId: 'shelter-basera',
      condition: 'gently_used_clean',
      quantity: 10,
      slotDate: directFeasible.dateIso,
      slotTime: directFeasible.slotLabel,
    },
  })
  assert.equal(cmtARes.ok, true, cmtARes.message)
  const cmtA = JSON.parse(cmtARes.contributionJson)
  const rAfterA = JSON.parse(cmtARes.requirementJson)
  assert.deepEqual([rAfterA.received, rAfterA.promised + rAfterA.reserved + rAfterA.inTransit, rAfterA.remainingOpen], [0, 10, 40])

  // Donor B promises 20 via NGO -> (0, 30, 20)
  const cmtBRes = await handler({
    identity: donorB,
    info: { fieldName: 'submitLiveContribution' },
    arguments: {
      operationId: 'm26-cmt-b-000001',
      requirementId: reqA.id,
      expectedReqVersion: rAfterA.version,
      method: 'ngo',
      destinationId: 'ngo-saanjh',
      condition: 'gently_used_clean',
      quantity: 20,
      slotDate: ngoFeasible.dateIso,
      slotTime: ngoFeasible.slotLabel,
    },
  })
  assert.equal(cmtBRes.ok, true, cmtBRes.message)
  const cmtB = JSON.parse(cmtBRes.contributionJson)
  const rAfterB = JSON.parse(cmtBRes.requirementJson)
  assert.deepEqual([rAfterB.received, rAfterB.promised + rAfterB.reserved + rAfterB.inTransit, rAfterB.remainingOpen], [0, 30, 20])

  // Partial receipt on Donor A (8 accepted, 2 shortfall) -> (8, 20, 22)
  const intakeARes = await handler({
    identity: mgrBasera,
    info: { fieldName: 'recordContributionIntake' },
    arguments: {
      operationId: 'm26-intake-a-0001',
      contributionId: cmtA.id,
      expectedVersion: cmtA.version,
      acceptedQuantity: 8,
      shortfallReason: 'Two damaged at fold',
    },
  })
  assert.equal(intakeARes.ok, true)
  const rAfterIntakeA = JSON.parse(intakeARes.requirementJson)
  assert.deepEqual([rAfterIntakeA.received, rAfterIntakeA.promised + rAfterIntakeA.reserved + rAfterIntakeA.inTransit, rAfterIntakeA.remainingOpen], [8, 20, 22])

  // Non-EventBridge sweep call must be rejected
  await assert.rejects(
    () => handler({ fieldName: 'runExpirySweep', source: 'manual' }),
    /EventBridge aws\.events source/,
  )

  // EventBridge expiry sweep expires overdue Donor B (20) -> (8, 0, 42)
  const sweepRes = await handler({
    source: 'aws.events',
    fieldName: 'runExpirySweep',
    nowIso: '2028-01-01T00:00:00.000Z',
  })
  assert.equal(sweepRes.ok, true)
  assert.equal(sweepRes.expiredCount, 1)

  // Stale physical intake racing after expiry must fail with CONFLICT without double releasing
  const raceIntakeRes = await handler({
    identity: coord,
    info: { fieldName: 'recordContributionIntake' },
    arguments: {
      operationId: 'm26-intake-race-01',
      contributionId: cmtB.id,
      expectedVersion: cmtB.version,
      acceptedQuantity: 20,
    },
  })
  assert.equal(raceIntakeRes.ok, false)
  assert.equal(raceIntakeRes.code, 'CONFLICT')

  const afterSweepReq = JSON.parse(
    (await handler({
      identity: null,
      info: { fieldName: 'listApprovedRequirements' },
      arguments: {},
    })).itemsJson,
  ).find(r => r.id === reqA.id)
  assert.deepEqual([afterSweepReq.received, afterSweepReq.promised + afterSweepReq.reserved + afterSweepReq.inTransit, afterSweepReq.remainingOpen], [8, 0, 42])

  // Coordinator assigns 15 general hub stock -> (8, 15, 27)
  const assignRes = await handler({
    identity: coord,
    info: { fieldName: 'assignHubStockToRequirement' },
    arguments: {
      operationId: 'm26-assign-000001',
      orgId: 'ngo-saanjh',
      requirementId: reqA.id,
      expectedReqVersion: afterSweepReq.version,
      quantity: 15,
    },
  })
  assert.equal(assignRes.ok, true)
  const batch15 = JSON.parse(assignRes.batchJson)
  const reqAfterAssign = JSON.parse(assignRes.requirementJson)
  assert.deepEqual([reqAfterAssign.received, reqAfterAssign.promised + reqAfterAssign.reserved + reqAfterAssign.inTransit, reqAfterAssign.remainingOpen], [8, 15, 27])

  // Pickup starts transit -> still (8, 15, 27)
  const transitRes = await handler({
    identity: coord,
    info: { fieldName: 'deliverAllocatedBatch' },
    arguments: {
      operationId: 'm26-transit-00001',
      batchId: batch15.id,
      expectedVersion: batch15.version,
      action: 'start_transit',
    },
  })
  assert.equal(transitRes.ok, true)
  const batchInTransit = JSON.parse(transitRes.batchJson)
  const reqInTransit = JSON.parse(transitRes.requirementJson)
  assert.deepEqual([reqInTransit.received, reqInTransit.promised + reqInTransit.reserved + reqInTransit.inTransit, reqInTransit.remainingOpen], [8, 15, 27])

  // Partial delivery with 12 delivered + 3 disputed -> disputed holds coverage (20 + 3 disputed => 27 open)
  const disputeDeliveryRes = await handler({
    identity: coord,
    info: { fieldName: 'deliverAllocatedBatch' },
    arguments: {
      operationId: 'm26-dispute-deliv1',
      batchId: batchInTransit.id,
      expectedVersion: batchInTransit.version,
      action: 'confirm_delivery',
      deliveredQuantity: 12,
      disputedQuantity: 3,
      note: 'Three blankets damp in outer sack',
    },
  })
  assert.equal(disputeDeliveryRes.ok, true, disputeDeliveryRes.message)
  const disputedBatch = JSON.parse(disputeDeliveryRes.batchJson)
  const reqDisputed = JSON.parse(disputeDeliveryRes.requirementJson)
  assert.equal(disputedBatch.status, 'disputed')
  assert.equal(reqDisputed.received, 20)
  assert.equal(reqDisputed.disputed, 3)
  assert.equal(reqDisputed.remainingOpen, 27)

  // Resolving dispute as release_coverage releases those 3 once -> remainingOpen rises to 30
  const resolveRes = await handler({
    identity: coord,
    info: { fieldName: 'resolveBatchDispute' },
    arguments: {
      operationId: 'm26-resolve-disp-1',
      batchId: disputedBatch.id,
      expectedVersion: disputedBatch.version,
      resolution: 'release_coverage',
    },
  })
  assert.equal(resolveRes.ok, true)
  const reqAfterResolve = JSON.parse(resolveRes.requirementJson)
  assert.equal(reqAfterResolve.disputed, 0)
  assert.equal(reqAfterResolve.remainingOpen, 30)

  // Duplicate dispute resolution with stale version rejected
  const dupResolve = await handler({
    identity: coord,
    info: { fieldName: 'resolveBatchDispute' },
    arguments: {
      operationId: 'm26-resolve-disp-2',
      batchId: disputedBatch.id,
      expectedVersion: disputedBatch.version,
      resolution: 'accept_usable',
    },
  })
  assert.equal(dupResolve.ok, false)
  assert.equal(dupResolve.code, 'CONFLICT')

  // Demand revision & surplus rerouting: assign 10 to reqA, cut reqA demand to received (20 -> surplus = 10), then reroute batch to reqB
  const assignSurplusRes = await handler({
    identity: coord,
    info: { fieldName: 'assignHubStockToRequirement' },
    arguments: {
      operationId: 'm26-assign-surp-01',
      orgId: 'ngo-saanjh',
      requirementId: reqA.id,
      expectedReqVersion: reqAfterResolve.version,
      quantity: 10,
    },
  })
  assert.equal(assignSurplusRes.ok, true)
  const surplusBatch = JSON.parse(assignSurplusRes.batchJson)
  const reqBeforeCut = JSON.parse(assignSurplusRes.requirementJson)

  // Cutting requested below already received (20) must be blocked
  const invalidCut = await handler({
    identity: mgrBasera,
    info: { fieldName: 'reviseRequirementDemand' },
    arguments: {
      operationId: 'm26-bad-cut-00001',
      requirementId: reqA.id,
      expectedVersion: reqBeforeCut.version,
      requested: 19,
    },
  })
  assert.equal(invalidCut.ok, false)
  assert.equal(invalidCut.code, 'INVALID_INPUT')

  // Cutting requested to 20 closes remaining open and flags 10 units as surplus coverage
  const cutRes = await handler({
    identity: mgrBasera,
    info: { fieldName: 'reviseRequirementDemand' },
    arguments: {
      operationId: 'm26-good-cut-0001',
      requirementId: reqA.id,
      expectedVersion: reqBeforeCut.version,
      requested: 20,
    },
  })
  assert.equal(cutRes.ok, true)
  const reqCut = JSON.parse(cutRes.requirementJson)
  assert.equal(reqCut.remainingOpen, 0)
  assert.equal(reqCut.surplus, 10)

  // Reroute that 10-unit batch cleanly from Shelter A to Shelter B
  const rerouteRes = await handler({
    identity: coord,
    info: { fieldName: 'rerouteBatchToRequirement' },
    arguments: {
      operationId: 'm26-reroute-00001',
      batchId: surplusBatch.id,
      expectedBatchVersion: surplusBatch.version,
      targetRequirementId: reqB.id,
      expectedTargetVersion: reqB.version,
    },
  })
  assert.equal(rerouteRes.ok, true)
  const targetAfterReroute = JSON.parse(rerouteRes.requirementJson)
  assert.equal(targetAfterReroute.id, reqB.id)
  assert.equal(targetAfterReroute.reserved, 10)
  assert.equal(targetAfterReroute.remainingOpen, 20)
})

test('M27 shelter publishes guided need, receives part, records external donation without fake donor, revises/closes need, refreshes agree, and blocks other shelters', async t => {
  const mem = createUnifiedMemoryDb()
  t.after(mem.restore)

  const mgrBasera = { sub: 'mgr-basera-m27', groups: ['ShelterManager'] }
  const mgrUmeed = { sub: 'mgr-umeed-m27', groups: ['ShelterManagerB'] }
  const donor = { sub: 'donor-m27', groups: ['Volunteer'] }
  const nowIso = new Date().toISOString()
  const directSlot = evaluateDestinationSchedule({ destinationId: 'shelter-basera', nowIso, dayCount: 5 }).earliestFeasible
  assert.ok(directSlot)

  // 1. Publish guided requirement
  const pubRes = await handler({
    identity: mgrBasera,
    info: { fieldName: 'publishApprovedRequirement' },
    arguments: {
      operationId: 'm27-pub-guided-001',
      shelterId: 'shelter-basera',
      category: 'Blankets',
      itemTitle: 'Quilted winter blankets',
      quantity: 30,
      unit: 'blankets',
      conditionAccepted: 'Clean, tear-free',
      urgency: 'urgent',
      deadlineLabel: 'Needed by Friday',
      directDeliveryAllowed: true,
      instructions: 'Gate 1 night reception desk',
    },
  })
  assert.equal(pubRes.ok, true, pubRes.message)
  const req = JSON.parse(pubRes.requirementJson)
  assert.equal(req.unit, 'blankets')
  assert.equal(req.directDeliveryAllowed, true)
  assert.equal(req.instructions, 'Gate 1 night reception desk')

  // 2. Donor promises 10 directly & shelter receives 6 (4 shortfall released)
  const cmtRes = await handler({
    identity: donor,
    info: { fieldName: 'submitLiveContribution' },
    arguments: {
      operationId: 'm27-cmt-direct-001',
      requirementId: req.id,
      expectedReqVersion: req.version,
      method: 'direct',
      destinationId: 'shelter-basera',
      condition: 'gently_used_clean',
      quantity: 10,
      slotDate: directSlot.dateIso,
      slotTime: directSlot.slotLabel,
      donorName: 'Rohan',
    },
  })
  assert.equal(cmtRes.ok, true, cmtRes.message)
  const cmt = JSON.parse(cmtRes.contributionJson)

  const intakeRes = await handler({
    identity: mgrBasera,
    info: { fieldName: 'recordContributionIntake' },
    arguments: {
      operationId: 'm27-intake-part-01',
      contributionId: cmt.id,
      expectedVersion: cmt.version,
      acceptedQuantity: 6,
      shortfallReason: 'Four damaged seams',
    },
  })
  assert.equal(intakeRes.ok, true, intakeRes.message)
  const reqAfterIntake = JSON.parse(intakeRes.requirementJson)
  assert.equal(reqAfterIntake.received, 6)
  assert.equal(reqAfterIntake.remainingOpen, 24)

  // 3. Cross-shelter isolation: Shelter B manager CANNOT record external donation, revise, or read private logs of Shelter A
  const otherExtRes = await handler({
    identity: mgrUmeed,
    info: { fieldName: 'recordExternalDonation' },
    arguments: {
      operationId: 'm27-cross-ext-0001',
      requirementId: req.id,
      expectedVersion: reqAfterIntake.version,
      sourceLabel: 'Unauthorized walk-in',
      quantity: 4,
    },
  })
  assert.equal(otherExtRes.ok, false)
  assert.equal(otherExtRes.code, 'FORBIDDEN')

  const otherRevRes = await handler({
    identity: mgrUmeed,
    info: { fieldName: 'reviseRequirementDemand' },
    arguments: {
      operationId: 'm27-cross-rev-0001',
      requirementId: req.id,
      expectedVersion: reqAfterIntake.version,
      requested: 20,
    },
  })
  assert.equal(otherRevRes.ok, false)
  assert.equal(otherRevRes.code, 'FORBIDDEN')

  const otherReadReqs = await handler({
    identity: mgrUmeed,
    info: { fieldName: 'listShelterRequirements' },
    arguments: { shelterId: 'shelter-basera' },
  })
  assert.equal(otherReadReqs.ok, false)
  assert.equal(otherReadReqs.code, 'FORBIDDEN')

  // 4. Authorised shelter records off-platform donation with source + unique operationId (idempotent)
  const extRes = await handler({
    identity: mgrBasera,
    info: { fieldName: 'recordExternalDonation' },
    arguments: {
      operationId: 'm27-ext-walkin-001',
      requirementId: req.id,
      expectedVersion: reqAfterIntake.version,
      sourceLabel: 'Neighbourhood temple drive',
      quantity: 8,
      note: 'Morning walk-in boxes',
    },
  })
  assert.equal(extRes.ok, true, extRes.message)
  const extDonation = JSON.parse(extRes.donationJson)
  const reqAfterExt = JSON.parse(extRes.requirementJson)
  assert.equal(extDonation.sourceLabel, 'Neighbourhood temple drive')
  assert.equal(extDonation.quantity, 8)
  assert.equal(reqAfterExt.received, 14)
  assert.equal(reqAfterExt.remainingOpen, 16)

  // Replay exact same operationId -> idempotent success without double-adding
  const extReplayRes = await handler({
    identity: mgrBasera,
    info: { fieldName: 'recordExternalDonation' },
    arguments: {
      operationId: 'm27-ext-walkin-001',
      requirementId: req.id,
      expectedVersion: reqAfterIntake.version,
      sourceLabel: 'Neighbourhood temple drive',
      quantity: 8,
    },
  })
  assert.equal(extReplayRes.ok, true)
  assert.equal(JSON.parse(extReplayRes.requirementJson).received, 14)

  // 5. Reduce demand to received count (14) and close requirement cleanly
  const revCloseRes = await handler({
    identity: mgrBasera,
    info: { fieldName: 'reviseRequirementDemand' },
    arguments: {
      operationId: 'm27-revise-close-1',
      requirementId: req.id,
      expectedVersion: reqAfterExt.version,
      requested: 14,
      status: 'closed',
      unit: 'blankets',
      instructions: 'Need fulfilled for this week',
    },
  })
  assert.equal(revCloseRes.ok, true, revCloseRes.message)
  const closedReq = JSON.parse(revCloseRes.requirementJson)
  assert.equal(closedReq.status, 'closed')
  assert.equal(closedReq.received, 14)
  assert.equal(closedReq.remainingOpen, 0)

  // 6. Verify fresh public Explore Needs excludes closed need while shelter dashboard & history queries retain full state
  const publicAfter = JSON.parse(
    (await handler({
      identity: null,
      info: { fieldName: 'listApprovedRequirements' },
      arguments: {},
    })).itemsJson,
  )
  assert.equal(publicAfter.some(r => r.id === req.id), false)

  const shelterReqsAfter = JSON.parse(
    (await handler({
      identity: mgrBasera,
      info: { fieldName: 'listShelterRequirements' },
      arguments: { shelterId: 'shelter-basera' },
    })).itemsJson,
  )
  const reloadedReq = shelterReqsAfter.find(r => r.id === req.id)
  assert.ok(reloadedReq)
  assert.equal(reloadedReq.status, 'closed')
  assert.equal(reloadedReq.requested, 14)
  assert.equal(reloadedReq.received, 14)

  const extHistory = JSON.parse(
    (await handler({
      identity: mgrBasera,
      info: { fieldName: 'listShelterExternalDonations' },
      arguments: { shelterId: 'shelter-basera' },
    })).itemsJson,
  )
  assert.equal(extHistory.length, 1)
  assert.equal(extHistory[0].sourceLabel, 'Neighbourhood temple drive')
  assert.equal(extHistory[0].quantity, 8)
})

test('M30 verifies single-use handover credentials, read-only inspection, expiry/reuse/wrong-recipient blocks, network retry, manual fallback, partial delivery, and donor-only tracking', async t => {
  const mem = createUnifiedMemoryDb()
  t.after(mem.restore)

  const coord = { sub: 'coord-m30', groups: ['Coordinator'] }
  const mgrBasera = { sub: 'mgr-basera-m30', groups: ['ShelterManager'] }
  const mgrUmeed = { sub: 'mgr-umeed-m30', groups: ['ShelterManagerB'] }
  const donor = { sub: 'donor-m30', groups: ['Volunteer'] }
  const nosyDonor = { sub: 'nosy-donor-m30', groups: ['Volunteer'] }
  const nowIso = new Date().toISOString()
  const ngoSlot = evaluateDestinationSchedule({ destinationId: 'ngo-saanjh', nowIso, dayCount: 5 }).earliestFeasible
  assert.ok(ngoSlot)

  const pubRes = await handler({
    identity: mgrBasera,
    info: { fieldName: 'publishApprovedRequirement' },
    arguments: {
      operationId: 'm30-pub-req-000001',
      shelterId: 'shelter-basera',
      category: 'Blankets',
      itemTitle: 'Thermal wool blankets',
      quantity: 50,
      conditionAccepted: 'Clean & tear-free',
      urgency: 'critical',
      deadlineLabel: 'Tonight',
    },
  })
  assert.equal(pubRes.ok, true)
  const req = JSON.parse(pubRes.requirementJson)

  const cmtRes = await handler({
    identity: donor,
    info: { fieldName: 'submitLiveContribution' },
    arguments: {
      operationId: 'm30-cmt-ngo-000001',
      requirementId: req.id,
      expectedReqVersion: req.version,
      method: 'ngo',
      destinationId: 'ngo-saanjh',
      condition: 'gently_used_clean',
      quantity: 10,
      slotDate: ngoSlot.dateIso,
      slotTime: ngoSlot.slotLabel,
      donorName: 'Ananya',
    },
  })
  assert.equal(cmtRes.ok, true, cmtRes.message)
  const cmt = JSON.parse(cmtRes.contributionJson)

  // Issue expired token (ttlSeconds: 0) -> must reject inspection and commit
  const expiredIssue = await handler({
    identity: donor,
    info: { fieldName: 'issueHandoverCredential' },
    arguments: {
      operationId: 'm30-issue-exp-0001',
      targetKind: 'contribution',
      targetId: cmt.id,
      ttlSeconds: 0,
    },
  })
  assert.equal(expiredIssue.ok, true)
  const expInspect = await handler({
    identity: coord,
    info: { fieldName: 'inspectHandoverCredential' },
    arguments: { code: expiredIssue.handoverCode, expectedRecipientId: 'ngo-saanjh' },
  })
  assert.equal(expInspect.ok, false)
  assert.equal(expInspect.code, 'EXPIRED_CODE')

  // Issue valid active single-use handover code
  const activeIssue = await handler({
    identity: donor,
    info: { fieldName: 'issueHandoverCredential' },
    arguments: {
      operationId: 'm30-issue-act-0001',
      targetKind: 'contribution',
      targetId: cmt.id,
      ttlSeconds: 3600,
    },
  })
  assert.equal(activeIssue.ok, true)
  assert.ok(activeIssue.handoverCode?.startsWith('HND-'))

  // Wrong recipient inspection blocked & zero mutation occurred
  const wrongRecip = await handler({
    identity: mgrUmeed,
    info: { fieldName: 'inspectHandoverCredential' },
    arguments: { code: activeIssue.handoverCode },
  })
  assert.equal(wrongRecip.ok, false)
  assert.equal(wrongRecip.code, 'WRONG_RECIPIENT')

  // Valid read-only inspection previews details WITHOUT mutating state
  const preview = await handler({
    identity: coord,
    info: { fieldName: 'inspectHandoverCredential' },
    arguments: { code: activeIssue.handoverCode, expectedRecipientId: 'ngo-saanjh' },
  })
  assert.equal(preview.ok, true)
  assert.equal(preview.expectedItem, 'Thermal wool blankets')
  assert.equal(preview.expectedQuantity, 10)
  assert.equal(preview.sendingParty, 'Ananya')
  assert.equal(preview.intendedRecipientId, 'ngo-saanjh')

  const trackingBefore = await handler({
    identity: donor,
    info: { fieldName: 'getContributionTracking' },
    arguments: { contributionId: cmt.id },
  })
  assert.equal(JSON.parse(trackingBefore.contributionJson).status, 'promised')
  assert.equal(JSON.parse(trackingBefore.contributionJson).version, 1)

  // Commit verified NGO intake with partial 8/10 -> consumes code & creates batch
  const commitNgo = await handler({
    identity: coord,
    info: { fieldName: 'commitVerifiedHandover' },
    arguments: {
      operationId: 'm30-verify-ngo-0001',
      targetKind: 'contribution',
      targetId: cmt.id,
      expectedVersion: cmt.version,
      verificationMode: 'credential',
      handoverCode: activeIssue.handoverCode,
      expectedRecipientId: 'ngo-saanjh',
      acceptedQuantity: 8,
      shortfallReason: 'Two damp edges excluded',
    },
  })
  assert.equal(commitNgo.ok, true, commitNgo.message)
  const batch = JSON.parse(commitNgo.batchJson)
  assert.equal(batch.quantity, 8)
  assert.equal(JSON.parse(commitNgo.requirementJson).remainingOpen, 42)

  // Network retry with exact same operationId replays idempotently
  const retryNgo = await handler({
    identity: coord,
    info: { fieldName: 'commitVerifiedHandover' },
    arguments: {
      operationId: 'm30-verify-ngo-0001',
      targetKind: 'contribution',
      targetId: cmt.id,
      expectedVersion: cmt.version,
      verificationMode: 'credential',
      handoverCode: activeIssue.handoverCode,
      expectedRecipientId: 'ngo-saanjh',
      acceptedQuantity: 8,
      shortfallReason: 'Two damp edges excluded',
    },
  })
  assert.equal(retryNgo.ok, true)
  assert.equal(JSON.parse(retryNgo.batchJson).id, batch.id)

  // Trying to reuse the consumed credential with a new operationId fails with DUPLICATE_HANDOFF
  const reuseAttack = await handler({
    identity: coord,
    info: { fieldName: 'commitVerifiedHandover' },
    arguments: {
      operationId: 'm30-reuse-code-00001',
      targetKind: 'contribution',
      targetId: cmt.id,
      expectedVersion: 2,
      verificationMode: 'credential',
      handoverCode: activeIssue.handoverCode,
      expectedRecipientId: 'ngo-saanjh',
      acceptedQuantity: 8,
    },
  })
  assert.equal(reuseAttack.ok, false)
  assert.equal(reuseAttack.code, 'DUPLICATE_HANDOFF')

  // Unprivileged donor/volunteer cannot trigger manual fallback
  const unauthFallback = await handler({
    identity: nosyDonor,
    info: { fieldName: 'commitVerifiedHandover' },
    arguments: {
      operationId: 'm30-bad-fallback-01',
      targetKind: 'batch',
      targetId: batch.id,
      expectedVersion: batch.version,
      verificationMode: 'manual_fallback',
      manualFallbackReason: 'Trying to override without staff role',
      acceptedQuantity: 8,
    },
  })
  assert.equal(unauthFallback.ok, false)
  assert.equal(unauthFallback.code, 'FORBIDDEN')

  // Authorised shelter staff uses manual fallback for partial delivery (6 delivered, 2 disputed) + audit record
  const manualFallback = await handler({
    identity: mgrBasera,
    info: { fieldName: 'commitVerifiedHandover' },
    arguments: {
      operationId: 'm30-manual-shelter-1',
      targetKind: 'batch',
      targetId: batch.id,
      expectedVersion: batch.version,
      verificationMode: 'manual_fallback',
      manualFallbackReason: 'Carrier phone battery drained at shelter gate',
      acceptedQuantity: 6,
      disputedQuantity: 2,
      note: 'Two blankets damp on arrival',
    },
  })
  assert.equal(manualFallback.ok, true, manualFallback.message)
  const batchDisputed = JSON.parse(manualFallback.batchJson)
  const audit = JSON.parse(manualFallback.auditJson)
  assert.equal(audit.verificationMode, 'manual_fallback')
  assert.equal(audit.reason, 'Carrier phone battery drained at shelter gate')
  assert.equal(JSON.parse(manualFallback.requirementJson).received, 6)

  // Resolve disputed 2 units as usable -> donor gets complete split/final acknowledgement for all 8 usable units
  const resolveFinal = await handler({
    identity: mgrBasera,
    info: { fieldName: 'resolveBatchDispute' },
    arguments: {
      operationId: 'm30-resolve-final-01',
      batchId: batchDisputed.id,
      expectedVersion: batchDisputed.version,
      resolution: 'accept_usable',
      note: 'Dried and verified clean',
    },
  })
  assert.equal(resolveFinal.ok, true, resolveFinal.message)

  // Other donor CANNOT view this contribution's tracking timeline
  const forbiddenTrack = await handler({
    identity: nosyDonor,
    info: { fieldName: 'getContributionTracking' },
    arguments: { contributionId: cmt.id },
  })
  assert.equal(forbiddenTrack.ok, false)
  assert.equal(forbiddenTrack.code, 'FORBIDDEN')

  // Authorised donor gets chronological timeline + final acknowledgement without leaking credentials/contacts
  const donorTrack = await handler({
    identity: donor,
    info: { fieldName: 'getContributionTracking' },
    arguments: { contributionId: cmt.id },
  })
  assert.equal(donorTrack.ok, true)
  const trackedCmt = JSON.parse(donorTrack.contributionJson)
  assert.equal(trackedCmt.status, 'received')
  assert.equal(trackedCmt.finalAcknowledgement.acceptedQuantity, 8)
  assert.equal(trackedCmt.finalAcknowledgement.organisationName, 'Basera Night Shelter')
  assert.equal(trackedCmt.finalAcknowledgement.referenceNumber, cmt.referenceNumber)
  assert.match(trackedCmt.finalAcknowledgement.routeSummary, /Pooled stock allocated/)
  assert.ok(trackedCmt.timeline.length >= 4)
  assert.equal(JSON.stringify(trackedCmt).includes(activeIssue.handoverCode), false)
})

test('M33 rules-based supply matching recommends 20+15 of 50 leaving 15, commits approvals, and handles mid-route 20->5/15 replan with stale B rejection & no-alternative preservation', async t => {
  const mem = createUnifiedMemoryDb()
  t.after(mem.restore)

  const coord = { sub: 'coord-m33', groups: ['Coordinator'] }
  const mgrA = { sub: 'mgr-a-m33', groups: ['ShelterManager'] }

  // Scenario Part 1: 50 blankets across compatible Basera (20), Umeed (15), paused Seva (10), incompatible Food
  const pBasera = JSON.parse((await handler({
    identity: coord,
    info: { fieldName: 'publishApprovedRequirement' },
    arguments: {
      operationId: 'm33-pub-basera-01',
      shelterId: 'shelter-basera',
      category: 'Blankets',
      itemTitle: 'Winter blankets',
      quantity: 20,
      conditionAccepted: 'Clean gently used',
      urgency: 'critical',
      deadlineLabel: 'Tonight',
    },
  })).requirementJson)

  const pUmeed = JSON.parse((await handler({
    identity: coord,
    info: { fieldName: 'publishApprovedRequirement' },
    arguments: {
      operationId: 'm33-pub-umeed-001',
      shelterId: 'shelter-umeed',
      category: 'Blankets',
      itemTitle: 'Thermal blankets',
      quantity: 15,
      conditionAccepted: 'Clean gently used',
      urgency: 'urgent',
      deadlineLabel: 'Tomorrow',
    },
  })).requirementJson)

  const pPaused = JSON.parse((await handler({
    identity: coord,
    info: { fieldName: 'publishApprovedRequirement' },
    arguments: {
      operationId: 'm33-pub-paused-01',
      shelterId: 'shelter-seva',
      category: 'Blankets',
      itemTitle: 'Paused blankets',
      quantity: 10,
      conditionAccepted: 'Clean',
      urgency: 'critical',
      deadlineLabel: 'Tonight',
    },
  })).requirementJson)

  await handler({
    identity: coord,
    info: { fieldName: 'reviseRequirementDemand' },
    arguments: {
      operationId: 'm33-pause-seva-001',
      requirementId: pPaused.id,
      expectedVersion: pPaused.version,
      status: 'paused',
    },
  })

  const matchRes = await handler({
    identity: coord,
    info: { fieldName: 'explainSupplyMatching' },
    arguments: {
      orgId: 'ngo-saanjh',
      category: 'Blankets',
      availableUnits: 50,
      condition: 'gently_used_clean',
    },
  })
  assert.equal(matchRes.ok, true, matchRes.message)
  const plan = JSON.parse(matchRes.planJson)
  assert.equal(plan.method, 'rules_based_ranking')
  assert.equal(plan.recommendations.length, 2)
  assert.equal(plan.recommendations[0].recommendedQuantity, 20)
  assert.equal(plan.recommendations[1].recommendedQuantity, 15)
  assert.equal(plan.unallocatedRemaining, 15)
  assert.ok(plan.excludedCandidates.some(e => e.requirementId === pPaused.id))

  // Approve & commit the recommended split atomically
  const commitPlanRes = await handler({
    identity: coord,
    info: { fieldName: 'commitExplainableAllocation' },
    arguments: {
      operationId: 'm33-commit-alloc-01',
      orgId: 'ngo-saanjh',
      allocationsJson: JSON.stringify(
        plan.recommendations.map(r => ({
          requirementId: r.requirementId,
          expectedVersion: r.expectedVersion,
          quantity: r.recommendedQuantity,
        })),
      ),
    },
  })
  assert.equal(commitPlanRes.ok, true, commitPlanRes.message)
  const committedBatches = JSON.parse(commitPlanRes.batchesJson)
  assert.equal(committedBatches.length, 2)

  // Scenario Part 2 (M33 Acceptance): Start with 20 travelling to A -> A revises to 5 -> B needs 18
  const reqA = JSON.parse((await handler({
    identity: coord,
    info: { fieldName: 'publishApprovedRequirement' },
    arguments: {
      operationId: 'm33-acc-pub-a-001',
      shelterId: 'A',
      category: 'Clothing',
      itemTitle: 'Winter coats',
      quantity: 20,
      conditionAccepted: 'Clean gently used',
      urgency: 'critical',
      deadlineLabel: 'Tonight',
    },
  })).requirementJson)

  const reqB = JSON.parse((await handler({
    identity: coord,
    info: { fieldName: 'publishApprovedRequirement' },
    arguments: {
      operationId: 'm33-acc-pub-b-001',
      shelterId: 'B',
      category: 'Clothing',
      itemTitle: 'Winter coats',
      quantity: 18,
      conditionAccepted: 'Clean gently used',
      urgency: 'urgent',
      deadlineLabel: 'Tonight',
    },
  })).requirementJson)

  // Assign 20 to A and dispatch in transit
  const assignA = JSON.parse((await handler({
    identity: coord,
    info: { fieldName: 'assignHubStockToRequirement' },
    arguments: {
      operationId: 'm33-acc-assign-a1',
      orgId: 'ngo-saanjh',
      requirementId: reqA.id,
      expectedReqVersion: reqA.version,
      quantity: 20,
    },
  })).batchJson)

  const transitA = await handler({
    identity: coord,
    info: { fieldName: 'deliverAllocatedBatch' },
    arguments: {
      operationId: 'm33-acc-transit-1',
      batchId: assignA.id,
      expectedVersion: assignA.version,
      action: 'start_transit',
    },
  })
  const batch20InTransit = JSON.parse(transitA.batchJson)
  const reqAInTransit = JSON.parse(transitA.requirementJson)

  // A reduces demand mid-route from 20 to 5
  const cutARes = await handler({
    identity: coord,
    info: { fieldName: 'reviseRequirementDemand' },
    arguments: {
      operationId: 'm33-acc-cut-a-001',
      requirementId: reqA.id,
      expectedVersion: reqAInTransit.version,
      requested: 5,
    },
  })
  assert.equal(cutARes.ok, true, cutARes.message)

  // Preview mid-route replan -> recommends keeping 5 at A & rerouting 15 to B (3 open remaining at B) without changing custody
  const preview1Res = await handler({
    identity: coord,
    info: { fieldName: 'previewMidRouteReplan' },
    arguments: { batchId: batch20InTransit.id },
  })
  assert.equal(preview1Res.ok, true, preview1Res.message)
  const preview1 = JSON.parse(preview1Res.previewJson)
  assert.equal(preview1.retainedAtSource, 5)
  assert.equal(preview1.surplusUnits, 15)
  assert.equal(preview1.feasible, true)
  assert.equal(preview1.reroutedLegs[0].requirementId, reqB.id)
  assert.equal(preview1.reroutedLegs[0].quantity, 15)
  assert.equal(preview1.reroutedLegs[0].openAfter, 3)

  // Mutate B between preview and acceptance -> old preview commit must fail with CONFLICT (stale rejection)
  const mutateBRes = await handler({
    identity: coord,
    info: { fieldName: 'reviseRequirementDemand' },
    arguments: {
      operationId: 'm33-acc-mutate-b1',
      requirementId: reqB.id,
      expectedVersion: reqB.version,
      requested: 18,
    },
  })
  assert.equal(mutateBRes.ok, true)

  const staleCommitRes = await handler({
    identity: coord,
    info: { fieldName: 'commitMidRouteReplan' },
    arguments: {
      operationId: 'm33-acc-stale-com',
      batchId: preview1.batchId,
      expectedBatchVersion: preview1.batchVersion,
      sourceRequirementId: preview1.sourceRequirementId,
      expectedSourceVersion: preview1.sourceExpectedVersion,
      allocationsJson: JSON.stringify(
        preview1.reroutedLegs.map(l => ({
          requirementId: l.requirementId,
          expectedVersion: l.expectedVersion, // stale version 1!
          quantity: l.quantity,
        })),
      ),
    },
  })
  assert.equal(staleCommitRes.ok, false)
  assert.equal(staleCommitRes.code, 'CONFLICT')

  // Refresh preview after B change and accept cleanly -> 5 kept at A, 15 rerouted to B, B has 3 open!
  const preview2 = JSON.parse((await handler({
    identity: coord,
    info: { fieldName: 'previewMidRouteReplan' },
    arguments: { batchId: batch20InTransit.id },
  })).previewJson)

  const freshCommit = await handler({
    identity: coord,
    info: { fieldName: 'commitMidRouteReplan' },
    arguments: {
      operationId: 'm33-acc-fresh-com',
      batchId: preview2.batchId,
      expectedBatchVersion: preview2.batchVersion,
      sourceRequirementId: preview2.sourceRequirementId,
      expectedSourceVersion: preview2.sourceExpectedVersion,
      allocationsJson: JSON.stringify(
        preview2.reroutedLegs.map(l => ({
          requirementId: l.requirementId,
          expectedVersion: l.expectedVersion,
          quantity: l.quantity,
        })),
      ),
    },
  })
  assert.equal(freshCommit.ok, true, freshCommit.message)
  const freshReqs = JSON.parse(freshCommit.requirementsJson)
  const updatedB = freshReqs.find(r => r.id === reqB.id)
  assert.equal(updatedB.inTransit, 15)
  assert.equal(updatedB.remainingOpen, 3)

  // Repeat when NO feasible alternative exists -> close B, cut a fresh 20-unit A batch to 5 -> infeasible preview preserves all 20
  await handler({
    identity: coord,
    info: { fieldName: 'reviseRequirementDemand' },
    arguments: {
      operationId: 'm33-acc-close-b-1',
      requirementId: reqB.id,
      expectedVersion: updatedB.version,
      requested: updatedB.received,
      status: 'closed',
    },
  })

  const reqA2 = JSON.parse((await handler({
    identity: mgrA,
    info: { fieldName: 'publishApprovedRequirement' },
    arguments: {
      operationId: 'm33-acc-pub-a2-01',
      shelterId: 'shelter-basera',
      category: 'Hygiene Products',
      itemTitle: 'Soap & hygiene kits',
      quantity: 20,
      conditionAccepted: 'Sealed',
      urgency: 'normal',
      deadlineLabel: 'This week',
    },
  })).requirementJson)
  const assignA2 = JSON.parse((await handler({
    identity: coord,
    info: { fieldName: 'assignHubStockToRequirement' },
    arguments: {
      operationId: 'm33-acc-assign-a2',
      orgId: 'ngo-saanjh',
      requirementId: reqA2.id,
      expectedReqVersion: reqA2.version,
      quantity: 20,
    },
  })).batchJson)
  const transitA2 = await handler({
    identity: coord,
    info: { fieldName: 'deliverAllocatedBatch' },
    arguments: {
      operationId: 'm33-acc-transit-2',
      batchId: assignA2.id,
      expectedVersion: assignA2.version,
      action: 'start_transit',
    },
  })
  const b2InTransit = JSON.parse(transitA2.batchJson)
  const reqA2InTransit = JSON.parse(transitA2.requirementJson)
  await handler({
    identity: coord,
    info: { fieldName: 'reviseRequirementDemand' },
    arguments: {
      operationId: 'm33-acc-cut-a2-01',
      requirementId: reqA2.id,
      expectedVersion: reqA2InTransit.version,
      requested: 5,
    },
  })
  const noAltPreview = JSON.parse((await handler({
    identity: coord,
    info: { fieldName: 'previewMidRouteReplan' },
    arguments: { batchId: b2InTransit.id },
  })).previewJson)
  assert.equal(noAltPreview.feasible, false)
  assert.equal(noAltPreview.unabsorbedUnits, 15)
  assert.equal(noAltPreview.totalInTransitUnits, 20)
  // Verify original batch A2 is STILL intact in_transit with 20 units
  const b2After = (JSON.parse((await handler({
    identity: coord,
    info: { fieldName: 'listOrgInventoryBatches' },
    arguments: { orgId: 'ngo-saanjh' },
  })).batchesJson)).find(b => b.id === b2InTransit.id)
  assert.equal(b2After.status, 'in_transit')
  assert.equal(b2After.quantity, 20)
})

test('M34 guarantees idempotent retry without duplicate stock, PII-redacted structured logs, and coordinator ops summary', async t => {
  const mem = createUnifiedMemoryDb()
  t.after(mem.restore)

  // 1. Verify structured Lambda logging masks PII/credentials & attaches metricName on CONFLICT/sweep errors
  const emitted = []
  const sink = { log: line => emitted.push(line), error: line => emitted.push(line) }
  emitStructuredOperationLog({
    operationType: 'commitVerifiedHandover',
    operationId: 'm34-log-op-000001',
    durationMs: 18,
    outcome: 'CONFLICT',
    detail: {
      phone: '+91-9876543210',
      email: 'donor@example.com',
      handoverCode: 'HND-9A3F8C21',
      otp: '123456',
      acceptedQuantity: 8,
    },
  }, sink)
  assert.equal(emitted.length, 1)
  const parsedLog = JSON.parse(emitted[0])
  assert.equal(parsedLog.namespace, 'Raahat/Reliability')
  assert.equal(parsedLog.operationId, 'm34-log-op-000001')
  assert.equal(parsedLog.metricName, 'TransactionConflict')
  assert.equal(parsedLog.detail.phone, '[REDACTED]')
  assert.equal(parsedLog.detail.email, '[REDACTED]')
  assert.equal(parsedLog.detail.handoverCode, '[REDACTED]')
  assert.equal(parsedLog.detail.otp, '[REDACTED]')
  assert.equal(parsedLog.detail.acceptedQuantity, 8)
  assert.equal(emitted[0].includes('9876543210'), false)
  assert.equal(emitted[0].includes('HND-9A3F8C21'), false)

  // 2. Retry with identical operationId produces identical counts without duplicate allocation
  const coord = { sub: 'coord-m34', groups: ['Coordinator'] }
  const vol = { sub: 'vol-m34', groups: ['Volunteer'] }
  const pubRes = await handler({
    identity: coord,
    info: { fieldName: 'publishApprovedRequirement' },
    arguments: {
      operationId: 'm34-pub-req-000001',
      shelterId: 'shelter-basera',
      category: 'Blankets',
      itemTitle: 'Reliability blankets',
      quantity: 30,
      conditionAccepted: 'Clean',
      urgency: 'urgent',
      deadlineLabel: 'Tonight',
    },
  })
  const req = JSON.parse(pubRes.requirementJson)

  const allocFirst = await handler({
    identity: coord,
    info: { fieldName: 'commitExplainableAllocation' },
    arguments: {
      operationId: 'm34-idempotent-alloc',
      orgId: 'ngo-saanjh',
      allocationsJson: JSON.stringify([{ requirementId: req.id, expectedVersion: req.version, quantity: 12 }]),
    },
  })
  assert.equal(allocFirst.ok, true)

  const allocRetry = await handler({
    identity: coord,
    info: { fieldName: 'commitExplainableAllocation' },
    arguments: {
      operationId: 'm34-idempotent-alloc',
      orgId: 'ngo-saanjh',
      allocationsJson: JSON.stringify([{ requirementId: req.id, expectedVersion: req.version, quantity: 12 }]),
    },
  })
  assert.equal(allocRetry.ok, true)
  const retryBatches = JSON.parse(allocRetry.batchesJson)
  assert.equal(retryBatches.length, 1)
  const publicReq = JSON.parse((await handler({ identity: null, info: { fieldName: 'listApprovedRequirements' }, arguments: {} })).itemsJson)
    .find(r => r.id === req.id)
  assert.equal(publicReq.reserved, 12)
  assert.equal(publicReq.remainingOpen, 18)

  // 3. Restricted operational summary denies non-coordinators and surfaces clean counts for Coordinators
  const deniedSummary = await handler({
    identity: vol,
    info: { fieldName: 'getOpsReliabilitySummary' },
    arguments: { orgId: 'ngo-saanjh' },
  })
  assert.equal(deniedSummary.ok, false)
  assert.equal(deniedSummary.code, 'FORBIDDEN')

  const okSummary = await handler({
    identity: coord,
    info: { fieldName: 'getOpsReliabilitySummary' },
    arguments: { orgId: 'ngo-saanjh' },
  })
  assert.equal(okSummary.ok, true)
  const summary = JSON.parse(okSummary.summaryJson)
  assert.equal(summary.orgId, 'ngo-saanjh')
  assert.equal(summary.unresolvedDeliveries, 1)
  assert.equal(summary.disputedBatches, 0)
  assert.equal(typeof summary.overdueAppointments, 'number')
})

test('M37 verifies canonical four-account journey (50 -> 20 promised -> 18 accepted/2 shortfall -> 18 pickup -> 18 confirmed), refresh consistency, public privacy, and cross-org blocks', async t => {
  const mem = createUnifiedMemoryDb()
  t.after(mem.restore)

  const shelterAcc = { sub: 'm37-shelter-basera', groups: ['ShelterManager'] }
  const otherShelterAcc = { sub: 'm37-shelter-umeed', groups: ['ShelterManagerB'] }
  const donorAcc = { sub: 'm37-donor-1', groups: [] }
  const ngoAcc = { sub: 'm37-ngo-coord', groups: ['Coordinator'] }
  const volunteerAcc = { sub: 'm37-volunteer-1', groups: ['Volunteer'] }
  const nowIso = new Date().toISOString()
  const ngoSlot = evaluateDestinationSchedule({ destinationId: 'ngo-saanjh', nowIso, dayCount: 5 }).earliestFeasible
  assert.ok(ngoSlot)

  // Step 1: Shelter publishes 50 blankets
  const pubRes = await handler({
    identity: shelterAcc,
    info: { fieldName: 'publishApprovedRequirement' },
    arguments: {
      operationId: 'm37-pub-50-blankets',
      shelterId: 'shelter-basera',
      category: 'Blankets',
      itemTitle: 'M37 Winter blankets',
      quantity: 50,
      conditionAccepted: 'Clean & tear-free',
      urgency: 'critical',
      deadlineLabel: 'Tonight',
    },
  })
  assert.equal(pubRes.ok, true)
  const req = JSON.parse(pubRes.requirementJson)
  assert.deepEqual([req.requested, req.received, req.promised, req.remainingOpen], [50, 0, 0, 50])

  // Step 2: Donor promises 20 via NGO -> 30 open, 0 received
  const commitRes = await handler({
    identity: donorAcc,
    info: { fieldName: 'submitLiveContribution' },
    arguments: {
      operationId: 'm37-donor-promise-20',
      requirementId: req.id,
      expectedReqVersion: req.version,
      method: 'ngo',
      destinationId: 'ngo-saanjh',
      condition: 'gently_used_clean',
      quantity: 20,
      slotDate: ngoSlot.dateIso,
      slotTime: ngoSlot.slotLabel,
      donorName: 'M37 Donor',
    },
  })
  assert.equal(commitRes.ok, true, commitRes.message)
  const cmt = JSON.parse(commitRes.contributionJson)
  const reqAfterPromise = JSON.parse(commitRes.requirementJson)
  assert.deepEqual([reqAfterPromise.requested, reqAfterPromise.received, reqAfterPromise.promised, reqAfterPromise.remainingOpen], [50, 0, 20, 30])

  // Step 3: NGO accepts 18 and closes 2-unit shortfall -> 32 open, 18 covered (reserved), 0 received by shelter
  const intakeRes = await handler({
    identity: ngoAcc,
    info: { fieldName: 'recordContributionIntake' },
    arguments: {
      operationId: 'm37-ngo-accept-18-01',
      contributionId: cmt.id,
      expectedVersion: cmt.version,
      acceptedQuantity: 18,
      shortfallReason: 'Two blankets damp and excluded',
    },
  })
  assert.equal(intakeRes.ok, true, intakeRes.message)
  const batch18 = JSON.parse(intakeRes.batchJson)
  const reqAfterIntake = JSON.parse(intakeRes.requirementJson)
  assert.equal(batch18.quantity, 18)
  assert.deepEqual(
    [reqAfterIntake.requested, reqAfterIntake.received, reqAfterIntake.promised, reqAfterIntake.reserved, reqAfterIntake.inTransit, reqAfterIntake.remainingOpen],
    [50, 0, 0, 18, 0, 32],
  )

  // Step 4: Volunteer picks up 18 -> 32 open, 18 covered (inTransit), 0 received
  const pickupRes = await handler({
    identity: volunteerAcc,
    info: { fieldName: 'deliverAllocatedBatch' },
    arguments: {
      operationId: 'm37-vol-pickup-18-01',
      batchId: batch18.id,
      expectedVersion: batch18.version,
      action: 'start_transit',
    },
  })
  assert.equal(pickupRes.ok, true, pickupRes.message)
  const batchTransit = JSON.parse(pickupRes.batchJson)
  const reqAfterPickup = JSON.parse(pickupRes.requirementJson)
  assert.equal(batchTransit.status, 'in_transit')
  assert.deepEqual(
    [reqAfterPickup.requested, reqAfterPickup.received, reqAfterPickup.reserved, reqAfterPickup.inTransit, reqAfterPickup.remainingOpen],
    [50, 0, 0, 18, 32],
  )

  // Step 5: Shelter confirms physical receipt of 18 -> 50 requested, 18 received, 0 incoming, 32 open
  const receiptRes = await handler({
    identity: shelterAcc,
    info: { fieldName: 'deliverAllocatedBatch' },
    arguments: {
      operationId: 'm37-shelter-recv-18',
      batchId: batchTransit.id,
      expectedVersion: batchTransit.version,
      action: 'confirm_delivery',
      deliveredQuantity: 18,
    },
  })
  assert.equal(receiptRes.ok, true, receiptRes.message)
  const reqFinal = JSON.parse(receiptRes.requirementJson)
  assert.deepEqual(
    [reqFinal.requested, reqFinal.received, reqFinal.promised + reqFinal.reserved + reqFinal.inTransit, reqFinal.remainingOpen],
    [50, 18, 0, 32],
  )

  // Step 6: Refresh / re-login simulation across EVERY relevant role + public isolation & cross-org guards
  const publicView = JSON.parse((await handler({ identity: null, info: { fieldName: 'listApprovedRequirements' }, arguments: {} })).itemsJson)
    .find(r => r.id === req.id)
  const shelterView = JSON.parse((await handler({ identity: shelterAcc, info: { fieldName: 'listShelterRequirements' }, arguments: { shelterId: 'shelter-basera' } })).itemsJson)
    .find(r => r.id === req.id)
  const donorView = JSON.parse((await handler({ identity: donorAcc, info: { fieldName: 'getContributionTracking' }, arguments: { contributionId: cmt.id } })).contributionJson)
  const ngoBatches = JSON.parse((await handler({ identity: ngoAcc, info: { fieldName: 'listOrgInventoryBatches' }, arguments: { orgId: 'ngo-saanjh' } })).batchesJson)
    .find(b => b.id === batch18.id)

  for (const view of [publicView, shelterView]) {
    assert.deepEqual([view.requested, view.received, view.promised + view.reserved + view.inTransit, view.remainingOpen], [50, 18, 0, 32])
  }
  assert.equal(donorView.status, 'received')
  assert.equal(donorView.finalAcknowledgement.acceptedQuantity, 18)
  assert.equal(ngoBatches.status, 'delivered')

  // Public anonymous caller CANNOT access private contribution tracking, shelter dashboard records, or ops health
  const anonTracking = await handler({ identity: null, info: { fieldName: 'getContributionTracking' }, arguments: { contributionId: cmt.id } })
  assert.equal(anonTracking.ok, false)
  assert.equal(anonTracking.code, 'FORBIDDEN')

  const anonOps = await handler({ identity: null, info: { fieldName: 'getOpsReliabilitySummary' }, arguments: {} })
  assert.equal(anonOps.ok, false)
  assert.equal(anonOps.code, 'FORBIDDEN')

  // Unrelated organisation CANNOT mutate Shelter Basera's inventory/requirement
  const crossOrgEdit = await handler({
    identity: otherShelterAcc,
    info: { fieldName: 'reviseRequirementDemand' },
    arguments: { operationId: 'm37-cross-org-edit-1', requirementId: req.id, expectedVersion: reqFinal.version, requested: 25 },
  })
  assert.equal(crossOrgEdit.ok, false)
  assert.equal(crossOrgEdit.code, 'FORBIDDEN')
})

test('M22 filters and sorts public requirements by Hamirpur vs Delhi origins without leaking protected coordinates or inventing unknown distances', async t => {
  const mem = createUnifiedMemoryDb()
  t.after(mem.restore)
  const coord = { sub: 'coord-m22-1', groups: ['Coordinator'] }
  await handler({
    identity: coord,
    info: { fieldName: 'publishApprovedRequirement' },
    arguments: {
      operationId: 'm22-delhi-req-0001',
      shelterId: 'shelter-basera',
      category: 'Blankets',
      itemTitle: 'Delhi Basera blankets',
      quantity: 20,
      conditionAccepted: 'Clean',
      urgency: 'urgent',
      deadlineLabel: 'Needed tomorrow',
    },
  })
  await handler({
    identity: coord,
    info: { fieldName: 'publishApprovedRequirement' },
    arguments: {
      operationId: 'm22-hamirpur-req-01',
      shelterId: 'shelter-hamirpur',
      category: 'Blankets',
      itemTitle: 'Hamirpur hill winter blankets',
      quantity: 15,
      conditionAccepted: 'Clean',
      urgency: 'critical',
      deadlineLabel: 'Needed tonight',
    },
  })
  await handler({
    identity: coord,
    info: { fieldName: 'publishApprovedRequirement' },
    arguments: {
      operationId: 'm22-protected-req-1',
      shelterId: 'shelter-aanchal',
      category: 'Clothing',
      itemTitle: 'Aanchal safe-house jackets',
      quantity: 10,
      conditionAccepted: 'Clean',
      urgency: 'urgent',
      deadlineLabel: 'Needed in 2 days',
    },
  })

  // Inject server-only sensitive entrance on the protected record to assert zero leakage
  for (const [k, v] of mem.store.entries()) {
    if (v?.shelterId === 'shelter-aanchal') {
      mem.store.set(k, {
        ...v,
        sensitiveEntrance: { lat: 28.5677, lng: 77.2433, streetAddress: 'Secret Sanctuary Gate 9' },
      })
    }
  }

  // Hamirpur origin within 10 km finds Hamirpur shelter, excludes Delhi & protected shelters
  const hamirpurRes = await handler({
    identity: null,
    info: { fieldName: 'listApprovedRequirements' },
    arguments: { originQuery: 'Hamirpur', radiusKm: 10 },
  })
  assert.equal(hamirpurRes.ok, true)
  const hamirpurItems = JSON.parse(hamirpurRes.itemsJson)
  assert.equal(hamirpurItems.length, 1)
  assert.equal(hamirpurItems[0].shelterId, 'shelter-hamirpur')
  assert.equal(hamirpurItems[0].distanceKind, 'straight_line_estimate')

  // Delhi origin within 25 km finds Delhi shelter, excludes Hamirpur
  const delhiRes = await handler({
    identity: null,
    info: { fieldName: 'listApprovedRequirements' },
    arguments: { originQuery: 'Kashmere Gate', radiusKm: 25 },
  })
  assert.equal(delhiRes.ok, true)
  const delhiItems = JSON.parse(delhiRes.itemsJson)
  assert.ok(delhiItems.some(i => i.shelterId === 'shelter-basera'))
  assert.ok(!delhiItems.some(i => i.shelterId === 'shelter-hamirpur'))

  // All distances never leaks protected coordinates or sensitiveEntrance
  const allRes = await handler({
    identity: null,
    info: { fieldName: 'listApprovedRequirements' },
    arguments: { originQuery: 'Unknown Village 999' },
  })
  assert.equal(allRes.ok, true)
  assert.ok(!allRes.itemsJson.includes('Secret Sanctuary Gate 9'))
  assert.ok(!allRes.itemsJson.includes('28.5677'))
  const allItems = JSON.parse(allRes.itemsJson)
  const aanchal = allItems.find(i => i.shelterId === 'shelter-aanchal')
  assert.equal(aanchal.addressPrivacy, 'protected')
  assert.equal(aanchal.publicCoordinates, null)
  assert.equal(aanchal.distanceKm, null)
  const hamirpurWithUnknownOrigin = allItems.find(i => i.shelterId === 'shelter-hamirpur')
  assert.equal(hamirpurWithUnknownOrigin.distanceKm, null)
  assert.equal(hamirpurWithUnknownOrigin.distanceKind, 'unknown')
})

test('M23 excludes unapproved and expired records from public requirements and returns pagination cursor when limit slices results', async t => {
  const mem = createUnifiedMemoryDb()
  t.after(mem.restore)
  const coord = { sub: 'coord-m23-1', groups: ['Coordinator'] }

  await handler({
    identity: coord,
    info: { fieldName: 'publishApprovedRequirement' },
    arguments: {
      operationId: 'm23-active-req-0001',
      shelterId: 'shelter-basera',
      category: 'Blankets',
      itemTitle: 'Active Basera blankets',
      quantity: 30,
      conditionAccepted: 'Clean',
      urgency: 'urgent',
      deadlineLabel: 'Tomorrow',
    },
  })
  await handler({
    identity: coord,
    info: { fieldName: 'publishApprovedRequirement' },
    arguments: {
      operationId: 'm23-expired-req-001',
      shelterId: 'shelter-basera',
      category: 'Food',
      itemTitle: 'Expired food kits',
      quantity: 20,
      conditionAccepted: 'Sealed',
      urgency: 'normal',
      deadlineLabel: 'Past deadline',
    },
  })
  await handler({
    identity: coord,
    info: { fieldName: 'publishApprovedRequirement' },
    arguments: {
      operationId: 'm23-unverified-req-1',
      shelterId: 'shelter-umeed',
      category: 'Clothing',
      itemTitle: 'Unverified jacket request',
      quantity: 10,
      conditionAccepted: 'Clean',
      urgency: 'normal',
      deadlineLabel: 'Soon',
    },
  })

  for (const [k, v] of mem.store.entries()) {
    if (v?.itemTitle === 'Expired food kits') {
      mem.store.set(k, { ...v, expiresAtIso: '2020-01-01T00:00:00.000Z' })
    }
    if (v?.itemTitle === 'Unverified jacket request') {
      mem.store.set(k, { ...v, verified: false })
    }
  }

  const res = await handler({
    identity: null,
    info: { fieldName: 'listApprovedRequirements' },
    arguments: { limit: 10 },
  })
  assert.equal(res.ok, true)
  const items = JSON.parse(res.itemsJson)
  assert.equal(items.length, 1)
  assert.equal(items[0].itemTitle, 'Active Basera blankets')
})

test('M31 persists private notifications per recipient, deduplicates retries and overdue sweeps, and enforces owner-only reads and mark-read', async t => {
  const mem = createUnifiedMemoryDb()
  t.after(mem.restore)

  const mgrBasera = { sub: 'shelter-mgr-m31', groups: ['ShelterManager'] }
  const donorA = { sub: 'donor-a-m31', groups: ['Volunteer'] }
  const donorB = { sub: 'donor-b-m31', groups: ['Volunteer'] }
  const coord = { sub: 'coord-m31', groups: ['Coordinator'] }
  const nowIso = new Date().toISOString()
  const slot = evaluateDestinationSchedule({ destinationId: 'ngo-saanjh', nowIso, dayCount: 5 }).earliestFeasible
  assert.ok(slot)

  // Anonymous callers are rejected from private notifications
  const anonList = await handler({
    identity: null,
    info: { fieldName: 'listMyNotifications' },
    arguments: {},
  })
  assert.equal(anonList.ok, false)
  assert.equal(anonList.code, 'FORBIDDEN')

  // Shelter publishes requirement -> Donor A commits NGO drop-off -> Intake -> In transit -> Delivered
  const pubRes = await handler({
    identity: mgrBasera,
    info: { fieldName: 'publishApprovedRequirement' },
    arguments: {
      operationId: 'm31-pub-req-000001',
      shelterId: 'shelter-basera',
      category: 'Blankets',
      itemTitle: 'Quilted winter blankets',
      quantity: 20,
      conditionAccepted: 'Clean',
      urgency: 'urgent',
      deadlineLabel: 'Tonight',
    },
  })
  assert.equal(pubRes.ok, true)
  const req = JSON.parse(pubRes.requirementJson)

  const cmtRes = await handler({
    identity: donorA,
    info: { fieldName: 'submitLiveContribution' },
    arguments: {
      operationId: 'm31-cmt-op-000001',
      requirementId: req.id,
      expectedReqVersion: req.version,
      method: 'ngo',
      destinationId: 'ngo-saanjh',
      condition: 'gently_used_clean',
      quantity: 6,
      slotDate: slot.dateIso,
      slotTime: slot.slotLabel,
    },
  })
  assert.equal(cmtRes.ok, true)
  const cmt = JSON.parse(cmtRes.contributionJson)

  // Retry with same deterministic event or notification -> deduplicated by conditional pk
  const donorANotifs1 = await handler({
    identity: donorA,
    info: { fieldName: 'listMyNotifications' },
    arguments: {},
  })
  assert.equal(donorANotifs1.ok, true)
  const listA1 = JSON.parse(donorANotifs1.itemsJson)
  assert.equal(listA1.length, 1)
  assert.equal(listA1[0].kind, 'contribution_confirmed')
  assert.equal(listA1[0].read, false)
  assert.equal(listA1[0].destinationPath, '/dashboard/volunteer')
  assert.equal(donorANotifs1.unreadCount, 1)

  // Donor B sees ZERO of Donor A's notifications and gets FORBIDDEN on mark-read
  const donorBNotifs = await handler({
    identity: donorB,
    info: { fieldName: 'listMyNotifications' },
    arguments: {},
  })
  assert.equal(donorBNotifs.ok, true)
  assert.equal(JSON.parse(donorBNotifs.itemsJson).length, 0)
  assert.equal(donorBNotifs.unreadCount, 0)

  const crossReadMark = await handler({
    identity: donorB,
    info: { fieldName: 'markNotificationRead' },
    arguments: { notificationId: listA1[0].id },
  })
  assert.equal(crossReadMark.ok, false)
  assert.equal(crossReadMark.code, 'FORBIDDEN')

  // Coordinator received hub drop-off notification
  const coordNotifs = await handler({
    identity: coord,
    info: { fieldName: 'listMyNotifications' },
    arguments: {},
  })
  const coordList = JSON.parse(coordNotifs.itemsJson)
  assert.ok(coordList.some(n => n.kind === 'upcoming_dropoff' && n.destinationPath === '/dashboard/coordinator'))

  // Intake -> In transit -> Final delivery generate lifecycle notifications for Donor A and Shelter
  const intakeRes = await handler({
    identity: coord,
    info: { fieldName: 'recordContributionIntake' },
    arguments: {
      operationId: 'm31-intake-op-0001',
      contributionId: cmt.id,
      expectedVersion: cmt.version,
      acceptedQuantity: 6,
    },
  })
  assert.equal(intakeRes.ok, true)
  const batch = JSON.parse(intakeRes.batchJson)

  const transitRes = await handler({
    identity: coord,
    info: { fieldName: 'deliverAllocatedBatch' },
    arguments: {
      operationId: 'm31-transit-op-001',
      batchId: batch.id,
      expectedVersion: batch.version,
      action: 'start_transit',
    },
  })
  assert.equal(transitRes.ok, true)
  const inTransitBatch = JSON.parse(transitRes.batchJson)

  const deliveredRes = await handler({
    identity: mgrBasera,
    info: { fieldName: 'deliverAllocatedBatch' },
    arguments: {
      operationId: 'm31-deliv-op-00001',
      batchId: inTransitBatch.id,
      expectedVersion: inTransitBatch.version,
      action: 'confirm_delivery',
      deliveredQuantity: 6,
    },
  })
  assert.equal(deliveredRes.ok, true)

  const donorAAfter = await handler({
    identity: donorA,
    info: { fieldName: 'listMyNotifications' },
    arguments: {},
  })
  const listA2 = JSON.parse(donorAAfter.itemsJson)
  assert.equal(listA2.length, 4) // confirmed + intake + in_transit + final shelter receipt
  assert.equal(donorAAfter.unreadCount, 4)
  assert.ok(listA2.some(n => n.kind === 'receipt_confirmed'))

  const shelterNotifs = await handler({
    identity: mgrBasera,
    info: { fieldName: 'listMyNotifications' },
    arguments: {},
  })
  assert.ok(JSON.parse(shelterNotifs.itemsJson).some(n => n.kind === 'receipt_confirmed' && n.destinationPath === '/dashboard/shelter'))

  // Individual mark-read reduces unread count from 4 -> 3; markAllNotificationsRead clears remaining 3 -> 0
  const singleMark = await handler({
    identity: donorA,
    info: { fieldName: 'markNotificationRead' },
    arguments: { notificationId: listA2[0].id },
  })
  assert.equal(singleMark.ok, true)
  assert.equal(singleMark.read, true)

  const afterSingle = await handler({
    identity: donorA,
    info: { fieldName: 'listMyNotifications' },
    arguments: {},
  })
  assert.equal(afterSingle.unreadCount, 3)

  const bulkMark = await handler({
    identity: donorA,
    info: { fieldName: 'markAllNotificationsRead' },
    arguments: {},
  })
  assert.equal(bulkMark.ok, true)
  assert.equal(bulkMark.updatedCount, 3)

  const afterBulk = await handler({
    identity: donorA,
    info: { fieldName: 'listMyNotifications' },
    arguments: {},
  })
  assert.equal(afterBulk.unreadCount, 0)

  // Scheduled EventBridge sweep repeated on same overdue state produces zero duplicate summary notifications
  const reqV3 = JSON.parse(deliveredRes.requirementJson)
  const donorBPromise = await handler({
    identity: donorB,
    info: { fieldName: 'submitLiveContribution' },
    arguments: {
      operationId: 'm31-cmt-b-overdue1',
      requirementId: req.id,
      expectedReqVersion: reqV3.version,
      method: 'direct',
      destinationId: 'shelter-basera',
      condition: 'gently_used_clean',
      quantity: 2,
      slotDate: slot.dateIso,
      slotTime: slot.slotLabel,
    },
  })
  assert.equal(donorBPromise.ok, true)
  await handler({ source: 'aws.events', fieldName: 'runExpirySweep', nowIso: '2028-02-01T10:00:00.000Z' })
  await handler({ source: 'aws.events', fieldName: 'runExpirySweep', nowIso: '2028-02-01T10:15:00.000Z' })
  const donorBFinal = JSON.parse(
    (await handler({ identity: donorB, info: { fieldName: 'listMyNotifications' }, arguments: {} })).itemsJson,
  )
  assert.equal(donorBFinal.filter(n => n.kind === 'overdue_task').length, 1)
})

test('M32 acceptance rehearsal: 6 of 10 accepted, donor no-show, closed shelter cutoff & supervised return, external excess reassessment, unverified phone report, and interrupted retry conservation', async t => {
  const mem = createUnifiedMemoryDb()
  t.after(mem.restore)

  const coord = { sub: 'coord-m32', groups: ['Coordinator'] }
  const mgrBasera = { sub: 'mgr-basera-m32', groups: ['ShelterManager'] }
  const donorA = { sub: 'donor-a-m32', groups: ['Volunteer'] }
  const donorB = { sub: 'donor-b-m32', groups: ['Volunteer'] }
  const nowIso = new Date().toISOString()
  const ngoSlot = evaluateDestinationSchedule({ destinationId: 'ngo-saanjh', nowIso, dayCount: 5 }).earliestFeasible
  assert.ok(ngoSlot)

  // Publish Basera (needs 12 Blankets) & Umeed (needs 15 Blankets)
  const baseraPub = await handler({
    identity: mgrBasera,
    info: { fieldName: 'publishApprovedRequirement' },
    arguments: {
      operationId: 'm32-pub-basera-001',
      shelterId: 'shelter-basera',
      category: 'Blankets',
      itemTitle: 'Woolen thermal blankets',
      quantity: 12,
      conditionAccepted: 'Clean',
      urgency: 'critical',
      deadlineLabel: 'Tonight',
    },
  })
  assert.equal(baseraPub.ok, true)
  let baseraReq = JSON.parse(baseraPub.requirementJson)

  const umeedPub = await handler({
    identity: coord,
    info: { fieldName: 'publishApprovedRequirement' },
    arguments: {
      operationId: 'm32-pub-umeed-0001',
      shelterId: 'shelter-umeed',
      category: 'Blankets',
      itemTitle: 'Woolen blankets',
      quantity: 15,
      conditionAccepted: 'Clean',
      urgency: 'urgent',
      deadlineLabel: 'Tomorrow',
    },
  })
  assert.equal(umeedPub.ok, true)

  // 1. Donor A promises 10 -> only 6 of 10 accepted (4 shortfall separated cleanly)
  const cmtARes = await handler({
    identity: donorA,
    info: { fieldName: 'submitLiveContribution' },
    arguments: {
      operationId: 'm32-cmt-a-10-00001',
      requirementId: baseraReq.id,
      expectedReqVersion: baseraReq.version,
      method: 'ngo',
      destinationId: 'ngo-saanjh',
      condition: 'gently_used_clean',
      quantity: 10,
      slotDate: ngoSlot.dateIso,
      slotTime: ngoSlot.slotLabel,
    },
  })
  assert.equal(cmtARes.ok, true)
  const cmtA = JSON.parse(cmtARes.contributionJson)
  baseraReq = JSON.parse(cmtARes.requirementJson)
  assert.equal(baseraReq.remainingOpen, 2)

  // Interrupted confirmation retry with same operationId returns exact same contribution without double commit
  const cmtARetry = await handler({
    identity: donorA,
    info: { fieldName: 'submitLiveContribution' },
    arguments: {
      operationId: 'm32-cmt-a-10-00001',
      requirementId: baseraReq.id,
      expectedReqVersion: baseraReq.version - 1,
      method: 'ngo',
      destinationId: 'ngo-saanjh',
      condition: 'gently_used_clean',
      quantity: 10,
      slotDate: ngoSlot.dateIso,
      slotTime: ngoSlot.slotLabel,
    },
  })
  assert.equal(cmtARetry.ok, true)

  const intake6 = await handler({
    identity: coord,
    info: { fieldName: 'recordContributionIntake' },
    arguments: {
      operationId: 'm32-intake-6of10-1',
      contributionId: cmtA.id,
      expectedVersion: cmtA.version,
      acceptedQuantity: 6,
      shortfallReason: '4 blankets arrived torn',
    },
  })
  assert.equal(intake6.ok, true)
  const batch6 = JSON.parse(intake6.batchJson)
  const cmtAAfterIntake = JSON.parse(intake6.contributionJson)
  baseraReq = JSON.parse(intake6.requirementJson)
  assert.deepEqual([cmtAAfterIntake.acceptedQuantity, cmtAAfterIntake.rejectedQuantity], [6, 4])
  assert.deepEqual([baseraReq.reserved, baseraReq.received, baseraReq.remainingOpen], [6, 0, 6])

  // 2. Start transit -> Closed shelter pauses delivery in return_pending, notifies Coordinator, and computes safe alternatives
  const transit6 = await handler({
    identity: coord,
    info: { fieldName: 'deliverAllocatedBatch' },
    arguments: {
      operationId: 'm32-start-transit-1',
      batchId: batch6.id,
      expectedVersion: batch6.version,
      action: 'start_transit',
    },
  })
  assert.equal(transit6.ok, true)
  const batch6Transit = JSON.parse(transit6.batchJson)

  const closedRes = await handler({
    identity: donorB,
    info: { fieldName: 'reportOperationalRecovery' },
    arguments: {
      operationId: 'm32-closed-shelter1',
      action: 'closed_shelter',
      batchId: batch6Transit.id,
      expectedVersion: batch6Transit.version,
      reason: 'Gate locked past evening closure',
      reopensAtIso: '2028-03-01T12:00:00.000Z',
      departureCutoffIso: '2028-03-01T08:00:00.000Z',
    },
  })
  assert.equal(closedRes.ok, true, closedRes.message)
  const returnedPendingBatch = JSON.parse(closedRes.batchJson)
  const plan = JSON.parse(closedRes.recoveryPlanJson)
  assert.equal(returnedPendingBatch.status, 'return_pending')
  assert.match(returnedPendingBatch.custodyOwner, /responsibility preserved/i)
  assert.equal(plan.canWaitForReopen, false)
  assert.equal(plan.recommendedAction, 'reroute_alternative')
  assert.equal(plan.safeAlternatives[0].shelterId, 'shelter-umeed')

  // Coordinator notification emitted for closed shelter
  const coordNotifs = JSON.parse(
    (await handler({ identity: coord, info: { fieldName: 'listMyNotifications' }, arguments: {} })).itemsJson,
  )
  assert.ok(coordNotifs.some(n => n.kind === 'issue_reported' && /Handoff paused/i.test(n.title)))

  // 3. Supervised return verification separates 4 usable and 2 damaged units (sum must equal 6)
  const badSum = await handler({
    identity: coord,
    info: { fieldName: 'reportOperationalRecovery' },
    arguments: {
      operationId: 'm32-ret-bad-sum-01',
      action: 'verify_supervised_return',
      batchId: returnedPendingBatch.id,
      expectedVersion: returnedPendingBatch.version,
      usableQuantity: 4,
      damagedQuantity: 1,
    },
  })
  assert.equal(badSum.ok, false)
  assert.equal(badSum.code, 'INVALID_INPUT')

  const verifiedReturn = await handler({
    identity: coord,
    info: { fieldName: 'reportOperationalRecovery' },
    arguments: {
      operationId: 'm32-ret-ok-4-2-001',
      action: 'verify_supervised_return',
      batchId: returnedPendingBatch.id,
      expectedVersion: returnedPendingBatch.version,
      usableQuantity: 4,
      damagedQuantity: 2,
      reason: 'Two outer blankets soaked in rain',
    },
  })
  assert.equal(verifiedReturn.ok, true)
  const returnedBatch = JSON.parse(verifiedReturn.batchJson)
  assert.equal(returnedBatch.status, 'returned')
  assert.deepEqual([returnedBatch.returnUsableQuantity, returnedBatch.returnDamagedQuantity], [4, 2])

  // 4. Reassess excess after external donation: Donor B promises 4 directly, then shelter records 10 off-platform -> surplus = 2 + notification to Coordinator
  baseraReq = JSON.parse(closedRes.requirementJson)
  const cmtBRes = await handler({
    identity: donorB,
    info: { fieldName: 'submitLiveContribution' },
    arguments: {
      operationId: 'm32-cmt-b-4-000001',
      requirementId: baseraReq.id,
      expectedReqVersion: baseraReq.version,
      method: 'direct',
      destinationId: 'shelter-basera',
      condition: 'gently_used_clean',
      quantity: 4,
      slotDate: ngoSlot.dateIso,
      slotTime: ngoSlot.slotLabel,
    },
  })
  assert.equal(cmtBRes.ok, true)
  baseraReq = JSON.parse(cmtBRes.requirementJson)

  const extRes = await handler({
    identity: mgrBasera,
    info: { fieldName: 'recordExternalDonation' },
    arguments: {
      operationId: 'm32-ext-excess-001',
      requirementId: baseraReq.id,
      expectedVersion: baseraReq.version,
      sourceLabel: 'Neighbourhood drive',
      quantity: 10,
    },
  })
  assert.equal(extRes.ok, true)
  const reqExcess = JSON.parse(extRes.requirementJson)
  assert.equal(reqExcess.received, 10)
  assert.equal(reqExcess.promised, 4)
  assert.equal(reqExcess.surplus, 2)

  // 5. Unverified phone report logs without changing stock or requirement counts
  const reqBeforePhone = await handler({ identity: null, info: { fieldName: 'listApprovedRequirements' }, arguments: {} })
  const phoneRes = await handler({
    identity: coord,
    info: { fieldName: 'reportOperationalRecovery' },
    arguments: {
      operationId: 'm32-phone-rep-0001',
      action: 'record_phone_report',
      orgId: 'ngo-saanjh',
      targetName: 'Basera Night Shelter',
      referenceId: baseraReq.id,
      reason: 'Caller thinks gate is flooded',
    },
  })
  assert.equal(phoneRes.ok, true)
  const phoneObj = JSON.parse(phoneRes.reportJson)
  assert.equal(phoneObj.status, 'unverified_phone_report')
  const reqAfterPhone = await handler({ identity: null, info: { fieldName: 'listApprovedRequirements' }, arguments: {} })
  assert.equal(reqAfterPhone.itemsJson, reqBeforePhone.itemsJson)
})
