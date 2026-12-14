/*
  ============================  MEMBER 2  ============================
s
*/

// ---------------- SENSORS: sensor readers (load cells, temperature, RPM, distance) + loadCalibrations ----------------
// ======================= SENSOR READING ===========================
void readLoadCells() {
  if (upperScale.is_ready()) {
    float v = upperScale.get_units(1);
    upperG = upperFirst ? v : 0.6f * upperG + 0.4f * v;
    upperFirst = false; lastUpperOk = millis();
  }
  if (lowerScale.is_ready()) {
    float v = lowerScale.get_units(1);
    lowerG = lowerFirst ? v : 0.6f * lowerG + 0.4f * v;
    lowerFirst = false; lastLowerOk = millis();
  }
}
float deadband(float g) { return (fabsf(g) < ZERO_DEADBAND_G) ? 0.0f : g; }

void readTemperature() {
  unsigned long now = millis();
  if (!tempPending && now - tempReqMs >= 1000) {
    tempSensor.requestTemperatures();
    tempReqMs = now; tempPending = true;
  } else if (tempPending && now - tempReqMs >= 800) {
    float t = tempSensor.getTempCByIndex(0);
    tempC = (t == DEVICE_DISCONNECTED_C) ? NAN : t;
    tempPending = false;
  }
}

void readRpm() {
  unsigned long now = millis();
  unsigned long dt = now - lastRpmMs;
  if (dt >= 1000) {
    uint32_t e = sEdges[S_RPM];
    uint32_t delta = e - lastRpmEdges;
    lastRpmEdges = e;
    rpmValue = (delta / 2.0f) * 60000.0f / ((float)dt * RPM_PULSES_PER_REV);
    lastRpmMs = now;
  }
}

void readDistance() {
#if USE_HCSR04
  if (millis() - lastDistMs < 500) return;
  if (doorPos != doorTarget) return;          // pulseIn blocks: skip while the door moves
  lastDistMs = millis();
  digitalWrite(PIN_TRIG, LOW);  delayMicroseconds(3);
  digitalWrite(PIN_TRIG, HIGH); delayMicroseconds(10);
  digitalWrite(PIN_TRIG, LOW);
  unsigned long d = pulseIn(PIN_ECHO, HIGH, 30000);
  float cm = d ? (d * 0.0343f) / 2.0f : NAN;
  distCm = (isnan(cm) || cm < 2 || cm > 400) ? NAN : cm * usFactor;
#endif
}

// import calibrations saved by your test sketches
void loadCalibrations() {
  float uf = prefs.getFloat("upScl", 0);
  if (uf == 0) {
    Preferences t;
    t.begin("hx711", true);
    uf = t.getFloat("cal_factor", 227.1625f);
    t.end();
    if (uf < 0) uf = -uf;                              // same normalising as HX711_Signed_Calibration
    if (fabsf(uf) < 0.001f) uf = 227.1625f;
  }
  upperScale.set_scale(uf);
  upperCal = true;

  float lf = prefs.getFloat("loScl", 0);
  if (lf == 0) {
    Preferences t;
    t.begin("lowerhx", true);
    lf = t.getFloat("factor", 1.0f);
    t.end();
    if (lf == 1.0f) lf = 0;                            // 1.0 = never calibrated
  }
  if (lf != 0) { lowerScale.set_scale(lf); lowerCal = true; }
  else         { lowerScale.set_scale(1.0f); lowerCal = false; }

  Preferences u;
  u.begin("ultrasonic", true);
  usFactor = u.getFloat("factor", 1.0f);
  u.end();
  if (usFactor <= 0) usFactor = 1.0f;
}

// ---------------- ACTUATORS: water pump ON/OFF ----------------
void pumpStart() {
  digitalWrite(PIN_PUMP_IN3, pumpFwd ? HIGH : LOW);
  digitalWrite(PIN_PUMP_IN4, pumpFwd ? LOW : HIGH);
  pumpOn = true;
}
void pumpStop() { digitalWrite(PIN_PUMP_IN3, LOW); digitalWrite(PIN_PUMP_IN4, LOW); pumpOn = false; }

