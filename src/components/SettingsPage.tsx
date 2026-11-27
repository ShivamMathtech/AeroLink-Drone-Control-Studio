import { useState } from 'react';
import { RotateCcw, Save, SlidersHorizontal } from 'lucide-react';
import { DEFAULT_SETTINGS, type Settings } from '../lib/types';
export function SettingsPage({
  settings,
  armed,
  onSave,
  onReset,
}: {
  settings: Settings;
  armed: boolean;
  onSave: (s: Settings) => void;
  onReset: () => void;
}) {
  const [draft, setDraft] = useState(settings);
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">WORKSPACE PREFERENCES</span>
          <h1>
            Set your operating envelope<span>.</span>
          </h1>
          <p>Configure the simulation and planning limits for your next mission.</p>
        </div>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSave(draft);
        }}
        className="settings-layout"
      >
        <section className="panel settings-panel">
          <div className="panel-heading">
            <h3>
              <SlidersHorizontal size={17} />
              Flight configuration
            </h3>
            <span className="badge">METRIC</span>
          </div>
          <div className="form-grid">
            <label>
              Simulator home latitude
              <input
                type="number"
                step="any"
                min="-85"
                max="85"
                value={draft.home.lat}
                disabled={armed}
                onChange={(e) =>
                  setDraft({ ...draft, home: { ...draft.home, lat: Number(e.target.value) } })
                }
              />
            </label>
            <label>
              Simulator home longitude
              <input
                type="number"
                step="any"
                min="-180"
                max="180"
                value={draft.home.lon}
                disabled={armed}
                onChange={(e) =>
                  setDraft({ ...draft, home: { ...draft.home, lon: Number(e.target.value) } })
                }
              />
            </label>
            {(
              [
                ['geofence', 'Planning radius (m)', 50, 1500],
                ['maxAltitude', 'Altitude ceiling (m)', 10, 120],
                ['takeoffAltitude', 'Takeoff altitude (m)', 5, 120],
                ['rtlAltitude', 'Simulator return altitude (m)', 5, 120],
                ['speed', 'Simulator return speed (m/s)', 1, 15],
              ] as const
            ).map(([key, label, min, max]) => (
              <label key={key}>
                {label}
                <input
                  type="number"
                  min={min}
                  max={max}
                  step="1"
                  disabled={armed}
                  value={draft[key]}
                  onChange={(e) => setDraft({ ...draft, [key]: Number(e.target.value) })}
                />
              </label>
            ))}
          </div>
          <div className="button-row">
            <button className="button primary" disabled={armed}>
              <Save size={16} />
              Apply settings
            </button>
            <button
              className="button secondary"
              type="button"
              disabled={armed}
              onClick={() => setDraft(structuredClone(DEFAULT_SETTINGS))}
            >
              Restore defaults
            </button>
          </div>
        </section>
        <aside>
          <section className="panel settings-note">
            <span className="eyebrow">WHAT THESE SETTINGS CONTROL</span>
            <h3>Simulation & mission planning</h3>
            <p>
              The browser simulator uses the altitude ceiling, battery reserve return, planning
              radius and return altitude.
            </p>
            <p>
              A real autopilot uses its own configured geofence, return altitude and loss-of-link
              failsafes. Configure those in QGroundControl or Mission Planner.
            </p>
            <p>
              The gateway independently rejects mission waypoints beyond its planning radius (600 m
              by default) and altitude cap (120 m).
            </p>
          </section>
          <section className="panel settings-note">
            <h3>Start a fresh simulation</h3>
            <p>
              Reposition at home and recharge the simulated battery. Saved missions and completed
              logs are kept.
            </p>
            <button className="button secondary" type="button" disabled={armed} onClick={onReset}>
              <RotateCcw size={15} />
              Reset simulator
            </button>
          </section>
        </aside>
      </form>
    </>
  );
}
