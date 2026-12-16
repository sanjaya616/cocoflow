import { EventEmitter } from 'events';
import type {
  CoconutLevelLed,
  MachineState,
  MachineTelemetryPayload,
  MilkThickness,
  SessionRecord,
} from '../../src/types/machine.ts';
import { formatSerialDataLine } from '../../src/utils/serialProtocol.ts';
import {
  createAlert,
  getMachineCounters,
  getSettings,
  incrementMachineCounters,
  saveSession,
} from '../db.ts';

export interface StartExtractionCommand {
  recipeName: string;
  targetDurationSec: number;
  targetRpm: number;
  milkThickness: MilkThickness;
  waterAdditionEnabled: boolean;
  waterVolumeMl: number;
  targetVolumeMl: number;
  source: 'Manual' | 'Recipe Preset' | 'AI Assistant';
}

export interface StartDispenseCommand {
  recipeName: string;
  targetVolumeMl: number;
  milkThickness: MilkThickness;
  source: 'Manual' | 'Recipe Preset' | 'AI Assistant';
}

export type MachineCommand =
  | { type: 'START_EXTRACTION'; payload: StartExtractionCommand }
  | { type: 'START_DISPENSE'; payload: StartDispenseCommand }
  | { type: 'PAUSE' }
  | { type: 'RESUME' }
  | { type: 'STOP' }
  | { type: 'TARE_LOAD_CELL' }
  | { type: 'TARE_UPPER' }
  | { type: 'TARE_LOWER' }
  | { type: 'MOTOR_ON' }
  | { type: 'MOTOR_OFF' }
  | { type: 'PUMP_ON' }
  | { type: 'PUMP_OFF' }
  | { type: 'SET_SERVO'; payload: { angle: number } }
  | { type: 'RAW_SERIAL_CMD'; payload: { command: string } }
  | { type: 'CLEAR_ERROR' }
  | {
      type: 'SIM_SET_CONDITION';
      payload: {
        doorClosed?: boolean;
        doorDistanceCm?: number;
        containerPresent?: boolean;
        reservoirLevelPct?: number;
        coconutFillPct?: number;
        emergencyStop?: boolean;
        commConnected?: boolean;
        upperHx711Ready?: boolean;
        lowerHx711Ready?: boolean;
        temperatureC?: number | null;
        vibrationHigh?: boolean;
        safetyMonitorHigh?: boolean;
        faultSensor?:
          | 'tcrt5000'
          | 'hx711'
          | 'upperHx711'
          | 'containerIr'
          | 'reservoir'
          | 'doorInterlock'
          | 'temperature'
          | 'vibration'
          | 'safetyMonitor'
          | null;
      };
    }
  | { type: 'SIM_RESET_ALL' };

export interface HardwareAdapter extends EventEmitter {
  start(): void;
  stop(): void;
  getTelemetry(): MachineTelemetryPayload;
  executeCommand(cmd: MachineCommand): { ok: boolean; message: string; telemetry: MachineTelemetryPayload };
}

/**
 * SimulationHardwareAdapter
 * Mirrors the ESP32 microcontroller state machine, 10-sensor GPIO telemetry
 * (`DATA,hx1=...,hx2=...,ir=...,door=...,float=...,temp=...,vib=...,rpm=...,estop=...,safety=...,motor=...,pump=...,servo=...`),
 * and Equation 4.1 density-calibrated load-cell cutoff.
 */
export class SimulationHardwareAdapter extends EventEmitter implements HardwareAdapter {
  private tickTimer: NodeJS.Timeout | null = null;
  private state: MachineState = 'Idle';
  private stepDescription = 'Standby — All safety interlocks verified';
  private connected = true;

  // Active job parameters
  private activeRecipeName = 'Dhal Curry';
  private activeSource: 'Manual' | 'Recipe Preset' | 'AI Assistant' = 'Manual';
  private targetDurationSec = 90;
  private elapsedSec = 0;
  private preparingElapsedSec = 0;
  private filteringElapsedSec = 0;
  private targetRpm = 1200;
  private milkThickness: MilkThickness = 'Medium';
  private waterAdditionEnabled = true;
  private waterVolumeMl = 250;
  private targetVolumeMl = 250;
  private targetWeightG = 255.8;
  private dispensedWeightG = 0;
  private dispensedVolumeMl = 0;
  private paused = false;
  private availableBowlMilkMl = 320;

  // Sensors & physical interlocks (matching ESP32 GPIO layout)
  private actualRpm = 0; // Motor RPM IR (GPIO 39)
  private upperHx711WeightG = 360.0; // Upper HX711 (GPIO 16/17)
  private upperHx711Ready = true;
  private upperHx711Tared = false;
  private loadCellWeightG = 0; // Lower HX711 (GPIO 21/22)
  private lowerHx711Ready = true;
  private loadCellTared = true;
  private containerPresent = true; // HW-201 Scrap IR (GPIO 34)
  private reservoirLevelPct = 78; // Float Switch (GPIO 27)
  private doorDistanceCm = 4.2; // HC-SR04 Door Ultrasonic (GPIO 25/23)
  private temperatureC: number | null = 28.4; // DS18B20 Temp (GPIO 13)
  private vibrationHigh = false; // SW-420 Vibration (GPIO 36)
  private safetyMonitorHigh = true; // Safety Monitor (GPIO 35)
  private coconutFillPct = 72;
  private faultSensor:
    | 'tcrt5000'
    | 'hx711'
    | 'upperHx711'
    | 'containerIr'
    | 'reservoir'
    | 'doorInterlock'
    | 'temperature'
    | 'vibration'
    | 'safetyMonitor'
    | null = null;

