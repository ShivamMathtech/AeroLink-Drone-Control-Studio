# Deploy the standalone demo to Vercel

The frontend is a static Vite application. Simulation, mission editing, local storage, route replay and exports run in the browser without a backend.

1. Extract the ZIP. The repository root must be the folder containing `package.json`, `package-lock.json`, `index.html` and `vercel.json`.
2. Create a GitHub repository, for example `aerolink-drone-control-studio`, and upload the source. Do not upload `node_modules`, `.venv`, `.env` or `backend/data`.
3. In Vercel, import the repository and use:

| Setting               | Value                                       |
| --------------------- | ------------------------------------------- |
| Framework             | Vite                                        |
| Root directory        | The directory with `package.json`           |
| Install command       | `npm ci`                                    |
| Build command         | `npm run build`                             |
| Output directory      | `dist`                                      |
| Node.js               | 22.x (22.12+) or a compatible newer version |
| Environment variables | None required                               |

4. Deploy. Open the deployment, then exercise Preflight → Arm → Take off.

`vercel.json` includes a single-page-app fallback so direct URLs and refreshes resolve to the frontend entry point. The source has no external map, font, camera, billing or API-key requirement.

## Gateway boundary

This deployment hosts the **simulation/demo UI**. The Python gateway is a persistent local process that owns UDP/TCP/serial hardware, receives heartbeats and emits telemetry. It is not part of this static deployment. Use the local UI on port 4173 or 5173 for hardware work. A hosted HTTPS page may also encounter mixed-content/private-network restrictions when contacting a loopback HTTP gateway; remote hardware access is not configured by this project.

## Common failures

- **Missing package.json:** Vercel points to the ZIP's outer parent instead of the actual project folder.
- **Unsupported Node version:** select Node 22 or newer compatible with the pinned Vite version.
- **Dependency/platform errors after Windows upload:** exclude `node_modules`; deploy the source and cross-platform lockfile. Let `npm ci` install the platform-specific optional packages.
- **Blank UI when opening a downloaded HTML file:** serve `dist` with `scripts/serve.py`; module assets need an HTTP origin.
- **Missing local missions/logs:** data is browser-origin specific. A preview deployment and production URL have separate storage. Export/import missions and export flight CSVs before changing origins.

The configuration follows the official [Vite-on-Vercel documentation](https://vercel.com/docs/frameworks/frontend/vite) and [Vite build guidance](https://vite.dev/guide/). The ZIP is configured and production-build tested; no Vercel deployment was performed for this delivery.
