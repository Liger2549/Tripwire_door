# Tripwire Door

**An IoT laser-tripwire and door alarm.** A laser beam across a doorway and a magnetic
door sensor are watched by an STM32. When the system is armed and someone breaks
the beam or opens the door, the buzzer sounds and an alert goes to the cloud (NETPIE),
where a web app on your phone shows the live status, sounds an alert, and can arm, disarm, or silence the alarm remotely.

**Live:** https://tripwire.openinstance.dev (demo board without hardware: https://tripwire.openinstance.dev/?mock)

*Embedded System Lab final project, Fall 2026.*

## How it works

```mermaid
flowchart LR
    subgraph IO["Sensors and actuators"]
        LASER["KY-008 Laser"]
        LDR["KY-018 Light sensor (LDR)"]
        REED["KY-021 Reed switch (door)"]
        BUZ["KY-012 Buzzer"]
    end
    IO <--> STM["STM32 Nucleo-F411RE<br/>sensing + alarm logic"]
    STM <-- "UART 115200" --> ESP["ESP32-S3<br/>WiFi bridge"]
    ESP <-- "MQTT 1883" --> NETPIE[("NETPIE cloud")]
    NETPIE <-- "MQTT over WebSocket" --> WEB["Web app in the browser<br/>(React, no backend)"]
    VPS["tripwire.openinstance.dev<br/>static files"] -. "page load" .-> WEB
```

- **STM32** reads the sensors every 10 ms, filters them with debounce and hysteresis,
  and runs the alarm state machine `DISARMED → ARMED → ALARM`.
- **ESP32-S3** forwards status and events to NETPIE, and forwards commands from the web back to the STM32.
- **Web app** (mobile first) connects to NETPIE straight from the browser, shows the live state and alarm history,
  sends `ARM` / `DISARM` / `SILENCE`, and alerts with a full-screen alarm, alarm sound (siren or a voice recording) and vibration while it is open.
  There is no backend: the VPS only serves the files. No login: anyone with the link can use it.

## Hardware

| Module | Type | Nucleo pin |
|---|---|---|
| KY-008 Laser | actuator | PA8 (D7) |
| KY-018 Photoresistor | sensor | PA0 (A0) |
| KY-021 Reed switch | sensor | PB5 (D4) |
| KY-012 Active buzzer | actuator | PB10 (D6) |
| ESP32-S3 (UART) | WiFi bridge | PA9 (D8) → pin 18, PA10 (D2) ← pin 17 (not the TX/RX pins) |

Full wiring diagram: [`docs/wiring.md`](docs/wiring.md)

## Repository layout

| Path | What |
|---|---|
| [`stm32/`](stm32) | STM32CubeIDE project. Our code: [`app.c`](stm32/Core/Src/app.c), [`app.h`](stm32/Core/Inc/app.h) |
| [`esp32/`](esp32) | ESP32-S3 Arduino sketches |
| [`web/frontend/`](web/frontend) | React web app (talks to NETPIE directly; `npm run dev` runs a mock board) |
| [`deploy/`](deploy) | Docker + nginx + auto-deploy for tripwire.openinstance.dev |
| [`docs/`](docs) | Setup guides, wiring, protocol |

## Documentation

- [STM32 setup, keys, settings](docs/stm32_setup.md)
- [ESP32 setup (Arduino IDE)](docs/esp32_setup.md)
- [NETPIE setup + testing with MQTTX](docs/netpie_setup.md)
- [Wiring + lab checklist](docs/wiring.md)
- [Protocol: UART + NETPIE topics](docs/protocol.md), the contract between the embedded and web sides
- [Web app: React ⇄ NETPIE over WebSocket, alerts, screens](docs/web_app.md)
- [Deploy: tripwire.openinstance.dev, NETPIE keys on the server](docs/deploy.md)

## Progress

- [x] Phase 0: STM32 sensor bring-up (laser, LDR, reed, buzzer, alarm state machine)
- [x] ESP32-S3 WiFi + NETPIE connectivity test
- [x] Phase 1: STM32 ↔ ESP32 UART link + request/response API (tested with `esp32/uart_bridge`)
- [x] Phase 2: ESP32 → NETPIE (status, events, remote commands; tested with MQTTX)
- [x] Phase 3: Web app (mobile first, MQTT over WebSocket to NETPIE, no backend), live at tripwire.openinstance.dev
- [ ] NETPIE keys for the web device on the server, then the end-to-end test with the board (docs/deploy.md)
- [ ] Final demo + report

## Team

| Name | Role |
|---|---|
| _TBD_ | Embedded systems (STM32 + ESP32) |
| _TBD_ | |
| _TBD_ | |
