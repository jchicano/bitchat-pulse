# bitchat-pulse

[![CI](https://github.com/jchicano/bitchat-pulse/actions/workflows/ci.yml/badge.svg)](https://github.com/jchicano/bitchat-pulse/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**Unofficial, privacy-first passive monitor for Bitchat relays.** Aggregates only — no message content, pubkeys, nicks, or event IDs.

## Screenshots

![Activity map with clustered geohash cells](docs/screenshots/map-activity.png)
*Activity by geohash cell, clustered — click a group to zoom in.*

![Relay locations with status colors](docs/screenshots/map-relays.png)
*Relay locations, colored by status (approximate/unverified).*

![Relay status table with filters and pagination](docs/screenshots/relay-table.png)
*Relay status table with status filter, search and pagination.*

## What is this?
bitchat-pulse passively observes Bitchat Nostr events (kinds 20000/20001) from relays, classifies relay health, detects activity peaks by geohash (truncated to ≤5), and exports public JSON consumed by a static frontend. Read-only, no publishing.

## Features
- **Relay health semaphore**: OK / DEGRADADO / DOWN / INCOMPATIBLE / SILENCIOSO with latency, history, reasons
- **Activity by geohash cell**: 24h hourly + 7d daily series, only cells with K≥5
- **Anomaly detection**: conclusive peaks with gating by relay health
- **Public JSON export**: contract in `docs/DATA_CONTRACT.md`, schemas + examples
- **Static frontend**: Vite + TypeScript + MapLibre GL, accessible, responsive, dark mode, no analytics/cookies
- **Deployable**: Docker multi-stage non-root, `/healthz`, backups, Cloudflare Pages CI/CD

## Architecture
```mermaid
graph LR
  R[Relays] --> C[Collector\npassive subscribe]
  C --> DB[(SQLite\naggregates only)]
  DB --> E[Exporter\nJSON]
  E --> S[serve\n/healthz /data]
  S --> W[Web\nVite+MapLibre]
  S --> D[Docker/Pages]
```

## Quick Start

### Prerequisites
- Node.js 22+ (pinned in `.nvmrc`; `better-sqlite3@13` requires Node ≥ 22)
- npm

### Install & test
```bash
npm ci
npm run typecheck
npm test
npm run build
```

### Run locally
```bash
# Collector
cd collector
npm run dev

# Export data
npm run export

# Serve (healthz + static /data)
npm run serve

# Frontend
cd web
npm ci --legacy-peer-deps
npm run dev  # http://localhost:5173
```

### Docker
```bash
docker compose up -d --build
curl http://127.0.0.1:8080/healthz
curl http://127.0.0.1:8080/data/meta.json
```

See [docs/DEPLOY.md](docs/DEPLOY.md) for details.

## Privacy
- **No personal data**: never store message content, public keys, nicks, event IDs, or signatures
- **Aggregates only**: counts, latencies, states
- **Geohash truncation**: max precision 5 (configurable)
- **K-anonymity gate**: cells with K<5 not published
- **Read-only**: no publishing to relays
- **Local-first**: data stays in SQLite, only aggregates exported

See [docs/PRIVACY_ANALYSIS.md](docs/PRIVACY_ANALYSIS.md).

## Limits & Notes
- Unofficial project, not affiliated with Bitchat or its author
- Nothing assumed about protocol — see [FACTS.md](FACTS.md)
- Public data contract: [docs/DATA_CONTRACT.md](docs/DATA_CONTRACT.md)
- Decisions: [DECISIONS.md](DECISIONS.md)

## License
[MIT](LICENSE) — see also [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

## Community
- [Contributing](CONTRIBUTING.md) · [Code of Conduct](CODE_OF_CONDUCT.md) · [Security](SECURITY.md)
- Cite this project: [CITATION.cff](CITATION.cff)

## Suggested Topics
`nostr`, `bitchat`, `geohash`, `relay-monitoring`, `observability`, `privacy`, `aggregates`, `maplibre`
