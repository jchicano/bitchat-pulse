import type { Relay } from '../types';

export const STATUS_ORDER: Relay['status'][] = ['DOWN', 'INCOMPATIBLE', 'DEGRADADO', 'SILENCIOSO', 'OK'];

export const STATUS_LABEL: Record<Relay['status'], string> = {
  OK: 'OK',
  DEGRADADO: 'Degraded',
  DOWN: 'Down',
  INCOMPATIBLE: 'Incompatible',
  SILENCIOSO: 'Silent'
};

export const STATUS_ICON: Record<Relay['status'], string> = {
  OK: '●',
  DEGRADADO: '◐',
  DOWN: '○',
  INCOMPATIBLE: '◉',
  SILENCIOSO: '◯'
};

export function statusClass(status: Relay['status']): string {
  switch (status) {
    case 'OK': return 'st-ok';
    case 'DEGRADADO': return 'st-degraded';
    case 'DOWN': return 'st-down';
    case 'INCOMPATIBLE': return 'st-incompatible';
    case 'SILENCIOSO': return 'st-silent';
  }
}

export type StatusFilter = Relay['status'] | 'ALL';

export function countByStatus(relays: Relay[]): Record<StatusFilter, number> {
  const counts: Record<StatusFilter, number> = {
    ALL: relays.length,
    OK: 0,
    DEGRADADO: 0,
    DOWN: 0,
    INCOMPATIBLE: 0,
    SILENCIOSO: 0
  };
  for (const relay of relays) {
    counts[relay.status] += 1;
  }
  return counts;
}

/**
 * Renders the summary chips. `active` is the currently selected filter;
 * `onSelect` fires when the user picks a chip (clicking the active one
 * resets to ALL).
 */
export function renderSummary(
  container: HTMLElement,
  relays: Relay[],
  active: StatusFilter,
  onSelect: (filter: StatusFilter) => void
): void {
  const counts = countByStatus(relays);
  const order: StatusFilter[] = ['ALL', ...STATUS_ORDER];
  container.innerHTML = '';

  for (const filter of order) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'chip';
    button.setAttribute('aria-pressed', String(filter === active));

    if (filter === 'ALL') {
      button.append('All');
    } else {
      const dot = document.createElement('span');
      dot.className = `status-dot ${statusClass(filter)}`;
      dot.setAttribute('aria-hidden', 'true');
      button.append(dot);
      button.append(`${STATUS_ICON[filter]} ${STATUS_LABEL[filter]}`);
    }

    const count = document.createElement('span');
    count.className = 'count';
    count.textContent = String(counts[filter]);
    button.append(count);

    button.addEventListener('click', () => {
      onSelect(filter === active ? 'ALL' : filter);
    });
    container.appendChild(button);
  }
}
