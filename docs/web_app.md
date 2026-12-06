# Tripwire: Web App (React ⇄ NETPIE, no backend)

The web app at **https://tripwire.openinstance.dev** is a static React page. The browser talks to NETPIE
**directly**, with MQTT over WebSocket. There is no backend server: the VPS only serves the files.
Board-side topics and fields are in [`protocol.md`](protocol.md); hosting is in [`deploy.md`](deploy.md).

```
 Phone / laptop browser ──MQTT over wss:443──► NETPIE ◄──MQTT 1883── ESP32 ◄──UART──► STM32
        ▲
        └── static files (HTML, JS, config.js) from tripwire.openinstance.dev
            (Cloudflare Tunnel → nginx container on the VPS)
```

The page and the board never connect to each other; both connect out to NETPIE. So the board can be on any
WiFi (Liger's home, the lab, a phone hotspot) and the page can be opened from anywhere.

---

## 1. Who can use it

**Anyone who opens the link can arm, disarm and silence the alarm.** There is no login, by choice: it is a lab demo.
The NETPIE keys of the `tripwire-web` device(s) are in `/config.js`, which every visitor downloads.

- Give the site **only web devices** (`tripwire-web`, `tripwire-web2`, …), never the ESP32's own keys:
  then a leaked key can be replaced in NETPIE without reflashing the board.
- The keys are **not in git** (the repo is public). They live in `/opt/tripwire/.env` on the VPS (`deploy.md`).
- To lock it down later, put Cloudflare Access (email one-time code) in front of the hostname: no code change.

---

## 2. Connection

| Item | Value |
|---|---|
| URL | `wss://mqtt.netpie.io:443/mqtt` (tested: NETPIE answers MQTT over WebSocket there) |
| MQTT version | 3.1.1 (NETPIE refuses 5.0) |
| Login | client id = device Client ID, username = Token, password = Secret |
| Subscribes to | `@msg/tripwire/#` (`res`, `status`, `event`, `log`) |
| Publishes to | `@msg/tripwire/req` |
| Library | [mqtt.js](https://github.com/mqttjs/MQTT.js) 5, loaded after the page has painted |

**One screen per key.** NETPIE allows one connection per device: a second screen with the same key kicks the first
off, which reconnects and kicks the second, and so on. The page notices this (3 quick drops within a minute) and
shows **"Connection in use"**, retrying every 10 s. For several screens at once (your phone + the projector laptop),
create more web devices in the same NETPIE group and add them with `set-netpie-keys.sh`: each page picks one at
random and moves to another one when it is kicked.

The NETPIE **shadow** cannot be used by the page: a device can only read its own shadow, not the ESP32's.
Instead the page sends `GET_STATUS` right after connecting, and again after every `READY` / `ONLINE` event.

---

## 3. What the page keeps

| Thing | How |
|---|---|
| Live status | From `@msg/tripwire/status` and from every `res` (whoever asked). |
| Board online/offline | **Offline** after **15 s** without a status (protocol.md §4). Connected to the cloud but no status at all for 15 s: **"Board not responding"**. |
| Commands | Publish `{"id","cmd"[,"on"]}` with a random id like `w4k2p9xa` (so screens never mix up replies), wait **3 s** for the `res` with that id, else **"Board didn't respond"**. |
| `silenced` | Sent by the STM32 in every status (firmware with `silenced=` in `Format_Status`). With older firmware the page sets it itself after its own successful `SILENCE`. |
| `cause` | From the last `TRIP` event (`BEAM` / `DOOR`), kept in `localStorage` so a reload during the alarm still knows it. Unknown if the trip happened while no page was open. |
| Event history | Every event, stamped with the time it arrived, plus `SILENCED`, `BOARD_OFFLINE`, `BOARD_ONLINE` that the page detects. Last 100 kept in **this browser's** `localStorage` (each device has its own history). |
| Light chart | Last 2 minutes of `ldr` values, in memory. |
| Log | `@msg/tripwire/log` lines while the log sheet is open (sends `LOG 1`, then `LOG 0` / `STREAM 0` on close). |

---

## 4. Alerts (while the page is open)

When the board reports `ALARM` and the buzzer is not silenced:

- **Full-screen red alarm** with the cause and time, and big **Silence buzzer** / **Disarm** buttons.
  "Show dashboard" hides it until the next trip.
- **Alarm sound** from the phone's speaker (Web Audio), looped until the alarm ends. Phones only allow sound after
  a tap, so a note says **"Tap anywhere to turn on the alarm sound"** until the first tap. On iPhone, Safari 17+
  plays it even with the silent switch on.
  **Maintenance → Show tools → Alarm sound on this device** picks **Siren** (built-in two-tone) or **Voice recording**
  (`web/frontend/public/sounds/alarm-recording.mp3`, its quiet start and end skipped so the loop repeats quickly).
  The choice is saved in this browser (`localStorage` key `tripwire:sound`); picking one plays it once, and
  **Test sound** checks the volume before the demo. If the recording cannot load, the siren plays instead.
  To use another recording, replace that mp3 (keep it short, a few seconds).
- **Vibration** on Android (iPhone browsers cannot vibrate).
- The **tab title blinks** `⚠ ALARM — Tripwire`.
- The **screen stays on** while the page is visible (Wake Lock), so the phone does not lock mid-demo.

Nothing alerts while the page is closed or the phone is locked: that would need push notifications from a server.

---

## 5. Screens

Mobile first: one column on phones, two columns from 900 px wide. Components, colors and copy come from the Figma
file [Tripwire Web App](https://www.figma.com/design/3nwMBpsEETo66RCPw0V1NC) (designed for desktop; the phone
layout rearranges the same components).

| Screen state (Figma) | Comes from |
|---|---|
| D01 Connecting | Not connected to NETPIE yet, or no status yet (first 15 s) |
| D02 / D06 | `state` = `DISARMED` / `ARMED` |
| D03 Arming | Command waiting for its reply |
| D04 / D05 | Reply `error` = `DOOR_OPEN` / `BEAM_BLOCKED` |
| D07 / D08 | `state` = `ALARM`, `silenced` = 0, `cause` = `DOOR` / `BEAM` (+ full-screen alarm) |
| D09 | `state` = `ALARM`, `cause` unknown |
| D10 | `state` = `ALARM`, `silenced` = 1 |
| D11 Offline | 15 s without a status |
| Timeout toast | No reply within 3 s |
| (new) Not set up | The site has no NETPIE keys: offers the demo board |
| (new) Connection in use | Another screen uses the same NETPIE key |

---

## 6. Demo board (no hardware)

Open **https://tripwire.openinstance.dev/?mock** (or run `npm run dev`): a simulated board that follows the STM32
rules. The **Mock board** box (top right) opens the door, blocks the beam, takes the board offline, stops replies,
or reloads as if the alarm went off while the page was closed. Useful to rehearse the demo and as a backup if the
hardware or the venue WiFi fails.