  // Actuators (matching ESP32 GPIO outputs)
  private motorRelayOn = false; // 775 Motor Relay (GPIO 18)
  private motorPwmPct = 0;
  private waterPumpActive = false; // Water Pump L298N (GPIO 26/33)
  private dispensingServoAngle = 15; // MG996R Servo (GPIO 19): 15° Close, 45° Half, 90° Open
  private emergencyStopLatched = false; // E-Stop NO (GPIO 32): latched = LOW (0), released = OK HIGH (1)

  start(): void {
    if (this.tickTimer) return;
    this.tickTimer = setInterval(() => this.tick(), 500);
  }

  stop(): void {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }

  private get doorClosed(): boolean {
    return this.doorDistanceCm >= 0 && this.doorDistanceCm <= 15;
  }

  private getDensityForThickness(thickness: MilkThickness): number {
    const s = getSettings();
    if (thickness === 'Thin') return s.densityThin;
    if (thickness === 'Thick') return s.densityThick;
    return s.densityMedium;
  }

  private computeTargetMassG(volumeMl: number, thickness: MilkThickness): number {
    const settings = getSettings();
    const rho = this.getDensityForThickness(thickness);
    return Number((volumeMl * rho + settings.servoTransitOffsetG).toFixed(1));
  }

  private computeCoconutLed(pct: number): CoconutLevelLed {
    if (pct < 30) return 'Low';
    if (pct < 70) return 'Medium';
    return 'High';
  }

  private evaluateFaults(): string[] {
    const faults: string[] = [];
    if (!this.connected) faults.push('Communication link lost with microcontroller');
    if (this.emergencyStopLatched) faults.push('E-Stop NO (GPIO 32) PRESSED (LOW)');
    if (!this.safetyMonitorHigh || this.faultSensor === 'safetyMonitor') {
      faults.push('Safety Monitor (GPIO 35) LOW');
    }
    if (this.doorDistanceCm < 0) faults.push('HC-SR04 Door (GPIO 25/23) TIMEOUT');
    else if (!this.doorClosed) faults.push(`HC-SR04 Door Open (${this.doorDistanceCm.toFixed(1)} cm)`);
    if (!this.containerPresent) faults.push('HW-201 Scrap IR (GPIO 34) LOW — No container/scrap');
    if (this.reservoirLevelPct < 15) faults.push('Float Switch (GPIO 27) LOW — Reservoir < 15%');
    if (!this.upperHx711Ready || this.faultSensor === 'upperHx711') {
      faults.push('Upper HX711 (GPIO 16/17) NOT READY');
    }
    if (!this.lowerHx711Ready || this.faultSensor === 'hx711') {
      faults.push('Lower HX711 (GPIO 21/22) NOT READY');
    }
    if (this.vibrationHigh || this.faultSensor === 'vibration') {
      faults.push('SW-420 Vibration (GPIO 36) HIGH');
    }
    if (this.faultSensor === 'tcrt5000') faults.push('Motor RPM IR (GPIO 39) sensor fault');
    if (this.faultSensor === 'containerIr') faults.push('HW-201 Scrap IR (GPIO 34) sensor fault');
    if (this.faultSensor === 'reservoir') faults.push('Float Switch (GPIO 27) sensor fault');
    if (this.faultSensor === 'doorInterlock') faults.push('HC-SR04 Door (GPIO 25/23) sensor fault');
    if (this.faultSensor === 'temperature') faults.push('DS18B20 Temp (GPIO 13) disconnected');
    return faults;
  }

  private haltHardwareImmediately(reason: string, severity: 'warning' | 'critical'): void {
    const wasActive =
      this.state === 'Preparing' ||
      this.state === 'Extracting' ||
      this.state === 'Filtering' ||
      this.state === 'Dispensing';

    this.motorRelayOn = false;
    this.motorPwmPct = 0;
    this.actualRpm = 0;
    this.waterPumpActive = false;
    this.dispensingServoAngle = 15;
    this.paused = false;

    if (wasActive) {
      saveSession({
        timestamp: new Date().toISOString(),
        recipeName: this.activeRecipeName,
        targetVolumeMl: this.targetVolumeMl,
        targetWeightG: this.targetWeightG,
        actualWeightG: Number(this.dispensedWeightG.toFixed(1)),
        actualVolumeMl: Number(this.dispensedVolumeMl.toFixed(1)),
        milkThickness: this.milkThickness,
        durationSec: Math.round(this.elapsedSec),
        targetRpm: this.targetRpm,
        status: 'Error',
        source: this.activeSource,
      });
    }

    this.state = 'Error';
    this.stepDescription = `Hardware safety halt: ${reason}`;
    createAlert('Safety Interlock Triggered', reason, severity);
    this.emitSerialLog(`[MCU] SAFETY HALT: ${reason}`);
  }

  private emitSerialLog(line: string): void {
    this.emit('serial', { line, timestamp: new Date().toISOString() });
  }

