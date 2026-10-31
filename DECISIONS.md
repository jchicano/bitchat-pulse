# DECISIONS.md

Estado a fecha 2026-10-31. Origen: conversación entre el supervisor (Jay) y Claude como asesor.

## CONFIRMADAS (dichas explícitamente por el supervisor)
- **D-001** Objetivo: demo de portfolio para darse a conocer en GitHub.
- **D-002** El módulo de sondeo de salud de relays con semáforo (OK, degradado, down, incompatible) entra desde la fase 1.
- **D-003** Lo ejecuta un agente de código bajo supervisión humana.
- **D-004** Se trabaja por fases, con un prompt por fase.
- **D-005** La idea parte de usar datos anónimos de Bitchat, con bitmap.lat como referencia (no se quiere clonarlo sin más).

## PROPUESTAS (hechas por Claude, SIN confirmación explícita del supervisor)
- **P-001** Quinto estado **SILENCIOSO** (relay que funciona pero sin tráfico de Bitchat). El supervisor pidió cuatro estados; este es añadido. Motivo: evitar falsos "down" por baja actividad.
- **P-002** Stack del colector: TypeScript + Node, `ws`, `better-sqlite3`, `vitest`.
- **P-003** Privacidad por diseño: solo agregados, k-anonimato K=5, geohash máx. precisión 5. Valores NO medidos.
- **P-004** Arquitectura de despliegue: colector en VPS o Fly.io (proceso 24/7); frontend estático en Cloudflare Pages; el frontend solo lee JSON públicos, nunca la base de datos.
- **P-005** Sin dominio propio al inicio (usar `*.pages.dev`); comprar uno si hay tracción.
- **P-006** Nombre del repo: `bitchat-pulse`, con "Unofficial" en README y descripción. Alternativas: `bitchat-relay-watch`, `mesh-pulse`.
- **P-007** Fase 0 de verificación contra el repo oficial de Bitchat antes de escribir código.
- **P-008** Frontend: Vite + TypeScript + MapLibre GL.
- **P-009** Detección de picos con EWMA/z-score por celda, con *gating* por salud del relay (picos "no concluyentes" si un relay estaba degradado, caído o silencioso).
- **P-010** Licencia MIT.
- **P-011** Monorepo (`collector/` + `web/` en el mismo repo).
- **P-012** Hallazgo para el post técnico: "¿cuánta información revelan los canales geohash públicos?" y "% de relays fiables". Solo si los datos lo sostienen.
- **P-013** Desplegar el colector pronto (tras la fase 1) para acumular histórico, aunque no exista frontend.

## ABIERTAS
Ver `docs/OPEN_QUESTIONS.md`. Ninguna se resuelve sin el supervisor o sin verificación (fase 0).

## Registro de decisiones nuevas
(El agente añade aquí: fecha, opciones, motivo, estado.)
