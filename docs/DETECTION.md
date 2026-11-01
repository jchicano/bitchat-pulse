# Detección de picos (fase 2)

Objetivo: detectar **subidas anómalas de actividad** por celda de geohash y
descartar los falsos positivos que provienen de problemas de relays (P-009,
D-011). Solo agregados: la entrada son las ventanas de `activity_buckets`
(relay, geohash ≤ 5, ventana de 5 min, kind, contador). Nunca contenido,
pubkeys, nicks ni ids de evento.

Qué **no** hace esta fase:

- no publica nada en relays (solo lectura, igual que la fase 1);
- no decide "qué está pasando" en una celda, solo si el volumen observado se
  sale de su propia línea base;
- no usa NIP-66 para saber qué relays *deberían* cubrir una celda (P-018).

## Modelo

Celda = `(geohash, kind)`. Franja = `(día de la semana, hora UTC)` si
`detection_slot_mode = "dow_hour"` (por defecto, lo que pide el prompt) o solo
`hora` si se pone `"hour"`. Los timestamps son UTC porque un geohash no dice en
qué zona horaria está: asumir hora local por celda sería inventar información.

Por cada `(celda, franja)` se mantiene una **EWMA** de la media y de la varianza
(forma RiskMetrics), actualizada una vez por ventana completada:

```
media_t   = α·x_t + (1−α)·media_{t−1}
var_t     = (1−α)·(var_{t−1} + α·(x_t − media_{t−1})²)
sigma_t   = max( sqrt(var_t), sigma_floor, sqrt(max(media_t, 0)) )
```

El último término es el **suelo de Poisson** (P-025): con datos de conteo, la
varianza de una ventana es al menos su media. Sin él, una EWMA de varianza
calculada con pocas observaciones subestima sigma y convierte ruido normal en
"3 sigmas" (medido en el banco sintético, ver más abajo).

- Una celda aporta **una observación por ventana cubierta** entre su primera y
  su última aparición, incluidas las ventanas con 0 eventos. Las ventanas sin
  ninguna fila en la base (colector parado) **no** se inventan: se saltan.
- Con `bucket_minutes = 5`, una franja `(día, hora)` recibe 12 observaciones por
  semana. `detection_min_observations = 4` se alcanza, por tanto, con ~20 min de
  datos de esa hora, no con 4 semanas. El precio es que la varianza inicial sale
  de muy pocas muestras (de ahí el suelo de Poisson).
- **Arranque en frío**: mientras `observations < detection_min_observations` la
  franja está `no_baseline` y **nunca** puede producir un pico.

## Detector (función pura)

`assessPeak(eventos, baseline, umbrales) → {score, verdict, reason}` con
`score = (eventos − media) / sigma`. La función pura evalúa **un punto** contra
la base ya calculada; recorrer la serie en orden (y no mirar el futuro) es
responsabilidad del motor, que la reproduce ventana a ventana. Orden de reglas,
y el motivo que se guarda:

| # | Condición | Veredicto |
|---|-----------|-----------|
| 1 | franja en frío | `not_peak` / `no_baseline` |
| 2 | 0 eventos | `not_peak` / `no_events` |
| 3 | eventos < `detection_min_absolute_events` | `not_peak` / `below_min_events` |
| 4 | media de la franja ≤ 0 | `inconclusive` / `no_prior_activity` (D-011) |
| 5 | `score ≥ detection_z_threshold` | `peak` / `peak` |
| 6 | resto | `not_peak` / `below_threshold` |

El piso absoluto (defecto 5) evita que un salto de 0 a 3 mensajes en una celda
casi vacía se venda como pico. La regla 4 aplica D-011: un salto desde actividad
cero es **no concluyente**, no un pico.

## Gating por salud

Solo se evalúa para candidatos a pico (no para todas las ventanas), así que el
coste es bajo. Para la ventana `[inicio, inicio + 5 min]`:

