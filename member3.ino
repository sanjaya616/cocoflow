/*
  ============================  MEMBER 3  ============================
  Your share of every area:
   - SENSORS   : polarity settings (save, LEARN, INVERT) + sensorsBegin() start-up
   - ACTUATORS : door stepper motion (stepperService)
   - MACHINE   : startMachine
   - UI        : JSON dashboard, ACK/ERR replies, setup() and loop()
  Arduino joins member1 -> member2 -> member3 -> member4 in this order.
  ====================================================================
*/

// ---------------- SENSORS: polarity settings (save, LEARN, INVERT) + sensorsBegin() start-up ----------------
// ======================= SETUP COMMANDS ===========================
void saveSensorPolarity() {
  prefs.putBool("cocAH", coconutActiveHigh);
  prefs.putBool("vibAH", vibActiveHigh);
  prefs.putBool("floatHW", floatHighIsWater);
  prefs.putBool("pumpFwd", pumpFwd);
}

String learnSensors() {
  if (running) return "Stop machine first";
  coconutActiveHigh = (digitalRead(PIN_COCONUT) == LOW);   // idle level = "nothing detected"
  vibActiveHigh     = (digitalRead(PIN_VIB) == LOW);
  saveSensorPolarity();
  resetSensorCounters(S_COCONUT);
  resetSensorCounters(S_VIB);
  return "OK";
}

String invertSetting(const String &which) {
  if (running) return "Stop machine first";
  if      (which == "COCONUT") { coconutActiveHigh = !coconutActiveHigh; resetSensorCounters(S_COCONUT); }
  else if (which == "VIB")     { vibActiveHigh = !vibActiveHigh; resetSensorCounters(S_VIB); }
  else if (which == "FLOAT")   { floatHighIsWater = !floatHighIsWater; }
  else if (which == "PUMP")    { pumpFwd = !pumpFwd; }
  else return "INVERT COCONUT|VIB|FLOAT|PUMP";
  saveSensorPolarity();
  return "OK";
}

// Sensor part of the original setup(): pins, flash settings, interrupts, load cells, first readings.
void sensorsBegin() {
  pinMode(PIN_FLOAT, INPUT_PULLUP);                  // same as water.ino
#if USE_HCSR04
  pinMode(PIN_TRIG, OUTPUT); pinMode(PIN_ECHO, INPUT);
  digitalWrite(PIN_TRIG, LOW);
#endif
#if USE_SAFETY_FEEDBACK
  pinMode(PIN_ESTOP_FB, INPUT); pinMode(PIN_SAFETY_FB, INPUT);
#endif

  prefs.begin("coco", false);
  coconutActiveHigh = prefs.getBool("cocAH", false);
  vibActiveHigh     = prefs.getBool("vibAH", false);
  floatHighIsWater  = prefs.getBool("floatHW", true);
  pumpFwd           = prefs.getBool("pumpFwd", true);

  for (int s = 0; s < S_COUNT; s++) pinMode(SENSOR_PIN[s], INPUT);   // 34/36/39: no pull-ups exist
  delay(50);
  for (int s = 0; s < S_COUNT; s++) {
    sUnstable[s] = pinUnstable(SENSOR_PIN[s]);
    if (sUnstable[s])
      Serial.printf("WARNING: %s (GPIO%d) reads unstable - floating pin? check wiring/3.3V/GND/pull-up.\n",
                    SENSOR_NAME[s], SENSOR_PIN[s]);
  }
  for (int s = 0; s < S_COUNT; s++)
    attachInterruptArg(digitalPinToInterrupt(SENSOR_PIN[s]), sensorISR, (void *)(intptr_t)s, CHANGE);

  tempSensor.begin();
  tempSensor.setWaitForConversion(false);

  upperScale.begin(PIN_UP_DT, PIN_UP_SCK);
  lowerScale.begin(PIN_LO_DT, PIN_LO_SCK);
  loadCalibrations();

#if AUTO_TARE_ON_BOOT
  if (upperScale.wait_ready_timeout(1000)) upperScale.tare(15);
  else Serial.println(F("WARNING: upper HX711 not detected (GPIO16/17)."));
  if (lowerScale.wait_ready_timeout(1000)) lowerScale.tare(15);
  else Serial.println(F("WARNING: lower HX711 not detected (GPIO21/22)."));
#endif

  lastRpmMs = millis();
  unsigned long t0 = millis();
  while (millis() - t0 < 1500) { readLoadCells(); delay(5); }
  tempSensor.requestTemperatures(); delay(800);
  tempC = tempSensor.getTempCByIndex(0);
  if (tempC == DEVICE_DISCONNECTED_C) tempC = NAN;

  for (int s = 0; s < S_COUNT; s++) resetSensorCounters(s);   // ignore start-up noise
  lastRpmEdges = 0;
}

