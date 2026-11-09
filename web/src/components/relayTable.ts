import type { Relay } from '../types';
import { STATUS_LABEL, STATUS_ICON, STATUS_ORDER, statusClass, type StatusFilter } from './summary';

const PAGE_SIZES = [25, 50, 100] as const;

export interface RelayTableController {
  setStatusFilter(filter: StatusFilter): void;
  setQuery(query: string): void;
}

interface TableState {
  status: StatusFilter;
  query: string;
  page: number;
  pageSize: number;
}

function severityIndex(status: Relay['status']): number {
  const i = STATUS_ORDER.indexOf(status);
  return i === -1 ? STATUS_ORDER.length : i;
}

function softwareText(relay: Relay): string {
  if (!relay.software) return '—';
  return relay.version ? `${relay.software}/${relay.version}` : relay.software;
}

function msOrDash(value: number | null): string {
  return value === null ? '—' : `${value}ms`;
}

export function createRelayTable(container: HTMLElement, relays: Relay[]): RelayTableController {
  const sorted = [...relays].sort(
    (a, b) => severityIndex(a.status) - severityIndex(b.status) || a.relay.localeCompare(b.relay)
  );
  const state: TableState = { status: 'ALL', query: '', page: 1, pageSize: PAGE_SIZES[0] };

  container.innerHTML = '';

  const toolbar = document.createElement('div');
  toolbar.className = 'controls';

  const searchLabel = document.createElement('label');
  searchLabel.setAttribute('for', 'relay-search');
  searchLabel.textContent = 'Search:';
  const search = document.createElement('input');
  search.type = 'search';
  search.id = 'relay-search';
  search.placeholder = 'wss://…';
  search.setAttribute('aria-label', 'Search relays by URL');

  const sizeLabel = document.createElement('label');
  sizeLabel.setAttribute('for', 'relay-page-size');
  sizeLabel.textContent = 'Per page:';
  const sizeSelect = document.createElement('select');
  sizeSelect.id = 'relay-page-size';
  sizeSelect.setAttribute('aria-label', 'Rows per page');
  for (const size of PAGE_SIZES) {
    const option = document.createElement('option');
    option.value = String(size);
    option.textContent = String(size);
    sizeSelect.appendChild(option);
  }
  sizeSelect.value = String(state.pageSize);

  toolbar.append(searchLabel, search, sizeLabel, sizeSelect);

  const caption = document.createElement('div');
  caption.className = 'visually-hidden';
  caption.setAttribute('aria-live', 'polite');

  const wrap = document.createElement('div');
  wrap.className = 'table-wrap';
  const table = document.createElement('table');
  table.className = 'data-table';
  const tableCaption = document.createElement('caption');
  table.appendChild(tableCaption);
  const thead = document.createElement('thead');
  const headerRow = document.createElement('tr');
  const headers: Array<{ text: string; scopeOnly?: boolean; hideMobile?: boolean; numeric?: boolean }> = [
    { text: 'Status' },
    { text: 'Relay' },
    { text: 'HS', hideMobile: true, numeric: true },
    { text: 'EOSE', hideMobile: true, numeric: true },
    { text: 'Software', hideMobile: true },
    { text: 'Events', numeric: true },
    { text: 'Reason' }
  ];
  for (const h of headers) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = h.text;
    if (h.hideMobile) th.className = 'hide-mobile';
    if (h.numeric) th.classList.add('num');
    headerRow.appendChild(th);
  }
  thead.appendChild(headerRow);
  table.appendChild(thead);
  const tbody = document.createElement('tbody');
  table.appendChild(tbody);
  wrap.appendChild(table);

  const footer = document.createElement('div');
  footer.className = 'table-footer';
  const range = document.createElement('span');
  range.setAttribute('aria-live', 'polite');
  const pagination = document.createElement('nav');
  pagination.className = 'pagination';
  pagination.setAttribute('aria-label', 'Relay table pages');
  footer.append(range, pagination);

  container.append(toolbar, caption, wrap, footer);

  let debounce: ReturnType<typeof setTimeout> | undefined;
  search.addEventListener('input', () => {
    clearTimeout(debounce);
    debounce = setTimeout(() => {
      state.query = search.value.trim().toLowerCase();
      state.page = 1;
      render();
    }, 150);
  });
  sizeSelect.addEventListener('change', () => {
    state.pageSize = Number(sizeSelect.value);
    state.page = 1;
    render();
  });

  function filtered(): Relay[] {
    return sorted.filter((relay) => {
      if (state.status !== 'ALL' && relay.status !== state.status) return false;
      if (state.query && !relay.relay.toLowerCase().includes(state.query)) return false;
      return true;
    });
  }

  function pageButton(label: string, page: number, opts?: { current?: boolean; disabled?: boolean; ariaLabel?: string }): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    if (opts?.ariaLabel) button.setAttribute('aria-label', opts.ariaLabel);
    if (opts?.current) button.setAttribute('aria-current', 'page');
    if (opts?.disabled) button.disabled = true;
    else button.addEventListener('click', () => { state.page = page; render(); });
    return button;
  }

  function renderPagination(totalPages: number): void {
    pagination.innerHTML = '';
    pagination.appendChild(pageButton('‹', Math.max(1, state.page - 1), {
      disabled: state.page <= 1, ariaLabel: 'Previous page'
    }));

    const pages = new Set<number>([1, totalPages, state.page - 1, state.page, state.page + 1]);
    const list = [...pages].filter((p) => p >= 1 && p <= totalPages).sort((a, b) => a - b);
    let prev = 0;
    for (const p of list) {
      if (p - prev > 1) {
        const dots = document.createElement('span');
        dots.className = 'ellipsis';
        dots.textContent = '…';
        dots.setAttribute('aria-hidden', 'true');
        pagination.appendChild(dots);
      }
      pagination.appendChild(pageButton(String(p), p, { current: p === state.page, ariaLabel: `Page ${p}` }));
      prev = p;
    }

    pagination.appendChild(pageButton('›', Math.min(totalPages, state.page + 1), {
      disabled: state.page >= totalPages, ariaLabel: 'Next page'
    }));
  }

  function render(): void {
    const rows = filtered();
    const totalPages = Math.max(1, Math.ceil(rows.length / state.pageSize));
    state.page = Math.min(Math.max(1, state.page), totalPages);
    const start = (state.page - 1) * state.pageSize;
    const pageRows = rows.slice(start, start + state.pageSize);

    tbody.innerHTML = '';
    if (pageRows.length === 0) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = headers.length;
      td.className = 'empty';
      td.textContent = 'No relays match the current filters.';
      tr.appendChild(td);
      tbody.appendChild(tr);
    }
    for (const relay of pageRows) {
      const tr = document.createElement('tr');

      const statusTd = document.createElement('td');
      const badge = document.createElement('span');
      badge.className = 'status-badge';
      const dot = document.createElement('span');
      dot.className = `status-dot ${statusClass(relay.status)}`;
      dot.setAttribute('aria-hidden', 'true');
      badge.append(dot, `${STATUS_ICON[relay.status]} ${STATUS_LABEL[relay.status]}`);
      statusTd.appendChild(badge);
      tr.appendChild(statusTd);

      const relayTd = document.createElement('td');
      relayTd.className = 'mono';
      relayTd.textContent = relay.relay;
      tr.appendChild(relayTd);

      const hsTd = document.createElement('td');
      hsTd.className = 'num hide-mobile';
      hsTd.textContent = msOrDash(relay.handshake_ms);
      tr.appendChild(hsTd);

      const eoseTd = document.createElement('td');
      eoseTd.className = 'num hide-mobile';
      eoseTd.textContent = msOrDash(relay.eose_ms);
      tr.appendChild(eoseTd);

      const swTd = document.createElement('td');
      swTd.className = 'mono hide-mobile';
      swTd.textContent = softwareText(relay);
      tr.appendChild(swTd);

      const eventsTd = document.createElement('td');
      eventsTd.className = 'num';
      eventsTd.textContent = relay.events_in_window === null ? '—' : String(relay.events_in_window);
      tr.appendChild(eventsTd);

      const reasonTd = document.createElement('td');
      reasonTd.className = 'reason';
      reasonTd.textContent = relay.reason || '—';
      tr.appendChild(reasonTd);

      tbody.appendChild(tr);
    }

    const from = rows.length === 0 ? 0 : start + 1;
    const to = Math.min(start + state.pageSize, rows.length);
    range.textContent = `Showing ${from}–${to} of ${rows.length} relays`;
    tableCaption.textContent = range.textContent;
    caption.textContent = range.textContent;
    renderPagination(totalPages);
  }

  render();

  return {
    setStatusFilter(filter: StatusFilter) {
      state.status = filter;
      state.page = 1;
      render();
    },
    setQuery(query: string) {
      search.value = query;
      state.query = query.trim().toLowerCase();
      state.page = 1;
      render();
    }
  };
}
