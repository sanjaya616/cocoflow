import React, { useEffect, useState } from 'react';
import type { MachineTelemetryPayload } from '../types/machine.ts';

type Props = { telemetry: MachineTelemetryPayload | null };

const display = (n: number | null | undefined, unit = '') =>
  n === null || n === undefined || !Number.isFinite(n) ? '—' : `${n}${unit}`;

export const WorkflowTelemetry: React.FC<Props> = ({ telemetry }) => {
  const s = telemetry?.sensors;
  const a = telemetry?.actuators;
  const [clockMs, setClockMs] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setClockMs(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, []);
  const sampleTime = telemetry?.timestamp ? Date.parse(telemetry.timestamp) : NaN;
  const sampleAgeMs = Number.isFinite(sampleTime) ? Math.max(0, clockMs - sampleTime) : Infinity;
  const isLive = telemetry?.mode === 'HARDWARE' && sampleAgeMs < 2000;
  const upperWeight = !s?.upperHx711Ready ? 'NOT READY' : display(s.upperHx711WeightG, ' g');
  const lowerWeight = !s?.hx711Ready ? 'NOT READY' : display(s.hx711WeightG, ' g');
  const scrapDetected = s?.scrapDetected ?? s?.containerIrDetected;
  const lidClosed = s?.safetyLidClosed ?? s?.doorInterlockClosed;
  const doorKnown = a?.stepperDoorPositionKnown ?? false;
  const doorOpen = a?.stepperDoorOpen ?? false;
  const readings: Array<[string, string, string]> = [
    ['Coconut scrap', upperWeight, s?.upperHx711Ready ? (s.upperHx711Calibrated === false ? 'Calibration needed' : 'HX711 ready') : 'HX711 not ready'],
    ['Collected milk', lowerWeight, s?.hx711Ready ? (s.lowerHx711Calibrated === false ? 'Calibration needed' : 'HX711 ready') : 'HX711 not ready'],
    ['Scrap IR sensor', scrapDetected === undefined ? '—' : scrapDetected ? 'OBJECT DETECTED' : 'No object', `Raw: ${display(s?.scrapIrRaw)}`],
    ['Motor RPM', display(s?.tcrt5000Rpm, ' RPM'), s?.tcrt5000Connected ? 'RPM sensor connected' : 'RPM sensor status unknown'],
    ['Water tank', s ? (s.reservoirFloatOk ? 'WATER AVAILABLE' : 'LOW / EMPTY') : '—', `Float raw: ${display(s?.floatRaw)}`],
    ['Safety lid', s ? (lidClosed ? 'CLOSED' : 'OPEN') : '—', `Ultrasonic: ${display(s?.safetyLidDistanceCm ?? s?.doorDistanceCm, ' cm')}`],
    ['Temperature', display(s?.temperatureC, ' °C'), s?.temperatureStatus ?? 'No reading'],
    ['Vibration', s ? (s.vibrationHigh ? 'VIBRATION DETECTED' : 'Normal') : '—', `Raw: ${display(s?.vibrationRaw)}`],
    ['775 motor', a ? (a.motorRelayOn ? 'ON' : 'OFF') : '—', `Remaining: ${display(telemetry?.motorRemainingSec, ' s')}`],
    ['Water pump', a ? (a.waterPumpActive ? 'ON' : 'OFF') : '—', `Remaining: ${display(telemetry?.pumpRemainingSec, ' s')}`],
    ['Dispensing stepper door', doorKnown ? (doorOpen ? 'OPEN (estimated)' : 'CLOSED (estimated)') : 'POSITION UNKNOWN', `No limit-switch feedback · opens in ${display(telemetry?.doorOpenCountdownSec, ' s')}`],
    ['Cycle', telemetry?.workflowStage ?? telemetry?.state ?? 'Waiting for ESP32', `Mode: ${telemetry?.workflowMode ?? '—'} · Milk cutoff: ${display(telemetry?.milkTargetWeightG ?? telemetry?.targetWeightG, ' g')}`],
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DDE7E1] bg-white px-4 py-3 text-sm dark:border-[#263B34] dark:bg-[#10241E]">
        <span className="font-semibold text-[#17382F] dark:text-white">Live ESP32 telemetry</span>
        <span className={`font-bold ${isLive ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'}`}>
          {isLive ? 'LIVE' : telemetry ? `STALE · last update ${Number.isFinite(sampleAgeMs) ? `${Math.floor(sampleAgeMs / 1000)}s ago` : 'unknown'}` : 'WAITING FOR DATA'}
        </span>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {readings.map(([label, value, detail]) => (
          <div key={label} className="min-w-0 rounded-xl border border-[#DDE7E1] bg-white p-4 shadow-sm dark:border-[#263B34] dark:bg-[#10241E]">
            <div className="text-xs font-semibold uppercase tracking-wide text-[#73827B] dark:text-[#A3B3AC]">{label}</div>
            <div className="mt-2 break-words text-lg font-bold text-[#17382F] dark:text-white">{value}</div>
            <div className="mt-1 break-words text-xs leading-5 text-[#73827B] dark:text-[#A3B3AC]">{detail}</div>
          </div>
        ))}
      </div>
      <div className="rounded-xl border border-[#DDE7E1] bg-white p-4 dark:border-[#263B34] dark:bg-[#10241E]">
        <div className="font-semibold text-[#17382F] dark:text-white">Start conditions</div>
        {telemetry?.activeFaults?.length ? (
          <ul className="mt-2 space-y-1 text-sm text-[#9E3B3B] dark:text-[#FFB4A9]">
            {telemetry.activeFaults.map((fault) => <li key={fault}>• {fault}</li>)}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-[#477664] dark:text-[#A9D8C4]">{telemetry?.safetyOk ? 'All reported checks pass.' : 'Waiting for a live ESP32 DATA frame.'}</p>
        )}
      </div>
    </div>
  );
};
