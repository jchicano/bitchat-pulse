import maplibregl from 'maplibre-gl';
import type { Cell, RelayGeo, Relay } from '../types';
import { buildCellPopup, buildRelayPopup } from './popups';

export const MAP_STYLE = 'https://tiles.openfreemap.org/styles/dark';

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
    case 'OK': return '#3ddc97';
    case 'DEGRADADO': return '#ffb84d';
    case 'DOWN': return '#ff6b6b';
    case 'INCOMPATIBLE': return '#b78cff';
    case 'SILENCIOSO': return '#7d8b9f';
    default: return '#93a1b5';
  }
}

function zoomToCluster(map: maplibregl.Map, sourceId: string, feature: GeoJSON.Feature): void {
  const clusterId = (feature.properties as { cluster_id: number }).cluster_id;
  const source = map.getSource(sourceId) as maplibregl.GeoJSONSource;
  source.getClusterExpansionZoom(clusterId).then((zoom) => {
    const center = (feature.geometry as GeoJSON.Point).coordinates as [number, number];
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      map.jumpTo({ center, zoom });
    } else {
      map.easeTo({ center, zoom });
    }
  }).catch(() => { /* keep current view on error */ });
}

function showMapFallback(container: HTMLElement, message: string): void {
  container.innerHTML = '';
  const fallback = document.createElement('div');
  fallback.className = 'map-fallback';
  fallback.textContent = message;
  container.appendChild(fallback);
}

