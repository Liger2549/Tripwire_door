// netpie_bridge.ino - ESP32-S3: STM32 <-> NETPIE bridge (Phase 2)
//
//   STM32 --UART text--> ESP32 --MQTT JSON--> NETPIE <--> web
//
// The ESP32 does no alarm logic. It only translates (see docs/protocol.md):
//   web  {"id":17,"cmd":"ARM"}          -> STM32  REQ,17,ARM
//   STM32 RES,17,OK,state=ARMED,...      -> web   {"id":17,"ok":true,"state":"ARMED",...}
//   STM32 STAT,state=...,ldr=...         -> web   status (on change, else every 5 s) + shadow (on change)
//   STM32 EVT,TRIP,BEAM                  -> web   {"type":"TRIP","cause":"BEAM"}
//   STM32 LOG,<text>                     -> web   {"lines":[...]} (grouped, at most every 0.5 s)
//
// Needs: libraries PubSubClient and ArduinoJson (7.x), and secrets.h
// (copy secrets_example.h). Tools -> USB CDC On Boot = Disabled.
//
// Serial Monitor (115200) shows what happens. Lines you type there
// (e.g. REQ,1,GET_STATUS) are sent to the STM32 as-is, for testing.
//
// Wiring: ESP32 pin "17" -> STM32 PA10 (D2), pin "18" <- STM32 PA9 (D8), GND <-> GND.
// NOT the pins labelled TX/RX.

#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include "secrets.h"

// ---------------------------------------------------------------- settings
#define STM_RX_PIN   18
#define STM_TX_PIN   17

#define MQTT_HOST    "broker.netpie.io"
#define MQTT_PORT    1883
#define MQTT_BUF     2048           // max MQTT message size (bytes)

#define TOPIC_REQ    "@msg/tripwire/req"
#define TOPIC_RES    "@msg/tripwire/res"
#define TOPIC_STATUS "@msg/tripwire/status"
#define TOPIC_EVENT  "@msg/tripwire/event"
#define TOPIC_LOG    "@msg/tripwire/log"
#define TOPIC_SHADOW "@shadow/data/update"

#define STATUS_HEARTBEAT_MS  5000   // publish status at least this often
#define LOG_FLUSH_MS          500   // group log lines for this long
#define LOG_MAX_LINES          10   // ... or until this many lines
#define WIFI_RETRY_MS       15000
#define MQTT_RETRY_MS        3000

// ---------------------------------------------------------------- state
WiFiClient   net;
PubSubClient mqtt(net);

String   stmLine, usbLine;          // lines being received
String   lastStatusKey;             // status fields (minus ldr) we published last
uint32_t tStatusPub, tLogFlush, tWifiTry, tMqttTry;
bool     wifiWasUp;

String   logLines[LOG_MAX_LINES];
int      logCount;

// ---------------------------------------------------------------- helpers
// Split "a,b,c" into at most maxParts pieces; the last piece keeps the rest.
int splitCsv(const String &s, String parts[], int maxParts) {
  int n = 0, start = 0;
  while (n < maxParts - 1) {
    int comma = s.indexOf(',', start);
    if (comma < 0) break;
    parts[n++] = s.substring(start, comma);
    start = comma + 1;
  }
  parts[n++] = s.substring(start);
  return n;
}

bool isNumber(const String &v) {
  int i = (v.length() > 0 && v[0] == '-') ? 1 : 0;
  if ((int)v.length() <= i || v.length() > 9) return false;
  for (; i < (int)v.length(); i++) if (!isDigit(v[i])) return false;
  return true;
}

// "a=1,b=X" -> obj.a = 1, obj.b = "X"   (all-digit values become numbers)
void addFields(JsonObject obj, const String &kv) {
  int start = 0;
  while (start < (int)kv.length()) {
    int comma = kv.indexOf(',', start);
    if (comma < 0) comma = kv.length();
    String item = kv.substring(start, comma);
    int eq = item.indexOf('=');
    if (eq > 0) {
      String k = item.substring(0, eq), v = item.substring(eq + 1);
      if (isNumber(v)) obj[k] = v.toInt();
      else             obj[k] = v;
    }
    start = comma + 1;
  }
}

// The STAT fields without the noisy ldr value: if this changes, publish right away.
String statusKey(const String &kv) {
  String key;
  int start = 0;
  while (start < (int)kv.length()) {
    int comma = kv.indexOf(',', start);
    if (comma < 0) comma = kv.length();
    String item = kv.substring(start, comma);
    if (!item.startsWith("ldr=")) { key += item; key += ','; }
    start = comma + 1;
  }
  return key;
}

