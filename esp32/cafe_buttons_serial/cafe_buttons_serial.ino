// ESP32 USB Serial sketch (works directly with the Cafe Waiter Dashboard Serial Bridge)
// Also note: your existing polling sketch ("WAITER: 0 | BILL: 1 | ...") works without reflashing!

#define WAITER  18
#define BILL    19
#define MANAGER 21
#define FOOD    22

const char* TABLE_ID = "T1";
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

void setup() {
  Serial.begin(115200);
  delay(1000);

  for (auto& b : buttons) {
    pinMode(b.pin, INPUT_PULLUP);
  }

  Serial.println("================================");
  Serial.println(" ESP32 CAFE TABLE BUTTONS READY");
  Serial.println("================================");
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
        Serial.print("EVENT:");
        Serial.print(TABLE_ID);
        Serial.print(":");
        Serial.println(b.category);
      }
    }
  }
  delay(10);
}
