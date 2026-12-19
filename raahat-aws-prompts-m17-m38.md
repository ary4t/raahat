# Raahat | AWS hackathon implementation prompts · M17–M38

## How to use this file

Attach this file to your coding AI and paste the short instruction below. Change M17 to the milestone you want. For an AI without file uploads, paste the master prompt followed by the chosen milestone. Each milestone includes its own acceptance checks. The checklist tracks planned work, not verified completion.

```text
Read the Raahat roadmap. Apply the master prompt and implement M17 only. Check the current code first. Preserve working features, run the acceptance checks and stop for review. Tell me exactly what I can test and what still requires AWS.
```

## Master prompt

```text
Work in https://github.com/ary4t/raahat on the single milestone I name. The planning baseline is commit 20fe059 (M16). Fetch the latest main, record its commit and inspect the current README, docs/aws-sandbox.md, app routes, Amplify resources, shared workflow and tests. Use an isolated feature branch or worktree. Preserve uncommitted work and changes from the other contributor. If part of the milestone already works, verify it and implement only the gaps.

Raahat helps shelters publish needs, individuals donate or transport goods, and NGO coordinators collect and distribute supplies. Visitors can discover approved needs without signing in. One individual account can donate and volunteer. Direct delivery and NGO drop-off must both work. A volunteer is optional. A promise reserves demand, physical intake creates usable stock, and only a shelter receipt counts as delivered. Keep each quantity traceable through splits, returns, disputes and rerouting.

Use React and TypeScript with AWS Amplify Gen 2 for infrastructure and app integration, AWS Lambda for authoritative operations and Amazon DynamoDB for persistent shared state. All three are required. Preserve Cognito authentication, server-enforced organisation permissions, AppSync APIs, transaction conditions, idempotent retries, inventory accounting, shift handovers and recovery. Use S3 for approved media and private documents, EventBridge for scheduled work and CloudWatch for monitoring as needed. Evaluate optional Location Service and SES costs before enabling them. Avoid parallel backends.

Local storage can hold drafts, preferences and clearly labelled practice data. Never present demo records as live results. Keep public responses minimal. Protect identities, addresses, verification documents and credentials. Show users plain-language tasks and outcomes. Keep AWS terminology and milestone labels in engineering documentation.

Use existing project conventions. Agree on shared types, statuses, quantities, operation IDs and error responses before parallel frontend and backend work. If a dependency is missing, implement independent work and document the exact gap. Never manufacture successful responses. Do not provision paid resources, publish, push to main or deploy without explicit approval.

After this milestone, run applicable tests, type checks and a production build. Check mobile and desktop for UI changes, including loading, empty, failure and retry states. Show screenshots or a preview where useful. Report changed files, behaviours preserved, test results, AWS resources used, remaining simulations and a manual verification path. Distinguish local tests, mocked tests and deployed AWS evidence. Stop for review before the next milestone.
```

## Delivery plan

If time is short, prioritise M17–M19, M25–M26, M30, M33–M34 and M37–M38. Include the minimum screens from M21–M24 and M27–M29 needed for the four-account demonstration. Use safe manual location selection if true proximity search is unavailable. Keep personal data private from day one.

Suggested team split — Shreya leads M20–M25, M27–M29 and M35. Arya leads M17–M19, M26, M30–M34 and M36. Pair on API contracts, integration testing and M37–M38. Review each milestone separately.

## Milestone tracker

- [ ] M17 — Unified AWS architecture · Critical
- [ ] M18 — Authentication and organisation approval · Critical
- [ ] M19 — Live contributions and physical intake · Critical
- [ ] M20 — Humanitarian design system · High
- [ ] M21 — Homepage around community needs · High
- [ ] M22 — Genuine location-based discovery · Critical
- [ ] M23 — Explore Needs and comparable cards · High
- [ ] M24 — Shelter and NGO profiles · High
- [ ] M25 — Contribution form and scheduling · Critical
- [ ] M26 — Demand accounting, expiry and partial fulfilment · Critical
- [ ] M27 — Shelter dashboard · High
- [ ] M28 — Coordinator and NGO dashboard · High
- [ ] M29 — Individual donor and volunteer dashboard · High
- [ ] M30 — Verified handovers and donation tracking · Critical
- [ ] M31 — Private notifications and activity · High
- [ ] M32 — Exceptions and recovery · High
- [ ] M33 — Explainable supply matching · High
- [ ] M34 — AWS reliability and monitoring · Critical
- [ ] M35 — Accessible bilingual mobile experience · High
- [ ] M36 — Maintainable components and domain boundaries · High
- [ ] M37 — Independent end-to-end AWS verification · Critical
- [ ] M38 — Deployment, documentation and hackathon presentation · Critical

# Phase 1 — Foundation

## M17 — Unified AWS architecture

