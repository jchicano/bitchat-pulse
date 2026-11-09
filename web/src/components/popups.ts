function row(doc: Document, label: string, value: string, note?: string): HTMLElement {
  const p = doc.createElement('p');
  p.className = 'pp-row';
  const strong = doc.createElement('strong');
  const labelSpan = doc.createElement('span');
  labelSpan.className = 'pp-label';
  labelSpan.textContent = `${label}: `;
  strong.appendChild(labelSpan);
  const valueSpan = doc.createElement('span');
  valueSpan.textContent = value;
  p.append(strong, valueSpan);
  if (note) {
    const noteSpan = doc.createElement('span');
    noteSpan.className = 'pp-note';
    noteSpan.textContent = ` ${note}`;
    p.appendChild(noteSpan);
  }
  return p;
}

/** DOM-built popup content for an activity cell (no innerHTML). */
export function buildCellPopup(
  doc: Document,
  cell: { geohash: string; kind: number; events: number },
  windowLabel: string
): HTMLElement {
  const root = doc.createElement('div');
  root.appendChild(row(doc, 'Geohash', cell.geohash));
  root.appendChild(row(doc, 'Kind', String(cell.kind)));
  root.appendChild(row(doc, `Events (${windowLabel})`, String(cell.events)));
  return root;
}

/** DOM-built popup content for a relay marker (no innerHTML). */
export function buildRelayPopup(
  doc: Document,
  relay: string,
  status: string,
  location: string,
  handshakeMs: number | null,
  source: string
): HTMLElement {
  const root = doc.createElement('div');
  root.appendChild(row(doc, 'Relay', relay));
  root.appendChild(row(doc, 'Status', status));
  if (location) {
    root.appendChild(row(doc, 'Location', location, '(approx/unverified)'));
  } else {
    const p = doc.createElement('p');
    p.className = 'pp-row';
    const em = doc.createElement('em');
    em.className = 'pp-note';
    em.textContent = 'Location: approx/unverified';
    p.appendChild(em);
    root.appendChild(p);
  }
  if (handshakeMs !== null) {
    root.appendChild(row(doc, 'Handshake', `${handshakeMs}ms`));
  }
  const p = doc.createElement('p');
  p.className = 'pp-row';
  const small = doc.createElement('small');
  small.className = 'pp-note';
  small.textContent = `Source: ${source}`;
  p.appendChild(small);
  root.appendChild(p);
  return root;
}
