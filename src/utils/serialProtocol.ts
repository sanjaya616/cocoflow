import type { MachineTelemetryPayload, SensorHealth } from '../types/machine.ts';

export interface ParsedSerialData {
  values: Record<string, string>;
  hx1WeightG: number;
  hx1Ready: boolean;
  hx1Calibrated: boolean;
  hx2WeightG: number;
  hx2Ready: boolean;
  hx2Calibrated: boolean;
  scrapRaw: number;
  scrapDetected: boolean;
  rpmRaw: number;
  rpm: number;
  floatRaw: number;
  waterAvailable: boolean;
  vibrationRaw: number;
  vibrationDetected: boolean;
  lidDistanceCm: number;
  lidClosed: boolean;
  temperatureC: number | null;
  pumpOn: boolean;
  motorOn: boolean;
  stepperDoorOpen: boolean;
  doorPositionKnown: boolean;
  stage: string;
  mode: 'LOW' | 'HIGH' | null;
  motorRemainingSec: number;
  pumpRemainingSec: number;
  doorOpenCountdownSec: number;
  milkTargetWeightG: number;
}

const bit = (value: string | undefined) => value === '1';
const asNumber = (value: string | undefined, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

/** Parse the current Coconut_Workflow.ino DATA frame (and the older test-sketch frame). */
export function parseSerialDataLine(line: string): ParsedSerialData | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith('DATA,')) return null;

  const values: Record<string, string> = {};
  for (const item of trimmed.slice(5).split(',')) {
    const separator = item.indexOf('=');
    if (separator > 0) values[item.slice(0, separator).trim()] = item.slice(separator + 1).trim();
  }

  const hx1Text = values.hx1_g ?? values.hx1 ?? 'NA';
  const hx2Text = values.hx2_g ?? values.hx2 ?? 'NA';
  const hx1Ready = values.hx1_ready === undefined ? hx1Text !== 'NA' && !hx1Text.startsWith('-999999') : bit(values.hx1_ready);
  const hx2Ready = values.hx2_ready === undefined ? hx2Text !== 'NA' && !hx2Text.startsWith('-999999') : bit(values.hx2_ready);
  const lidDistanceCm = asNumber(values.lid_cm ?? values.door, -1);
  const lidClosed = values.lid_closed === undefined
    ? lidDistanceCm >= 0 && lidDistanceCm <= 15
    : bit(values.lid_closed);
  const legacyIr = values.scrap === undefined ? bit(values.ir) : bit(values.scrap);
  const scrapRaw = asNumber(values.scrap_raw ?? values.ir);
  const floatRaw = asNumber(values.float_raw ?? values.float);
  const vibrationRaw = asNumber(values.vib_raw ?? values.vib);
  const temp = Number(values.temp_c ?? values.temp);
  const modeText = values.mode?.toUpperCase();

  return {
    values,
    hx1WeightG: asNumber(hx1Text),
    hx1Ready,
    hx1Calibrated: values.hx1_cal === undefined ? hx1Ready : bit(values.hx1_cal),
    hx2WeightG: asNumber(hx2Text),
    hx2Ready,
    hx2Calibrated: values.hx2_cal === undefined ? hx2Ready : bit(values.hx2_cal),
    scrapRaw,
    scrapDetected: values.scrap === undefined ? legacyIr : bit(values.scrap),
    rpmRaw: asNumber(values.rpm_raw),
    rpm: Math.max(0, asNumber(values.rpm)),
    floatRaw,
    waterAvailable: values.water === undefined ? bit(values.float) : bit(values.water),
    vibrationRaw,
    vibrationDetected: values.vibration === undefined ? vibrationRaw === 0 : bit(values.vibration),
    lidDistanceCm,
    lidClosed,
    temperatureC: Number.isFinite(temp) && temp > -55 && temp < 125 ? temp : null,
    pumpOn: bit(values.pump),
    motorOn: bit(values.motor),
    stepperDoorOpen: values.stepper_open === undefined ? asNumber(values.servo, 15) >= 45 : bit(values.stepper_open),
    doorPositionKnown: bit(values.door_known),
    stage: (values.stage ?? 'IDLE').toUpperCase(),
    mode: modeText === 'LOW' || modeText === 'HIGH' ? modeText : null,
    motorRemainingSec: asNumber(values.motor_left_s),
    pumpRemainingSec: asNumber(values.pump_left_s),
    doorOpenCountdownSec: asNumber(values.door_left_s),
    milkTargetWeightG: asNumber(values.milk_target_g, 200),
  };
}

