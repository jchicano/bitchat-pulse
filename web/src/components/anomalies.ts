import type { Anomaly } from '../types';
import { formatTime } from '../utils/time';

export function renderAnomalies(container: HTMLElement, anomalies: Anomaly[]): void {
  if (anomalies.length === 0) {
    container.innerHTML = '<div class="empty">Sin picos concluyentes en la ventana</div>';
    return;
  }
  
  container.innerHTML = '';
  
  for (const anomaly of anomalies) {
    const item = document.createElement('div');
    item.className = 'anomaly-item peak';
    
    const header = document.createElement('div');
    header.className = 'anomaly-header';
    
    const geohash = document.createElement('span');
    geohash.className = 'anomaly-geohash';
    geohash.textContent = `#${anomaly.geohash} (kind ${anomaly.kind})`;
    
    const score = document.createElement('span');
    score.className = 'anomaly-score';
    score.textContent = `z = ${anomaly.score.toFixed(1)}`;
    
    header.appendChild(geohash);
    header.appendChild(score);
    
    const details = document.createElement('div');
    details.className = 'anomaly-details';
    details.innerHTML = `
      Ventana: ${formatTime(anomaly.window_start)}<br>
      Eventos: ${anomaly.events} (línea base: ${anomaly.baseline_events.toFixed(1)})<br>
      Razón: ${anomaly.reason}
    `;
    
    item.appendChild(header);
    item.appendChild(details);
    container.appendChild(item);
  }
}
