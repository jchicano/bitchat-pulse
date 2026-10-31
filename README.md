# bitchat-pulse (no oficial)

Monitor **pasivo** de relays de Bitchat: agregados de actividad por geohash y
semáforo de salud de relays (OK / DEGRADADO / DOWN / INCOMPATIBLE / SILENCIOSO).
Sin relación con Bitchat ni con su autor. Solo agregados: nunca contenido,
pubkeys, nicks ni ids de evento. Nunca publica eventos.

**Estado**: fase 0 (verificación) aprobada el 2026-10-31; fase 1 (colector +
sondeo + clasificador + CLI) implementada, pendiente de aprobación del supervisor.

## Arranque rápido

```bash
npm ci
npm test                              # 114 tests (clasificador, prober, privacidad…)
npm run probe -- --limit 12           # sondea 12 relays reales y los clasifica
npm run status                        # tabla de estados
npm run collect -- --limit 20         # escucha pasiva, agregados cada 5 s
```

Documentación: `collector/README.md` (arquitectura, privacidad, límites),
`FACTS.md` (hechos verificados con fuente), `DECISIONS.md` (D-001…D-011
confirmadas; P-017…P-024 propuestas de fase 1), `config/RELAYS.md`
(procedencia de la lista de relays, D-009), `docs/PLAN.md` (fases).

## English

Unofficial, read-only Bitchat relay monitor. TypeScript monorepo (`collector/`,
`web/` later): passive subscriptions to kinds 20000/20001, SQLite storage of
**aggregates only** (relay, geohash truncated to 5, 5-minute bucket, kind,
count), a NIP-11 + WebSocket/EOSE prober and a pure five-state health
classifier. `npm test` runs 114 tests, including a privacy test that fails if
any table ever stores message content, pubkeys, nicknames or event ids.
