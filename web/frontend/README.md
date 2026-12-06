# Tripwire web frontend (React)

Desktop web app for the Tripwire door alarm. Screens follow the Figma file
[Tripwire Web App](https://www.figma.com/design/3nwMBpsEETo66RCPw0V1NC) (page **Screens**, frames Login and D01–D12);
colors and sizes come from its **Tokens** variables (`src/styles.css`).

## Design

| What | Where |
|---|---|
| Screens, components, tokens | Figma: [Tripwire Web App](https://www.figma.com/design/3nwMBpsEETo66RCPw0V1NC). Page **Design System** has the variables, text styles and 9 component sets; page **Screens** has Login (4 frames) and Dashboard D01–D12, with a clickable prototype (Present → "Demo happy path"). |
| Spec: states, rules, all UI copy | [Tripwire Web App — UX/UI Spec](https://claude.ai/artifact/FkT7NDDRTEMPYg3TtoarsJ) |

Both are shared by the UX/UI designer; ask them for access if a link does not open.
In Figma, Dev Mode shows each token's CSS name (`var(--color-state-alarm)` …), the same names used in `src/styles.css`.

## Run

Needs Node 20+.

```bash
cd web/frontend
npm install
npm run dev          # http://localhost:5173 — mock board, no backend needed
```

Mock login: **admin / tripwire**. The **Mock board** box at the bottom left opens the door, blocks the beam,
takes the board offline, stops replies (timeout) or reloads as if the alarm went off while the page was closed,
so every screen state can be shown without hardware.

With the Rust backend running on port 8080:

```bash
npm run dev:real     # /api is proxied to http://localhost:8080 (change with TRIPWIRE_BACKEND=...)
npm run build        # static files in dist/, for the backend to serve
```

## Where things are

| Path | What |
|---|---|
| `src/api/types.ts` | Types from [`docs/web_api.md`](../../docs/web_api.md), the contract with the Rust backend |
| `src/api/http.ts` | Real API (fetch + WebSocket) |
| `src/api/mock.ts` | Mock backend + board that follows the STM32 rules |
| `src/hooks/useBoard.ts` | Live status, events, light history, log, running commands |
| `src/copy.ts` | Every message shown to the user |
| `src/components/ui.tsx` | Button, Text field, Connection pill, Sensor row, Banner, Inline alert (Figma components) |
| `src/components/dashboard.tsx` | Status hero, Sensors, Light level, Events, Maintenance, Log drawer |
| `src/pages/` | Login and Dashboard |

## Behaviour worth knowing

- **Offline** comes from the backend (`online: false` after 15 s with no status). Losing the socket to the backend shows **Connecting…** instead.
- Arm refused with `DOOR_OPEN` / `BEAM_BLOCKED` shows an inline message under the status card; other errors are toasts.
- While the alarm is sounding the tab title blinks `⚠ ALARM — Tripwire`.
- Opening the log sends `LOG on`; closing it sends `LOG off` (and `STREAM off`).
