/*
 * Digital Queue Automation System — Karnataka Municipal Corporation
 * ESP32 Counter Display & Audio Announcement Firmware
 *
 * Hardware:
 * - ESP32 DevKit v1
 * - 0.96" SSD1306 I2C OLED Display (Address 0x3C, SDA=GPIO21, SCL=GPIO22)
 * - Active Piezo Buzzer / Audio Trigger Pin (GPIO25)
 * - Optional Status LED (GPIO2 - built-in)
 *
 * Required Arduino Libraries:
 * - WiFi (ESP32 core)
 * - HTTPClient (ESP32 core)
 * - Wire (ESP32 core)
 * - Adafruit GFX Library
 * - Adafruit SSD1306
 * - ArduinoJson (v7.x)
 */

#include <WiFi.h>
#include <HTTPClient.h>
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <ArduinoJson.h>

// ===================== CONFIGURATION =====================
// Replace with your local Wi-Fi and deployed portal URL
const char* WIFI_SSID     = "YOUR_WIFI_SSID";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";

// Base URL of the Digital Queue Automation System (no trailing slash)
const char* SERVER_URL    = "https://your-portal-url.example.com";

// Provisioned in Admin Dashboard -> IoT Devices
const char* DEVICE_CODE   = "ESP32-MYS-C1";
const char* DEVICE_KEY    = "REPLACE_WITH_PROVISIONED_DEVICE_KEY";

// ===================== HARDWARE PINS =====================
#define SCREEN_WIDTH    128
#define SCREEN_HEIGHT   64
#define OLED_RESET      -1
#define OLED_ADDR       0x3C
#define BUZZER_PIN      25
#define STATUS_LED_PIN  2

// Polling intervals (milliseconds)
const unsigned long TOKEN_POLL_INTERVAL_MS     = 3000;
const unsigned long HEARTBEAT_INTERVAL_MS      = 30000;

Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, OLED_RESET);

unsigned long lastTokenPoll = 0;
unsigned long lastHeartbeat = 0;
String lastAnnouncedToken = "";
int lastCallCount = -1;

// ===================== AUDIO HELPER =====================
void playChime(bool isRecall) {
  int pulses = isRecall ? 3 : 2;
  for (int i = 0; i < pulses; i++) {
    digitalWrite(BUZZER_PIN, HIGH);
    delay(140);
    digitalWrite(BUZZER_PIN, LOW);
    delay(110);
  }
}

// ===================== OLED RENDERERS =====================
void renderStatusScreen(const char* line1, const char* line2) {
  display.clearDisplay();
  display.setTextColor(SSD1306_WHITE);
  display.setTextSize(1);
  display.setCursor(0, 0);
  display.println("KARNATAKA MUNICIPAL");
  display.drawLine(0, 10, 127, 10, SSD1306_WHITE);

  display.setCursor(0, 22);
  display.println(line1);
  display.setCursor(0, 38);
  display.println(line2);
  display.display();
}

void renderTokenScreen(
  const String& counterCode,
  const String& tokenNumber,
  const String& status,
  const String& nextToken,
  int waitingCount
) {
  display.clearDisplay();
  display.setTextColor(SSD1306_WHITE);

  // Header bar
  display.fillRect(0, 0, 128, 13, SSD1306_WHITE);
  display.setTextColor(SSD1306_BLACK);
  display.setTextSize(1);
  display.setCursor(3, 3);
  display.print("CTR: ");
  display.print(counterCode);
  display.setCursor(86, 3);
  display.print("W:");
  display.print(waitingCount);

  // Main token display
  display.setTextColor(SSD1306_WHITE);
  display.setTextSize(2);
  display.setCursor(4, 20);
  if (tokenNumber.length() > 0) {
    display.print(tokenNumber);
  } else {
    display.print("IDLE");
  }

  // Status line
  display.setTextSize(1);
  display.setCursor(4, 42);
  display.print("STATUS: ");
  display.print(status);

  // Footer next token
  display.drawLine(0, 52, 127, 52, SSD1306_WHITE);
  display.setCursor(4, 55);
  display.print("NEXT: ");
  display.print(nextToken.length() > 0 ? nextToken : "--");

  display.display();
}

// ===================== WIFI MANAGEMENT =====================
void ensureWiFiConnected() {
  if (WiFi.status() == WL_CONNECTED) {
    return;
  }

  digitalWrite(STATUS_LED_PIN, LOW);
  renderStatusScreen("Connecting WiFi...", WIFI_SSID);

  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  int attempts = 0;
  while (WiFi.status() != WL_CONNECTED && attempts < 30) {
    delay(500);
    attempts++;
  }

  if (WiFi.status() == WL_CONNECTED) {
    digitalWrite(STATUS_LED_PIN, HIGH);
    renderStatusScreen("WiFi Connected", WiFi.localIP().toString().c_str());
    delay(800);
  } else {
    renderStatusScreen("WiFi Offline", "Retrying...");
  }
}

