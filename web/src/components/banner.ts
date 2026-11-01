import { timeAgo } from '../utils/time';

export function renderBanner(container: HTMLElement, generatedAt: string, staleThresholdMin = 10): void {
  const minutesAgo = Math.floor((Date.now() - new Date(generatedAt).getTime()) / 60000);
  const agoText = timeAgo(generatedAt);
  
  container.textContent = `Última actualización: ${agoText} (${generatedAt})`;
  
  if (minutesAgo > staleThresholdMin) {
    container.classList.add('stale');
    container.setAttribute('aria-label', `Datos antiguos: ${agoText}`);
  }
}
