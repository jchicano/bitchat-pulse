# DECISIONS.md

Estado a fecha 2026-11-01. Origen: conversación entre el supervisor (Jay) y Claude como asesor.

**2026-11-01: el supervisor confirma todas las propuestas que seguían pendientes**
(P-003…P-013 y P-017…P-035). Las que ya lo estaban conservan su fecha original.

## CONFIRMADAS (dichas explícitamente por el supervisor)
- **D-001** Objetivo: demo de portfolio para darse a conocer en GitHub.
- **D-002** El módulo de sondeo de salud de relays con semáforo (OK, degradado, down, incompatible) entra desde la fase 1.
- **D-003** Lo ejecuta un agente de código bajo supervisión humana.
- **D-004** Se trabaja por fases, con un prompt por fase.
- **D-005** La idea parte de usar datos anónimos de Bitchat, con bitmap.lat como referencia (no se quiere clonarlo sin más).
- **D-006** (2026-10-31) El supervisor **aprueba FACTS.md** y con él el cierre de la fase 0: H-1 a H-7 verificadas con fuente citada.
- **D-007** (2026-10-31, origen P-015) `GEOHASH_MAX_PRECISION=5` confirmado como política de privacidad de este proyecto.
- **D-008** (2026-10-31, origen P-016) Criterios del estado INCOMPATIBLE confirmados: NIP-11 `auth_required`, `min_pow_difficulty` > 8, `payment_required`, kinds rechazados; y NIP-66 tag `R`.
- **D-009** (2026-10-31, origen P-014) Lista de relays a sondear: **directorio geográfico oficial** (`relays/online_relays_gps.csv`, 441 entradas, fuente con más entradas). Obtención: **copia versionada en este repo** (en `config/`) con cabecera de procedencia (URL + commit upstream + fecha); refresco con un comando documentado y automatización de refresco en la fase 6 (CI). Se añade `relay.damus.io`, único relay built-in ausente del CSV (verificado 2026-10-31). Sin fetch en runtime ni submodules.
- **D-010** (2026-10-31, origen P-002 + P-011, cierra Q-019) Stack del colector **TypeScript + Node** con `ws`, `better-sqlite3` y `vitest`, y **monorepo** con `collector/` y `web/` en el mismo repo. Confirmado explícitamente por el supervisor.
- **D-011** (2026-10-31, origen P-001, cierra Q-018) Quinto estado del semáforo **SILENCIOSO**: el relay responde correctamente al sondeo (WS, NIP-11, REQ+EOSE en plazo) pero no se observó ningún evento de Bitchat (20000/20001 con `g`) en la ventana. Casos de uso: relays del directorio geo sin usuarios cercanos, relays que no son top-5 de ninguna celda activa, ventanas de baja actividad, relays recién añadidos, y *gating* de picos (P-009): un salto desde 0 eventos es "no concluyente", no un pico. No significa fallo (eso es INCOMPATIBLE, D-008) ni caída (DOWN).

