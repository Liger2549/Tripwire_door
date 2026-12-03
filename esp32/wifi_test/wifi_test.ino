// wifi_test.ino - ESP32-S3 WiFi test (no STM32 needed)
//
// Runs 4 checks once at start-up and prints the results (Serial Monitor, 115200):
//   [1] scan nearby WiFi networks   -> proves the WiFi radio works
//   [2] connect to your WiFi        -> proves SSID/password are right
//   [3] HTTP GET example.com        -> proves real internet access
//   [4] open TCP port 1883 on NETPIE -> proves MQTT (the cloud step) won't be blocked
//
// Before uploading: copy secrets_example.h -> secrets.h and fill in your WiFi.
// secrets.h is in .gitignore, so your password never goes to the public repo.

#include <WiFi.h>
#include <HTTPClient.h>
#include "secrets.h"     // defines WIFI_SSID and WIFI_PASS

void scanNetworks() {
  Serial.println("\n[1] Scanning WiFi networks...");
  int n = WiFi.scanNetworks();
  if (n <= 0) {
    Serial.println("  No networks found (board/antenna problem?)");
    return;
  }
  for (int i = 0; i < n; i++) {
    Serial.printf("  %2d) %-32s RSSI %4d dBm  ch %2d  %s\n",
                  i + 1, WiFi.SSID(i).c_str(), WiFi.RSSI(i), WiFi.channel(i),
                  WiFi.encryptionType(i) == WIFI_AUTH_OPEN ? "open" : "secured");
  }
  WiFi.scanDelete();
}

bool connectWiFi() {
  Serial.printf("\n[2] Connecting to \"%s\"", WIFI_SSID);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  unsigned long t0 = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - t0 < 20000) {
    delay(500);
    Serial.print(".");
  }
  if (WiFi.status() != WL_CONNECTED) {
    Serial.printf("\n  FAILED (status %d). Check SSID/password; ESP32 supports 2.4 GHz only.\n",
                  (int)WiFi.status());
    return false;
  }
  Serial.printf("\n  OK  IP = %s   signal = %d dBm\n",
                WiFi.localIP().toString().c_str(), WiFi.RSSI());
  return true;
}

void testInternet() {
  Serial.println("\n[3] Internet test: HTTP GET http://example.com");
  HTTPClient http;
  http.begin("http://example.com");
  int code = http.GET();
  if (code > 0) Serial.printf("  OK  HTTP %d (200 = success)\n", code);
  else          Serial.printf("  FAILED: %s\n", http.errorToString(code).c_str());
  http.end();
}

void testNetpiePort() {
  Serial.println("\n[4] NETPIE MQTT port test: broker.netpie.io:1883");
  WiFiClient client;
  if (client.connect("broker.netpie.io", 1883, 5000)) {
    Serial.println("  OK  port 1883 reachable -> MQTT to NETPIE will work");
    client.stop();
  } else {
    Serial.println("  FAILED  this network may block port 1883 -> try a phone hotspot");
  }
}

void setup() {
  Serial.begin(115200);
  delay(1500);                       // give the Serial Monitor time to open
  Serial.println("\n=== ESP32-S3 WiFi test ===");

  WiFi.mode(WIFI_STA);               // station mode = join an existing WiFi
  WiFi.disconnect();
  delay(100);

  scanNetworks();
  if (connectWiFi()) {
    testInternet();
    testNetpiePort();
  }
  Serial.println("\nDone. Press RESET on the ESP32 to run again.");
}

void loop() {
  // Every 5 s: show we're still connected and the signal strength
  static unsigned long t = 0;
  if (millis() - t > 5000) {
    t = millis();
    if (WiFi.status() == WL_CONNECTED) Serial.printf("still connected, signal = %d dBm\n", WiFi.RSSI());
    else                               Serial.println("not connected");
  }
}
