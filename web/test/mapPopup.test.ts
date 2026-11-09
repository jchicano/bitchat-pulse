import { describe, expect, it } from 'vitest';
import { buildCellPopup, buildRelayPopup } from '../src/components/popups';

describe('buildCellPopup', () => {
  it('renders geohash, kind and events as text', () => {
    const root = buildCellPopup(document, { geohash: 'dr5re', kind: 20001, events: 60 }, '24h');
    expect(root.textContent).toContain('dr5re');
    expect(root.textContent).toContain('20001');
    expect(root.textContent).toContain('60');
    expect(root.querySelectorAll('script')).toHaveLength(0);
  });
});

describe('buildRelayPopup', () => {
  it('renders relay, status, location and source', () => {
    const root = buildRelayPopup(document, 'wss://relay.example', 'OK', 'Madrid, ES', 120, 'upstream_csv');
    expect(root.textContent).toContain('wss://relay.example');
    expect(root.textContent).toContain('OK');
    expect(root.textContent).toContain('Madrid, ES');
    expect(root.textContent).toContain('approx/unverified');
    expect(root.textContent).toContain('120ms');
  });

  it('handles missing location and handshake', () => {
    const root = buildRelayPopup(document, 'wss://relay.example', 'UNKNOWN', '', null, 'upstream_csv');
    expect(root.textContent).toContain('approx/unverified');
    expect(root.textContent).not.toContain('Handshake');
  });
});
