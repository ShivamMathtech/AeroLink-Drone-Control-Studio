import { useState } from 'react';
import { ArrowRight, Cable, CircleCheck, Cpu, Radio, ShieldCheck, Unplug } from 'lucide-react';
import type { LiveInfo } from '../lib/useController';
import type { Telemetry } from '../lib/types';
export function ConnectionPage({
  source,
  t,
  info,
  busy,
  onConnect,
  onDisconnect,
  onSimulator,
}: {
  source: string;
  t: Telemetry;
  info: LiveInfo;
  busy: boolean;
  onConnect: (
    base: string,
    token: string,
    endpoint: string,
    baud: number,
    control: boolean,
  ) => void;
  onDisconnect: () => void;
  onSimulator: () => void;
}) {
  const [base, setBase] = useState('http://127.0.0.1:8765'),
    [token, setToken] = useState(''),
    [endpoint, setEndpoint] = useState('udpin:127.0.0.1:14550'),
    [baud, setBaud] = useState(57600),
    [control, setControl] = useState(false);
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">VEHICLE CONNECTION</span>
          <h1>
            One workspace. Two ways to fly<span>.</span>
          </h1>
          <p>Practice in the browser or connect a PX4 / ArduPilot multicopter.</p>
        </div>
        <span className={`badge ${t.connected ? 'green' : 'amber'}`}>
          {source === 'simulator'
            ? 'SIMULATOR ACTIVE'
            : t.connected
              ? 'MAVLINK CONNECTED'
              : 'MAVLINK DISCONNECTED'}
        </span>
      </div>
      <div className="connection-cards">
        <section className={`panel connection-option ${source === 'simulator' ? 'chosen' : ''}`}>
          <div className="big-icon">
            <Cpu size={26} />
          </div>
          <span className="eyebrow">NO HARDWARE REQUIRED</span>
          <h2>Flight simulator</h2>
          <p>
            A self-contained training environment with a flight model, survey missions, telemetry
            and simulated failures.
          </p>
          <div className="feature-line">
            <CircleCheck size={16} />
            Works without a backend
          </div>
          <div className="feature-line">
            <CircleCheck size={16} />
            No commands sent to physical hardware
          </div>
          <div className="feature-line">
            <CircleCheck size={16} />
            Runs as a static Vercel deployment
          </div>
          <button
            className="button primary"
            disabled={source === 'simulator' || busy || info.target !== 0}
            onClick={onSimulator}
          >
            {source === 'simulator' ? 'Simulator selected' : 'Use simulator'}
            <ArrowRight size={16} />
          </button>
        </section>
        <section className="panel connection-option">
          <div className="big-icon blue">
            <Cable size={26} />
          </div>
          <span className="eyebrow">LOCAL MAVLINK GATEWAY</span>
          <h2>PX4 / ArduPilot</h2>
          <p>
            Connect to SITL, a telemetry radio, or USB through the included Python gateway. Use the
            locally served UI for hardware.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onConnect(base, token, endpoint, baud, control);
            }}
          >
            <div className="form-grid">
              <label className="full">
                Gateway URL
                <input
                  aria-label="Gateway URL"
                  value={base}
                  onChange={(e) => setBase(e.target.value)}
                  required
                  placeholder="http://127.0.0.1:8765"
                />
              </label>
              <label className="full">
                Gateway access token
                <input
                  aria-label="Gateway access token"
                  type="password"
                  autoComplete="off"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  required
                  placeholder="Paste token from gateway terminal"
                />
              </label>
              <label className="full">
                MAVLink endpoint
                <input
                  aria-label="MAVLink endpoint"
                  value={endpoint}
                  onChange={(e) => setEndpoint(e.target.value)}
                  required
                />
              </label>
              <label>
                Serial baud
                <select
                  aria-label="Serial baud"
                  value={baud}
                  onChange={(e) => setBaud(Number(e.target.value))}
                >
                  {[57600, 115200, 230400, 460800, 921600].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Quick preset
                <select
                  aria-label="Connection preset"
                  defaultValue="udp"
                  onChange={(e) =>
                    setEndpoint(
                      e.target.value === 'udp'
                        ? 'udpin:127.0.0.1:14550'
                        : e.target.value === 'tcp'
                          ? 'tcp:127.0.0.1:5760'
                          : e.target.value === 'windows'
                            ? 'COM3'
                            : '/dev/ttyACM0',
                    )
                  }
                >
                  <option value="udp">SITL · UDP</option>
                  <option value="tcp">ArduPilot · TCP</option>
                  <option value="windows">Windows · USB</option>
                  <option value="linux">Linux · USB</option>
                </select>
              </label>
            </div>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={control}
                onChange={(e) => setControl(e.target.checked)}
              />
              <span>
                Enable flight commands for this connection
                <small>Also requires ENABLE_FLIGHT_COMMANDS=1 on the gateway.</small>
              </span>
            </label>
            <div className="button-row">
              <button
                type="submit"
                className="button primary"
                disabled={busy || info.target !== 0 || t.armed}
              >
                <Radio size={16} />
                {busy ? 'Connecting / working…' : 'Connect autopilot'}
              </button>
              <button
                type="button"
                className="button secondary"
                disabled={busy || !info.target}
                onClick={onDisconnect}
              >
                <Unplug size={16} />
                Disconnect
              </button>
            </div>
          </form>
        </section>
      </div>
      <div className="panel connection-status">
        <ShieldCheck size={22} />
        <div>
          <h3>
            {source === 'mavlink'
              ? `${t.autopilot} · system ${info.target || '—'} / component ${info.component || '—'}`
              : 'Getting started with the gateway'}
          </h3>
          <p>
            {source === 'mavlink'
              ? `Commands ${info.commandsEnabled ? 'enabled' : 'disabled'} · ${info.endpoint} · heartbeat age ${t.linkAge.toFixed(1)} s`
              : 'Start start-gateway.bat on Windows, or run python -m backend.app. Paste the token printed in that terminal. Full SITL instructions are in docs/HARDWARE.md.'}
          </p>
          <p className="muted">
            Real vehicle commands require operator confirmation. Firmware arming checks and
            failsafes remain active. The app does not configure the autopilot’s geofence.
          </p>
        </div>
      </div>
    </>
  );
}
