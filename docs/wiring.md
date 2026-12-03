# Tripwire: Wiring + Lab-Day Checklist (Phase 0)

## Wiring diagram

```
            NUCLEO-F411RE                                   MODULES
  ┌──────────────────────────────┐
  │ CN6 power header             │
  │   3V3 ●──────────────────────┼──► [+3V3 rail] on breadboard
  │   GND ●──────────────────────┼──► [GND rail]  on breadboard
  │   (5V: DON'T use for sensors)│
  │                              │
  │ CN8 analog header            │
  │   A0 = PA0 ●◄────────────────┼──── KY-018 LDR      S
  │                              │
  │ CN9 / CN5 digital headers    │
  │   D2 = PA10 (USART1 RX) ●◄───┼──── ESP32-S3 pin "17"
  │   D4 = PB5  (input)     ●◄───┼──── KY-021 Reed     S
  │   D6 = PB10 (output)    ●────┼───► KY-012 Buzzer   S
  │   D7 = PA8  (output)    ●────┼───► KY-008 Laser    S
  │   D8 = PA9  (USART1 TX) ●────┼───► ESP32-S3 pin "18"
  │                              │
  │ USB (ST-Link) ═══ PC: power + flashing + serial monitor (USART2)
  └──────────────────────────────┘
```

| Module | `S` → | middle → | `–` → |
|---|---|---|---|
| KY-018 Photoresistor | A0 (PA0) | +3V3 | GND |
| KY-021 Reed switch | D4 (PB5) | +3V3 | GND |
| KY-008 Laser | D7 (PA8) | not connected | GND |
| KY-012 Buzzer | D6 (PB10) | not connected | GND |
| ESP32-S3 *(next step, not needed for sensor tests)* | pin **17** → D2, pin **18** ← D8, **GND ↔ GND**. NOT the pins labelled TX/RX (those are the USB upload port) | own USB power | |

Rules:
- Sensors get **3.3 V**, never 5 V (the STM32 ADC reads at most 3.3 V).
- **Don't use D0/D1**: they are USART2, which goes to the PC through USB.
- On the ESP32 use the pins labelled **17 and 18**, never the ones labelled **TX/RX** (GPIO43/44 belong to the USB upload port; wiring the STM32 there breaks uploading).
- UART lines are **crossed** (TX→RX, RX←TX) and the two boards **share GND**.

## Lab-day checklist (all 3 members present!)
Do this once at home or the day before, then repeat it in front of the TA.

1. ☐ Power on, open the serial terminal, press RESET → banner + "Calibrated", laser on
2. ☐ Aim the laser at the LDR → press `T` → "GOOD. Thresholds set"
3. ☐ **Laser:** press `L` twice → beam turns off/on
4. ☐ **Buzzer:** press `B` → beep
5. ☐ **LDR:** block the beam with your hand → **buzzer beeps** while blocked; `S` shows `ldr=` changing and `beam=BROKEN`
6. ☐ **Reed:** move the magnet away → `door=OPEN`, back → `door=CLOSED`
7. ☐ **Tripwire alarm:** press `S` (stop the stream), then `D` → green LED on → walk through the beam → alarm **keeps** beeping + LED blinks (even after the beam is clear) → `D` to disarm
8. ☐ Tell the TA: architecture, roles, what comes next (cloud via NETPIE)

## Troubleshooting
| Problem | Check |
|---|---|
| Nothing in the terminal | Correct COM port (STLink Virtual COM)? 115200? Press RESET |
| `ldr=` never changes | LDR middle pin on 3V3? S on A0? ADC sampling time set? |
| `T` says "BAD" | Aim the laser right at the LDR; put a paper tube around the LDR; lower `MIN_SPAN` |
| Beeps all the time without blocking | Laser was aimed after start-up → press `T` (or `C`) with the beam clear |
| Never beeps when blocked | Press `T` so thresholds match your real LDR difference |
| `door` is backwards | Flip `REED_CLOSED_LEVEL` in `app.c` |
| Buzzer always on / never on | Flip `BUZZER_ON_LEVEL` / `BUZZER_OFF_LEVEL` |
| Laser/buzzer weak | Normal when driven straight from a 3.3 V GPIO; add a transistor in Phase 2 |
