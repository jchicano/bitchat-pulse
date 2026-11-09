# FACTS.md

Regla: cada hecho lleva fuente (archivo y línea, o URL y fecha). Lo no verificado se marca SIN VERIFICAR.

Fuentes principales de la fase 0:
- Repo oficial de Bitchat: `permissionlesstech/bitchat`, commit `04995f68e470a18d1fc99f86fa326c2a87bab4f2` (2026-10-25). Rutas citadas relativas a la raíz de ese repo.
- NIP-01: https://raw.githubusercontent.com/nostr-protocol/nips/master/01.md (leído 2026-10-31).
- NIP-66: https://raw.githubusercontent.com/nostr-protocol/nips/master/66.md (leído 2026-10-31).
- Sondeos pasivos propios (solo REQ de suscripción, sin publicar; sin registrar contenido, pubkeys, nicks ni ids): script `tools/passive_probe.py`, ejecutado 2026-10-31 contra `wss://bitchat.nostr1.com` y `wss://nos.lol`, 60 s cada uno.

## Verificados (fase 0, 2026-10-31)

- 2026-10-31: la página bitmap.lat se describe a sí misma como "Real-time monitoring and visualization of ephemeral Nostr events with geospatial analysis" (solo se leyó la meta-descripción; no se ha inspeccionado su código ni su tráfico).
- **H-1 (kind)**: los canales por ubicación usan eventos efímeros **kind 20000 (chat)** y **kind 20001 (presencia/heartbeat)**. Fuentes: `bitchat/Nostr/NostrProtocol.swift:30` (`case ephemeralEvent = 20000`), `bitchatTests/GeohashPresenceTests.swift:505-509` (20000 y 20001), `bitchat/Nostr/NostrRelayManager.swift:1874-1882` (filtro `kinds = [20000, 20001]`), `bitchat/Services/GeohashPresenceService.swift:5` (heartbeats kind 20001). Confirmado además por sondeo pasivo (ambos kinds recibidos en vivo).
- **H-2 (etiqueta `g`)**: los eventos llevan la etiqueta `g` con el geohash. Fuentes: `bitchat/Nostr/NostrProtocol.swift:309` (tags `[["g", geohash]]` para kind 20000; también `n` nickname opcional y `t`=`teleport`), `bitchat/Nostr/NostrRelayManager.swift:1879` (filtro `tagFilters = ["g": [geohash]]`). Confirmado por sondeo pasivo (etiqueta `g` presente en todos los 20000/20001 observados).
- **H-2b (etiquetas adicionales observadas)**: además de `g`, se observaron `n` (nick), `nonce` (PoW NIP-13), `t`, `client`, `r` (celdas del puente malla→Nostr), `ms`, `d`, `h`, `glub`, `you`, `nymattest` (estas últimas SIN VERIFICAR de qué cliente provienen). Fuentes: sondeo pasivo 2026-10-31; `nonce`/`n`/`t` en `NostrProtocol.swift:309-316`; `r` en `NostrRelayManager.swift:1904-1913` (bridgeRendezvous).
- **H-3 (precisión de geohash)**: el cliente define 6 niveles de canal con precisiones fijas: building=8, block=7, neighborhood=6, city=5, province=4, region=2. Fuente: `bitchat/Protocols/LocationChannel.swift:13-22`. Los heartbeats de presencia (20001) solo se emiten en canales de **baja precisión** (no neighborhood/block/building) por privacidad. Fuente: `bitchat/Services/GeohashPresenceService.swift:39-41`. En el sondeo pasivo de 60 s se observaron longitudes de `g`: kind 20001 → 2, 4, 5 (y 6 eventos de longitud 13 en nos.lol, SIN VERIFICAR su origen); kind 20000 → 2 (muestra pequeña, no representativa).
- **H-4 (relays por defecto y selección)**: hay DOS mecanismos:
  1. Relays integrados (hardcoded), usados para mensajes privados: `wss://relay.damus.io`, `wss://nos.lol`, `wss://relay.primal.net`, `wss://offchain.pub`. Fuente: `bitchat/Nostr/NostrRelayManager.swift:156-162`.
  2. Directorio geográfico de relays: CSV `relays/online_relays_gps.csv` (441 relays + cabecera, con lat/lon) embebido y refrescable desde `raw.githubusercontent.com/permissionlesstech/bitchat/.../relays/online_relays_gps.csv` (máx. 24 h entre refrescos). Fuentes: `bitchat/Nostr/GeoRelayDirectory.swift:15,73`, `bitchat/Services/TransportConfig.swift:278`. Para canales por ubicación, publicación y suscripción usan los **5 relays más cercanos** al centro del geohash (distancia haversine, desempate por host). Fuentes: `GeoRelayDirectory.swift:224-241`, `TransportConfig.swift:220` (`nostrGeoRelayCount = 5`), `bitchat/ViewModels/GeohashSubscriptionManager.swift:252-253`.
