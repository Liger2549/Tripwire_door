# Tripwire_door

Embedded System Lab final project: a laser tripwire + door sensor IoT alarm.
STM32 Nucleo-F411RE does all sensing and logic; an ESP32-S3 (next step) bridges it to the cloud.

| Module | Pin |
|---|---|
| KY-008 Laser | PA8 (D7) |
| KY-018 Photoresistor | PA0 (A0) |
| KY-021 Reed switch | PB5 (D4) |
| KY-012 Active buzzer | PB10 (D6) |

- Our code: [`Core/Src/app.c`](Core/Src/app.c), [`Core/Inc/app.h`](Core/Inc/app.h)
- Setup, keys, settings: [`docs/stm32_setup.md`](docs/stm32_setup.md)
- Wiring + lab checklist: [`docs/wiring.md`](docs/wiring.md)
