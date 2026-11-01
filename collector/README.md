# bitchat-pulse — collector (fases 1–4)

Colector **pasivo**, sonda de salud de relays, semáforo de 5 estados y detección
de picos de actividad para los canales por geohash de Bitchat. Proyecto **NO
oficial**, sin relación con Bitchat ni con su autor.

- `collect`: suscripciones `REQ` de solo lectura (kinds **20000/20001**, FACTS.md H-1)
  y agregados por `(relay, geohash≤5, ventana de 5 min, kind)`.
- `probe`: documento **NIP-11** + WebSocket (tiempo de handshake, `REQ limit 1`,
  tiempo hasta **EOSE**, motivos `CLOSED`/`NOTICE`).
- `status`: tabla con el último estado de cada relay.
- `detect`: línea base EWMA por `(celda, día de la semana, hora)`, z-score y
  *gating* por salud; guarda picos y candidatos no concluyentes.
- `anomalies`: lista los candidatos guardados.
- `backtest`: banco sintético etiquetado o informe honesto de los datos reales
  (sin precisión inventada).
- `export`: escribe los cuatro JSON públicos (`meta`, `status`, `activity`,
  `anomalies`) con escritura atómica; contrato en `docs/DATA_CONTRACT.md`.
- `backup`: copia online de SQLite con retención configurable.
- `serve`: proceso de despliegue; HTTP (`/healthz`, `/data/*`), sondeo,
  exportación y backups periódicos, y `collect` supervisado como hijo.

## Uso

```bash
npm install
npm test                                   # 202 tests
npm run probe -- --limit 12                # sondea 12 relays y clasifica
npm run status                             # tabla de estados (327 relays si sondeaste todos)
npm run collect -- --limit 20              # escucha pasiva (Ctrl-C para parar)
npm run collect -- --relay wss://nos.lol,wss://yabu.me --duration-seconds 90
npm run probe                              # flota completa: 327 endpoints
npm run status -- --json --limit 5
npm run detect -- --since 7d               # evalúa ventanas y guarda candidatos
npm run detect -- --since 7d --dry-run     # solo informa, no escribe
npm run anomalies -- --last 24h            # picos y no concluyentes guardados
npm run backtest -- --synthetic            # banco etiquetado y determinista
npm run backtest -- --since 14d            # cobertura + salidas sobre datos reales
npm run export                             # JSON públicos en public-data/
npm run export -- --out examples           # instantánea de ejemplo (ruta relativa a la raíz)
npm run export -- --every 300              # bucle cada 5 min (Ctrl-C para parar)
npm run backup                             # copia de SQLite + retención
npm run serve                              # despliegue: HTTP + sondeo + export + backups
npm run serve -- --limit 12 --no-probe     # prueba corta sin red de sondeo
```

```bash
npm run detect -- --since 7d --reset       # borra el rango y recalcula
npm run anomalies -- --last 7d --state pico --json
```

Configuración: `config/thresholds.json` (local, ignorada por git) o, si no existe,
`config/thresholds.example.json`. **Ningún umbral está en el código**: falta una
clave y el arranque falla. Variables de entorno: `PULSE_CONFIG`, `PULSE_DB`,
`PULSE_LOG_LEVEL=debug|info|warn|error`. En despliegue, `serve` añade
`PULSE_PUBLIC_DIR`, `PULSE_BACKUP_DIR`, `PULSE_HOST`, `PULSE_PORT` y
`PULSE_CORS_ORIGIN` (ver [`docs/DEPLOY.md`](../docs/DEPLOY.md)). Base de datos
por defecto: `collector/data/pulse.db` (ignorada por git).

## Arquitectura

```
config/online_relays_gps.csv (D-009, versionado, sin fetch en runtime)
        │  collector/src/relays.ts  (normaliza a wss://, dedup, + relay.damus.io)
        ▼
 ┌─────────────┐   EVENT (solo kind/created_at/g)   ┌──────────────┐
 │ Subscription│ ─────────────────────────────────▶ │  Aggregator  │──┐
 │ Client      │   dedupe LRU en memoria (nunca     │ bucket 5 min │  │ flush
 │ (1 por relay)│   persistido), backoff exponencial │ geohash ≤ 5  │  ▼
 └─────────────┘                                    └──────────────┘ ┌────────┐
 ┌─────────────┐   NIP-11 + WS/EOSE (probeRelay)    ┌────────────┐   │ SQLite │
 │   prober    │ ─────────────────────────────────▶ │  evaluate  │──▶│ Store  │
 └─────────────┘                                    │  + classify│   │ 5 tablas│
                                                    └────────────┘   └────────┘
                                                           ▲              │
 ┌─────────────┐                                            │              ▼
 │ CLI status  │ ◀──────────────────────────────────────────┴────────  tabla
 └─────────────┘
 ┌─────────────┐   ventanas + historial de salud    ┌────────────┐
 │ CLI detect  │ ─────────────────────────────────▶ │  baseline  │
 └─────────────┘                                    │  + detector│
 ┌──────────────┐                                    │  + gating  │
 │ CLI anomalies│ ◀───────────────────────────────── └────────────┘
 └──────────────┘
```

