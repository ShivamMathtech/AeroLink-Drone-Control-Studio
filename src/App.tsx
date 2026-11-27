import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  BatteryMedium,
  Bell,
  Check,
  CheckCheck,
  ChevronRight,
  CircleHelp,
  Clock3,
  Compass,
  Cpu,
  Download,
  FileClock,
  Flag,
  Home,
  LayoutDashboard,
  MapPinned,
  Navigation,
  Pause,
  Play,
  Power,
  Radio,
  RotateCcw,
  Route,
  Settings2,
  ShieldCheck,
  Signal,
  SlidersHorizontal,
  TriangleAlert,
  Unplug,
  X,
} from 'lucide-react';
import { MapView } from './components/MapView';
import { Attitude, Health, Metrics, Sparkline, val } from './components/Instruments';
import { Modal } from './components/Modal';
import { MissionEditor } from './components/MissionEditor';
import { ConnectionPage } from './components/ConnectionPage';
import { LogsPage } from './components/LogsPage';
import { SettingsPage } from './components/SettingsPage';
import { useController } from './lib/useController';
import {
  defaultMission,
  distance,
  download,
  formatTime,
  routeDistance,
  validateMission,
  missionSignature,
} from './lib/mission';
import { read, save } from './lib/storage';
import type { Command, FlightLog, Mission } from './lib/types';
const NAV = [
  { id: 'overview', name: 'Flight overview', icon: LayoutDashboard },
  { id: 'missions', name: 'Mission planner', icon: MapPinned },
  { id: 'logs', name: 'Flight logs', icon: FileClock },
  { id: 'connection', name: 'Connection', icon: Radio },
  { id: 'settings', name: 'Settings', icon: Settings2 },
] as const;
type Page = (typeof NAV)[number]['id'];
const CHECKS = [
  'Flight area reviewed and clear',
  'Vehicle, propellers and battery inspected',
  'GPS position and home point verified',
  'Return route and battery reserve reviewed',
  'Pilot controls and failsafes verified',
];
const LABELS: Record<Command, string> = {
  arm: 'Arm vehicle',
  disarm: 'Disarm vehicle',
  takeoff: 'Take off',
  hold: 'Hold position',
  rtl: 'Return to home',
  land: 'Land vehicle',
  mission: 'Start / resume mission',
};
export default function App() {
  const c = useController();
  const { t, source, settings, info, busy } = c;
  const [page, setPage] = useState<Page>('overview'),
    [mission, setMission] = useState<Mission>(() =>
      read('aerolink.mission', defaultMission(), (v) => validateMission(v)),
    ),
    [checks, setChecks] = useState(CHECKS.map(() => false));
  const [preflight, setPreflight] = useState(false),
    [help, setHelp] = useState(false),
    [pending, setPending] = useState<Command | 'upload' | 'disconnect' | null>(null),
    [confirmLive, setConfirmLive] = useState(false),
    [toast, setToast] = useState<{ text: string; error: boolean } | null>(null),
    [rate, setRate] = useState(1),
    [replay, setReplay] = useState<FlightLog | null>(null),
    [replayIndex, setReplayIndex] = useState(0),
    [playing, setPlaying] = useState(false),
    [deleteId, setDeleteId] = useState<string | null>(null);
  const preflightReady = checks.every(Boolean),
    home = t.home ?? settings.home;
  const message = useCallback(
    (text: string, level: 'info' | 'success' | 'warning' | 'error' = 'info') => {
      c.addEvent(text, level);
      setToast({ text, error: level === 'error' });
    },
    [c.addEvent],
  );
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 7000);
    return () => clearTimeout(id);
  }, [toast]);
  useEffect(() => {
    setChecks(CHECKS.map(() => false));
    setPending(null);
  }, [source]);
  useEffect(() => {
    if (!playing || !replay) return;
    const id = setInterval(
      () =>
        setReplayIndex((i) => {
          if (i >= replay.samples.length - 1) {
            setPlaying(false);
            return i;
          }
          return i + 1;
        }),
      300,
    );
    return () => clearInterval(id);
  }, [playing, replay]);
  async function run(fn: () => void | Promise<void>) {
    try {
      await fn();
    } catch (e) {
      message((e as Error).message, 'error');
    }
  }
  function request(cmd: Command) {
    if (cmd === 'arm' && !preflightReady) {
      setPreflight(true);
      return;
    }
    if (cmd === 'mission') {
      try {
        validateMission(mission, { ...settings, home });
      } catch (e) {
        message((e as Error).message, 'error');
        return;
      }
    }
    setConfirmLive(false);
    setPending(cmd);
  }
  async function execute() {
    const action = pending;
    if (!action) return;
    await run(async () => {
      if (action === 'upload') {
        validateMission(mission, { ...settings, home });
        await c.upload(mission);
        message('Mission accepted by the autopilot.', 'success');
      } else if (action === 'disconnect') {
        await c.disconnect();
        message('Disconnected. No flight command was sent.', 'info');
      } else {
        await c.command(action, mission, preflightReady);
        if (action === 'disarm') setChecks(CHECKS.map(() => false));
      }
      setPending(null);
    });
  }
  const nudge = useCallback(
    (x: number, y: number, z = 0) => {
      try {
        c.sim.current.nudge(x, y, z);
      } catch (e) {
        message((e as Error).message, 'error');
      }
    },
    [c.sim, message],
  );
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (
        source !== 'simulator' ||
        page !== 'overview' ||
        pending ||
        preflight ||
        help ||
        replay ||
        (e.target as HTMLElement)?.closest('input,textarea,select,button')
      )
        return;
      const k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'q', 'e', ' '].includes(k)) {
        e.preventDefault();
        if (k === ' ') void run(() => c.command('hold', mission, preflightReady));
        else if (t.mode === 'HOLD') {
          const moves: Record<string, number[]> = {
            w: [0, 5],
            s: [0, -5],
            a: [-5, 0],
            d: [5, 0],
            q: [0, 0, -2],
            e: [0, 0, 2],
          };
          nudge(moves[k][0], moves[k][1], moves[k][2] ?? 0);
        }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  });
  const saveMission = () =>
    run(() => {
      validateMission(mission, { ...settings, home });
      if (!save('aerolink.mission', mission))
        throw new Error('Browser storage is unavailable. Export the mission to save it.');
      message('Mission saved in this browser.', 'success');
    });
  const commandsAvailable = source === 'simulator' || (t.connected && info.commandsEnabled);
  const sample = replay?.samples[replayIndex];
  const replayTelemetry = sample
    ? { ...t, ...sample, armed: false, mode: 'REPLAY', heading: 0 }
    : t;
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a
          className="brand"
          href="#"
          onClick={(e) => {
            e.preventDefault();
            setPage('overview');
          }}
        >
          <div className="brand-icon">
            <Navigation size={24} fill="currentColor" />
          </div>
          <span>
            Aero<span className="brand-light">Link</span>
            <small>CONTROL STUDIO</small>
          </span>
        </a>
        <div className="workspace-chip">
          <span className="workspace-avatar">S</span>
          <div>
            Shivam’s workspace<small>Ground control station</small>
          </div>
          <ChevronRight size={14} />
        </div>
        <span className="nav-caption">WORKSPACE</span>
        <nav>
          {NAV.map(({ id, name, icon: Icon }) => (
            <button
              key={id}
              aria-label={name}
              className={page === id ? 'active' : ''}
              onClick={() => setPage(id)}
            >
              <Icon size={18} />
              <span>{name}</span>
              {id === 'connection' && <i className={t.connected ? 'nav-dot' : ''} />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="simulation-card">
            <Cpu size={19} />
            <strong>{source === 'simulator' ? 'Simulation mode' : 'MAVLink mode'}</strong>
            <p>
              {source === 'simulator'
                ? 'Your next flight starts here. Explore. Plan. Practice.'
                : 'Connected through your local telemetry gateway.'}
            </p>
            <button onClick={() => setPage('connection')}>
              {source === 'simulator' ? 'Connect a vehicle' : 'Manage connection'}
              <ArrowUpRight size={14} />
            </button>
          </div>
          <button className="help-button" onClick={() => setHelp(true)}>
            <CircleHelp size={18} />
            <span>Help & shortcuts</span>
            <span className="key">?</span>
          </button>
          <div className="profile">
            <span className="avatar">SS</span>
            <div>
              Shivam Singh<small>Mission operator</small>
            </div>
            <span className="status-dot" />
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            Workspace <ChevronRight size={13} />
            <b>{NAV.find((n) => n.id === page)?.name}</b>
          </div>
          <div className="topbar-right">
            <span className={`badge ${source === 'simulator' ? 'green' : 'blue'}`}>
              <span className="live-dot" />
              {source === 'simulator' ? 'SIMULATOR' : 'MAVLINK'}
            </span>
            <span className="topbar-clock">
              <Clock3 size={14} />
              {new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} LOCAL
            </span>
            <button
              className="icon-button"
              aria-label="View event log"
              onClick={() => {
                setPage('overview');
                setTimeout(
                  () =>
                    document
                      .getElementById('event-log')
                      ?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
                  50,
                );
              }}
            >
              <Bell size={19} />
            </button>
            <div className="avatar small">SS</div>
          </div>
        </header>
        <main>
          {source === 'mavlink' && !t.connected && (
            <div className="notice danger">
              <TriangleAlert size={17} />
              MAVLink telemetry unavailable. Displayed values may be stale. Reconnect through
              Connection; simulation is not substituted.
            </div>
          )}
          {source === 'mavlink' && t.connected && t.positionAge > 3 && (
            <div className="notice warning">
              <TriangleAlert size={17} />
              Position telemetry is stale. Map and altitude values may be outdated; navigation
              commands require fresh position data.
            </div>
          )}
          {page === 'overview' && (
            <>
              <div className="page-heading">
                <div>
                  <span className="eyebrow">YOUR AIRSPACE, AT A GLANCE</span>
                  <h1>
                    Flight overview<span>.</span>
                  </h1>
                  <p>Stay connected. Fly with confidence.</p>
                </div>
                <div className="button-row">
                  <button className="button secondary" onClick={() => setPreflight(true)}>
                    <ShieldCheck size={16} />
                    Preflight <span className="pill">{checks.filter(Boolean).length}/5</span>
                  </button>
                  <button className="button primary" onClick={() => setPage('missions')}>
                    <Route size={16} />
                    Plan a mission
                    <ArrowUpRight size={15} />
                  </button>
                </div>
              </div>
              <section className="vehicle-bar panel">
                <div className="vehicle-icon">
                  <Navigation size={24} />
                </div>
                <div className="vehicle-info">
                  <strong>
                    {source === 'simulator' ? 'AeroLink Explorer' : t.autopilot}
                    <span className="muted">
                      {' '}
                      / {source === 'simulator' ? 'AL–01' : `SYS ${info.target || '—'}`}
                    </span>
                  </strong>
                  <span>
                    {source === 'simulator' ? 'Simulated quadcopter' : 'MAVLink multicopter'}
                    <i /> {t.armed ? 'Armed' : 'Disarmed'}
                  </span>
                </div>
                <div className="vehicle-badges">
                  <span className={`badge ${t.connected ? 'green' : 'amber'}`}>
                    <Signal size={13} />
                    {t.connected ? 'CONNECTED' : 'OFFLINE'}
                  </span>
                  <span className="badge">{t.mode}</span>
                </div>
                <div className="flight-timer">
                  <span>FLIGHT TIME</span>
                  <b>{formatTime(t.flightTime)}</b>
                </div>
                <button
                  className="icon-button"
                  aria-label="Configure connection"
                  onClick={() => setPage('connection')}
                >
                  <SlidersHorizontal size={18} />
                </button>
              </section>
              <Metrics t={t} history={c.history} />
              <div className="flight-layout">
                <section className="panel flight-map-panel">
                  <div className="panel-heading">
                    <h3>
                      <MapPinned size={16} />
                      Flight map <span className="dot-divider">/</span>
                      <small>{mission.name}</small>
                    </h3>
                    <button className="text-button" onClick={() => setPage('missions')}>
                      Edit route
                      <ArrowUpRight size={14} />
                    </button>
                  </div>
                  <MapView
                    home={home}
                    mission={mission}
                    telemetry={t}
                    radius={settings.geofence}
                    trail={c.history}
                  />
                  <Health t={t} />
                </section>
                <aside className="panel control-panel">
                  <div className="panel-heading">
                    <h3>Flight controls</h3>
                    <span className={`tiny-status ${t.armed ? 'amber-text' : ''}`}>
                      <span className="live-dot" />
                      {t.armed ? 'ARMED' : 'STANDBY'}
                    </span>
                  </div>
                  <Attitude t={t} />
                  <div className="attitude-stats">
                    <div>
                      <span>HEADING</span>
                      <b>
                        {val(t.heading, 0)}
                        <small> °</small>
                      </b>
                    </div>
                    <div>
                      <span>VERTICAL</span>
                      <b>
                        {val(t.verticalSpeed)}
                        <small> m/s</small>
                      </b>
                    </div>
                  </div>
                  <div className="control-buttons">
                    <button
                      className="button primary wide"
                      disabled={busy || !commandsAvailable || t.armed}
                      onClick={() => request('arm')}
                    >
                      <Power size={16} />
                      {t.armed ? 'Vehicle armed' : 'Arm vehicle'}
                    </button>
                    <button
                      className="button secondary"
                      disabled={busy || !commandsAvailable || !t.armed || t.landed === false}
                      onClick={() => request('takeoff')}
                    >
                      <ArrowUp size={16} />
                      Take off
                    </button>
                    <button
                      className="button secondary"
                      disabled={busy || !commandsAvailable || !t.armed || t.landed !== false}
                      onClick={() => request('hold')}
                    >
                      <Pause size={15} />
                      Hold
                    </button>
                    <button
                      className="button secondary"
                      disabled={busy || !commandsAvailable || !t.armed || t.landed !== false}
                      onClick={() => request('rtl')}
                    >
                      <Home size={16} />
                      Return home
                    </button>
                    <button
                      className="button secondary"
                      disabled={busy || !commandsAvailable || !t.armed}
                      onClick={() => request('land')}
                    >
                      <ArrowDownToLine size={16} />
                      Land
                    </button>
                  </div>
                  <button
                    className="text-button muted"
                    disabled={busy || !commandsAvailable || !t.armed || t.landed !== true}
                    onClick={() => request('disarm')}
                  >
                    Disarm on ground
                  </button>
                  <div className="control-note">
                    <ShieldCheck size={15} />
                    <span>
                      {source === 'simulator'
                        ? 'All controls operate the simulator.'
                        : info.commandsEnabled
                          ? 'Commands go to the connected autopilot.'
                          : 'Telemetry only. Commands are disabled.'}
                    </span>
                  </div>
                </aside>
              </div>
              <div className="lower-grid">
                <section className="panel mission-card">
                  <div className="panel-heading">
                    <h3>
                      <Route size={17} />
                      Mission progress
                    </h3>
                    <span className="badge">{t.mode === 'MISSION' ? 'IN PROGRESS' : 'READY'}</span>
                  </div>
                  <div className="mission-card-body">
                    <div className="mission-title">
                      <div className="mission-emblem">
                        <Flag size={22} />
                      </div>
                      <div>
                        <h3>{mission.name}</h3>
                        <p>
                          {mission.waypoints.length} waypoints <span>·</span>{' '}
                          {(routeDistance(mission) / 1000).toFixed(2)} km route
                        </p>
                      </div>
                    </div>
                    <div className="mission-progress-label">
                      <span>
                        {source === 'simulator'
                          ? `${Math.min(t.missionIndex, mission.waypoints.length)} of ${mission.waypoints.length} waypoints`
                          : `MAVLink sequence ${t.missionIndex}`}
                      </span>
                      <strong>
                        {source === 'simulator'
                          ? `${Math.round(Math.min(1, t.missionIndex / (mission.waypoints.length || 1)) * 100)}%`
                          : 'LIVE'}
                      </strong>
                    </div>
                    <div className="progress-track">
                      <i
                        style={{
                          width:
                            source === 'simulator'
                              ? `${Math.min(100, (t.missionIndex / (mission.waypoints.length || 1)) * 100)}%`
                              : '0%',
                        }}
                      />
                    </div>
                    <div className="button-row">
                      <button
                        className="button secondary small"
                        onClick={() => setPage('missions')}
                      >
                        Mission details
                        <ArrowUpRight size={14} />
                      </button>
                      <button
                        className="button primary small"
                        disabled={
                          busy ||
                          !commandsAvailable ||
                          !t.armed ||
                          t.landed !== false ||
                          (source === 'mavlink' &&
                            (!info.missionUploaded ||
                              missionSignature(info.uploadedMission) !== missionSignature(mission)))
                        }
                        onClick={() => request('mission')}
                      >
                        <Play size={14} />
                        Start / resume
                      </button>
                    </div>
                  </div>
                </section>
                <section id="event-log" className="panel events-panel">
                  <div className="panel-heading">
                    <h3>
                      <Activity size={16} />
                      Event log
                    </h3>
                    <button
                      className="text-button"
                      onClick={() =>
                        download('aerolink-events.json', JSON.stringify(c.events, null, 2))
                      }
                    >
                      <Download size={14} />
                      Export
                    </button>
                  </div>
                  <div className="event-list">
                    {c.events.length === 0 ? (
                      <p className="empty">Events will appear here as you fly.</p>
                    ) : (
                      c.events.slice(0, 12).map((e) => (
                        <div key={e.id} className="event-row">
                          <span className={`event-dot ${e.level}`} />
                          <time>{new Date(e.time).toLocaleTimeString('en-GB')}</time>
                          <span>{e.text}</span>
                        </div>
                      ))
                    )}
                  </div>
                </section>
              </div>
              {source === 'simulator' && (
                <section className="panel training-panel">
                  <div>
                    <span className="eyebrow">SIMULATION LAB</span>
                    <h3>Practice the unexpected.</h3>
                    <p>Manual steps work in HOLD mode. These controls only affect simulation.</p>
                  </div>
                  <div className="training-controls">
                    <label>
                      Time scale
                      <select
                        aria-label="Simulation speed"
                        value={rate}
                        onChange={(e) => {
                          const n = Number(e.target.value);
                          setRate(n);
                          c.sim.current.rate = n;
                        }}
                      >
                        <option value="1">1× real time</option>
                        <option value="4">4× training</option>
                        <option value="10">10× fast forward</option>
                      </select>
                    </label>
                    <label>
                      Failure scenario
                      <select
                        aria-label="Failure scenario"
                        value={c.sim.current.fault}
                        onChange={(e) => c.sim.current.inject(e.target.value)}
                      >
                        <option value="none">No failures</option>
                        <option value="battery">Low battery · return</option>
                        <option value="gps">GPS loss · hold</option>
                        <option value="link">Link loss · return</option>
                      </select>
                    </label>
                    <div className="manual-pad">
                      <button
                        title="North 5 m (W)"
                        aria-label="Move north"
                        disabled={t.mode !== 'HOLD'}
                        onClick={() => nudge(0, 5)}
                      >
                        <ArrowUp size={14} />
                      </button>
                      <div>
                        <button
                          aria-label="Move west"
                          disabled={t.mode !== 'HOLD'}
                          onClick={() => nudge(-5, 0)}
                        >
                          <ArrowLeft size={14} />
                        </button>
                        <button
                          aria-label="Move south"
                          disabled={t.mode !== 'HOLD'}
                          onClick={() => nudge(0, -5)}
                        >
                          <ArrowDown size={14} />
                        </button>
                        <button
                          aria-label="Move east"
                          disabled={t.mode !== 'HOLD'}
                          onClick={() => nudge(5, 0)}
                        >
                          <ArrowRight size={14} />
                        </button>
                      </div>
                    </div>
                    <button
                      className="button secondary small"
                      disabled={t.armed}
                      onClick={() =>
                        run(() => {
                          c.reset();
                          setChecks(CHECKS.map(() => false));
                        })
                      }
                    >
                      <RotateCcw size={14} />
                      Reset
                    </button>
                  </div>
                </section>
              )}
            </>
          )}
          {page === 'missions' && (
            <MissionEditor
              mission={mission}
              setMission={setMission}
              settings={settings}
              t={t}
              source={source}
              onMessage={message}
              onSave={() => void saveMission()}
              onUpload={() => {
                setConfirmLive(false);
                setPending('upload');
              }}
              busy={busy}
              canUpload={t.connected && info.commandsEnabled}
            />
          )}
          {page === 'connection' && (
            <ConnectionPage
              source={source}
              t={t}
              info={info}
              busy={busy}
              onConnect={(...args) => void run(() => c.connect(...args))}
              onDisconnect={() => {
                setConfirmLive(false);
                setPending('disconnect');
              }}
              onSimulator={() => run(c.useSimulator)}
            />
          )}
          {page === 'logs' && (
            <LogsPage
              logs={c.logs}
              armed={t.armed}
              onSaveCurrent={() => {
                c.closeRecord();
                message('Current flight segment saved. Recording continues.', 'success');
              }}
              onReplay={(l) => {
                setReplay(l);
                setReplayIndex(0);
                setPlaying(false);
              }}
              onDelete={setDeleteId}
            />
          )}
          {page === 'settings' && (
            <SettingsPage
              settings={settings}
              armed={t.armed}
              onSave={(s) =>
                run(() => {
                  c.updateSettings(s);
                  message('Settings applied. Simulator reset to the configured home.', 'success');
                })
              }
              onReset={() =>
                run(() => {
                  if (source !== 'simulator')
                    throw new Error('Select Simulator in Connection first.');
                  c.reset();
                  message('Simulator reset.', 'success');
                })
              }
            />
          )}
          <footer className="app-footer">
            <span>
              AeroLink Control Studio <span>v1.0</span>
            </span>
            <span>
              <span className="status-dot" />
              {source === 'simulator'
                ? 'Browser simulation · no hardware commands'
                : `MAVLink gateway · ${t.connected ? 'connected' : 'disconnected'}`}
              <span className="footer-separator">|</span>Built for exploration.
            </span>
          </footer>
        </main>
      </div>
      {toast && (
        <div
          className={`toast ${toast.error ? 'error' : ''}`}
          role={toast.error ? 'alert' : 'status'}
        >
          {toast.error ? <TriangleAlert size={18} /> : <Check size={18} />}
          <span>{toast.text}</span>
          <button aria-label="Dismiss notification" onClick={() => setToast(null)}>
            <X size={16} />
          </button>
        </div>
      )}
      {preflight && (
        <Modal title="Preflight checklist" onClose={() => setPreflight(false)}>
          <p className="modal-description">
            Review each item for the selected {source === 'simulator' ? 'simulated' : 'connected'}{' '}
            vehicle. The autopilot performs its own arming checks.
          </p>
          <div className="checklist">
            {CHECKS.map((label, i) => (
              <label key={label} className={`check-item ${checks[i] ? 'checked' : ''}`}>
                <input
                  type="checkbox"
                  checked={checks[i]}
                  onChange={(e) =>
                    setChecks((cs) => cs.map((v, n) => (n === i ? e.target.checked : v)))
                  }
                />
                <span>{label}</span>
                <ShieldCheck size={17} />
              </label>
            ))}
          </div>
          <div className="modal-actions">
            <span className="muted">{checks.filter(Boolean).length} of 5 complete</span>
            <button className="button primary" onClick={() => setPreflight(false)}>
              Save checklist
              <CheckCheck size={16} />
            </button>
          </div>
        </Modal>
      )}
      {pending && (
        <Modal
          title={
            pending === 'upload'
              ? 'Upload mission'
              : pending === 'disconnect'
                ? 'Disconnect MAVLink'
                : LABELS[pending]
          }
          onClose={() => {
            if (!busy) setPending(null);
          }}
        >
          <div className="command-summary">
            <span className={`badge ${source === 'simulator' ? 'green' : 'amber'}`}>
              {source === 'simulator'
                ? 'SIMULATED VEHICLE'
                : `${t.autopilot} · SYSTEM ${info.target}`}
            </span>
            <h3>
              {pending === 'upload'
                ? `${mission.name} · ${mission.waypoints.length} waypoints`
                : pending === 'disconnect'
                  ? 'Close the telemetry connection'
                  : LABELS[pending]}
            </h3>
            <p>
              {pending === 'upload'
                ? 'Replace the vehicle mission with this reviewed plan. The vehicle must be disarmed.'
                : pending === 'disconnect'
                  ? 'Disconnecting does not land or disarm the vehicle. Its configured link-loss behavior may activate.'
                  : pending === 'takeoff'
                    ? `Climb to ${settings.takeoffAltitude} m above the current takeoff point.`
                    : pending === 'mission'
                      ? 'Start or resume the current mission. The vehicle must already be airborne.'
                      : pending === 'rtl'
                        ? source === 'simulator'
                          ? `Return to home at a minimum ${settings.rtlAltitude} m, then land.`
                          : 'The autopilot uses its configured return path and return altitude.'
                        : pending === 'land'
                          ? 'Begin landing at the current position. Watch telemetry until landed.'
                          : pending === 'arm'
                            ? 'Enable the vehicle motors after preflight checks.'
                            : 'Send this command to the selected vehicle.'}
            </p>
          </div>
          {source === 'mavlink' && (
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={confirmLive}
                onChange={(e) => setConfirmLive(e.target.checked)}
              />
              <span>
                I have reviewed the target vehicle and am ready to{' '}
                {pending === 'disconnect'
                  ? 'disconnect'
                  : pending === 'upload'
                    ? 'replace its mission'
                    : 'send this command'}
                .
              </span>
            </label>
          )}
          <div className="modal-actions">
            <button className="button secondary" disabled={busy} onClick={() => setPending(null)}>
              Cancel
            </button>
            <button
              className={`button ${pending === 'land' ? 'amber-button' : 'primary'}`}
              disabled={busy || (source === 'mavlink' && !confirmLive)}
              onClick={() => void execute()}
            >
              {busy
                ? 'Waiting for acknowledgement…'
                : 'Confirm ' +
                  (pending === 'upload'
                    ? 'upload'
                    : pending === 'disconnect'
                      ? 'disconnect'
                      : pending === 'mission'
                        ? 'mission'
                        : pending)}
              <ArrowRight size={16} />
            </button>
          </div>
        </Modal>
      )}
      {help && (
        <Modal title="Welcome to AeroLink" onClose={() => setHelp(false)}>
          <div className="help-content">
            <p>
              Start with <b>Preflight</b>, complete all five items, and <b>Arm vehicle</b>. Take
              off, then start the mission. Return home or land to save a flight log.
            </p>
            <h3>Simulator shortcuts</h3>
            <div className="shortcut-grid">
              <span>
                <kbd>W A S D</kbd> Move 5 m in HOLD
              </span>
              <span>
                <kbd>Q / E</kbd> Descend / climb 2 m
              </span>
              <span>
                <kbd>Space</kbd> Hold position
              </span>
            </div>
            <h3>Mission planning</h3>
            <p>
              Turn on “Add on map” to place waypoints. Drag to pan and use the map toolbar to zoom.
              Select a waypoint to edit its position, altitude or hold time. Save in your browser or
              export a JSON backup.
            </p>
            <h3>Real autopilots</h3>
            <p>
              Start the Python gateway and use the Connection page. Start with PX4 or ArduPilot
              SITL. This release implements multicopter telemetry and discrete flight commands; RC
              override, offboard joystick control and video streaming are not included.
            </p>
            <p className="muted">
              Map terrain is illustrative, not a navigational chart. Hardware connections require
              the local gateway; Vercel hosts the standalone simulation.
            </p>
          </div>
        </Modal>
      )}
      {replay && sample && (
        <Modal
          title={`Flight replay · ${new Date(replay.date).toLocaleString()}`}
          onClose={() => {
            setReplay(null);
            setPlaying(false);
          }}
        >
          <div className="replay-map">
            <MapView
              home={{ lat: replay.samples[0].lat, lon: replay.samples[0].lon }}
              telemetry={replayTelemetry}
              mission={{
                version: 1,
                name: 'Replay',
                home: { lat: replay.samples[0].lat, lon: replay.samples[0].lon },
                speed: 8,
                waypoints: [],
              }}
              radius={600}
              trail={replay.samples.slice(0, replayIndex + 1)}
            />
          </div>
          <div className="replay-controls">
            <button
              className="button primary small"
              onClick={() => {
                if (replayIndex >= replay.samples.length - 1) setReplayIndex(0);
                setPlaying(!playing);
              }}
            >
              {playing ? <Pause size={16} /> : <Play size={16} />}
            </button>
            <input
              aria-label="Replay position"
              type="range"
              min="0"
              max={replay.samples.length - 1}
              value={replayIndex}
              onChange={(e) => setReplayIndex(Number(e.target.value))}
            />
            <span>{formatTime(sample.time)}</span>
          </div>
          <div className="replay-values">
            <span>
              Altitude <b>{sample.altitude.toFixed(1)} m</b>
            </span>
            <span>
              Speed <b>{sample.speed.toFixed(1)} m/s</b>
            </span>
            <span>
              Battery <b>{val(sample.battery, 0)}%</b>
            </span>
          </div>
        </Modal>
      )}
      {deleteId && (
        <Modal title="Delete flight log?" onClose={() => setDeleteId(null)}>
          <p className="modal-description">
            This removes the recording from this browser. Export a CSV first if you want to keep it.
          </p>
          <div className="modal-actions">
            <button className="button secondary" onClick={() => setDeleteId(null)}>
              Cancel
            </button>
            <button
              className="button danger"
              onClick={() => {
                c.deleteLog(deleteId);
                setDeleteId(null);
              }}
            >
              Delete recording
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
