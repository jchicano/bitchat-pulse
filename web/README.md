# bitchat-pulse web (phase 5)

Frontend estático con Vite + TypeScript + MapLibre GL. Solo consume los JSON públicos (`/data/*.json`) según `docs/DATA_CONTRACT.md`.

## Características
- **Resumen**: chips con conteo por estado (clic filtra la tabla).
- **Mapa primero**: vista de actividad por celda (geohash) o ubicaciones de relays, estilo oscuro.
- **Tabla de relays**: OK/Degraded/Down/Incompatible/Silent con latencia, software/versión y motivo. Filtros por estado + buscador, orden por severidad, paginación 25/50/100.
- **Anomalías**: tabla de picos concluyentes de las últimas 24 h (ventana visible).
- **Banner**: "última actualización hace X min" con aviso rojo si >10 min.
- **Accesible**: tabla real con caption, `aria-live` en contadores, foco visible, teclado, contraste, responsive, modo oscuro.
- **Sin analíticas/cookies**. Aviso: "Proyecto no oficial, sin relación con Bitchat ni con su autor. Datos agregados y anónimos."

## Tiles del mapa (Q-012)
Estilo oscuro de **OpenFreeMap** (`https://tiles.openfreemap.org/styles/dark`, verificado 2026-11-09: HTTP 200, 47 capas, sin API key ni cuotas). Datos © OpenStreetMap contributors © OpenMapTiles. Atribución visible en el mapa y CSP actualizada en `web/public/_headers`.

## Desarrollo
```bash
npm install --legacy-peer-deps
npm run dev      # http://localhost:5173 (proxied a :8080/data)
npm run build    # genera dist/
npm run preview
```

## Tests
```bash
npm test
```

## Despliegue
Servir `dist/` como estático (Cloudflare Pages, nginx, etc.). Requiere que los JSON estén en `/data/` o configurar ruta.
