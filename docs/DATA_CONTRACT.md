# Contrato de datos públicos (fase 3)

Los cinco JSON de `public-data/` son la **única** interfaz de lectura del
frontend. La base de datos SQLite no se expone nunca. Todos los valores son
agregados, endpoints de relay o estados del semáforo: no hay contenido,
pubkeys, nicks, ids de evento, firmas ni tags.

| Archivo | Contenido | Cambia cada |
|---|---|---|
| `meta.json` | Versión del contrato, instante de generación, ventana, versión del colector y contadores | 5 min |
| `status.json` | Estado actual por relay + historial de 24 h en segmentos | 5 min |
| `activity.json` | Actividad por celda: serie horaria de 24 h y diaria de 7 d | 5 min |
| `anomalies.json` | Picos concluyentes recientes (los no concluyentes quedan internos) | 5 min |
| `relays.geo.json` | Ubicaciones de relays del directorio geográfico versionado (`relays-locations.json`); solo relays con coordenadas explícitas, marcadas como no verificadas | Al cambiar `relays-locations.json` |

Esquemas: `schemas/{meta,status,activity,anomalies,relays.geo}.schema.json`
(JSON Schema draft-07). Ejemplos reales: `examples/` (instantánea del
2026-11-01T07:29Z; `relays.geo.json` se genera desde `relays-locations.json`
y solo varía `generated_at`).

## Reglas comunes

- **`schema_version`**: `"1"`. Identifica el conjunto de campos. Cualquier
  cambio de campos (añadir, quitar o renombrar) incrementa la versión; el
  exportador y los esquemas se despliegan juntos. Los esquemas usan
  `additionalProperties: false`, así que un campo nuevo es un cambio de versión,
  no una ampliación silenciosa.
- **`generated_at`**: ISO-8601 UTC con milisegundos (`2026-11-01T07:29:16.000Z`).
  Todos los instantes del contrato usan el mismo formato.
- **Ventanas**: `{"from": ISO, "to": ISO}` con `to = generated_at`. Los límites
  son inclusivos por abajo y exclusivos por arriba (`window_start >= from`).
- **Escritura atómica**: cada archivo se escribe en un temporal del mismo
  directorio, se hace `fsync` y se renombra. Un lector ve el archivo anterior
  completo o el nuevo completo. Los cinco archivos **no** son una transacción
  única: entre el primero y el último puede haber milisegundos de mezcla. El
  frontend debe tolerar que `meta.json` y `activity.json` no tengan exactamente
  el mismo `generated_at`.
- **Precisión de geohash**: máximo 5 caracteres (D-007). `geohash_max_precision`
  es configurable solo para **bajar** la precisión; el exportador nunca emite más
  de 5 aunque el colector esté configurado con un valor mayor. Al truncar, las
  celdas que colapsan en el mismo prefijo se **suman** (nunca se reparten).
- **K**: `k_min_events` (5 por defecto) es el mínimo de eventos para publicar una
  celda. En `activity.json` se exige K en **ambas** ventanas (24 h y 7 d); en
  `anomalies.json`, en la ventana del pico. Es un umbral sobre **eventos
  agregados por relay**, no sobre usuarios distintos (ver Q-030).
- **Ausencia de datos**: un array vacío es un resultado válido (`anomalies.json`
  lo está en la instantánea actual porque aún no hay picos concluyentes). El
  frontend no debe interpretar "vacío" como error.

## `meta.json`

| Campo | Tipo | Significado |
|---|---|---|
| `schema_version` | string | `"1"` |
| `generated_at` | ISO UTC | Instante del export |
| `window` | objeto | Ventana de referencia de 24 h (`status`/`anomalies`) |
| `collector_version` | string | `version` de `collector/package.json` |
| `geohash_max_precision` | entero 1–5 | Precisión efectiva aplicada |
| `k_min_events` | entero | K aplicado en este export |
| `counts.relays` | entero | Relays con estado actual |
| `counts.history_relays` | entero | Relays con al menos un segmento de historial |
| `counts.cells` | entero | Celdas publicadas en `activity.json` |
| `counts.anomalies` | entero | Picos publicados en `anomalies.json` |

