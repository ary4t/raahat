# AWS sandbox and dispatch API

Raahat coordinates blanket pickups and shelter receipts. This workspace contains the AWS Amplify backend, dispatch rules and backend tests.

## Local verification

Use Node.js 22.18 or newer. Run these commands from the Raahat repository root.

```sh
npm ci
npm test
npm run typecheck
```

The tests cover stock transitions and exercise the dispatch Lambda handler against an in-memory DynamoDB substitute. They check simultaneous claims for one bundle, two bundles competing for one request, replay after a lost response, shelter permissions and compatibility with the original single-bundle records.

## Sandbox

Use an AWS development profile in the intended account and region. Run this command from the repository root. It provisions resources and writes the client configuration to the ignored `apps/web/amplify_outputs.json` file.

```sh
npm run sandbox -- --profile raahat-dev
```

Invite demo accounts into the sandbox Cognito pool and assign the intended groups.

| Group | Demo permissions |
| --- | --- |
| `Coordinator` | Register checked stock at either fixture point |
| `ShelterManager` | Open requests and confirm receipts at Shelter A |
| `ShelterManagerB` | Open requests and confirm receipts at Shelter B |
| `Volunteer` | Claim a bundle, then release or collect their own reservation |

Use the `getRun` query to read the caller's view of the ledger. The `runCommand` mutation takes an action, the observed ledger version, a unique operation ID, a bundle ID and a shelter ID. Reuse the same operation ID and inputs when retrying an uncertain request.

The fixture has two 20-blanket bundles and two shelters. To validate the capacity rule on AWS, open one request for 20 blankets and submit two simultaneous claims using different bundle IDs and the same shelter ID. One claim should succeed. A fresh read should show 20 incoming for the request and one claim event. Repeat with both volunteers targeting the same bundle to validate reservation ownership.

The ledger stores both points together and caps the demo history at 100 events. The live AWS walkthrough remains to be verified.

## Revise a shelter request

Call `runCommand` with `action: "reviseRequest"`, the shelter ID, the latest ledger version, a new operation ID and the nonnegative integer `requestedTotal`. Only the assigned shelter manager can change the request. Send the total requested quantity, including any confirmed receipts.

To verify the first M3 scenario, register 20 blankets, open Shelter A's request, claim the bundle and confirm pickup. Revise the request to 5 and read the updated route. Expect 20 blankets in transit, 20 incoming, zero received, 15 overcommitted and 15 marked as surplus in transit. A receipt for the full bundle is blocked pending a revised plan.

If a revision leaves too little demand for an uncollected whole bundle, the same transaction releases the reservation. The dispatch ledger accounts for collected bundles first. It preserves earlier reservations when their whole quantities still fit.

## Preview and accept a split

1. Set Shelter B's request total to 18. Have the assigned volunteer collect the original 20-blanket bundle for Shelter A, then revise A's request to 5.
2. With the assigned volunteer's session, query `previewSplit(bundleId: "BR-001", shelterId: "A")`. Request the `plan` field with `version`, `bundleId`, `sourceShelterId`, `sourceQuantity`, `destinationShelterId` and `destinationQuantity`. The plan should show 5 for A and 15 for B. B still needs 18 after the preview because previewing leaves the ledger unchanged.
3. Call `runCommand` with `action: "acceptSplit"`, a new operation ID, the preview's `version` and `bundleId`, `shelterId` set to `sourceShelterId`, and its `destinationShelterId`. The handler recomputes quantities and commits against that version. Both delivery bundles remain in the volunteer's custody. The original bundle stays in the audit record and the two delivery bundles account for its stock.
4. Read each route's `deliveryBundleId`. With each assigned shelter manager's session, reuse `runCommand` with `action: "receive"` and that delivery bundle ID as `bundleId`. For the example, A receives `BR-001-A` and B receives `BR-001-B`. Refresh the ledger version between receipts. Expect A to show 5 received and B to show 15 received and 3 still needed.

To test a stale plan, revise B from 18 to 12 after previewing and then submit the original acceptance. Expect `CONFLICT`. A fresh preview returns `NO_MATCH` because no alternate shelter fits the full surplus. All 20 blankets remain in the volunteer's custody for coordinator review. A split requires a positive quantity at each shelter.
