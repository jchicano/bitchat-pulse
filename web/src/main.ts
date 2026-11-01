import './styles/main.css';
import { fetchAll } from './api/fetch';
import { renderBanner } from './components/banner';
import { renderSemaphore } from './components/semaphore';
import { renderMap } from './components/map';
import { renderAnomalies } from './components/anomalies';

async function init() {
  const bannerEl = document.getElementById('banner')!;
  const semaphoreEl = document.getElementById('semaphore-content')!;
  const mapEl = document.getElementById('map')!;
  const anomaliesEl = document.getElementById('anomalies-content')!;
  const windowSelect = document.getElementById('window-select') as HTMLSelectElement;
  
  try {
    semaphoreEl.innerHTML = '<div class="loading">Cargando...</div>';
    anomaliesEl.innerHTML = '<div class="loading">Cargando...</div>';
    
    const data = await fetchAll();
    
    renderBanner(bannerEl, data.meta.generated_at);
    renderSemaphore(semaphoreEl, data.status.relays);
    renderAnomalies(anomaliesEl, data.anomalies.anomalies);
    
    let map = renderMap(mapEl, data.activity.cells, windowSelect.value as '24h' | '7d');
    
    windowSelect.addEventListener('change', () => {
      map.remove();
      map = renderMap(mapEl, data.activity.cells, windowSelect.value as '24h' | '7d');
    });
  } catch (error) {
    console.error('Error loading data:', error);
    semaphoreEl.innerHTML = '<div class="error">Error al cargar datos. Asegúrate de que los archivos JSON estén disponibles.</div>';
    anomaliesEl.innerHTML = '<div class="error">Error al cargar datos.</div>';
  }
}

init();
