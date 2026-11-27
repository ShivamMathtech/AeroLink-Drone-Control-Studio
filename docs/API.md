# Local gateway API

Base URL: `http://127.0.0.1:8765`. Interactive schema: `/docs` on the running gateway. Except `/api/health`, HTTP API endpoints require `Authorization: Bearer <gateway-token>`.

| Method | Path              | Request                                  | Response                                        |
| ------ | ----------------- | ---------------------------------------- | ----------------------------------------------- |
| GET    | `/api/health`     | None                                     | Service/version status                          |
| GET    | `/api/state`      | None                                     | `telemetry`, recent `events`, connection `info` |
| POST   | `/api/connect`    | `{endpoint, baud, control}`              | Initial state after a valid heartbeat           |
| POST   | `/api/disconnect` | `{}`                                     | `{disconnected: true}`                          |
| POST   | `/api/command`    | `{command, target, preflight, altitude}` | `{accepted: true, command}` after ACK           |
| POST   | `/api/mission`    | `{mission, target}`                      | `{accepted: true, items}` after mission ACK     |
| GET    | `/api/audit`      | None                                     | Latest 200 persisted events                     |
| WS     | `/ws`             | First message: `{token}`                 | State snapshot every 200 ms                     |

Allowed commands: `arm`, `disarm`, `takeoff`, `hold`, `rtl`, `land`, `mission`. Target is the system ID shown in `info.target`, not a guessed constant. `preflight` must be true to arm. `altitude` is a 5–120 m requested takeoff climb.

HTTP 401 means authentication failed; 403 means an untrusted browser origin; 409 means a rejected operation, invalid state, protocol timeout, connection problem or busy transaction; 422 means invalid request schema. A command timeout means its physical outcome is unknown, not necessarily that the command was never received.

WebSocket origins use the same exact allowlist. The first JSON frame must authenticate within five seconds. Invalid token closes with 4401; disallowed origin is rejected. The token is not accepted in the query string.

## Mission example

```json
{
  "version": 1,
  "name": "Short survey",
  "home": { "lat": 30.3165, "lon": 78.0322 },
  "speed": 8,
  "waypoints": [
    { "id": "wp-1", "lat": 30.317, "lon": 78.0322, "altitude": 30, "hold": 2 },
    { "id": "wp-2", "lat": 30.317, "lon": 78.033, "altitude": 35, "hold": 0 }
  ]
}
```

Coordinates must be valid, IDs unique, and all waypoint numeric values finite. Gateway upload additionally checks the real home, distance radius, fresh GPS/position, disarmed state and command enablement. User waypoints are expanded into firmware-specific mission items; the telemetry sequence is therefore a protocol index rather than a direct UI waypoint number.
