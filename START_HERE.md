# START HERE (para el agente de código)

Proyecto: **bitchat-pulse** (NO oficial). Colector + sondeo de salud de relays Nostr + detección de picos + web estática. Es una demo de portfolio supervisada por una persona (el "supervisor").

## Orden de lectura
1. `AGENTS.md` (reglas permanentes)
2. `DECISIONS.md` (qué está confirmado, qué es propuesta, qué está abierto)
3. `docs/OPEN_QUESTIONS.md`
4. `docs/PLAN.md`
5. `FACTS.md` (qué está verificado y qué no)

## Cómo tratar cada estado en DECISIONS.md
- **CONFIRMADA**: respétala.
- **PROPUESTA**: úsala por defecto, pero avisa al supervisor si encuentras un motivo concreto en contra.
- **ABIERTA**: NO decidas tú. Pregunta al supervisor.

## Reglas de arranque
- No escribas código hasta completar `docs/prompts/00-verificacion.md` y que el supervisor apruebe `FACTS.md`.
- Una fase por sesión. Cada prompt está en `docs/prompts/`.
- Plan primero, espera confirmación, commits pequeños.
- Si algo no se puede verificar, decláralo como SIN VERIFICAR. No lo inventes.
