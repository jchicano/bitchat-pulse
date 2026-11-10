# Release & Deployment

## Overview
- **Collector**: deployed via Docker (`docker compose`) on VPS or Fly.io (see [DEPLOY.md](DEPLOY.md))
- **Frontend**: deployed to Cloudflare Pages via GitHub Actions

## Prerequisites
Supervisor must configure these secrets/variables in GitHub (no values in repo):

### GitHub Secrets
- `CLOUDFLARE_API_TOKEN` - Cloudflare API token with "Cloudflare Pages: Edit" permission
- `CLOUDFLARE_ACCOUNT_ID` - Cloudflare account ID

### GitHub Variables (Settings > Secrets and variables > Actions > Variables)
- `CF_PAGES_PROJECT_NAME` - Cloudflare Pages project name (default: `bitchat-pulse`)
- `VITE_DATA_BASE` - Public URL to data JSON (default: `/data`). Can be absolute URL if data hosted separately.

## Setup

### 1. Cloudflare Pages
1. Create a Pages project in Cloudflare dashboard
2. Note project name and account ID
3. Add secrets/variables to GitHub repo

### 2. GitHub Actions
Workflows in `.github/workflows/`:
- `ci.yml` - Runs on PR/push to master: typecheck, tests, build for collector and web (Node 20, 22)
- `deploy-pages.yml` - Deploys web to Cloudflare Pages on push to master and PRs (previews)

### 3. Frontend deployment
1. Push to `main` → builds `web/` and deploys to production
2. Open PR → creates preview deployment
3. Frontend fetches JSON from `VITE_DATA_BASE` (default `/data`)

### 4. Security headers
Headers configured in `web/public/_headers` for Cloudflare Pages:
- CSP restricts sources, allows OpenFreeMap tiles (`tiles.openfreemap.org` in `img-src`, `font-src`, `connect-src`); no `unsafe-inline`
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy` disables camera/mic/geolocation
- Long cache for assets, short cache for JSON

## Data hosting
Options:
1. **Same origin**: Serve `/data/*.json` from collector (`serve` exposes `/data/*`) behind same domain/proxy
2. **Separate**: Host JSON on R2/bucket and set `VITE_DATA_BASE` to absolute URL

## Verification
- [ ] CI passes on PR
- [ ] Preview deployment works
- [ ] Production deployment works
- [ ] Headers present (check with curl/browser devtools)
- [ ] No console errors, map loads
- [ ] Data displays correctly

## Dependabot
Configured for npm (root, collector, web) and GitHub Actions, weekly updates.

## Notes
- No secrets in repository
- Frontend is static only, no server-side code
- Map tiles: OpenFreeMap dark style (`tiles.openfreemap.org/styles/dark`), OSM + OpenMapTiles attribution, no API key, no quotas. See Q-012 in `docs/OPEN_QUESTIONS.md`.