```text
Implement M17 — Unified AWS architecture for Raahat (ary4t/raahat). Apply the master prompt. Preserve AWS Amplify Gen 2, Lambda, DynamoDB, role permissions and existing workflows.

Trace the actual journey from Explore Needs through DonatePage.tsx, platform-store.tsx, cloud.ts, the dashboards, Amplify handlers and the dispatch ledger. Document every source of state and identify the authoritative writer for each quantity. Find where a browser-only commitment diverges from live dispatch. Preserve existing transactions and the separate practice environment.

Define entities and links for profiles, organisations, memberships, requirements, contributions, physical intakes, inventory batches, allocations, delivery legs, receipts, notifications and events. Document keys, owner, allowed operations, version checks and retention. Design indexed queries for active needs by region/category, my contributions, pending centre appointments, inventory and available trips. Explain when to extend the ledger versus using related records. Avoid scanning the entire table or keeping two writable stock totals.

Implement a typed frontend service layer over AppSync and Lambda. Start with one complete shared read/write path for publishing and retrieving an approved requirement. Provide an architecture diagram, API examples, migration plan and rollback path. Keep practice data isolated and labelled from the first screen. Show a retryable unavailable state if AWS fails.

Acceptance — Publish a requirement in one authenticated session and retrieve its safe public fields in another. Refresh both and simulate an outage. Verify no sample record replaces a failed live response.

Run relevant tests, type checks and build. Report what changed, evidence, remaining mock data and unverified AWS behaviour. Stop after M17 for review.
```

## M18 — Authentication and organisation approval

```text
Implement M18 — Authentication and organisation approval for Raahat (ary4t/raahat). Apply the master prompt. Preserve AWS Amplify Gen 2, Lambda, DynamoDB, role permissions and existing workflows.

Keep Home, Explore, profiles, Find NGOs and How It Works public. When action requires sign-in, retain the chosen need and draft, then return to the intended internal route after Cognito authentication. Revalidate availability. Include email verification, password recovery and useful error messages.

Open registration with “How would you like to participate?” Show three cards for Individual, Shelter and NGO. Give individuals one account for donations and deliveries. For organisations, show a stepper for organisation details, representative, service area and categories, supporting documents, then review. Explain why each sensitive field is needed. Use private S3 objects with restricted access and separate approved profile media.

Use DynamoDB membership records and Lambda authorisation. A role choice submits an application. Only authorised reviewers may approve or reject it. Show pending, correction requested, approved and suspended states. Pre-approved hackathon accounts must use the same checks.

Acceptance — Test three roles, a pending applicant and an unrelated organisation. Confirm forbidden operations fail at the backend, drafts resume under the correct identity and signing out clears account-specific state.

Run relevant tests, type checks and build. Report what changed, evidence, remaining mock data and unverified AWS behaviour. Stop after M18 for review.
```

## M19 — Live contributions and physical intake

```text
Implement M19 — Live contributions and physical intake for Raahat (ary4t/raahat). Apply the master prompt. Preserve AWS Amplify Gen 2, Lambda, DynamoDB, role permissions and existing workflows.

Connect the public contribution form to the existing M15 server pledge operations. Inspect their permissions and item constraints first. Extend the contract for direct shelter delivery and NGO drop-off where needed. Reuse the operational ledger. A promise must never create dispatchable inventory.

Submit an authenticated AppSync mutation. Lambda must validate identity, approved destination, item, condition, quantity, current demand, delivery method and appointment. Use DynamoDB conditional transactions and a stable operation ID. Save an opaque reference, donor, requirement, intended destination, method, quantity, timestamp and state. Return the existing receipt for the same successful retry.

For direct delivery, an authorised shelter confirms actual receipt. For an NGO, record checked intake, separate rejected quantities and create usable stock only for accepted items. Preserve contribution-to-batch links across allocation, transport and final receipt. Release any closed shortfall exactly once. Display a reference, next step, appointment and tracking link after server success.

Acceptance — Commit 10 against 50. Verify 40 open and zero received. Accept 8 at the NGO and close the shortfall. Verify 42 open, 8 allocated to the request and zero received. Deliver 8 and verify 42 open and 8 received. Repeat a confirmation and race two donors for the last units. Verify persistence across accounts and sign-outs.

Run relevant tests, type checks and build. Report what changed, evidence, remaining mock data and unverified AWS behaviour. Stop after M19 for review.
```

# Phase 2 — Public experience

## M20 — Humanitarian design system