## `status.json`

```json
{
  "schema_version": "1",
  "generated_at": "2026-11-01T07:29:16.000Z",
  "window": { "from": "2026-10-31T07:29:16.000Z", "to": "2026-11-01T07:29:16.000Z" },
  "relays": [
    {
      "relay": "wss://relay.example",
      "status": "OK",
      "reason": "healthy",
      "evaluated_at": "2026-11-01T07:25:00.000Z",
      "handshake_ms": 210,
      "eose_ms": 430,
      "software": "strfry",
      "version": "1.0.0",
      "events_in_window": 12,
      "coverage_seconds": 1800
    }
  ],
  "history": [
    {
      "relay": "wss://relay.example",
      "segments": [
        {
          "from": "2026-10-31T08:00:00.000Z",
          "to": "2026-11-01T07:25:00.000Z",
          "status": "OK",
          "reason": "healthy"
        }
      ]
    }
  ]
}
```

- `relays[]`: último estado por relay (orden alfabético). `status` es uno de
  `OK`, `DEGRADADO`, `DOWN`, `INCOMPATIBLE`, `SILENCIOSO` (D-002/D-008/D-011).
  `reason` es el `reason_code` del clasificador (ver `collector/README.md`).
  `handshake_ms`, `eose_ms`, `software`, `version`, `events_in_window` y
  `coverage_seconds` pueden ser `null` = "no medido".
- `history[]`: solo relays con observaciones en la ventana. Los sondeos
  individuales se agrupan en **segmentos de estado consecutivos** para no
  publicar cientos de puntos por relay. `reason` es el último motivo observado
  dentro del segmento. `to` es el instante de la última observación de ese
  segmento; el estado vigente y su hora exacta están en `relays[]`.
- Si un relay supera `export_history_max_segments`, se conservan los **más
  recientes** (el corte se documenta aquí, no se marca en el JSON).

## `activity.json`

```json
{
  "schema_version": "1",
  "generated_at": "2026-11-01T07:29:16.000Z",
  "window_24h": { "from": "2026-10-31T07:29:16.000Z", "to": "2026-11-01T07:29:16.000Z" },
  "window_7d": { "from": "2026-10-25T07:29:16.000Z", "to": "2026-11-01T07:29:16.000Z" },
  "k_min_events": 5,
  "geohash_max_precision": 5,
  "cells": [
    {
      "geohash": "dr5re",
      "kind": 20001,
      "events_24h": 120,
      "hours_24h": [
        { "hour_start": "2026-10-31T18:00:00.000Z", "events": 42 }
      ],
      "events_7d": 430,
      "days_7d": [
        { "day_start": "2026-10-31T00:00:00.000Z", "events": 180 }
      ]
    }
  ]
}
```

- Una celda es `(geohash, kind)`; se agrega **sumando todos los relays**.
- `events_24h`/`events_7d` son la suma de la serie correspondiente.
- `hours_24h` y `days_7d` solo incluyen tramos **con eventos** (no se rellenan
  ceros); cada `hour_start`/`day_start` está alineado a UTC. Un tramo puede
  empezar antes de `window.from` si contiene datos dentro de la ventana (es el
  tramo parcial inicial).
- Se publican solo celdas con `events_24h >= k_min_events` **y**
  `events_7d >= k_min_events`. Una celda por debajo de K en cualquiera de las dos
  ventanas no aparece, ni siquiera con la serie de la otra.
- Orden: `geohash` ascendente y, a igual geohash, `kind` ascendente; los tramos,
  por instante ascendente. El orden es determinista para que los diffs sean
  estables.

## `anomalies.json`

