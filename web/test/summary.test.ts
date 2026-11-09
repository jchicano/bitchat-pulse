import { describe, expect, it, vi } from 'vitest';
import { countByStatus, renderSummary } from '../src/components/summary';
import type { Relay } from '../src/types';

function relay(url: string, status: Relay['status']): Relay {
  return {
    relay: url,
    status,
    reason: 'healthy',
    evaluated_at: '2026-11-01T00:00:00.000Z',
    handshake_ms: 100,
    eose_ms: 200,
    software: 'strfry',
    version: '1.0',
    events_in_window: 10,
    coverage_seconds: 300
  };
}

describe('countByStatus', () => {
  it('counts relays per status', () => {
    const counts = countByStatus([
      relay('wss://a.example', 'OK'),
      relay('wss://b.example', 'DOWN'),
      relay('wss://c.example', 'DOWN')
    ]);
    expect(counts.ALL).toBe(3);
    expect(counts.OK).toBe(1);
    expect(counts.DOWN).toBe(2);
    expect(counts.DEGRADADO).toBe(0);
  });
});

describe('renderSummary', () => {
  it('renders one chip per status plus All with counts', () => {
    const el = document.createElement('div');
    renderSummary(el, [relay('wss://a.example', 'OK'), relay('wss://b.example', 'DOWN')], 'ALL', () => {});
    const chips = el.querySelectorAll('button.chip');
    expect(chips).toHaveLength(6);
    expect(el.textContent).toContain('All');
    expect(el.textContent).toContain('Down');
  });

  it('marks the active filter as pressed and resets when clicked again', () => {
    const el = document.createElement('div');
    const onSelect = vi.fn();
    renderSummary(el, [relay('wss://a.example', 'OK')], 'DOWN', onSelect);
    const pressed = el.querySelector('button[aria-pressed="true"]');
    expect(pressed?.textContent).toContain('Down');
    pressed?.dispatchEvent(new Event('click'));
    expect(onSelect).toHaveBeenCalledWith('ALL');
  });

  it('selects the clicked filter', () => {
    const el = document.createElement('div');
    const onSelect = vi.fn();
    renderSummary(el, [relay('wss://a.example', 'OK')], 'ALL', onSelect);
    const okChip = [...el.querySelectorAll('button.chip')].find((b) => b.textContent?.includes('OK'));
    okChip?.dispatchEvent(new Event('click'));
    expect(onSelect).toHaveBeenCalledWith('OK');
  });
});