```text
Implement M20 — Humanitarian design system for Raahat (ary4t/raahat). Apply the master prompt. Preserve AWS Amplify Gen 2, Lambda, DynamoDB, role permissions and existing workflows.

Audit public screens, auth, dashboards and dispatch. Preserve community photography and the expressive headline. Create reusable tokens and components for navigation, cards, forms, focus states, alerts, modals, progress bars, status badges, skeletons and empty states. Use a 1200px content width, 16–24px card radii, generous spacing and clear action hierarchy. Keep advanced information available on demand.

Use #185541 primary green, #FAF9F6 background, #EAF2EB supporting surface, #D87843 accent, #202E29 text, #56665E secondary text, #A45C13 warning and #B42318 critical. Check contrast before applying. Use Plus Jakarta Sans or an existing equivalent for headings, Commissioner or Inter for body, Instrument Serif sparingly and Lucide icons. Respect reduced motion. Communicate status with labels as well as colour.

Replace “physical yard intake” with “Receive donations”, “allocation state” with “Available to assign” where accurate, and “carry-forward shift” with “Take over unfinished deliveries”. Remove milestone numbers, AWS terminology and internal identifiers from ordinary screens. Keep useful reference numbers.

Acceptance — Show before/after examples for a public card, form, dashboard and error. Verify keyboard focus, contrast, dark mode if retained and no clipping at 320px.

Run relevant tests, type checks and build. Report what changed, evidence, remaining mock data and unverified AWS behaviour. Stop after M20 for review.
```

## M21 — Homepage around community needs

```text
Implement M21 — Homepage around community needs for Raahat (ary4t/raahat). Apply the master prompt. Preserve AWS Amplify Gen 2, Lambda, DynamoDB, role permissions and existing workflows.

Design the first screen for a visitor who has five blankets. Put Raahat on the left, Explore Needs, Find NGOs and How It Works in the centre, and language, Sign In and Get Involved on the right. Collapse navigation on mobile. Hide private controls until sign-in.

Use “Someone nearby needs what you have.” beside respectful community photography. Add one sentence about direct delivery and NGO drop-off. Put “What can you donate?” and “Where are you located?” above one Find needs action. Offer suggestions and a permission-based location button. Carry the search into Explore.

Below the hero show three or four approved urgent needs with location, item, deadline, received and open quantities. Follow with “I want to help”, “My shelter needs supplies” and “We collect donations”. Then show nearby centres, Discover → Contribute → Track, verified impact totals and a footer with registration, contact, privacy and credits. Hide unsupported statistics. Use safe AppSync queries, Lambda summaries and approved media.

Acceptance — A signed-out visitor can find blankets and open a relevant request without a login prompt. Check slow loading, no nearby results and unavailable service. Ask a first-time visitor to explain the site after five seconds.

Run relevant tests, type checks and build. Report what changed, evidence, remaining mock data and unverified AWS behaviour. Stop after M21 for review.
```

## M22 — Genuine location-based discovery

```text
Implement M22 — Genuine location-based discovery for Raahat (ary4t/raahat). Apply the master prompt. Preserve AWS Amplify Gen 2, Lambda, DynamoDB, role permissions and existing workflows.

Replace preset distances with distances from the chosen location. Provide manual city, neighbourhood and postcode search even when GPS is denied. Ask permission only on explicit action. Retain precise coordinates only as needed. Store approved public coordinates separately from sensitive entrances.

Use indexed regional or geohash candidates in DynamoDB followed by accurate distance filtering in Lambda. Include adjacent cells at boundaries. Evaluate Amazon Location Service for geocoding, maps and routes if available and affordable. Label straight-line estimates separately from road distance. Never invent a distance for an unknown address.

Offer 5, 10 and 25 km filters plus All. Make nearest-first use the selected origin. Link list selection and map markers in both directions. Use a full-width view toggle on mobile. Suggest increasing radius, changing city or viewing general NGO intake when results are empty.

Acceptance — Compare Hamirpur and Delhi origins, denied permission, a boundary location and a protected shelter. Confirm location changes alter results and protected coordinates never appear in public payloads.

Run relevant tests, type checks and build. Report what changed, evidence, remaining mock data and unverified AWS behaviour. Stop after M22 for review.
```

## M23 — Explore Needs and comparable cards

```text
Implement M23 — Explore Needs and comparable cards for Raahat (ary4t/raahat). Apply the master prompt. Preserve AWS Amplify Gen 2, Lambda, DynamoDB, role permissions and existing workflows.

Keep search prominent. Show All, Blankets, Clothing, Food, Medicines, Hygiene Products and Other Essentials. Collapse distance, urgency, deadline, verification and used-item filters. Offer nearest, urgent and recent sorting. Preserve filters on return from a profile. Add a choice between individual needs and shelters grouped by organisation.

Use consistent images, restrained urgency labels, organisation name, locality, item, deadline and “I can help”. Make mobile cards compact enough to compare without excessive scrolling. Put secondary details on the profile. Use a segmented progress bar with text equivalents for received, promised or incoming, and open units.

For 30 blankets requested, 12 received and 16 promised, show “12 of 30 received”, “16 promised” and “2 open for donation”. Only 40% has arrived. Explain that 18 are physically outstanding. Avoid counting a promise again after pickup.

Query approved active records through AppSync, paginate and handle stale availability. Exclude expired, closed and unapproved records. If filled during browsing, explain and suggest alternatives.

Acceptance — Verify the example on desktop, mobile and with accessible labels. Check multiple needs for one shelter, empty results, pagination and a concurrent fulfilment.

Run relevant tests, type checks and build. Report what changed, evidence, remaining mock data and unverified AWS behaviour. Stop after M23 for review.
```

