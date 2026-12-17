# Raahat backend

Raahat coordinates blanket pickups and shelter receipts. This repository contains the dispatch rules, the AWS Amplify backend and backend tests.

## Local verification

Use Node.js 22.18 or newer. Run these commands from the repository root.

```sh
npm ci
npm test
npm run typecheck
```

The tests cover stock transitions and exercise the dispatch Lambda handler against an in-memory DynamoDB substitute. They check simultaneous claims for one bundle, two bundles competing for one request, replay after a lost response, shelter permissions and compatibility with the original single-bundle records.

## Sandbox

Use an AWS development profile in the intended account and region. This command provisions resources and writes the client configuration to the ignored `amplify_outputs.json` file.

```sh
npx ampx sandbox --profile raahat-dev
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
