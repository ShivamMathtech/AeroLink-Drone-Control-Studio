# PX4 / ArduPilot connection guide

The local gateway implements MAVLink telemetry, discrete flight commands and waypoint mission uploads for multicopters. The delivered release has automated protocol tests, **not completed firmware SITL or physical-flight validation**. Use this guide to perform those integration checks on your selected firmware and vehicle.

## Supported connection paths

| UI endpoint                      | Purpose                                                                       |
| -------------------------------- | ----------------------------------------------------------------------------- |
| `udpin:127.0.0.1:14550`          | Listen for SITL/MAVProxy MAVLink on this machine                              |
| `tcp:127.0.0.1:5760`             | Local ArduPilot SITL TCP, when the port is not occupied by another client     |
| `udpout:192.168.1.20:14550`      | Send the gateway heartbeat to a known vehicle/router private-network endpoint |
| `COM3`                           | Windows USB/serial; select the actual COM port and baud                       |
| `/dev/ttyACM0` or `/dev/ttyUSB0` | Linux USB/serial                                                              |
| `/dev/cu.usbmodem...`            | macOS serial device matching the allowed device format                        |

UDP input binds to loopback. For radio/network forwarding, use MAVProxy or another MAVLink router to forward received telemetry to `127.0.0.1:14550`. Do not expose the Python HTTP server publicly. Only one reader should own a physical serial device; only one listener should own each UDP endpoint.

## Start the UI and gateway

1. Serve the UI locally with `start-demo.bat` (port 4173) or `npm run dev` (port 5173).
2. Start `start-gateway.bat` or `python3 scripts/start_gateway.py` using Python 3.11/3.12.
3. Copy the **Gateway token** printed in that terminal. It is also in `backend/data/gateway-token.txt`.
4. Open **Connection**. Gateway URL: `http://127.0.0.1:8765`. Paste the token, select endpoint/baud, and connect.
5. Wait for the vehicle identity, GPS, home, battery, altitude and landed-state telemetry. Missing values appear as `—`; they are not replaced by simulated readings.

Telemetry-only mode is the default. For command testing, restart with `--control` and opt in using the UI's command checkbox. Equivalently set `ENABLE_FLIGHT_COMMANDS=1` in the environment or a root `.env` copied from `.env.example`.

## ArduPilot SITL

