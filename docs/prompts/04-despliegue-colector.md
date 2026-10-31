# Fase 4 — Empaquetado y despliegue del colector

Contexto: lee START_HERE.md, AGENTS.md y DECISIONS.md.
IMPORTANTE: no tienes credenciales ni debes pedirlas. Tú preparas los archivos; el supervisor ejecuta los despliegues y gestiona los secretos.

Objetivo: dejar el colector listo para correr 24/7 en un VPS o Fly.io.

Alcance:
1. Dockerfile multi-stage (imagen pequeña, usuario no root) y docker-compose.yml con volumen persistente para SQLite.
2. Configuración por variables de entorno, con .env.example (sin valores reales).
3. Endpoint /healthz con último ciclo de colector, último sondeo y antigüedad de datos.
4. Servir public-data/ por HTTP de solo lectura con CORS restringido al dominio del frontend (parametrizable) y cabeceras de caché cortas.
5. Backup diario de SQLite con retención configurable (script + cron o equivalente).
6. Logs estructurados sin datos sensibles; rotación de logs.
7. docs/DEPLOY.md paso a paso para VPS y Fly.io, con comandos exactos, marcando qué hace el supervisor.

Criterios de aceptación: `docker compose up` funciona en local, /healthz responde, los backups se pueden restaurar (documenta la prueba).
Fuera de alcance: frontend, dominio, CI.
Forma de trabajar: plan, confirmación, commits pequeños.