## M24 — Shelter and NGO profiles

```text
Implement M24 — Shelter and NGO profiles for Raahat (ary4t/raahat). Apply the master prompt. Preserve AWS Amplify Gen 2, Lambda, DynamoDB, role permissions and existing workflows.

Create distinct profiles with approved cover photography, organisation name, verifiable status, general location and a short explanation of whom the organisation serves. Use two columns on desktop with a sticky action panel for hours, delivery methods, directions and contribution. Stack content on mobile with an accessible action that never obscures information.

Shelters should show separate requirements with quantities, deadlines, urgency, acceptable condition, direct-delivery policy and eligible NGO partners. Each action must retain the selected requirement. NGOs should show accepted categories, capacity, opening hours, service areas and what happens after intake. Clearly separate a targeted contribution from general inventory that can be distributed later.

Read approved records through AppSync. Separate private S3 documents and public media. Offer reporting without exposing beneficiaries, private contacts or sensitive locations. Avoid unsupported reviews and badges.

Acceptance — A donor can decide whether five used blankets qualify, identify the receiving party, see permitted times and proceed with the correct destination. Check a full centre, closed shelter and protected address.

Run relevant tests, type checks and build. Report what changed, evidence, remaining mock data and unverified AWS behaviour. Stop after M24 for review.
```

# Phase 3 — Donation journey

## M25 — Contribution form and scheduling

```text
Implement M25 — Contribution form and scheduling for Raahat (ary4t/raahat). Apply the master prompt. Preserve AWS Amplify Gen 2, Lambda, DynamoDB, role permissions and existing workflows.

Build a four-step contribution form. Keep the selected shelter and item from the entry point. Offer Donate supplies and Help with delivery once. Route transport volunteers to open trips. Display the current step, back action and a compact summary. Preserve entered information through sign-in and recoverable errors.

Step 1 collects quantity and condition with accessible controls and inline validation. Respect used-item rules, sealed packaging, expiry and authorised recipients for food or medicine. Step 2 compares direct delivery and NGO drop-off with distance when known, hours, receiving party and onward responsibility. Step 3 offers Today, Tomorrow and upcoming dates. Compute slots in the destination timezone from opening hours, closures, capacity, lead time and current time. Suggest the earliest feasible slot. Step 4 reviews item, condition, quantity, destination, time and instructions.

Use Lambda to recheck time, capacity and demand at confirmation. Reserve atomically in DynamoDB and handle retries. Offer alternatives when a slot fills. Show reference, tracking and allowed change or cancellation actions. Label practice mode before starting.

Acceptance — At 3:03 PM India time, a 10 AM–1 PM appointment today must be unavailable even if the browser uses UTC. Test midnight, closed days, stale slots, two users competing for one appointment and resumption after sign-in.

Run relevant tests, type checks and build. Report what changed, evidence, remaining mock data and unverified AWS behaviour. Stop after M25 for review.
```

## M26 — Demand accounting, expiry and partial fulfilment

```text
Implement M26 — Demand accounting, expiry and partial fulfilment for Raahat (ary4t/raahat). Apply the master prompt. Preserve AWS Amplify Gen 2, Lambda, DynamoDB, role permissions and existing workflows.

Inspect shared workflow and dispatch calculations. Define outstanding physical need as max(0, requested minus confirmed receipts). Define open contribution capacity as max(0, outstanding minus unique active coverage). Coverage includes valid promises, reserved inventory and in-transit quantities earmarked for this request. Each unit occupies one stage at a time. General NGO inventory does not cover a request until assigned. Track disputed quantities separately with an explicit policy for releasing coverage.

Move coverage when a pledge becomes checked stock or changes hands. Release only the uncovered difference when a shortfall closes. Conditional writes must prevent repeated expiry or retries from releasing stock twice. Preserve surplus and rerouting when demand falls below incoming supply. Never silently discard stock.

Use separate deadlines for volunteer reservations and donor appointments with grace periods. EventBridge and Lambda should conditionally expire overdue work. Recheck deadlines on writes. DynamoDB TTL is for eventual cleanup. Keep auditable history.

Acceptance — Assert (received, incoming, open) after each event for 50 requested. Start (0,0,50). A promises 10 (0,10,40). B promises 20 (0,30,20). A delivers 8 and closes the remainder (8,20,22). B cancels (8,0,42). NGO assigns 15 (8,15,27). Pickup leaves counts unchanged. Receipt gives (23,0,27). Test expiry racing intake, duplicate submissions, disputes and demand cuts.

Run relevant tests, type checks and build. Report what changed, evidence, remaining mock data and unverified AWS behaviour. Stop after M26 for review.
```

