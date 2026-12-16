import React, { useState } from 'react';
import { Activity, AlertTriangle, Check, CircleStop, DoorOpen, Play, Scale, Usb } from 'lucide-react';
import { WorkflowTelemetry } from '../components/WorkflowTelemetry.tsx';
import { useMachine } from '../context/MachineContext.tsx';
import { firebaseConfig, MACHINE_ID } from '../utils/firebaseClient.ts';

export const MachineControlPage: React.FC = () => {
  const {
    telemetry, serialSupported, serialConnected, serialPortLabel, connectSerial, disconnectSerial,
    serialLogs, lastDataFrame, lastDataReceivedAt, sendCommand, firebaseConfigured, firebaseRealtimeConnected, firebaseTelemetryWriteAt, firebaseError,
  } = useMachine();
  const [upperKnownGrams, setUpperKnownGrams] = useState('100');
  const [lowerKnownGrams, setLowerKnownGrams] = useState('100');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const canIssueCommands = serialConnected;
  const canStart = canIssueCommands && telemetry?.safetyOk === true;

  const command = async (type: string, payload?: Record<string, unknown>) => {
    setBusy(true);
    setNotice('');
    try {
      const result = await sendCommand({ type, ...(payload ? { payload } : {}) });
      setNotice(result.ok ? (result.message ?? 'Command sent.') : (result.error ?? 'Command failed.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-4 md:p-7">
      <header className="rounded-2xl bg-[#12382D] p-6 text-white shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-sm text-[#B9DCCB]"><Activity size={16} /> WORKFLOW CONTROL</div>
            <h1 className="mt-2 text-2xl font-bold">Coconut milk dispenser</h1>
            <p className="mt-1 text-sm text-[#D2E6DB]">USB: {serialConnected ? `Connected · ${serialPortLabel}` : 'Disconnected'} · Firebase: {firebaseError ? 'ERROR' : firebaseRealtimeConnected ? 'Online' : 'Offline'}</p>
          </div>
          {serialConnected ? (
            <button onClick={() => void disconnectSerial()} className="rounded-lg bg-white/15 px-4 py-3 font-bold hover:bg-white/25"><Usb className="mr-2 inline" size={17} />Disconnect USB</button>
          ) : (
            <button disabled={!serialSupported || busy} onClick={() => void connectSerial()} className="rounded-lg bg-white px-4 py-3 font-bold text-[#12382D] hover:bg-[#E7F4EC] disabled:opacity-50"><Usb className="mr-2 inline" size={17} />Connect ESP32 USB</button>
          )}
        </div>
        {!serialSupported && <p className="mt-3 text-sm text-[#FFD1C8]">USB Serial needs Chrome or Edge on a desktop computer.</p>}
      </header>

      <WorkflowTelemetry telemetry={telemetry} />

      <section className="rounded-xl border border-[#DDE7E1] bg-white p-4 text-sm dark:border-[#263B34] dark:bg-[#10241E]">
        <h2 className="font-bold text-[#17382F] dark:text-white">Firebase live data</h2>
        <p className="mt-1 break-all text-xs text-[#73827B] dark:text-[#A3B3AC]">{firebaseConfigured ? `${firebaseConfig.projectId} · ${firebaseConfig.databaseURL}` : 'Firebase configuration missing'}</p>
        <p className="mt-1 text-xs text-[#73827B] dark:text-[#A3B3AC]">Path: <code>/machines/{MACHINE_ID}/telemetry</code> · Last write: {firebaseTelemetryWriteAt ? new Date(firebaseTelemetryWriteAt).toLocaleTimeString() : 'none yet'}</p>
        {firebaseError && <p className="mt-2 break-words text-xs text-red-700">{firebaseError}</p>}
        {!firebaseConfigured && <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">Restart the Vite server after adding Firebase settings to `.env.local`.</p>}
        {firebaseConfigured && !serialConnected && <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">Connect USB and wait for live serial data. Anonymous Firebase Authentication and authenticated RTDB rules are required.</p>}
      </section>

      <details className="rounded-xl border border-[#DDE7E1] bg-white p-4 dark:border-[#263B34] dark:bg-[#10241E]">
        <summary className="cursor-pointer font-semibold text-[#17382F] dark:text-white">Latest raw sensor frame</summary>
        <p className="mt-2 text-xs text-[#73827B] dark:text-[#A3B3AC]">{lastDataReceivedAt ? `Received ${new Date(lastDataReceivedAt).toLocaleTimeString()}` : 'No DATA frame received yet.'}</p>
        <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-[#111D19] p-3 font-mono text-xs text-[#DDE8E2]">{lastDataFrame || 'Waiting for DATA,... from the ESP32.'}</pre>
      </details>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-[#DDE7E1] bg-white p-4 dark:border-[#263B34] dark:bg-[#10241E]">
          <h2 className="font-bold text-[#17382F] dark:text-white">Recipe timings</h2>
          <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-lg bg-[#F1F6F2] p-3 dark:bg-[#172D26]"><b>LOW</b><div>Motor 30 s · pump 15 s</div></div>
            <div className="rounded-lg bg-[#F1F6F2] p-3 dark:bg-[#172D26]"><b>HIGH</b><div>Motor 60 s · pump 20 s</div></div>
          </div>
          <p className="mt-3 text-xs text-[#73827B] dark:text-[#A3B3AC]">Both start together. The separate dispensing stepper opens after 10 s, then closes at the 200 g lower-scale target.</p>
        </div>
      </section>

      <section className="rounded-xl border border-[#DDE7E1] bg-white p-4 dark:border-[#263B34] dark:bg-[#10241E]">
        <h2 className="font-bold text-[#17382F] dark:text-white">Machine actions</h2>
        <p className="mt-1 text-xs text-[#73827B] dark:text-[#A3B3AC]">The ESP32 repeats the safety checks when START is received. Do not bypass physical safety interlocks.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button disabled={!canIssueCommands || busy} onClick={() => void command('CHECK_START')} className="rounded-lg border border-[#6F9A83] px-4 py-3 font-bold text-[#276247] disabled:opacity-40"><Check className="mr-2 inline" size={17} />Check start conditions</button>
          <button disabled={!canStart || busy} onClick={() => void command('START_LOW')} className="rounded-lg bg-[#A9D9B9] px-5 py-3 font-bold text-[#12382D] disabled:cursor-not-allowed disabled:opacity-40"><Play className="mr-2 inline" size={17} />START LOW</button>
          <button disabled={!canStart || busy} onClick={() => void command('START_HIGH')} className="rounded-lg bg-[#8FC7B2] px-5 py-3 font-bold text-[#12382D] disabled:cursor-not-allowed disabled:opacity-40"><Play className="mr-2 inline" size={17} />START HIGH</button>
          <button disabled={!canIssueCommands || busy} onClick={() => void command('STOP')} className="rounded-lg bg-[#F2C5C2] px-5 py-3 font-bold text-[#6B1E1E] disabled:opacity-40"><CircleStop className="mr-2 inline" size={17} />STOP ALL</button>
          <button disabled={!canIssueCommands || busy} onClick={() => void command('DOOR_READY')} title="Only press after visually confirming the dispensing door is fully closed" className="rounded-lg border px-4 py-3 font-semibold text-[#17382F] disabled:opacity-40 dark:text-white"><DoorOpen className="mr-2 inline" size={17} />Confirm dispensing door closed</button>
          <button disabled={!canIssueCommands || busy} onClick={() => void command('TARE_UPPER')} className="rounded-lg border px-4 py-3 font-semibold text-[#17382F] disabled:opacity-40 dark:text-white"><Scale className="mr-2 inline" size={17} />Tare upper</button>
          <button disabled={!canIssueCommands || busy} onClick={() => void command('TARE_LOWER')} className="rounded-lg border px-4 py-3 font-semibold text-[#17382F] disabled:opacity-40 dark:text-white"><Scale className="mr-2 inline" size={17} />Tare lower</button>
        </div>
        <div className="mt-4 border-t pt-4">
          <h3 className="font-semibold text-[#17382F] dark:text-white">Manual component controls</h3>
          <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">Manual controls test outputs directly, independent of automatic start checks and timers. Automatic START still checks all workflow sensors. STOP ALL remains available in either mode.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button disabled={!canIssueCommands || busy} onClick={() => void command('MOTOR_ON')} className="rounded-lg border px-3 py-2 text-sm font-semibold disabled:opacity-40">Motor ON</button>
            <button disabled={!canIssueCommands || busy} onClick={() => void command('MOTOR_OFF')} className="rounded-lg border px-3 py-2 text-sm font-semibold disabled:opacity-40">Motor OFF</button>
            <button disabled={!canIssueCommands || busy} onClick={() => void command('PUMP_ON')} className="rounded-lg border px-3 py-2 text-sm font-semibold disabled:opacity-40">Pump ON</button>
            <button disabled={!canIssueCommands || busy} onClick={() => void command('PUMP_OFF')} className="rounded-lg border px-3 py-2 text-sm font-semibold disabled:opacity-40">Pump OFF</button>
            <button disabled={!canIssueCommands || busy} onClick={() => void command('DOOR_OPEN')} className="rounded-lg border px-3 py-2 text-sm font-semibold disabled:opacity-40">Dispensing door OPEN</button>
            <button disabled={!canIssueCommands || busy} onClick={() => void command('DOOR_CLOSE')} className="rounded-lg border px-3 py-2 text-sm font-semibold disabled:opacity-40">Dispensing door CLOSE</button>
          </div>
        </div>
        {!canIssueCommands && <p className="mt-3 flex items-center gap-2 text-sm text-amber-800 dark:text-amber-300"><AlertTriangle size={16} />Connect the ESP32 over USB to enable local live monitoring and controls. No account is required.</p>}
        {!telemetry?.safetyOk && <p className="mt-3 text-sm text-[#9E3B3B] dark:text-[#FFB4A9]">START is disabled until every ESP32 start condition reports ready. Use “Check start conditions” to see the board's current block reasons.</p>}
        {notice && <p className="mt-3 rounded-lg bg-[#F1F6F2] p-3 text-sm text-[#17382F] dark:bg-[#172D26] dark:text-white" role="status">{notice}</p>}
      </section>

      <section className="rounded-xl border border-[#DDE7E1] bg-white p-4 dark:border-[#263B34] dark:bg-[#10241E]">
        <h2 className="font-bold text-[#17382F] dark:text-white">Load cell tare and calibration</h2>
        <p className="mt-1 text-xs text-[#73827B] dark:text-[#A3B3AC]">Tare with an empty platform first. Then place the entered known mass on that cell and calibrate. Firmware saves calibration factors in ESP32 Preferences for later boots.</p>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <div className="rounded-lg bg-[#F1F6F2] p-3 dark:bg-[#172D26]">
            <div className="mb-2 font-semibold">Upper cell · coconut scrap</div>
            <div className="flex flex-wrap gap-2">
              <button disabled={!canIssueCommands || busy} onClick={() => void command('TARE_UPPER')} className="rounded-lg border px-3 py-2 text-sm font-semibold disabled:opacity-40">Tare empty upper</button>
              <input value={upperKnownGrams} onChange={(e) => setUpperKnownGrams(e.target.value)} type="number" min="1" step="0.1" aria-label="Upper known mass in grams" className="w-28 rounded-lg border px-3 py-2 text-sm text-slate-900" />
              <button disabled={!canIssueCommands || busy || !Number.isFinite(Number(upperKnownGrams)) || Number(upperKnownGrams) <= 0} onClick={() => void command('CALIBRATE_UPPER', { knownGrams: Number(upperKnownGrams) })} className="rounded-lg bg-[#DCEDE2] px-3 py-2 text-sm font-bold text-[#17382F] disabled:opacity-40">Calibrate upper</button>
            </div>
          </div>
          <div className="rounded-lg bg-[#F1F6F2] p-3 dark:bg-[#172D26]">
            <div className="mb-2 font-semibold">Lower cell · collected milk</div>
            <div className="flex flex-wrap gap-2">
              <button disabled={!canIssueCommands || busy} onClick={() => void command('TARE_LOWER')} className="rounded-lg border px-3 py-2 text-sm font-semibold disabled:opacity-40">Tare empty lower</button>
              <input value={lowerKnownGrams} onChange={(e) => setLowerKnownGrams(e.target.value)} type="number" min="1" step="0.1" aria-label="Lower known mass in grams" className="w-28 rounded-lg border px-3 py-2 text-sm text-slate-900" />
              <button disabled={!canIssueCommands || busy || !Number.isFinite(Number(lowerKnownGrams)) || Number(lowerKnownGrams) <= 0} onClick={() => void command('CALIBRATE_LOWER', { knownGrams: Number(lowerKnownGrams) })} className="rounded-lg bg-[#DCEDE2] px-3 py-2 text-sm font-bold text-[#17382F] disabled:opacity-40">Calibrate lower</button>
            </div>
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-[#DDE7E1] bg-[#111D19] p-4 text-[#DDE8E2]">
        <h2 className="font-bold">Serial messages · 115200 baud</h2>
        <div className="mt-3 max-h-64 space-y-1 overflow-auto font-mono text-xs">
          {serialLogs.slice(-80).map((entry) => <div key={entry.id} className={entry.text.startsWith('BLOCKED') ? 'text-amber-300' : entry.text.startsWith('[ERROR]') ? 'text-red-300' : ''}><span className="text-slate-500">{new Date(entry.timestamp).toLocaleTimeString()}</span> {entry.text}</div>)}
        </div>
      </section>
    </div>
  );
};