## PROPUESTAS (histórico; todas confirmadas por el supervisor el 2026-11-01)
- **P-001** Quinto estado **SILENCIOSO** (relay que funciona pero sin tráfico de Bitchat). El supervisor pidió cuatro estados; este es añadido. Motivo: evitar falsos "down" por baja actividad. → **CONFIRMADA 2026-10-31** como **D-011**.
- **P-002** ~~Stack del colector~~ → **CONFIRMADA 2026-10-31** como **D-010** (TypeScript + Node, `ws`, `better-sqlite3`, `vitest`).
- **P-003** Privacidad por diseño: solo agregados, k-anonimato K=5, geohash máx. precisión 5. Valores NO medidos. → **CONFIRMADA 2026-11-01** (confirmación global del supervisor).
- **P-004** Arquitectura de despliegue: colector en VPS o Fly.io (proceso 24/7); frontend estático en Cloudflare Pages; el frontend solo lee JSON públicos, nunca la base de datos. → **CONFIRMADA 2026-11-01** (confirmación global del supervisor).
- **P-005** Sin dominio propio al inicio (usar `*.pages.dev`); comprar uno si hay tracción. → **CONFIRMADA 2026-11-01** (confirmación global del supervisor).
- **P-006** Nombre del repo: `bitchat-pulse`, con "Unofficial" en README y descripción. Alternativas: `bitchat-relay-watch`, `mesh-pulse`. → **CONFIRMADA 2026-11-01** (confirmación global del supervisor).
- **P-007** Fase 0 de verificación contra el repo oficial de Bitchat antes de escribir código. → **CONFIRMADA 2026-11-01** (confirmación global del supervisor).
- **P-008** Frontend: Vite + TypeScript + MapLibre GL. → **CONFIRMADA 2026-11-01** (confirmación global del supervisor).
- **P-009** Detección de picos con EWMA/z-score por celda, con *gating* por salud del relay (picos "no concluyentes" si un relay estaba degradado, caído o silencioso). → **CONFIRMADA 2026-11-01** (confirmación global del supervisor).
- **P-010** Licencia MIT. → **CONFIRMADA 2026-11-01** (confirmación global del supervisor).
- **P-011** Monorepo (`collector/` + `web/` en el mismo repo). → **CONFIRMADA 2026-10-31** como **D-010**.
- **P-012** Hallazgo para el post técnico: "¿cuánta información revelan los canales geohash públicos?" y "% de relays fiables". Solo si los datos lo sostienen. → **CONFIRMADA 2026-11-01** (confirmación global del supervisor).
- **P-013** Desplegar el colector pronto (tras la fase 1) para acumular histórico, aunque no exista frontend. → **CONFIRMADA 2026-11-01** (confirmación global; el despliegue se ejecuta en la fase 4, no tras la fase 1).

## ABIERTAS
Ver `docs/OPEN_QUESTIONS.md`. Ninguna se resuelve sin el supervisor o sin verificación (fase 0).

## Registro de decisiones nuevas
(El agente añade aquí: fecha, opciones, motivo, estado.)

### 2026-10-31 — Fase 0 (verificación). Propuestas derivadas de los hechos de FACTS.md
- **P-014** ~~[PROPUESTA]~~ → **CONFIRMADA 2026-10-31** como **D-009**. Lista de relays a sondear: el colector debe sondear los relays del directorio geográfico oficial (`relays/online_relays_gps.csv`, 441 entradas), no solo los 4 built-in. Opciones: (a) usar el CSV tal cual como fuente de relays a comprobar; (b) usar solo los 4 built-in; (c) ambos (CSV + built-in). Motivo: verificado que el tráfico de canales por ubicación viaja por los relays cercanos al geohash (FACTS.md, H-4), no por los built-in. Obtención del CSV: copia versionada en el repo, con cabecera de procedencia y refresco manual/CI (decisión D-009).
- **P-015** ~~[PROPUESTA]~~ → **CONFIRMADA 2026-10-31** como **D-007**. `GEOHASH_MAX_PRECISION=5` se mantiene como política de privacidad de este proyecto, aunque el cliente oficial publica canales hasta precisión 8 (FACTS.md, H-3). Motivo: con precisión ≥6 se observa tráfico de barrio; el objetivo es el semáforo de salud, no el detalle fino. Documentar el descarte de celdas finas.
- **P-016** ~~[PROPUESTA]~~ → **CONFIRMADA 2026-10-31** como **D-008**. Estados del semáforo: mantener los 4 (OK, degradado, down, incompatible) más SILENCIOSO (P-001), con criterios de incompatibilidad basados en NIP-11 (`auth_required`, `min_pow_difficulty` > 8, `payment_required`, kinds rechazados) y NIP-66 (tag `R`). Fuente: FACTS.md H-7, Q-011. (El quinto estado SILENCIOSO: Q-018 **resuelto**, confirmado → D-011.)

### 2026-10-31 — Fase 1 (colector y sondeo). Confirmadas por el supervisor el 2026-11-01

Contexto: se expuso el plan al inicio de la fase y la herramienta de preguntas se interrumpió dos veces por reinicios del servidor. Se aplicaron las opciones recomendadas (reversibles) y se dejan aquí registradas para su revisión. Ninguna contradice una CONFIRMADA.

