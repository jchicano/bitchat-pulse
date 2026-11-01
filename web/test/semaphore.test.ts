import { describe, expect, it } from 'vitest';
import { renderSemaphore } from '../src/components/semaphore';
import type { Relay } from '../src/types';

describe('renderSemaphore', () => {
  it('shows empty message when no relays', () => {
    const el = document.createElement('div');
    renderSemaphore(el, []);
    expect(el.textContent).toContain('No relay data');
  });

  it('renders relay with status and info', () => {
    const el = document.createElement('div');
    const relays: Relay[] = [{
      relay: 'wss://test.com',
      status: 'OK',
      reason: 'healthy',
      evaluated_at: '2026-11-01T00:00:00.000Z',
      handshake_ms: 100,
      eose_ms: 200,
      software: 'strfry',
      version: '1.0',
      events_in_window: 10,
      coverage_seconds: 300
    }];
    renderSemaphore(el, relays);
    expect(el.textContent).toContain('wss://test.com');
    expect(el.textContent).toContain('OK');
    expect(el.textContent).toContain('100ms');
  });
});