// Only letters, digits, '_' and '-', 1..maxLen chars. Keeps commas/newlines out of the UART line.
bool isToken(const String &s, unsigned maxLen) {
  if (s.length() == 0 || s.length() > maxLen) return false;
  for (unsigned i = 0; i < s.length(); i++)
    if (!isAlphaNumeric(s[i]) && s[i] != '_' && s[i] != '-') return false;
  return true;
}

void publishJson(const char *topic, JsonDocument &doc) {
  static char buf[MQTT_BUF];
  if (!mqtt.connected()) return;
  size_t n = serializeJson(doc, buf, sizeof buf);
  if (!mqtt.publish(topic, (const uint8_t *)buf, n))
    Serial.printf("publish to %s failed (%u bytes)\n", topic, (unsigned)n);
}

void sendToStm(const String &line) {
  Serial1.print(line);
  Serial1.print('\n');
  Serial.println("-> STM32  " + line);
}

// ---------------------------------------------------------------- STM32 -> NETPIE
void handleStat(const String &kv) {
  String key   = statusKey(kv);
  bool changed = (key != lastStatusKey);
  if (!changed && millis() - tStatusPub < STATUS_HEARTBEAT_MS) return;
  if (!mqtt.connected()) return;               // try again with the next STAT line

  JsonDocument status;
  addFields(status.to<JsonObject>(), kv);
  publishJson(TOPIC_STATUS, status);

  if (changed) {                               // shadow = "last known state", only on change
    JsonDocument shadow;
    shadow["data"] = status.as<JsonObjectConst>();
    publishJson(TOPIC_SHADOW, shadow);
    Serial.println("status   " + kv);
  }
  lastStatusKey = key;
  tStatusPub    = millis();
}

// "<id>,OK,<k=v...>"  or  "<id>,ERR,<CODE>,<k=v...>"
void handleRes(const String &rest) {
  String p[3];
  int n = splitCsv(rest, p, 3);
  JsonDocument res;
  if (isNumber(p[0])) res["id"] = p[0].toInt();
  else                res["id"] = p[0];

  if (n >= 2 && p[1] == "OK") {
    res["ok"] = true;
    if (n == 3) addFields(res.as<JsonObject>(), p[2]);
  } else {
    res["ok"] = false;
    if (n == 3) {
      String q[2];
      int m = splitCsv(p[2], q, 2);
      res["error"] = q[0];
      if (m == 2) addFields(res.as<JsonObject>(), q[1]);
    }
  }
  publishJson(TOPIC_RES, res);
}

// "ARMED"  or  "TRIP,BEAM"
void publishEvent(const String &rest) {
  String p[2];
  int n = splitCsv(rest, p, 2);
  JsonDocument evt;
  evt["type"] = p[0];
  if (n == 2) evt["cause"] = p[1];
  publishJson(TOPIC_EVENT, evt);
  Serial.println("event    " + rest + (mqtt.connected() ? "" : "  (offline, not sent)"));
}

void flushLog() {
  if (logCount == 0) return;
  JsonDocument doc;
  JsonArray lines = doc["lines"].to<JsonArray>();
  for (int i = 0; i < logCount; i++) lines.add(logLines[i]);
  publishJson(TOPIC_LOG, doc);
  logCount  = 0;
  tLogFlush = millis();
}

void handleLog(const String &text) {
  if (logCount >= LOG_MAX_LINES) flushLog();
  logLines[logCount++] = text;
}

void handleStmLine(const String &s) {
  if      (s.startsWith("STAT,")) handleStat(s.substring(5));
  else if (s.startsWith("RES,"))  { Serial.println("<- STM32  " + s); handleRes(s.substring(4)); }
  else if (s.startsWith("EVT,"))  publishEvent(s.substring(4));
  else if (s.startsWith("LOG,"))  handleLog(s.substring(4));
  else if (s == "STM,READY")      publishEvent("READY");
  else if (s.length())            Serial.println("?? STM32 " + s);   // unknown line
}

// ---------------------------------------------------------------- NETPIE -> STM32
void replyError(JsonVariantConst id, const char *error) {
  JsonDocument res;
  res["id"]    = id;
  res["ok"]    = false;
  res["error"] = error;
  publishJson(TOPIC_RES, res);
  Serial.printf("rejected request: %s\n", error);
}