// ---------------- MACHINE: stopMachine + raiseFault ----------------
// ======================= MACHINE CONTROL ==========================
void stopMachine(const String &reason) {
  relayMotorOff();
  pumpStop();
  doorTarget = 0;               // STOP always closes the door
  running = false;
  lastMsg = reason;
}

void raiseFault(const String &reason) {
  faultText = reason;
  stopMachine("FAULT: " + reason);
}

// ---------------- UI: text dashboard (printStatusText) + HELP list ----------------
void printStatusText() {
  Serial.println(F("\n========= COCONUT MILK MACHINE DASHBOARD ========="));
  Serial.printf("Upper load cell (scrap): %.1f g  [%s | %s]\n", deadband(upperG),
                upperConnected() ? "connected" : "NO SIGNAL", upperCal ? "calibrated" : "NOT calibrated");
  Serial.printf("Lower load cell (milk) : %.1f g  [%s | %s]\n", deadband(milkG()),
                lowerConnected() ? "connected" : "NO SIGNAL", lowerCal ? "calibrated" : "NOT calibrated");
  if (isnan(tempC)) Serial.println(F("Temperature            : -- C"));
  else Serial.printf("Temperature            : %.1f C\n", tempC);
  Serial.printf("Motor RPM              : %.0f (RPM IR: %s)\n", rpmValue, rpmPulsesSeen() ? "pulses" : "no pulses");
  Serial.printf("Mode                   : %s (pump %lu s)\n", mode == MODE_LOW ? "LOW" : "HIGH",
                (mode == MODE_LOW ? PUMP_LOW_MS : PUMP_HIGH_MS) / 1000);
  Serial.printf("Cycle step             : %s\n", phaseText());
  Serial.printf("775 motor              : %s\n", motorOn ? "ON" : "OFF");
  Serial.printf("Water pump             : %s\n", pumpOn ? "ON" : "OFF");
  Serial.printf("Door stepper           : %s (%d/%d) mode %s\n", doorText(), doorPos, DOOR_STEPS, doorModeText());
  Serial.printf("Coconut scrap IR       : %s\n", coconutDetected() ? "Detected" : "Not detected");
  Serial.printf("Float                  : %s\n", waterAvailable() ? "Water available" : "Empty");
  Serial.printf("Vibration              : %s\n", vibrationDetected() ? "Detected" : "Normal");
#if USE_HCSR04
  if (isnan(distCm)) Serial.println(F("Distance (HC-SR04)     : no echo"));
  else Serial.printf("Distance (HC-SR04)     : %.1f cm\n", distCm);
#endif
  Serial.printf("Fault                  : %s\n", faultText.length() ? faultText.c_str() : "None");
  Serial.printf("Message                : %s\n", lastMsg.c_str());
  Serial.printf("Live updates           : %s\n", liveOn ? "ON" : "PAUSED (send LIVE ON)");
  Serial.println(F("==================================================="));
}

// ======================= COMMANDS =================================
void printHelp() {
  Serial.println(F("\nCOMMANDS"));
  Serial.println(F("  STATUS | JSON | RAW        snapshots (RAW = sensor levels + edge counts)"));
  Serial.println(F("  LIVE ON [ms] | LIVE OFF    live updates (PAUSED until LIVE ON)"));
  Serial.println(F("  FORMAT TEXT|JSON"));
  Serial.println(F("  MODE LOW|HIGH              pump 15 s / 30 s (idle only)"));
  Serial.println(F("  START | STOP | CLEAR"));
  Serial.println(F("  DOOR AUTO|MANUAL           door mode"));
  Serial.println(F("  DOOR OPEN|CLOSE            manual door move (any time)"));
  Serial.println(F("  LEARN                      learn coconut IR + vibration idle level"));
  Serial.println(F("  INVERT COCONUT|VIB|FLOAT|PUMP"));
  Serial.println(F("  TARE UPPER|LOWER | CAL UPPER|LOWER <grams>"));
  Serial.println(F("  TEST PUMP ON|OFF | TEST MOTOR ON|OFF   (idle only)"));
}
