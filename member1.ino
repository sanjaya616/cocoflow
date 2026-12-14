
#include <Arduino.h>
#include <stdint.h>
#include <HX711.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <Preferences.h>


// ======================= OPTIONS ==================================
#define USE_HCSR04          true     // tested in your 2IR.ino
#define USE_SAFETY_FEEDBACK false
#define REQUIRE_CALIBRATION true
#define AUTO_TARE_ON_BOOT   true     // like your test sketches (platforms must be empty)

// ======================= PIN MAP ==================================
const int PIN_UP_DT = 16, PIN_UP_SCK = 17;
const int PIN_LO_DT = 21, PIN_LO_SCK = 22;
const int PIN_COCONUT = 34;   // input only, no internal pull-up
const int PIN_RPM     = 39;   // input only, no internal pull-up
const int PIN_VIB     = 36;   // input only, no internal pull-up
const int PIN_FLOAT   = 27;
const int PIN_DS18B20 = 13;
const int PIN_RELAY   = 18;
const int PIN_PUMP_IN3 = 26;
const int PIN_PUMP_IN4 = 33;
const int PIN_STEP = 14;
const int PIN_DIR  = 4;
const int PIN_TRIG = 25;
const int PIN_ECHO = 23;      // through voltage divider
const int PIN_ESTOP_FB  = 32;
const int PIN_SAFETY_FB = 35;

const int RPM_PULSES_PER_REV = 1;
const int FB_OK_LEVEL = HIGH;

// ======================= MACHINE SETTINGS =========================
const unsigned long PUMP_LOW_MS   = 15000;
const unsigned long PUMP_HIGH_MS  = 30000;
const unsigned long DOOR_DELAY_MS = 5000;
const float         MILK_TARGET_G = 100.0;
const unsigned long MILK_CONFIRM_MS = 300;   // reading must stay >= target this long
const int           DOOR_STEPS    = 100;
const unsigned long STEP_DELAY_US = 3000;
const float         ZERO_DEADBAND_G = 1.0f;

// ======================= INTERRUPT SENSORS ========================
enum { S_COCONUT = 0, S_RPM = 1, S_VIB = 2, S_COUNT = 3 };
const int         SENSOR_PIN[S_COUNT]  = { PIN_COCONUT, PIN_RPM, PIN_VIB };
const char* const SENSOR_NAME[S_COUNT] = { "Coconut IR", "RPM IR", "Vibration" };

const unsigned long COCONUT_HOLD_MS = 500;
const unsigned long VIB_HOLD_MS     = 2000;
const unsigned long RPM_SEEN_MS     = 1500;

enum Mode { MODE_LOW, MODE_HIGH };

uint32_t sDebounceUs[S_COUNT] = { 2000, 300, 200 };   // DRAM: used inside the ISR
volatile uint32_t sEdges[S_COUNT]      = { 0, 0, 0 };
volatile uint32_t sLastEdgeMs[S_COUNT] = { 0, 0, 0 };
volatile uint32_t sLastEdgeUs[S_COUNT] = { 0, 0, 0 };
bool sUnstable[S_COUNT] = { false, false, false };

// polarity (saved in flash, changeable from the dashboard)
bool coconutActiveHigh = false;  // IR module output LOW when object seen (unverified)
bool vibActiveHigh     = false;  // SW-420: LOW = vibration (from vib.ino)
bool floatHighIsWater  = true;   // latest notes: HIGH = water available
bool pumpFwd           = true;   // true: ON = IN3 HIGH / IN4 LOW (from water.ino)

HX711 upperScale, lowerScale;
OneWire oneWire(PIN_DS18B20);
DallasTemperature tempSensor(&oneWire);
Preferences prefs;

Mode mode = MODE_LOW;

bool running = false, motorOn = false, pumpOn = false;
bool doorOpenIssued = false, milkReached = false;
bool doorAuto = true;              // user's door mode: AUTO / MANUAL
bool doorAutoSuspended = false;    // manual override during this run
unsigned long runStartMs = 0, pumpEndMs = 0;
float lowerBaseline = 0;
bool milkAboveActive = false;
unsigned long milkAboveSince = 0;

int  doorPos = 0, doorTarget = 0;
bool stepHigh = false, stepDirOpen = false;
unsigned long lastStepUs = 0;

float upperG = 0, lowerG = 0, tempC = NAN, distCm = NAN, usFactor = 1.0f;
bool upperFirst = true, lowerFirst = true;
unsigned long lastUpperOk = 0, lastLowerOk = 0;
bool upperCal = false, lowerCal = false;
float rpmValue = 0;
uint32_t lastRpmEdges = 0;
unsigned long lastRpmMs = 0, tempReqMs = 0, lastDistMs = 0;
bool tempPending = false;

String faultText = "";
String lastMsg = "Ready";

bool liveOn = false, jsonFormat = false;
unsigned long liveIntervalMs = 500, lastLiveMs = 0;

// Function prototypes grouped by area
// =================== sensors ===================
void sensorsBegin();
bool waterAvailable();
bool recentEdge(int s, unsigned long holdMs);
bool coconutDetected();
bool vibrationDetected();
bool rpmPulsesSeen();
bool upperConnected();
bool lowerConnected();
bool pinUnstable(int pin);
void resetSensorCounters(int s);
void readLoadCells();
float deadband(float g);
void readTemperature();
void readRpm();
void readDistance();
void saveSensorPolarity();
String learnSensors();
String invertSetting(const String &which);
void saveScale(bool upper);
String doTare(bool upper);
String doCalibrate(bool upper, float grams);
void loadCalibrations();

