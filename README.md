# Raven Web

SvelteKit static SPA frontend for Raven (`raven.chronosirius.xyz`).

## Local development

```sh
cp .env.example .env
npm ci
npm run dev -- --host localhost --port 5173
```

## Checks & build

```sh
npm test
npm run check
npm run build
```

## Releases

`RELEASE` holds one integer. Every PR into `main` bumps it by exactly 1 (the `Release bump` workflow fails otherwise). The build version is `r<RELEASE>-<sha12>-<BUILD_ID>`, which `/_app/version.json` serves, so installed apps can tell how far behind they are.

Every API call carries the release in its `Accept` header (`Accept: application/json; raven-release=<n>`). `Accept` is CORS-safelisted, so this adds no preflight request, and a server that doesn't know the parameter ignores it. The server answers `426 client_too_old` for a release below its `MIN_WEB_RELEASE`.

## Vercel deployment

Deploy as a purely static SPA (zero serverless functions; the browser talks directly to the Raven API with credentialed CORS):

- **Framework Preset:** SvelteKit / Other (static)
- **Root Directory:** `.`
- **Build Command:** `npm run build`
- **Output Directory:** `build`
- **Environment Variable:** `VITE_API_BASE_URL=https://raven-api.chronosirius.xyz`
