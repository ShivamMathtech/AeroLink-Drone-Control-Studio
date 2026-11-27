# Architecture and extension points

## Browser runtime

React and TypeScript render five main workspaces. There are no remote asset or API calls in simulation mode. An SVG scene plots real latitude/longitude offsets on an illustrative field; its pan/zoom transformations are reversed for waypoint placement.

`src/lib/simulator.ts` implements a deterministic kinematic flight model with explicit states: STANDBY, ARMED, TAKEOFF, HOLD, MISSION, RTL and LAND. It is independent of React and can be tested without a browser. Telemetry sampling and recording are managed in `useController.ts`.

The simulator uses constant-speed horizontal travel, capped vertical motion, an approximate battery drain and GPS/link failure scenarios. It does not model aerodynamics, wind, sensor noise, motor dynamics, collisions or terrain. Browser background timer throttling may slow simulated time; the model bounds elapsed time per tick.

A mission has version, name, home, cruise speed, and latitude/longitude/altitude/hold waypoints. `mission.ts` validates imports and geographic bounds. Flight logs are sampled approximately once per wall-clock second; replay is sample-based. Playback advances about three samples per second and the slider shows recorded simulated/flight time. At 10× simulation, consecutive recordings are farther apart in simulated time.

## MAVLink runtime

The local FastAPI process authenticates requests, uses exact-origin CORS and binds to 127.0.0.1. `gateway.py` has one receive thread, one send lock, one transaction lock, and a condition-backed message queue. Command handlers never call a competing `recv_match` parser.

A valid multicopter heartbeat selects a target. Source system/component and ACK destination are checked. REST operations are serialized; the UI receives snapshots at 5 Hz over an authenticated WebSocket. The token is sent in its first frame, not in a URL. Heartbeat and position age are tracked separately.

Hardware commands never mutate the displayed physical flight state. COMMAND_ACK acknowledges a request; mode changes are additionally checked against received heartbeat mode. Real flight telemetry drives the UI. Command failures, denials and timeouts are returned to the caller and recorded in the event audit.

Mission upload uses a count/request/item/ack exchange, supports both INT and legacy requests, retries bounded waits and cancels on timeout. The server stores the last accepted plan in memory for UI matching. It does not download or reconcile missions written by another GCS.

## Persistent data

| Data                      | Location                                        | Retention                                         |
| ------------------------- | ----------------------------------------------- | ------------------------------------------------- |
| Mission                   | Browser localStorage `aerolink.mission`         | Last saved plan                                   |
| Settings                  | Browser localStorage `aerolink.settings`        | Until cleared                                     |
| Flight logs               | Browser localStorage `aerolink.logs`            | Latest 15 flights, 7,200 samples each             |
| Active flight samples     | Browser memory                                  | Until landed, saved, disconnected, or page closed |
| Gateway access token      | `backend/data/gateway-token.txt` or environment | Until replaced/deleted                            |
| Command/events audit      | `backend/data/audit.sqlite3`                    | Latest 10,000 events                              |
| Uploaded mission metadata | Gateway memory                                  | Current gateway connection                        |

Saving may fail if browser quota is full; a warning requests export. Browser recording is not a black-box flight recorder: tab shutdown loses unsaved samples. The gateway event audit is not a raw MAVLink `.tlog`.

## Extending hardware support

Keep transport decoding, command encoding and UI intent separate. For new vehicle classes or vendor SDKs, implement explicit adapters and their own protocol/firmware integration tests. Do not reuse multicopter flight-mode mappings for fixed-wing, rover or proprietary DJI devices. Continuous joystick control needs a dedicated timing/watchdog design; the simulator's discrete WASD nudges are deliberately not forwarded to MAVLink.

## Dependencies

The frontend lockfile is committed and uses platform-specific optional packages through standard npm resolution. Python direct dependencies are pinned in `backend/requirements.txt`; `requirements-dev.txt` adds test tooling. `requirements-tested.txt` records the exact resolved versions used for release validation, with uvloop restricted to non-Windows platforms.
