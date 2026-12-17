# Raahat

**Get donated relief supplies from a collection point to night shelters that need them, even when demand changes mid-route.**

Raahat is a winter relief dispatch prototype for [WeMakeDevs Winter Hacks](https://www.wemakedevs.org/aws/winter). A coordinator registers stock, a volunteer claims and collects it, and the shelter confirms what actually arrived.

[Run locally](#run-locally) · [AWS sandbox](#aws-sandbox) · [Demo scenario](#demo-scenario) · [Architecture](#architecture)

## What works today

| Flow | What you can verify |
| --- | --- |
| Local web demo | Register, request, claim, pick up and confirm receipt across winter relief categories (blankets, thermal mats, hot meals, ration kits, jackets, medical kits). |
| Backend dispatch | Scoped Cognito roles, concurrent claim protection and retry-safe writes. |
| Web & API rerouting | Revise shelter demand in transit, preview and accept a split with stale-plan refresh, and confirm each shelter’s delivery independently. |

The web workspace now covers both single-route runs and mid-route demand revision / split deliveries. Live AWS sandbox deployment and end-to-end AWS walkthrough are next (M5).

## Run locally

Use Node.js **22.18+** and run these commands from the repository root.

```sh
npm ci
npm run dev
```

Open the URL Vite prints. In **Live Dispatch**, choose a supply category and quantity (e.g. 20 blankets, meal packs, or jackets) at the collection point, open a matching request at the shelter, claim and collect as a volunteer, then confirm receipt at the shelter. The run ends with **all units received and zero incoming**. Refreshing resets the simulation.

```sh
npm test          # Shared workflow and backend handler tests
npm run typecheck # Amplify backend TypeScript
npm run build     # Frontend TypeScript and Vite output in apps/web/dist
```

## AWS sandbox

With an AWS development profile configured for the intended account and region, run this from the repository root. Replace `raahat-dev` with the profile name.

```sh
npm run sandbox -- --profile raahat-dev
```

This provisions an Amplify Gen 2 sandbox and writes its client configuration to `apps/web/amplify_outputs.json`. The generated file stays local. [Amplify sandbox documentation](https://docs.amplify.aws/react/deploy-and-host/sandbox-environments/features/)

Invite a coordinator, two volunteers, and one manager for each shelter in the sandbox Cognito user pool. Assign their groups using the [AWS sandbox guide](docs/aws-sandbox.md#sandbox). Start or restart the web app with `npm run dev`. After sign-in, **AWS sandbox** indicates the connected mode.

## Demo scenario

A volunteer picks up 20 blankets for Shelter A. While they are on the road, A reduces its request to 5. Shelter B has requested 18.

| Moment | With volunteer | A received | B received | B still needs |
| --- | ---: | ---: | ---: | ---: |
| A reduces demand | 20 | 0 | 0 | 18 |
| Volunteer previews the split | 20 | 0 | 0 | 18 |
| Volunteer accepts 5 for A and 15 for B | 20 | 0 | 0 | 3 |
| A confirms its portion | 15 | 5 | 0 | 3 |
| B confirms its portion | 0 | 5 | 15 | 3 |

The backend rejects an outdated preview if another write changes the ledger before acceptance. The volunteer keeps custody of the original bundle until a plan commits. [API walkthrough](docs/aws-sandbox.md#preview-and-accept-a-split)

## Architecture

```mermaid
flowchart LR
    Web["React and Vite"] -->|sign in| Cognito["Amazon Cognito"]
    Web -->|queries and commands| AppSync["AWS AppSync"]
    AppSync --> Lambda["AWS Lambda"]
    Lambda -->|versioned ledger and operation receipt| DynamoDB["Amazon DynamoDB"]
    Rules["Shared TypeScript workflow"] -.-> Web
    Rules -.-> Lambda
```

| Directory | Responsibility |
| --- | --- |
| [apps/web](apps/web) | React dispatch workspace, local simulation and authenticated API client |
| [apps/backend](apps/backend) | Amplify resources, Lambda dispatch rules and transaction tests |
| [packages/workflow](packages/workflow) | Shared stock transitions and quantity rules tested independently |

A claim checks the shelter’s remaining demand and writes the updated ledger and operation receipt in one DynamoDB transaction. A conditional ledger version lets only one of two competing writes commit. Retrying with the original operation ID returns the saved outcome. The demo uses two fixture collection points and shelters with a bounded event ledger.

## Winter Hacks submission

Submit once per team on the event’s submission form by **Sunday, December 20, 2026, at midnight IST**. Include a public GitHub repository, a public or unlisted YouTube demo **under three minutes** that shows AWS in use, and a short write-up covering the problem, what you built and where AWS fits. List AI tools used in the write-up. [Event schedule](https://www.wemakedevs.org/aws/winter) · [Official submission rules](https://www.wemakedevs.org/aws/winter/rules)

## Credits

Developed for [WeMakeDevs Winter Hacks](https://www.wemakedevs.org/aws/winter) (Winter & Festive Season open brief on AWS). AI coding assistants (OpenAI Codex and Antigravity) assisted with development and documentation. Attribution from the frontend is preserved in [the Motion Primitives license notice](apps/web/MOTION-PRIMITIVES-LICENSE.md).
