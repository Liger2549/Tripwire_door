# Tripwire: Communication Protocol (Web API)

The contract between the **embedded side** (STM32 + ESP32) and the **web side**.
If you change a command, topic or field, update this file first and tell the other side.

```
 Web ──req──► NETPIE ──► ESP32 ──UART──► STM32   (does the work)
 Web ◄──res── NETPIE ◄── ESP32 ◄──UART── STM32   (sends the result back)
```

The STM32 works like a small **API server**: the web calls a command and gets one reply.
All alarm rules live on the STM32. The ESP32 only translates JSON ⇄ UART text.
The web can design its buttons any way it likes on top of these commands.

---

## 1. NETPIE setup (do this once, together)

| Item | Value |
|---|---|
| Project | `Tripwire` |
| Device Group | `tripwire` |
| Device 1 | `tripwire-esp32` (used by the ESP32 firmware) |
| Device 2 | `tripwire-web` (used by the web app; its keys are on the VPS, see [`deploy.md`](deploy.md)) |
| More (optional) | `tripwire-web2`, … one per extra screen open at the same time (NETPIE allows one connection per device) |

- Both devices **must be in the same Device Group**, otherwise `@msg/...` messages do not reach each other.
- Each device has its own **Client ID, Token, Secret**. Treat them like passwords and keep them out of the repo.
- MQTT login: client id = Client ID, username = Token, password = Secret.
- **Use MQTT version 3.1.1.** NETPIE rejects MQTT 5.0 connections with "Bad User Name or Password".
- The ESP32 connects to `broker.netpie.io:1883` (tested). NETPIE's docs name `mqtt.netpie.io`
  (1883 MQTT, 1884 MQTTS) as the official host.
