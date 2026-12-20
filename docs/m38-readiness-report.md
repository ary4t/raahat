# M38 Submission Readiness Report — Raahat

**Date Audited:** 2026-12-20  
**Workspace Branch:** `feat/m17-unified-aws`  
**Target Event:** WeMakeDevs AWS Winter Hacks (`https://wemakedevs.org/hackathons/awswinterhacks`)

---

## 1. Hackathon Rules Check (Verified 2026-12-20)

| Requirement | Rule Summary | Current Project Status | Action Needed Before Portal Submit |
| :--- | :--- | :--- | :--- |
| **Submission Deadline** | December 20, 2026 | Docs, screenshots, & local suite prepared on 2026-12-20 | Complete deployment & portal entry before cutoff |
| **Repository Visibility** | GitHub repository must be public | Local branch `feat/m17-unified-aws` has M0–M38 changes | Merge/push approved branch & verify repo visibility is set to **Public** |
| **Demo Video (`< 3 min`)** | Under 3 minutes on YouTube (**Public** or **Unlisted**), opens signed-out, shows working app + AWS usage | `2:58` script prepared in `README.md` & Section 5 below | Record video on deployed stack, upload to YouTube, verify signed-out playback |
| **Project Writeup** | Short description covering problem, build, and AWS usage | Included in `README.md` (`Architecture`, `Workflow`, `Demo`) | Copy concise summary into hackathon submission form |
| **AI Tools Disclosure** | Must explicitly list AI tools used in the project writeup | **Antigravity** and **OpenAI Codex** documented in `README.md` | Include the same disclosure in portal writeup |
| **Eligibility Verification** | Student verification via AWS Builder Center / SheerID | User responsibility on hackathon portal | Verify student badge is active prior to submission |

---

## 2. Deployment & Live AWS Integration Status

- **Configured Amplify Outputs (`apps/web/amplify_outputs.json`):**
  - Region: `ap-southeast-2`
  - Cognito User Pool ID: `ap-southeast-2_dZVjduzGm`
  - AppSync GraphQL Endpoint: `https://hmwycyabmbhxbeg3crf3zu636q.appsync-api.ap-southeast-2.amazonaws.com/graphql`
  - Unauthenticated Guest Identity Access: Enabled for public discovery queries
- **Live Hosting / Public URL:** *Pending owner push & AWS Amplify branch/backend deployment.*
- **Important Sync Note (No Overclaim):**
  - Milestones `M18–M37` expanded [apps/backend/amplify/data/resource.ts](apps/backend/amplify/data/resource.ts), Lambda resolvers, EventBridge 15-minute sweep, and CDK CloudWatch alarms beyond the earlier sandbox deployment referenced in `apps/web/amplify_outputs.json`.
  - When running locally against the un-updated remote stack, the homepage accurately renders `0 approved live needs synced` rather than silently substituting mock data. Switching to `Practice mode` (`?practice=1` or UI toggle) enables full offline/device demonstration with an explicit orange banner (`"Practice mode · Sample records saved on this device only"`).
- **Verified Visual Assets Captured (`docs/screenshots/`):**
  - [01-home-discovery.png](screenshots/01-home-discovery.png) — Hero search, guest-safe live sync bar, EN/HI switcher
  - [02-explore-needs.png](screenshots/02-explore-needs.png) — Category pills, PIN/city straight-line distance origin, segmented stock bars
  - [03-shelter-profile.png](screenshots/03-shelter-profile.png) — Shelter verification badge, privacy-protected captions, individual requirement cards
  - [04-find-ngos.png](screenshots/04-find-ngos.png) — Collection centres filter + interactive map/list toggle
  - [05-onboarding-roles.png](screenshots/05-onboarding-roles.png) — 3-role selection (`Individual`, `Shelter`, `NGO`) before Cognito sign-up
  - [06-how-it-works.png](screenshots/06-how-it-works.png) — 3-step relief coordination explainer
  - *(Note: Authenticated `/dashboard/*` and `/donate` views remain gated behind Cognito without mocked credential bypasses.)*

---

## 3. Redacted AWS Observability & Security Evidence

Rather than printing raw user identifiers, addresses, or handover PINs into logs, `apps/backend/src/observability.ts` writes redacted structured JSON entries into CloudWatch namespace `Raahat/Reliability` and scrubs `phone`, `email`, `handoverCode`, `otp`, `pin`, `address`, `directions`, `representative`, and `verificationDoc`.

Representative redacted Lambda log shape (matching `docs/aws-sandbox.md` lines 90–101):

```json
{
  "namespace": "Raahat/Reliability",
  "operationType": "confirmVolunteerHandover",
  "operationId": "op-demo-20261220-handover-01",
  "durationMs": 42,
  "outcome": "SUCCESS",
  "metricName": "OperationSucceeded"
}
```