  private tick(): void {
    const faults = this.evaluateFaults();

    // Hardware safety interlocks always override software state
    if (
      this.emergencyStopLatched ||
      !this.safetyMonitorHigh ||
      !this.doorClosed ||
      !this.connected ||
      this.faultSensor !== null ||
      (this.state === 'Dispensing' && !this.containerPresent) ||
      ((this.state === 'Preparing' || this.state === 'Extracting') &&
        this.reservoirLevelPct < 15 &&
        this.waterAdditionEnabled)
    ) {
      if (
        this.state === 'Preparing' ||
        this.state === 'Extracting' ||
        this.state === 'Filtering' ||
        this.state === 'Dispensing'
      ) {
        this.haltHardwareImmediately(faults[0] ?? 'Safety interlock condition failed', 'critical');
      } else if (
        this.state !== 'Error' &&
        (this.emergencyStopLatched || !this.safetyMonitorHigh || !this.connected || this.faultSensor !== null)
      ) {
        this.state = 'Error';
        this.motorRelayOn = false;
        this.motorPwmPct = 0;
        this.actualRpm = 0;
        this.waterPumpActive = false;
        this.dispensingServoAngle = 15;
        this.stepDescription = faults[0] ?? 'Hardware fault active';
      }
      this.emitTelemetry();
      return;
    }

    if (this.paused) {
      this.motorRelayOn = false;
      this.motorPwmPct = 0;
      this.actualRpm = Math.max(0, Math.round(this.actualRpm * 0.5));
      this.waterPumpActive = false;
      this.dispensingServoAngle = 15;
      this.emitTelemetry();
      return;
    }

    const rho = this.getDensityForThickness(this.milkThickness);

    if (this.state === 'Preparing') {
      this.preparingElapsedSec += 0.5;
      if (this.preparingElapsedSec <= 1.0) {
        this.stepDescription = 'Verifying 10 GPIO sensors & taring Upper/Lower HX711';
        this.loadCellWeightG = 0;
        this.loadCellTared = true;
      } else if (this.waterAdditionEnabled && this.preparingElapsedSec <= 3.5) {
        this.waterPumpActive = true;
        this.stepDescription = `Water Pump L298N ON (${this.waterVolumeMl} mL metered from reservoir)`;
        this.reservoirLevelPct = Math.max(10, Number((this.reservoirLevelPct - 0.8).toFixed(1)));
      } else {
        this.waterPumpActive = false;
        this.state = 'Extracting';
        this.motorRelayOn = true;
        this.elapsedSec = 0;
        this.stepDescription = `775 Motor Relay ON · Spinning at ${this.targetRpm} RPM`;
      }
    } else if (this.state === 'Extracting') {
      this.elapsedSec += 0.5;
      this.motorRelayOn = true;
      const targetPwm = Math.min(100, Math.round((this.targetRpm / 1800) * 100));
      this.motorPwmPct = targetPwm;
      const rampRatio = Math.min(1, this.elapsedSec / 2.5);
      const jitter = Math.round((Math.random() - 0.5) * 18);
      this.actualRpm = Math.max(0, Math.round(this.targetRpm * rampRatio + jitter * rampRatio));
      if (this.temperatureC !== null) {
        this.temperatureC = Number(Math.min(48, this.temperatureC + 0.08).toFixed(1));
      }

      this.availableBowlMilkMl = Math.min(800, this.availableBowlMilkMl + 3.5);
      this.stepDescription = `Extracting & spinning basket · ${Math.max(0, Math.ceil(this.targetDurationSec - this.elapsedSec))}s remaining`;

      if (this.elapsedSec >= this.targetDurationSec) {
        this.motorRelayOn = false;
        this.motorPwmPct = 0;
        this.actualRpm = 0;
        this.state = 'Filtering';
        this.filteringElapsedSec = 0;
        this.stepDescription = 'Filtering extract through food-grade stainless-steel mesh';
      }
    } else if (this.state === 'Filtering') {
      this.filteringElapsedSec += 0.5;
      this.actualRpm = Math.max(0, Math.round(this.actualRpm * 0.4));
      if (this.filteringElapsedSec >= 2.0) {
        this.actualRpm = 0;
        this.state = 'Dispensing';
        this.dispensingServoAngle = 90; // MG996R Open (90 deg)
        this.stepDescription = `MG996R Servo Open (90°) · Monitoring Lower HX711 until ${this.targetWeightG} g`;
      }
    } else if (this.state === 'Dispensing') {
      this.dispensingServoAngle = 90;
      const remainingG = this.targetWeightG - this.dispensedWeightG;
      const flowStepG = remainingG > 35 ? 22 + Math.random() * 6 : Math.max(4, remainingG * 0.55);
      this.dispensedWeightG = Number(Math.min(this.targetWeightG, this.dispensedWeightG + flowStepG).toFixed(1));
      this.loadCellWeightG = this.dispensedWeightG;
      this.dispensedVolumeMl = Number((this.dispensedWeightG / rho).toFixed(1));
      this.availableBowlMilkMl = Math.max(0, this.availableBowlMilkMl - flowStepG / rho);

      if (this.dispensedWeightG >= this.targetWeightG - 0.2) {
        this.dispensingServoAngle = 15; // Close (15 deg)
        this.dispensedWeightG = Number((this.targetWeightG - Math.random() * 0.6).toFixed(1));
        this.loadCellWeightG = this.dispensedWeightG;
        this.dispensedVolumeMl = Number((this.dispensedWeightG / rho).toFixed(1));
        this.state = 'Completed';
        this.stepDescription = `Dispensing complete · Servo closed (15°) at ${this.dispensedWeightG} g (${this.dispensedVolumeMl} mL)`;

        incrementMachineCounters(this.targetDurationSec);
        const saved: SessionRecord = saveSession({
          timestamp: new Date().toISOString(),
          recipeName: this.activeRecipeName,
          targetVolumeMl: this.targetVolumeMl,
          targetWeightG: this.targetWeightG,
          actualWeightG: this.dispensedWeightG,
          actualVolumeMl: this.dispensedVolumeMl,
          milkThickness: this.milkThickness,
          durationSec: Math.round(this.elapsedSec || this.targetDurationSec),
          targetRpm: this.targetRpm,
          status: 'Completed',
          source: this.activeSource,
        });
        const settings = getSettings();
        if (settings.notifyCycleComplete) {
          createAlert(
            'Cycle Complete',
            `Session ${saved.id} (${this.activeRecipeName}) dispensed ${this.dispensedVolumeMl} mL (${this.dispensedWeightG} g).`,
            'info'
          );
        }
        const counters = getMachineCounters();
        if (settings.notifyFilterReminder && counters.cyclesSinceFilterClean >= settings.filterCleanIntervalCycles) {
          createAlert(
            'Filter Cleaning Due',
            `Mesh filter reached ${counters.cyclesSinceFilterClean} cycles. Sanitization recommended.`,
            'warning'
          );
        }
      }
    } else if (this.state === 'Idle') {
      // Reflect manual overrides when Idle (e.g. manual motor on / pump on / servo angle)
      if (this.motorRelayOn) {
        this.motorPwmPct = 100;
        const jitter = Math.round((Math.random() - 0.5) * 20);
        this.actualRpm = Math.max(900, this.targetRpm + jitter);
      } else {
        this.motorPwmPct = 0;
        this.actualRpm = 0;
      }
      if (this.dispensingServoAngle >= 45 && this.availableBowlMilkMl > 0) {
        const flow = this.dispensingServoAngle >= 90 ? 12.4 : 5.8;
        this.loadCellWeightG = Number((this.loadCellWeightG + flow).toFixed(1));
        this.loadCellTared = false;
      }
      if (this.temperatureC !== null && !this.motorRelayOn) {
        this.temperatureC = Number(Math.max(27.5, this.temperatureC - 0.03).toFixed(1));
      }
    }

    this.emitTelemetry();
  }

