# DECISIONS.md

Estado a fecha 2026-10-31. Origen: conversación entre el supervisor (Jay) y Claude como asesor.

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

## PROPUESTAS (hechas por Claude, SIN confirmación explícita del supervisor)
- **P-001** Quinto estado **SILENCIOSO** (relay que funciona pero sin tráfico de Bitchat). El supervisor pidió cuatro estados; este es añadido. Motivo: evitar falsos "down" por baja actividad. → **CONFIRMADA 2026-10-31** como **D-011**.
- **P-002** ~~Stack del colector~~ → **CONFIRMADA 2026-10-31** como **D-010** (TypeScript + Node, `ws`, `better-sqlite3`, `vitest`).
- **P-003** Privacidad por diseño: solo agregados, k-anonimato K=5, geohash máx. precisión 5. Valores NO medidos.
- **P-004** Arquitectura de despliegue: colector en VPS o Fly.io (proceso 24/7); frontend estático en Cloudflare Pages; el frontend solo lee JSON públicos, nunca la base de datos.
- **P-005** Sin dominio propio al inicio (usar `*.pages.dev`); comprar uno si hay tracción.
- **P-006** Nombre del repo: `bitchat-pulse`, con "Unofficial" en README y descripción. Alternativas: `bitchat-relay-watch`, `mesh-pulse`.
- **P-007** Fase 0 de verificación contra el repo oficial de Bitchat antes de escribir código.
- **P-008** Frontend: Vite + TypeScript + MapLibre GL.
- **P-009** Detección de picos con EWMA/z-score por celda, con *gating* por salud del relay (picos "no concluyentes" si un relay estaba degradado, caído o silencioso).
- **P-010** Licencia MIT.
- **P-011** Monorepo (`collector/` + `web/` en el mismo repo). → **CONFIRMADA 2026-10-31** como **D-010**.
- **P-012** Hallazgo para el post técnico: "¿cuánta información revelan los canales geohash públicos?" y "% de relays fiables". Solo si los datos lo sostienen.
- **P-013** Desplegar el colector pronto (tras la fase 1) para acumular histórico, aunque no exista frontend.

## ABIERTAS
Ver `docs/OPEN_QUESTIONS.md`. Ninguna se resuelve sin el supervisor o sin verificación (fase 0).

## Registro de decisiones nuevas
(El agente añade aquí: fecha, opciones, motivo, estado.)

### 2026-10-31 — Fase 0 (verificación). Propuestas derivadas de los hechos de FACTS.md
- **P-014** ~~[PROPUESTA]~~ → **CONFIRMADA 2026-10-31** como **D-009**. Lista de relays a sondear: el colector debe sondear los relays del directorio geográfico oficial (`relays/online_relays_gps.csv`, 441 entradas), no solo los 4 built-in. Opciones: (a) usar el CSV tal cual como fuente de relays a comprobar; (b) usar solo los 4 built-in; (c) ambos (CSV + built-in). Motivo: verificado que el tráfico de canales por ubicación viaja por los relays cercanos al geohash (FACTS.md, H-4), no por los built-in. Obtención del CSV: copia versionada en el repo, con cabecera de procedencia y refresco manual/CI (decisión D-009).
- **P-015** ~~[PROPUESTA]~~ → **CONFIRMADA 2026-10-31** como **D-007**. `GEOHASH_MAX_PRECISION=5` se mantiene como política de privacidad de este proyecto, aunque el cliente oficial publica canales hasta precisión 8 (FACTS.md, H-3). Motivo: con precisión ≥6 se observa tráfico de barrio; el objetivo es el semáforo de salud, no el detalle fino. Documentar el descarte de celdas finas.
- **P-016** ~~[PROPUESTA]~~ → **CONFIRMADA 2026-10-31** como **D-008**. Estados del semáforo: mantener los 4 (OK, degradado, down, incompatible) más SILENCIOSO (P-001), con criterios de incompatibilidad basados en NIP-11 (`auth_required`, `min_pow_difficulty` > 8, `payment_required`, kinds rechazados) y NIP-66 (tag `R`). Fuente: FACTS.md H-7, Q-011. (El quinto estado SILENCIOSO: Q-018 **resuelto**, confirmado → D-011.)

