// ESP32 Wi-Fi HTTP sketch - sends button presses straight to the Cafe Waiter backend
#include <WiFi.h>
#include <HTTPClient.h>

const char* WIFI_SSID = "YOUR_WIFI_SSID";
const char* WIFI_PASS = "YOUR_WIFI_PASSWORD";
const char* SERVER_URL = "http://192.168.1.100:3001/api/request"; // Replace with your PC's LAN IP
const char* TABLE_ID = "T1";

#define WAITER  18
#define BILL    19
#define MANAGER 21
#define FOOD    22

const unsigned long DEBOUNCE_MS = 60;

struct ButtonPin {
  uint8_t pin;
  const char* category;
  int lastReading;
  int stableState;
  unsigned long lastChangeMs;
};

ButtonPin buttons[] = {
  { WAITER,  "waiter",  HIGH, HIGH, 0 },
  { BILL,    "bill",    HIGH, HIGH, 0 },
  { MANAGER, "manager", HIGH, HIGH, 0 },
  { FOOD,    "food",    HIGH, HIGH, 0 },
};

void sendButtonEvent(const char* category) {
  Serial.print("EVENT:");
  Serial.print(TABLE_ID);
  Serial.print(":");
  Serial.println(category);

  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("Wi-Fi disconnected, skipping HTTP POST");
    return;
  }

  HTTPClient http;
  http.begin(SERVER_URL);
  http.addHeader("Content-Type", "application/json");
  String body = String("{\"table\":\"") + TABLE_ID + "\",\"category\":\"" + category + "\"}";
  int code = http.POST(body);
  Serial.print("HTTP status: ");
  Serial.println(code);
  http.end();
}

void setup() {
  Serial.begin(115200);
  delay(1000);

  for (auto& b : buttons) {
    pinMode(b.pin, INPUT_PULLUP);
  }

  WiFi.begin(WIFI_SSID, WIFI_PASS);
  Serial.print("Connecting to Wi-Fi");
  while (WiFi.status() != WL_CONNECTED) {
    delay(400);
    Serial.print(".");
  }
  Serial.println();
  Serial.print("Connected! IP: ");
  Serial.println(WiFi.localIP());
}

void loop() {
  unsigned long now = millis();
  for (auto& b : buttons) {
    int reading = digitalRead(b.pin);
    if (reading != b.lastReading) {
      b.lastChangeMs = now;
      b.lastReading = reading;
    }
    if ((now - b.lastChangeMs) >= DEBOUNCE_MS && reading != b.stableState) {
      b.stableState = reading;
      if (b.stableState == LOW) {
        sendButtonEvent(b.category);
      }
    }
  }
  delay(10);
}