  private emitTelemetry(): void {
    const payload = this.getTelemetry();
    this.emit('telemetry', payload);
    this.emit('serial_data', formatSerialDataLine(payload));
  }

  getTelemetry(): MachineTelemetryPayload {
    const settings = getSettings();
    const counters = getMachineCounters();
    const faults = this.evaluateFaults();
    const safetyOk = faults.length === 0;

    let progressPct = 0;
    if (this.state === 'Preparing') {
      progressPct = Math.min(12, Math.round((this.preparingElapsedSec / 3.5) * 12));
    } else if (this.state === 'Extracting') {
      progressPct = 12 + Math.min(68, Math.round((this.elapsedSec / Math.max(1, this.targetDurationSec)) * 68));
    } else if (this.state === 'Filtering') {
      progressPct = 80 + Math.min(5, Math.round((this.filteringElapsedSec / 2.0) * 5));
    } else if (this.state === 'Dispensing') {
      progressPct = 85 + Math.min(15, Math.round((this.dispensedWeightG / Math.max(1, this.targetWeightG)) * 15));
    } else if (this.state === 'Completed') {
      progressPct = 100;
    }

    const remainingSec =
      this.state === 'Extracting'
        ? Math.max(0, Math.ceil(this.targetDurationSec - this.elapsedSec))
        : this.state === 'Preparing'
        ? this.targetDurationSec
        : 0;

    return {
      mode: 'SIMULATION',
      connected: this.connected,
      machineName: settings.machineName,
      firmwareVersion: 'ESP32-GPIO Bridge (115200 baud)',
      state: this.state,
      stepDescription: this.stepDescription,
      activeRecipeName: this.activeRecipeName,
      targetDurationSec: this.targetDurationSec,
      elapsedSec: Math.round(this.elapsedSec),
      remainingSec,
      targetRpm: this.targetRpm,
      milkThickness: this.milkThickness,
      waterAdditionEnabled: this.waterAdditionEnabled,
      waterVolumeMl: this.waterVolumeMl,
      targetVolumeMl: this.targetVolumeMl,
      targetWeightG: this.targetWeightG,
      dispensedVolumeMl: this.dispensedVolumeMl,
      dispensedWeightG: this.dispensedWeightG,
      progressPct,
      paused: this.paused,
      safetyOk,
      activeFaults: faults,
      sensors: {
        tcrt5000Rpm: this.actualRpm,
        tcrt5000Connected: this.connected && this.faultSensor !== 'tcrt5000',
        tcrt5000Status: this.faultSensor === 'tcrt5000' ? 'Fault' : 'Normal',
        upperHx711WeightG: this.upperHx711WeightG,
        upperHx711Ready: this.upperHx711Ready && this.faultSensor !== 'upperHx711',
        upperHx711Tared: this.upperHx711Tared,
        upperHx711Status: !this.upperHx711Ready || this.faultSensor === 'upperHx711' ? 'Fault' : 'Normal',
        hx711WeightG: this.loadCellWeightG,
        hx711Ready: this.lowerHx711Ready && this.faultSensor !== 'hx711',
        hx711Connected: this.connected && this.lowerHx711Ready && this.faultSensor !== 'hx711',
        hx711Tared: this.loadCellTared,
        hx711Status: !this.lowerHx711Ready || this.faultSensor === 'hx711' ? 'Fault' : 'Normal',
        scrapIrHigh: this.containerPresent,
        containerIrDetected: this.containerPresent,
        containerIrConnected: this.connected && this.faultSensor !== 'containerIr',
        containerIrStatus:
          this.faultSensor === 'containerIr' ? 'Fault' : this.containerPresent ? 'Normal' : 'Warning',
        floatSwitchHigh: this.reservoirLevelPct >= 15,
        reservoirFloatOk: this.reservoirLevelPct >= 15,
        reservoirLevelPct: this.reservoirLevelPct,
        reservoirConnected: this.connected && this.faultSensor !== 'reservoir',
        reservoirStatus:
          this.faultSensor === 'reservoir'
            ? 'Fault'
            : this.reservoirLevelPct < 15
            ? 'Warning'
            : 'Normal',
        doorDistanceCm: this.doorDistanceCm,
        doorInterlockClosed: this.doorClosed,
        doorInterlockConnected: this.connected && this.doorDistanceCm >= 0 && this.faultSensor !== 'doorInterlock',
        doorInterlockStatus:
          this.faultSensor === 'doorInterlock' || this.doorDistanceCm < 0
            ? 'Fault'
            : this.doorClosed
            ? 'Normal'
            : 'Warning',
        temperatureC: this.faultSensor === 'temperature' ? null : this.temperatureC,
        temperatureStatus:
          this.faultSensor === 'temperature'
            ? 'Fault'
            : this.temperatureC !== null && this.temperatureC > 65
            ? 'Warning'
            : 'Normal',
        vibrationHigh: this.vibrationHigh || this.faultSensor === 'vibration',
        vibrationStatus:
          this.faultSensor === 'vibration' ? 'Fault' : this.vibrationHigh ? 'Warning' : 'Normal',
        estopOkHigh: !this.emergencyStopLatched,
        safetyMonitorHigh: this.safetyMonitorHigh && this.faultSensor !== 'safetyMonitor',
        safetyMonitorStatus: !this.safetyMonitorHigh || this.faultSensor === 'safetyMonitor' ? 'Fault' : 'Normal',
        coconutFillPct: this.coconutFillPct,
        coconutLevelLed: this.computeCoconutLed(this.coconutFillPct),
      },
      actuators: {
        motorRelayOn: this.motorRelayOn,
        motorPwmPct: this.motorPwmPct,
        waterPumpActive: this.waterPumpActive,
        dispensingServoAngle: this.dispensingServoAngle,
        emergencyStopLatched: this.emergencyStopLatched,
      },
      todayCompletedCount: counters.todayCompletedCount,
      totalMotorHours: counters.totalMotorHours,
      totalCycles: counters.totalCycles,
      cyclesSinceFilterClean: counters.cyclesSinceFilterClean,
      timestamp: new Date().toISOString(),
    };
  }