1. contribuyentes = relays con filas en `activity_buckets` para esa celda y
   ventana;
2. para cada uno se toman **todos los estados** de `relay_status_history` dentro
   de `[inicio − tolerancia, fin + tolerancia]`
   (`detection_health_tolerance_seconds`, defecto 300 s); un fallo transitorio
   seguido de recuperación también bloquea;
3. si algún contribuyente tenía `DOWN`, `DEGRADADO` o `SILENCIOSO` en ese
   intervalo, el candidato se guarda como **`no_concluyente`** con motivo
   `health:ESTADO:relay` (y `(+N)` si había más);
4. si todos están `OK`, se guarda como **`pico`**;
5. si a algún contribuyente le falta sonda en la ventana, **no** se descarta el
   pico, pero el motivo lo dice: `health_unknown:N`.

`INCOMPATIBLE` no bloquea: un relay que rechaza los kinds de Bitchat no puede
haber aportado eventos legítimos; si aparece como contribuyente es otra señal y
se documenta, no se usa como excusa para descartar.

## Persistencia

Migración v2 de SQLite:

```sql
CREATE TABLE anomalies (
  anomaly_id      INTEGER PRIMARY KEY AUTOINCREMENT,
  geohash         TEXT    NOT NULL,   -- ya truncado a ≤ 5
  kind            INTEGER NOT NULL,
  window_start    INTEGER NOT NULL,
  events          INTEGER NOT NULL,
  baseline_events REAL    NOT NULL,
  score           REAL    NOT NULL,
  state           TEXT    NOT NULL,   -- pico | no_concluyente
  reason          TEXT    NOT NULL,
  detected_at     INTEGER NOT NULL
);
CREATE UNIQUE INDEX idx_anomalies_unique ON anomalies (geohash, kind, window_start);
```

La clave única hace que `detect` sea **idempotente**: re-ejecutar la misma
ventana actualiza la fila en vez de duplicarla. La línea base **no** se guarda:
se recalcula desde el principio de la serie en cada ejecución (determinista y
sin estado que se desincronice). Si cambian los umbrales, las filas viejas que ya
no cumplen siguen ahí: usar `detect --reset` para reconstruir el rango.

## CLI

```bash
npm run detect -- --since 14d                 # evalúa y guarda picos/no concluyentes
npm run detect -- --since 7d --dry-run        # solo informa
npm run detect -- --since 7d --reset          # borra el rango y recalcula
npm run anomalies -- --last 24h               # lista guardada
npm run anomalies -- --last 7d --state pico --json
npm run backtest -- --synthetic               # banco etiquetado, determinista
npm run backtest -- --since 14d               # datos reales: cobertura + salidas
```

## Backtest sintético (resultado medido)

`npm run backtest -- --synthetic`, 2026-11-01, configuración de
`config/thresholds.example.json`: **42 días × 288 ventanas = 12 096 ventanas**,
5 celdas sintéticas, semilla fija.

| Escenario | Esperado | Resultado |
|-----------|----------|-----------|
| s1: pico real sobre base estable (60 vs media 8) | `pico` | `pico` |
| s2: 0→3 eventos | `not_peak` | `below_min_events` |
| s3: salto desde media 0 | `no_concluyente` (D-011) | `no_prior_activity` |
| s4: pico real con relay contribuyente DEGRADADO | `no_concluyente` | `health:DEGRADADO` |
| s5: primer bucket de una celda (sin base) | `not_peak` | `no_baseline` |

Métricas: **tp=1, fp=0, missed=0, gated=1, precision=1, recall=0,5**. El recall
es 0,5 a propósito: cuenta solo picos publicados; el pico real bloqueado por el
gating no es un acierto publicable.

**Medición durante el desarrollo (no reproducible sin revertir el suelo de
Poisson)**: con la varianza EWMA sola, la misma serie produjo **490 falsos
positivos** sobre ruido normal. Ese es el motivo de P-025.

