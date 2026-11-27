# Release validation — 26 November 2026

The deliverable includes the complete source, production UI build and reproducible automated tests.

| Check                                                                                       | Result    |
| ------------------------------------------------------------------------------------------- | --------- |
| Frontend dependency install from lockfile                                                   | Passed    |
| TypeScript type checking and Vite production build                                          | Passed    |
| Simulator and mission-domain tests                                                          | 14 passed |
| FastAPI/auth/schema/MAVLink protocol tests                                                  | 20 passed |
| Browser workflows (desktop, mobile, simulator, persistence, import/export, gateway failure) | 5 passed  |
| Browser → Python gateway → MAVLink protocol fixture integration                             | 1 passed  |
| Extracted prebuilt demo and SPA fallback                                                    | Passed    |

## Test coverage

Simulator tests exercise arming conditions, takeoff, hover, waypoint completion, pause/resume, return/landing, airborne-disarm rejection, fault injection, manual boundary enforcement, mission coordinate/altitude validation, survey generation and accelerated simulation.

Gateway tests exchange real MAVLink-encoded bytes over local UDP with a purpose-built protocol fixture. They cover PX4 and ArduPilot mode encodings, takeoff altitude conversion, target identity, heartbeat staleness, telemetry-only guards, acknowledgement denial and retry, mission item ordering, speed/takeoff/RTL insertion, integer and legacy mission transfer, geographic constraints, authentication, CORS, schema rejection and WebSocket authentication.

Browser tests exercise the production build in Chromium. They complete a simulated flight, record/replay/export it, persist/import/edit missions, check five workspaces at a 390 px mobile width, detect a failed gateway, and exercise the full local MAVLink UI command flow including attachment after reload.

## How to run

```sh
npm ci
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

The optional gateway browser test is skipped by the default browser command. After installing gateway test requirements:

```sh
# macOS / Linux
.venv/bin/python -m pip install -r backend/requirements-dev.txt
.venv/bin/python -m pytest backend/tests -q
AEROLINK_GATEWAY_E2E=1 npm run test:e2e
```

```powershell
# Windows PowerShell
.venv\Scripts\python.exe -m pip install -r backend/requirements-dev.txt
.venv\Scripts\python.exe -m pytest backend/tests -q
$env:AEROLINK_GATEWAY_E2E="1"
npm run test:e2e
```

Optional `CHROMIUM_PATH` selects an existing Chromium binary. Optional `E2E_PYTHON` selects an alternate Python interpreter with the gateway dependencies. Tests use local ports 4173, 8766 and 14680; keep those available.

## Practical limits of the validation

- **No actual PX4 SITL firmware, ArduPilot SITL firmware or physical drone was run.** The protocol fixture is not a flight dynamics or firmware simulator.
- Windows batch launchers were reviewed for path handling; the automated checks ran on Linux, not a Windows machine.
- No Vercel project was deployed. The source passed the same configured static build and includes the routing configuration.
- Serial transport needs validation with the actual USB/telemetry device, driver and baud setting.
- MAVLink command acceptance differs by firmware configuration. Run the firmware-specific SITL procedure in HARDWARE.md before hardware use.

The test runtime produced a non-failing Starlette/AnyIO deprecation warning. Direct dependencies are pinned, and `backend/requirements-tested.txt` records the resolved Python test environment.
