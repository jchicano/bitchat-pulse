import type { Meta, Status, Activity, Anomalies, RelaysGeo } from '../types';

const DATA_BASE = import.meta.env.VITE_DATA_BASE || '/data';

async function fetchJson<T>(filename: string): Promise<T> {
  const response = await fetch(`${DATA_BASE}/${filename}`, {
    headers: { 'Accept': 'application/json' }
  });
  if (!response.ok) {
    throw new Error(`Failed to fetch ${filename}: ${response.status}`);
  }
  return response.json();
}

export async function fetchAll(): Promise<{ meta: Meta; status: Status; activity: Activity; anomalies: Anomalies; relaysGeo: RelaysGeo | null }> {
  const [meta, status, activity, anomalies] = await Promise.all([
    fetchJson<Meta>('meta.json'),
    fetchJson<Status>('status.json'),
    fetchJson<Activity>('activity.json'),
    fetchJson<Anomalies>('anomalies.json')
  ]);
  let relaysGeo: RelaysGeo | null = null;
  try {
    relaysGeo = await fetchJson<RelaysGeo>('relays.geo.json');
  } catch {
    relaysGeo = null;
  }
  return { meta, status, activity, anomalies, relaysGeo };
}
