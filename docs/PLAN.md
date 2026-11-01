# PLAN

| Fase | Prompt | Resultado | Aprobación del supervisor |
|------|--------|-----------|---------------------------|
| 0 | prompts/00-verificacion.md | FACTS.md verificado y **aprobado por el supervisor (2026-10-31)** | ✅ FASE 0 CERRADA |
| 1 | prompts/01-colector-sondeo.md | Colector + sondeo + clasificador + CLI | ✅ Verificado por el supervisor (2026-11-01): `npm ci`, `npm test` (114 tests) y `npm run typecheck` correctos; `status` con relays reales |
| 2 | prompts/02-deteccion.md | Detección de picos con gating por salud (`docs/DETECTION.md`) | ✅ Supervisor indica continuar (2026-11-01); backtest y falsos positivos documentados en `docs/DETECTION.md` |
| 3 | prompts/03-exportacion.md | Exportador + esquemas + ejemplos reales (`docs/DATA_CONTRACT.md`) | Implementada y con 183 tests; pendiente: `npm test`, `npm run export` y revisar `/examples` |
| 4 | prompts/04-despliegue-colector.md | `serve` + `/healthz` + `/data` + backups + Docker/compose + `docs/DEPLOY.md` | Implementada y probada sin Docker (202 tests); pendiente: `docker compose up`, `/healthz`, restauración y despliegue |
| 5 | prompts/05-frontend.md | Web estática Vite+TS+MapLibre (semáforo, mapa, línea temporal) | Implementada, build OK, 6 tests; pendiente: probar con datos reales en móvil/escritorio |
| 6 | prompts/06-ci-cd.md | GitHub Actions + Cloudflare Pages, Dependabot, headers | Implementado (f930683): CI Node 20/22, deploy con previews, _headers, RELEASE.md |
| 7 | prompts/07-pulido.md | README, análisis de privacidad, borrador de post | Que otra persona lo ejecute solo con el README |

## Reglas de paso entre fases
- No se pasa de fase sin que el supervisor ejecute los criterios de aceptación.
- Al empezar una fase, el agente relee AGENTS.md, DECISIONS.md, FACTS.md y los artefactos de la fase anterior.
- Si algo contradice FACTS.md, se detiene y avisa.

## Nota de orden (propuesta P-013)
La fase 4 puede adelantarse justo tras la fase 1 para empezar a acumular histórico mientras se construye el resto.