### 2026-10-31 — Fase 1 (colector y sondeo). PROPUESTAS del agente, pendientes de confirmación del supervisor

Contexto: se expuso el plan al inicio de la fase y la herramienta de preguntas se interrumpió dos veces por reinicios del servidor. Se aplicaron las opciones recomendadas (reversibles) y se dejan aquí registradas para su revisión. Ninguna contradice una CONFIRMADA.

- **P-017** [PROPUESTA] **EOSE lento = DEGRADADO, no DOWN.** DOWN se reserva a fallo TCP/TLS/WS o timeout de handshake. Motivo: un relay que acepta el WebSocket pero tarda en responder no está caído; mezclarlos ensucia el histórico y el gating de picos (P-009). Alternativa descartada: cualquier timeout = DOWN.
- **P-018** [PROPUESTA] **NIP-66 tag `R` diferido a fase 2.** Fase 1 implementa INCOMPATIBLE solo con NIP-11 + `CLOSED`/`NOTICE`, que es lo que pide el prompt. Motivo: leer el tag `R` exige suscribirse a eventos 30166 de monitores externos (terceros) y D-008 no exige tenerlo en fase 1. Riesgo asumido: algún relay incompatible solo por `R` se clasificará como OK/DEGRADADO hasta fase 2. Ver Q-023.
- **P-019** [PROPUESTA] **`collect` suscribe a toda la lista D-009** (327 endpoints únicos), abriendo conexiones en lotes acotados (`max_concurrent_subscriptions`, defecto 100) y con backoff por relay. No se descartan relays por defecto. Motivo: el tráfico geo viaja por los 5 relays más cercanos a cada geohash (FACTS.md H-4); escuchar un subconjunto sesgaría el flujo. Alternativa: subconjunto top-N.
- **P-020** [PROPUESTA] **SILENCIOSO exige cobertura de escucha**, medida con una cuarta tabla `collector_sessions(relay, started_at, ended_at)` (solo relay + timestamps). Si la cobertura de la ventana es < `silent_coverage_min_ratio` (75 %), el estado es `OK/no_flow_coverage` en vez de SILENCIOSO. Motivo: sin esta tabla, un colector parado haría parecer "silenciosos" a todos los relays, es decir, datos inventados. El prompt solo pedía 3 tablas; esta se añade por honestidad de datos.
- **P-021** [PROPUESTA] **Precedencia DOWN → INCOMPATIBLE → DEGRADADO → SILENCIOSO → OK**, y **0 eventos ⇒ SILENCIOSO** (nunca `flow_below_baseline`). Motivo: D-011 define el cero como "no concluyente"; un relay que pasa de mucho tráfico a cero no debe marcarse como degradado por la regla de ratio. Cubierto por tests de precedencia.
- **P-022** [PROPUESTA] **Intermitencia medida con el historial de sondas** (`recent_probe_window=6`, `recent_disconnect_threshold=2`) en lugar de registrar cada desconexión del colector. Motivo: `probe` y `collect` son procesos independientes; el historial de `relay_probes` ya es una muestra de disponibilidad y evita otra tabla.
- **P-023** [PROPUESTA] **Línea base = mediana de eventos por bucket** sobre los 12 buckets completados anteriores a la ventana, y solo se aplica si hay ≥6 buckets y la esperanza es ≥3 eventos. Motivo: la mediana ignora picos puntuales; sin historia suficiente la regla de flujo se desactiva en vez de adivinar.
- **P-024** [PROPUESTA] **vitest ^5** en lugar de ^3 (D-010 solo fija "vitest"). Motivo: `npm audit` marcaba 3 vulnerabilidades (2 críticas) en tinypool/@vitest/mocker de la rama 3; con 5.0.5 queda en 0 y los 114 tests siguen pasando. Es dependencia de desarrollo, no de runtime.

