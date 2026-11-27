import { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Download,
  Grid2X2,
  MousePointer2,
  Plus,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { MapView } from './MapView';
import {
  download,
  distance,
  formatTime,
  local,
  offset,
  routeDistance,
  surveyMission,
  uid,
  validateMission,
} from '../lib/mission';
import { val } from './Instruments';
import type { Mission, Settings, Telemetry } from '../lib/types';
type Props = {
  mission: Mission;
  setMission: (m: Mission) => void;
  settings: Settings;
  t: Telemetry;
  source: string;
  onMessage: (s: string, level?: 'info' | 'success' | 'warning' | 'error') => void;
  onSave: () => void;
  onUpload: () => void;
  busy: boolean;
  canUpload: boolean;
};
export function MissionEditor({
  mission: m,
  setMission,
  settings,
  t,
  source,
  onMessage,
  onSave,
  onUpload,
  busy,
  canUpload,
}: Props) {
  const [selected, setSelected] = useState(m.waypoints[0]?.id),
    [editing, setEditing] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const index = m.waypoints.findIndex((p) => p.id === selected),
    wp = m.waypoints[index];
  const locked = t.armed;
  const home = t.home ?? settings.home;
  function update(i: number, key: string, value: number) {
    setMission({
      ...m,
      waypoints: m.waypoints.map((p, n) => (n === i ? { ...p, [key]: value } : p)),
    });
  }
  function rebase() {
    const waypoints = m.waypoints.map((p) => {
      const q = local(p, m.home);
      return { ...p, ...offset(home, q.x, q.y) };
    });
    setMission({ ...m, home, waypoints });
    onMessage('Mission coordinates rebased to the current home. Review before upload.', 'warning');
  }
  async function importMission(file?: File) {
    if (!file) return;
    try {
      if (file.size > 200000) throw new Error('Mission file must be smaller than 200 KB.');
      const plan = validateMission(JSON.parse(await file.text()));
      setMission(plan);
      setSelected(plan.waypoints[0].id);
      onMessage('Mission imported. Review its home and waypoints.', 'success');
    } catch (e) {
      onMessage((e as Error).message, 'error');
    } finally {
      if (input.current) input.current.value = '';
    }
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">MISSION DESIGN</span>
          <h1>
            Plan your next flight<span>.</span>
          </h1>
          <p>Build a route, review every waypoint, then send it to your vehicle.</p>
        </div>
        <div className="button-row">
          <input
            ref={input}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => void importMission(e.target.files?.[0])}
          />
          <button
            disabled={locked}
            className="button secondary"
            onClick={() => input.current?.click()}
          >
            <Upload size={15} />
            Import
          </button>
          <button
            className="button secondary"
            onClick={() => {
              try {
                download('aerolink-mission.json', JSON.stringify(validateMission(m), null, 2));
              } catch (e) {
                onMessage((e as Error).message, 'error');
              }
            }}
          >
            <Download size={15} />
            Export
          </button>
          <button className="button primary" onClick={onSave} disabled={locked}>
            <Save size={15} />
            Save mission
          </button>
        </div>
      </div>
      <div className="mission-summary panel">
        <label>
          Mission name
          <input
            aria-label="Mission name"
            maxLength={80}
            value={m.name}
            disabled={locked}
            onChange={(e) => setMission({ ...m, name: e.target.value })}
          />
        </label>
        <div>
          <span>Waypoints</span>
          <b>{String(m.waypoints.length).padStart(2, '0')}</b>
        </div>
        <div>
          <span>Route + return</span>
          <b>
            {(routeDistance(m) / 1000).toFixed(2)}
            <small> km</small>
          </b>
        </div>
        <div>
          <span>Estimated flight</span>
          <b>
            {formatTime(
              routeDistance(m) / m.speed + m.waypoints.reduce((s, p) => s + p.hold, 0) + 30,
            )}
          </b>
        </div>
        <label>
          Cruise speed
          <div className="inline-input">
            <input
              type="number"
              aria-label="Cruise speed"
              min="1"
              max="15"
              value={m.speed}
              disabled={locked}
              onChange={(e) => setMission({ ...m, speed: Number(e.target.value) })}
            />
            <small>m/s</small>
          </div>
        </label>
      </div>
      {locked && (
        <div className="notice">Mission editing is locked while the vehicle is armed.</div>
      )}
      {distance(m.home, home) > 5 && (
        <div className="notice warning">
          This mission uses a different home location.
          <button className="text-button" disabled={locked} onClick={rebase}>
            Rebase to current home
          </button>
        </div>
      )}
      <div className="planner-layout">
        <section className="panel planner-map">
          <div className="panel-heading">
            <h3>Route workspace</h3>
            <div className="button-row">
              <button
                className={`button small ${editing ? 'primary' : 'secondary'}`}
                disabled={locked}
                onClick={() => setEditing(!editing)}
              >
                <MousePointer2 size={14} />
                {editing ? 'Adding waypoints' : 'Add on map'}
              </button>
              <button
                className="button small secondary"
                disabled={locked}
                onClick={() => {
                  const plan = surveyMission(home);
                  setMission(plan);
                  setSelected(plan.waypoints[0].id);
                }}
              >
                <Grid2X2 size={14} />
                Survey grid
              </button>
            </div>
          </div>
          <MapView
            home={home}
            telemetry={t}
            mission={m}
            radius={settings.geofence}
            selected={selected}
            onSelect={setSelected}
            editable={editing && !locked}
            onAdd={(p) => {
              if (m.waypoints.length >= 100) return onMessage('Maximum 100 waypoints.', 'warning');
              const id = uid();
              setMission({
                ...m,
                waypoints: [...m.waypoints, { ...p, id, altitude: 40, hold: 0 }],
              });
              setSelected(id);
            }}
          />
        </section>
        <aside className="panel waypoint-panel">
          <div className="panel-heading">
            <h3>Waypoints</h3>
            <span className="count">{m.waypoints.length}</span>
          </div>
          <div className="waypoints-list">
            {m.waypoints.map((p, i) => (
              <button
                key={p.id}
                onClick={() => setSelected(p.id)}
                className={`waypoint-row ${p.id === selected ? 'selected' : ''}`}
              >
                <span className="wp-number">{String(i + 1).padStart(2, '0')}</span>
                <span>
                  <b>Waypoint {i + 1}</b>
                  <small>
                    {p.lat.toFixed(5)}, {p.lon.toFixed(5)}
                  </small>
                </span>
                <span>
                  {p.altitude} <small>m</small>
                </span>
              </button>
            ))}
            {!m.waypoints.length && (
              <div className="empty">Click “Add on map” to place your first waypoint.</div>
            )}
          </div>
          {wp && (
            <div className="waypoint-details">
              <h4>WAYPOINT {index + 1} DETAILS</h4>
              <div className="form-grid">
                <label>
                  Latitude
                  <input
                    aria-label="Waypoint latitude"
                    type="number"
                    step=".00001"
                    value={wp.lat}
                    disabled={locked}
                    onChange={(e) => update(index, 'lat', Number(e.target.value))}
                  />
                </label>
                <label>
                  Longitude
                  <input
                    aria-label="Waypoint longitude"
                    type="number"
                    step=".00001"
                    value={wp.lon}
                    disabled={locked}
                    onChange={(e) => update(index, 'lon', Number(e.target.value))}
                  />
                </label>
                <label>
                  Altitude (m)
                  <input
                    aria-label="Waypoint altitude"
                    type="number"
                    min="5"
                    max="120"
                    value={wp.altitude}
                    disabled={locked}
                    onChange={(e) => update(index, 'altitude', Number(e.target.value))}
                  />
                </label>
                <label>
                  Hold time (s)
                  <input
                    aria-label="Waypoint hold"
                    type="number"
                    min="0"
                    max="60"
                    value={wp.hold}
                    disabled={locked}
                    onChange={(e) => update(index, 'hold', Number(e.target.value))}
                  />
                </label>
              </div>
              <div className="button-row">
                <button
                  aria-label="Move waypoint up"
                  className="button secondary small"
                  disabled={locked || index === 0}
                  onClick={() => {
                    const ps = [...m.waypoints];
                    [ps[index - 1], ps[index]] = [ps[index], ps[index - 1]];
                    setMission({ ...m, waypoints: ps });
                  }}
                >
                  <ArrowUp size={15} />
                </button>
                <button
                  aria-label="Move waypoint down"
                  className="button secondary small"
                  disabled={locked || index === m.waypoints.length - 1}
                  onClick={() => {
                    const ps = [...m.waypoints];
                    [ps[index + 1], ps[index]] = [ps[index], ps[index + 1]];
                    setMission({ ...m, waypoints: ps });
                  }}
                >
                  <ArrowDown size={15} />
                </button>
                <button
                  className="button danger small"
                  disabled={locked}
                  onClick={() => {
                    const ps = m.waypoints.filter((p) => p.id !== selected);
                    setMission({ ...m, waypoints: ps });
                    setSelected(ps[0]?.id);
                  }}
                >
                  <Trash2 size={14} />
                  Remove
                </button>
              </div>
            </div>
          )}
          <div className="planner-note">
            Home: {val(m.home.lat, 5)}, {val(m.home.lon, 5)}
            <br />
            Altitude is relative to home. Terrain artwork is illustrative.
          </div>
          {source === 'mavlink' && (
            <button
              className="button primary wide"
              disabled={busy || locked || !canUpload}
              onClick={onUpload}
            >
              <Upload size={16} />
              Upload to autopilot
            </button>
          )}
        </aside>
      </div>
    </>
  );
}
