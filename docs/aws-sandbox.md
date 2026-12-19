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

## Environments, region, secrets & permissions (M34)

- **Primary AWS Region:** `ap-southeast-2` (configured in `apps/web/amplify_outputs.json`).
- **Environments:**
  - *Development / Sandbox:* `npm run sandbox -- --profile raahat-dev --once` (or `npx ampx sandbox --profile <profile>`). Outputs generated `apps/web/amplify_outputs.json` (strictly `.gitignore`d; never commit credentials).
  - *Demo:* Single shared sandbox / branch stack shared across contributors by downloading the team's `amplify_outputs.json` without creating duplicate stacks.
  - *Production (gated):* Requires Amplify Gen 2 branch deployment with least-privilege IAM roles, CloudWatch alarm targets approved by the repo owner, and zero hardcoded secrets in source.
- **S3 Storage (`apps/backend/amplify/storage/resource.ts`):** Verification documents are stored under private per-identity prefixes (`verification-docs/<identityId>/...`); guest/anonymous identities have no access to private documents.

## DynamoDB single-table access patterns, capacity & partitioning

- **Billing & Backups:** `BillingMode.PAY_PER_REQUEST`, Point-in-Time Recovery (PITR) enabled (`pointInTimeRecoveryEnabled: true`), and 30-day automatic TTL purge via `expiresAt` for idempotency receipts (`OP#*`).
- **Primary Key (`pk`) & Single GSI (`gsi1pk`, `gsi1sk`):**
  - `RUN#<org>#<shift>` — shift dispatch ledger
  - `REQ#<id>` / `gsi1pk = REQ_PUBLIC#APPROVED` — shelter supply requirements (indexed by urgency + timestamp)
  - `ORGAPP#<sub>` / `gsi1pk = ORGAPP#QUEUE` — organisation verification applications
  - `CMT#<id>` / `gsi1pk = CMT#DEST#<destId>` & `USER#<sub>#CMT` — donor promises & timelines
  - `LOT#<id>` / `gsi1pk = LOT#ORG#<orgId>` — NGO hub inventory & split child batches
  - `SLOT#<dest>#<date>#<slot>` / `gsi1pk = SLOT#DEST#<dest>` — atomic capacity slot counters
  - `EXP#<cmtPk>` / `gsi1pk = EXP#PENDING`, `gsi1sk = <deadlineIso>#<pk>` — 15-minute EventBridge expiry sweep queue
  - `HTOK#<code>` & `HAUDIT#<id>` — single-use handover tokens and manual-fallback audits
  - `EXT#<id>` / `gsi1pk = EXT#SHELTER#<shelterId>` — off-platform shelter receipt logs
- **Capacity, Hot Keys & Partitioning Thresholds:**
  - *Hackathon demo capacity:* <10 req/s average reads/writes comfortably fits AWS on-demand Free Tier (~25 RCU/WCU equivalent, <1 MB storage).
  - *Partitioning / sharding trigger:* Partition `REQ_PUBLIC#APPROVED` by region/city (`REQ_PUBLIC#APPROVED#<cityCode>`) if sustained writes exceed **500 writes/sec**, partition reads exceed **1,000 req/s**, or a single GSI partition approaches DynamoDB's **10 GB** partition bound.
  - *Transaction bounds:* `TransactWriteCommand` accepts up to **100 items / 4 MB** per atomic write. Explainable allocations and mid-route replans are capped at **10 shelter legs** per transaction (`<= 25` DynamoDB items including receipts).

## Cost controls, approval gate & paid-service exclusions

- **Zero unplanned paid add-ons:** `SES` (email notifications), `Amazon Location Service` (managed geocoding/routing APIs), and `SNS` paid SMS alerts remain **disabled by default**. Distance falls back to explicit rule metadata or `"Distance data unavailable — verify route manually"`.
- **Approval gate before paid infrastructure:** Enabling SES production access, Amazon Location Service indexes, SNS alert subscriptions, or provisioned throughput requires explicit owner sign-off and AWS Budget alerts first.
- **Estimated Sandbox Cost:** Cognito + AppSync + Lambda + DynamoDB on-demand + 15m EventBridge Rule + 5 standard CloudWatch alarms typically stay within AWS Free Tier (`~$0–$1/month` under hackathon load).

## Structured Lambda observability, alarms & rollback

- **Redacted Logs (`apps/backend/src/observability.ts`):** Every Lambda call emits JSON in namespace `Raahat/Reliability` with `operationType`, `operationId`, `durationMs`, `outcome`, and `metricName` (`TransactionConflict` or `ExpirySweepFailure`), automatically scrubbing `phone`, `email`, `handoverCode`, `otp`, `pin`, `address`, `directions`, `representative`, and `verificationDoc` fields.
- **CDK Alarms (`apps/backend/amplify/backend.ts`):**
  - `RaahatLambdaErrorsAlarm` (`Errors >= 1` in 5m)
  - `RaahatLambdaThrottlesAlarm` (`Throttles >= 1` in 5m)
  - `RaahatLambdaLatencyAlarm` (`p95 Duration >= 5000ms` across 2×5m)
  - `RaahatTransactionConflictSpikeAlarm` (`TransactionConflict >= 5` in 5m)
  - `RaahatExpirySweepFailureAlarm` (`ExpirySweepFailure >= 1` in 15m)
- **Operational Summary (`getOpsReliabilitySummary`):** Coordinator-only AppSync query surfacing overdue appointments, unresolved deliveries, and disputed batches without exposing PII or tokens.
- **Offline Cache & Recovery (`apps/web/src/lib/workspace-storage.ts`):**
  - Dated read-only public snapshots carry `cachedAtIso`.
  - `assertDeviceFreshForMutation` blocks stale/offline mutations from blindly mutating backend records.
  - `reconcilePendingPlatformOps` replays queued writes on reconnect using their original `operationId` so DynamoDB `OP#*` receipts guarantee zero duplicate stock.
- **Rollback & Sandbox Cleanup:**
  - *Code rollback:* `git revert <commit>` and re-run `npm run sandbox -- --profile <profile> --once`.
  - *Data recovery:* Restore DynamoDB `RunLedger` to a pre-incident timestamp via **AWS PITR** into a recovery table and verify counts with `exportShift`.
  - *Sandbox teardown (cost cleanup):* Run `npx ampx sandbox delete --profile <profile>` (deletes CloudFormation stack, EventBridge rule, alarms, Lambda, and sandbox table — wait for confirmation in AWS console before closing).
