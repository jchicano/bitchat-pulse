# DEPLOY — despliegue del colector

Estado (2026-11-01): fase 4 implementada. `serve`, `/healthz`, la exportación
periódica, el backup y la restauración están probados **sin Docker** en la
máquina del agente. **Docker, docker compose, VPS y Fly.io siguen SIN
VERIFICAR**: en esa máquina no hay `docker` instalado y el agente no tiene
credenciales ni despliega. Los comandos de este documento los ejecuta el
supervisor.

## Qué arranca `pulse serve`

Un solo proceso y un solo contenedor:

1. Escribe una exportación inicial en `PULSE_PUBLIC_DIR`.
2. Escucha HTTP en `PULSE_PORT` (por defecto 8080):
   - `GET /healthz` — salud del colector, del sondeo y de la exportación.
   - `GET /data/{meta,status,activity,anomalies,relays.geo}.json` — solo esos cinco.
3. Lanza `collect` como proceso hijo (solo lectura: REQ/CLOSE, nunca EVENT).
   Si el hijo sale, lo relanza a los 5 s.
4. Sondea la flota cada `probe_interval_seconds` (con jitter).
5. Exporta cada `export_interval_seconds` (300 s).
6. Hace un backup al arrancar y cada `backup_interval_hours` (24 h), con
   retención de `backup_keep_days` (7 días).
7. Con `SIGTERM`/`SIGINT` para el hijo, cierra el servidor y sale con código 0.

No hay endpoints de escritura, ni publicación en relays, ni autenticación: los
datos son públicos por diseño (solo agregados, K=5, geohash ≤5).

## Variables de entorno

| Variable | Por defecto | Uso |
|----------|-------------|-----|
| `PULSE_DB` | `collector/data/pulse.db` | SQLite (WAL) |
| `PULSE_PUBLIC_DIR` | `public-data/` | los cinco JSON públicos |
| `PULSE_BACKUP_DIR` | carpeta `backups/` junto a la BD | copias de SQLite |
| `PULSE_CONFIG` | `config/thresholds.example.json` | umbrales (JSON) |
| `PULSE_HOST` | `0.0.0.0` | interfaz de escucha |
| `PULSE_PORT` | `8080` | puerto HTTP |
| `PULSE_CORS_ORIGIN` | vacío | origen exacto permitido, p. ej. `https://pulse.example`; vacío = sin cabecera CORS |
| `PULSE_LOG_LEVEL` | `info` | `debug`, `info`, `warn`, `error` |

Umbrales que van en el JSON de configuración, **no** en variables de entorno:
`health_max_probe_age_seconds` (600), `health_max_export_age_seconds` (900),
`public_cache_seconds` (60), `backup_keep_days` (7), `backup_interval_hours`
(24), `probe_interval_seconds` (180), `export_interval_seconds` (300).

`PULSE_CORS_ORIGIN` debe ser **un** origen `http(s)://host[:puerto]`; no se
acepta `*`, ni listas separadas por comas, ni rutas. El servidor quita una `/`
final.

## `/healthz`

Responde `200` si todo está fresco y `503` si algo falla. Nunca escribe en la
BD (la abre en modo solo lectura) y no revela rutas ni errores internos.

```json
{
  "status": "ok",
  "generated_at": "2026-11-01T08:00:00.000Z",
  "checks": {
    "collector": { "running": true, "open_sessions": 327,
                   "last_bucket_window": "2026-11-01T07:55:00.000Z",
                   "bucket_age_seconds": 300 },
    "prober": { "last_probe_at": "...", "age_seconds": 42, "max_age_seconds": 600 },
    "export": { "generated_at": "...", "age_seconds": 20, "max_age_seconds": 900 },
    "database": { "ok": true }
  },
  "reasons": []
}
```

`reasons` puede contener `collector_not_running`, `probe_stale`,
`export_stale` o `database_unavailable`. Un despliegue recién arrancado sin
sondeo todavía devuelve 503 con `probe_stale`; es correcto.

## Prueba local sin Docker