// {"id":17,"cmd":"ARM"}  /  {"id":18,"cmd":"LASER","on":0}  ->  REQ,17,ARM  /  REQ,18,LASER,0
void onMqttMessage(char *topic, byte *payload, unsigned int len) {
  if (strcmp(topic, TOPIC_REQ) != 0) return;

  JsonDocument req;
  if (deserializeJson(req, payload, len)) { replyError(JsonVariantConst(), "BAD_JSON"); return; }

  JsonVariantConst id = req["id"];
  String idStr;
  if      (id.is<long>())        idStr = String(id.as<long>());
  else if (id.is<const char *>()) idStr = id.as<const char *>();

  String cmd = req["cmd"] | "";
  cmd.toUpperCase();

  if (!isToken(idStr, 10) || !isToken(cmd, 20)) { replyError(id, "BAD_REQUEST"); return; }

  String line = "REQ," + idStr + "," + cmd;
  JsonVariantConst on = req["on"];
  if (!on.isNull()) {
    if      (on.is<bool>())                                  line += on.as<bool>() ? ",1" : ",0";
    else if (on.is<int>() && (on.as<int>() == 0 || on.as<int>() == 1)) line += "," + String(on.as<int>());
    else { replyError(id, "BAD_ARG"); return; }
  }
  sendToStm(line);
}

// ---------------------------------------------------------------- connections
void mqttConnect() {
  Serial.print("NETPIE: connecting... ");
  if (mqtt.connect(NETPIE_CLIENT_ID, NETPIE_TOKEN, NETPIE_SECRET)) {
    Serial.println("OK");
    mqtt.subscribe(TOPIC_REQ);
    lastStatusKey = "";                        // publish status + shadow with the next STAT
    publishEvent("ONLINE");
  } else {
    int rc = mqtt.state();
    Serial.printf("failed (rc=%d)%s\n", rc,
                  (rc == 4 || rc == 5) ? " -> check Client ID / Token / Secret in secrets.h" : "");
  }
}

void keepConnected() {
  uint32_t now = millis();
  if (WiFi.status() != WL_CONNECTED) {
    if (wifiWasUp) { Serial.println("WiFi: lost, reconnecting..."); wifiWasUp = false; }
    if (now - tWifiTry > WIFI_RETRY_MS) { tWifiTry = now; WiFi.reconnect(); }
    return;
  }
  if (!wifiWasUp) {
    wifiWasUp = true;
    Serial.printf("WiFi: connected, IP %s, signal %d dBm\n",
                  WiFi.localIP().toString().c_str(), WiFi.RSSI());
  }
  if (!mqtt.connected() && now - tMqttTry > MQTT_RETRY_MS) {
    tMqttTry = now;
    mqttConnect();
  }
}

// ---------------------------------------------------------------- main
void setup() {
  Serial.begin(115200);                                         // USB to the PC
  Serial1.setRxBufferSize(1024);                                // room for STM32 lines while busy
  Serial1.begin(115200, SERIAL_8N1, STM_RX_PIN, STM_TX_PIN);    // UART to the STM32
  delay(1500);
  Serial.println("\n=== Tripwire NETPIE bridge ===");

  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  Serial.printf("WiFi: connecting to \"%s\"...\n", WIFI_SSID);

  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(onMqttMessage);
  mqtt.setBufferSize(MQTT_BUF);
  mqtt.setSocketTimeout(5);                    // don't block long when NETPIE is unreachable
  tWifiTry = millis();
  tMqttTry = millis() - MQTT_RETRY_MS;         // try MQTT as soon as WiFi is up
}

void loop() {
  keepConnected();
  mqtt.loop();                                 // receive requests, keep the connection alive

  while (Serial1.available()) {                // STM32 -> lines
    char c = (char)Serial1.read();
    if (c == '\n') { handleStmLine(stmLine); stmLine = ""; }
    else if (c != '\r' && stmLine.length() < 200) stmLine += c;
  }

  while (Serial.available()) {                 // PC (testing) -> STM32 as-is
    char c = (char)Serial.read();
    if (c == '\n' || c == '\r') { usbLine.trim(); if (usbLine.length()) sendToStm(usbLine); usbLine = ""; }
    else usbLine += c;
  }

  if (logCount && millis() - tLogFlush >= LOG_FLUSH_MS) flushLog();
}