| Archivo | Responsabilidad |
|---|---|
| `src/config.ts` | Carga y valida umbrales; localiza la raíz del repo |
| `src/relays.ts` | CSV + procedencia, normalización de URLs, extras D-009 |
| `src/collector/events.ts` | Parseo mínimo: descarta content/pubkey/sig/tags al entrar |
| `src/collector/dedupe.ts` | LRU acotado de ids **solo en memoria** |
| `src/collector/client.ts` | `REQ` pasivo, reconexión con backoff + jitter |
| `src/collector/aggregator.ts` | Ventanas de 5 min, truncado de geohash, contadores |
| `src/prober/nip11.ts` | GET NIP-11 con timeout; campos curados, no el documento entero |
| `src/prober/ws-probe.ts` | Handshake, `REQ limit 1`, EOSE, `CLOSED`/`NOTICE` |
| `src/prober/index.ts` | Concurrencia acotada + jitter que escala con la flota |
| `src/classifier/classify.ts` | Función pura `(probe, flujo, línea base) → estado` |
| `src/classifier/baseline.ts` | Mediana por bucket; `null` si no hay historia suficiente |
| `src/classifier/evaluate.ts` | Toda la E/S: construye el input desde SQLite |
| `src/detection/baseline.ts` | EWMA de media/varianza por franja, suelo de Poisson |
| `src/detection/detector.ts` | Función pura `(eventos, base, umbrales) → {score, verdict}` |
| `src/detection/gating.ts` | Función pura: salud de los relays contribuyentes |
| `src/detection/engine.ts` | Recalcula la base desde los buckets y persiste candidatos |
| `src/detection/backtest.ts` | Banco sintético etiquetado + informe de datos reales |
| `src/export/payload.ts` | Construye los cuatro JSON públicos (K, truncado, segmentos) |
| `src/export/atomic.ts` | Escritura temporal + `fsync` + `rename` |
| `src/store/*` | Migraciones + acceso a datos |
| `src/cli/*` | `collect`, `probe`, `status`, `detect`, `anomalies`, `backtest`, `export` |

## Semáforo (D-002, D-008, D-011)

Precedencia, gana la primera regla que cumple:
**DOWN → INCOMPATIBLE → DEGRADADO → SILENCIOSO → OK**.

| Estado | Criterios | `reason_code` |
|---|---|---|
| DOWN | Fallo TCP/TLS/WS o timeout de handshake | `dns_error`, `tls_error`, `connection_refused`, `connection_timeout`, `handshake_failed`, `protocol_error`, `no_ws_connection` |
| INCOMPATIBLE | `auth_required`, `payment_required`, `min_pow_difficulty` > 8, `CLOSED` con `auth-required`/`payment-required`/`pow`/`blocked`/`restricted`/`invalid`/`unsupported` | `auth_required`, `payment_required`, `pow_too_high`, `subscription_rejected` |
| DEGRADADO | EOSE timeout o ausente, latencias > umbral, rate limiting, fallos intermitentes en sondas recientes, flujo < 30 % de la línea base | `eose_timeout`, `eose_missing`, `handshake_latency`, `eose_latency`, `rate_limited`, `intermittent_failures`, `flow_below_baseline` |
| SILENCIOSO | Sonda sana **y** 0 eventos Bitchat **y** cobertura de escucha suficiente | `no_bitchat_traffic` |
| OK | Resto; incluye "sin medición de flujo" | `healthy`, `no_flow_coverage` |

Decisiones finas (registradas en `DECISIONS.md`, confirmadas por el supervisor el 2026-11-01):

