void saveScale(bool upper) {
  prefs.putFloat(upper ? "upScl" : "loScl", (upper ? upperScale : lowerScale).get_scale());
}

String doTare(bool upper) {
  if (running) return "Stop machine first";
  HX711 &h = upper ? upperScale : lowerScale;
  if (!h.wait_ready_timeout(2000)) return "Load cell not responding";
  h.tare(15);
  (upper ? upperFirst : lowerFirst) = true;
  return "OK";
}

String doCalibrate(bool upper, float grams) {
  if (running) return "Stop machine first";
  if (grams <= 0) return "Give known weight in grams";
  HX711 &h = upper ? upperScale : lowerScale;
  if (!h.wait_ready_timeout(2000)) return "Load cell not responding";
  double net = h.get_value(15);
  if (fabs(net) < 100.0) return "Signal too small: tare empty first, then place the known weight";
  h.set_scale((float)(net / grams));
  saveScale(upper);
  (upper ? upperCal : lowerCal) = true;
  (upper ? upperFirst : lowerFirst) = true;
  return "OK";
}


void actuatorsBegin() {
  relayMotorOff();
  pinMode(PIN_PUMP_IN3, OUTPUT); pinMode(PIN_PUMP_IN4, OUTPUT); pumpStop();
  pinMode(PIN_STEP, OUTPUT); pinMode(PIN_DIR, OUTPUT);
  digitalWrite(PIN_STEP, LOW); digitalWrite(PIN_DIR, LOW);
}

bool doorActive() { return doorAuto && !doorAutoSuspended; }

const char* doorText() {
  if (doorPos != doorTarget) return (doorTarget > doorPos) ? "OPENING" : "CLOSING";
  if (doorPos == 0) return "CLOSED";
  if (doorPos == DOOR_STEPS) return "OPEN";
  return "PARTIAL";
}

const char* doorModeText() {
  if (!doorAuto) return "MANUAL";
  return doorAutoSuspended ? "AUTO (overridden)" : "AUTO";
}


void doorCommand(bool open) {
  doorTarget = open ? DOOR_STEPS : 0;
  if (running && doorAuto && !doorAutoSuspended) {
    doorAutoSuspended = true;
    lastMsg = "Door taken over manually for this run";
  } else {
    lastMsg = open ? "Door opening (manual)" : "Door closing (manual)";
  }
}

void machineService() {
  if (!running) return;
  unsigned long now = millis();

  if (!waterAvailable()) { raiseFault("Water empty during run"); return; }
  if (!lowerConnected()) { raiseFault("Lower load cell lost"); return; }
#if USE_SAFETY_FEEDBACK
  if (digitalRead(PIN_ESTOP_FB)  != FB_OK_LEVEL) { raiseFault("E-stop"); return; }
  if (digitalRead(PIN_SAFETY_FB) != FB_OK_LEVEL) { raiseFault("Safety monitor"); return; }
#endif

  if (pumpOn && (long)(now - pumpEndMs) >= 0) {
    pumpStop();
    lastMsg = "Pump finished, motor still ON";
  }

  if (!doorActive()) return;    

  
  if (!doorOpenIssued && now - runStartMs >= DOOR_DELAY_MS) {
    doorTarget = DOOR_STEPS;
    doorOpenIssued = true;
    lastMsg = "Door opening (auto)";
  }
  if (doorOpenIssued && !milkReached) {
    if (milkG() >= MILK_TARGET_G) {
      if (!milkAboveActive) { milkAboveActive = true; milkAboveSince = now; }
      if (now - milkAboveSince >= MILK_CONFIRM_MS) {
        milkReached = true;
        doorTarget = 0;
        lastMsg = "Milk target reached, door closing (auto)";
      }
    } else {
      milkAboveActive = false;
    }
  }
}