Follow the official [SITL installation guide](https://ardupilot.org/dev/docs/setting-up-sitl-on-linux.html) for Linux or WSL2. From an installed ArduPilot tree, a standard Copter launch is:

```sh
Tools/autotest/sim_vehicle.py -v ArduCopter --console --map
```

MAVProxy normally forwards ground-station telemetry to port 14550. If you need an explicit extra route, use this command **inside the MAVProxy console**:

```text
output add 127.0.0.1:14550
```

Connect AeroLink using `udpin:127.0.0.1:14550`. Do not have QGroundControl or another listener occupy that same port. Use separate forwarded output ports if you need another viewer. See the official [Using SITL guide](https://ardupilot.org/dev/docs/using-sitl-for-ardupilot-testing.html).

For WSL2, keep SITL and the gateway in the same WSL environment to simplify loopback routing. The Windows browser may access the forwarded gateway port, subject to the WSL networking configuration. If the UI uses another origin, add that exact origin to `ALLOWED_ORIGINS`, restart the gateway, and keep the connection local.

## PX4 SITL

Install PX4 and its Gazebo prerequisites following the official [Gazebo simulation guide](https://docs.px4.io/main/en/sim_gazebo_gz/). From the PX4-Autopilot source directory:

```sh
make px4_sitl gz_x500
```

PX4's standard ground-station telemetry destination is UDP **14550**. Connect AeroLink at `udpin:127.0.0.1:14550` on the same machine. This is the ground-station path; do not substitute an offboard API port without configuring the associated MAVLink stream. See the [PX4 simulation networking documentation](https://docs.px4.io/main/en/simulation/).

## Mission and command workflow

1. Connect in read-only mode first and compare position, altitude, GPS, battery and landed state with your firmware's reference GCS.
2. Reconnect with command enablement for the test session. One operator controls one vehicle.
3. Open Mission planner. A plan created in Dehradun will differ from a firmware simulator's default home. Choose **Rebase to current home** or generate a new survey grid around the reported home; review every point.
4. Save the plan, then **Upload to autopilot** while disarmed. Wait for the accepted mission acknowledgement. No `MISSION_CLEAR_ALL` is sent first; a failed upload is not presented as successful.
5. Complete Preflight, then arm. ArduPilot is put into GUIDED before arm/takeoff and receives current relative altitude plus the requested climb. PX4 receives absolute altitude plus the climb. Both reject a takeoff target above the 120 m relative ceiling.
6. Take off. Wait for telemetry to confirm airborne and at least 5 m above home, then **Start / resume**. PX4 uses MISSION; ArduPilot uses AUTO. Uploaded missions contain takeoff, speed, waypoints and RTL. ArduPilot also receives its reserved sequence-zero home item.
7. HOLD selects LOITER. RTL and LAND request the autopilot's own flight modes. An accepted ACK means the vehicle accepted the request, not that the manoeuvre finished.
8. Watch telemetry through landing. Do not disconnect to stop a vehicle: closing the connection sends no landing or disarm command.

Starting a mission uses the last mission this gateway successfully uploaded. Editing the UI route disables Start until that route is uploaded again. Do not modify the vehicle mission concurrently from another GCS. Mission download and opaque-ID reconciliation with another writer are outside this release.

## Implemented command guards

- First valid PX4/ArduPilot multicopter heartbeat selects the system/component. Only that source updates the gateway state.
- Requests specify the selected system ID. A stale heartbeat (>3 s), changed identity or disabled connection prevents commands.
- Arming/navigation require a fresh position and GPS fix; arming also requires fresh landed and battery telemetry, checklist confirmation, and battery ≥25%.
- Disarm has no force option. It requires a fresh on-ground state, no pending takeoff, fresh near-home altitude (within ±1 m), and near-zero vertical speed. If landing at a different elevation, use the vehicle's independent controller/GCS after verifying ground state.
- Uploads require disarmed state, a known home, at most 100 user waypoints, a 5–120 m relative altitude and a gateway planning radius (default 600 m).
- Commands are serialized with bounded ACK waits. Mission uploads handle integer and legacy requests, retries, rejection and timeout. A timed-out command has unknown outcome: inspect telemetry before retrying.
- Closing the browser or dropping the telemetry stream never silently changes to simulation. Controls lock on stale/disconnected state.

These checks complement the autopilot's own configuration. They do **not** install or verify a vehicle geofence, flight-area permission, terrain clearance, battery failsafe, GCS/RC-loss response or return altitude. Those must be configured and verified in QGroundControl/Mission Planner for the firmware and vehicle.

## Physical bench and flight validation

Use the vehicle manufacturer's bench procedure with propellers removed for initial connection/arming checks. Compare the gateway values with the reference GCS, test command rejection, stale link behavior, GPS/home handling, and mission rejection in SITL before powered-flight testing. Keep an independent pilot controller and configured firmware failsafes available. This application has not been flight certified.

## Troubleshooting

| Symptom                                   | Check                                                                                                                                                              |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| No heartbeat within 12 seconds            | Endpoint direction, port forwarding, USB cable/driver, baud and competing port owner                                                                               |
| 401 / invalid token                       | Token from the currently running gateway, not a frontend environment variable                                                                                      |
| Origin is not allowed                     | Exact scheme/hostname/port in `ALLOWED_ORIGINS`; use local 4173 or 5173 by default                                                                                 |
| Commands disabled                         | Start gateway with `--control`, then enable commands for the connection                                                                                            |
| Missing battery / landed / home telemetry | Message stream configuration, SYS_STATUS, EXTENDED_SYS_STATE and HOME_POSITION availability                                                                        |
| Mission home mismatch                     | Wait for HOME_POSITION, rebase around the reported home, then review coordinates                                                                                   |
| DISARM rejected while landed              | Fresh landed state, ≤1 m relative altitude, low vertical speed, and completed takeoff/landing observation                                                          |
| ACK denied                                | Read the event log and autopilot STATUSTEXT; resolve firmware pre-arm/mode requirements                                                                            |
| UI shows link stale                       | Inspect autopilot behavior with the independent controller; restore the link and explicitly reconnect                                                              |
| Reconnect after browser reload            | Reload keeps the gateway running. Reconnect using the same endpoint/token to attach to that link; a different endpoint is rejected until you explicitly disconnect |

Protocol references: [MAVLink command service](https://mavlink.io/en/services/command.html), [mission service](https://mavlink.io/en/services/mission.html), [ArduPilot Guided commands](https://ardupilot.org/dev/docs/copter-commands-in-guided-mode.html), [PX4 mode-changing commands](https://docs.px4.io/main/en/mavlink/standard_modes).
