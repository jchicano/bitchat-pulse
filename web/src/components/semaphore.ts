import type { Relay } from '../types';

function getStatusIcon(status: Relay['status']): string {
  switch (status) {
    case 'OK': return '●';
    case 'DEGRADADO': return '◐';
    case 'DOWN': return '○';
    case 'INCOMPATIBLE': return '◉';
    case 'SILENCIOSO': return '◯';
  }
}

function getStatusClass(status: Relay['status']): string {
  return status.toLowerCase();
}

export function renderSemaphore(container: HTMLElement, relays: Relay[]): void {
  if (relays.length === 0) {
    container.innerHTML = '<div class="empty">Sin datos de relays</div>';
    return;
  }
  
  container.innerHTML = '';
  
  for (const relay of relays) {
    const item = document.createElement('div');
    item.className = 'relay-item';
    
    const badge = document.createElement('div');
    badge.className = 'status-badge';
    badge.innerHTML = `
      <span class="status-dot ${getStatusClass(relay.status)}" aria-hidden="true"></span>
      <span>${getStatusIcon(relay.status)} ${relay.status}</span>
    `;
    
    const info = document.createElement('div');
    info.className = 'relay-info';
    
    const url = document.createElement('div');
    url.className = 'relay-url';
    url.textContent = relay.relay;
    
    const meta = document.createElement('div');
    meta.className = 'relay-meta';
    const parts = [];
    if (relay.handshake_ms !== null) parts.push(`HS: ${relay.handshake_ms}ms`);
    if (relay.eose_ms !== null) parts.push(`EOSE: ${relay.eose_ms}ms`);
    if (relay.reason) parts.push(`Razón: ${relay.reason}`);
    if (relay.software) parts.push(`SW: ${relay.software}${relay.version ? `/${relay.version}` : ''}`);
    meta.textContent = parts.join(' • ');
    
    info.appendChild(url);
    info.appendChild(meta);
    item.appendChild(badge);
    item.appendChild(info);
    container.appendChild(item);
  }
}
