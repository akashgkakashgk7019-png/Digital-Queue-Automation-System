# ESP32 IoT Counter Display & Audio Unit

This folder contains the ESP32 firmware for the **Digital Queue Automation System** counter display module. Each unit connects to the municipal office Wi-Fi network, authenticates using a provisioned device code and API key, polls its assigned counter's live token state, updates an I2C SSD1306 OLED screen, and triggers an audible chime whenever a new token is called or recalled.

## Hardware Wiring (ESP32 DevKit v1)

| Component | Pin | ESP32 GPIO | Notes |
| --- | --- | --- | --- |
| SSD1306 0.96" OLED | VCC | 3.3V | Power supply |
| SSD1306 0.96" OLED | GND | GND | Common ground |
| SSD1306 0.96" OLED | SDA | GPIO 21 | I2C Data (`0x3C`) |
| SSD1306 0.96" OLED | SCL | GPIO 22 | I2C Clock |
| Active Piezo Buzzer / Audio Trigger | Signal (+) | GPIO 25 | Plays double chime on call, triple chime on recall |
| Active Piezo Buzzer / Audio Trigger | GND (-) | GND | Common ground |
| Wi-Fi Status LED | Built-in | GPIO 2 | Solid ON when Wi-Fi connected |

## Provisioning a Device

1. Sign in to the **Admin Dashboard** and open **IoT Devices**.
2. Register a new ESP32 device for a Municipal Office and Counter (e.g., `ESP32-MYS-C1`).
3. Copy the one-time generated **Device API Key** (stored only as a SHA-256 hash on the server).
4. Open `/iot/esp32_firmware/esp32_token_display.ino` in the Arduino IDE.
5. Install the required libraries via Library Manager:
   - `Adafruit GFX Library`
   - `Adafruit SSD1306`
   - `ArduinoJson` (v7.x)
6. Update `WIFI_SSID`, `WIFI_PASSWORD`, `SERVER_URL`, `DEVICE_CODE`, and `DEVICE_KEY`, then upload to the ESP32 board.

## IoT REST Endpoints

- `POST /api/iot/heartbeat` — Updates device online status, firmware version, RSSI, and IP address.
- `GET /api/iot/current-token` — Returns the currently serving/called token, call count, waiting queue depth, and next queued token for the device's bound counter.

Both endpoints require the following request headers:
- `X-Device-Code`: Registered device code
- `X-Device-Key`: Provisioned secret API key

## Hardware-Free Simulation Mode

If physical ESP32 hardware is not connected during demonstration, open the **Employee Dashboard** or **Admin Dashboard -> IoT Devices** tab to view the **Live ESP32 OLED Simulator**, which mirrors Socket.IO real-time token updates and speaks bilingual English/Kannada announcements via the Web Speech API.
