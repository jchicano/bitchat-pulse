# bitchat-pulse — collector (fase 1)

Colector **pasivo**, sonda de salud de relays y semáforo de 5 estados para los
canales por geohash de Bitchat. Proyecto **NO oficial**, sin relación con Bitchat
ni con su autor.

- `collect`: suscripciones `REQ` de solo lectura (kinds **20000/20001**, FACTS.md H-1)
  y agregados por `(relay, geohash≤5, ventana de 5 min, kind)`.
- `probe`: documento **NIP-11** + WebSocket (tiempo de handshake, `REQ limit 1`,
  tiempo hasta **EOSE**, motivos `CLOSED`/`NOTICE`).
- `status`: tabla con el último estado de cada relay.

## Uso

```bash
npm install
npm test                                   # 114 tests
npm run probe -- --limit 12                # sondea 12 relays y clasifica
npm run status                             # tabla de estados (327 relays si sondeaste todos)
npm run collect -- --limit 20              # escucha pasiva (Ctrl-C para parar)
npm run collect -- --relay wss://nos.lol,wss://yabu.me --duration-seconds 90
npm run probe                              # flota completa: 327 endpoints
npm run status -- --json --limit 5
```

Configuración: `config/thresholds.json` (local, ignorada por git) o, si no existe,
`config/thresholds.example.json`. **Ningún umbral está en el código**: falta una
clave y el arranque falla. Variables de entorno: `PULSE_CONFIG`, `PULSE_DB`,
`PULSE_LOG_LEVEL=debug|info|warn|error`. Base de datos por defecto:
`collector/data/pulse.db` (ignorada por git).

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
 └─────────────┘                                    │  + classify│   │ 4 tablas│
                                                    └────────────┘   └────────┘
                                                           ▲              │
 ┌─────────────┐                                            │              ▼
 │ CLI status  │ ◀──────────────────────────────────────────┴────────  tabla
 └─────────────┘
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
| `src/store/*` | Migraciones + acceso a datos |
| `src/cli/*` | `collect`, `probe`, `status` |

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

Decisiones finas (registradas en `DECISIONS.md`, pendientes de confirmación):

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

## Privacidad (no negociable)

Se guarda: relay, geohash **truncado a 5**, ventana, kind, **conteos**, latencias,
campos NIP-11 curados (software, versión, NIPs, flags de `limitation`), motivos
`CLOSED`/`NOTICE` del propio relay (truncados a 200 chars) y estados.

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
- `k_min_events` (K=5) está en configuración pero **el filtrado k-anonimato se
  aplica en la exportación pública (fase 3)**, no almacenar agregados crudos en local.

## Dependencias (justificación)

| Dependencia | Por qué |
|---|---|
| `ws` | Cliente WebSocket para Nostr (D-010) y servidor local para los tests del prober |
| `better-sqlite3` | SQLite embebido síncrono (D-010), sin servidor que operar |
| `typescript`, `vitest`, `@types/*` | Toolchain de desarrollo (D-010). vitest ^5: la rama ^3 arrastraba 3 advisories (tinypool, @vitest/mocker); con v5 `npm audit` = 0 |

Sin dependencias de CLI, HTTP ni de logging: `fetch` nativo y parser propio de argumentos.

## Verificación rápida (para el supervisor)

```bash
npm ci && npm test && npm run typecheck
npm run probe -- --limit 12 && npm run status -- --limit 12
sqlite3 collector/data/pulse.db "PRAGMA table_info(activity_buckets);"
```

## English summary

Unofficial, **passive** Bitchat relay monitor. `collect` subscribes read-only to
kinds 20000/20001 and stores **only counts** per `(relay, geohash≤5, 5-minute
bucket, kind)`; `probe` fetches NIP-11 and measures WebSocket handshake and EOSE
latency; `status` prints a five-state semaphore (OK / DEGRADADO / DOWN /
INCOMPATIBLE / SILENCIOSO) produced by a pure, fully unit-tested classifier.
No message content, pubkeys, nicknames or event ids are ever persisted, no event
is ever published, and all thresholds live in JSON config. DOWN means
"unreachable from this network", and SILENCIOSO requires actual listening
coverage so an idle collector cannot fake silence.