# Phase 4 — Role dashboards

## M27 — Shelter dashboard

```text
Implement M27 — Shelter dashboard for Raahat (ary4t/raahat). Apply the master prompt. Preserve AWS Amplify Gen 2, Lambda, DynamoDB, role permissions and existing workflows.

Give a shelter manager Overview, My Requirements, Incoming Donations, Donation History, Notifications and Organisation Settings. Use a mobile menu and clear organisation identity. Place Request supplies beside the greeting. Show active needs, expected today and awaiting confirmation. Put the next urgent action above charts, for example “10 blankets have arrived — Confirm receipt”.

Build a guided request form for category, quantity, unit, condition, urgency, deadline, direct delivery and instructions. Allow edit, pause, close and controlled demand revision. Display received, incoming and open separately. Show unresolved excess if incoming quantities exceed revised demand.

For expected deliveries show time, quantity, permitted sender details and the next action. Prefill expected units and require confirmation of actual units. Record discrepancies, damage and missing items through the existing receipt and dispute functions. Support authorised offline donations with source and a unique operation ID so staff can record supplies received outside Raahat without inventing a donor.

Acceptance — Publish a request, receive part, record an external donation, reduce demand and close the need. Verify the public listing and dashboard agree after refresh. Prove a different shelter cannot change it. No routine task should require opening advanced dispatch.

Run relevant tests, type checks and build. Report what changed, evidence, remaining mock data and unverified AWS behaviour. Stop after M27 for review.
```

## M28 — Coordinator and NGO dashboard

```text
Implement M28 — Coordinator and NGO dashboard for Raahat (ary4t/raahat). Apply the master prompt. Preserve AWS Amplify Gen 2, Lambda, DynamoDB, role permissions and existing workflows.

Build Overview, Expected Donations, Inventory, Shelter Requests, Deliveries, Volunteers, Issues and Settings. Lead with today's appointments, uninspected items, unallocated stock, deliveries and unresolved issues. Put Receive donations and Arrange delivery within easy reach.

Let staff retrieve an appointment by reference and record accepted, rejected, damaged and missing counts. Only accepted stock is usable. Show inventory by category with Available, Reserved, In transit and Returned columns. Open history on demand. Keep returned stock pending inspection until approved.

Explain compatible matches in human terms such as “You have 30 blankets. Basera needs 20.” Support combining batches while retaining original references. Review allocations before confirmation. Choose NGO transport or volunteer request. Organise the delivery board by Awaiting pickup, In transit, Awaiting receipt and Completed.

Provide contextual actions for failed handovers, surplus routing, disputed counts and return checks. Finish shifts with a plain summary of remaining stock, unresolved issues and active trips. Preserve explicit acceptance by the incoming coordinator. Use existing AWS operations and permissions.

Acceptance — Accept 5 and 10 from separate donors, combine and allocate 12, verify 3 remain available, arrange pickup and carry an incomplete delivery into the next shift with traceable history.

Run relevant tests, type checks and build. Report what changed, evidence, remaining mock data and unverified AWS behaviour. Stop after M28 for review.
```

## M29 — Individual donor and volunteer dashboard

```text
Implement M29 — Individual donor and volunteer dashboard for Raahat (ary4t/raahat). Apply the master prompt. Preserve AWS Amplify Gen 2, Lambda, DynamoDB, role permissions and existing workflows.

Create a personal homepage with two equal actions, Donate supplies and Help with deliveries. Put upcoming appointments and assigned tasks before history. Keep My Donations and My Deliveries separate within a single account.

Donation cards show item, quantity, recipient, scheduled time, current status, instructions and Track. Direct contributions skip NGO-specific stages. For NGO routes, separate collection-centre acceptance from final shelter receipt. Show verified completed impact only.

Find Deliveries must show permitted pickup and destination information, approximate distance, duration, quantity, volume, vehicle suitability, time window and any approved reimbursement terms before acceptance. Clearly disclose unpaid opportunities. Avoid assuming transport is available. Preserve alternative direct and NGO routes.

Reserve trips conditionally with ownership and expiry. After acceptance, use one primary action per stage — Go to pickup, Confirm collection, Navigate or Complete handover. Allow release before pickup. After pickup provide delay reporting, unavailable recipient and coordinator assistance while preserving custody.

Acceptance — One account can donate without volunteering, then accept a separate trip. Verify only one of two volunteers can reserve it. Test cancellation before pickup, delayed handover after pickup and both timeline types.

Run relevant tests, type checks and build. Report what changed, evidence, remaining mock data and unverified AWS behaviour. Stop after M29 for review.
```

# Phase 5 — Trust and recovery

## M30 — Verified handovers and donation tracking

