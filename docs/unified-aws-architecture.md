# Raahat Unified AWS Architecture (M17)

## 1. Current State Trace & Divergence Audit (Baseline `20fe059`)

Tracing the codebase end-to-end reveals two separate state paths currently running side-by-side:

| Surface / Journey | Current State Source | Authoritative Writer | Divergence / Gap |
| --- | --- | --- | --- |
| **Operational Dispatch** (`/dispatch` -> `DispatchWorkspacePage.tsx` -> `cloud.ts`) | DynamoDB `RunLedger` (`RUN#BR-001` / `RUN#<org>#<shift>`) | AWS Lambda (`apps/backend/amplify/data/handler.ts`) via `TransactWriteCommand` | Authoritative & shared across sessions, but stores an entire shift ledger in one `pk` item (`#version` lock). |
| **Public Discovery** (`HomePage.tsx`, `ExploreNeedsPage.tsx`) | `PlatformProvider` (`apps/web/src/lib/platform-store.tsx`) seeded from `public-data.ts` + `localStorage['raahat-unified-platform-v2']` | Browser `localStorage` (plus optional read-only `getPublicDiscovery` fetch) | If AWS is unavailable or unconfigured, UI silently renders hardcoded sample rows without distinguishing live AWS failures from practice data. |
| **Shelter Requirement Publishing** (`ShelterDashboard.tsx`) | `PlatformProvider.publishRequirement()` | Browser `localStorage` only | Requirements created by a shelter representative never leave that browser and are invisible to other authenticated sessions or public visitors. |
| **Donor Flow & Tracking** (`DonatePage.tsx`, `VolunteerDashboard.tsx`, `CoordinatorDashboard.tsx`) | `PlatformProvider` (`localStorage`) vs. M15 `pledgeDonation` in `dispatch-ledger.ts` | Split (`localStorage` on main UI; DynamoDB only via dispatch API) | A browser-only `createCommitment` writes to `localStorage` instead of invoking `pledgeDonation` on DynamoDB, creating two divergent stock counters. |

---

## 2. Target Architecture

```mermaid
flowchart TB
    Visitor["Public Visitor / Signed-In Web App (React + TS)"]
    Service["Typed Service Layer (apps/web/src/services/aws-platform.ts)"]
    Practice["Isolated Practice Store (Browser localStorage · Labelled Practice Only)"]
    Cognito["Amazon Cognito (User Pool + Identity Pool Guest)"]
    AppSync["AWS AppSync GraphQL API"]
    Lambda["AWS Lambda Dispatch & Platform Router"]
    DDB["Amazon DynamoDB (RunLedger + GSI1 / GSI2)"]
    S3["Amazon S3 (Private Verification Docs + Public Media)"]

    Visitor -->|"Live AWS Mode"| Service
    Visitor -.->|"Explicit Practice Mode"| Practice
    Service -->|"SRP / JWT / Guest Credentials"| Cognito
    Service -->|"Queries & Versioned Mutations"| AppSync
    AppSync --> Lambda
    Lambda -->|"Indexed Query & TransactWriteCommand"| DDB
    Lambda -.->|"Signed URLs (M18+)"| S3
```

---

## 3. Unified Entity Model, Access Patterns & Ownership

All entities share one DynamoDB single-table layout (or partitioned extensions) with strict attribute ownership, optimistic locking (`#version = :expected`), and **zero full-table `Scan` operations**.

### 3.1 Entity Catalog (12 Entities)

