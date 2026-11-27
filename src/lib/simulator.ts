import {
  DEFAULT_SETTINGS,
  type Command,
  type Mission,
  type Settings,
  type Telemetry,
} from './types';
import { distance, local, offset, validateMission } from './mission';
export class Simulator {
  settings: Settings;
  telemetry: Telemetry;
  mission: Mission | null = null;
  index = 0;
  dwell = 0;
  lastMission = false;
  rate = 1;
  fault = 'none';
  onEvent: (text: string, level?: 'info' | 'success' | 'warning' | 'error') => void = () => {};
  constructor(settings = DEFAULT_SETTINGS) {
    this.settings = structuredClone(settings);
    this.telemetry = this.initial();
  }
  initial(): Telemetry {
    return {
      ...this.settings.home,
      altitude: 0,
      absoluteAltitude: 650,
      speed: 0,
      verticalSpeed: 0,
      heading: 45,
      roll: 0,
      pitch: 0,
      battery: 96,
      voltage: 16.6,
      satellites: 18,
      fix: 3,
      armed: false,
      landed: true,
      mode: 'STANDBY',
      autopilot: 'AeroLink simulator',
      home: { ...this.settings.home },
      linkAge: 0,
      positionAge: 0,
      flightTime: 0,
      missionIndex: 0,
      connected: true,
    };
  }
  reset() {
    if (this.telemetry.armed) throw new Error('Land and disarm before resetting.');
    this.telemetry = this.initial();
    this.mission = null;
    this.index = 0;
    this.fault = 'none';
    this.lastMission = false;
  }
  command(cmd: Command, mission?: Mission, checked = false) {
    const t = this.telemetry;
    if (cmd === 'arm') {
      if (t.armed) throw new Error('Already armed.');
      if (!checked) throw new Error('Complete the preflight checklist.');
      if ((t.battery ?? 0) < 25 || t.fix !== 3) throw new Error('Battery or GPS is not ready.');
      t.armed = true;
      t.mode = 'ARMED';
      t.flightTime = 0;
      this.index = 0;
      this.dwell = 0;
      this.lastMission = false;
    } else if (cmd === 'disarm') {
      if (!t.landed) throw new Error('Disarming is only available on the ground.');
      t.armed = false;
      t.mode = 'STANDBY';
    } else {
      if (!t.armed) throw new Error('Arm the vehicle first.');
      if (cmd === 'takeoff') {
        if (!t.landed) throw new Error('Vehicle is already airborne.');
        if (t.fix !== 3) throw new Error('A GPS fix is required.');
        t.mode = 'TAKEOFF';
        t.landed = false;
      }
      if (cmd === 'hold') {
        if (t.landed) throw new Error('Take off first.');
        t.mode = 'HOLD';
      }
      if (cmd === 'land') {
        t.mode = 'LAND';
      }
      if (cmd === 'rtl') {
        if (t.landed) throw new Error('Vehicle is already on the ground.');
        if (t.fix !== 3) throw new Error('Restore GPS or land at the current position.');
        t.mode = 'RTL';
      }
      if (cmd === 'mission') {
        if (t.landed || (t.altitude ?? 0) < 5)
          throw new Error('Take off to at least 5 m before starting a mission.');
        if (t.fix !== 3) throw new Error('Restore GPS before starting a mission.');
        if ((t.battery ?? 0) < 25) throw new Error('Battery too low for a new mission.');
        this.mission = validateMission(mission, this.settings);
        if (!this.lastMission || this.index >= this.mission.waypoints.length) this.index = 0;
        this.lastMission = true;
        t.mode = 'MISSION';
      }
    }
    this.onEvent(
      `${cmd === 'mission' ? 'Mission started / resumed' : cmd.charAt(0).toUpperCase() + cmd.slice(1) + ' command accepted'}.`,
      'success',
    );
  }
  inject(fault: string) {
    this.fault = fault;
    const t = this.telemetry;
    if (fault === 'battery') t.battery = 19;
    if (fault === 'gps') {
      t.fix = 1;
      t.satellites = 3;
      if (!t.landed) t.mode = 'HOLD';
    } else {
      t.fix = 3;
      t.satellites = 18;
    }
    if (fault === 'link' && !t.landed) t.mode = 'RTL';
    t.linkAge = fault === 'link' ? 8 : 0;
    this.onEvent(
      fault === 'none' ? 'Simulated faults cleared.' : `Simulated ${fault} fault injected.`,
      'warning',
    );
  }
  nudge(east: number, north: number, up = 0) {
    const t = this.telemetry;
    if (!t.armed || t.landed || t.mode !== 'HOLD' || t.fix !== 3)
      throw new Error('Manual steps require HOLD mode and a GPS fix.');
    const p = offset({ lat: t.lat!, lon: t.lon! }, east, north);
    if (distance(this.settings.home, p) > this.settings.geofence)
      throw new Error('Planning radius reached.');
    t.lat = p.lat;
    t.lon = p.lon;
    t.altitude = Math.min(this.settings.maxAltitude, Math.max(5, t.altitude! + up));
  }
  tick(dt: number) {
    dt = Math.min(Math.max(dt, 0), 0.5) * this.rate;
    const t = this.telemetry;
    if (!t.armed) return;
    t.flightTime += dt;
    t.battery = Math.max(0, t.battery! - dt * (t.landed ? 0.005 : 0.035));
    t.voltage = 13.2 + (t.battery! / 100) * 3.6;
    if (!t.landed && t.battery! < 20 && !['RTL', 'LAND'].includes(t.mode)) {
      t.mode = t.fix === 3 ? 'RTL' : 'LAND';
      this.onEvent('Battery reserve reached. Failsafe activated.', 'warning');
    }
    if (!t.landed && t.battery! < 7 && t.mode !== 'LAND') {
      t.mode = 'LAND';
      this.onEvent('Critical battery. Landing at current location.', 'error');
    }
    const before = t.altitude!;
    t.speed = 0;
    t.pitch = 0;
    t.roll = 0;
    const climb = (z: number) => {
      t.altitude =
        t.altitude! + Math.sign(z - t.altitude!) * Math.min(Math.abs(z - t.altitude!), 3 * dt);
    };
    const move = (target: { lat: number; lon: number }, speed: number) => {
      const d = distance({ lat: t.lat!, lon: t.lon! }, target);
      if (d < 1) return true;
      const v = local(target, { lat: t.lat!, lon: t.lon! });
      const f = Math.min(1, (speed * dt) / Math.hypot(v.x, v.y));
      const p = offset({ lat: t.lat!, lon: t.lon! }, v.x * f, v.y * f);
      t.lat = p.lat;
      t.lon = p.lon;
      t.heading = ((Math.atan2(v.x, v.y) * 180) / Math.PI + 360) % 360;
      t.speed = speed;
      t.pitch = -4;
      return d <= speed * dt + 1;
    };
    if (t.mode === 'TAKEOFF') {
      climb(this.settings.takeoffAltitude);
      if (Math.abs(t.altitude! - this.settings.takeoffAltitude) < 0.1) {
        t.mode = 'HOLD';
        this.onEvent('Takeoff altitude reached. Holding position.', 'success');
      }
    }
    if (t.mode === 'MISSION' && this.mission) {
      const wp = this.mission.waypoints[this.index];
      if (wp) {
        climb(wp.altitude);
        const at = move(wp, this.mission.speed);
        if (at && Math.abs(t.altitude! - wp.altitude) < 0.5) {
          this.dwell += dt;
          if (this.dwell >= wp.hold) {
            this.index++;
            this.dwell = 0;
            this.onEvent(`Waypoint ${this.index} reached.`, 'success');
          }
        }
        t.missionIndex = this.index;
      } else {
        t.mode = 'RTL';
        this.onEvent('Survey complete. Returning home.', 'success');
      }
    }
    if (t.mode === 'RTL') {
      const z = Math.min(
        this.settings.maxAltitude,
        Math.max(this.settings.rtlAltitude, t.altitude!),
      );
      climb(z);
      if (t.altitude! >= z - 0.5 && move(this.settings.home, this.settings.speed)) t.mode = 'LAND';
    }
    if (t.mode === 'LAND') {
      climb(0);
      if (t.altitude! <= 0.05) {
        t.altitude = 0;
        t.landed = true;
        t.armed = false;
        t.mode = 'STANDBY';
        this.onEvent('Landing complete. Vehicle disarmed.', 'success');
      }
    }
    t.verticalSpeed = dt ? (t.altitude! - before) / dt : 0;
    t.absoluteAltitude = 650 + t.altitude!;
  }
}