  private handleSerialTextCommand(raw: string): { ok: boolean; message: string } {
    const cmd = raw.trim().toLowerCase();
    if (!cmd) return { ok: false, message: 'Empty serial command.' };

    if (cmd === 'stop') {
      const r = this.executeCommand({ type: 'STOP' });
      return { ok: r.ok, message: '[MCU] STOP ALL executed -> Motor OFF, Pump OFF, Servo 15°' };
    }
    if (cmd === 'motor on') {
      const r = this.executeCommand({ type: 'MOTOR_ON' });
      return { ok: r.ok, message: r.ok ? '[MCU] 775 Motor Relay (GPIO18) -> ON' : `[MCU] ERR: ${r.message}` };
    }
    if (cmd === 'motor off') {
      const r = this.executeCommand({ type: 'MOTOR_OFF' });
      return { ok: r.ok, message: '[MCU] 775 Motor Relay (GPIO18) -> OFF' };
    }
    if (cmd === 'pump on') {
      const r = this.executeCommand({ type: 'PUMP_ON' });
      return { ok: r.ok, message: r.ok ? '[MCU] Water Pump L298N (GPIO26/33) -> ON' : `[MCU] ERR: ${r.message}` };
    }
    if (cmd === 'pump off') {
      const r = this.executeCommand({ type: 'PUMP_OFF' });
      return { ok: r.ok, message: '[MCU] Water Pump L298N (GPIO26/33) -> OFF' };
    }
    if (cmd === 't1') {
      const r = this.executeCommand({ type: 'TARE_UPPER' });
      return { ok: r.ok, message: '[MCU] Upper HX711 (16/17) tared -> 0.0 g' };
    }
    if (cmd === 't2') {
      const r = this.executeCommand({ type: 'TARE_LOWER' });
      return { ok: r.ok, message: '[MCU] Lower HX711 (21/22) tared -> 0.0 g' };
    }
    if (cmd.startsWith('servo ')) {
      const angle = Number(cmd.slice(6).trim());
      if (Number.isFinite(angle) && angle >= 0 && angle <= 180) {
        const r = this.executeCommand({ type: 'SET_SERVO', payload: { angle } });
        return { ok: r.ok, message: r.ok ? `[MCU] MG996R Servo (GPIO19) -> ${angle}°` : `[MCU] ERR: ${r.message}` };
      }
      return { ok: false, message: '[MCU] ERR: Invalid servo angle (expected 0-180)' };
    }
    if (cmd === 'help' || cmd === '?') {
      return {
        ok: true,
        message: '[MCU] Commands: motor on | motor off | pump on | pump off | servo 15|45|90 | t1 | t2 | stop',
      };
    }

    return { ok: true, message: `[MCU] RX: "${raw.trim()}"` };
  }

