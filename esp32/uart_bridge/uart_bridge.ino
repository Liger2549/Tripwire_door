// uart_bridge.ino - Phase 1 test: talk to the STM32 by hand (no WiFi, no cloud)
//
//   Serial Monitor / Tera Term (USB)  <--->  ESP32  <--->  STM32 (UART)
//
// Type "help" and press Enter to see the commands. Short commands like
//   arm      laser 0      status
// are turned into API requests (REQ,<id>,ARM ...) for you.
// Raw requests also work:  REQ,1,GET_STATUS   (full API: docs/protocol.md)
//
// Terminal: 115200 baud. Arduino Serial Monitor: line ending = "Newline".
// Tera Term: Setup -> Terminal -> New-line Transmit = CR+LF.
//
// Wiring (both boards keep their own USB power):
//   ESP32 pin "17" -> STM32 PA10 (D2)
//   ESP32 pin "18" <- STM32 PA9  (D8)
//   NOT the pins labelled TX/RX: those are the USB upload/Serial Monitor port.
//   GND <-> GND

#define STM_RX_PIN 18   // ESP32 receives on this pin
#define STM_TX_PIN 17   // ESP32 sends on this pin

bool     showStat = true;   // "!stat" hides/shows the STAT line that comes every 1 s
String   pcLine, stmLine;   // lines being typed / received
unsigned nextId = 1;        // id for the next request

void printHelp() {
  Serial.println(
    "\nCommands (type, then Enter):\n"
    "  status         show everything\n"
    "  arm / disarm   arm or disarm the alarm\n"
    "  silence        stop the buzzer during an alarm (stays in ALARM)\n"
    "  laser 1 / 0    laser on / off (off only when disarmed)\n"
    "  mute 1 / 0     buzzer muted / unmuted\n"
    "  beep           short beep\n"
    "  calibrate      remember the 'beam clear' light level\n"
    "  test           laser aim test (laser blinks off once)\n"
    "  log 1 / 0      also show here what the STM32 prints in its Tera Term\n"
    "  stream 1 / 0   live status line every 200 ms (shows up with log 1)\n"
    "  !stat          hide / show the STAT line that comes every 1 s\n"
    "  help           this list\n"
    "\nReplies:\n"
    "  RES,<id>,OK,...          done\n"
    "  RES,<id>,ERR,<REASON>,... refused, e.g. DOOR_OPEN = close the door first\n"
    "  EVT,TRIP,BEAM / DOOR     ALARM! beam broken / door opened\n");
}

// One finished line typed on the PC
void handlePcLine(String s) {
  s.trim();
  if (s.length() == 0) return;

  if (s == "help" || s == "?") { printHelp(); return; }
  if (s == "!stat") {
    showStat = !showStat;
    Serial.printf("STAT lines %s\n", showStat ? "shown" : "hidden");
    return;
  }

  String req;
  if (s.startsWith("REQ,")) {
    req = s;                                   // raw request: send as-is
  } else {
    s.toUpperCase();
    s.replace(' ', ',');                       // "LASER 0" -> "LASER,0"
    if (s == "STATUS") s = "GET_STATUS";       // friendly names
    if (s == "TEST")   s = "LASER_TEST";
    req = "REQ," + String(nextId++) + "," + s;
  }
  Serial.println("-> " + req);
  Serial1.print(req + "\n");
}

// One finished line received from the STM32
void handleStmLine(const String &s) {
  if (!showStat && s.startsWith("STAT,")) return;
  Serial.println(s);                           // println = \r\n, so Tera Term shows it neatly
}

void setup() {
  Serial.begin(115200);                                         // USB to the PC
  Serial1.begin(115200, SERIAL_8N1, STM_RX_PIN, STM_TX_PIN);    // UART to the STM32
  delay(1500);
  Serial.println("\n=== ESP32 <-> STM32 UART bridge ===");
  Serial.println("Type  help  and press Enter.");
}

void loop() {
  while (Serial.available()) {                 // PC -> collect a line
    char c = (char)Serial.read();
    if (c == '\n' || c == '\r') { handlePcLine(pcLine); pcLine = ""; }
    else if (c == 8 || c == 127) { if (pcLine.length()) pcLine.remove(pcLine.length() - 1); }  // backspace
    else pcLine += c;
  }
  while (Serial1.available()) {                // STM32 -> collect a line
    char c = (char)Serial1.read();
    if (c == '\n') { handleStmLine(stmLine); stmLine = ""; }
    else if (c != '\r') stmLine += c;
  }
}
