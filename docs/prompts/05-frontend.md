# Fase 5 — Frontend estático

Contexto: lee START_HERE.md, AGENTS.md y docs/DATA_CONTRACT.md. El frontend SOLO consume los JSON públicos; nunca la base de datos.

Objetivo: una web clara que se entienda en 30 segundos.

Alcance (en `web/`):
1. Stack propuesto (P-008): Vite + TypeScript + MapLibre GL. Sin frameworks pesados salvo justificación en DECISIONS.md.
2. Vistas:
   - Semáforo de relays (OK, DEGRADADO, DOWN, INCOMPATIBLE, SILENCIOSO) con latencia, historial 24h y motivo. El color NO es el único indicador (icono y texto también).
   - Mapa de actividad por celda con selector de ventana.
   - Línea temporal de anomalías, con las "no concluyentes" diferenciadas.
3. Banner "última actualización hace X min" a partir de meta.generated_at; aviso rojo si supera un umbral configurable.
4. Estados de carga, error y vacío tratados explícitamente.
5. Accesible (teclado, contraste), responsive y modo oscuro.
6. Aviso fijo: "Proyecto no oficial, sin relación con Bitchat ni su autor. Datos agregados y anónimos."
7. Sin analíticas de terceros ni cookies. Documenta de dónde salen los tiles del mapa y su política de uso (Q-012).

Criterios de aceptación: Lighthouse > 90 en rendimiento y accesibilidad (valor no medido, ajustable), tests de componentes críticos, capturas en docs/.
Fuera de alcance: backend, despliegue, dominio.
Forma de trabajar: plan, confirmación, commits pequeños.
