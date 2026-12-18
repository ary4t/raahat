# AWS sandbox and dispatch API

Raahat coordinates relief batch pickups, mid-route demand splits, returns, and shelter receipts through an authoritative AWS AppSync + Lambda + DynamoDB ledger.

## Local verification

Use Node.js **22.18** or newer from the repository root:

```sh
npm ci
npm test       # 8 workflow + 26 backend (in-memory DynamoDB mock) + 5 web invariant tests
npm run typecheck
npm run build
```

The backend suite exercises the Lambda handler (`apps/backend/amplify/data/handler.ts`) and state engine (`apps/backend/src/dispatch-ledger.ts`) against an in-memory transactional DynamoDB substitute—covering competing volunteer claims, demand shrink releases (`CLAIM_RELEASED`), idempotent retries with `operationId`, partial split returns (`verifyReturn`), multi-lot / multi-shift carry-forward, blanket-only pilot boundaries, non-mutating handoff codes (`inspectHandoffCode`), 2-stop combined claims, dock leases, and reopen cutoff evaluation.

## Deploy sandbox

Use an AWS CLI profile in your target region (e.g. `ap-southeast-2`) and deploy once from the repository root:

```sh
npm run sandbox -- --profile raahat-dev --once
```

This provisions the Amplify Gen 2 stack (`Cognito`, `AppSync`, `Lambda`, and `DynamoDB RunLedger` with Point-in-Time Recovery + TTL cleanup via `expiresAt`) and writes client outputs to gitignored `apps/web/amplify_outputs.json`.

Assign Cognito test users to the following groups:

| Group | Permissions |
| --- | --- |
| `Coordinator` | Register lots, verify physical returns, invite/revoke members, enable blanket-only pilot, close shifts, open carry-forward shifts |
| `ShelterManager` | Open/revise requests and confirm receipts at Shelter A; set accepting window / closure status |
| `ShelterManagerB` | Open/revise requests and confirm receipts at Shelter B; set accepting window / closure status |
| `Volunteer` | Claim matching routes, preview/accept splits or 2-stop plans, confirm pickups, request relays, report failed handoffs, acquire 10m dock leases |

## API operations & multi-shift scoping

- **`getPublicDiscovery`** (`identityPool` guest + authenticated): Read-only directory of approved open shelter requests (strictly excludes volunteer names, credentials, gate notes, entrance pins, and handoff codes).
- **`getRun(orgId, shiftId, eventOffset, eventLimit)`**: Authoritative caller view with paginated events, per-item accounting (`itemTotals`), exception queue (`cutoff` metadata), and dock slot leases.
- **`previewSplit`** & **`previewCombinedPlan`**: Read-only volunteer previews that mutate zero ledger state.
- **`inspectHandoffCode(code, shelterId)`**: Non-mutating lookup returning expected destination & unit count while rejecting `INVALID_PARENT_CODE`, `DUPLICATE_HANDOFF`, `EXPIRED_CODE`, and `WRONG_SHELTER`.
- **`exportShift`** & **`restoreShift`**: Generates CSV/JSON/summary and privacy-redacted reports; verifies restored backups reconcile to identical counts.
- **`runCommand`**: Executes version-locked atomic mutations via DynamoDB `TransactWriteCommand` storing compact 30-day TTL operation receipts keyed by `(operationId, caller.sub)`.

## Preview and accept a split

1. Register `20` blankets at `BR-001` (`Coordinator`), request `20` at Shelter A (`ShelterManager`) and `18` at Shelter B (`ShelterManagerB`).
2. Claim and confirm pickup (`Volunteer`) so all 20 blankets are `in transit` to A.
3. Revise Shelter A (`ShelterManager`) down to `5` -> `surplusInTransit = 15`.
4. Query `previewSplit(bundleId: "BR-001", shelterId: "A")` -> returns `5` for A and `15` for B (`plan` reserves zero stock).
5. Call `runCommand(action: "acceptSplit", version, bundleId: "BR-001", shelterId: "A", destinationShelterId: "B")` -> atomically creates `BR-001-A` (`5`) and `BR-001-B` (`15`), both verified on a refreshed second browser session.
6. If B revises down before step 5 commits, `acceptSplit` returns `CONFLICT` and retains all 20 blankets safely in the volunteer's custody. If B's gate closes after A receives `5`, report failed handoff on `BR-001-B`, inspect usable vs. damaged units (`verifyReturn`), and evaluate reopening windows via `updateShelterStatus(acceptingUntil)`.
