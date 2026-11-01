import { describe, expect, it } from 'vitest';
import { renderAnomalies } from '../src/components/anomalies';
import type { Anomaly } from '../src/types';

describe('renderAnomalies', () => {
  it('shows empty message when no anomalies', () => {
    const el = document.createElement('div');
    renderAnomalies(el, []);
    expect(el.textContent).toContain('Sin picos');
  });

  it('renders anomaly with geohash and score', () => {
    const el = document.createElement('div');
    const anomalies: Anomaly[] = [{
      geohash: 'dr5re',
      kind: 20001,
      window_start: '2026-11-01T06:30:00.000Z',
      events: 60,
      baseline_events: 8.4,
      score: 17.8,
      reason: 'ok'
    }];
    renderAnomalies(el, anomalies);
    expect(el.textContent).toContain('dr5re');
    expect(el.textContent).toContain('17.8');
  });
});
