# bitchat-pulse web (fase 5)

Frontend estático con Vite + TypeScript + MapLibre GL. Solo consume los JSON públicos (`/data/*.json`) según `docs/DATA_CONTRACT.md`.

## Características
- **Semáforo de relays**: OK/DEGRADADO/DOWN/INCOMPATIBLE/SILENCIOSO con latencia, software/versión y motivo. Color + icono + texto.
- **Mapa de actividad**: celdas geohash (truncadas a 5) con selector 24h/7d. Popups con contadores.
- **Línea temporal de anomalías**: picos concluyentes con z-score y comparación con línea base.
- **Banner**: "última actualización hace X min" con aviso rojo si >10 min.
- **Accesible**: roles ARIA, navegación por teclado, contraste, responsive, modo oscuro.
- **Sin analíticas/cookies**. Aviso: "Proyecto no oficial, sin relación con Bitchat ni con su autor. Datos agregados y anónimos."

## Tiles del mapa (Q-012)
Se usan tiles de **OpenStreetMap** vía `https://demotiles.maplibre.org/style.json` (demostración). Para producción, usar tiles propios o un proveedor con política compatible. Revisar términos de uso antes de despliegue público.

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