void handleCommand(String line) {
  line.trim(); line.toUpperCase();
  if (!line.length()) return;
  int sp = line.indexOf(' ');
  String cmd = (sp < 0) ? line : line.substring(0, sp);
  String rest = (sp < 0) ? "" : line.substring(sp + 1); rest.trim();

  if (cmd == "HELP" || cmd == "?") printHelp();
  else if (cmd == "STATUS") printStatusText();
  else if (cmd == "JSON")   printStatusJson();
  else if (cmd == "RAW")    printRaw();
  else if (cmd == "PAUSE")  { liveOn = false; ack("live updates PAUSED"); }
  else if (cmd == "LIVE") {
    if (rest.startsWith("OFF")) { liveOn = false; ack("live updates PAUSED"); }
    else {
      String arg = rest;
      if (arg.startsWith("ON")) { arg = arg.substring(2); arg.trim(); }
      long ms = arg.toInt();
      if (ms >= 100) liveIntervalMs = ms;
      liveOn = true; lastLiveMs = 0;
      ack("live updates ON (" + String(liveIntervalMs) + " ms)");
    }
  }
  else if (cmd == "FORMAT") {
    if (rest == "JSON") { jsonFormat = true; ack("format JSON"); }
    else if (rest == "TEXT") { jsonFormat = false; ack("format TEXT"); }
    else nack("FORMAT TEXT|JSON");
  }
  else if (cmd == "MODE") {
    if (running) nack("cannot change mode while running");
    else if (rest == "LOW")  { mode = MODE_LOW;  ack("mode LOW (pump 15 s)"); }
    else if (rest == "HIGH") { mode = MODE_HIGH; ack("mode HIGH (pump 30 s)"); }
    else nack("MODE LOW|HIGH");
  }
  else if (cmd == "START") {
    String r = startMachine();
    if (r == "OK") ack("started"); else nack(r);
  }
  else if (cmd == "STOP")  { stopMachine("Manual STOP"); ack("stopped, door closing"); }
  else if (cmd == "CLEAR") { faultText = ""; lastMsg = "Fault cleared"; ack("fault cleared"); }
  else if (cmd == "DOOR") {
    if      (rest == "AUTO")   { doorAuto = true;  doorAutoSuspended = false; ack("door mode AUTO"); }
    else if (rest == "MANUAL") { doorAuto = false; ack("door mode MANUAL"); }
    else if (rest == "OPEN")   { doorCommand(true);  ack("door opening"); }
    else if (rest == "CLOSE")  { doorCommand(false); ack("door closing"); }
    else nack("DOOR AUTO|MANUAL|OPEN|CLOSE");
  }
  else if (cmd == "LEARN") {
    String r = learnSensors();
    if (r == "OK") ack("learned idle levels (coconut IR, vibration)"); else nack(r);
  }
  else if (cmd == "INVERT") {
    String r = invertSetting(rest);
    if (r == "OK") ack("inverted " + rest); else nack(r);
  }
  else if (cmd == "TARE") {
    if (rest != "UPPER" && rest != "LOWER") { nack("TARE UPPER|LOWER"); return; }
    String r = doTare(rest == "UPPER");
    if (r == "OK") ack("tared " + rest); else nack(r);
  }
  else if (cmd == "CAL") {
    int s2 = rest.indexOf(' ');
    if (s2 < 0) { nack("CAL UPPER|LOWER <grams>"); return; }
    String which = rest.substring(0, s2);
    float g = rest.substring(s2 + 1).toFloat();
    if (which != "UPPER" && which != "LOWER") { nack("CAL UPPER|LOWER <grams>"); return; }
    String r = doCalibrate(which == "UPPER", g);
    if (r == "OK") ack("calibrated " + which); else nack(r);
  }
  else if (cmd == "TEST") {
    if (running) { nack("stop machine first"); return; }
    if      (rest == "PUMP ON")   { if (waterAvailable()) { pumpStart(); ack("pump ON"); } else nack("water empty"); }
    else if (rest == "PUMP OFF")  { pumpStop(); ack("pump OFF"); }
    else if (rest == "MOTOR ON")  { relayMotorOn(); ack("motor ON (TEST MOTOR OFF or STOP to stop)"); }
    else if (rest == "MOTOR OFF") { relayMotorOff(); ack("motor OFF"); }
    else nack("unknown TEST command");
  }
  else nack("unknown command '" + cmd + "' (type HELP)");
}

void serialService() {
  static String buf;
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\n' || c == '\r') { if (buf.length()) { handleCommand(buf); buf = ""; } }
    else if (buf.length() < 80) buf += c;
  }
}