- **P-017** [CONFIRMADA 2026-11-01] **EOSE lento = DEGRADADO, no DOWN.** DOWN se reserva a fallo TCP/TLS/WS o timeout de handshake. Motivo: un relay que acepta el WebSocket pero tarda en responder no está caído; mezclarlos ensucia el histórico y el gating de picos (P-009). Alternativa descartada: cualquier timeout = DOWN.
- **P-018** [CONFIRMADA 2026-11-01] **NIP-66 tag `R` diferido a fase 2.** Fase 1 implementa INCOMPATIBLE solo con NIP-11 + `CLOSED`/`NOTICE`, que es lo que pide el prompt. Motivo: leer el tag `R` exige suscribirse a eventos 30166 de monitores externos (terceros) y D-008 no exige tenerlo en fase 1. Riesgo asumido: algún relay incompatible solo por `R` se clasificará como OK/DEGRADADO hasta fase 2. Ver Q-023. A 2026-11-01 el tag `R` sigue **sin implementar**: no se abordó en la fase 2.
- **P-019** [CONFIRMADA 2026-11-01] **`collect` suscribe a toda la lista D-009** (327 endpoints únicos), abriendo conexiones en lotes acotados (`max_concurrent_subscriptions`, defecto 100) y con backoff por relay. No se descartan relays por defecto. Motivo: el tráfico geo viaja por los 5 relays más cercanos a cada geohash (FACTS.md H-4); escuchar un subconjunto sesgaría el flujo. Alternativa: subconjunto top-N.
- **P-020** [CONFIRMADA 2026-11-01] **SILENCIOSO exige cobertura de escucha**, medida con una cuarta tabla `collector_sessions(relay, started_at, ended_at)` (solo relay + timestamps). Si la cobertura de la ventana es < `silent_coverage_min_ratio` (75 %), el estado es `OK/no_flow_coverage` en vez de SILENCIOSO. Motivo: sin esta tabla, un colector parado haría parecer "silenciosos" a todos los relays, es decir, datos inventados. El prompt solo pedía 3 tablas; esta se añade por honestidad de datos.
- **P-021** [CONFIRMADA 2026-11-01] **Precedencia DOWN → INCOMPATIBLE → DEGRADADO → SILENCIOSO → OK**, y **0 eventos ⇒ SILENCIOSO** (nunca `flow_below_baseline`). Motivo: D-011 define el cero como "no concluyente"; un relay que pasa de mucho tráfico a cero no debe marcarse como degradado por la regla de ratio. Cubierto por tests de precedencia.
- **P-022** [CONFIRMADA 2026-11-01] **Intermitencia medida con el historial de sondas** (`recent_probe_window=6`, `recent_disconnect_threshold=2`) en lugar de registrar cada desconexión del colector. Motivo: `probe` y `collect` son procesos independientes; el historial de `relay_probes` ya es una muestra de disponibilidad y evita otra tabla.
- **P-023** [CONFIRMADA 2026-11-01] **Línea base = mediana de eventos por bucket** sobre los 12 buckets completados anteriores a la ventana, y solo se aplica si hay ≥6 buckets y la esperanza es ≥3 eventos. Motivo: la mediana ignora picos puntuales; sin historia suficiente la regla de flujo se desactiva en vez de adivinar.
- **P-024** [CONFIRMADA 2026-11-01] **vitest ^5** en lugar de ^3 (D-010 solo fija "vitest"). Motivo: `npm audit` marcaba 3 vulnerabilidades (2 críticas) en tinypool/@vitest/mocker de la rama 3; con 5.0.5 queda en 0 y los 114 tests siguen pasando. Es dependencia de desarrollo, no de runtime.


### 2026-11-01 — Fase 2 (detección de picos). Confirmadas por el supervisor el 2026-11-01

Ninguna contradice una CONFIRMADA. El supervisor verificó la fase 1 (`npm ci`,
`npm test`, `npm run typecheck`) y confirmó estas propuestas el 2026-11-01.

