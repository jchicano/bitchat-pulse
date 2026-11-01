import maplibregl from 'maplibre-gl';
import type { Cell } from '../types';

function geohashToCenter(geohash: string): [number, number] | null {
  // Simple approximation for display - center of geohash cell
  // This is a rough approximation; for production use a proper library
  if (geohash.length < 1) return null;
  
  const base32 = '0123456789bcdefghjkmnpqrstuvwxyz';
  let evenBit = true;
  let latMin = -90, latMax = 90;
  let lonMin = -180, lonMax = 180;
  
  for (let i = 0; i < geohash.length; i++) {
    const c = geohash[i];
    const cd = base32.indexOf(c);
    for (let mask = 16; mask > 0; mask >>= 1) {
      if (evenBit) {
        const lonMid = (lonMin + lonMax) / 2;
        if (cd & mask) lonMin = lonMid; else lonMax = lonMid;
      } else {
        const latMid = (latMin + latMax) / 2;
        if (cd & mask) latMin = latMid; else latMax = latMid;
      }
      evenBit = !evenBit;
    }
  }
  
  return [(lonMin + lonMax) / 2, (latMin + latMax) / 2];
}

export function renderMap(container: HTMLElement, cells: Cell[], window: '24h' | '7d'): maplibregl.Map {
  const map = new maplibregl.Map({
    container,
    style: 'https://demotiles.maplibre.org/style.json',
    center: [0, 20],
    zoom: 1
  });
  
  map.addControl(new maplibregl.NavigationControl());
  
  map.on('load', () => {
    const features = cells
      .filter(cell => {
        const events = window === '24h' ? cell.events_24h : cell.events_7d;
        return events > 0;
      })
      .map(cell => {
        const coords = geohashToCenter(cell.geohash);
        if (!coords) return null;
        const events = window === '24h' ? cell.events_24h : cell.events_7d;
        return {
          type: 'Feature' as const,
          geometry: {
            type: 'Point' as const,
            coordinates: coords
          },
          properties: {
            geohash: cell.geohash,
            kind: cell.kind,
            events,
            size: Math.min(events / 10, 50)
          }
        };
      })
      .filter((f): f is NonNullable<typeof f> => f !== null);
    
    map.addSource('cells', {
      type: 'geojson',
      data: {
        type: 'FeatureCollection',
        features
      }
    });
    
    map.addLayer({
      id: 'cells',
      type: 'circle',
      source: 'cells',
      paint: {
        'circle-radius': ['get', 'size'],
        'circle-color': '#f59e0b',
        'circle-opacity': 0.7,
        'circle-stroke-width': 2,
        'circle-stroke-color': '#ffffff'
      }
    });
    
    map.on('click', 'cells', (e) => {
      if (!e.features || e.features.length === 0) return;
      const feature = e.features[0];
      const props = feature.properties;
      new maplibregl.Popup()
        .setLngLat(e.lngLat)
        .setHTML(`
          <strong>Geohash:</strong> ${props.geohash}<br>
          <strong>Kind:</strong> ${props.kind}<br>
          <strong>Eventos (${window}):</strong> ${props.events}
        `)
        .addTo(map);
    });
    
    map.on('mouseenter', 'cells', () => {
      map.getCanvas().style.cursor = 'pointer';
    });
    
    map.on('mouseleave', 'cells', () => {
      map.getCanvas().style.cursor = '';
    });
  });
  
  return map;
}
