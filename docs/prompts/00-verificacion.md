# Fase 0 — Verificación (ANTES de escribir código)

Contexto: lee START_HERE.md, AGENTS.md, DECISIONS.md, docs/OPEN_QUESTIONS.md y FACTS.md.

Objetivo: convertir las hipótesis H-1 a H-7 de FACTS.md en hechos verificados o en "SIN VERIFICAR".

Tareas:
1. Lee el repositorio oficial de Bitchat y confirma, citando archivo y línea:
   - Qué kind de evento Nostr usan los canales por ubicación y qué etiquetas llevan (hipótesis: kind 20000 con etiqueta `g`).
   - Qué relays usan por defecto y cómo los eligen.
   - Qué precisión de geohash usan.
2. Comprueba qué relays responden y qué NIP-11 publican (solo lectura, sin publicar eventos).
3. Revisa la cobertura de NIP-66 y de monitores existentes.
4. Actualiza FACTS.md con fuente para cada hecho. Lo que no puedas verificar queda SIN VERIFICAR.
5. Propón cambios a DECISIONS.md y docs/OPEN_QUESTIONS.md si algo contradice lo propuesto.

Entregables: FACTS.md actualizado y un resumen de contradicciones con las propuestas.
Fuera de alcance: escribir código de aplicación.
Forma de trabajar: plan, confirmación, reporte final con lo no verificado.