- **P-025** [CONFIRMADA 2026-11-01] **Suelo de Poisson en sigma**: `sigma = max(sigma_EWMA, sigma_floor, sqrt(media))`. Motivo: con ventanas de conteo y una varianza EWMA calculada con pocas observaciones, sigma se subestima y el ruido normal supera `z ≥ 3`. Medido en el banco sintético: la varianza EWMA sola produjo **490 falsos positivos**; con el suelo, 0. Coste: los picos deben superar `media + 3·sqrt(media)` (para media 8, ≥16,5 eventos), lo que reduce algo la sensibilidad. Alternativa descartada: subir `detection_z_threshold`, que también amortigua picos reales.
- **P-026** [CONFIRMADA 2026-11-01] **Línea base sin tabla de estado**: se recalcula desde el inicio de la serie en cada `detect` y la idempotencia se garantiza con `UNIQUE(geohash, kind, window_start)` + upsert. Motivo: una tabla de estado se desincroniza al cambiar `α`, umbrales o el rango, y hace que dos ejecuciones den resultados distintos. Coste: O(n) por ejecución (asumible con miles de ventanas). `--reset` reconstruye un rango cuando cambian los umbrales.
- **P-027** [CONFIRMADA 2026-11-01] **Persistir también los candidatos no concluyentes**, con `state = no_concluyente` y motivo textual (`health:...`, `no_prior_activity`). Motivo: el prompt pide marcar los candidatos con relay degradado y no publicarlos; guardarlos permite auditar el gating y explicar por qué no hay alerta. Los `not_peak` no se guardan (serían millones de filas).
- **P-028** [CONFIRMADA 2026-11-01] **Política de gating**: solo relays que aportaron eventos en la ventana; **cualquier** estado dentro de ±`detection_health_tolerance_seconds` (un fallo transitorio seguido de recuperación también bloquea); `DOWN`/`DEGRADADO`/`SILENCIOSO` bloquean; `INCOMPATIBLE` no bloquea; relay sin sonda se marca `health_unknown:N` pero **no** bloquea. Motivo: descartar todo lo no sondeado dejaría la detección inservible con sondas cada 3 min; bloquear por `INCOMPATIBLE` ocultaría justo la anomalía de un relay que no debería estar aportando. Contrapartida: un relay caído que no aportó no aparece como contribuyente (falso positivo posible, documentado en `docs/DETECTION.md`).
- **P-029** [CONFIRMADA 2026-11-01] **Franja `dow_hour` por defecto y configurable** (`detection_slot_mode = "hour"` como alternativa), siempre en **UTC**. Motivo: es el modelo que pide el prompt; UTC evita inventar una zona horaria por geohash. Hallazgo: con buckets de 5 min cada franja recibe 12 observaciones por semana, así que `min_observations = 4` se alcanza en ~20 min de datos de esa hora, no en 4 semanas. `hour` reduce el número de franjas (más datos por franja) a costa de mezclar días laborables y fines de semana.
- **P-030** [CONFIRMADA 2026-11-01] **Dos backtests separados**: `--synthetic` (etiquetado, determinista, con precision/recall) y datos reales (solo cobertura y salidas, **sin** precision/recall porque no hay picos etiquetados). Motivo: publicar precisión sobre tráfico real sin etiquetas sería maquillar el resultado.

### 2026-11-01 — Fase 3 (exportación pública). Confirmadas por el supervisor el 2026-11-01

Ninguna contradice una CONFIRMADA. Confirmadas por el supervisor el 2026-11-01.

