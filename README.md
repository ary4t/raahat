# Raahat frontend

Raahat tracks a blanket bundle through stock registration, a shelter request, volunteer pickup and receipt confirmation. The React app supports a local simulation and an authenticated AWS sandbox.

## Run locally

Use Node.js 22.18 or newer. From this repository's root, run:

```sh
npm ci
npm test
npm run dev
```

Open the URL printed by Vite. In **Live Dispatch**, register 20 blankets in the Collection point workspace, request 20 in Shelter, claim and collect in Volunteer, then confirm receipt in Shelter. Expect 20 received and zero incoming. Refreshing resets the local simulation.

`npm run build` checks TypeScript and produces the production bundle in `dist/`.

## Connect the AWS sandbox

Follow the [backend sandbox setup](https://github.com/ary4t/raahat-backend#sandbox). Copy the sandbox's generated `amplify_outputs.json` to this repository's root and restart Vite. The file is ignored by Git. Sign in with an invited demo account and look for **AWS sandbox**.

The current Live Dispatch workspace targets bundle `BR-001` and Shelter A. The backend's demand revision and split operations are available through its API. Their frontend controls are pending.
