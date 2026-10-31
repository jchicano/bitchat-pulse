# Fase 1 — Colector y sondeo de salud de relays

Contexto: lee START_HERE.md, AGENTS.md, DECISIONS.md y FACTS.md (ya verificado en la fase 0). Usa los kinds, etiquetas y relays confirmados en FACTS.md, no los de las hipótesis.

Objetivo: (1) escuchar eventos efímeros de Bitchat y guardar SOLO agregados por geohash y franja de 5 min; (2) sondear la salud de cada relay y asignarle un estado: OK | DEGRADADO | DOWN | INCOMPATIBLE | SILENCIOSO (SILENCIOSO es la propuesta P-001; si el supervisor no la confirmó, impleméntala pero pregunta).

Stack propuesto (P-002): TypeScript + Node, `ws`, `better-sqlite3`, `vitest`. Estructura en `collector/`.

Módulos:
1. collector: suscripción pasiva (REQ con filtro por kind y `since`), reconexión con backoff exponencial, deduplicación por id de evento (sin persistir el id).
2. aggregator: contadores por (relay, geohash, ventana de 5 min). Truncar el geohash a precisión máxima configurable (defecto 5).
3. prober: cada N minutos (configurable, defecto 3) por relay:
   - GET NIP-11 (Accept: application/nostr+json): software, versión, NIPs, limitation (auth_required, payment_required, restricted_writes).
   - Conexión WebSocket: tiempo de handshake y tiempo hasta EOSE tras un REQ con limit bajo.
   - Mensajes CLOSED/NOTICE con motivo de rechazo.
4. classifier: función pura (probe + flujo reciente + línea base) → estado.
   - DOWN: falla TCP/TLS/WebSocket o timeout.
   - INCOMPATIBLE: exige auth, pago o PoW, o rechaza el kind con CLOSED.
   - DEGRADADO: latencia sobre umbral, desconexiones intermitentes, rate limiting, o flujo muy por debajo de su línea base.
   - SILENCIOSO: conecta bien, responde EOSE, pero sin tráfico Bitchat.
   - OK: resto de casos.
   Umbrales en configuración (ver config/thresholds.example.json), nunca en el código.
5. storage: tablas activity_buckets, relay_probes, relay_status_history.
6. CLI: `collect`, `probe`, `status` (tabla de estado por relay).

Restricciones (no negociables):
- PRIVACIDAD: nunca guardar contenido de mensajes, claves públicas, nicks ni ids de evento. Test que falle si alguna tabla contiene esas columnas.
- NO publicar eventos en ningún relay. Solo suscripciones pasivas.
- Sondeo moderado, User-Agent identificable, respeto a rate limits.
- Sin datos inventados.

Criterios de aceptación:
- Tests unitarios del classifier con un caso por estado y casos límite.
- Tests del prober con un relay simulado (servidor WebSocket local).
- `npm run status` muestra el estado real de al menos 5 relays.
- README con arquitectura, decisiones, límites y privacidad.
- Decisiones no triviales en DECISIONS.md.

Fuera de alcance: detección de anomalías, frontend, alertas, despliegue.
Forma de trabajar: plan, confirmación, módulos con commits pequeños, reporte de lo no verificado.
