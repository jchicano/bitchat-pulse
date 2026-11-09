import { describe, expect, it } from 'vitest';
import { renderAnomalies } from '../src/components/anomalies';
import type { Anomaly } from '../src/types';

const SAMPLE: Anomaly[] = [{
  geohash: 'dr5re',
  kind: 20001,
  window_start: '2026-11-01T06:30:00.000Z',
  events: 60,
  baseline_events: 8.4,
  score: 17.8,
  reason: 'ok'
}];

describe('renderAnomalies', () => {
  it('shows empty message when no anomalies', () => {
    const el = document.createElement('div');
    renderAnomalies(el, []);
    expect(el.textContent).toContain('No conclusive peaks in the last 24h');
  });

  it('shows the window when provided', () => {
    const el = document.createElement('div');
    renderAnomalies(el, [], { from: '2026-11-01T00:00:00.000Z', to: '2026-11-02T00:00:00.000Z' });
    expect(el.textContent).toContain('last 24h');
  });

  it('renders anomalies as a table with geohash and score', () => {
    const el = document.createElement('div');
    renderAnomalies(el, SAMPLE);
    const table = el.querySelector('table');
    expect(table).not.toBeNull();
    expect(el.textContent).toContain('dr5re');
    expect(el.textContent).toContain('17.8');
    expect(el.textContent).toContain('60');
  });
});
