# NETPIE: Setup and Testing

How to get the board online and how to test it **without the web dashboard**, using MQTTX
(a free MQTT app that plays the role of the web). The web team can use the same steps to
see real data before writing any code. Topics and JSON: [`protocol.md`](protocol.md).

## 1. Create the devices (once)
On [netpie.io](https://netpie.io) (log in):
1. Create a **Project** named `Tripwire`.
2. Inside it, create a **Device Group** named `tripwire`.
3. Create two **Devices** and put **both in the `tripwire` group**:
   - `tripwire-esp32` for the board
   - `tripwire-web` for the web dashboard (and for MQTTX while testing)
4. Each device shows a **Client ID**, **Token** and **Secret**. Treat them like passwords:
   never commit them or paste them in chat.

## 2. Flash the ESP32
1. In `esp32/netpie_bridge/`, copy `secrets_example.h` to `secrets.h` and fill in
   the WiFi and the **`tripwire-esp32`** keys.
2. Arduino IDE: open `netpie_bridge.ino`, settings as in [`esp32_setup.md`](esp32_setup.md), Upload.
3. Open the monitor at 115200 and press RESET on the ESP32. Expected:
   ```
   === Tripwire NETPIE bridge ===
   WiFi: connecting to "..."...
   WiFi: connected, IP 192.168.x.x, signal -60 dBm
   NETPIE: connecting... OK
   event    ONLINE
   status   state=DISARMED,beam=0,door=0,laser=1,muted=0,ldr=23
   ```
   `failed (rc=4)` or `rc=5` means the Client ID / Token / Secret is wrong.

## 3. Test with MQTTX (stand-in for the web)
1. Install the **MQTTX desktop app** from mqttx.app (**Download**, not "Try Web": the browser
   version is locked to `ws://`/`wss://` because browsers can't open plain MQTT connections).
   Click **New Connection**:
   | Field | Value |
   |---|---|
   | Host | `mqtt://` `broker.netpie.io` |
   | Port | `1883` |
   | Client ID | **`tripwire-web`** Client ID (delete the random `mqttx_...` it fills in) |
   | Username | `tripwire-web` Token |
   | Password | `tripwire-web` Secret |
   | Advanced → **MQTT Version** | **3.1.1** (NETPIE refuses 5.0 with "Bad User Name or Password") |

   Use the **web** device here, not the ESP32 one. Two connections with the same Client ID kick each other off.
2. **New Subscription** to `@msg/tripwire/#` (the `#` wildcard catches `res`, `status`, `event` and `log`).
   Status messages should start arriving about every 5 s.
3. Send a command: at the bottom, topic `@msg/tripwire/req`, format **JSON**, payload
   ```json
   {"id": 1, "cmd": "GET_STATUS"}
   ```
   A reply with `"id": 1` should arrive on `@msg/tripwire/res`. Then try:
   ```json
   {"id": 2, "cmd": "ARM"}
   {"id": 3, "cmd": "LASER", "on": 0}
   {"id": 4, "cmd": "LOG", "on": 1}
   ```
   Arm, then open the door or break the beam: `{"type":"TRIP",...}` should arrive on `@msg/tripwire/event`.

## Troubleshooting
| Problem | Check |
|---|---|
| ESP32 stuck at `WiFi: connecting` | 2.4 GHz only; SSID/password in `secrets.h`; try a phone hotspot |
| `NETPIE: ... failed (rc=4/5)` | wrong Client ID / Token / Secret |
| MQTTX: "Bad User Name or Password" | MQTT Version must be **3.1.1**; Client ID must be the device's, not MQTTX's random one; all three values from the same device |
| MQTTX: host prefix stuck on `wss://` | you are in the web version, use the desktop app |
| `NETPIE: ... failed (rc=-2)` | can't reach the broker: network blocks port 1883 → phone hotspot |
| ESP32 online but MQTTX gets nothing | both devices in the **same Device Group**? MQTTX subscribed to the exact topic names? |
| Requests get no reply | ESP32 monitor should print `-> STM32 REQ,...`. If it does, check the UART wires (pins 17/18, GND) |
| Monitor shows `rejected request: BAD_REQUEST` | the JSON needs `"id"` (number or short text) and `"cmd"` |
