export type MachineState =
  | 'Idle'
  | 'Preparing'
  | 'Extracting'
  | 'Filtering'
  | 'Dispensing'
  | 'Completed'
  | 'Error';

export type MilkThickness = 'Thin' | 'Medium' | 'Thick';

export type SensorHealth = 'Normal' | 'Warning' | 'Fault';

export type CoconutLevelLed = 'Low' | 'Medium' | 'High';

export interface SensorTelemetry {
  // Motor RPM IR (GPIO 39)
  tcrt5000Rpm: number;
  tcrt5000Connected: boolean;
  tcrt5000Status: SensorHealth;

  // Upper HX711 Load Cell (GPIO 16/17)
  upperHx711WeightG: number;
  upperHx711Ready: boolean;
  upperHx711Tared: boolean;
  upperHx711Status: SensorHealth;
  upperHx711Calibrated?: boolean;

  // Lower HX711 Load Cell (GPIO 21/22)
  hx711WeightG: number;
  hx711Ready: boolean;
  hx711Connected: boolean;
  hx711Tared: boolean;
  hx711Status: SensorHealth;
  lowerHx711Calibrated?: boolean;

  // HW-201 Scrap / Container IR (GPIO 34)
  scrapIrHigh: boolean;
  containerIrDetected: boolean;
  containerIrConnected: boolean;
  containerIrStatus: SensorHealth;
  scrapIrRaw?: number;
  scrapDetected?: boolean;

  // Float Switch (GPIO 27)
  floatSwitchHigh: boolean;
  reservoirFloatOk: boolean;
  reservoirLevelPct: number;
  reservoirConnected: boolean;
  reservoirStatus: SensorHealth;
  floatRaw?: number;

  // HC-SR04 Door Ultrasonic (GPIO 25/23)
  doorDistanceCm: number;
  doorInterlockClosed: boolean;
  doorInterlockConnected: boolean;
  doorInterlockStatus: SensorHealth;
  safetyLidClosed?: boolean;
  safetyLidDistanceCm?: number;

  // DS18B20 Temperature (GPIO 13)
  temperatureC: number | null;
  temperatureStatus: SensorHealth;

  // SW-420 Vibration (GPIO 36)
  vibrationHigh: boolean;
  vibrationStatus: SensorHealth;
  vibrationRaw?: number;

  // E-Stop NO (GPIO 32)
  estopOkHigh: boolean;

  // Safety Monitor (GPIO 35)
  safetyMonitorHigh: boolean;
  safetyMonitorStatus: SensorHealth;

  // Derived Basket Fill Display
  coconutFillPct: number;
  coconutLevelLed: CoconutLevelLed;
}

export interface ActuatorState {
  motorRelayOn: boolean;
  motorPwmPct: number;
  waterPumpActive: boolean;
  dispensingServoAngle: number; // 15 deg Close, 45 deg Half, 90 deg Open
  emergencyStopLatched: boolean;
  stepperDoorOpen?: boolean;
  stepperDoorPositionKnown?: boolean;
}

export interface SerialLogEntry {
  id: number;
  timestamp: string;
  direction: 'rx' | 'tx' | 'sys';
  text: string;
}

export interface MachineTelemetryPayload {
  mode: 'SIMULATION' | 'HARDWARE';
  connected: boolean;
  machineName: string;
  firmwareVersion: string;
  state: MachineState;
  workflowStage?: string;
  workflowMode?: 'LOW' | 'HIGH' | null;
  stepDescription: string;
  activeRecipeName: string;
  targetDurationSec: number;
  elapsedSec: number;
  remainingSec: number;
  motorRemainingSec?: number;
  pumpRemainingSec?: number;
  doorOpenCountdownSec?: number;
  targetRpm: number;
  milkThickness: MilkThickness;
  waterAdditionEnabled: boolean;
  waterVolumeMl: number;
  targetVolumeMl: number;
  targetWeightG: number;
  milkTargetWeightG?: number;
  dispensedVolumeMl: number;
  dispensedWeightG: number;
  progressPct: number;
  paused: boolean;
  safetyOk: boolean;
  activeFaults: string[];
  sensors: SensorTelemetry;
  actuators: ActuatorState;
  todayCompletedCount: number;
  totalMotorHours: number;
  totalCycles: number;
  cyclesSinceFilterClean: number;
  timestamp: string;
}

export interface SessionRecord {
  id: string;
  timestamp: string;
  recipeName: string;
  targetVolumeMl: number;
  targetWeightG: number;
  actualWeightG: number;
  actualVolumeMl: number;
  milkThickness: MilkThickness;
  durationSec: number;
  targetRpm: number;
  status: 'Completed' | 'Stopped' | 'Error';
  source: 'Manual' | 'Recipe Preset' | 'AI Assistant';
}

export interface MaintenanceRecord {
  id: number;
  activityType: string;
  performedBy: string;
  notes: string;
  timestamp: string;
}

export interface AlertItem {
  id: number;
  alertType: string;
  message: string;
  severity: 'info' | 'warning' | 'critical';
  acknowledged: boolean;
  timestamp: string;
}

export interface MachineSettings {
  machineName: string;
  minRpmLimit: number;
  maxRpmLimit: number;
  defaultDurationSec: number;
  defaultTargetRpm: number;
  densityThin: number;
  densityMedium: number;
  densityThick: number;
  servoTransitOffsetG: number;
  filterCleanIntervalCycles: number;
  reservoirCleanIntervalDays: number;
  notifyCycleComplete: boolean;
  notifyLowWater: boolean;
  notifyFilterReminder: boolean;
  notifySafetyFault: boolean;
  theme: 'light' | 'dark';
}

export interface RecipePreset {
  id: number;
  dishName: string;
  category: string;
  prepStyle: 'Gravy' | 'Dry' | 'Rice';
  baseServings: number;
  baseVolumeMl: number;
  defaultThickness: MilkThickness;
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface EmpiricalCalibrationSummary {
  matchedSessionsCount: number;
  thicknessSessionsCount: number;
  avgYieldAccuracyPct: number | null;
  avgDurationSec: number | null;
  avgRpm: number | null;
  latestSessionRecipe: string | null;
}

export type PredictionMode = 'real_world' | 'local';

export interface RecipePredictionResult {
  dishName: string;
  servings: number;
  milkThickness: MilkThickness;
  predictedVolumeMl: number;
  estimatedWeightG: number;
  densityUsed: number;
  recommendedWaterMl: number;
  recommendedDurationSec: number;
  recommendedRpm: number;
  culinaryNote: string;
  realWorldInsight?: string;
  groundingSources?: GroundingSource[];
  searchQueries?: string[];
  empiricalCalibration?: EmpiricalCalibrationSummary;
  predictionMode: PredictionMode;
  modelSource:
    | 'Gemini AI (Real-World Search + Machine Data)'
    | 'Calibrated Local Regression + Machine Data';
}

export interface AuthUser {
  id: number;
  username: string;
  fullName: string;
  role: 'admin' | 'operator';
}

export interface TelemetryPoint {
  time: string;
  rpm: number;
  targetRpm: number;
  weightG: number;
  scrapWeightG?: number;
  progressPct: number;
}
