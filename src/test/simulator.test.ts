import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulator } from '../lib/simulator';
import { defaultMission, distance, offset, surveyMission, validateMission } from '../lib/mission';
import { DEFAULT_SETTINGS } from '../lib/types';
const step = (sim: Simulator, seconds: number) => {
  for (let i = 0; i < seconds * 5; i++) sim.tick(0.2);
};
function airborne() {
  const sim = new Simulator();
  sim.command('arm', undefined, true);
  sim.command('takeoff');
  step(sim, 11);
  return sim;
}
test('arming requires checklist and a healthy GPS/battery', () => {
  const s = new Simulator();
  assert.throws(() => s.command('arm'), /checklist/);
  s.inject('gps');
  assert.throws(() => s.command('arm', undefined, true), /GPS/);
  s.inject('none');
  s.inject('battery');
  assert.throws(() => s.command('arm', undefined, true), /Battery/);
});
test('cannot take off without arming', () => {
  assert.throws(() => new Simulator().command('takeoff'), /Arm/);
});
test('takeoff reaches configured altitude and transitions to hold', () => {
  const s = airborne();
  assert.equal(s.telemetry.altitude, 30);
  assert.equal(s.telemetry.mode, 'HOLD');
  assert.equal(s.telemetry.landed, false);
});
test('airborne disarm and reset are rejected', () => {
  const s = airborne();
  assert.throws(() => s.command('disarm'), /ground/);
  assert.throws(() => s.reset(), /disarm/);
});
test('complete waypoint mission returns home and lands', () => {
  const s = airborne();
  const mission = defaultMission();
  s.command('mission', mission);
  step(s, 300);
  assert.equal(s.telemetry.armed, false);
  assert.equal(s.telemetry.altitude, 0);
  assert.equal(s.index, 5);
  assert.ok(distance({ lat: s.telemetry.lat!, lon: s.telemetry.lon! }, s.settings.home) < 2);
});
test('hold pauses route and resume preserves waypoint index', () => {
  const s = airborne();
  s.command('mission', defaultMission());
  step(s, 45);
  const index = s.index;
  s.command('hold');
  const pos = { lat: s.telemetry.lat!, lon: s.telemetry.lon! };
  step(s, 3);
  assert.equal(s.telemetry.lat, pos.lat);
  s.command('mission', defaultMission());
  assert.equal(s.index, index);
});
test('manual steps are constrained to hold and planning radius', () => {
  const s = airborne();
  s.nudge(5, 0);
  assert.ok(distance({ lat: s.telemetry.lat!, lon: s.telemetry.lon! }, s.settings.home) > 4);
  assert.throws(() => s.nudge(1000, 0), /radius/);
  s.command('rtl');
  assert.throws(() => s.nudge(1, 0), /HOLD/);
});
test('low battery triggers return and critical battery triggers landing', () => {
  const s = airborne();
  s.nudge(250, 0);
  s.inject('battery');
  step(s, 1);
  assert.equal(s.telemetry.mode, 'RTL');
  s.telemetry.battery = 6;
  step(s, 1);
  assert.equal(s.telemetry.mode, 'LAND');
});
test('GPS loss holds and blocks route execution', () => {
  const s = airborne();
  s.inject('gps');
  assert.equal(s.telemetry.mode, 'HOLD');
  assert.throws(() => s.command('mission', defaultMission()), /GPS/);
  s.inject('none');
  s.command('mission', defaultMission());
  assert.equal(s.telemetry.mode, 'MISSION');
});
test('landing finalizes disarmed state; reset restores battery', () => {
  const s = airborne();
  s.command('land');
  step(s, 12);
  assert.equal(s.telemetry.armed, false);
  s.reset();
  assert.equal(s.telemetry.battery, 96);
  assert.equal(s.telemetry.flightTime, 0);
});
test('mission validator rejects nonfinite coordinates, duplicate IDs and bounds', () => {
  const m = defaultMission();
  m.waypoints[0].lat = NaN;
  assert.throws(() => validateMission(m), /coordinates/);
  const n = defaultMission();
  n.waypoints[1].id = n.waypoints[0].id;
  assert.throws(() => validateMission(n), /IDs/);
  const p = defaultMission();
  p.waypoints[0].altitude = 121;
  assert.throws(() => validateMission(p), /altitude/);
});
test('mission validator enforces home and circular radius', () => {
  const m = defaultMission();
  m.waypoints[0] = { ...m.waypoints[0], ...offset(m.home, 900, 0) };
  assert.throws(() => validateMission(m, DEFAULT_SETTINGS), /radius/);
  const n = defaultMission();
  n.home = offset(n.home, 20, 0);
  assert.throws(() => validateMission(n, DEFAULT_SETTINGS), /home/);
});
test('survey generator creates valid alternating parallel lanes', () => {
  const m = surveyMission(DEFAULT_SETTINGS.home);
  assert.equal(m.waypoints.length, 10);
  assert.equal(validateMission(m, DEFAULT_SETTINGS).waypoints.length, 10);
  assert.ok(m.waypoints[0].lon < m.waypoints[1].lon);
  assert.ok(m.waypoints[2].lon > m.waypoints[3].lon);
});
test('time multiplier does not change state-transition correctness', () => {
  const s = new Simulator();
  s.rate = 10;
  s.command('arm', undefined, true);
  s.command('takeoff');
  step(s, 2);
  assert.equal(s.telemetry.mode, 'HOLD');
  assert.equal(s.telemetry.altitude, 30);
});
