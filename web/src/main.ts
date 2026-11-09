import 'maplibre-gl/dist/maplibre-gl.css';
import './styles/main.css';
import { fetchAll } from './api/fetch';
import { renderBanner } from './components/banner';
import { renderSummary, type StatusFilter } from './components/summary';
import { createRelayTable } from './components/relayTable';
import { renderMap } from './components/map';
import { renderAnomalies } from './components/anomalies';

async function init() {
  const bannerEl = document.getElementById('banner')!;
  const summaryEl = document.getElementById('summary-content')!;
  const relaysEl = document.getElementById('relay-table')!;
  const mapEl = document.getElementById('map')!;
  const anomaliesEl = document.getElementById('anomalies-content')!;
  const windowSelect = document.getElementById('window-select') as HTMLSelectElement;
  const viewSelect = document.getElementById('view-select') as HTMLSelectElement | null;

  try {
    relaysEl.innerHTML = '<div class="loading">Loading...</div>';
    anomaliesEl.innerHTML = '<div class="loading">Loading...</div>';

    const data = await fetchAll();

    renderBanner(bannerEl, data.meta.generated_at);

    let statusFilter: StatusFilter = 'ALL';
    const table = createRelayTable(relaysEl, data.status.relays);
    const onSelect = (filter: StatusFilter): void => {
      statusFilter = filter;
      table.setStatusFilter(filter);
      renderSummary(summaryEl, data.status.relays, statusFilter, onSelect);
    };
    renderSummary(summaryEl, data.status.relays, statusFilter, onSelect);

    renderAnomalies(anomaliesEl, data.anomalies.anomalies, data.anomalies.window);

    try {
      const initialRelaysView = viewSelect?.value === 'relays';
      const result = renderMap(
        mapEl,
        initialRelaysView ? [] : data.activity.cells,
        windowSelect.value as '24h' | '7d',
        initialRelaysView ? data.relaysGeo?.relays : null,
        data.status.relays
      );

      const rerender = () => {
        const relaysView = viewSelect?.value === 'relays';
        result?.remove();
        renderMap(
          mapEl,
          relaysView ? [] : data.activity.cells,
          windowSelect.value as '24h' | '7d',
          relaysView ? data.relaysGeo?.relays : null,
          data.status.relays
        );
      };

      windowSelect.addEventListener('change', rerender);
      if (viewSelect) {
        viewSelect.addEventListener('change', rerender);
      }
    } catch (mapError) {
      console.error('Error loading map:', mapError);
      mapEl.innerHTML = '<div class="error">Error loading map</div>';
    }
  } catch (error) {
    console.error('Error loading data:', error);
    relaysEl.innerHTML = '<div class="error">Error loading data. Make sure JSON files are available.</div>';
    anomaliesEl.innerHTML = '<div class="error">Error loading data.</div>';
  }
}

init();