Additional runtime protections active in codebase:
- **Idempotency:** `OP#*` receipt records in DynamoDB `RunLedger` prevent duplicate stock changes when `reconcilePendingPlatformOps` replays queued writes after connectivity recovery.
- **Stale Client Guard:** `assertDeviceFreshForMutation` blocks stale cached tabs from blindly mutating active requirements or allocations.
- **CloudWatch Alarms (`apps/backend/amplify/backend.ts`):** `RaahatLambdaErrorsAlarm`, `RaahatLambdaThrottlesAlarm`, `RaahatLambdaLatencyAlarm`, `RaahatTransactionConflictSpikeAlarm`, and `RaahatExpirySweepFailureAlarm`.

---

## 4. Verification Matrix & Automated Evidence

Verified command suite executed cleanly against final M38 changes (see [m37-verification-matrix.md](m37-verification-matrix.md) for per-suite scope):

| Check | Command | Scope & Latest Outcome |
| :--- | :--- | :--- |
| Typecheck | `npm run typecheck` | `@raahat/backend` strict `tsc --noEmit` (0 errors) |
| Unit & Workflow Suites | `npm test` | Node test suites across `@raahat/backend`, `@raahat/web`, `@raahat/workflow` |
| Production Bundle | `npm run build` | `@raahat/web` TypeScript check + `React.lazy` code-split Vite bundle |
| Browser E2E Suite | `npm run test:e2e --workspace @raahat/web` | Chromium desktop/mobile `320px–1440px`, EN/HI discovery, auth guardrails (`RAAHAT_E2E_LIVE_AWS` case skipped unless live credentials are provided) |

---

## 5. Timed 2:58 Demo Video Script

| Timestamp | Speaker / Action | On-Screen Proof |
| :--- | :--- | :--- |
| **0:00–0:15** | **Problem:** Relief fails when donations crowd one shelter or shelter demand drops while trucks are moving. | Homepage hero (`Someone nearby needs what you have`) + map showing Shelter A & Shelter B. |
| **0:15–0:35** | **Open Needs:** Shelter A posts `50` blankets; nearby Shelter B needs `18`. | `Explore Needs` cards showing `50` requested and `18` open on Shelter B. |
| **0:35–0:55** | **Donor Promise:** Donor pledges `20` blankets via NGO drop-off (`Volunteer` account). | Progress bar splits into `20` promised / `30` open / `0` physically received. |
| **0:55–1:15** | **NGO Receipt:** Donor drops `18`; Coordinator accepts `18` and resolves the `2`-unit pledge shortfall. | Inventory shows `18 available` at NGO; Shelter A returns to `32` open. |
| **1:15–1:35** | **Volunteer Pickup:** Volunteer accepts delivery run and confirms OTP pickup of `18` blankets. | Stock moves from `available` to `in-transit`; open demand stays accurate without double-counting. |
| **1:35–1:55** | **Mid-Route Demand Drop:** Shelter A lowers its target from `50` to `5` before truck arrives -> `13` blankets become surplus. | Shelter A requirement revision triggers surplus banner (`13 surplus to reallocate`). |
| **1:55–2:15** | **Guided Reroute:** Coordinator previews split (`5` to Shelter A, `13` diverted to Shelter B); volunteer approves updated stop list. | Reroute preview modal + volunteer journey timeline updating destination split. |
| **2:15–2:30** | **Both Receipts Confirmed:** Shelter A confirms `5` (`Fulfilled`); Shelter B confirms `13` (`5 remaining`). | Receipt modal + final ledger: all `18` physical blankets reconciled. |
| **2:30–2:50** | **AWS Proof:** Show Amplify Gen 2 stack (`ap-southeast-2`), AppSync GraphQL request, redacted `Raahat/Reliability` CloudWatch JSON log, and DynamoDB `RunLedger` item state. | AWS Console / CloudWatch / DynamoDB side-by-side without PII exposed. |
| **2:50–2:58** | **Outcome Close:** Every donated unit counted once from public need to physical receipt. | Final overview card showing `5/5` A, `13/18` B, zero lost or doubled units. |

---

## 6. Pending Owner Approvals (Not Executed Automatically)

In line with workspace guardrails, none of these external/live actions were performed automatically:

1. **Git Push / PR Merge:** Push `feat/m17-unified-aws` (with M31–M38 commits) and open/merge PR into `main`, plus confirm repository visibility is **Public**.
2. **AWS Backend Sync (`ap-southeast-2`):** Deploy updated Amplify Gen 2 schema/Lambdas/EventBridge/CloudWatch alarms (`npx ampx sandbox --profile <profile> --once` or branch pipeline deploy) and refresh `apps/web/amplify_outputs.json` if endpoints regenerate.
3. **Demo Cognito Accounts & Verification:** Seed Cognito demo accounts (`Coordinator`, `ShelterManager`, `ShelterManagerB`, `Volunteer`) and approve two verified demo shelters + NGO hub in the live database.
4. **Live Hosted Frontend URL + Video Upload:** Verify hosted Amplify URL, record `< 3:00` video, upload unlisted/public to YouTube (confirm signed-out playback), and submit with Builder Center / SheerID badge before December 20, 2026 deadline.
