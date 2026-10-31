# Fase 3 — Exportación JSON pública y segura

Contexto: lee START_HERE.md, AGENTS.md y el esquema actual.

Objetivo: generar JSON estáticos que serán lo ÚNICO que el frontend lee. La base de datos nunca se expone.

Alcance:
1. Exportador cada 5 min en ./public-data/:
   - status.json: estado actual por relay + historial de 24h.
   - activity.json: conteos por celda y franja (24h y 7d).
   - anomalies.json: anomalías concluyentes recientes.
   - meta.json: generated_at (ISO UTC), schema_version, ventana, versión del colector.
2. Escritura atómica (archivo temporal + rename).
3. Esquemas versionados (JSON Schema) en /schemas y validación en test.
4. Reducción de precisión: geohash máximo configurable (defecto 5) y supresión de celdas con menos de K eventos (K=5 por defecto), documentado en DECISIONS.md.
5. Test de privacidad: recorre los JSON generados y falla si encuentra campos prohibidos (ids, claves, contenido, nicks) o celdas bajo K.

Criterios de aceptación: tests verdes, ejemplo de cada JSON en /examples, docs/DATA_CONTRACT.md describiendo cada campo.
Fuera de alcance: servidor HTTP, frontend, despliegue.
Forma de trabajar: plan, confirmación, commits pequeños.