```json
{
  "schema_version": "1",
  "generated_at": "2026-11-01T07:29:16.000Z",
  "window": { "from": "2026-10-31T07:29:16.000Z", "to": "2026-11-01T07:29:16.000Z" },
  "anomalies": [
    {
      "geohash": "dr5re",
      "kind": 20001,
      "window_start": "2026-11-01T06:30:00.000Z",
      "events": 60,
      "baseline_events": 8.4,
      "score": 17.8,
      "reason": "ok"
    }
  ]
}
```

- Solo `state = "pico"`. Los candidatos `no_concluyente` (gating por salud,
  `no_prior_activity`) se guardan en la BD para auditoría pero **no se publican**.
- `events` es el conteo absoluto de la ventana; `baseline_events` la media EWMA
  de la franja; `score` el z-score efectivo. `reason` documenta el motivo del
  pico (hoy siempre `ok`; se deja como string para no romper el contrato si se
  añaden motivos).
- Se aplica K: un pico con `events < k_min_events` no se publica.
- Ventana: `export_anomalies_hours` (24 h por defecto). Orden: más reciente
  primero y, a igual instante, geohash/kind ascendentes.

## `relays.geo.json`

```json
{
  "schema_version": "1",
  "generated_at": "2026-11-01T07:29:16.000Z",
  "relays": [
    {
      "relay": "wss://bitchat.nostr1.com",
      "lat": 40.7057,
      "lon": -74.0136,
      "source": "upstream_csv",
      "verified": false
    }
  ]
}
```

- Fuente: `relays-locations.json` (raíz del repo), generado desde el directorio
  geográfico versionado `config/online_relays_gps.csv` (D-009) con el propio
  parser del colector (`collector/src/relays.ts`). **Sin geolocalización por IP.**
- Solo se listan relays con coordenadas explícitas; `relay.damus.io` (D-009)
  no tiene y queda fuera hasta que haya una fuente verificable.
- `verified: false` siempre por ahora: la exactitud del directorio upstream no
  la verifica este proyecto (`config/RELAYS.md`). `country`/`city` son
  opcionales y hoy no se rellenan (el CSV solo trae lat/lon).
- Orden: por URL de relay. Un array vacío es válido (sin coordenadas conocidas
  no hay marcadores, pero el mapa de actividad sigue funcionando).

## Privacidad

El test `collector/test/export-privacy.test.ts` recorre los JSON generados y
falla si aparece:

- una clave prohibida (`id`, `event_id`, `pubkey`, `sig`, `content`, `message`,
  `nick`, `author`, `tags`, `secret`, …);
- un valor con forma de id/clave (64 hex, `nsec1…`, `npub1…`);
- una celda con menos de K eventos en su ventana o un geohash de más de
  `geohash_max_precision` caracteres.

Además, `export-schemas.test.ts` valida cada archivo contra su esquema y
`examples/` se valida con las mismas reglas.

## Generar y verificar

```bash
npm run export                          # escribe public-data/ (una pasada)
npm run export -- --every 300           # bucle cada 5 min (Ctrl-C para parar)
npm run export -- --out examples        # ejemplos; ruta relativa a la raíz del repo
npm test -- export                      # payload, atomicidad, esquemas y privacidad
```

`examples/` es una **instantánea real** (327 relays, 81 celdas, 0 picos), no un
fixture inventado: si se regenera, cambian los números. La estructura de un pico
está en el ejemplo de arriba y en el esquema, porque en esa instantánea el array
estaba vacío por falta de picos concluyentes.

`public-data/*.json` está ignorado por git: son artefactos de ejecución. Los
esquemas y los ejemplos sí se versionan.

## Lo que este contrato no cubre (fase 4+)

- Servidor HTTP, cabeceras de caché, CORS y compresión: fase 4/6.
- Consumo desde el frontend y agregación visual: fase 5.
- Garantía de que los cinco archivos sean de la misma pasada: se documenta la
  ventana de inconsistencia, no se resuelve con un manifiesto.
