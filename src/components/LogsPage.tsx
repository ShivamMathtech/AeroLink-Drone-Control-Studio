import { Download, FileClock, Play, Trash2 } from 'lucide-react';
import { download, formatTime } from '../lib/mission';
import { Sparkline } from './Instruments';
import type { FlightLog } from '../lib/types';
export function LogsPage({
  logs,
  onReplay,
  onDelete,
  onSaveCurrent,
  armed,
}: {
  logs: FlightLog[];
  onReplay: (l: FlightLog) => void;
  onDelete: (id: string) => void;
  onSaveCurrent: () => void;
  armed: boolean;
}) {
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">FLIGHT INTELLIGENCE</span>
          <h1>
            Every flight tells a story<span>.</span>
          </h1>
          <p>Review recorded telemetry, replay a route, or export your flight data.</p>
        </div>
        <button disabled={!armed} className="button secondary" onClick={onSaveCurrent}>
          <FileClock size={16} />
          Save current segment
        </button>
      </div>
      <div className="log-stats">
        <div className="panel">
          <span>Recorded flights</span>
          <strong>{logs.length.toString().padStart(2, '0')}</strong>
        </div>
        <div className="panel">
          <span>Total recorded time</span>
          <strong>{formatTime(logs.reduce((s, l) => s + l.duration, 0))}</strong>
        </div>
        <div className="panel">
          <span>Telemetry samples</span>
          <strong>{logs.reduce((s, l) => s + l.samples.length, 0).toLocaleString()}</strong>
        </div>
      </div>
      {logs.length === 0 ? (
        <section className="panel empty-state">
          <div className="big-icon">
            <FileClock size={28} />
          </div>
          <h2>Your flight history starts here.</h2>
          <p>
            Arm, take off, and land to save your first flight automatically.
            <br />
            The latest 15 flights stay in this browser. Export flights you want to keep.
          </p>
        </section>
      ) : (
        <div className="log-grid">
          {logs.map((log) => (
            <article className="panel log-card" key={log.id}>
              <div className="panel-heading">
                <span className="badge">{log.source.toUpperCase()}</span>
                <small>{new Date(log.date).toLocaleString()}</small>
              </div>
              <h3>{log.name}</h3>
              <div className="log-values">
                <span>
                  <b>{formatTime(log.duration)}</b>Recorded time
                </span>
                <span>
                  <b>{Math.max(...log.samples.map((p) => p.altitude), 0).toFixed(1)} m</b>Peak
                  altitude
                </span>
                <span>
                  <b>{log.samples.length}</b>Samples
                </span>
              </div>
              <Sparkline values={log.samples.map((p) => p.altitude)} height={70} />
              <div className="button-row">
                <button className="button primary small" onClick={() => onReplay(log)}>
                  <Play size={14} />
                  Replay
                </button>
                <button
                  className="button secondary small"
                  onClick={() =>
                    download(
                      `aerolink-flight-${log.id.slice(0, 8)}.csv`,
                      'seconds,latitude,longitude,relative_altitude_m,ground_speed_mps,battery_percent\n' +
                        log.samples
                          .map((p) =>
                            [
                              p.time.toFixed(2),
                              p.lat,
                              p.lon,
                              p.altitude.toFixed(2),
                              p.speed.toFixed(2),
                              p.battery ?? '',
                            ].join(','),
                          )
                          .join('\n'),
                      'text/csv',
                    )
                  }
                >
                  <Download size={14} />
                  CSV
                </button>
                <button
                  aria-label="Delete flight log"
                  className="icon-button danger-text"
                  onClick={() => onDelete(log.id)}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
      <p className="footnote">
        Recordings contain up to 7,200 samples per flight (about two hours). Reloading the page
        resets simulation; completed flight logs remain saved.
      </p>
    </>
  );
}
