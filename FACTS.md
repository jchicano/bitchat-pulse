# FACTS.md

Regla: cada hecho lleva fuente (archivo y línea, o URL y fecha). Lo no verificado se marca SIN VERIFICAR.

## Verificados
- 2026-10-31: la página bitmap.lat se describe a sí misma como "Real-time monitoring and visualization of ephemeral Nostr events with geospatial analysis" (solo se leyó la meta-descripción; no se ha inspeccionado su código ni su tráfico).

## Hipótesis a verificar en la fase 0 (todas SIN VERIFICAR)
| ID | Hipótesis | Estado | Fuente |
|----|-----------|--------|--------|
| H-1 | Los canales por ubicación usan eventos Nostr efímeros kind 20000 | SIN VERIFICAR | |
| H-2 | Llevan etiqueta `g` con el geohash | SIN VERIFICAR | |
| H-3 | La precisión de geohash por canal es X (desconocida) | SIN VERIFICAR | |
| H-4 | Relays por defecto del cliente oficial y criterio de selección | SIN VERIFICAR | |
| H-5 | Los relays no almacenan eventos efímeros (no hay histórico) | SIN VERIFICAR | |
| H-6 | La malla Bluetooth no es observable desde internet | SIN VERIFICAR | |
| H-7 | NIP-66 aporta monitorización útil de relays y con cobertura suficiente | SIN VERIFICAR | |