El banco sintético **no** estima la precisión real: ejercita reglas, no tráfico.

## Backtest sobre datos reales

`npm run backtest -- --since 14d` (instantánea 2026-11-01T07:20Z, con el
colector acumulando desde la fase 1):

- 635 filas de bucket, 140 celdas, 6 relays, **10 ventanas** de 5 min;
- 580 evaluaciones: 578 `no_baseline` y 2 `below_min_events` (ninguna celda
  alcanzó 4 observaciones en su franja con al menos 5 eventos, porque el
  colector no ha estado corriendo de forma continua);
- 0 candidatos, 0 picos.

El tráfico real **no tiene picos etiquetados**, así que el informe no inventa
precisión ni recall: solo cobertura y salidas crudas. Para un backtest real con
sentido hacen falta días de colector continuo (P-013).

## Falsos positivos conocidos

1. **Dedupe solo en memoria, por relay y sesión.** Si un relay reconecta y
   reenvía eventos ya vistos, o si el mismo evento llega por varios relays, cada
   copia cuenta (el agregado es "eventos observados por relay"). Un reintento
   masivo puede parecer un pico. Mitigación futura: dedupe persistente por
   `(relay, id)` **sin guardar el id en claro** (hash con sal), o contar eventos
   únicos entre relays.
2. **Sondas cada ~3 min.** El estado de salud no cubre el minuto exacto del
   pico; la tolerancia de 300 s es una aproximación.
3. **Relay caído que no contribuyó no se puede gatear.** Si un relay estaba DOWN
   durante la ventana, no tiene filas y no aparece como contribuyente: la celda
   se ve más *silenciosa*, no más activa. Sin NIP-66 no sabemos qué relays
   deberían cubrir la celda (Q-027).
4. **Eventos sin tag `g` o con `g` inválido** se descartan antes del agregado
   (F1-4, Q-024): la serie mide solo tráfico con geohash utilizable.
5. **Hora UTC**: un pico local de las 20:00 en UTC−3 cae en la franja de las
   23:00 UTC; la franja no coincide con el ritmo local de la celda.
6. **Ventanas totalmente vacías**: si ningún relay de la flota reporta nada, la
   ventana no existe en la base y no se observa como cero. Solo se observan
   ceros cuando la flota estaba activa (evita inventar datos).
7. **Cambios de umbral** dejan filas antiguas si no se usa `--reset`.

## Falsos negativos conocidos

1. **Un pico que ocupa toda la hora** se absorbe en su propia franja
   `(día, hora)`: la línea base sube con él.
2. **α = 0,3** da una memoria efectiva de ~6 observaciones (media hora de esa
   franja). Picos recurrentes semana a semana se normalizan; α menor alarga la
   memoria y sube la sensibilidad, a costa de más falsos positivos.
3. **Piso absoluto**: brotes de 1–4 eventos en celdas casi vacías nunca se
   reportan (decisión deliberada).
4. **Arranque en frío**: las primeras 4 observaciones de cada franja no pueden
   producir picos.
5. **Gating incompleto**: sin sondas del propio colector, `health_unknown` no
   bloquea; con la flota sondeada cada 3 min, un pico de 5 min puede colarse
   entre dos sondas.
6. **NIP-66 `R` diferido** (P-018): un relay incompatible puede figurar como OK.

## Reproducir

```bash
npm ci
npm test                       # 165 tests, incluye detección y privacidad
npm run typecheck
npm run backtest -- --synthetic
npm run collect -- --relay wss://nos.lol,wss://yabu.me --duration-seconds 900
npm run detect -- --since 1d
npm run anomalies -- --last 1h
```

## Decisiones y preguntas abiertas

- Decisiones de esta fase: `DECISIONS.md` P-025…P-029 (propuestas, pendientes de
  confirmación del supervisor).
- Preguntas nuevas: `docs/OPEN_QUESTIONS.md` Q-027…Q-031.
