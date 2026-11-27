# Start AeroLink

**1. Extract this entire ZIP into a normal folder.** Do not run files inside the ZIP viewer.

**2. To try the working simulator:** install Python 3 if needed, then double-click **start-demo.bat** on Windows. It opens http://127.0.0.1:4173 and uses the included compiled UI. No npm install or backend is needed for this path.

**3. To edit/develop:** install Node.js 22.12+; run **start-dev.bat**, or `npm ci` then `npm run dev` in the project folder.

**4. To connect PX4/ArduPilot:** install Python 3.11/3.12; run **start-gateway.bat**. Keep its terminal open, copy its token, and open **Connection** in the UI. Telemetry is read-only by default. See **docs/HARDWARE.md** for command enablement, UDP/TCP/serial and SITL setup.

**5. To publish a Vercel demo:** use this folder as your repository root. Build command `npm run build`; output `dist`; framework Vite. No backend needed. See **docs/VERCEL.md**.

Your first simulated flight: **Preflight → complete checklist → Arm → Take off → Start / resume mission**. Use the 10× time scale for a faster demonstration. Land to save a flight log.

All source code, tests, and setup guides are included. See **README.md** for the feature list and limitations. This release's MAVLink handling was tested against a protocol fixture, not actual flight hardware or autopilot SITL firmware.
