# Raahat

**Get donated relief supplies from a collection yard to night shelters that need them — with zero lost units even when demand drops or gates shut mid-route.**

Raahat is a winter relief dispatch system for [WeMakeDevs Winter Hacks](https://www.wemakedevs.org/aws/winter). Coordinators register checked stock (`BLANKET`, thermal mats, hot meals, ration kits, sized jackets, medical kits), volunteers claim and deliver batches, and shelters independently confirm what physically arrived.

[Run locally](#run-locally) · [AWS sandbox](#aws-sandbox) · [Demo scenario](#demo-scenario) · [Architecture](#architecture)

---

## What works today (M0 – M13)

| Layer | Verified capability |
| --- | --- |
| **Authoritative AWS Ledger (`/dispatch`)** | Cognito group RBAC, AppSync GraphQL queries/mutations, Lambda conditional DynamoDB transactions (`TransactWriteCommand`), compact idempotent operation receipts (30-day TTL), DynamoDB PITR backups, paginated event history, multi-org/multi-shift carry-forward, and scoped shift closeout CSV/JSON/redacted exports. |
| **Mid-route & Gate Resilience** | Direct 2-way splits (`previewSplit` / `acceptSplit`), shelter relay storage (`BR-001-RELAY`), failed-handoff custody (`return-pending`) with usable vs. damaged yard audit (`verifyReturn`), partial receipts (`missing`/`disputed`), deduplicated night-shift exception queue, reopen cutoff assessment (`leave-by`), bounded 2-stop combined pre-pickup claims, and 10m handoff dock leases. |
| **Field Tools & Bilingual UI** | Verified gate entrance pins + external directions links without GPS permission, non-mutating delivery QR/short verification codes (`inspectHandoffCode`), English / Hindi (`EN / हिंदी`) custody labels + reviewable voice draft notes, and blanket-only shadow pilot boundary (`setPilotMode`). |
| **Device-Local Practice Mode (`Donate` & Dashboards)** | Donor promise walkthroughs outside `/dispatch` explicitly save in browser storage on the current device (`Practice donation · saved on this device`) so sample pledges never mint fake AWS dispatchable inventory. |

---

## Run locally

Use Node.js **22.18+** from the repository root:

```sh
npm ci
npm run dev
```

Run verification checks across all three workspaces (`packages/workflow`, `apps/backend`, `apps/web`):

```sh
npm test          # 39 passing unit + mocked-DynamoDB handler tests (8 workflow, 26 backend, 5 web)
npm run typecheck # Amplify Gen 2 backend TypeScript check
npm run build     # Frontend TypeScript check + Vite production bundle
```

---

## AWS sandbox

With an AWS CLI profile configured in your target account and region (e.g. `ap-southeast-2`), deploy the backend from the repo root:

```sh
npm run sandbox -- --profile raahat-dev --once
```

This synthesizes and deploys Cognito, AppSync GraphQL, AWS Lambda, and DynamoDB (`RunLedger` with Point-in-Time Recovery and TTL receipts), writing client configuration to gitignored `apps/web/amplify_outputs.json`. Invite demo users (`Coordinator`, `Volunteer`, `ShelterManager`, `ShelterManagerB`) into the Cognito user pool per [the AWS sandbox guide](docs/aws-sandbox.md) and start `npm run dev` to run live AWS sync in **Live Dispatch** (`/dispatch`).

---

## Demo scenario (Demand drop -> Closed gate -> Return audit -> Second delivery)

Start at physically checked yard stock (`BR-001`): **20 blankets** registered at the yard. Shelter A asks for 20; Shelter B asks for 18. A volunteer collects all 20 for A, and while in transit A revises its request down to **5**:

| Checkpoint | A received | B received | Yard (usable) | With driver | Damaged | B still needs |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| A reduces `20 -> 5`; split accepted | 0 | 0 | 0 | 20 | 0 | 3 |
| A confirms `5`; B gate is closed (failed handoff) | 5 | 0 | 0 | 15 (`return-pending`) | 0 | 18 |
| Yard inspects return (`12 usable`, `3 damaged`) | 5 | 0 | 12 | 0 | 3 | 18 |
| B reopens `21:05–21:40` (cutoff `21:15`), second pickup & receipt | 5 | 12 | 0 | 0 | 3 | 6 |

All 20 original units remain accounted (`5 + 12 + 0 + 0 + 3 = 20`) at every single step, while Shelter B's open shortfall stays separated from incoming stock until physical confirmation. See [the AWS API walkthrough](docs/aws-sandbox.md#preview-and-accept-a-split).

---

## Architecture

```mermaid
flowchart LR
    Web["React + TypeScript + Vite"] -->|Auth SRP / Groups| Cognito["Amazon Cognito"]
    Web -->|Queries & Commands| AppSync["AWS AppSync GraphQL"]
    AppSync --> Lambda["AWS Lambda Handler"]
    Lambda -->|Versioned Ledger + 30d TTL Receipts + PITR| DynamoDB["Amazon DynamoDB"]
    Rules["Shared @raahat/workflow"] -.-> Web
    Rules -.-> Lambda
```

| Workspace | Responsibility |
| --- | --- |
| [apps/web](apps/web) | React dispatch workspace (`/dispatch`), practice flows, bilingual EN/HI field controls, and Amplify API client |
| [apps/backend](apps/backend) | Amplify Gen 2 resources (`backend.ts`), GraphQL schema, Lambda command router, DynamoDB transactions, and tests |
| [packages/workflow](packages/workflow) | Pure TypeScript item catalog, quantity/size matching, reservation expiry, and custody state machine |

Every state transition checks the caller's Cognito role & org scope, validates current stock and demand on the server, and commits both the version-locked ledger (`#version = :expected`) and a compact operation receipt (`operationId`) in a single DynamoDB `TransactWriteCommand`. Retrying a dropped response with the exact `operationId` replays the saved outcome without double-counting stock.

---

## Winter Hacks submission & Credits

- Prepared for [WeMakeDevs Winter Hacks](https://www.wemakedevs.org/aws/winter) (`20 December 2026`).
- [Official submission rules](https://www.wemakedevs.org/aws/winter/rules)
- AI coding assistants used during development and documentation: **Antigravity** and **OpenAI Codex**.
- Motion attribution preserved in [the Motion Primitives license notice](apps/web/MOTION-PRIMITIVES-LICENSE.md).