| Entity | Primary Key (`pk` / logical prefix) | Indexes (`gsi1pk` / `gsi1sk`) | Authoritative Owner | Allowed Operations & Version / Retention |
| --- | --- | --- | --- | --- |
| **Profile** | `USER#<sub>` | `gsi1pk = PROFILE#EMAIL#<hash>` | Signed-in user (`sub`) | Read/update own safe display preferences; retained while active + 24m inactive. |
| **Organisation** | `ORG#<orgId>` | `gsi1pk = ORG#STATUS#<state>` | Reviewer / Org Coordinator | Register (`pending_verification`), approve/suspend (reviewer only), update profile. 5y audit retention. |
| **Membership** | `MEM#<orgId>#<sub>` | `gsi1pk = USER#<sub>`, `gsi1sk = ORG#<orgId>` | Org Coordinator / Reviewer | Invite, assign hubs/shelters, revoke. Never writable by self-service role selection. |
| **Requirement** | `REQ#<reqId>` | `gsi1pk = REQ_PUBLIC#APPROVED` (or `REQ_PUBLIC#AREA#<area>#<cat>`), `gsi1sk = <urgRank>#<updatedAt>#<reqId>` | Shelter Org + Lambda | Publish, revise, pause, close (`#version = :expected`). Public projection strips `createdBySub` & private contacts. |
| **Contribution** | `CMT#<pledgeId>` | `gsi1pk = USER#<sub>#CMT`, `gsi2pk = ORG#<destId>#APPT#<date>` | Donor (`sub`) + Destination Staff | Pledge, reschedule, cancel, mark expired. Does **not** mint usable inventory (`promised` only). |
| **PhysicalIntake** | `INTK#<intakeId>` | `gsi1pk = CMT#<pledgeId>` | Receiving Shelter / NGO | Inspect incoming drop-off, split usable vs. rejected/damaged, close shortfall once. |
| **InventoryBatch** | `LOT#<lotId>` | `gsi1pk = ORG#<orgId>#INV#<cat>` | Hub Coordinator | Created only upon physical intake; single source of usable/reserved/in-transit quantity. |
| **Allocation** | `ALLOC#<allocId>` | `gsi1pk = REQ#<reqId>#ALLOC` | Hub Coordinator | Atomic link `LOT#<lotId>` -> `REQ#<reqId>` inside `TransactWriteCommand`. |
| **DeliveryLeg** | `LEG#<legId>` | `gsi1pk = TRIP#OPEN#<area>`, `gsi2pk = VOL#<sub>#LEGS` | Assigned Volunteer | Claim (45m hold), pickup, split/reroute, failed handoff (`return-pending`), handover. |
| **Receipt** | `OP#<scope>#<sub>#<operationId>` | — | Lambda System | Immutable outcome replay record with DynamoDB TTL `expiresAt` (`now + 30d`). |
| **Notification** | `NTF#<sub>#<ntfId>` | `gsi1pk = NTF_UNREAD#<sub>` | System Event -> Recipient (`sub`) | Read own notifications, mark read; 90-day TTL cleanup. |
| **AuditEvent** | `EVT#<orgId>#<shiftId>#<seq>` | `gsi1pk = EVT#<orgId>#<shiftId>` | Lambda System | Append-only shift & handover log; 1y archival export before deletion. |

### 3.2 Indexed Queries (No Table Scans, No Duplicate Writable Totals)

1. **Active approved needs (by category / area):** `Query` `gsi1` where `gsi1pk = 'REQ_PUBLIC#APPROVED'` (partitioned further by region/category key `REQ_PUBLIC#AREA#<region>` as traffic grows), ordered by `gsi1sk`.
2. **My contributions (`sub`):** `Query` `gsi1` where `gsi1pk = 'USER#<sub>#CMT'`.
3. **Pending centre appointments:** `Query` `gsi2` where `gsi2pk = 'ORG#<orgId>#APPT#<yyyy-mm-dd>'`.
4. **Org inventory by category:** `Query` `gsi1` where `gsi1pk = 'ORG#<orgId>#INV#<category>'`.
5. **Available volunteer delivery legs:** `Query` `gsi1` where `gsi1pk = 'TRIP#OPEN#<area>'`.

### 3.3 Single Authoritative Stock Total & When to Extend Ledger vs. Related Records