- **EOSE lento ≠ DOWN.** El relay aceptó el WebSocket: está degradado, no caído.
- **Cero eventos ⇒ SILENCIOSO**, nunca `flow_below_baseline` (D-011: un salto desde
  0 es "no concluyente", no un fallo).
- **SILENCIOSO exige cobertura.** La tabla `collector_sessions` registra cuándo
  estuvo escuchando el colector; si la cobertura de la ventana es &lt; 75 %, el
  estado es `OK/no_flow_coverage` ("no medido") en lugar de un falso silencio.
- **NIP-11 opcional.** Que no responda NIP-11 no marca DOWN; solo el WS decide.
- **Intermitencia** se mide con el historial de `relay_probes` (últimas 6 sondas,
  ≥2 fallos), sin tabla extra de conexiones.
- **Línea base** = mediana de eventos por bucket en los 12 buckets completados
  anteriores a la ventana; con &lt; 6 buckets no se aplica la regla de flujo.

## Detección de picos (fase 2)

Detalle completo en [`docs/DETECTION.md`](../docs/DETECTION.md). Resumen:

- línea base **EWMA** por `(geohash, kind, día de la semana, hora UTC)` con
  `detection_slot_mode` configurable (`dow_hour` por defecto, `hour` alternativa);
- `sigma` con suelo de Poisson `sqrt(media)` para que el ruido de conteo no
  parezca un pico (P-025);
- pico si `score ≥ detection_z_threshold` **y** `eventos ≥
  detection_min_absolute_events`; un salto desde media 0 es **no concluyente**
  (D-011), nunca un pico;
- *gating*: si un relay que aportó eventos estaba `DOWN`, `DEGRADADO` o
  `SILENCIOSO` en la ventana (± tolerancia), el candidato se guarda como
  `no_concluyente` y no se publica;
- tabla `anomalies` con clave única por ventana: `detect` es idempotente y
  `--reset` reconstruye el rango;
- la línea base **no se persiste**: se recalcula desde los buckets en cada
  ejecución (P-026).

## Exportación pública (fase 3)

`export` es la única vía por la que salen datos del colector; la BD no se expone.
Escribe `public-data/{meta,status,activity,anomalies}.json` cada 5 min (o una
pasada con `--out`), validados contra `schemas/*.schema.json` en tests. Detalle
campo a campo en [`docs/DATA_CONTRACT.md`](../docs/DATA_CONTRACT.md). Reglas
clave: geohash ≤ 5 (D-007), celdas con < K eventos en 24 h o 7 d **no se
publican** (P-032), historial de salud como segmentos de estado, actividad
horaria (24 h) y diaria (7 d), y `anomalies.json` solo con picos concluyentes.
`examples/` es una instantánea real fechada, no un fixture inventado.

## Despliegue (fase 4)

`serve` es el proceso único del contenedor: sirve `/healthz` y solo los cuatro
JSON de la lista blanca, sondea y exporta según config, hace backup al arrancar
y cada 24 h, y lanza `collect` como hijo (lo relanza si cae). `/healthz`
devuelve 200/503 con antigüedad de sondeo y exportación; abre SQLite en modo
solo lectura y no revela rutas. Escritura atómica por archivo, CORS exacto
(`PULSE_CORS_ORIGIN`, vacío = sin CORS) y caché corta. Docker multi-stage,
usuario no root y volumen `/data`; pasos y restauración de backup en
[`docs/DEPLOY.md`](../docs/DEPLOY.md). Docker y Fly.io están **SIN VERIFICAR**
en la máquina del agente (no hay Docker); `serve`, healthz y backup/restore sí
se probaron sin Docker.

## Privacidad (no negociable)

Se guarda: relay, geohash **truncado a 5**, ventana, kind, **conteos**, latencias,
campos NIP-11 curados (software, versión, NIPs, flags de `limitation`), motivos
`CLOSED`/`NOTICE` del propio relay (truncados a 200 chars), estados y, en
`anomalies`, `(geohash, kind, ventana, eventos, media, score, estado, motivo)`.
El motivo solo contiene estados del semáforo y URLs de relay. La exportación
pública vuelve a truncar a 5, aplica K y un test recorre los JSON para rechazar
claves/valores prohibidos (`test/export-privacy.test.ts`).

No se guarda **nunca**: contenido, pubkeys, nicks, ids de evento, firmas, tags
completos. El parseo descarta esos campos antes de cualquier estructura de datos;
la deduplicación usa ids solo en memoria. `test/privacy.test.ts` falla si una
migración añade una columna prohibida y si un ciclo completo con un evento
"hostil" deja rastro de esos valores.