// ===================== API CALLS =====================
void sendHeartbeat() {
  if (WiFi.status() != WL_CONNECTED) return;

  HTTPClient http;
  String url = String(SERVER_URL) + "/api/iot/heartbeat";
  http.begin(url);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Code", DEVICE_CODE);
  http.addHeader("X-Device-Key", DEVICE_KEY);

  JsonDocument payload;
  payload["firmwareVersion"] = "1.0.0";
  payload["ipAddress"] = WiFi.localIP().toString();
  payload["rssi"] = WiFi.RSSI();
  payload["uptimeSeconds"] = millis() / 1000;

  String body;
  serializeJson(payload, body);

  int httpCode = http.POST(body);
  if (httpCode > 0) {
    Serial.printf("[Heartbeat] HTTP %d\n", httpCode);
  } else {
    Serial.printf("[Heartbeat] Error: %s\n", http.errorToString(httpCode).c_str());
  }
  http.end();
}

int consecutiveFailures = 0;
bool wasOffline = false;

void pollCurrentToken() {
  if (WiFi.status() != WL_CONNECTED) {
    wasOffline = true;
    renderStatusScreen("OFFLINE MODE", "Reconnecting WiFi...");
    return;
  }

  HTTPClient http;
  String url = String(SERVER_URL) + "/api/iot/current-token";
  http.setTimeout(5000);
  http.begin(url);
  http.addHeader("X-Device-Code", DEVICE_CODE);
  http.addHeader("X-Device-Key", DEVICE_KEY);

  int httpCode = http.GET();
  if (httpCode == 200) {
    if (wasOffline || consecutiveFailures > 0) {
      // Network recovered: immediately synchronize heartbeat & token state
      sendHeartbeat();
      wasOffline = false;
      consecutiveFailures = 0;
    }
    String response = http.getString();
    JsonDocument doc;
    DeserializationError err = deserializeJson(doc, response);
    if (!err) {
      String counterCode  = doc["counterCode"] | "C-01";
      String tokenNumber  = doc["currentToken"]["tokenNumber"] | "";
      String status       = doc["currentToken"]["status"] | "WAITING";
      int callCount       = doc["currentToken"]["callCount"] | 0;
      String nextToken    = doc["nextTokenNumber"] | "";
      int waitingCount    = doc["waitingCount"] | 0;

      renderTokenScreen(counterCode, tokenNumber, status, nextToken, waitingCount);

      if (tokenNumber.length() > 0 &&
          (tokenNumber != lastAnnouncedToken || callCount != lastCallCount)) {
        bool isRecall = (tokenNumber == lastAnnouncedToken && callCount > lastCallCount);
        playChime(isRecall);
        lastAnnouncedToken = tokenNumber;
        lastCallCount = callCount;
      }
    }
  } else if (httpCode == 401 || httpCode == 403) {
    renderStatusScreen("Auth Error", "Check Device Key");
  } else {
    consecutiveFailures++;
    wasOffline = true;
    Serial.printf("[Poll] HTTP %d (failure #%d)\n", httpCode, consecutiveFailures);
    if (consecutiveFailures >= 3) {
      renderStatusScreen("SERVER OFFLINE", "Retrying Sync...");
    }
  }

  http.end();
}

// ===================== SETUP & LOOP =====================
void setup() {
  Serial.begin(115200);
  pinMode(BUZZER_PIN, OUTPUT);
  pinMode(STATUS_LED_PIN, OUTPUT);
  digitalWrite(BUZZER_PIN, LOW);
  digitalWrite(STATUS_LED_PIN, LOW);

  Wire.begin(21, 22);
  if (!display.begin(SSD1306_SWITCHCAPVCC, OLED_ADDR)) {
    Serial.println("SSD1306 allocation failed");
    for (;;) delay(1000);
  }

  renderStatusScreen("Digital Queue", "Booting ESP32...");
  delay(800);

  ensureWiFiConnected();
  sendHeartbeat();
  pollCurrentToken();
}

void loop() {
  ensureWiFiConnected();

  unsigned long now = millis();
  if (now - lastHeartbeat >= HEARTBEAT_INTERVAL_MS) {
    lastHeartbeat = now;
    sendHeartbeat();
  }

  // Exponential backoff up to 15s during transient server failures
  unsigned long backoffInterval = TOKEN_POLL_INTERVAL_MS * min(5, max(1, consecutiveFailures + 1));
  if (now - lastTokenPoll >= backoffInterval) {
    lastTokenPoll = now;
    pollCurrentToken();
  }

  delay(100);
}
