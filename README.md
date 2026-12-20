# Raahat

**Coordinating community relief under uneven distribution and changing demand.**

During floods, cold waves, and sudden shelter crowding, supplies rarely fail because nobody donated—they fail because **five donors send blankets to one visible shelter while another nearby shelter stays short**, or because a shelter revises its request down while supplies are already on the road. **Raahat** turns pledges, collection-centre stock, and volunteer deliveries into **one verified workflow where every physical item is counted once**.

Visitors can browse verified shelter requirements and NGO collection centres without creating an account. Sign-in is requested only when someone commits supplies, volunteers for transport, posts requirements, or confirms physical receipt.

---

## Core Workflow: 3 Roles, 2 Donation Paths

### Three Participant Roles

| Role | What they do in Raahat | Dashboard & Guardrails |
| :--- | :--- | :--- |
| **Individual / Volunteer** (`Volunteer`) | Donate supplies or accept verified NGO delivery runs—never forced to own a vehicle | Guided 4-step donation journey, live journey timeline, transport runs, delay/damage reporting |
| **Shelter Representative** (`ShelterManager`) | Publish active needs, review incoming deliveries, and confirm actual counts received | Request creation/revision/pause/close, partial & damaged receipt confirmation, non-Raahat direct receipt logging |
| **NGO / Collection Coordinator** (`Coordinator`) | Receive donor drop-offs, track inventory by batch state, allocate stock, and manage active dispatches | Inventory state ledger (`available`, `reserved`, `in-transit`, `distributed`), demand matching, OTP/QR handover, mid-route diversion preview & recovery queue |

### Two Supported Donation Paths

1. **Direct to Shelter:** The donor specifies item quantity/condition, picks a verified shelter slot, receives an appointment reference, and the shelter records physical receipt upon handover.
2. **Drop-off at a Nearby NGO Collection Centre:** The donor drops supplies at a verified NGO hub. Once physically accepted by the coordinator, responsibility shifts to the NGO, which bundles incoming stock and dispatches it to shelters directly or via a volunteer run—with mid-route surplus rerouting and OTP/QR confirmation.

---

## Public Discovery & Onboarding Screenshots

All screenshots below were captured locally from the built Vite application (`@raahat/web`) using Chromium (`1280×800`). Practice mode banners clearly distinguish local sample records from live synced AWS records, and authenticated workspaces remain gated behind Amazon Cognito.

| Public Discovery (`/` Home) | Explore Needs (`/explore`, Practice mode) |
| :---: | :---: |
| ![Home Discovery](docs/screenshots/01-home-discovery.png) | ![Explore Needs](docs/screenshots/02-explore-needs.png) |

| Verified Shelter Profile (`/shelters/shelter-basera`) | Find NGOs & Centres (`/ngos`) |
| :---: | :---: |
| ![Shelter Profile](docs/screenshots/03-shelter-profile.png) | ![Find NGOs](docs/screenshots/04-find-ngos.png) |

| Guided Role Onboarding (`/register`) | How It Works (`/how-it-works`) |
| :---: | :---: |
| ![Role Onboarding](docs/screenshots/05-onboarding-roles.png) | ![How It Works](docs/screenshots/06-how-it-works.png) |

---

## Key Capabilities & Guarantees

- **Strict Stock State Accounting:** `requested`, `promised`, `reserved`, `in-transit`, and physically `received` quantities stay separated so one pledge never inflates two progress bars (`packages/workflow` + transactional AppSync mutations).
- **Mid-Route Demand Revision & Surplus Diversion:** When a shelter reduces an open requirement before delivery arrives, active runs recalculate surplus units, preview revised split handovers across shelters, and require recipient/volunteer acknowledgement before updating delivery targets.
- **Unattended Discovery + Gated Operations:** Public visitors query approved requirements and public NGO metadata through AWS Amplify Gen 2 / AppSync without credentials; Cognito User Pool + DynamoDB conditional writes (`OP#*` idempotency) guard mutations and operational dashboards.
- **Handover Verification & Recovery Workflows:** 6-digit single-use handover confirmation codes (`OTP`) / signed QR tokens, partial or damaged quantity adjustment on receipt, explicit `Report a problem` queues (`Coordinator` inbox sorted by urgency), and offline mutation buffering via `assertDeviceFreshForMutation` + `reconcilePendingPlatformOps`.
- **Accessible & Bilingual (EN / HI):** English and Hindi dictionary switching, IST timezone formatting, `320px+` responsive layouts, keyboard-navigable controls, and code-split routes (`React.lazy` in `apps/web/src/App.tsx`).
- **Maintainable Domain Boundaries:** Explicit module ownership across workflow rules (`packages/workflow`), backend Lambda/AppSync handlers (`apps/backend`), and React surfaces (`apps/web`). See [MODULE_OWNERSHIP.md](docs/local/MODULE_OWNERSHIP.md).

