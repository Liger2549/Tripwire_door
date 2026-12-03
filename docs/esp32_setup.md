# ESP32-S3: Arduino IDE Setup

## One-time install
1. Install **Arduino IDE 2**.
2. **Boards Manager** → install **esp32 by Espressif Systems**.
3. **Library Manager** → install **PubSubClient** (MQTT) and **ArduinoJson** version **7.x**
   (only `netpie_bridge` needs them).

## Board settings (Tools menu)
| Setting | Value |
|---|---|
| Board | **ESP32S3 Dev Module** |
| USB CDC On Boot | **Disabled** (we use the board's USB port that is wired to the UART, the one that shows the `rst:0x1 ... boot:` lines at reset). With *Enabled*, `Serial` output goes to the other USB port and the monitor stays empty. |
| Port | the COM port that appears when you plug in the ESP32 |

Close Tera Term / the Serial Monitor on that port before uploading, or the upload fails with "port is busy".

## Secrets
Each sketch folder that needs them has `secrets_example.h`. Copy it to `secrets.h` (same folder)
and fill in your WiFi (and for `netpie_bridge` the NETPIE Client ID / Token / Secret).
`secrets.h` is git-ignored, so it never gets uploaded to GitHub.

ESP32 only supports **2.4 GHz** WiFi. University WiFi that needs a web or username login won't work; use a phone hotspot.

## Wiring to the STM32
ESP32 pin **17** → STM32 D2 (PA10), pin **18** ← STM32 D8 (PA9), **GND ↔ GND**.
Do **not** use the pins labelled TX/RX: they belong to the USB port used for uploading.

## Sketches
| Folder | What it does |
|---|---|
| [`esp32/wifi_test`](../esp32/wifi_test) | Checks WiFi, internet access, and that the NETPIE MQTT port (1883) is not blocked. Press RESET after opening the monitor. All four steps should print `OK`. |
| [`esp32/uart_bridge`](../esp32/uart_bridge) | Talk to the STM32 by hand, no WiFi: type `help` for the command list, then short commands like `arm`, `laser 0`, `status`. `!stat` hides the status line that arrives every second. Serial Monitor: 115200, line ending **Newline** (Tera Term: New-line Transmit **CR+LF**). |
| [`esp32/netpie_bridge`](../esp32/netpie_bridge) | **The real firmware.** Connects to WiFi + NETPIE and translates between the STM32 and the web as described in [`protocol.md`](protocol.md). Reconnects by itself. The monitor shows what happens; lines you type there (e.g. `REQ,1,GET_STATUS`) go straight to the STM32. Setup and testing: [`netpie_setup.md`](netpie_setup.md). |