```text
Implement M30 — Verified handovers and donation tracking for Raahat (ary4t/raahat). Apply the master prompt. Preserve AWS Amplify Gen 2, Lambda, DynamoDB, role permissions and existing workflows.

Connect contribution, NGO intake, pickup and shelter receipt in a chronological timeline. Show expected item, quantity, sending party and recipient before each handover. Preserve existing read-only QR inspection. Scanning alone must never change stock.

Use backend-generated short-lived, single-use credentials scoped to the intended operation, contribution and authorised recipient. Verify identity and record actual counts through Lambda. Consume the credential and commit the handover conditionally together. Provide a controlled manual fallback for authorised staff with reason, actor and audit event. Avoid displaying private contact details or credentials in logs.

Give donors a time-stamped timeline from pledge to confirmed receipt. For pooled stock track quantities and allocations without claiming individual object identification. Split contributions can have multiple receipt events. Show a final acknowledgement with actual accepted quantity, organisation, completion date and reference. Keep volunteer movements and sensitive addresses private.

Acceptance — Test inspection without mutation, valid confirmation, expired or reused code, wrong recipient, network retry, manual fallback and a partial delivery. A donor can see only their authorised history.

Run relevant tests, type checks and build. Report what changed, evidence, remaining mock data and unverified AWS behaviour. Stop after M30 for review.
```

## M31 — Private notifications and activity

```text
Implement M31 — Private notifications and activity for Raahat (ary4t/raahat). Apply the master prompt. Preserve AWS Amplify Gen 2, Lambda, DynamoDB, role permissions and existing workflows.

Remove notification controls and preloaded personal messages for signed-out visitors. After login show an unread badge, an accessible panel, timestamps, relevant actions, grouping, individual read controls and Mark all read. Clear private state on account change and sign-out.

Generate notifications from confirmed backend events. Donors need confirmation, reminders, transfer and receipt status. Shelters need incoming deliveries, cancellations and receipt tasks. Coordinators need appointments, assignments and unresolved issues. Persist recipient, event ID, type, reference, timestamp, read state and safe destination in DynamoDB. Enforce ownership on reads, subscriptions and writes.

Use authenticated AppSync subscriptions where appropriate, backed by an initial query and reconnect refresh. Deduplicate events and scheduled reminders using stable IDs. Use EventBridge and Lambda for overdue tasks. Optional email requires preferences, approved costs and configured SES.

Acceptance — Test two accounts sharing one device. Verify no notification survives sign-out into someone else's session. Retry an event and reconnect after missing an update. Verify one notification and correct unread totals.

Run relevant tests, type checks and build. Report what changed, evidence, remaining mock data and unverified AWS behaviour. Stop after M31 for review.
```

## M32 — Exceptions and recovery

```text
Implement M32 — Exceptions and recovery for Raahat (ary4t/raahat). Apply the master prompt. Preserve AWS Amplify Gen 2, Lambda, DynamoDB, role permissions and existing workflows.

Surface M16 recovery rules only at the point where someone needs help. Give volunteers a Report a problem action with clear choices and a next step. Give coordinators a Problems requiring attention view ordered by urgency with owner, last event, safe alternatives and deadlines.

Expire a no-show after the appointment grace period without changing accepted stock. Permit pre-pickup reassignment. After collection preserve responsibility until a verified handover or supervised return. For a closed shelter record the issue, notify the coordinator, check reopening and departure cutoffs, then offer an authorised alternative, relay or return.

Record partial receipt, rejected items, damage and discrepancies separately. Require inspection before returning goods to available stock. Reassess excess after an external donation. Treat a phone report as unverified until confirmed. Keep shift carry-forward acceptance, event exports and reconciliation consistent.

Acceptance — Rehearse 6 of 10 accepted, donor no-show, volunteer cancellation before and after pickup, closed shelter, changed need, damaged return, competing claims and interrupted confirmation. Verify the owner, next action and accounting for every unit after each event.

Run relevant tests, type checks and build. Report what changed, evidence, remaining mock data and unverified AWS behaviour. Stop after M32 for review.
```

# Phase 6 — AWS engineering

## M33 — Explainable supply matching

```text
Implement M33 — Explainable supply matching for Raahat (ary4t/raahat). Apply the master prompt. Preserve AWS Amplify Gen 2, Lambda, DynamoDB, role permissions and existing workflows.

Extend existing priority and compatibility logic using Lambda and indexed DynamoDB candidates. Exclude incompatible items, sizes, conditions, unavailable receivers, impossible deadlines and unsuitable transport before ranking. Use current open demand, severity, deadline, unmet proportion, distance, delivery feasibility and historical service gaps. Document configurable weights and deterministic tie-breaking. Explain missing distance data. Describe the method as rules-based ranking.

Present coordinator recommendations with plain reasons and a reviewable breakdown. With 50 blankets suggest 20 to Basera and 15 to Umeed only when compatible and needed, leaving 15 available. Require approval and revalidate versions and counts on commit. Keep a clear stock history and support permitted splits.

For a mid-route demand reduction, show the volunteer the old plan, new destinations, quantities, additional travel and what happens if they decline. Preserve original custody until acceptance. A stale preview must trigger refresh before changes are applied.

Acceptance — Start with 20 travelling to A. A revises demand to 5. B needs 18. Recommend 5 and 15. Confirm B still has 3 open. Change B between preview and acceptance and verify stale rejection. Repeat with no feasible alternative and preserve all 20.

Run relevant tests, type checks and build. Report what changed, evidence, remaining mock data and unverified AWS behaviour. Stop after M33 for review.
```

