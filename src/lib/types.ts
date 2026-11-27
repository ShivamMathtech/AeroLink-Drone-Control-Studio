export type Point = { lat: number; lon: number };
export type Waypoint = Point & { id: string; altitude: number; hold: number };
export type Mission = {
  version: 1;
  name: string;
  home: Point;
  speed: number;
  waypoints: Waypoint[];
};
export type Settings = {
  home: Point;
  geofence: number;
  maxAltitude: number;
  takeoffAltitude: number;
  rtlAltitude: number;
  speed: number;
};
export type Telemetry = {
  lat: number | null;
  lon: number | null;
  altitude: number | null;
  absoluteAltitude: number | null;
  speed: number | null;
  verticalSpeed: number | null;
  heading: number | null;
  roll: number | null;
  pitch: number | null;
  battery: number | null;
  voltage: number | null;
  satellites: number | null;
  fix: number | null;
  armed: boolean;
  landed: boolean | null;
  mode: string;
  autopilot: string;
  home: Point | null;
  linkAge: number;
  positionAge: number;
  flightTime: number;
  missionIndex: number;
  connected: boolean;
};
export type Command = 'arm' | 'disarm' | 'takeoff' | 'hold' | 'rtl' | 'land' | 'mission';
export type Event = {
  id: string;
  time: string;
  level: 'info' | 'success' | 'warning' | 'error';
  text: string;
};
export type Sample = {
  time: number;
  lat: number;
  lon: number;
  altitude: number;
  speed: number;
  battery: number | null;
};
export type FlightLog = {
  id: string;
  name: string;
  date: string;
  source: string;
  duration: number;
  samples: Sample[];
};
export const DEFAULT_SETTINGS: Settings = {
  home: { lat: 30.3165, lon: 78.0322 },
  geofence: 600,
  maxAltitude: 120,
  takeoffAltitude: 30,
  rtlAltitude: 40,
  speed: 10,
};