```bash
npm ci
npm run serve
# en otra terminal
curl -s localhost:8080/healthz
curl -s localhost:8080/data/meta.json | head
```

`serve` usa la flota completa (327 relays). Para una prueba corta sin tocar la
red de sondeo:

```bash
npm run serve -- --limit 12 --no-probe
curl -s localhost:8080/healthz   # 503: collector_not_running? no: collector sí; probe_stale
```

`--limit N` limita colector y sondeo; `--no-collect` y `--no-probe` son
diagnósticos y dejan `/healthz` en `degraded` a propósito.

## Docker en local

```bash
cp .env.example .env          # ajusta PULSE_CORS_ORIGIN si hace falta
docker compose up -d --build
docker compose ps
docker compose logs -f --tail 100
curl -s localhost:8080/healthz
curl -s localhost:8080/data/status.json | head -c 300
```

- El contenedor corre como usuario `pulse` (uid 10001), no root.
- El volumen `pulse-data` guarda BD, JSON y backups en `/data`.
- `restart: unless-stopped` y rotación de logs `json-file` (10 MB × 3).
- El `HEALTHCHECK` del Dockerfile consulta `/healthz` con `fetch` nativo.
- `PULSE_BIND=127.0.0.1` (por defecto) deja el puerto solo en loopback; ponlo
  en `0.0.0.0` solo si no usas proxy inverso.
- `docker compose down` conserva el volumen; `docker compose down -v` lo borra.

### Backup y restauración (aceptación de la fase 4)

Dentro del contenedor, el backup se crea al arrancar:

```bash
docker compose exec pulse ls -l /data/backups
```

Comprobar que la copia abre, pasa `integrity_check` y tiene filas:

```bash
docker compose exec pulse node -e "
const Database = require('/app/node_modules/better-sqlite3');
const db = new Database('/data/backups/PULSE-BACKUP.db', { readonly: true });
console.log(db.pragma('integrity_check', { simple: true }));
console.log(db.prepare('SELECT COUNT(*) AS n FROM activity_buckets').get());
"
```

Restaurar (para la prueba, no en producción):

```bash
docker compose down
# nombre real del volumen:
docker volume ls | grep pulse
docker run --rm \
  -v bitchat-pulse_pulse-data:/data \
  -v "$PWD":/restore \
  alpine sh -c 'cp /restore/PULSE-BACKUP.db /data/pulse.db && chown 10001:10001 /data/pulse.db && rm -f /data/pulse.db-wal /data/pulse.db-shm'
docker compose up -d
curl -s localhost:8080/healthz
```

Sustituye `bitchat-pulse_pulse-data` por el nombre que devuelva
`docker volume ls`. `rm -f ...-wal ...-shm` es importante: si quedan archivos
WAL de la BD anterior, SQLite intenta reproducirlos sobre la copia.

## VPS (Ubuntu/Debian)

Lo hace el supervisor:

1. Crear el VPS (1 vCPU, 1 GB RAM basta), abrir solo 22/80/443 y mantener 8080
   en loopback.
2. Instalar Docker Engine + plugin compose.
3. Clonar el repo en `/srv/bitchat-pulse` y hacer `git checkout <commit>`.
4. `cp .env.example .env`; poner `PULSE_CORS_ORIGIN=https://<frontend>` y
   `PULSE_BIND=127.0.0.1`.
5. `docker compose up -d --build`.
6. Poner Caddy/Nginx delante (TLS) y apuntar el dominio.

Ejemplo mínimo de Caddy:

```
pulse.example.com {
  reverse_proxy 127.0.0.1:8080
}
```

Verificación:

```bash
docker compose ps
curl -fsS localhost:8080/healthz
docker compose logs --tail 50
```

Actualizar:

```bash
git pull
docker compose up -d --build
```

Programar la copia fuera del servidor (pendiente, Q-036): `rsync`/`rclone` de
`/data/backups` a almacenamiento externo. El backup integrado protege contra
corrupción, **no** contra perder el VPS.

## Fly.io

Lo hace el supervisor, con `flyctl` autenticado:

```bash
fly launch --no-deploy --name <nombre-unico> --region mad
# revisa fly.toml: app, primary_region, [[vm]]
fly volumes create pulse_data --region mad --size 1
fly secrets set PULSE_CORS_ORIGIN=https://<frontend>
fly deploy
fly status
curl -fsS https://<nombre-unico>.fly.dev/healthz
```

Notas:

- Una sola máquina (`fly scale count 1`). SQLite y el volumen no admiten varias
  instancias escribiendo.
- `auto_stop_machines = false` y `min_machines_running = 1` para que el
  colector no se suspenda.
- El volumen se monta en `/data`; los JSON públicos y los backups viven ahí.
- Copia local de un backup:
  `fly ssh console -C "ls -l /data/backups"` y
  `fly sftp get /data/backups/<archivo> ./`.
- Fly también hace snapshots del volumen, pero no sustituyen a una copia
  fuera de Fly (Q-036).

## Logs

`serve`, `collect`, `probe` y `export` escriben **JSON por línea** a stderr:
`{"t","level","msg",...}` con relays, estados, contadores y errores. No se
registran contenidos, pubkeys, nicks ni ids de evento. La rotación la hace
Docker (`json-file`, 10 MB × 3). En un VPS sin Docker, usa `systemd` con
`StandardOutput=journal` o `logrotate`; no se incluye unidad systemd porque el
camino soportado es Docker.

## Seguridad y privacidad

- Sin secretos en la imagen ni en el repo; `.env` está en `.gitignore`.
- El servidor solo lee los cinco nombres de la lista blanca; un archivo
  llamado `private.json` en el mismo directorio devuelve 404.
- Sin listado de directorios, sin `PUT`/`POST`, sin escritura por HTTP.
- CORS restringido a un origen exacto; vacío significa "sin CORS", no `*`.
- Los backups contienen los mismos agregados que la BD; no se sirven por HTTP.
- La imagen no corre como root y no incluye el código de tests ni `docs/`.

## Problemas frecuentes

| Síntoma | Causa probable | Acción |
|---------|----------------|--------|
| `/healthz` 503 `export_stale` | aún no exportó, permisos de `/data`, config inválida | `docker compose logs`; comprobar `PULSE_PUBLIC_DIR` y escritura |
| `/healthz` 503 `probe_stale` | sin salida a internet, sondeo lento o relays caídos | probar `docker compose exec pulse node collector/dist/cli/index.js probe --limit 5` |
| `/healthz` 503 `collector_not_running` | el hijo `collect` muere y se relanza en bucle | logs del hijo; revisar config y conectividad |
| `SQLITE_BUSY` | otro proceso escribe en la misma BD | no ejecutar `probe`/`collect` extra contra la misma BD; el `busy_timeout` es 5 s |
| El navegador bloquea `/data` | CORS no coincide exacto | `PULSE_CORS_ORIGIN` sin `/` final, mismo esquema/host/puerto |
| `permission denied` en `/data` | volumen restaurado con otro uid | `chown -R 10001:10001 /data` |
| Puerto ocupado | 8080 en uso | `PULSE_HOST_PORT=18080` |

## Criterios de aceptación (para el supervisor)

1. `docker compose up -d --build` levanta el servicio y `docker compose ps`
   lo muestra `healthy` tras el periodo de gracia.
2. `curl -fsS localhost:8080/healthz` responde 200 con
   `checks.collector.running = true`.
3. `curl -sI localhost:8080/data/status.json` devuelve 200,
   `Content-Type: application/json`, `Cache-Control: public, max-age=60` y,
   si configuraste CORS, `Access-Control-Allow-Origin` exacto.
4. Existe al menos un archivo en `/data/backups` y la prueba de restauración
   anterior imprime `ok` y un conteo de filas.
5. `docker compose stop` termina sin errores y el puerto queda cerrado.
6. En Fly.io, `fly status` muestra la máquina sana y `/healthz` responde 200.

Los puntos 1–5 no se han ejecutado en la máquina del agente (no hay Docker);
quedan **SIN VERIFICAR** hasta que el supervisor los ejecute.