## M34 — AWS reliability and monitoring

```text
Implement M34 — AWS reliability and monitoring for Raahat (ary4t/raahat). Apply the master prompt. Preserve AWS Amplify Gen 2, Lambda, DynamoDB, role permissions and existing workflows.

Review Amplify Gen 2 definitions and environment outputs. Document development, demo and production setup, permissions, sandbox commands, region, secrets handling and expected costs. Identify manual dependencies. Keep secrets out of source. Define resource limits, cost monitoring and an approval step before enabling paid infrastructure.

Inspect DynamoDB access patterns, indexes, record growth, hot keys, pagination and transaction limits. Estimate demonstration capacity and document when ledger partitioning becomes necessary. Verify idempotency for commitments, intake, allocations, pickup, receipt and return. Preserve existing recovery and backup settings.

Emit structured Lambda logs with operation IDs, type, timing and outcome. Exclude personal data, private documents and verification secrets. Configure CloudWatch metrics and appropriate alarms for errors, throttling, repeated transaction failures, scheduler failures and latency. Provide a restricted summary of overdue appointments, unresolved deliveries and sync failures.

Cache drafts and clearly dated read-only data offline. Block stale writes until refreshed. On reconnection reconcile uncertain operations using the original operation ID.

Acceptance — Demonstrate a retry without duplicate stock and a stale device recovering safely. Show a redacted log and monitoring evidence in an approved environment, or label those checks pending. Document rollback and cleanup.

Run relevant tests, type checks and build. Report what changed, evidence, remaining mock data and unverified AWS behaviour. Stop after M34 for review.
```

# Phase 7 — Quality and submission

## M35 — Accessible bilingual mobile experience

```text
Implement M35 — Accessible bilingual mobile experience for Raahat (ary4t/raahat). Apply the master prompt. Preserve AWS Amplify Gen 2, Lambda, DynamoDB, role permissions and existing workflows.

Review every public page, form, dashboard and task at 320, 360, 390, 768, 1024 and desktop widths. Check touch targets, card density, keyboard opening, reachable primary actions and overlays. Replace wide tables with accessible mobile summaries where appropriate. Keep important actions visible without obscuring content.

Check heading order, focus management, keyboard access, contrast, form labels, screen-reader announcements, text equivalents for progress, error recovery and reduced motion. Complete Hindi and English translations including auth errors, statuses, notifications, recovery steps and receipts. Use destination-local dates and times, readable quantities and translated labels that can wrap.

Optimise community photos, responsive image sizes and route-level loading. Keep advanced dispatch code out of the initial public route where possible. Compare before and after bundle sizes. Test slow connections, cached views, temporary outages and retries.

Acceptance — Walk through discovering blankets, scheduling a donation and confirming a delivery in both languages. Provide mobile and desktop captures, keyboard findings, remaining untranslated strings and measured performance changes.

Run relevant tests, type checks and build. Report what changed, evidence, remaining mock data and unverified AWS behaviour. Stop after M35 for review.
```

## M36 — Maintainable components and domain boundaries

```text
Implement M36 — Maintainable components and domain boundaries for Raahat (ary4t/raahat). Apply the master prompt. Preserve AWS Amplify Gen 2, Lambda, DynamoDB, role permissions and existing workflows.

Review DispatchPlanControls.tsx, HeroStage.tsx, dispatch-ledger.ts, platform-store.tsx and DispatchWorkspacePage.tsx. Identify responsibilities and add characterisation tests before extracting logic. Preserve public interfaces, transactions and observable behaviour. Keep visual redesign separate from refactoring.

Extract coherent domains for contributions, intake, demand revision, inventory, delivery assignments, handover verification, recovery, shift operations, matching and reporting. Separate React views from hooks and data access. Share pure quantity rules in the workflow package. Lambda retains final authority. Keep operations that must commit together within the same transactional boundary.

Use a structure consistent with the current repository. Suggested areas under apps/web/src include components/ui and navigation, features for authentication, organisations, requirements, contributions, dispatch and notifications, pages grouped by role, and services, hooks, types and styles. Avoid moving files solely for appearance. Delete obsolete paths only after proving they are unused.

Acceptance — Run regression checks after each extraction. Compare representative event histories before and after. Document module ownership and where a future contributor would edit the donation form, receipt rules and dashboard without changing unrelated code.

Run relevant tests, type checks and build. Report what changed, evidence, remaining mock data and unverified AWS behaviour. Stop after M36 for review.
```

