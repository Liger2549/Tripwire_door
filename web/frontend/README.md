# Tripwire web app (React)

Mobile-first web app for the Tripwire door alarm, live at **https://tripwire.openinstance.dev**.
The browser talks to NETPIE directly with MQTT over WebSocket: there is no backend and no login
([`docs/web_app.md`](../../docs/web_app.md)). Hosting: [`docs/deploy.md`](../../docs/deploy.md).

## Design

| What | Where |
|---|---|
| Screens, components, tokens | Figma: [Tripwire Web App](https://www.figma.com/design/3nwMBpsEETo66RCPw0V1NC). Page **Design System** has the variables, text styles and component sets; page **Screens** has the desktop Dashboard D01–D12. The phone layout rearranges the same components into one column (from 900 px wide it is the two-column desktop layout). |
| Spec: states, rules, all UI copy | [Tripwire Web App — UX/UI Spec](https://claude.ai/artifact/FkT7NDDRTEMPYg3TtoarsJ) |

In Figma, Dev Mode shows each token's CSS name (`var(--color-state-alarm)` …), the same names used in `src/styles.css`.
The Login frames are no longer used: the app opens straight to the dashboard.

## Run

Needs Node 20+.

```bash
cd web/frontend
npm install
npm run dev          # http://localhost:5173 — mock board, no hardware or keys needed
```

The **Mock board** box (top right) opens the door, blocks the beam, takes the board offline, stops replies
(timeout) or reloads as if the alarm went off while the page was closed, so every screen state can be shown
without hardware. The live site has the same demo board at `/?mock`.

Against the real board from your PC:

```bash
cp public/config.example.js public/config.js   # fill in a tripwire-web device (git ignores this file)
npm run dev:real
npm run build        # static files in dist/ (the server adds /config.js itself)
```

Use a different web device than any other open screen: NETPIE allows one connection per device.

## Where things are

| Path | What |
|---|---|
| `src/api/netpie.ts` | Real board: MQTT over WebSocket to NETPIE, request/reply with 3 s timeout, 15 s offline rule |
| `src/api/mock.ts` | Mock board that follows the STM32 rules |
| `src/api/types.ts` | Status, events, commands, and the `Api` both of them implement |
| `src/hooks/useBoard.ts` | Live status, events (kept in `localStorage`), light history, log, running commands |
| `src/hooks/useAlerts.ts` | Alarm sound (siren or `public/sounds/alarm-recording.mp3`, Web Audio), vibration, screen wake lock |
| `src/copy.ts` | Every message shown to the user |
| `src/components/ui.tsx` | Button, Connection pill, Sensor row, Banner, Inline alert (Figma components) |
| `src/components/dashboard.tsx` | Status hero, Sensors, Light level, Events, Maintenance, Log sheet |
| `src/components/alarm.tsx` | Full-screen alarm and the "tap to turn on sound" note |
| `src/pages/Dashboard.tsx` | The only screen |
| `public/config.example.js` | Shape of `/config.js` (NETPIE keys) |

## Behaviour worth knowing

- **Offline** = 15 s without a status from the board. Losing the page's own connection to NETPIE shows **Reconnecting…** instead.
- Arm refused with `DOOR_OPEN` / `BEAM_BLOCKED` shows an inline message under the status card; other errors are toasts.
- While the alarm is sounding: full-screen red alarm, siren or voice recording (picked under Maintenance; after the first tap on the page), vibration on Android,
  blinking tab title. The screen stays on while the page is open.
- Opening the log sends `LOG on`; closing it sends `LOG off` (and `STREAM off`).
- Several screens can be open at once only with several web devices (`set-netpie-keys.sh` takes up to 4).