---

## AWS Architecture (Amplify Gen 2)

```mermaid
flowchart TB
  subgraph Client["Web App (@raahat/web · React 19 + Vite)"]
    Pub["Public Routes: /, /explore, /ngos, /shelters/:id"]
    Dash["Authenticated Workspaces: Volunteer, Shelter, Coordinator"]
    Cache["Offline Snapshot & Pending Queue (workspace-storage.ts)"]
  end

  subgraph Auth["Amazon Cognito"]
    Guest["Identity Pool (Unauthenticated Guest Role · Read Approved Public Data)"]
    Users["User Pool Groups (Volunteer, ShelterManager, ShelterManagerB, Coordinator)"]
  end

  subgraph API["AWS AppSync GraphQL API"]
    PubQ["Public Read Queries (listApprovedRequirements, listPublicOrganisations)"]
    PrivOps["Authenticated Mutations & Queries (Promises, Receipts, Allocations, Recovery, Notifications)"]
  end

  subgraph Compute["AWS Lambda & Scheduling"]
    Dispatch["Dispatch & Domain Lambda (Transactional Guards, Structured Redacted Logs)"]
    Sweep["Amazon EventBridge (15m Scheduled Expiry & Stale Reservation Sweep)"]
  end

  subgraph Data["Persistence & Monitoring"]
    DDB[("Amazon DynamoDB · RunLedger + GSI (PITR + 30d TTL + OP#* Idempotency)")]
    S3[("Amazon S3 · Private Verification Docs & Receipts")]
    CW["Amazon CloudWatch (Raahat/Reliability Metrics & 5 CDK Alarms)"]
  end

  Pub --> Guest --> PubQ
  Dash --> Users --> PrivOps
  Cache -->|Reconnect via original operationId| PrivOps
  PubQ --> Dispatch
  PrivOps --> Dispatch
  Sweep --> Dispatch
  Dispatch --> DDB
  Dispatch --> S3
  Dispatch --> CW
```

### AWS Stack Details (`ap-southeast-2`)
- **Observability (`apps/backend/src/observability.ts`):** Structured JSON logs in `Raahat/Reliability` scrub sensitive fields (`phone`, `email`, `handoverCode`, `otp`, `pin`, `address`, `directions`, `representative`, `verificationDoc`).
- **CloudWatch Alarms (`apps/backend/amplify/backend.ts`):** `RaahatLambdaErrorsAlarm`, `RaahatLambdaThrottlesAlarm`, `RaahatLambdaLatencyAlarm`, `RaahatTransactionConflictSpikeAlarm`, and `RaahatExpirySweepFailureAlarm`.
- **Detailed AWS sandbox, security & cost notes:** See [docs/aws-sandbox.md](docs/aws-sandbox.md) and [docs/unified-aws-architecture.md](docs/unified-aws-architecture.md).

---

## Local Setup, Practice Mode & Live AWS Sync

### Prerequisites
- Node.js `>= 22.18.0` and npm workspaces
- Optional for live AWS sandbox deployment: AWS CLI profile with credentials configured for `ap-southeast-2`

### Install & Run Locally

```bash
npm install
npm run dev
```

Open the local Vite dev server URL shown in the terminal (default `http://localhost:5173`).

### Practice Mode vs. Live AWS Mode

- **Live AWS Mode (`apps/web/amplify_outputs.json` present):** Public pages query the configured AppSync endpoint in `ap-southeast-2` using Cognito guest credentials. If the shared AWS stack has zero seeded items or has not yet deployed the latest unified schema queries (`M18–M37`), the UI transparently reports the live count / fallback notice rather than silently mixing mock data into live records.
- **Practice Mode (`?practice=1` or the in-app "Practice mode" switch):** Loads realistic sample shelters, requirements, and NGO hubs locally in browser storage (`session` / `localStorage`) so reviewers and donors can test filters, bilingual toggles, shelter profiles, and workflows offline or without live credentials. A persistent top banner indicates `"Practice mode · Sample records saved on this device only"`.

### Demo Roles Setup (No Credentials Stored in Repo)

Never commit Cognito passwords or personal test data to the repository. To run live multi-role demonstrations in a deployed Amplify Gen 2 environment:
1. Create test users in your Amazon Cognito User Pool (`apps/web/amplify_outputs.json` -> `auth.user_pool_id`) for each required role.
2. Assign Cognito groups matching backend authorization checks:
   - `Coordinator` (NGO collection centre & dispatch workspace)
   - `ShelterManager` (Primary shelter account, e.g. Shelter A)
   - `ShelterManagerB` (Secondary shelter account for surplus reroute demos)
   - `Volunteer` (Individual donor + transport runner)
3. Approve test organisations from the Reviewer / Coordinator verification queue before demonstrating verified badges publicly.

---

## Verification & Test Commands

Run workspace verification from the repository root (`d:\raahat\raahat`):