- **H-5 (no almacenamiento de efímeros)**: NIP-01 establece que para kinds `20000 <= n < 30000` los eventos son efímeros "y no se espera que los relays los almacenen". Fuente: NIP-01 línea 98. (Consecuencia: no hay histórico de 20000/20001; solo se pueden observar en vivo.)
- **H-6 (malla Bluetooth)**: la app es de doble transporte: malla Bluetooth local + Nostr para alcance global. Fuente: `README.md:5,25,89-94` del repo oficial. **Matiz importante**: existe un puente malla→Nostr ("bridge rendezvous") que publica kinds 20000/20001 etiquetados `r` con celdas; parte del tráfico de malla sí es observable por internet. Fuente: `NostrRelayManager.swift:1904-1913`, uso en `bitchat/ViewModels/ChatViewModelBootstrapper.swift:441`. La malla pura (solo BLE, sin relay) sigue sin ser observable desde internet.
- **H-7 (NIP-66)**: NIP-66 está en estado **draft/optional** y define kind 30166 (descubrimiento de relays, addressable) y 10166 (anuncios de monitores). Fuente: NIP-66 líneas 7, 13, 63. En el sondeo pasivo a `wss://nos.lol` (60 s, 2026-10-31) se recibieron **504 eventos 30166 y 2 eventos 10166** → existe cobertura real de monitores NIP-66, utilizable para contrastar. (SIN VERIFICAR: cobertura total de monitores y de qué relays dan cuenta.)
- **PoW (NIP-13)**: el cliente mina PoW con target de **8 bits** para kinds 20000 salientes y usa ≥8 bits para saltarse límites de rate por emisor en eventos entrantes (nunca rechaza por falta de PoW). Fuentes: `bitchat/Nostr/NostrPoW.swift:16-24`, `bitchat/ViewModels/MessageRateLimiter.swift:69-71`.
- **NIP-11 de relays integrados** (sondeo HTTP 2026-10-31): `nos.lol`, `relay.primal.net` y `offchain.pub` responden NIP-11 (software strfry u otros; `supported_nips` incluye 1, 2, 11, 40…). `relay.damus.io` no respondió desde esta red (HTTP 000, 2 intentos) — SIN VERIFICAR si es bloqueo local de red o estado del relay. `bitchat.nostr1.com` (del directorio geo) responde NIP-11 con `auth_required: false`, `min_pow_difficulty: 0`. `nostr.2b9t.xyz` no respondió NIP-11.

## Verificados (fase 1, 2026-10-31)

Mediciones propias con el colector de `collector/` (TypeScript). "Desde la red del agente" = un solo punto de observación; no equivale a estado global (Q-022).