/** Formats simulation telemetry into the legacy frame shape for the server simulator. */
export function formatSerialDataLine(t: MachineTelemetryPayload): string {
  const s = t.sensors;
  const a = t.actuators;
  return [
    'DATA',
    `hx1_g=${s.upperHx711Ready ? s.upperHx711WeightG.toFixed(1) : 'NA'}`,
    `hx2_g=${s.hx711Ready ? s.hx711WeightG.toFixed(1) : 'NA'}`,
    `hx1_ready=${Number(s.upperHx711Ready)}`, `hx1_cal=${Number(s.upperHx711Calibrated ?? s.upperHx711Ready)}`,
    `hx2_ready=${Number(s.hx711Ready)}`, `hx2_cal=${Number(s.lowerHx711Calibrated ?? s.hx711Ready)}`,
    `scrap_raw=${s.scrapIrRaw ?? Number(s.scrapIrHigh)}`, `scrap=${Number(s.scrapDetected ?? s.containerIrDetected)}`,
    `rpm_raw=0`, `rpm=${Math.round(s.tcrt5000Rpm)}`,
    `float_raw=${s.floatRaw ?? Number(s.floatSwitchHigh)}`, `water=${Number(s.reservoirFloatOk)}`,
    `vib_raw=${s.vibrationRaw ?? Number(s.vibrationHigh)}`, `vibration=${Number(s.vibrationHigh)}`,
    `lid_cm=${s.safetyLidDistanceCm ?? s.doorDistanceCm}`, `lid_closed=${Number(s.safetyLidClosed ?? s.doorInterlockClosed)}`,
    `temp_c=${s.temperatureC ?? 'NA'}`, `pump=${Number(a.waterPumpActive)}`, `motor=${Number(a.motorRelayOn)}`,
    `stepper_open=${Number(a.stepperDoorOpen ?? false)}`, `door_known=${Number(a.stepperDoorPositionKnown ?? false)}`,
    `motor_left_s=${t.motorRemainingSec ?? t.remainingSec}`, `pump_left_s=${t.pumpRemainingSec ?? 0}`,
    `door_left_s=${t.doorOpenCountdownSec ?? 0}`, `stage=${t.workflowStage ?? t.state.toUpperCase()}`,
    `mode=${t.workflowMode ?? 'LOW'}`, `milk_target_g=${t.milkTargetWeightG ?? 200}`,
  ].join(',');
}

