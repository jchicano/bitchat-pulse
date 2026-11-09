import type { Anomaly } from '../types';
import { formatTime } from '../utils/time';

export interface AnomalyWindow {
  from: string;
  to: string;
}

export function renderAnomalies(
  container: HTMLElement,
  anomalies: Anomaly[],
  window?: AnomalyWindow
): void {
  container.innerHTML = '';

  if (window) {
    const note = document.createElement('p');
    note.className = 'anomaly-window';
    note.textContent = `Window: ${formatTime(window.from)} → ${formatTime(window.to)} (last 24h)`;
    container.appendChild(note);
  }

  if (anomalies.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = 'No conclusive peaks in the last 24h';
    container.appendChild(empty);
    return;
  }

  const wrap = document.createElement('div');
  wrap.className = 'table-wrap';
  const table = document.createElement('table');
  table.className = 'data-table';
  const caption = document.createElement('caption');
  caption.textContent = `${anomalies.length} conclusive peak${anomalies.length === 1 ? '' : 's'}`;
  table.appendChild(caption);

  const thead = document.createElement('thead');
  const headerRow = document.createElement('tr');
  for (const text of ['When', 'Geohash', 'Kind', 'Events', 'Baseline', 'z']) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = text;
    if (text === 'Events' || text === 'Baseline' || text === 'z') th.classList.add('num');
    headerRow.appendChild(th);
  }
  thead.appendChild(headerRow);
  table.appendChild(thead);

  const tbody = document.createElement('tbody');
  for (const anomaly of anomalies) {
    const tr = document.createElement('tr');

    const when = document.createElement('td');
    when.textContent = formatTime(anomaly.window_start);
    tr.appendChild(when);

    const geohash = document.createElement('td');
    geohash.className = 'mono';
    geohash.textContent = `#${anomaly.geohash}`;
    tr.appendChild(geohash);

    const kind = document.createElement('td');
    kind.className = 'num';
    kind.textContent = String(anomaly.kind);
    tr.appendChild(kind);

    const events = document.createElement('td');
    events.className = 'num';
    events.textContent = String(anomaly.events);
    tr.appendChild(events);

    const baseline = document.createElement('td');
    baseline.className = 'num';
    baseline.textContent = anomaly.baseline_events.toFixed(1);
    tr.appendChild(baseline);

    const score = document.createElement('td');
    score.className = 'num';
    score.textContent = anomaly.score.toFixed(1);
    tr.appendChild(score);

    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  wrap.appendChild(table);
  container.appendChild(wrap);
}