- **F1-1 (calidad del CSV upstream)**: `config/online_relays_gps.csv` (commit `04995f68…`, sha256 `81152310…f8401a`) tiene **441 filas**, de las cuales **117 llevan puerto explícito** (115 × `:443`, 1 × `:444`, 1 × `:8443`). Tras normalizar a `wss://` quedan **326 endpoints únicos**: 115 filas son duplicados del tipo `host` + `host:443` (el parser de URL elimina el puerto por defecto). Con `relay.damus.io` (D-009) la lista de sondeo es de **327 relays**. Fuente: análisis del propio CSV, `collector/test/relays.test.ts`.
- **F1-2 (sondeo de flota completa)**: 2026-10-31 08:28–08:30 UTC, 327 relays, 138 s en total, concurrencia 4. Resultado: **OK 223, DOWN 87, DEGRADADO 11, INCOMPATIBLE 6, SILENCIOSO 0**. SILENCIOSO = 0 es esperado: aún no había cobertura de escucha (P-020), así que los relays sanos sin medición figuran como `OK/no_flow_coverage`. Datos en `collector/data/pulse.db` (no versionada).
- **F1-3 (`relay.damus.io`)**: en ese sondeo, `connection_timeout` (WebSocket) desde la red del agente; en fase 0 fue HTTP 521. Sigue **SIN VERIFICAR** si es un estado global o un bloqueo local (Q-022).
- **F1-4 (escucha real de 90 s)**: 2026-10-31 08:31–08:32 UTC, 6 relays (`bitchat.nostr1.com`, `nos.lol`, `relay.primal.net`, `offchain.pub`, `yabu.me`, `temp.iris.to`), solo `REQ`/`CLOSE`. Contados **341 eventos, todos kind 20001** (0 de kind 20000 en esa ventana concreta). Descartados: **514 sin tag `g`**, 18 con `g` no válido (caracteres fuera de `[0-9a-z]`), 3 con `created_at` más de 5 min en el futuro. Causa de los eventos sin `g`: **SIN VERIFICAR** (Q-024).
- **F1-5 (cap de privacidad aplicado)**: en los agregados de esa escucha, las longitudes de geohash almacenadas son **1, 2, 4 y 5** (ninguna > 5, D-007). La longitud **1** no corresponde a ningún nivel del cliente iOS (H-3: 2/4/5/6/7/8) → origen **SIN VERIFICAR** (Q-026).
- **F1-6 (comportamiento de relays ante `REQ` de kinds Bitchat)**: se observaron en vivo los cuatro tipos de respuesta que usa el clasificador: EOSE correcto, `CLOSED` con `auth-required` (INCOMPATIBLE), handshake lento > 1,5 s y EOSE que no llega en 8 s (DEGRADADO). Ejemplos del sondeo F1-2: `relay.solife.me` → INCOMPATIBLE/`auth_required`; `espelho.girino.org` → DEGRADADO/`eose_timeout`; `nostr.middling.mydns.jp` → DEGRADADO/`handshake_latency` (2132 ms).

## Verificados (fase 2, 2026-11-01)

Mediciones propias con `collector/` sobre la fase 1. Igual que en F1, "desde la red del agente" no equivale a estado global.

- **F2-1 (backtest sintético etiquetado)**: `npm run backtest -- --synthetic` con `config/thresholds.example.json` (α 0,3, z 3, piso absoluto 5, min_obs 4, franja `dow_hour`). 42 días × 288 ventanas = 12 096 ventanas, 5 celdas sintéticas, semilla fija `20261101`. Resultado: **tp=1, fp=0, missed=0, gated=1, inconcluso_esperado=1, precision=1, recall=0,5**. Escenarios en `docs/DETECTION.md`. Reproducible y determinista (test `detection-backtest.test.ts`).
- **F2-2 (suelo de Poisson)**: con la varianza EWMA sola, la misma serie sintética produjo **490 falsos positivos** sobre ruido normal; con `sigma ≥ sqrt(media)` el resultado es 0. Medición hecha durante el desarrollo; no es reproducible desde el CLI sin revertir el código (el suelo no es configurable, P-025).
- **F2-3 (backtest real)**: instantánea 2026-11-01T07:20Z con la base acumulada: **635 filas de bucket, 140 celdas, 6 relays, 10 ventanas de 5 min** (el colector no ha estado corriendo de forma continua). 580 evaluaciones: **578 `no_baseline`** (ninguna celda alcanzó 4 observaciones en su franja), **2 `below_min_events`**, 0 candidatos, 0 picos. El tráfico real no tiene picos etiquetados: el informe no calcula precision/recall (P-030).
- **F2-4 (calentamiento por franja)**: con `bucket_minutes=5`, una franja `(día_semana, hora UTC)` recibe **12 observaciones por semana** (12 buckets de 5 min = 1 h). `detection_min_observations=4` se alcanza con ~20 min de datos de esa hora, no con 4 semanas. Verificado por construcción y por el test de `slotKey`.
- **F2-5 (privacidad de la tabla nueva)**: `anomalies` guarda `geohash` (≤5), `kind`, `window_start`, contadores, `score`, `state`, `reason`, `detected_at`. El test de privacidad recorre todas las tablas y falla si aparece una columna prohibida (contenido, pubkey, nick, id de evento); `reason` solo contiene estados y URLs de relay. Verificado con `npm test`.