// =================== actuators ===================
void actuatorsBegin();
void relayMotorOn();
void relayMotorOff();
void pumpStart();
void pumpStop();
bool doorActive();
const char* doorText();
const char* doorModeText();
void stepperService();
void doorCommand(bool open);

// =================== machine control ===================
float milkG();
const char* phaseText();
void stopMachine(const String &reason);
void raiseFault(const String &reason);
String startMachine();
void machineService();

// =================== serial UI ===================
void jsonFloat(const char *key, float v, int dec = 1);
const char* tf(bool b);
void printRaw();
void printStatusText();
void printStatusJson();
void printStatus();
void liveService();
void printHelp();
void ack(const String &s);
void nack(const String &s);
void handleCommand(String line);
void serialService();

// ---------------- SENSORS: detection helpers (ISR, water/coconut/vibration/RPM checks, connection checks) ----------------
void IRAM_ATTR sensorISR(void *arg) {
  int i = (int)(intptr_t)arg;
  uint32_t us = micros();
  if (us - sLastEdgeUs[i] < sDebounceUs[i]) return;
  sLastEdgeUs[i] = us;
  sEdges[i] = sEdges[i] + 1;
  sLastEdgeMs[i] = millis();
}

bool waterAvailable() { return (digitalRead(PIN_FLOAT) == HIGH) == floatHighIsWater; }

bool recentEdge(int s, unsigned long holdMs) {
  return sEdges[s] > 0 && (millis() - sLastEdgeMs[s]) < holdMs;
}
bool coconutDetected() {
  return ((digitalRead(PIN_COCONUT) == HIGH) == coconutActiveHigh) || recentEdge(S_COCONUT, COCONUT_HOLD_MS);
}
bool vibrationDetected() {
  return ((digitalRead(PIN_VIB) == HIGH) == vibActiveHigh) || recentEdge(S_VIB, VIB_HOLD_MS);
}
bool rpmPulsesSeen() { return recentEdge(S_RPM, RPM_SEEN_MS); }
bool upperConnected() { return millis() - lastUpperOk < 2000; }
bool lowerConnected() { return millis() - lastLowerOk < 2000; }

bool pinUnstable(int pin) {
  int hi = 0;
  for (int k = 0; k < 60; k++) { hi += digitalRead(pin); delayMicroseconds(300); }
  return hi > 5 && hi < 55;
}
void resetSensorCounters(int s) { sEdges[s] = 0; sLastEdgeMs[s] = 0; }

// ---------------- ACTUATORS: 775 motor relay ON/OFF ----------------
void relayMotorOn() {
  digitalWrite(PIN_RELAY, LOW);     // preload LOW first (as in your relay test)
  pinMode(PIN_RELAY, OUTPUT);
  motorOn = true;
}
void relayMotorOff() { pinMode(PIN_RELAY, INPUT); motorOn = false; }

// ---------------- MACHINE: milk weight + cycle phase text ----------------
float milkG() { return running ? (lowerG - lowerBaseline) : lowerG; }

const char* phaseText() {
  if (!running) return faultText.length() ? "FAULT" : "IDLE";
  if (!doorActive()) return "RUNNING (door manual)";
  if (!doorOpenIssued) return "MIXING - door opens in 5 s";
  if (!milkReached) return (doorPos < DOOR_STEPS) ? "DOOR OPENING" : "COLLECTING MILK";
  return (doorPos > 0) ? "DOOR CLOSING" : "MILK DONE - motor ON, press STOP";
}

// ---------------- UI: dashboard helpers: jsonFloat, tf, RAW diagnostics, printStatus, LIVE updates ----------------
// ======================= DASHBOARD OUTPUT =========================
void jsonFloat(const char *key, float v, int dec) {
  Serial.printf("\"%s\":", key);
  if (isnan(v)) Serial.print("null"); else Serial.print(v, dec);
}
const char* tf(bool b) { return b ? "true" : "false"; }

void printRaw() {
  Serial.println(F("\n--- SENSOR DIAGNOSTICS ---"));
  for (int s = 0; s < S_COUNT; s++) {
    bool ah = (s == S_COCONUT) ? coconutActiveHigh : vibActiveHigh;
    Serial.printf("%-11s GPIO%-2d raw=%s edges=%lu last_edge=%s %s\n",
                  SENSOR_NAME[s], SENSOR_PIN[s], digitalRead(SENSOR_PIN[s]) ? "HIGH" : "LOW",
                  (unsigned long)sEdges[s],
                  sEdges[s] ? (String((millis() - sLastEdgeMs[s]) / 1000) + " s ago").c_str() : "never",
                  s == S_RPM ? "" : (ah ? "[detect = HIGH]" : "[detect = LOW]"));
    if (sUnstable[s]) Serial.println(F("   WARNING: pin unstable at boot (floating? check wiring/GND/pull-up)"));
  }
  Serial.printf("Float       GPIO%-2d raw=%s [water = %s] -> %s\n", PIN_FLOAT,
                digitalRead(PIN_FLOAT) ? "HIGH" : "LOW", floatHighIsWater ? "HIGH" : "LOW",
                waterAvailable() ? "water available" : "EMPTY");
  Serial.printf("Pump ON drive: IN3=%s IN4=%s\n", pumpFwd ? "HIGH" : "LOW", pumpFwd ? "LOW" : "HIGH");
#if USE_HCSR04
  if (isnan(distCm)) Serial.println(F("HC-SR04: NO ECHO"));
  else Serial.printf("HC-SR04: %.1f cm\n", distCm);
#endif
}

void printStatus() { if (jsonFormat) printStatusJson(); else printStatusText(); }

void liveService() {
  if (!liveOn) return;
  if (millis() - lastLiveMs < liveIntervalMs) return;
  lastLiveMs = millis();
  printStatus();
}