- **P-031** [CONFIRMADA 2026-11-01] **Contrato de exportación**: `status.json` publica el estado actual por relay y el historial de 24 h como **segmentos de estado consecutivos** (no cada sondeo); `activity.json` publica por celda una serie **horaria de 24 h** y **diaria de 7 d** (solo tramos con eventos); `anomalies.json` publica **solo** `state = pico`. Motivo: 327 relays × sondeos cada 3 min son ~157 k puntos al día, imposibles de servir cada 5 min; los segmentos y las series agregadas mantienen la información útil para el frontend con archivos de decenas o cientos de KB. Los `no_concluyente` se quedan en la BD para auditar el gating (P-027) y no se publican.
- **P-032** [CONFIRMADA 2026-11-01] **K se aplica después del truncado y en ambas ventanas**: una celda se publica solo si suma ≥ `k_min_events` en 24 h **y** en 7 d; los picos, si `events ≥ k_min_events`. Motivo: si K solo se comprobara en 7 d, una celda con 3 eventos hoy aparecería en la serie de 24 h; si solo se comprobara en 24 h, una celda con 3 eventos hoy y 300 esta semana seguiría siendo publicable por la ventana de 7 d. Exigir ambas es la opción conservadora. Es un umbral sobre **eventos agregados por relay**, no sobre usuarios (Q-030), y está documentado como tal. Al truncar a una precisión menor, las celdas se suman antes de aplicar K, nunca se reparten.
- **P-033** [CONFIRMADA 2026-11-01] **Escritura atómica por archivo + exportador de una pasada o bucle**: temporal en el mismo directorio, `fsync`, `rename`; `pulse export` hace una pasada y `--every N` repite cada N segundos. Motivo: el prompt exige atomicidad y un exportador cada 5 min; el scheduler real (systemd timer, cron o Cloudflare) es fase 4. Los cuatro archivos no forman una transacción única: se documenta la ventana de milisegundos en `docs/DATA_CONTRACT.md` en vez de inventar un manifiesto.
- **P-034** [CONFIRMADA 2026-11-01] **`ajv` como devDependency** para validar los esquemas en tests. Motivo: JSON Schema draft-07 con `$ref` no se valida bien con un validador casero; `ajv` es el validador de referencia, MIT y solo de desarrollo (no entra en runtime ni en la imagen). Alternativa descartada: escribir un subconjunto propio, que daría falsa confianza.
- **P-035** [CONFIRMADA 2026-11-01] **`schema_version = "1"` y ejemplos reales**: cualquier cambio en el conjunto de campos incrementa la versión y se despliega junto con los esquemas (`additionalProperties: false`); los ejemplos de `/examples` son una **instantánea real** del colector, no un fixture sintético, por elección del supervisor. La instantánea del 2026-11-01T07:29Z tiene 327 relays, 81 celdas y **0 picos**, así que `anomalies.json` está vacío; la forma de un pico queda en el esquema y en `docs/DATA_CONTRACT.md`. Motivo: un ejemplo con datos inventados se confundiría con una promesa de datos reales; una instantánea fechada es verificable y no expone nada que el export no publique ya.

### 2026-11-01 — Fase 4 (despliegue). Confirmadas por el supervisor el 2026-11-01

Ninguna contradice una CONFIRMADA. Confirmadas por el supervisor el 2026-11-01.

- **P-036** [CONFIRMADA 2026-11-01] **Proceso único `serve` con `collect` como hijo**: un contenedor/un proceso ejecuta `serve`, que arranca HTTP, supervisa `pulse collect`, y programa sondeo/export/backup. Motivo: SQLite con un solo escritor principal + WAL evita carreras entre procesos; Fly.io/VPS con un solo proceso es más simple y `healthz` puede saber si el colector está vivo. Alternativa (cinco servicios en compose) descartada por complejidad y riesgo de múltiples escritores. El hijo se relanza con 5 s de retraso.
- **P-037** [CONFIRMADA 2026-11-01] **`/healthz` con 200/503 y antigüedad**: `buildHealth` abre SQLite en modo solo lectura, lee frescura de `public-data/meta.json`, comprueba si el hijo `collect` corre y compara sondeo/export con `health_max_probe_age_seconds` (600) y `health_max_export_age_seconds` (900). Nunca filtra rutas ni detalles de error. Motivo: el load balancer/monitor necesita un estado claro sin exponer la BD.
- **P-038** [CONFIRMADA 2026-11-01] **Backup online con `better-sqlite3.backup` + retención**: copia online (el colector puede seguir escribiendo), nombre UTC, retención solo sobre `pulse-*.db`, verificación `integrity_check`. Motivo: `sqlite3 .backup` no está garantizado en la imagen; el API nativo funciona online. Copia fuera del servidor sigue pendiente (Q-036).
- **P-039** [CONFIRMADA 2026-11-01] **Static `/data/*` en lista blanca + CORS exacto + sin caché agresivo**: solo `meta,status,activity,anomalies.json`; `PULSE_CORS_ORIGIN` exacto o vacío (sin `*`); `Cache-Control: public, max-age=public_cache_seconds` (60); `X-Content-Type-Options: nosniff`; HEAD soportado; 404/405. Motivo: evitar servir temporales/backups, cumplir "solo agregados", minimizar caché por si se regenera.
- **P-040** [CONFIRMADA 2026-11-01] **Imagen no root + volumen único + puerto loopback por defecto**: multi-stage `node:22-bookworm-slim`, `USER pulse` (10001), `PULSE_BIND=127.0.0.1` por defecto en compose, volumen nombrado `/data`. `busy_timeout=5000` por seguridad con hijo+padre. Motivo: minimizar superficie, compatible con proxy inverso, y evitar exposición directa. Docker/Fly sin verificar aún.