## Fase 3 — exportación pública (2026-11-01)

- **F3-1 (exportador)**: `collector/src/export/{payload,atomic}.ts` + `collector/src/cli/export.ts`. `pulse export [--out DIR] [--every N]` construye los cuatro JSON desde SQLite y los escribe con temporal + `fsync` + `rename` (un archivo atómico cada uno). Verificado por `export-payload.test.ts` (8 tests de contrato) y `export-atomic.test.ts` (4 tests: directorios, JSON válido, sin temporales, sobrescritura).

## Fase 4 — despliegue del colector (2026-11-01)

- **F4-1 (daemon `serve`)**: `collector/src/server/serve.ts` — un solo proceso que sirve HTTP, exporta periódicamente, sondea con jitter, hace backups diarios y supervisa `collect` como hijo (lo relanza tras salida). Acepta `--limit`, `--no-collect`, `--no-probe`. Registrado en CLI y `npm run serve`. Probado sin Docker: escucha en `:18080`, sirve `/healthz` y `/data/meta.json`, lanza el hijo `collect --limit 1`, hace backup al arrancar, cierra limpiamente con `SIGTERM` (hijo detiene con flush y sirve deja de escuchar).
- **F4-2 (healthz y servidor estático)**: `collector/src/server/{health,http}.ts`. `/healthz` devuelve JSON con `status ok|degraded` (200/503), lee SQLite en modo solo lectura, obtiene frescura de export desde `meta.json`, nunca revela rutas ni detalles. `/data/*` solo sirve los cuatro archivos de la lista blanca (`meta,status,activity,anomalies.json`), con CORS exacto desde `PULSE_CORS_ORIGIN` (vacío = sin cabecera), `Cache-Control: public, max-age=N`, sin listado, protección contra path traversal. Verificado por `server-health.test.ts` (5) y `server-http.test.ts` (7).
- **F4-3 (backups)**: `collector/src/backup/backup.ts` + `collector/src/cli/backup.ts`. Copia online con `db.backup()` de better-sqlite3, nombre UTC `pulse-YYYYMMDDTHHMMSSZ.db`, retención por antigüedad solo sobre el patrón propio, sin borrar archivos ajenos. La copia se verifica abriéndola y con `integrity_check`. Probado: copia válida, filas coinciden, retención borra solo expirados. `npm run backup`.
- **F4-4 (config/env/Docker)**: Claves de despliegue en `config/thresholds.example.json` (`health_max_probe_age_seconds`, `health_max_export_age_seconds`, `public_cache_seconds`, `backup_keep_days`, `backup_interval_hours`). `src/deploy.ts` resuelve rutas/puerto/host/CORS desde env (`PULSE_*`). `openDb` añade `busy_timeout = 5000`. `Dockerfile` multi-stage con Node 22 slim, usuario no root `pulse` (uid 10001), volumen `/data`, `HEALTHCHECK` con `fetch`, entrypoint `node collector/dist/cli/index.js serve`. `docker-compose.yml` con volumen nombrado, rotación de logs, binding loopback por defecto. `.env.example`, `.dockerignore`, `fly.toml` (ejemplo). **SIN VERIFICAR**: `docker`/`docker compose` (no instalado), despliegue en VPS/Fly.io y prueba real de restauración con volúmenes Docker.
- **F4-5 (suite)**: `npm test` → **24 archivos, 202 tests**, `npm run typecheck` sin errores (2026-11-01T08:46Z). Nuevos tests: `deploy.test.ts`, `server-health.test.ts`, `server-http.test.ts`, `backup.test.ts`.

## Fase 5 — Frontend estático (2026-11-01)

