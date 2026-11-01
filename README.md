# bitchat-pulse (no oficial)

Monitor **pasivo** de relays de Bitchat: agregados de actividad por geohash,
semáforo de salud de relays (OK / DEGRADADO / DOWN / INCOMPATIBLE / SILENCIOSO) y
detección de picos de actividad con *gating* por salud. Sin relación con Bitchat
ni con su autor. Solo agregados: nunca contenido, pubkeys, nicks ni ids de
evento. Nunca publica eventos.

**Estado**: fase 0 aprobada (2026-10-31); fase 1 verificada por el supervisor
(2026-11-01); fase 2 aprobada (2026-11-01) y documentada en `docs/DETECTION.md`;
fase 3 implementada (exportación pública, pendiente de verificación); fase 4
implementada (servidor, healthz, backups y Docker), con Docker/despliegue
pendientes de verificación por el supervisor.

## Arranque rápido

```bash
npm ci
npm test                              # 202 tests (clasificador, detección, exportación, HTTP, backups, privacidad…)
npm run probe -- --limit 12           # sondea 12 relays reales y los clasifica
npm run status                        # tabla de estados
npm run collect -- --limit 20         # escucha pasiva, agregados cada 5 s
npm run detect -- --since 7d          # picos por geohash (EWMA + z-score + gating)
npm run anomalies -- --last 24h       # candidatos guardados
npm run backtest -- --synthetic       # banco etiquetado y determinista
npm run export                        # JSON públicos en public-data/ (solo agregados)
npm run backup                        # copia online de SQLite con retención
npm run serve                         # HTTP /healthz + /data, sondeo, export y backups
```

Documentación: `collector/README.md` (arquitectura, privacidad, límites),
`docs/DETECTION.md` (modelo de detección, backtest y falsos positivos),
`docs/DATA_CONTRACT.md` (contrato de los JSON públicos y ejemplos),
`docs/DEPLOY.md` (Docker, VPS, Fly.io, healthz y restauración de backups),
`FACTS.md` (hechos verificados con fuente), `DECISIONS.md` (D-001…D-011
confirmadas; P-003…P-013 y P-017…P-035 confirmadas el 2026-11-01), `config/RELAYS.md` (procedencia de la
lista de relays, D-009), `docs/PLAN.md` (fases).

## English

Unofficial, read-only Bitchat relay monitor. TypeScript monorepo (`collector/`,
`web/` later): passive subscriptions to kinds 20000/20001, SQLite storage of
**aggregates only** (relay, geohash truncated to 5, 5-minute bucket, kind,
count), a NIP-11 + WebSocket/EOSE prober, a pure five-state health classifier,
and EWMA/z-score peak detection per geohash cell with health gating (peaks
during a degraded/down/silent relay window are stored as inconclusive, never
published). `export` writes four versioned, schema-validated JSON files for the
static frontend (relay status + 24h segments, hourly/daily activity per geohash
cell, conclusive peaks, metadata) with K-anonymous cells and atomic writes.
`serve` is the single deployment process: it exposes `/healthz` and only the
four public JSON files, runs probe/export/backup loops and supervises `collect`
as a child; Docker and Fly.io instructions live in `docs/DEPLOY.md`. `npm test`
runs 202 tests, including privacy tests that fail if any table or exported file
stores message content, pubkeys, nicknames or event ids.