- **Web browsers can't use port 1883**; they use MQTT over WebSocket at **`wss://mqtt.netpie.io:443/mqtt`**
  (not on the [NETPIE MQTT API page](https://docs.netpie.io/en/mqtt-api.html), but tested: NETPIE answers there).
  The web app connects to it directly, with no backend: [`web_app.md`](web_app.md).
- The web app has no login: anyone with its link can arm and disarm (a lab demo). That is why it gets its own
  web device(s), never the ESP32's keys.
- Step-by-step setup and how to test with MQTTX before the web exists: [`netpie_setup.md`](netpie_setup.md).

---

## 2. Topics

| Topic | Direction | What |
|---|---|---|
| `@msg/tripwire/req` | web → board | call a command (§3) |
| `@msg/tripwire/res` | board → web | the reply to that command |
| `@msg/tripwire/status` | board → web | live status: right after any change, otherwise every 5 s (§4) |
| `@shadow/data/update` | board → NETPIE | the same status, written only when it changes; NETPIE keeps it as "last known state" |
| `@msg/tripwire/event` | board → web | things nobody asked for: alarm, armed by the blue button, … (§5) |
| `@msg/tripwire/log` | board → web | the same text you see in Tera Term, only while `LOG` is on (§6) |

---

## 3. Commands (request → reply)

### Request
```json
{ "id": 17, "cmd": "ARM" }
{ "id": 18, "cmd": "LASER", "on": 0 }
```
- `id`: any number the web chooses. The reply has the same `id`, so the web knows which request it answers.
- `cmd`: one of the commands below (UPPERCASE).
- `on`: only for commands that take 0/1 (`true`/`false` also work).

### Reply
```json
{ "id": 17, "ok": true,  "state": "ARMED", "beam": 0, "door": 0, "laser": 1, "muted": 0, "silenced": 0, "ldr": 812 }
{ "id": 17, "ok": false, "error": "DOOR_OPEN", "state": "DISARMED", "beam": 0, "door": 1, ... }
```
Every reply has `id` and `ok`, plus `error` when `ok` is false. The other fields are listed in the
table below. When a command has nothing special to report, the reply carries the current status (§4).

| `cmd` | `on` | Does | Extra reply fields | Possible `error` |
|---|---|---|---|---|
| `GET_STATUS` | | nothing, just reports | status + `cal`, `base`, `trip`, `clear`, `stream`, `log` | |
| `ARM` | | arm the alarm (OK if already armed) | status | `DOOR_OPEN`, `BEAM_BLOCKED` |
| `DISARM` | | disarm, stops the alarm | status | |
| `SILENCE` | | stop the buzzer, stay in `ALARM` | status | `NOT_IN_ALARM` |
| `LASER` | 0/1 | laser off/on | status | `NOT_DISARMED` (can't turn off while armed) |
| `MUTE` | 0/1 | buzzer muted/unmuted (for quiet testing) | status | |
| `BEEP` | | 200 ms beep | status | |
| `CALIBRATE` | | remember the "beam clear" light level | `base` | `NOT_DISARMED` |
| `LASER_TEST` | | aim check: laser blinks off once (≈1 s) | `on`, `off`, `span`, `trip`, `clear` | `BAD_AIM`, `NOT_DISARMED` |
| `STREAM` | 0/1 | status line in the log every 200 ms (key `S`) | status | |
| `LOG` | 0/1 | send the Tera Term text to `@msg/tripwire/log` | status | |

Errors any command can get: `BAD_ARG` (missing or wrong `on`), `UNKNOWN_CMD`.
The ESP32 itself may also answer `BAD_JSON` (payload is not JSON) or `BAD_REQUEST`
(`id` missing or not a number / short text of letters and digits, or `cmd` missing).

**Timeout:** if no reply arrives within **3 s**, show the board as offline. `LASER_TEST` takes about 1 s.

---

## 4. Status

`@msg/tripwire/status` (plain object) and `@shadow/data/update` (wrapped as `{"data": {...}}`):

```json
{ "state": "ARMED", "beam": 0, "door": 0, "laser": 1, "muted": 0, "silenced": 0, "ldr": 812 }
```

| Field | Type | Meaning |
|---|---|---|
| `state` | string | `"DISARMED"`, `"ARMED"` or `"ALARM"` |
| `beam` | 0/1 | 1 = laser beam is blocked |
| `door` | 0/1 | 1 = door is open |
| `laser` | 0/1 | 1 = laser is on |
| `muted` | 0/1 | 1 = buzzer muted |
| `silenced` | 0/1 | 1 = buzzer silenced with `SILENCE` while in `ALARM` (back to 0 when the alarm ends) |
| `ldr` | 0–4095 | raw light-sensor reading (for graphs) |

Extra fields from `GET_STATUS`: `cal` (0/1, calibrated), `base` (LDR value with beam clear),
`trip` / `clear` (thresholds), `stream` (0/1), `log` (0/1).

**Rate and offline detection.** The STM32 sends status to the ESP32 every 1 s. To save NETPIE
quota the ESP32 publishes it **immediately when any field except `ldr`
changes**, otherwise only every **5 s** as a heartbeat (the latest `ldr` rides along).
If the web gets **no status for 15 s**, it should show the board as **offline**.
Never assume "no news" means "safe".

---

## 5. Events

`@msg/tripwire/event`. The web should stamp the time when it receives them.
Events that happen while the ESP32 is offline are not queued; after it reconnects the web
still sees the result in the status (e.g. `"state":"ALARM"`).

| Payload | When |
|---|---|
| `{"type":"ONLINE"}` | ESP32 has just connected to NETPIE |
| `{"type":"READY"}` | STM32 has just booted |
| `{"type":"ARMED"}` | armed (from the web, the keyboard or the blue button) |
| `{"type":"DISARMED"}` | disarmed |
| `{"type":"TRIP","cause":"BEAM"}` | alarm: laser beam broken |
| `{"type":"TRIP","cause":"DOOR"}` | alarm: door opened |

---

## 6. Log (remote Tera Term)

After `{"cmd":"LOG","on":1}`, every line the STM32 prints is sent here. The ESP32 groups
lines so it doesn't publish too often (at most every 0.5 s):

```json
{ "lines": [ ">>> ARMED - break the beam or open the door to trigger <<<", "[ESP32] REQ,17,ARM" ] }
```

Add `{"cmd":"STREAM","on":1}` to also get the live status line every 200 ms. Turn `LOG` off when
the log view is closed.

---

## 7. UART layer (STM32 ⇄ ESP32)

Only the embedded side needs this part. USART1 on the STM32 (PA9 TX / PA10 RX) ↔ ESP32-S3
GPIO18 RX / GPIO17 TX. 115200 baud, 8N1, ASCII, one message per line ending in `\n`.
The STM32 receives by interrupt into a 256-byte ring buffer, so nothing is lost while it is busy.

| Line | Direction | JSON on NETPIE |
|---|---|---|
| `REQ,<id>,<CMD>[,<on>]` | ESP32 → STM32 | from `@msg/tripwire/req` |
| `RES,<id>,OK,<k=v,...>` | STM32 → ESP32 | `@msg/tripwire/res` with `"ok":true` |
| `RES,<id>,ERR,<CODE>,<k=v,...>` | STM32 → ESP32 | `@msg/tripwire/res` with `"ok":false,"error":"<CODE>"` |
| `STAT,<k=v,...>` | STM32 → ESP32 | `@msg/tripwire/status` + shadow |
| `EVT,ARMED` / `EVT,DISARMED` / `EVT,TRIP,<cause>` | STM32 → ESP32 | `@msg/tripwire/event` |
| `STM,READY` | STM32 → ESP32 | event `READY` |
| `LOG,<text>` | STM32 → ESP32 | `@msg/tripwire/log` |

`k=v` fields become JSON fields automatically: values that are all digits become numbers, everything
else becomes a string. So a new field added on the STM32 reaches the web without changing the ESP32.

Example session with raw requests in the `uart_bridge` sketch (it also accepts short
commands like `arm` or `laser 0`; type `help`):
```
REQ,1,GET_STATUS
RES,1,OK,state=DISARMED,beam=0,door=1,laser=1,muted=0,silenced=0,ldr=37,cal=1,base=40,trip=300,clear=200,stream=0,log=0
REQ,2,ARM
RES,2,ERR,DOOR_OPEN,state=DISARMED,beam=0,door=1,laser=1,muted=0,silenced=0,ldr=37
```
