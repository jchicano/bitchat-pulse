import { describe, expect, it } from 'vitest';
import { renderBanner } from '../src/components/banner';

describe('renderBanner', () => {
  it('shows time ago and generated_at', () => {
    const el = document.createElement('div');
    const now = new Date().toISOString();
    renderBanner(el, now);
    expect(el.textContent).toContain('Última actualización');
    expect(el.textContent).toContain('hace menos de 1 min');
  });

  it('adds stale class if older than threshold', () => {
    const el = document.createElement('div');
    const old = new Date(Date.now() - 20 * 60 * 1000).toISOString();
    renderBanner(el, old, 10);
    expect(el.classList.contains('stale')).toBe(true);
  });
});