### 2026-11-01 — Fase 5 (frontend estático). Confirmadas por el supervisor el 2026-11-01

Ninguna contradice una CONFIRMADA. Confirmadas por el supervisor el 2026-11-01.

- **P-041** [CONFIRMADA 2026-11-01] **Stack Vite + TypeScript + MapLibre GL**: sin frameworks pesados. Motivo: estático, ligero, fácil de servir desde Cloudflare Pages/VPS estático, MapLibre es open-source para mostrar celdas geohash. Los tiles se documentarán con su política de uso. No se añaden analíticas ni cookies.

### 2026-11-01 — Fase 6 (CI/CD). Confirmadas por el supervisor el 2026-11-01

Ninguna contradice una CONFIRMADA. Confirmadas por el supervisor el 2026-11-01.

- **P-042** [CONFIRMADA 2026-11-01] **GitHub Actions + Cloudflare Pages**: CI ejecuta lint/typecheck/tests/build para collector y web en PR/push a main. Despliegue a Cloudflare Pages con previews por rama y producción desde main. Secretos gestionados por el supervisor (sin valores en repo). Motivo: Pages es estático, gratuito, previews útiles, integración nativa.

### 2026-11-01 — Fase 7 (polish). Confirmadas por el supervisor el 2026-11-01

Ninguna contradice una CONFIRMADA. Confirmadas por el supervisor el 2026-11-01.

- **P-043** [CONFIRMADA 2026-11-01] **Licencia MIT**: se añade `LICENSE` MIT (P-010). Motivo: permisiva, compatible con proyectos comunitarios, facilita forks/uso. Proyecto no oficial, sin relación con Bitchat ni su autor.

### 2026-11-04 — Mapa de relays (como bitmap.lat). Confirmada por el supervisor

Ninguna contradice una CONFIRMADA. Confirmada por el supervisor el 2026-11-04.

- **P-044** [CONFIRMADA 2026-11-04] **Mostrar relays en mapa con ubicaciones verificables**: Añadir capa de relays al mapa con marcadores diferenciados por estado. Solo se mostrarán relays con coordenadas explícitas (NIP-11 u otra fuente verificable). Se marcará claramente como "approximate/unverified". No se usará geolocalización por IP por defecto. Motivo: ofrecer vista similar a bitmap.lat pero manteniendo el principio "solo lo verificable" del proyecto.

### 2026-11-08 — Poblado de ubicaciones de relays. Confirmada por el supervisor

Ninguna contradice una CONFIRMADA. Confirmada por el supervisor el 2026-11-08.

- **P-045** [CONFIRMADA 2026-11-08] **Ubicaciones desde el CSV geográfico versionado, sin geolocalización por IP**: `relays-locations.json` se genera desde `config/online_relays_gps.csv` (D-009) con el propio parser del colector (`loadRelays` en `collector/src/relays.ts`). Resultado: 326 entradas con `source: "upstream_csv"` y `verified: false`; `relay.damus.io` queda fuera por no tener coordenadas. La exactitud del directorio upstream no la verifica este proyecto (`config/RELAYS.md`). Motivo: es la única fuente explícita y versionada disponible; NIP-11 no expone ubicación y la geolocalización por IP se descarta por poco fiable (P-044).

### 2026-11-09 — Rediseño del frontend. Confirmada por el supervisor

Ninguna contradice una CONFIRMADA. Confirmada por el supervisor el 2026-11-09.

- **P-046** [CONFIRMADA 2026-11-09] **Mapa primero + tabla paginada + tiles OpenFreeMap dark**: el mapa pasa a primera sección con tira resumen clicable; la lista de relays se convierte en tabla con filtros, buscador y paginación clásica; las anomalías quedan en tabla de 24 h (el contrato v1 no da para histórico); los tiles pasan de demotiles a OpenFreeMap dark (gratis, sin clave, verificado); popups y controles en tema oscuro con contenido construido por DOM. Motivo: con 327 relays la lista no era navegable; el mapa es lo primero que debe entenderse; el CSP anterior bloqueaba los tiles en producción (`connect-src 'self'`) y el CSS de MapLibre venía de un CDN tercero.