export function renderMap(
  container: HTMLElement,
  cells: Cell[],
  timeWindow: '24h' | '7d',
  relaysGeo?: RelayGeo[] | null,
  relays?: Relay[]
): maplibregl.Map | null {
  let map: maplibregl.Map;
  try {
    map = new maplibregl.Map({
      container,
      style: MAP_STYLE,
      center: [0, 20],
      zoom: 1,
      attributionControl: false
    });
  } catch {
    showMapFallback(container, 'Map could not be initialised in this browser.');
    return null;
  }

  map.addControl(new maplibregl.AttributionControl({
    compact: true,
    customAttribution: '© OpenStreetMap contributors © OpenMapTiles'
  }));
  map.addControl(new maplibregl.NavigationControl());




  map.on('error', () => {
    showMapFallback(container, 'Map tiles could not be loaded. Check your connection and reload.');
  });

  map.on('load', () => {
    // The compact attribution starts expanded and only collapses on drag;
    // collapse it right away so the map loads clean.
    const attribution = container.querySelector('.maplibregl-ctrl-attrib');
    attribution?.classList.remove('maplibregl-compact-show');
    attribution?.removeAttribute('open');

    const relayMap = new Map<string, Relay>();
    if (relays) {
      for (const r of relays) relayMap.set(r.relay, r);
    }

    // Activity cells, sized by volume
    const features = cells
      .filter(cell => {
        const events = timeWindow === '24h' ? cell.events_24h : cell.events_7d;
        return events > 0;
      })
      .map(cell => {
        const coords = geohashToCenter(cell.geohash);
        if (!coords) return null;
        const events = timeWindow === '24h' ? cell.events_24h : cell.events_7d;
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
            size: Math.min(6 + Math.sqrt(events) * 2, 34)
          }
        };
      })
      .filter((f): f is NonNullable<typeof f> => f !== null);

    map.addSource('cells', {
      type: 'geojson',
      data: {
        type: 'FeatureCollection',
        features
      },
      cluster: true,
      clusterMaxZoom: 14,
      clusterRadius: 50
    });

    map.addLayer({
      id: 'cells-clusters',
      type: 'circle',
      source: 'cells',
      filter: ['has', 'point_count'],
      paint: {
        'circle-radius': ['step', ['get', 'point_count'], 16, 10, 22, 50, 28],
        'circle-color': '#1d5b74',
        'circle-opacity': 0.85,
        'circle-stroke-width': 1.5,
        'circle-stroke-color': '#0a0d13'
      }
    });

    map.addLayer({
      id: 'cells-cluster-count',
      type: 'symbol',
      source: 'cells',
      filter: ['has', 'point_count'],
      layout: {
        'text-field': ['get', 'point_count_abbreviated'],
        'text-font': ['Noto Sans Regular'],
        'text-size': 12
      },
      paint: {
        'text-color': '#e6ebf4'
      }
    });

    map.addLayer({
      id: 'cells',
      type: 'circle',
      source: 'cells',
      filter: ['!', ['has', 'point_count']],
      paint: {
        'circle-radius': ['get', 'size'],
        'circle-color': [
          'step',
          ['get', 'events'],
          '#16303e',
          10, '#1d5b74',
          50, '#2e8aa8',
          200, '#69b7d0'
        ],
        'circle-opacity': 0.55,
        'circle-stroke-width': 1,
        'circle-stroke-color': '#0a0d13'
      }
    });

    for (const layerId of ['cells-clusters', 'cells-cluster-count'] as const) {
      map.on('click', layerId, (e) => {
        if (!e.features || e.features.length === 0) return;
        zoomToCluster(map, 'cells', e.features[0]);
      });
    }

    map.on('click', 'cells', (e) => {
      if (!e.features || e.features.length === 0) return;
      const props = e.features[0].properties;
      new maplibregl.Popup()
        .setLngLat(e.lngLat)
        .setDOMContent(buildCellPopup(document, {
          geohash: String(props.geohash),
          kind: Number(props.kind),
          events: Number(props.events)
        }, timeWindow))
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
        },
        cluster: true,
        clusterMaxZoom: 14,
        clusterRadius: 50
      });

      map.addLayer({
        id: 'relays-clusters',
        type: 'circle',
        source: 'relays',
        filter: ['has', 'point_count'],
        paint: {
          'circle-radius': ['step', ['get', 'point_count'], 15, 10, 20, 50, 26],
          'circle-color': '#3a4657',
          'circle-opacity': 0.9,
          'circle-stroke-width': 1.5,
          'circle-stroke-color': '#e6ebf4'
        }
      });

      map.addLayer({
        id: 'relays-cluster-count',
        type: 'symbol',
        source: 'relays',
        filter: ['has', 'point_count'],
        layout: {
          'text-field': ['get', 'point_count_abbreviated'],
          'text-font': ['Noto Sans Regular'],
          'text-size': 12
        },
        paint: {
          'text-color': '#e6ebf4'
        }
      });

      map.addLayer({
        id: 'relays',
        type: 'circle',
        source: 'relays',
        filter: ['!', ['has', 'point_count']],
        paint: {
          'circle-radius': 7,
          'circle-color': ['get', 'color'],
          'circle-opacity': 0.95,
          'circle-stroke-width': 1.5,
          'circle-stroke-color': '#0a0d13'
        }
      });

      for (const layerId of ['relays-clusters', 'relays-cluster-count'] as const) {
        map.on('click', layerId, (e) => {
          if (!e.features || e.features.length === 0) return;
          zoomToCluster(map, 'relays', e.features[0]);
        });
      }

      map.on('click', 'relays', (e) => {
        if (!e.features || e.features.length === 0) return;
        const props = e.features[0].properties;
        const relayInfo = relayMap.get(props.relay);
        const loc = [props.city, props.country].filter(Boolean).join(', ');
        new maplibregl.Popup()
          .setLngLat(e.lngLat)
          .setDOMContent(buildRelayPopup(
            document,
            String(props.relay),
            String(props.status),
            loc,
            relayInfo?.handshake_ms ?? null,
            String(props.source)
          ))
          .addTo(map);
      });

      for (const layer of ['relays', 'relays-clusters'] as const) {
        map.on('mouseenter', layer, () => {
          map.getCanvas().style.cursor = 'pointer';
        });

        map.on('mouseleave', layer, () => {
          map.getCanvas().style.cursor = '';
        });
      }
    }

    for (const layer of ['cells', 'cells-clusters'] as const) {
      map.on('mouseenter', layer, () => {
        map.getCanvas().style.cursor = 'pointer';
      });

      map.on('mouseleave', layer, () => {
        map.getCanvas().style.cursor = '';
      });
    }
  });

  return map;
}
