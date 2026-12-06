# Tripwire: Web API (React ⇄ Rust backend)

The contract between the **React frontend** (`web/frontend`) and the **Rust backend** (`web/backend`, not written yet).
The backend is the only thing that talks to NETPIE; the browser never sees NETPIE keys.
If you change a route, field or message, update this file first and tell the other side.

```
 React ──REST + WebSocket──► Rust backend ──MQTT 1883──► NETPIE ◄──► ESP32 ◄──UART──► STM32
```

The frontend already runs against a **mock** of this API (`web/frontend/src/api/mock.ts`), so this
file describes exactly what the mock does. Board-side topics and fields: [`protocol.md`](protocol.md).

---

## 1. What the backend does

| Job | Detail |
|---|---|
| Connect to NETPIE | MQTT 3.1.1 to `broker.netpie.io:1883` as device `tripwire-web` (keys in `.env`). Subscribe `@msg/tripwire/#`. |
| Keep the latest status | From `@msg/tripwire/status` and from every `res`. |
| Decide online/offline | **Offline** when no status for **15 s** (protocol.md §4). Push the change to browsers. |
| Keep event history | Store every `@msg/tripwire/event` with the time it arrived (SQLite). Also store `SILENCED` and `OFFLINE`/`ONLINE` changes it detects itself. |
| Keep light history | Keep the last 2 minutes of `ldr` values in memory for the chart. |
| Run commands | Publish to `@msg/tripwire/req` with a fresh `id`, wait up to **3 s** for the `res` with that `id`. |
| Login | One user from `.env` (`TRIPWIRE_USER`, `TRIPWIRE_PASSWORD`). Session in an HttpOnly cookie. |

All routes except `POST /api/login` need the session cookie and answer **401** without it.
JSON field names are `snake_case`. Times are ISO 8601 UTC strings (`"2026-12-06T15:41:07.120Z"`).

---

## 2. Types

### `Status`
```json
{
  "online": true,
  "updated_at": "2026-12-06T15:41:07.120Z",
  "state": "ALARM",
  "beam": 0, "door": 1, "laser": 1, "muted": 0, "ldr": 812,
  "silenced": 0,
  "cause": "DOOR",
  "cal": 1, "base": 40, "trip": 300, "clear": 200,
  "stream": 0, "log": 0
}
```
| Field | Meaning |
|---|---|
| `online` | `false` after 15 s without a status from the board. The other fields are then the **last known** values. |
| `updated_at` | When the backend last received status from the board. `null` before the first one. |
| `state`, `beam`, `door`, `laser`, `muted`, `ldr` | As in protocol.md §4. |
| `silenced` | 1 = buzzer silenced while in `ALARM`. **Needs the STM32 to send it** (open question). Until then the backend sets it to 1 after a successful `SILENCE` and back to 0 when `state` leaves `ALARM`. |
| `cause` | `"BEAM"`, `"DOOR"` or `null`. From the last `TRIP` event; `null` when `state` is not `ALARM` or the trip happened before the backend started. |
| `cal`, `base`, `trip`, `clear`, `stream`, `log` | From the last `GET_STATUS` reply (the backend sends one on start-up and after every `ONLINE`/`READY` event). |

### `Event`
```json
{ "id": 42, "at": "2026-12-06T15:41:07.120Z", "type": "TRIP", "cause": "DOOR" }
```
`type`: `READY`, `ONLINE`, `ARMED`, `DISARMED`, `TRIP`, `SILENCED`, `BOARD_OFFLINE`, `BOARD_ONLINE`.
`cause` only on `TRIP`.

---

## 3. REST routes

| Method + path | Body | Success | Errors |
|---|---|---|---|
| `POST /api/login` | `{"username","password"}` | `200 {"username"}` + session cookie | `401 {"error":"BAD_CREDENTIALS"}` |
| `POST /api/logout` | | `204` | |
| `GET /api/me` | | `200 {"username"}` | `401` |
| `GET /api/status` | | `200 Status` | |
| `GET /api/events?limit=50` | | `200 [Event]`, newest first | |
| `GET /api/ldr` | | `200 [{"at","ldr"}]`, last 2 min, oldest first | |
| `POST /api/commands` | `{"cmd":"ARM"}` or `{"cmd":"LASER","on":0}` | `200 {"ok":true,"status":Status}` and any extra reply fields (`base`, `on`, `off`, `span`, …) | see below |

`cmd` is one of the commands in protocol.md §3. The backend fills in `id` itself.

**Command errors**

| HTTP | Body | When |
|---|---|---|
| `200` | `{"ok":false,"error":"DOOR_OPEN","status":Status}` | The board refused (any `error` code from protocol.md §3). |
| `503` | `{"ok":false,"error":"BOARD_OFFLINE"}` | Board is offline; the command was not sent. |
| `504` | `{"ok":false,"error":"TIMEOUT"}` | No reply within 3 s. |
| `400` | `{"ok":false,"error":"BAD_REQUEST"}` | Unknown `cmd` or bad `on`. |

---

## 4. WebSocket `GET /api/ws`

Opened after login (the cookie authenticates it). Server → browser only. Each message is one JSON object:

| Message | When |
|---|---|
| `{"type":"status","data":Status}` | Right after connecting, then whenever any field changes, and at least every 5 s. |
| `{"type":"event","data":Event}` | Every new event. |
| `{"type":"log","lines":["…"]}` | Board log lines (only while `LOG` is on). |

The browser reconnects with back-off (1 s, 2 s, 5 s, then every 5 s). While the socket is down the UI shows
**Connecting…**, not offline: offline is the board, not the browser.

---

## 5. How the screens use it

| Screen state (Figma) | Comes from |
|---|---|
| D01 Connecting | Socket not open yet, or no `status` message received |
| D02 / D06 | `state` = `DISARMED` / `ARMED` |
| D03 Arming | `POST /api/commands` in flight |
| D04 / D05 | Command reply `error` = `DOOR_OPEN` / `BEAM_BLOCKED` |
| D07 / D08 | `state` = `ALARM`, `silenced` = 0, `cause` = `DOOR` / `BEAM` |
| D09 | `state` = `ALARM`, `cause` = `null` |
| D10 | `state` = `ALARM`, `silenced` = 1 |
| D11 Offline | `online` = false |
| Timeout toast | `504 TIMEOUT` |