- **F5-1 (scaffold)**: `web/` con Vite + TypeScript + MapLibre GL. Vistas: semáforo de relays, mapa de actividad por celda (24h/7d), línea temporal de anomalías. Banner con `generated_at`, aviso rojo si >10 min. Sin analíticas/cookies; aviso fijo no oficial. Tiles OSM documentados.
- **F5-2 (tests/build)**: `npm test` en `web/` → **3 archivos, 6 tests**. `tsc --noEmit` OK, `vite build` OK. PR pendiente de probar con datos reales en móvil/escritorio.
- **F3-2 (instantánea real de `/examples`)**: `node collector/dist/cli/index.js export --out examples` a las **2026-11-01T07:29:16Z** sobre la BD real: **327 relays** (327 con historial), **81 celdas**, **0 picos**. Tamaños: `status.json` 200 149 B, `activity.json` 35 827 B, `meta.json` 354 B, `anomalies.json` 189 B. Una pasada a `public-data/` 30 s después dio 82 celdas: el número depende de los buckets acumulados, por eso la instantánea está fechada.
- **F3-3 (K y precisión)**: una celda solo se publica si `events_24h >= 5` **y** `events_7d >= 5`; los picos, si `events >= 5`. El geohash se trunca a `min(geohash_max_precision, 5)` (D-007) y las celdas que colapsan se suman. Verificado por los tests de payload (K, truncado 4→`dr5r`, tope 5 con config 7) y por el test de privacidad sobre `/examples`.
- **F3-4 (esquemas)**: `schemas/{meta,status,activity,anomalies}.schema.json` (draft-07, `additionalProperties: false`) validados con `ajv` 8 (devDependency) en `export-schemas.test.ts`, tanto para payloads generados como para los cuatro ejemplos versionados.
- **F3-5 (privacidad de la exportación)**: `export-privacy.test.ts` recorre claves y valores de los JSON (generados y de `/examples`): falla con claves prohibidas (`id`, `event_id`, `pubkey`, `sig`, `content`, `nick`, `author`, `tags`…), valores con forma de id/clave (64 hex, `nsec1…`, `npub1…`), celdas bajo K o geohashes de más de 5 caracteres. Pasa con la instantánea real.
- **F3-6 (suite completa)**: `npm test` → **20 archivos, 183 tests**, y `npm run typecheck` sin errores (2026-11-01T08:32Z).

No verificado en fase 3:

- Que un frontend consuma el contrato (fase 5) ni que un servidor estático lo sirva con caché/compresión (fase 4/6).
- Consistencia entre los cuatro archivos durante el `rename` (es atómica **por archivo**, no una transacción; documentado en `docs/DATA_CONTRACT.md`).
- Crecimiento real de `status.json` con historial de 24 h completo (la instantánea solo tiene un sondeo por relay) y con una flota que cambie de estado a menudo.
- Si K debe contar usuarios distintos en vez de eventos agregados por relay (Q-030). La definición publicada es "eventos".

## Hipótesis de la fase 0 — resultado

| ID | Hipótesis | Estado | Fuente |
|----|-----------|--------|--------|
| H-1 | Canales por ubicación usan kind 20000 | VERIFICADO (y kind 20001 adicional) | NostrProtocol.swift:30; GeohashPresenceTests.swift:505-509 |
| H-2 | Llevan etiqueta `g` con el geohash | VERIFICADO | NostrProtocol.swift:309; NostrRelayManager.swift:1879 |
| H-3 | Precisión de geohash por canal | VERIFICADO: precisiones 2,4,5,6,7,8 por nivel | LocationChannel.swift:13-22 |
| H-4 | Relays por defecto y criterio de selección | VERIFICADO: 4 built-in (privados) + directorio geo de 441 relays, 5 más cercanos por canal | NostrRelayManager.swift:156-162; GeoRelayDirectory.swift:224-241 |
| H-5 | Los relays no almacenan efímeros | VERIFICADO (NIP-01: "not expected to be stored") | NIP-01 línea 98 |
| H-6 | La malla Bluetooth no es observable desde internet | VERIFICADO CON MATIZ: malla pura sí, pero el puente malla→Nostr (tag `r`) es observable | README.md:5; NostrRelayManager.swift:1904-1913 |
| H-7 | NIP-66 aporta monitorización útil | VERIFICADO PARCIALMENTE: draft; 504 eventos 30166 observados en nos.lol en 60 s; cobertura total SIN VERIFICAR | NIP-66 líneas 7-13; sondeo pasivo 2026-10-31 |

## Impacto en las propuestas (para revisar con el supervisor)