No se publica nada: los únicos frames enviados son `REQ` y `CLOSE` (hay tests que
lo comprueban). Sonda moderada: concurrencia 4, jitter, `User-Agent`
identificable configurable en `config/thresholds.example.json`.

## Límites y datos no verificados

- **DOWN significa "no responde desde ESTA red"**, no "caído global" (Q-022).
  Hace falta un segundo punto de observación o contraste NIP-66.
- **NIP-66 tag `R` no está implementado** (D-008 lo cita como criterio de
  INCOMPATIBLE). Diferido a fase 2: exige suscribirse a eventos 30166 de
  monitores externos y el prompt de fase 1 no lo pedía.
- **Umbrales sin medir** (Q-014): 1500 ms, 30 % de línea base, 30 min de silencio,
  cobertura 75 %, K=5. Son valores iniciales, no conclusiones.
- Los eventos 20000/20001 **sin tag `g`** se descartan (y se cuentan en logs);
  en una escucha real de 90 s fueron mayoría. Causa sin verificar (Q-024).
- `k_min_events` (K=5) es el mínimo de **eventos** para publicar una celda en
  `activity.json` (en ambas ventanas) y un pico en `anomalies.json`. No cuenta
  usuarios distintos (Q-030); los agregados crudos se quedan en local.

## Dependencias (justificación)

| Dependencia | Por qué |
|---|---|
| `ws` | Cliente WebSocket para Nostr (D-010) y servidor local para los tests del prober |
| `better-sqlite3` | SQLite embebido síncrono (D-010), sin servidor que operar; también hace la copia online de `backup` |
| `typescript`, `vitest`, `@types/*` | Toolchain de desarrollo (D-010). vitest ^5: la rama ^3 arrastraba 3 advisories (tinypool, @vitest/mocker); con v5 `npm audit` = 0 |
| `ajv` (dev) | Validar los JSON Schema draft-07 de `/schemas` en tests; no entra en runtime (P-034) |

Sin dependencias de CLI, HTTP ni de logging: `fetch` nativo, `node:http` y
parser propio de argumentos.

## Verificación rápida (para el supervisor)

```bash
npm ci && npm test && npm run typecheck
npm run probe -- --limit 12 && npm run status -- --limit 12
npm run backtest -- --synthetic
npm run detect -- --since 7d --dry-run
npm run export && ls -l public-data
npm test -- export
npm run backup && ls -l collector/data/backups
npm run serve -- --limit 12 --no-probe   # y en otra terminal: curl -s localhost:8080/healthz
sqlite3 collector/data/pulse.db "PRAGMA table_info(activity_buckets);"
sqlite3 collector/data/pulse.db "SELECT state, reason, COUNT(*) FROM anomalies GROUP BY 1,2;"
```

## English summary

Unofficial, **passive** Bitchat relay monitor. `collect` subscribes read-only to
kinds 20000/20001 and stores **only counts** per `(relay, geohash≤5, 5-minute
bucket, kind)`; `probe` fetches NIP-11 and measures WebSocket handshake and EOSE
latency; `status` prints a five-state semaphore (OK / DEGRADADO / DOWN /
INCOMPATIBLE / SILENCIOSO) produced by a pure, fully unit-tested classifier.
`detect` scores every window against a per-cell EWMA baseline (day-of-week ×
hour) and stores peaks and inconclusive candidates; `anomalies` lists them and
`backtest` runs a labelled synthetic benchmark (or an honest coverage report on
real data). Peaks are gated by relay health: a contributing relay that was
DOWN/DEGRADADO/SILENCIOSO makes the candidate inconclusive instead of an alert.
`export` writes four versioned, schema-validated JSON files (relay status plus
24h state segments, hourly 24h / daily 7d activity per geohash cell, conclusive
peaks, metadata) with atomic per-file writes; cells below K are suppressed.
`serve` is the single deployment process: it exposes `/healthz` and only those
four files, runs probing/exporting/backups on config intervals, and supervises
`collect` as a child. `backup` takes an online SQLite copy with retention.
No message content, pubkeys, nicknames or event ids are ever persisted or
exported, no event is ever published, and all thresholds live in JSON config. DOWN means
"unreachable from this network", and SILENCIOSO requires actual listening
coverage so an idle collector cannot fake silence.