/** Maps actual ESP32 telemetry into the web app's shared dashboard model. */
export function mergeParsedSerialIntoTelemetry(
  parsed: ParsedSerialData,
  base: MachineTelemetryPayload | null
): MachineTelemetryPayload {
  const faults: string[] = [];
  if (!parsed.hx1Ready || !parsed.hx1Calibrated) faults.push('Upper load cell is not ready/calibrated');
  if (!parsed.hx2Ready || !parsed.hx2Calibrated) faults.push('Lower load cell is not ready/calibrated');
  if (!parsed.scrapDetected) faults.push('Coconut scrap IR has not detected an object');
  if (parsed.hx1WeightG < 50) faults.push('Coconut scrap weight is below 50 g');
  if (!parsed.waterAvailable) faults.push('Water float reports LOW');
  if (!parsed.lidClosed) faults.push(`Safety lid is not closed (${parsed.lidDistanceCm.toFixed(1)} cm)`);
  if (!parsed.doorPositionKnown || parsed.stepperDoorOpen) faults.push('Dispensing door is not confirmed closed');

  const stage = parsed.stage;
  const cycleActive = stage === 'PROCESSING' || stage === 'DISPENSING' || stage === 'RUNNING';
  const state: MachineTelemetryPayload['state'] = stage === 'COMPLETE'
    ? 'Completed'
    : stage === 'FAULT'
    ? 'Error'
    : cycleActive
    ? parsed.stepperDoorOpen ? 'Dispensing' : 'Extracting'
    : 'Idle';
  const targetDurationSec = parsed.mode === 'HIGH' ? 60 : 30;
  const progressPct = cycleActive
    ? Math.min(100, Math.round(((targetDurationSec - parsed.motorRemainingSec) / targetDurationSec) * 100))
    : stage === 'COMPLETE' ? 100 : 0;
  const lidHealth: SensorHealth = parsed.lidDistanceCm < 0 ? 'Fault' : parsed.lidClosed ? 'Normal' : 'Warning';
  const hx1Health: SensorHealth = parsed.hx1Ready && parsed.hx1Calibrated ? 'Normal' : 'Fault';
  const hx2Health: SensorHealth = parsed.hx2Ready && parsed.hx2Calibrated ? 'Normal' : 'Fault';
  const stepDescription = cycleActive
    ? parsed.stepperDoorOpen
      ? `Dispensing · ${parsed.hx2WeightG.toFixed(1)} / ${parsed.milkTargetWeightG.toFixed(0)} g`
      : `Mixing · door opens in ${parsed.doorOpenCountdownSec}s`
    : stage === 'COMPLETE'
    ? 'Cycle complete · motor and pump OFF; door closed (open-loop estimate)'
    : stage === 'FAULT'
    ? 'Cycle stopped or timed out · inspect messages'
    : faults.length ? `Not ready · ${faults.length} start checks failing` : 'Ready for LOW or HIGH cycle';

  return {
    mode: 'HARDWARE',
    connected: true,
    machineName: base?.machineName ?? 'COCOFLOW Coconut Milk Dispenser',
    firmwareVersion: 'Coconut_Workflow.ino · 115200 baud',
    state,
    workflowStage: stage,
    workflowMode: parsed.mode,
    stepDescription,
    activeRecipeName: parsed.mode ? `${parsed.mode} mode` : 'Coconut milk workflow',
    targetDurationSec,
    elapsedSec: Math.max(0, targetDurationSec - parsed.motorRemainingSec),
    remainingSec: parsed.motorRemainingSec,
    motorRemainingSec: parsed.motorRemainingSec,
    pumpRemainingSec: parsed.pumpRemainingSec,
    doorOpenCountdownSec: parsed.doorOpenCountdownSec,
    targetRpm: 0,
    milkThickness: base?.milkThickness ?? 'Medium',
    waterAdditionEnabled: true,
    waterVolumeMl: 0,
    targetVolumeMl: parsed.milkTargetWeightG,
    targetWeightG: parsed.milkTargetWeightG,
    milkTargetWeightG: parsed.milkTargetWeightG,
    dispensedVolumeMl: Number((parsed.hx2WeightG / 1.016).toFixed(1)),
    dispensedWeightG: parsed.hx2WeightG,
    progressPct,
    paused: false,
    safetyOk: faults.length === 0,
    activeFaults: faults,
    sensors: {
      tcrt5000Rpm: parsed.rpm,
      tcrt5000Connected: true,
      tcrt5000Status: 'Normal',
      upperHx711WeightG: parsed.hx1WeightG,
      upperHx711Ready: parsed.hx1Ready,
      upperHx711Tared: Math.abs(parsed.hx1WeightG) <= 5,
      upperHx711Status: hx1Health,
      upperHx711Calibrated: parsed.hx1Calibrated,
      hx711WeightG: parsed.hx2WeightG,
      hx711Ready: parsed.hx2Ready,
      hx711Connected: parsed.hx2Ready,
      hx711Tared: Math.abs(parsed.hx2WeightG) <= 5,
      hx711Status: hx2Health,
      lowerHx711Calibrated: parsed.hx2Calibrated,
      scrapIrHigh: parsed.scrapRaw === 1,
      containerIrDetected: parsed.scrapDetected,
      containerIrConnected: true,
      containerIrStatus: parsed.scrapDetected ? 'Normal' : 'Warning',
      scrapIrRaw: parsed.scrapRaw,
      scrapDetected: parsed.scrapDetected,
      floatSwitchHigh: parsed.floatRaw === 1,
      reservoirFloatOk: parsed.waterAvailable,
      reservoirLevelPct: parsed.waterAvailable ? 80 : 10,
      reservoirConnected: true,
      reservoirStatus: parsed.waterAvailable ? 'Normal' : 'Warning',
      floatRaw: parsed.floatRaw,
      doorDistanceCm: parsed.lidDistanceCm,
      doorInterlockClosed: parsed.lidClosed,
      doorInterlockConnected: parsed.lidDistanceCm >= 0,
      doorInterlockStatus: lidHealth,
      safetyLidClosed: parsed.lidClosed,
      safetyLidDistanceCm: parsed.lidDistanceCm,
      temperatureC: parsed.temperatureC,
      temperatureStatus: parsed.temperatureC !== null ? 'Normal' : 'Fault',
      vibrationHigh: parsed.vibrationDetected,
      vibrationStatus: parsed.vibrationDetected ? 'Warning' : 'Normal',
      vibrationRaw: parsed.vibrationRaw,
      estopOkHigh: true,
      safetyMonitorHigh: true,
      safetyMonitorStatus: 'Normal',
      coconutFillPct: Math.max(0, Math.min(100, Math.round((parsed.hx1WeightG / 500) * 100))),
      coconutLevelLed: parsed.hx1WeightG < 120 ? 'Low' : parsed.hx1WeightG < 300 ? 'Medium' : 'High',
    },
    actuators: {
      motorRelayOn: parsed.motorOn,
      motorPwmPct: parsed.motorOn ? 100 : 0,
      waterPumpActive: parsed.pumpOn,
      dispensingServoAngle: parsed.stepperDoorOpen ? 90 : 15,
      emergencyStopLatched: false,
      stepperDoorOpen: parsed.stepperDoorOpen,
      stepperDoorPositionKnown: parsed.doorPositionKnown,
    },
    todayCompletedCount: base?.todayCompletedCount ?? 0,
    totalMotorHours: base?.totalMotorHours ?? 0,
    totalCycles: base?.totalCycles ?? 0,
    cyclesSinceFilterClean: base?.cyclesSinceFilterClean ?? 0,
    timestamp: new Date().toISOString(),
  };
}