- **P-003 (geohash máx. precisión 5)**: coherente con la práctica observada para heartbeats (precisiones 2,4,5), pero el cliente oficial publica canales hasta precisión 8. Mantener el cap en 5 como política de privacidad de *este* proyecto es viable; conviene dejarlo configurable y documentar que se ignoran celdas más finas.
- **Lista de relays a sondear**: el colector debería sondear los relays del directorio geográfico (`relays/online_relays_gps.csv`, 441 entradas), no solo los 4 built-in, porque el tráfico de canales por ubicación viaja por los relays cercanos al geohash. Hace falta decidir cómo obtener y versionar ese CSV (ver DECISIONS.md, propuesta P-014).
- **Q-011 (INCOMPATIBLE)**: candidatos verificados a causar incompatibilidad: `auth_required: true`, `min_pow_difficulty` > 8, `payment_required: true`, rechazo explícito de kinds 20000/20001. Los campos existen en NIP-11 (`limitation`) y en NIP-66 (tag `R`).

## SIN VERIFICAR (requiere más trabajo o datos)

- Origen de las etiquetas `glub`, `you`, `nymattest`, `ms`, `d`, `h` observadas en kind 20000 (¿otro cliente, ej. Android?).
- Eventos 20001 con `g` de longitud 13 observados en nos.lol (6 en 60 s) — no coincide con ningún nivel del cliente iOS.
- Cobertura total de NIP-66 (qué monitores existen y a cuántos relays dan cuenta).
- Disponibilidad de `relay.damus.io` y `nostr.2b9t.xyz` desde esta red.
-.bitmap.lat: cómo obtiene los datos y con qué cobertura (solo meta-descripción leída).


## Fase 6 — CI/CD (2026-11-01)

- **F6-1 (workflows)**: `.github/workflows/ci.yml` (lint/typecheck/tests/build collector+web Node 20/22), `.github/workflows/deploy-pages.yml` (Cloudflare Pages with previews). `dependabot.yml` added.
- **F6-2 (security/headers)**: `web/public/_headers` with CSP allowing MapLibre/OSM tiles, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`; `_redirects` for SPA. `VITE_DATA_BASE` configurable via env.
- **F6-3 (docs)**: `docs/RELEASE.md` with procedure and list of secrets/variables without values.


## Fase 7 — Polished docs (2026-11-01)

- **F7-1 (core docs)**: `README.md` updated (what/arch/quickstart/privacy/limits), `LICENSE` (MIT), `CONTRIBUTING.md`, `SECURITY.md`.
- **F7-2 (analysis)**: `docs/PRIVACY_ANALYSIS.md`, `docs/RELAY_RELIABILITY.md`, `docs/POST_DRAFT.md`.


## Mapa de relays (2026-11-08)

- **F8-1 (fuente)**: `relays-locations.json` generado desde `config/online_relays_gps.csv` con `loadRelays` (`collector/src/relays.ts:112`): **326 entradas** con coordenadas explícitas (`source: "upstream_csv"`, `verified: false`); `relay.damus.io` excluido por no tener coordenadas. Sin geolocalización por IP (P-044, P-045).
- **F8-2 (export)**: `relays.geo.json` es el quinto archivo del contrato (`collector/src/export/payload.ts`, `EXPORT_FILES`; `schemas/relays.geo.schema.json`; `docs/DATA_CONTRACT.md`). Servido por `serve` vía lista blanca (`collector/src/server/http.ts:7`). Verificado en local: `/data/relays.geo.json` devuelve 326 relays, `npm test -w collector` 24 archivos/202 tests, web 3 archivos/6 tests, builds OK.


## Rediseño frontend (2026-11-09)

- **F9-1 (layout)**: mapa primero con tira resumen clicable (filtra la tabla); tabla de relays con filtros + buscador + paginación 25/50/100, orden por severidad; anomalías en tabla de 24 h (límite del contrato v1, `docs/DATA_CONTRACT.md`).
- **F9-2 (tiles)**: estilo oscuro OpenFreeMap (`tiles.openfreemap.org/styles/dark`, HTTP 200 verificado 2026-11-09, sin API key); CSS de MapLibre importado en local (antes desde unpkg); CSP de `web/public/_headers` ampliada a `tiles.openfreemap.org` y sin `unsafe-inline` (antes bloqueaba los tiles en producción).
- **F9-3 (tema)**: paleta oscura nueva, popups y controles MapLibre en oscuro, contenido de popups por DOM (sin innerHTML), leyenda bajo el mapa. Tests web: 5 archivos, 19 tests.
