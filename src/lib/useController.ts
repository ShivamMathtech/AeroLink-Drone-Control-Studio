import { useCallback, useEffect, useRef, useState } from 'react';
import { Simulator } from './simulator';
import { Gateway } from './gateway';
import { read, save } from './storage';
import { uid } from './mission';
import {
  DEFAULT_SETTINGS,
  type Command,
  type Event,
  type FlightLog,
  type Mission,
  type Sample,
  type Settings,
  type Telemetry,
} from './types';
export type LiveInfo = {
  target: number;
  component: number;
  commandsEnabled: boolean;
  missionUploaded: boolean;
  uploadedMission: Mission | null;
  endpoint: string;
  error: string;
  planningRadius: number;
};
export function validateSettings(v: unknown): Settings {
  const s = v as Settings;
  if (
    !s ||
    !s.home ||
    ![
      s.home.lat,
      s.home.lon,
      s.geofence,
      s.maxAltitude,
      s.takeoffAltitude,
      s.rtlAltitude,
      s.speed,
    ].every(Number.isFinite) ||
    Math.abs(s.home.lat) > 85 ||
    Math.abs(s.home.lon) > 180 ||
    s.geofence < 50 ||
    s.geofence > 1500 ||
    s.maxAltitude < 10 ||
    s.maxAltitude > 120 ||
    s.takeoffAltitude < 5 ||
    s.takeoffAltitude > s.maxAltitude ||
    s.rtlAltitude < 5 ||
    s.rtlAltitude > s.maxAltitude ||
    s.speed < 1 ||
    s.speed > 15
  )
    throw new Error('Invalid flight settings: check the coordinate and altitude limits.');
  return structuredClone(s);
}
export function useController() {
  const [settings, setSettings] = useState(() =>
    read('aerolink.settings', DEFAULT_SETTINGS, validateSettings),
  );
  const sim = useRef<Simulator>(new Simulator(settings));
  const [source, setSource] = useState<'simulator' | 'mavlink'>('simulator');
  const sourceRef = useRef(source);
  const [t, setT] = useState<Telemetry>({ ...sim.current.telemetry });
  const [events, setEvents] = useState<Event[]>([
    {
      id: uid(),
      time: new Date().toISOString(),
      level: 'info',
      text: 'AeroLink ready. Complete preflight to begin a simulated flight.',
    },
  ]);
  const [logs, setLogs] = useState<FlightLog[]>(() =>
    read('aerolink.logs', [], (v) => {
      if (!Array.isArray(v)) return [];
      return v
        .filter(
          (l) =>
            l &&
            typeof l.id === 'string' &&
            Array.isArray(l.samples) &&
            l.samples.every((p: Sample) =>
              [p.time, p.lat, p.lon, p.altitude, p.speed].every(Number.isFinite),
            ),
        )
        .slice(0, 15);
    }),
  );
  const [history, setHistory] = useState<Sample[]>([]);
  const record = useRef<FlightLog | null>(null),
    lastSample = useRef(0),
    lastReceived = useRef(0),
    sampleSource = useRef(source);
  const [info, setInfo] = useState<LiveInfo>({
    target: 0,
    component: 0,
    commandsEnabled: false,
    missionUploaded: false,
    uploadedMission: null,
    endpoint: '',
    error: '',
    planningRadius: 600,
  });
  const gateway = useRef<Gateway | null>(null),
    socket = useRef<WebSocket | null>(null);
  const [busy, setBusy] = useState(false);
  const addEvent = useCallback(
    (text: string, level: Event['level'] = 'info') =>
      setEvents((es) =>
        [{ id: uid(), time: new Date().toISOString(), level, text }, ...es].slice(0, 160),
      ),
    [],
  );
  const storeLog = useCallback(
    (log: FlightLog) => {
      setLogs((ls) => {
        const next = [log, ...ls].slice(0, 15);
        if (!save('aerolink.logs', next))
          addEvent('Browser storage is full. Export this flight before refreshing.', 'warning');
        return next;
      });
    },
    [addEvent],
  );
  const closeRecord = useCallback(() => {
    if (record.current && record.current.samples.length) {
      storeLog(record.current);
    }
    record.current = null;
  }, [storeLog]);
  useEffect(() => {
    sim.current.onEvent = addEvent;
    let previous = performance.now();
    const id = setInterval(() => {
      const now = performance.now();
      const dt = (now - previous) / 1000;
      previous = now;
      if (sourceRef.current === 'simulator') {
        sim.current.tick(dt);
        setT({ ...sim.current.telemetry });
      } else if (lastReceived.current && now - lastReceived.current > 3000) {
        setT((old) => ({
          ...old,
          connected: false,
          linkAge: Math.max(old.linkAge, (now - lastReceived.current) / 1000),
        }));
      }
    }, 200);
    return () => {
      clearInterval(id);
      socket.current?.close();
    };
  }, [addEvent]);
  useEffect(() => {
    sourceRef.current = source;
  }, [source]);
  useEffect(() => {
    if (sampleSource.current !== source) {
      closeRecord();
      setHistory([]);
      sampleSource.current = source;
      lastSample.current = 0;
    }
    if (t.armed && t.connected && !record.current)
      record.current = {
        id: uid(),
        name: `${source === 'simulator' ? 'Simulator' : 'MAVLink'} flight`,
        date: new Date().toISOString(),
        source,
        duration: 0,
        samples: [],
      };
    if (
      t.lat !== null &&
      t.lon !== null &&
      t.altitude !== null &&
      t.speed !== null &&
      t.connected &&
      t.positionAge <= 3 &&
      performance.now() - lastSample.current >= 950
    ) {
      lastSample.current = performance.now();
      const p: Sample = {
        time: t.flightTime,
        lat: t.lat,
        lon: t.lon,
        altitude: t.altitude,
        speed: t.speed,
        battery: t.battery,
      };
      setHistory((h) => [...h, p].slice(-600));
      if (record.current) {
        record.current.samples.push(p);
        record.current.samples = record.current.samples.slice(-7200);
        record.current.duration = t.flightTime;
      }
    }
    if (!t.armed && record.current) closeRecord();
  }, [t, source, closeRecord]);
  useEffect(() => {
    const unload = (e: BeforeUnloadEvent) => {
      if (record.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', unload);
    return () => window.removeEventListener('beforeunload', unload);
  }, []);
  const ingest = useCallback((data: { telemetry: Telemetry; events: Event[]; info: LiveInfo }) => {
    lastReceived.current = performance.now();
    setT(data.telemetry);
    setInfo(data.info);
    if (data.events?.length) setEvents(data.events);
  }, []);
  async function connect(
    base: string,
    token: string,
    endpoint: string,
    baud: number,
    control: boolean,
  ) {
    if (sim.current.telemetry.armed)
      throw new Error('Land the simulator before changing connection.');
    setBusy(true);
    try {
      const g = new Gateway(base, token);
      const current = await g.request('/api/state');
      if (current.info.target && current.info.endpoint !== endpoint)
        throw new Error(
          'Gateway is already connected to a different endpoint. Use that endpoint to attach, then disconnect deliberately if needed.',
        );
      if (current.info.target && control && !current.info.commandsEnabled)
        throw new Error(
          'Existing gateway connection is telemetry-only. Attach without command enablement, disconnect, then reconnect with commands enabled.',
        );
      const result = current.info.target
        ? current
        : await g.request('/api/connect', { endpoint, baud, control });
      if (!control) result.info.commandsEnabled = false;
      gateway.current = g;
      sourceRef.current = 'mavlink';
      setSource('mavlink');
      ingest(result);
      socket.current?.close();
      const ws = new WebSocket(g.base.replace(/^http/, 'ws') + '/ws');
      socket.current = ws;
      ws.onopen = () => ws.send(JSON.stringify({ token }));
      ws.onmessage = (e) => {
        try {
          const data = JSON.parse(e.data);
          if (!control) data.info.commandsEnabled = false;
          ingest(data);
        } catch {
          addEvent('Invalid telemetry received from gateway.', 'error');
        }
      };
      ws.onclose = () => {
        if (sourceRef.current === 'mavlink') {
          setT((old) => ({ ...old, connected: false }));
          addEvent(
            'Telemetry stream closed. Controls are unavailable until the link is restored.',
            'error',
          );
        }
      };
      ws.onerror = () =>
        addEvent(
          'Telemetry stream failed. Verify gateway URL, token and allowed origins.',
          'error',
        );
    } finally {
      setBusy(false);
    }
  }
  async function disconnect() {
    if (!gateway.current) return;
    setBusy(true);
    try {
      await gateway.current.request('/api/disconnect', {});
      socket.current?.close();
      closeRecord();
      setT((old) => ({ ...old, connected: false, mode: 'DISCONNECTED' }));
      setInfo((old) => ({ ...old, target: 0, commandsEnabled: false, missionUploaded: false }));
      gateway.current = null;
    } finally {
      setBusy(false);
    }
  }
  function useSimulator() {
    if (source === 'mavlink' && info.target)
      throw new Error('Disconnect the MAVLink gateway first.');
    closeRecord();
    sourceRef.current = 'simulator';
    setSource('simulator');
    setT({ ...sim.current.telemetry });
    setEvents([]);
    addEvent('Browser simulation selected.', 'info');
  }
  async function command(cmd: Command, mission: Mission, preflight: boolean) {
    setBusy(true);
    try {
      if (source === 'simulator') {
        sim.current.command(cmd, mission, preflight);
        setT({ ...sim.current.telemetry });
      } else {
        if (!gateway.current) throw new Error('Connect a MAVLink gateway first.');
        await gateway.current.request('/api/command', {
          command: cmd,
          target: info.target,
          preflight,
          altitude: settings.takeoffAltitude,
        });
      }
    } finally {
      setBusy(false);
    }
  }
  async function upload(mission: Mission) {
    if (!gateway.current) throw new Error('Connect the gateway first.');
    setBusy(true);
    try {
      await gateway.current.request('/api/mission', { mission, target: info.target });
      const r = await gateway.current.request('/api/state');
      ingest(r);
    } finally {
      setBusy(false);
    }
  }
  function updateSettings(next: Settings) {
    if (t.armed) throw new Error('Land and disarm before changing settings.');
    validateSettings(next);
    setSettings(next);
    sim.current.settings = structuredClone(next);
    sim.current.reset();
    if (source === 'simulator') setT({ ...sim.current.telemetry });
    if (!save('aerolink.settings', next)) addEvent('Settings could not be persisted.', 'warning');
  }
  function reset() {
    sim.current.reset();
    setT({ ...sim.current.telemetry });
    setHistory([]);
    addEvent('Simulator reset. Battery recharged.', 'success');
  }
  return {
    t,
    source,
    settings,
    info,
    events,
    logs,
    history,
    busy,
    sim,
    connect,
    disconnect,
    useSimulator,
    command,
    upload,
    updateSettings,
    reset,
    addEvent,
    closeRecord,
    deleteLog: (id: string) =>
      setLogs((ls) => {
        const next = ls.filter((l) => l.id !== id);
        save('aerolink.logs', next);
        return next;
      }),
  };
}
