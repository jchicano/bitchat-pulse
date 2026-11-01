# Plan — bitchat-pulse

| # | Prompt | Goal | Status |
|---|--------|------|--------|
| 0 | prompts/00-verificacion.md | Baseline + tooling check | Done |
| 1 | prompts/01-colector-sondeo.md | Collector + probe + classifier + CLI | Verified by supervisor (2026-11-01): npm ci, npm test (114), npm run typecheck OK |
| 2 | prompts/02-deteccion.md | Peak detection with health gating (docs/DETECTION.md) | Supervisor approved (2026-11-01) |
| 3 | prompts/03-exportacion.md | Exporter + schemas + real examples (docs/DATA_CONTRACT.md) | Implemented, 183 tests |
| 4 | prompts/04-despliegue-colector.md | serve + /healthz + /data + backups + Docker/compose + docs/DEPLOY.md | Implemented, tested locally (202 tests) |
| 5 | prompts/05-frontend.md | Static web Vite+TS+MapLibre (semaphore, map, timeline) | Implemented (03c5659), built, 6 tests |
| 6 | prompts/06-ci-cd.md | GitHub Actions + Cloudflare Pages, Dependabot, security headers | Implemented (f930683): CI Node 20/22, Pages deploy with previews, _headers, RELEASE.md |
| 7 | prompts/07-pulido.md | README, LICENSE, CONTRIBUTING, SECURITY, privacy/reliability/post docs | Implemented (34fdf3f): README, MIT, analysis docs |

## Rules
- No phase transition without supervisor running acceptance criteria
- At start of phase, re-read AGENTS.md, DECISIONS.md, FACTS.md and artifacts from previous phase
- If contradicts FACTS.md, stop and report

## Order note (P-013)
Phase 4 can be moved up right after phase 1 to accumulate history while building rest.
