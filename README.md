# AeroLink — Drone Control Studio

An advanced drone ground-control workspace built for **Shivam Singh**, with a self-contained browser simulator and a local **PX4 / ArduPilot MAVLink gateway**.

**Download, extract the entire ZIP, and open `START-HERE.md`.** The ZIP includes the complete React + TypeScript source, a prebuilt production UI, Python gateway, tests, Vercel configuration, and Windows/macOS/Linux launchers.

## Quick start

### Run the included demo without installing frontend packages

Windows: double-click **`start-demo.bat`**. Python 3 is required.

macOS / Linux:

```sh
python3 scripts/serve.py
```

Open **http://127.0.0.1:4173**. The browser simulator runs without a gateway or internet after the app is loaded. Do not open `dist/index.html` directly with `file://`.

### Develop the frontend

Install **Node.js 22.12+** (Node 22 LTS or newer) and run:

```sh
npm ci
npm run dev
```

Open **http://127.0.0.1:5173**. Windows also includes `start-dev.bat`.

### Start a local MAVLink gateway

Use **Python 3.11 or 3.12**. No CUDA/GPU is needed.

Windows:

```bat
start-gateway.bat
```

macOS / Linux:

```sh
python3 scripts/start_gateway.py
```

The launcher creates `.venv`, installs packages, and starts **http://127.0.0.1:8765**. Copy its displayed access token into the UI's **Connection** page. This starts in telemetry-only mode.

To intentionally enable flight commands:

```bat
start-gateway.bat --control
```

Or `python3 scripts/start_gateway.py --control` on macOS/Linux. Also check **Enable flight commands for this connection** in the UI. Start with SITL. Read [docs/HARDWARE.md](docs/HARDWARE.md) before using a physical vehicle.

## Implemented features

| Area              | What works                                                                                                  |
| ----------------- | ----------------------------------------------------------------------------------------------------------- |
| Flight overview   | Telemetry cards, attitude instrument, heading, flight timer, event log, source/connection status            |
| Simulator         | Arm, takeoff, hold, land, return home, waypoint missions, altitude changes, 1×/4×/10× time scale            |
| Training          | Manual position steps in HOLD; low battery, GPS loss and link-loss scenarios                                |
| Mission planner   | Click-to-add waypoints, pan/zoom, survey grid, reorder/delete, coordinate/altitude/hold editing             |
| Mission storage   | Browser persistence, versioned JSON import/export, validation, rebase to autopilot home                     |
| Flight history    | Automatic recording, latest 15 flights, route replay, CSV export, delete confirmation                       |
| MAVLink transport | Local UDP receive, private/local UDP output or TCP, USB/serial                                              |
| MAVLink telemetry | Selected autopilot heartbeat, position, attitude, GPS, battery, home, landed state, mission sequence        |
| Hardware commands | Arm/disarm, takeoff, hold/loiter, RTL, land, start/resume uploaded mission                                  |
| Protocol handling | Target identity, fresh telemetry checks, serialized operations, retries, command ACKs and mission ACKs      |
| Mission upload    | MISSION_COUNT → REQUEST_INT/REQUEST → ITEM_INT/ITEM → ACK; ArduPilot home item; takeoff/speed/waypoints/RTL |
| Deployment        | Vercel static demo; local gateway for autopilot connectivity                                                |

## First simulated flight

1. Open **Flight overview → Preflight** and complete the five items.
2. **Arm vehicle → Confirm arm**.
3. **Take off → Confirm takeoff**. Wait for HOLD at 30 m.
4. **Start / resume → Confirm mission**. Optionally select 10× in Simulation Lab.
5. Watch the route complete and the vehicle return and land, or use Hold / Return home / Land.
6. Open **Flight logs** to replay or download a CSV.

Manual keyboard steps work only in simulated HOLD on the overview page: **W/A/S/D** move 5 m; **Q/E** change altitude by 2 m; **Space** requests HOLD. Form fields, dialogs and hardware control do not use these shortcuts.

## Vercel

Upload the extracted project root to a Git repository and import it into Vercel. Framework **Vite**; build **`npm run build`**; output **`dist`**. No environment variables or backend are needed for the demo. [Full instructions](docs/VERCEL.md).

## Project structure

- `src/` — React UI, independent flight model, mission validation, gateway client.
- `backend/` — FastAPI, authenticated HTTP/WebSocket telemetry, pymavlink bridge and SQLite event audit.
- `dist/` — tested production build, ready to serve.
- `scripts/` — Python-only static server and gateway bootstrap.
- `src/test/`, `e2e/`, `backend/tests/` — simulation, browser and MAVLink protocol tests.
- `docs/` — hardware/SITL, deployment, architecture, API and validation notes.

## Verification

```sh
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Gateway tests (after creating `.venv`):

```sh
# Windows: use .venv\Scripts\python.exe instead
.venv/bin/python -m pip install -r backend/requirements-dev.txt
.venv/bin/python -m pytest backend/tests -q
```

See [docs/VALIDATION.md](docs/VALIDATION.md) for what was tested and what was not.

## Release boundaries

This is an implemented development ground-control application, not flight-certified software. The browser simulator is a simplified kinematic model. This release was tested with automated browser flows and a MAVLink protocol fixture; it has **not** been validated against actual PX4/ArduPilot SITL firmware or physical flight hardware.

Only PX4 / ArduPilot **multicopters** are supported by the gateway's command adapter. DJI proprietary protocols, fixed-wing/rover controls, RC override, streaming joystick/offboard setpoints, parameter tuning, video/RTSP, cloud fleet management, obstacle avoidance and hardware geofence programming are not implemented.

The map is an **illustrative local field**, not satellite imagery, terrain elevation or airspace data. Planning limits do not replace an autopilot geofence. Complete firmware-specific SITL and bench checks before physical use; keep the gateway local and the independent pilot controller available.

## Storage and secrets

Mission/settings/logs stay in this browser. Completed flights are capped at 15 and each recording at 7,200 samples. Export anything you need to retain. Active flight simulation resets on reload. The gateway retains up to 10,000 event records in `backend/data/audit.sqlite3`; token file and logs are excluded from the ZIP and Git.

Gateway token stays in UI component memory, is sent in Authorization headers or the first WebSocket frame, and is never embedded in the frontend build. Keep one controlling UI session per vehicle. The gateway is a local single-operator service, not a multi-user cloud service.

Original application code: MIT; see `LICENSE`. Dependency licenses remain with their owners; see `THIRD-PARTY-NOTICES.md`.