```bash
npm run typecheck
npm test
npm run build
npm run test:e2e --workspace @raahat/web
```

Optional live AWS Playwright run (only when Cognito credentials + live stack are configured via environment variables):

```bash
RAAHAT_E2E_LIVE_AWS=1 npm run test:e2e --workspace @raahat/web
```

See [docs/m37-verification-matrix.md](docs/m37-verification-matrix.md) and [docs/m38-readiness-report.md](docs/m38-readiness-report.md) for the exact breakdown of automated local checks vs. live AWS checks.

---

## 2:58 Demo Scenario (Mid-Route Demand Revision Walkthrough)

1. **`0:00–0:15` Problem:** Two nearby shelters need winter blankets; a mid-route demand drop can strand or misroute supplies.
2. **`0:15–0:35` Live Needs:** Shelter A posts `50` blankets; Shelter B needs `18` blankets.
3. **`0:35–0:55` Donor Commitment:** Donor pledges `20` blankets -> Shelter A shows `20` promised, `30` open, `0` physically received.
4. **`0:55–1:15` NGO Acceptance:** Coordinator accepts `18` arriving blankets at the hub and closes the `2`-unit pledge shortfall cleanly -> Shelter A reflects `32` open.
5. **`1:15–1:35` Dispatch Pickup:** Volunteer collects `18` blankets with handover confirmation; no duplicate stock deduction occurs.
6. **`1:35–1:55` Mid-Route Revision:** Shelter A lowers its requirement from `50` to `5` before arrival -> system identifies `13` surplus units.
7. **`1:55–2:15` Safe Reroute:** Coordinator previews a `5`-unit drop for Shelter A and `13`-unit diversion to Shelter B; volunteer reviews and accepts the updated plan.
8. **`2:15–2:30` Physical Confirmation:** Shelter A confirms `5` (`fulfilled`) and Shelter B confirms `13` (`5` still open) — all `18` physical blankets reconciled.
9. **`2:30–2:50` AWS Evidence:** Show Amplify deployment stack, AppSync operation, redacted Lambda `Raahat/Reliability` log, and matching DynamoDB `RunLedger` state transition.
10. **`2:50–2:58` Outcome:** Verified, non-duplicated humanitarian coordination from public need to physical receipt.

---

## Rollback, Recovery & Cleanup

- **Application / Schema Rollback:** `git revert <commit>` and re-deploy the Amplify sandbox/branch (`npm run sandbox -- --profile <profile> --once`).
- **DynamoDB Point-in-Time Recovery (PITR):** Restore `RunLedger` to a pre-incident timestamp into a recovery table in AWS DynamoDB Console and audit counts via `exportShift`.
- **Operational Recovery Inside App:** Coordinators handle overdue handovers, damaged arrivals, and partial receipts directly in the `Problems requiring attention` queue without modifying database records manually.
- **Cost Cleanup (`ampx sandbox delete`):** When finished testing a temporary sandbox, tear down CloudFormation, EventBridge, alarms, Lambdas, and tables with:
  ```bash
  npx ampx sandbox delete --profile <profile>
  ```

---

## Known Limitations

- **Live Shared AWS Sync Pending Deploy:** Local milestones `M18–M37` expanded the AppSync schema, Lambda resolvers, and unified entity layer beyond the original deployed sandbox referenced in `apps/web/amplify_outputs.json`. Until those changes are deployed to the shared AWS environment and seeded with verified organisations, the live homepage displays `0 approved live needs synced` unless switched to `Practice mode`.
- **Authenticated Dashboard E2E Scope:** Automated Playwright specs in this workspace verify public discovery, filters, EN/HI switching, mobile responsiveness (`320px–1440px`), and auth boundary enforcement; end-to-end live Cognito dashboard runs require `RAAHAT_E2E_LIVE_AWS=1` with live test user credentials.
- **Offline / Browser Geolocation:** Straight-line distance sorting accepts typed cities/PINs or browser location (with explicit permission prompt) without calling paid Amazon Location routing indexes.

---

## Hackathon Compliance & AI Disclosure

- **Event:** WeMakeDevs AWS Winter Hacks (`https://wemakedevs.org/hackathons/awswinterhacks`, rules checked on **2026-12-20**).
- **Compliance Status:** Public discovery & documented AWS architecture verified locally; pending final live branch push (`public` repository visibility), backend deployment, unlisted/public `< 3 min` YouTube walkthrough verification, and student Builder Center / SheerID check before final portal submission. See [docs/m38-readiness-report.md](docs/m38-readiness-report.md).
- **AI Tools Disclosure:** **Antigravity** and **OpenAI Codex** were used to assist with architecture structuring, React UI implementation, TypeScript/Playwright test authoring, documentation updates, and screenshot verification. All engineering behaviour, security boundaries, and test checks were reviewed and verified in the repository.