// ---------------- ACTUATORS: door stepper motion (stepperService) ----------------
void stepperService() {
  if (doorPos == doorTarget && !stepHigh) return;
  unsigned long now = micros();
  if (now - lastStepUs < STEP_DELAY_US) return;
  lastStepUs = now;
  if (!stepHigh) {
    stepDirOpen = (doorTarget > doorPos);
    digitalWrite(PIN_DIR, stepDirOpen ? HIGH : LOW);   // open = HIGH, close = LOW
    digitalWrite(PIN_STEP, HIGH);
    stepHigh = true;
  } else {
    digitalWrite(PIN_STEP, LOW);
    stepHigh = false;
    doorPos += stepDirOpen ? 1 : -1;
  }
}

// ---------------- MACHINE: startMachine ----------------
String startMachine() {
  if (running)            return "Already running";
  if (faultText.length()) return "Clear fault first (CLEAR)";
  if (!waterAvailable())  return "Water empty (float says no water)";
#if USE_SAFETY_FEEDBACK
  if (digitalRead(PIN_ESTOP_FB)  != FB_OK_LEVEL) return "E-stop active";
  if (digitalRead(PIN_SAFETY_FB) != FB_OK_LEVEL) return "Safety monitor fault";
#endif
  if (REQUIRE_CALIBRATION && !lowerCal) return "Calibrate lower load cell first";
  if (!lowerConnected())  return "Lower load cell not responding";

  runStartMs = millis();
  pumpEndMs  = runStartMs + (mode == MODE_LOW ? PUMP_LOW_MS : PUMP_HIGH_MS);
  doorOpenIssued = false;
  milkReached = false;
  milkAboveActive = false;
  doorAutoSuspended = false;
  lowerBaseline = lowerG;                 // milk = increase since START
  if (doorAuto) doorTarget = 0;           // start with the door closed
  relayMotorOn();
  pumpStart();
  running = true;
  lastMsg = String("Running (") + (mode == MODE_LOW ? "LOW" : "HIGH") + ")";
  return "OK";
}

// ---------------- UI: JSON dashboard, ACK/ERR replies, setup() and loop() ----------------
void printStatusJson() {
  Serial.print("{");
  jsonFloat("upper_g", deadband(upperG)); Serial.print(",");
  jsonFloat("lower_g", deadband(lowerG)); Serial.print(",");
  jsonFloat("milk_g", deadband(milkG())); Serial.print(",");
  jsonFloat("temp_c", tempC);  Serial.print(",");
  jsonFloat("dist_cm", distCm); Serial.print(",");
  jsonFloat("rpm", rpmValue, 0); Serial.print(",");
  Serial.printf("\"mode\":\"%s\",\"running\":%s,\"motor\":%s,\"pump\":%s,\"phase\":\"%s\",",
                mode == MODE_LOW ? "LOW" : "HIGH", tf(running), tf(motorOn), tf(pumpOn), phaseText());
  Serial.printf("\"door\":\"%s\",\"door_pos\":%d,\"door_auto\":%s,\"door_susp\":%s,",
                doorText(), doorPos, tf(doorAuto), tf(doorAutoSuspended));
  Serial.printf("\"coconut\":%s,\"water\":%s,\"vibration\":%s,\"rpm_pulse\":%s,",
                tf(coconutDetected()), tf(waterAvailable()), tf(vibrationDetected()), tf(rpmPulsesSeen()));
  Serial.printf("\"coconut_raw\":%d,\"rpm_raw\":%d,\"vib_raw\":%d,\"float_raw\":%d,",
                digitalRead(PIN_COCONUT), digitalRead(PIN_RPM), digitalRead(PIN_VIB), digitalRead(PIN_FLOAT));
  Serial.printf("\"coconut_edges\":%lu,\"rpm_edges\":%lu,\"vib_edges\":%lu,",
                (unsigned long)sEdges[S_COCONUT], (unsigned long)sEdges[S_RPM], (unsigned long)sEdges[S_VIB]);
  Serial.printf("\"float_hw\":%s,\"pump_fwd\":%s,", tf(floatHighIsWater), tf(pumpFwd));
  Serial.printf("\"upper_ok\":%s,\"lower_ok\":%s,\"upper_cal\":%s,\"lower_cal\":%s,",
                tf(upperConnected()), tf(lowerConnected()), tf(upperCal), tf(lowerCal));
  Serial.printf("\"fault\":\"%s\",\"msg\":\"%s\",\"live\":%s,\"uptime_s\":%lu}\n",
                faultText.c_str(), lastMsg.c_str(), tf(liveOn), millis() / 1000);
}

void ack(const String &s) { Serial.println("ACK: " + s); }
void nack(const String &s) { Serial.println("ERR: " + s); }

// Main sketch (owned by Contributor 4): only wires the modules together.
void setup() {
  actuatorsBegin();                                  // everything OFF first
  Serial.begin(115200);
  delay(300);
  sensorsBegin();

  printStatusText();
  Serial.println(F("Live updates are PAUSED. LIVE ON to start, HELP for commands, RAW for sensor test."));
}

void loop() {
  readLoadCells();
  readTemperature();
  readRpm();
  readDistance();
  machineService();
  stepperService();
  serialService();
  liveService();
}
