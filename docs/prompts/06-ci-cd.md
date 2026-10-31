# Fase 6 — CI y despliegue del frontend

Contexto: lee START_HERE.md, AGENTS.md y DECISIONS.md. No tienes credenciales; el supervisor configura los secretos en GitHub y Cloudflare.

Alcance:
1. GitHub Actions: lint, tests y build en cada PR, con la versión de Node soportada.
2. Despliegue a Cloudflare Pages con previews por rama y producción desde main (flujo oficial; documenta el elegido).
3. Variable de entorno con la URL pública del JSON de datos.
4. Dependabot y escaneo de dependencias.
5. Cabeceras de seguridad (CSP restrictiva compatible con el mapa, sin 'unsafe-inline' si es posible).
6. docs/RELEASE.md con el procedimiento y qué secretos crear, sin incluir sus valores.

Criterios de aceptación: pipeline verde, preview funcional y producción apuntando a datos reales.
Forma de trabajar: plan, confirmación, commits pequeños.
