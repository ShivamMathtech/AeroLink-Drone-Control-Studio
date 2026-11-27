import { DEFAULT_SETTINGS, type Mission, type Point, type Settings } from './types';
export const METRES = 111320;
export const uid = () =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
export function offset(p: Point, east: number, north: number): Point {
  return {
    lat: p.lat + north / METRES,
    lon: p.lon + east / (METRES * Math.cos((p.lat * Math.PI) / 180)),
  };
}
export function local(p: Point, home: Point) {
  return {
    x: (p.lon - home.lon) * METRES * Math.cos((home.lat * Math.PI) / 180),
    y: (p.lat - home.lat) * METRES,
  };
}
export function distance(a: Point, b: Point) {
  const p = Math.PI / 180;
  const h =
    Math.sin(((a.lat - b.lat) * p) / 2) ** 2 +
    Math.cos(a.lat * p) * Math.cos(b.lat * p) * Math.sin(((a.lon - b.lon) * p) / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
}
export function defaultMission(home = DEFAULT_SETTINGS.home): Mission {
  return {
    version: 1,
    name: 'North field survey',
    home,
    speed: 10,
    waypoints: [
      [-210, 160],
      [160, 260],
      [300, 70],
      [120, -170],
      [-160, -100],
    ].map(([x, y]) => ({ ...offset(home, x, y), id: uid(), altitude: 40, hold: 2 })),
  };
}
export function routeDistance(m: Mission) {
  return [...m.waypoints, m.home].reduce(
    (a, p, i) => a + distance(i === 0 ? m.home : m.waypoints[i - 1], p),
    0,
  );
}
export function validateMission(value: unknown, settings?: Settings): Mission {
  if (!value || typeof value !== 'object') throw new Error('Mission must be a JSON object.');
  const m = value as Mission;
  if (m.version !== 1 || typeof m.name !== 'string' || !m.name.trim() || m.name.length > 80)
    throw new Error('Use an AeroLink version 1 mission with a name (1–80 characters).');
  const point = (p: Point) =>
    p &&
    Number.isFinite(p.lat) &&
    Number.isFinite(p.lon) &&
    Math.abs(p.lat) <= 85 &&
    Math.abs(p.lon) <= 180;
  if (
    !point(m.home) ||
    !Array.isArray(m.waypoints) ||
    m.waypoints.length < 1 ||
    m.waypoints.length > 100
  )
    throw new Error('Mission requires a valid home and 1–100 waypoints.');
  if (!Number.isFinite(m.speed) || m.speed < 1 || m.speed > 15)
    throw new Error('Mission speed must be 1–15 m/s.');
  const ids = new Set<string>();
  for (const p of m.waypoints) {
    if (!point(p) || typeof p.id !== 'string' || p.id.length > 80 || ids.has(p.id))
      throw new Error('Waypoint coordinates or IDs are invalid.');
    ids.add(p.id);
    if (
      !Number.isFinite(p.altitude) ||
      p.altitude < 5 ||
      p.altitude > (settings?.maxAltitude ?? 120) ||
      !Number.isFinite(p.hold) ||
      p.hold < 0 ||
      p.hold > 60
    )
      throw new Error(
        'Waypoint altitude must be 5–120 m (within your ceiling); hold must be 0–60 s.',
      );
    if (settings && distance(settings.home, p) > settings.geofence)
      throw new Error('A waypoint is outside the configured planning radius.');
  }
  if (settings && distance(m.home, settings.home) > 5)
    throw new Error('Mission home differs from the current home. Rebase the plan before using it.');
  return {
    version: 1,
    name: m.name.trim(),
    home: { ...m.home },
    speed: m.speed,
    waypoints: m.waypoints.map((p) => ({ ...p })),
  };
}
export function surveyMission(home: Point, width = 300, height = 280, spacing = 70): Mission {
  const pts = [];
  for (let row = 0; row <= Math.floor(height / spacing); row++) {
    const y = -height / 2 + row * spacing;
    const xs = row % 2 ? [width / 2, -width / 2] : [-width / 2, width / 2];
    for (const x of xs) pts.push({ ...offset(home, x, y), id: uid(), altitude: 40, hold: 0 });
  }
  return { version: 1, name: 'Grid survey', home, speed: 8, waypoints: pts };
}
export function download(name: string, content: string, type = 'application/json') {
  const a = document.createElement('a');
  const url = URL.createObjectURL(new Blob([content], { type }));
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function formatTime(s: number) {
  return `${Math.floor(s / 60)
    .toString()
    .padStart(2, '0')}:${Math.floor(s % 60)
    .toString()
    .padStart(2, '0')}`;
}

export function missionSignature(m: Mission | null | undefined) {
  return m
    ? JSON.stringify([
        m.home.lat,
        m.home.lon,
        m.speed,
        m.waypoints.map((p) => [p.lat, p.lon, p.altitude, p.hold]),
      ])
    : '';
}