  executeCommand(cmd: MachineCommand): { ok: boolean; message: string; telemetry: MachineTelemetryPayload } {
    const settings = getSettings();

    if (cmd.type === 'SIM_SET_CONDITION') {
      const p = cmd.payload;
      if (p.doorClosed !== undefined) this.doorDistanceCm = p.doorClosed ? 4.2 : 28.5;
      if (p.doorDistanceCm !== undefined) this.doorDistanceCm = p.doorDistanceCm;
      if (p.containerPresent !== undefined) this.containerPresent = p.containerPresent;
      if (p.reservoirLevelPct !== undefined) this.reservoirLevelPct = Math.max(0, Math.min(100, p.reservoirLevelPct));
      if (p.coconutFillPct !== undefined) this.coconutFillPct = Math.max(0, Math.min(100, p.coconutFillPct));
      if (p.upperHx711Ready !== undefined) this.upperHx711Ready = p.upperHx711Ready;
      if (p.lowerHx711Ready !== undefined) this.lowerHx711Ready = p.lowerHx711Ready;
      if (p.temperatureC !== undefined) this.temperatureC = p.temperatureC;
      if (p.vibrationHigh !== undefined) this.vibrationHigh = p.vibrationHigh;
      if (p.safetyMonitorHigh !== undefined) this.safetyMonitorHigh = p.safetyMonitorHigh;
      if (p.emergencyStop !== undefined) {
        this.emergencyStopLatched = p.emergencyStop;
        if (p.emergencyStop) {
          this.haltHardwareImmediately('E-Stop NO (GPIO 32) pressed', 'critical');
        }
      }
      if (p.commConnected !== undefined) this.connected = p.commConnected;
      if (p.faultSensor !== undefined) this.faultSensor = p.faultSensor;

      if (this.state === 'Error' && this.evaluateFaults().length === 0) {
        this.state = 'Idle';
        this.stepDescription = 'Safety interlocks restored — Ready for manual or cycle start';
      }
      this.emitTelemetry();
      return { ok: true, message: 'Simulation hardware condition updated', telemetry: this.getTelemetry() };
    }

    if (cmd.type === 'SIM_RESET_ALL') {
      this.connected = true;
      this.doorDistanceCm = 4.2;
      this.containerPresent = true;
      this.reservoirLevelPct = 82;
      this.coconutFillPct = 74;
      this.upperHx711Ready = true;
      this.lowerHx711Ready = true;
      this.temperatureC = 28.4;
      this.vibrationHigh = false;
      this.safetyMonitorHigh = true;
      this.emergencyStopLatched = false;
      this.faultSensor = null;
      this.paused = false;
      this.motorRelayOn = false;
      this.motorPwmPct = 0;
      this.actualRpm = 0;
      this.waterPumpActive = false;
      this.dispensingServoAngle = 15;
      this.state = 'Idle';
      this.stepDescription = 'Standby — All safety interlocks verified';
      this.emitSerialLog('[MCU] All sensors & safety interlocks reset to nominal');
      this.emitTelemetry();
      return { ok: true, message: 'Simulation sensors reset to nominal state', telemetry: this.getTelemetry() };
    }

    if (!this.connected) {
      return { ok: false, message: 'Machine communication offline. Cannot transmit command.', telemetry: this.getTelemetry() };
    }

    if (cmd.type === 'RAW_SERIAL_CMD') {
      const rawCmd = cmd.payload?.command ?? '';
      this.emitSerialLog(`> ${rawCmd}`);
      const res = this.handleSerialTextCommand(rawCmd);
      this.emitSerialLog(res.message);
      return { ok: res.ok, message: res.message, telemetry: this.getTelemetry() };
    }

    if (cmd.type === 'TARE_UPPER') {
      this.upperHx711WeightG = 0;
      this.upperHx711Tared = true;
      this.emitSerialLog('> t1');
      this.emitSerialLog('[MCU] Upper HX711 (16/17) tared to 0.0 g');
      this.emitTelemetry();
      return { ok: true, message: 'Upper HX711 (16/17) tared to 0.0 g.', telemetry: this.getTelemetry() };
    }

    if (cmd.type === 'TARE_LOWER' || cmd.type === 'TARE_LOAD_CELL') {
      if (this.state === 'Dispensing') {
        return { ok: false, message: 'Cannot tare Lower HX711 while dispensing is active.', telemetry: this.getTelemetry() };
      }
      this.loadCellWeightG = 0;
      this.dispensedWeightG = 0;
      this.dispensedVolumeMl = 0;
      this.loadCellTared = true;
      this.emitSerialLog('> t2');
      this.emitSerialLog('[MCU] Lower HX711 (21/22) tared to 0.0 g');
      this.emitTelemetry();
      return { ok: true, message: 'Lower HX711 (21/22) tared to 0.0 g.', telemetry: this.getTelemetry() };
    }

    if (cmd.type === 'MOTOR_ON') {
      const faults = this.evaluateFaults();
      if (this.emergencyStopLatched || !this.safetyMonitorHigh || !this.doorClosed) {
        return { ok: false, message: `Safety interlock blocked motor: ${faults[0]}`, telemetry: this.getTelemetry() };
      }
      this.motorRelayOn = true;
      this.motorPwmPct = 100;
      this.actualRpm = this.targetRpm;
      this.stepDescription = 'Manual override · 775 Motor Relay (GPIO18) ON';
      this.emitSerialLog('> motor on');
      this.emitSerialLog('[MCU] 775 Motor Relay (GPIO18) ON');
      this.emitTelemetry();
      return { ok: true, message: '775 Motor Relay (GPIO18) turned ON.', telemetry: this.getTelemetry() };
    }

    if (cmd.type === 'MOTOR_OFF') {
      this.motorRelayOn = false;
      this.motorPwmPct = 0;
      this.actualRpm = 0;
      if (this.state === 'Idle') {
        this.stepDescription = '775 Motor Relay (GPIO18) OFF — Standby';
      }
      this.emitSerialLog('> motor off');
      this.emitSerialLog('[MCU] 775 Motor Relay (GPIO18) OFF');
      this.emitTelemetry();
      return { ok: true, message: '775 Motor Relay (GPIO18) turned OFF.', telemetry: this.getTelemetry() };
    }

    if (cmd.type === 'PUMP_ON') {
      if (this.emergencyStopLatched || !this.safetyMonitorHigh) {
        return { ok: false, message: 'E-Stop or Safety Monitor blocked water pump.', telemetry: this.getTelemetry() };
      }
      this.waterPumpActive = true;
      if (this.state === 'Idle') {
        this.stepDescription = 'Manual override · Water Pump L298N (GPIO26/33) ON';
      }
      this.emitSerialLog('> pump on');
      this.emitSerialLog('[MCU] Water Pump L298N (GPIO26/33) ON');
      this.emitTelemetry();
      return { ok: true, message: 'Water Pump L298N (GPIO26/33) turned ON.', telemetry: this.getTelemetry() };
    }

    if (cmd.type === 'PUMP_OFF') {
      this.waterPumpActive = false;
      if (this.state === 'Idle') {
        this.stepDescription = 'Water Pump L298N (GPIO26/33) OFF — Standby';
      }
      this.emitSerialLog('> pump off');
      this.emitSerialLog('[MCU] Water Pump L298N (GPIO26/33) OFF');
      this.emitTelemetry();
      return { ok: true, message: 'Water Pump L298N (GPIO26/33) turned OFF.', telemetry: this.getTelemetry() };
    }

    if (cmd.type === 'SET_SERVO') {
      const angle = Math.max(0, Math.min(180, Math.round(cmd.payload?.angle ?? 15)));
      if (this.emergencyStopLatched || !this.safetyMonitorHigh) {
        return { ok: false, message: 'Safety monitor blocked servo movement.', telemetry: this.getTelemetry() };
      }
      this.dispensingServoAngle = angle;
      if (this.state === 'Idle') {
        const label = angle <= 20 ? 'Closed' : angle <= 55 ? 'Half' : 'Open';
        this.stepDescription = `MG996R Servo (GPIO19) set to ${angle}° (${label})`;
      }
      this.emitSerialLog(`> servo ${angle}`);
      this.emitSerialLog(`[MCU] MG996R Dispensing Servo (GPIO19) -> ${angle}°`);
      this.emitTelemetry();
      return { ok: true, message: `MG996R Servo set to ${angle}°.`, telemetry: this.getTelemetry() };
    }

    if (cmd.type === 'CLEAR_ERROR') {
      const faults = this.evaluateFaults();
      if (faults.length > 0) {
        return { ok: false, message: `Cannot clear fault: ${faults[0]}`, telemetry: this.getTelemetry() };
      }
      this.state = 'Idle';
      this.paused = false;
      this.stepDescription = 'Standby — All safety interlocks verified';
      this.emitTelemetry();
      return { ok: true, message: 'Machine returned to Idle standby.', telemetry: this.getTelemetry() };
    }

    if (cmd.type === 'STOP') {
      const wasActive =
        this.state === 'Preparing' ||
        this.state === 'Extracting' ||
        this.state === 'Filtering' ||
        this.state === 'Dispensing';
      this.motorRelayOn = false;
      this.motorPwmPct = 0;
      this.actualRpm = 0;
      this.waterPumpActive = false;
      this.dispensingServoAngle = 15;
      this.paused = false;
      if (wasActive) {
        saveSession({
          timestamp: new Date().toISOString(),
          recipeName: this.activeRecipeName,
          targetVolumeMl: this.targetVolumeMl,
          targetWeightG: this.targetWeightG,
          actualWeightG: Number(this.dispensedWeightG.toFixed(1)),
          actualVolumeMl: Number(this.dispensedVolumeMl.toFixed(1)),
          milkThickness: this.milkThickness,
          durationSec: Math.round(this.elapsedSec),
          targetRpm: this.targetRpm,
          status: 'Stopped',
          source: this.activeSource,
        });
      }
      this.state = 'Idle';
      this.stepDescription = 'STOP ALL executed — Motor OFF, Pump OFF, Servo Closed (15°)';
      this.emitSerialLog('> stop');
      this.emitSerialLog('[MCU] STOP ALL executed safely');
      this.emitTelemetry();
      return { ok: true, message: 'All actuators stopped safely.', telemetry: this.getTelemetry() };
    }

    if (cmd.type === 'PAUSE') {
      if (this.state === 'Extracting' || this.state === 'Dispensing' || this.state === 'Preparing') {
        this.paused = true;
        this.motorRelayOn = false;
        this.motorPwmPct = 0;
        this.waterPumpActive = false;
        this.dispensingServoAngle = 15;
        this.stepDescription = `Paused during ${this.state} — Awaiting operator resume`;
        this.emitTelemetry();
        return { ok: true, message: 'Cycle paused.', telemetry: this.getTelemetry() };
      }
      return { ok: false, message: 'Machine is not in an active cycle.', telemetry: this.getTelemetry() };
    }

    if (cmd.type === 'RESUME') {
      const faults = this.evaluateFaults();
      if (faults.length > 0) {
        return { ok: false, message: `Safety check failed: ${faults[0]}`, telemetry: this.getTelemetry() };
      }
      if (this.paused) {
        this.paused = false;
        if (this.state === 'Extracting') this.motorRelayOn = true;
        this.stepDescription = `Resumed ${this.state}`;
        this.emitTelemetry();
        return { ok: true, message: 'Cycle resumed.', telemetry: this.getTelemetry() };
      }
      return { ok: false, message: 'Machine is not paused.', telemetry: this.getTelemetry() };
    }

    if (cmd.type === 'START_EXTRACTION') {
      const faults = this.evaluateFaults();
      if (faults.length > 0) {
        return { ok: false, message: `Safety interlock blocked start: ${faults[0]}`, telemetry: this.getTelemetry() };
      }
      if (this.state !== 'Idle' && this.state !== 'Completed') {
        return { ok: false, message: `Machine busy in state ${this.state}. Stop current cycle first.`, telemetry: this.getTelemetry() };
      }

      const p = cmd.payload;
      const clampedRpm = Math.max(settings.minRpmLimit, Math.min(settings.maxRpmLimit, p.targetRpm));
      const clampedDuration = Math.max(10, Math.min(600, p.targetDurationSec));
      const clampedVol = Math.max(20, Math.min(1500, p.targetVolumeMl));

      this.activeRecipeName = p.recipeName || 'Custom Extraction';
      this.activeSource = p.source;
      this.targetDurationSec = clampedDuration;
      this.targetRpm = clampedRpm;
      this.milkThickness = p.milkThickness;
      this.waterAdditionEnabled = p.waterAdditionEnabled;
      this.waterVolumeMl = p.waterVolumeMl;
      this.targetVolumeMl = clampedVol;
      this.targetWeightG = this.computeTargetMassG(clampedVol, p.milkThickness);
      this.elapsedSec = 0;
      this.preparingElapsedSec = 0;
      this.filteringElapsedSec = 0;
      this.dispensedWeightG = 0;
      this.dispensedVolumeMl = 0;
      this.loadCellWeightG = 0;
      this.loadCellTared = true;
      this.paused = false;
      this.state = 'Preparing';
      this.stepDescription = 'Initializing sensors, taring HX711 & priming water pump';
      this.emitSerialLog(`[MCU] Cycle started: ${this.activeRecipeName} (${clampedVol} mL)`);
      this.emitTelemetry();
      return { ok: true, message: 'Extraction sequence started.', telemetry: this.getTelemetry() };
    }

    if (cmd.type === 'START_DISPENSE') {
      const faults = this.evaluateFaults();
      if (faults.length > 0) {
        return { ok: false, message: `Safety interlock blocked dispense: ${faults[0]}`, telemetry: this.getTelemetry() };
      }
      if (this.state !== 'Idle' && this.state !== 'Completed') {
        return { ok: false, message: `Machine busy in state ${this.state}.`, telemetry: this.getTelemetry() };
      }

      const p = cmd.payload;
      const clampedVol = Math.max(20, Math.min(1500, p.targetVolumeMl));
      this.activeRecipeName = p.recipeName || 'Direct Dispense';
      this.activeSource = p.source;
      this.milkThickness = p.milkThickness;
      this.targetVolumeMl = clampedVol;
      this.targetWeightG = this.computeTargetMassG(clampedVol, p.milkThickness);
      this.targetDurationSec = 0;
      this.elapsedSec = 0;
      this.dispensedWeightG = 0;
      this.dispensedVolumeMl = 0;
      this.loadCellWeightG = 0;
      this.loadCellTared = true;
      this.paused = false;
      this.state = 'Dispensing';
      this.dispensingServoAngle = 90;
      this.stepDescription = `MG996R Servo Open (90°) · Target ${this.targetWeightG} g`;
      this.emitSerialLog(`> servo 90`);
      this.emitSerialLog(`[MCU] Dispensing to ${this.targetWeightG} g target`);
      this.emitTelemetry();
      return { ok: true, message: 'Dispensing started.', telemetry: this.getTelemetry() };
    }

    return { ok: false, message: 'Unknown command', telemetry: this.getTelemetry() };
  }
}

export const hardwareAdapter: HardwareAdapter = new SimulationHardwareAdapter();
