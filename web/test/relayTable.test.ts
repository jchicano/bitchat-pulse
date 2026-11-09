import { describe, expect, it } from 'vitest';
import { createRelayTable } from '../src/components/relayTable';
import type { Relay } from '../src/types';

function relay(url: string, status: Relay['status']): Relay {
  return {
    relay: url,
    status,
    reason: `${status.toLowerCase()}_reason`,
    evaluated_at: '2026-11-01T00:00:00.000Z',
    handshake_ms: 100,
    eose_ms: 200,
    software: 'strfry',
    version: '1.0',
    events_in_window: 10,
    coverage_seconds: 300
  };
}

function manyRelays(n: number): Relay[] {
  const statuses: Relay['status'][] = ['OK', 'DOWN', 'DEGRADADO'];
  return Array.from({ length: n }, (_, i) => relay(`wss://relay${i}.example`, statuses[i % 3]));
}

describe('createRelayTable', () => {
  it('shows empty message when no relays', () => {
    const el = document.createElement('div');
    createRelayTable(el, []);
    expect(el.textContent).toContain('No relays match');
  });

  it('renders a table sorted by severity (DOWN first)', () => {
    const el = document.createElement('div');
    createRelayTable(el, [
      relay('wss://ok.example', 'OK'),
      relay('wss://down.example', 'DOWN')
    ]);
    expect(el.querySelector('table')).not.toBeNull();
    const firstUrl = el.querySelector('tbody tr th[scope="row"]')?.textContent;
    expect(firstUrl).toBe('wss://down.example');
  });

  it('uses row headers and a single live region', () => {
    const el = document.createElement('div');
    createRelayTable(el, [relay('wss://a.example', 'OK')]);
    expect(el.querySelectorAll('tbody tr th[scope="row"]')).toHaveLength(1);
    expect(el.querySelectorAll('thead th[scope="col"]')).toHaveLength(7);
    expect(el.querySelectorAll('[aria-live="polite"]')).toHaveLength(1);
  });

  it('filters by status', () => {
    const el = document.createElement('div');
    const table = createRelayTable(el, [
      relay('wss://ok.example', 'OK'),
      relay('wss://down.example', 'DOWN')
    ]);
    table.setStatusFilter('DOWN');
    expect(el.textContent).toContain('wss://down.example');
    expect(el.textContent).not.toContain('wss://ok.example');
    expect(el.textContent).toContain('1 relays');
  });

  it('filters by search query', () => {
    const el = document.createElement('div');
    const table = createRelayTable(el, [
      relay('wss://alpha.example', 'OK'),
      relay('wss://beta.example', 'OK')
    ]);
    table.setQuery('alpha');
    expect(el.textContent).toContain('wss://alpha.example');
    expect(el.textContent).not.toContain('wss://beta.example');
  });

  it('paginates with 25 rows per page by default', () => {
    const el = document.createElement('div');
    createRelayTable(el, manyRelays(30));
    expect(el.querySelectorAll('tbody tr')).toHaveLength(25);
    expect(el.textContent).toContain('Showing 1–25 of 30 relays');
    const next = el.querySelector('nav.pagination button[aria-label="Next page"]') as HTMLButtonElement;
    next.click();
    expect(el.querySelectorAll('tbody tr')).toHaveLength(5);
    expect(el.textContent).toContain('Showing 26–30 of 30 relays');
  });

  it('changes page size', () => {
    const el = document.createElement('div');
    createRelayTable(el, manyRelays(60));
    const select = el.querySelector('#relay-page-size') as HTMLSelectElement;
    select.value = '50';
    select.dispatchEvent(new Event('change'));
    expect(el.querySelectorAll('tbody tr')).toHaveLength(50);
  });

  it('shows status text and icon, not color alone', () => {
    const el = document.createElement('div');
    createRelayTable(el, [relay('wss://x.example', 'DEGRADADO')]);
    expect(el.textContent).toContain('Degraded');
    expect(el.textContent).toContain('◐');
  });
});
