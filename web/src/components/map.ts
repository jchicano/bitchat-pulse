import maplibregl from 'maplibre-gl';
import type { Cell, RelayGeo, Relay } from '../types';

function geohashToCenter(geohash: string): [number, number] | null {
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

function getRelayColor(status?: string): string {
  switch (status) {
    case 'OK': return '#22c55e';
    case 'DEGRADADO': return '#f59e0b';
    case 'DOWN': return '#ef4444';
    case 'INCOMPATIBLE': return '#a855f7';
    case 'SILENCIOSO': return '#6b7280';
    default: return '#9ca3af';
  }
}

export function renderMap(
  container: HTMLElement, 
  cells: Cell[], 
  window: '24h' | '7d',
  relaysGeo?: RelayGeo[] | null,
  relays?: Relay[]
): maplibregl.Map {
  const map = new maplibregl.Map({
    container,
    style: 'https://demotiles.maplibre.org/style.json',
    center: [0, 20],
    zoom: 1
  });
  
  map.addControl(new maplibregl.NavigationControl());
  
  map.on('load', () => {
    const relayMap = new Map<string, Relay>();
    if (relays) {
      for (const r of relays) relayMap.set(r.relay, r);
    }

    // Activity cells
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
            type: 'cell',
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
          <strong>Events (${window}):</strong> ${props.events}
        `)
        .addTo(map);
    });

    // Relay locations
    if (relaysGeo && relaysGeo.length > 0) {
      const relayFeatures = relaysGeo
        .filter(r => Number.isFinite(r.lat) && Number.isFinite(r.lon))
        .map(r => {
          const relayInfo = relayMap.get(r.relay);
          return {
            type: 'Feature' as const,
            geometry: {
              type: 'Point' as const,
              coordinates: [r.lon, r.lat]
            },
            properties: {
              type: 'relay',
              relay: r.relay,
              status: relayInfo?.status || 'UNKNOWN',
              color: getRelayColor(relayInfo?.status),
              city: r.city || '',
              country: r.country || '',
              source: r.source,
              verified: r.verified ? 'yes' : 'no'
            }
          };
        });

      map.addSource('relays', {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: relayFeatures
        }
      });

      map.addLayer({
        id: 'relays',
        type: 'circle',
        source: 'relays',
        paint: {
          'circle-radius': 8,
          'circle-color': ['get', 'color'],
          'circle-opacity': 0.9,
          'circle-stroke-width': 2,
          'circle-stroke-color': '#ffffff'
        }
      });

      map.on('click', 'relays', (e) => {
        if (!e.features || e.features.length === 0) return;
        const feature = e.features[0];
        const props = feature.properties;
        const relayInfo = relayMap.get(props.relay);
        const loc = [props.city, props.country].filter(Boolean).join(', ');
        new maplibregl.Popup()
          .setLngLat(e.lngLat)
          .setHTML(`
            <strong>Relay:</strong> ${props.relay}<br>
            <strong>Status:</strong> ${props.status}<br>
            ${loc ? `<strong>Location:</strong> ${loc} <em>(approx/unverified)</em><br>` : '<em>Location: approx/unverified</em><br>'}
            ${relayInfo?.handshake_ms ? `<strong>Handshake:</strong> ${relayInfo.handshake_ms}ms<br>` : ''}
            <small>Source: ${props.source}</small>
          `)
          .addTo(map);
      });

      map.on('mouseenter', 'relays', () => {
        map.getCanvas().style.cursor = 'pointer';
      });

      map.on('mouseleave', 'relays', () => {
        map.getCanvas().style.cursor = '';
      });
    }
    
    map.on('mouseenter', 'cells', () => {
      map.getCanvas().style.cursor = 'pointer';
    });
    
    map.on('mouseleave', 'cells', () => {
      map.getCanvas().style.cursor = '';
    });
  });
  
  return map;
}