## M37 — Independent end-to-end AWS verification

```text
Implement M37 — Independent end-to-end AWS verification for Raahat (ary4t/raahat). Apply the master prompt. Preserve AWS Amplify Gen 2, Lambda, DynamoDB, role permissions and existing workflows.

Preserve all existing tests and add Playwright journeys with independent browser contexts, separate accounts and no shared localStorage. Use an isolated authorised development environment for AWS checks and uniquely named fixtures. Avoid real beneficiary information. Keep unit, mocked, browser and deployed AWS results separate.

Run the four-account scenario. A shelter publishes 50 blankets. A donor promises 20, leaving 30 open. An NGO accepts 18 and closes the 2-unit shortfall. Confirm 32 open, 18 covered and zero received by the shelter. A volunteer picks up 18. The shelter confirms 18. Verify 50 requested, 18 received, 0 incoming and 32 open on every relevant account. Refresh and sign out and in again. Verify persistence and redacted AppSync, Lambda and DynamoDB evidence.

Repeat with direct delivery, competing commitments, duplicate requests, partial acceptance, expired appointments, cancellation, disputes, changed demand, closed gates and interrupted connectivity. Verify public users cannot see private records and unrelated organisations cannot change someone else's inventory. Test the final-state invariants, not just success banners.

Acceptance — Produce a matrix with scenario, expected and observed results, environment, evidence and unresolved defects. If cloud access is absent, mark the AWS journey unverified and report the exact dependency. Never infer deployment success from passing local tests.

Run relevant tests, type checks and build. Report what changed, evidence, remaining mock data and unverified AWS behaviour. Stop after M37 for review.
```

## M38 — Deployment, documentation and hackathon presentation

```text
Implement M38 — Deployment, documentation and hackathon presentation for Raahat (ary4t/raahat). Apply the master prompt. Preserve AWS Amplify Gen 2, Lambda, DynamoDB, role permissions and existing workflows.

Check the current official event rules for deadline, repository visibility, video length, write-up, AWS requirements and AI disclosure. Record the source and date checked. Update the README to reflect verified features and current limitations. Start with uneven distribution and changing demand. Follow with the three participant roles, two donation paths, setup, tests, demonstration and recovery.

Include screenshots of discovery, donation, each dashboard and tracking. Draw the AWS architecture. Explain Amplify Gen 2 infrastructure and hosting, Cognito identity, AppSync APIs, Lambda validation and rerouting, DynamoDB transactions and any supporting services actually used. Document environment setup, seed data, demo accounts without credentials, rollback, cleanup and known limitations.

Prepare a timed demonstration using the schedule below if the rules still permit it. Use fictional fixtures in an approved environment. Record a real successful operation and show redacted Lambda and DynamoDB evidence. Distinguish a deployed walkthrough from a local simulation. Never expose keys, tokens, personal data or private account details.

Acceptance — Produce a readiness report covering build, tests, deployment URL if available, AWS evidence, limitations, video script, submission materials and remaining approvals. Rehearse the flow with a fresh session. Do not publish or submit externally without permission.

Run relevant tests, type checks and build. Report what changed, evidence, remaining mock data and unverified AWS behaviour. Stop after M38 for review.
```

## Demo script for M38 · 2 minutes 58 seconds

Use only if the current rules allow this duration. Keep M37's basic test separate from this rerouting variant.

| Time | Show and explain |
|---|---|
| 0:00–0:15 | Two shelters need blankets. A change while a volunteer is travelling could send supplies to the wrong place. |
| 0:15–0:35 | Shelter A requests 50 blankets. Shelter B already needs 18. |
| 0:35–0:55 | A donor finds A and promises 20. Show 30 open, zero received. |
| 0:55–1:15 | An NGO accepts 18 and closes the shortfall. A has 32 open. |
| 1:15–1:35 | A volunteer collects 18. No extra units are deducted. |
| 1:35–1:55 | A revises its total request to 5 before receiving any of this shipment. Explain why 13 are now surplus. |
| 1:55–2:15 | Preview 5 for A and 13 for B. The volunteer accepts the revised plan. |
| 2:15–2:30 | Confirm both receipts. A is fulfilled, B still needs 5. All 18 are accounted for. |
| 2:30–2:50 | Show Amplify deployment, an AppSync operation, redacted Lambda execution and a matching DynamoDB change. |
| 2:50–2:58 | Close with the outcome. One trip met changing needs at two shelters. |

## Reusable review request

```text
Review only the milestone just implemented. Compare the result with its acceptance paragraph. Give me the exact test steps, accounts, screens and expected numbers. Mark each check passed, failed or unverified. Separate demo behaviour from AWS evidence. Identify the highest-risk remaining issue and any decisions I need to make. Do not start another milestone.
```
