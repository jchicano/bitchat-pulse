# Fase 7 — README, análisis de privacidad y contenido

Contexto: lee todos los docs generados.

Alcance:
1. README: qué es, GIF o captura, enlace a la demo, diagrama de arquitectura (mermaid), cómo ejecutarlo, decisiones y límites, sección de privacidad y aviso de proyecto no oficial.
2. LICENSE (MIT, propuesta P-010), CONTRIBUTING breve, SECURITY.md y topics sugeridos (nostr, bitchat, geohash, observability, relay-monitoring).
3. docs/PRIVACY_ANALYSIS.md: ¿cuánta información revelan los agregados por geohash? Evalúa con DATOS SINTÉTICOS o de dispositivos propios del supervisor, nunca intentando identificar usuarios reales. Metodología, resultados, limitaciones.
4. docs/RELAY_RELIABILITY.md: qué porcentaje de relays usados por Bitchat son fiables, con serie histórica real y sus sesgos (Q-006).
5. Borrador de post técnico (800-1200 palabras) con UN hallazgo concreto respaldado por datos. Si los datos no lo sostienen, dilo y no lo fabriques.

Criterios de aceptación: otra persona puede ejecutar el proyecto solo con el README.
Forma de trabajar: plan, confirmación, commits pequeños.