- **Never keep two writable totals:** A requirement's `requested` lives on `REQ#<id>`, its physical `received` increments only on confirmed receipt, and `remainingOpen = max(0, requested - received - promised - reserved - inTransit)` is computed deterministically from the single active state of linked pledges and lots—not synced manually between two tables.
- **When to keep in `RunLedger` vs. move to keyed entity items:**
  - Keep **same-shift competing custody swaps** (e.g., mid-route `acceptSplit` splitting `BR-001` into `BR-001-A` and `BR-001-B`, or competing `claim` locks) in `RunLedger` / `TransactWriteCommand` across the small set of sibling items (`<= 25` DynamoDB `TransactItems`) so atomic conservation holds on every write.
  - Move **growing collections** (`Requirement` directory, donor `Contribution` appointments, `AuditEvent` history, `Notification` inbox) to individually keyed DynamoDB items queried via `gsi1` so one hot partition never hits DynamoDB's 400 KB item size limit.

---

## 4. Live Shared Requirement Path (Implemented in M17)

### GraphQL Contract

```graphql
# Authenticated shelter / coordinator publish (requires Coordinator / ShelterManager / ShelterManagerB)
mutation PublishApprovedRequirement(
  $operationId: String!
  $shelterId: String!
  $category: String!
  $itemTitle: String!
  $quantity: Int!
  $conditionAccepted: String!
  $urgency: String!
  $deadlineLabel: String!
  $description: String
  $area: String
) {
  publishApprovedRequirement(
    operationId: $operationId
    shelterId: $shelterId
    category: $category
    itemTitle: $itemTitle
    quantity: $quantity
    conditionAccepted: $conditionAccepted
    urgency: $urgency
    deadlineLabel: $deadlineLabel
    description: $description
    area: $area
  ) {
    ok
    code
    message
    requirementJson
  }
}

# Public read (identityPool guest + authenticated users; returns safe public fields only)
query ListApprovedRequirements($category: String, $limit: Int) {
  listApprovedRequirements(category: $category, limit: $limit) {
    ok
    code
    message
    itemsJson
  }
}
```

### Safe Public Projection Rules

`listApprovedRequirements` maps DynamoDB `REQ#<id>` items through `toSafePublicRequirement(...)`, exposing **only**:
`id`, `shelterId`, `shelterName`, `area`, `category`, `itemTitle`, `conditionAccepted`, `requested`, `received`, `promised`, `reserved`, `inTransit`, `remainingOpen`, `urgency`, `deadlineLabel`, `description`, `verified`, `verificationStatus`, `status`, `version`, `updatedAt`.
Private fields (`createdBySub`, `receiptKey`, internal shelter contacts/documents) are excluded before serializing `itemsJson`.

---

## 5. Migration Plan & Rollback Path

1. **Phase A (M17 — Complete):** Add `gsi1` + `dynamodb:Query` to `RunLedger` in `apps/backend/amplify/backend.ts`; deploy `listApprovedRequirements` and `publishApprovedRequirement`; separate `live` vs. `practice` mode in `apps/web/src/lib/platform-store.tsx` via `apps/web/src/services/aws-platform.ts`.
2. **Phase B (M18–M19):** Persist Cognito-linked `OrgMember` approvals and migrate `DonatePage` / `acceptNgoDropOff` from `localStorage` onto `pledgeDonation` / `acceptPledgeIntake` DynamoDB transactions.
3. **Phase C (M26–M31):** Backfill seeded approved requirements into `REQ#<id>` items; move notifications and exceptions onto TTL-backed keyed items.
4. **Rollback Path:** All M17 additions are additive (`gsi1`, two new AppSync operations `listApprovedRequirements` / `publishApprovedRequirement`, and `aws-platform.ts`). Existing `getRun`, `getPublicDiscovery`, and `runCommand` endpoints remain untouched. Reverting the frontend service or schema operations restores pre-M17 behaviour with zero data loss to `RUN#BR-001`.
