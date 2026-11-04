import './styles/main.css';
import { fetchAll } from './api/fetch';
import { renderBanner } from './components/banner';
import { renderSemaphore } from './components/semaphore';
import { renderMap } from './components/map';
import { renderAnomalies } from './components/anomalies';
import type maplibregl from 'maplibre-gl';

async function init() {
  const bannerEl = document.getElementById('banner')!;
  const semaphoreEl = document.getElementById('semaphore-content')!;
  const mapEl = document.getElementById('map')!;
  const anomaliesEl = document.getElementById('anomalies-content')!;
  const windowSelect = document.getElementById('window-select') as HTMLSelectElement;
  const viewSelect = document.getElementById('view-select') as HTMLSelectElement | null;
  
  try {
    semaphoreEl.innerHTML = '<div class="loading">Loading...</div>';
    anomaliesEl.innerHTML = '<div class="loading">Loading...</div>';
    
    const data = await fetchAll();
    
    renderBanner(bannerEl, data.meta.generated_at);
    renderSemaphore(semaphoreEl, data.status.relays);
    renderAnomalies(anomaliesEl, data.anomalies.anomalies);
    
    try {
      let map: maplibregl.Map | null = null;
      
      function renderCurrentMap() {
        if (map) {
          map.remove();
        }
        const view = viewSelect?.value || 'activity';
        if (view === 'relays') {
          map = renderMap(mapEl, data.activity.cells, windowSelect.value as '24h' | '7d', data.relaysGeo?.relays, data.status.relays);
        } else {
          map = renderMap(mapEl, data.activity.cells, windowSelect.value as '24h' | '7d', null, data.status.relays);
        }
      }
      
      renderCurrentMap();
      
      windowSelect.addEventListener('change', renderCurrentMap);
      if (viewSelect) {
        viewSelect.addEventListener('change', renderCurrentMap);
      }
    } catch (mapError) {
      console.error('Error loading map:', mapError);
      mapEl.innerHTML = '<div class="error">Error loading map</div>';
    }
  } catch (error) {
    console.error('Error loading data:', error);
    semaphoreEl.innerHTML = '<div class="error">Error loading data. Make sure JSON files are available.</div>';
    anomaliesEl.innerHTML = '<div class="error">Error loading data.</div>';
  }
}

init();
