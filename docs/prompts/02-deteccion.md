# Fase 2 — Detección de picos de actividad

Contexto: lee START_HERE.md, AGENTS.md, FACTS.md, DECISIONS.md y el esquema actual de la base de datos. No asumas nada que no esté ahí.

Objetivo: detectar picos de actividad por geohash, descartando falsos positivos causados por problemas de relays.

Alcance:
1. baseline: línea base por (geohash, hora del día, día de la semana) con media móvil exponencial y desviación estimada. Arranque en frío (pocos datos) → "sin base suficiente", nunca un pico.
2. detector: función pura (serie, base) → {score, es_pico}. Umbrales en configuración. Piso mínimo de eventos absolutos para evitar picos espurios en celdas casi vacías (ej. de 0 a 3 mensajes).
3. gating por salud: si algún relay que aporta datos a esa celda estuvo DEGRADADO, DOWN o SILENCIOSO en la ventana, el candidato se marca "no concluyente" y no se publica como alerta.
4. tabla anomalies (geohash truncado, ventana, score, estado, motivo).
5. CLI: `detect` y `anomalies --last 24h`.

Criterios de aceptación:
- Tests con series sintéticas: pico real, ruido, arranque en frío, relay caído durante el pico, celda vacía.
- docs/DETECTION.md con falsos positivos y negativos conocidos.
- Backtest sobre los datos acumulados, con resultados reportados sin maquillar.

Fuera de alcance: frontend, despliegue, notificaciones.
Forma de trabajar: plan, confirmación, commits pequeños.
