import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type {
  AlertItem,
  AuthUser,
  MachineSettings,
  MachineTelemetryPayload,
  MilkThickness,
  SerialLogEntry,
  TelemetryPoint,
} from '../types/machine.ts';
import { mergeParsedSerialIntoTelemetry, parseSerialDataLine } from '../utils/serialProtocol.ts';
import { isWebSerialSupported, WebSerialClient } from '../utils/webSerial.ts';
import { firebaseAuth, firebaseConfigured, firebaseDatabase, machineDatabaseRef } from '../utils/firebaseClient.ts';
import { onAuthStateChanged, signInAnonymously, signInWithEmailAndPassword, signOut, type User as FirebaseUser } from 'firebase/auth';
import { onValue, push, ref, set, update } from 'firebase/database';

export type NavPage =
  | 'dashboard'
  | 'control'
  | 'recipe'
  | 'monitoring'
  | 'history'
  | 'maintenance'
  | 'settings';

export interface PendingRecipeTransfer {
  recipeName: string;
  targetVolumeMl: number;
  milkThickness: MilkThickness;
  waterVolumeMl: number;
  durationSec: number;
  targetRpm: number;
  source: 'Recipe Preset' | 'AI Assistant';
}

interface MachineContextValue {
  activePage: NavPage;
  setActivePage: (page: NavPage) => void;
  telemetry: MachineTelemetryPayload | null;
  telemetryHistory: TelemetryPoint[];
  wsConnected: boolean;
  serialSupported: boolean;
  serialConnected: boolean;
  serialPortLabel: string;
  connectSerial: () => Promise<void>;
  disconnectSerial: () => Promise<void>;
  serialLogs: SerialLogEntry[];
  lastDataFrame: string;
  lastDataReceivedAt: string | null;
  showRawDataFrames: boolean;
  setShowRawDataFrames: (show: boolean) => void;
  clearSerialLogs: () => void;
  sendSerialRaw: (command: string) => Promise<{ ok: boolean; error?: string }>;
  firebaseConfigured: boolean;
  firebaseUser: { uid: string; email: string | null } | null;
  firebaseRealtimeConnected: boolean;
  firebaseTelemetryWriteAt: string | null;
  firebaseError: string;
  firebaseSignIn: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  firebaseSignOut: () => Promise<void>;
  settings: MachineSettings | null;
  refreshSettings: () => Promise<void>;
  updateMachineSettings: (partial: Partial<MachineSettings>) => Promise<{ ok: boolean; error?: string }>;
  alerts: AlertItem[];
  refreshAlerts: () => Promise<void>;
  acknowledgeAlertById: (id?: number) => Promise<void>;
  user: AuthUser | null;
  authToken: string | null;
  hasAdmin: boolean;
  envPasscodeConfigured: boolean;
  authModalOpen: boolean;
  setAuthModalOpen: (open: boolean) => void;
  claimAdmin: (username: string, fullName: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  login: (username: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
  sendCommand: (cmd: Record<string, unknown>) => Promise<{ ok: boolean; error?: string; message?: string }>;
  pendingTransfer: PendingRecipeTransfer | null;
  setPendingTransfer: (transfer: PendingRecipeTransfer | null) => void;
  toast: { message: string; type: 'success' | 'error' | 'info' } | null;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const MachineContext = createContext<MachineContextValue | null>(null);

function mapCommandToSerialText(cmd: Record<string, unknown>): string | null {
  const type = String(cmd.type ?? '');
  if (type === 'STOP' || type === 'STOP_ALL') return 'STOP';
  if (type === 'CHECK_START' || type === 'CHECK') return 'STATUS';
  if (type === 'START_LOW') return 'START LOW';
  if (type === 'START_HIGH') return 'START HIGH';
  if (type === 'START_RECIPE') {
    const payload = (cmd.payload ?? {}) as { motorSec?: number; pumpSec?: number; doorDelaySec?: number; doorHoldSec?: number };
    const values = [payload.motorSec, payload.pumpSec, payload.doorDelaySec, payload.doorHoldSec].map(Number);
    if (values.some((v) => !Number.isFinite(v) || v < 1 || v > 300)) return null;
    return `RECIPE ${values.map((v) => Math.round(v)).join(' ')}`;
  }
  if (type === 'DOOR_READY' || type === 'ACK_DOOR_CLOSED' || type === 'DOOR_CLOSE') return 'DOOR_CLOSE';
  if (type === 'CALIBRATE_LID') {
    const payload = (cmd.payload ?? {}) as { distanceCm?: number };
    return `LID_LIMIT ${Math.max(5, Math.min(50, Number(payload.distanceCm ?? 15)))}`;
  }
  if (type === 'MOTOR_ON') return 'MOTOR_ON';
  if (type === 'MOTOR_OFF') return 'MOTOR_OFF';
  if (type === 'PUMP_ON') return 'PUMP_ON';
  if (type === 'PUMP_OFF') return 'PUMP_OFF';
  if (type === 'DOOR_OPEN') return 'DOOR_OPEN';
  if (type === 'TARE_UPPER') return 'TARE1';
  if (type === 'TARE_LOWER' || type === 'TARE_LOAD_CELL') return 'TARE2';
  if (type === 'CALIBRATE_UPPER' || type === 'CALIBRATE_LOWER') {
    const payload = (cmd.payload ?? {}) as { knownGrams?: number };
    const grams = Number(payload.knownGrams);
    if (!Number.isFinite(grams) || grams <= 0) return null;
    return `${type === 'CALIBRATE_UPPER' ? 'CAL1' : 'CAL2'} ${grams}`;
  }
  if (type === 'SET_SERVO') {
    const payload = (cmd.payload ?? {}) as { angle?: number };
    const angle = Number(payload.angle ?? 15);
    return angle >= 45 ? 'DOOR_OPEN' : 'DOOR_CLOSE';
  }
  if (type === 'RAW_SERIAL_CMD') {
    const payload = (cmd.payload ?? {}) as { command?: string };
    return (payload.command ?? '').trim() || null;
  }
  return null;
}

export const MachineProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activePage, setActivePage] = useState<NavPage>('dashboard');
  const [telemetry, setTelemetry] = useState<MachineTelemetryPayload | null>(null);
  const telemetryRef = useRef<MachineTelemetryPayload | null>(null);
  const [telemetryHistory, setTelemetryHistory] = useState<TelemetryPoint[]>([]);
  const [wsConnected, setWsConnected] = useState(false);
  const [settings, setSettings] = useState<MachineSettings | null>(null);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);

  // Web Serial state (115200 baud direct ESP32 bridge)
  const serialClientRef = useRef<WebSerialClient | null>(null);
  const [serialSupported] = useState(() => isWebSerialSupported());
  const [serialConnected, setSerialConnected] = useState(false);
  const serialConnectedRef = useRef(false);
  const [serialPortLabel, setSerialPortLabel] = useState('');
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [firebaseRealtimeConnected, setFirebaseRealtimeConnected] = useState(false);
  const [firebaseTelemetryWriteAt, setFirebaseTelemetryWriteAt] = useState<string | null>(null);
  const [firebaseError, setFirebaseError] = useState('');
  const legacyStatusRef = useRef<Record<string, string>>({});
  const firebaseWriteTimer = useRef<number | null>(null);
  const firebaseCommandInFlight = useRef(new Set<string>());
  const [serialLogs, setSerialLogs] = useState<SerialLogEntry[]>([
    {
      id: 1,
      timestamp: new Date().toISOString(),
      direction: 'sys',
      text: '[GUI] Workflow monitor ready (115200 baud). Connect the ESP32 USB port to read and control the real machine.',
    },
  ]);
  const [lastDataFrame, setLastDataFrame] = useState('');
  const [lastDataReceivedAt, setLastDataReceivedAt] = useState<string | null>(null);
  const [showRawDataFrames, setShowRawDataFrames] = useState(false);
  const showRawDataRef = useRef(false);
  const logSeqRef = useRef(2);

  useEffect(() => {
    telemetryRef.current = telemetry;
  }, [telemetry]);

  useEffect(() => {
    serialConnectedRef.current = serialConnected;
  }, [serialConnected]);

  useEffect(() => {
    if (!firebaseAuth) return;
    const auth = firebaseAuth;
    return onAuthStateChanged(firebaseAuth, (user) => {
      setFirebaseUser(user);
      setFirebaseError('');
      if (!user) void signInAnonymously(auth).catch((error: unknown) => {
        setFirebaseError(error instanceof Error ? error.message : 'Anonymous Firebase sign-in failed. Enable Anonymous under Firebase Authentication.');
      });
    });
  }, []);

  useEffect(() => {
    showRawDataRef.current = showRawDataFrames;
  }, [showRawDataFrames]);

  // Auth held strictly in React memory (never localStorage/sessionStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [hasAdmin, setHasAdmin] = useState(true);
  const [envPasscodeConfigured, setEnvPasscodeConfigured] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [pendingTransfer, setPendingTransfer] = useState<PendingRecipeTransfer | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, type: 'success' | 'error' | 'info' = 'info') => {
    setToast({ message, type });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4000);
  }, []);

  const appendSerialLog = useCallback((text: string, direction: 'rx' | 'tx' | 'sys' = 'rx') => {
    const id = logSeqRef.current++;
    setSerialLogs((prev) => {
      const next = [...prev, { id, timestamp: new Date().toISOString(), direction, text }];
      return next.slice(-200);
    });
  }, []);

  const clearSerialLogs = useCallback(() => {
    setSerialLogs([]);
  }, []);

  const pushTelemetryPoint = useCallback((t: MachineTelemetryPayload) => {
    const label = new Date(t.timestamp).toLocaleTimeString([], {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    setTelemetryHistory((prev) => {
      const next = [
        ...prev,
        {
          time: label,
          rpm: t.sensors.tcrt5000Rpm,
          targetRpm: t.state === 'Extracting' ? t.targetRpm : 0,
          weightG: t.sensors.hx711WeightG,
          scrapWeightG: t.sensors.upperHx711WeightG,
          progressPct: t.progressPct,
        },
      ];
      return next.slice(-60);
    });
  }, []);

  // Firebase mirrors telemetry and queues workflow commands. A signed-in browser
  // with the ESP32 connected over USB is the only path that can deliver commands.
  useEffect(() => {
    if (!firebaseAuth || !firebaseDatabase || !firebaseUser) {
      setFirebaseRealtimeConnected(false);
      return;
    }
    let disposed = false;
    const connectionUnsubscribe = onValue(ref(firebaseDatabase, '.info/connected'), (snapshot) => {
      setFirebaseRealtimeConnected(snapshot.val() === true);
    }, (error) => {
      setFirebaseRealtimeConnected(false);
      setFirebaseError(error.message);
    });
    const telemetryUnsubscribe = onValue(machineDatabaseRef('telemetry'), (snapshot) => {
      if (disposed || serialConnectedRef.current || !snapshot.exists()) return;
      const cloud = snapshot.val() as MachineTelemetryPayload;
      if (cloud && typeof cloud === 'object') {
        const next = { ...cloud, connected: true, mode: 'HARDWARE' as const };
        setTelemetry(next);
        pushTelemetryPoint(next);
      }
    }, (error) => setFirebaseError(error.message));
    const commandsUnsubscribe = onValue(machineDatabaseRef('commands'), async (snapshot) => {
      if (disposed || !serialConnectedRef.current || !serialClientRef.current) return;
      const commands = snapshot.val() as Record<string, { command?: string; status?: string; expiresAt?: number }> | null;
      if (!commands) return;
      for (const [id, item] of Object.entries(commands)) {
        if (item?.status !== 'pending' || firebaseCommandInFlight.current.has(id)) continue;
        firebaseCommandInFlight.current.add(id);
        const commandRef = machineDatabaseRef(`commands/${id}`);
        try {
          if (Number(item.expiresAt ?? 0) < Date.now()) {
            await update(commandRef, { status: 'expired', completedAt: Date.now() });
            continue;
          }
          const serialText = mapCommandToSerialText({ type: 'RAW_SERIAL_CMD', payload: { command: item.command ?? '' } });
          const allowed = new Set(['CHECK', 'START LOW', 'START HIGH', 'START', 'LOW', 'HIGH', 'STOP', 'DOOR_READY', 'DOOR_OPEN', 'DOOR_CLOSE', 'TARE1', 'TARE2', 'TARE', 'TARE_UPPER', 'LID_CAL', 'PUMP_ON', 'PUMP_OFF', 'MOTOR_ON', 'MOTOR_OFF', 'STATUS']);
          const isCalibration = /^CAL[12] \d+(\.\d+)?$/.test(serialText ?? '');
          const recipeMatch = /^RECIPE (\d+) (\d+) (\d+) (\d+)$/.exec(serialText ?? '');
          const isRecipe = Boolean(recipeMatch && Number(recipeMatch[1]) <= 300 && Number(recipeMatch[2]) <= 300 && Number(recipeMatch[3]) <= 60 && Number(recipeMatch[4]) <= 60 && [1, 2, 3, 4].every((i) => Number(recipeMatch[i]) >= 1));
          if (!serialText || (!allowed.has(serialText) && !isCalibration && !isRecipe)) {
            await update(commandRef, { status: 'blocked', error: 'Unsupported workflow command', completedAt: Date.now() });
            continue;
          }
          await serialClientRef.current.writeLine(serialText);
          appendSerialLog(`> ${serialText} (Firebase queue)`, 'tx');
          await update(commandRef, { status: 'sent', sentAt: Date.now() });
        } catch (error) {
          setFirebaseError(error instanceof Error ? error.message : 'Could not deliver queued command');
        } finally {
          firebaseCommandInFlight.current.delete(id);
        }
      }
    }, (error) => setFirebaseError(error.message));
    return () => {
      disposed = true;
      connectionUnsubscribe();
      telemetryUnsubscribe();
      commandsUnsubscribe();
      setFirebaseRealtimeConnected(false);
    };
  }, [firebaseUser, serialConnected, appendSerialLog, pushTelemetryPoint]);

  useEffect(() => {
    if (!firebaseUser || !serialConnected || telemetry?.mode !== 'HARDWARE') return;
    if (firebaseWriteTimer.current !== null) window.clearTimeout(firebaseWriteTimer.current);
    // Status:key/value firmware emits many lines per sample. Debounce until a
    // complete group has arrived; a leading throttle would persist only Water.
    firebaseWriteTimer.current = window.setTimeout(() => {
      try {
        const jsonSafe = JSON.parse(JSON.stringify(telemetry));
        void set(machineDatabaseRef('telemetry'), jsonSafe)
          .then(() => {
            setFirebaseTelemetryWriteAt(new Date().toISOString());
            setFirebaseError('');
          })
          .catch((error) => setFirebaseError(error instanceof Error ? error.message : 'Firebase telemetry write failed'));
      } catch (error) {
        setFirebaseError(error instanceof Error ? error.message : 'Firebase telemetry write failed');
      }
    }, 120);
    return () => {
      if (firebaseWriteTimer.current !== null) window.clearTimeout(firebaseWriteTimer.current);
    };
  }, [firebaseUser, serialConnected, telemetry]);

  const refreshAlerts = useCallback(async () => {
    try {
      const res = await fetch('/api/alerts');
      if (res.ok) {
        const data = await res.json();
        setAlerts(data.alerts ?? []);
      }
    } catch {
      // Ignore transient network errors
    }
  }, []);

  const refreshSettings = useCallback(async () => {
    try {
      const res = await fetch('/api/settings');
      if (res.ok) {
        const data = await res.json();
        setSettings(data.settings);
      }
    } catch {
      // Ignore transient errors
    }
  }, []);

  const refreshAuthStatus = useCallback(async (tokenOverride?: string | null) => {
    try {
      const tok = tokenOverride !== undefined ? tokenOverride : authToken;
      const headers: Record<string, string> = {};
      if (tok) headers.Authorization = `Bearer ${tok}`;
      const res = await fetch('/api/auth/status', { headers });
      if (res.ok) {
        const data = await res.json();
        setHasAdmin(Boolean(data.hasAdmin));
        setEnvPasscodeConfigured(Boolean(data.envPasscodeConfigured));
        setUser(data.user ?? null);
      }
    } catch {
      // Ignore
    }
  }, [authToken]);

  // Apply theme class on document.documentElement
  useEffect(() => {
    if (settings?.theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [settings?.theme]);

  // Initial HTTP fetch + WebSocket real-time telemetry stream
  useEffect(() => {
    refreshSettings();
    refreshAlerts();
    refreshAuthStatus(null);

    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      ws.onopen = () => {
        setWsConnected(true);
      };
      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data);
          if (parsed.type === 'telemetry' && parsed.data) {
            if (!serialConnectedRef.current) {
              const nextPayload = parsed.data as MachineTelemetryPayload;
              setTelemetry((prev) => {
                if (prev && prev.state !== nextPayload.state) {
                  refreshAlerts();
                }
                return nextPayload;
              });
              pushTelemetryPoint(nextPayload);
            }
          } else if (parsed.type === 'serial' && parsed.data?.line) {
            if (!serialConnectedRef.current) {
              const line = String(parsed.data.line);
              appendSerialLog(line, line.startsWith('>') ? 'tx' : 'rx');
            }
          } else if (parsed.type === 'serial_data' && parsed.data?.line) {
            if (!serialConnectedRef.current && showRawDataRef.current) {
              appendSerialLog(String(parsed.data.line), 'rx');
            }
          }
        } catch {
          // Ignore malformed frame
        }
      };
      ws.onclose = () => {
        setWsConnected(false);
        if (!disposed) {
          reconnectTimer = window.setTimeout(connect, 2000);
        }
      };
      ws.onerror = () => {
        ws?.close();
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [appendSerialLog, pushTelemetryPoint, refreshAlerts, refreshAuthStatus, refreshSettings]);

  const connectSerial = useCallback(async () => {
    if (!serialSupported) {
      showToast('USB Web Serial requires Chrome or Edge on desktop', 'error');
      return;
    }
    try {
      const client = new WebSerialClient();
      const label = await client.connect({
        onLine: (line) => {
          if (line.startsWith('DATA,')) {
            const receivedAt = new Date().toISOString();
            setLastDataFrame(line);
            setLastDataReceivedAt(receivedAt);
            const parsed = parseSerialDataLine(line);
            if (parsed) {
              const next = mergeParsedSerialIntoTelemetry(parsed, telemetryRef.current);
              setTelemetry(next);
              pushTelemetryPoint(next);
            }
            if (showRawDataRef.current) {
              appendSerialLog(line, 'rx');
            }
          } else if (line.includes(':')) {
            const separator = line.indexOf(':');
            const key = line.slice(0, separator).trim();
            const value = line.slice(separator + 1).trim();
            const known = new Set(['Water', 'Pump', 'Motor', 'Door', 'State', 'Mode', 'Weight', 'Upper weight', 'RPM', 'Coconut', 'Vibration', 'Vibration count', 'Lid', 'Lid distance', 'Temperature', 'Temperature C', 'Temp', 'Motor remaining', 'Pump remaining', 'Door opens in']);
            if (known.has(key)) {
              legacyStatusRef.current[key] = value;
              const s = legacyStatusRef.current;
              const num = (v: string | undefined, fallback = '0') => v?.split(/\s+/)[0] ?? fallback;
              const active = (v: string | undefined, yes: string) => Number((v ?? '').toUpperCase() === yes);
              const frame = `DATA,stage=${s.State === 'RUNNING' ? 'PROCESSING' : s.State ?? 'IDLE'},mode=${s.Mode === 'NONE' ? 'LOW' : s.Mode ?? 'LOW'},hx1_ready=1,hx1_cal=1,hx1_g=${num(s['Upper weight'], 'NA')},hx2_ready=1,hx2_cal=1,hx2_g=${num(s.Weight, 'NA')},scrap_raw=${active(s.Coconut, 'DETECTED') ? 0 : 1},scrap=${active(s.Coconut, 'DETECTED')},rpm_raw=0,rpm=${num(s.RPM)},float_raw=${active(s.Water, 'AVAILABLE')},water=${active(s.Water, 'AVAILABLE')},vib_raw=${active(s.Vibration, 'VIBRATION')},vibration=${active(s.Vibration, 'VIBRATION')},lid_cm=${num(s['Lid distance'], '-1')},lid_closed=${active(s.Lid, 'CLOSED')},temp_c=${num(s.Temperature ?? s['Temperature C'] ?? s.Temp, 'NA')},pump=${active(s.Pump, 'ON')},motor=${active(s.Motor, 'ON')},stepper_open=${active(s.Door, 'OPEN')},door_known=1,motor_left_s=${num(s['Motor remaining'])},pump_left_s=${num(s['Pump remaining'])},door_left_s=${num(s['Door opens in'])},milk_target_g=200`;
              const receivedAt = new Date().toISOString();
              setLastDataFrame(frame);
              setLastDataReceivedAt(receivedAt);
              const parsed = parseSerialDataLine(frame);
              if (parsed) {
                const next = mergeParsedSerialIntoTelemetry(parsed, telemetryRef.current);
                setTelemetry(next);
                pushTelemetryPoint(next);
              }
            }
            appendSerialLog(line, 'rx');
          } else {
            appendSerialLog(line, 'rx');
          }
        },
        onDisconnect: (reason) => {
          setSerialConnected(false);
          setSerialPortLabel('');
          serialClientRef.current = null;
          appendSerialLog(reason ? `[GUI] Disconnected: ${reason}` : '[GUI] Disconnected.', 'sys');
        },
      });
      serialClientRef.current = client;
      setSerialPortLabel(label);
      setSerialConnected(true);
      appendSerialLog(`[GUI] Connected to ${label} at 115200 baud.`, 'sys');
      showToast(`Connected to ${label} (115200 baud)`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to open serial port';
      if (!msg.toLowerCase().includes('no port selected')) {
        appendSerialLog(`[ERROR] ${msg}`, 'sys');
        showToast(msg, 'error');
      }
    }
  }, [appendSerialLog, pushTelemetryPoint, serialSupported, showToast]);

  const disconnectSerial = useCallback(async () => {
    if (serialClientRef.current) {
      await serialClientRef.current.disconnect();
      serialClientRef.current = null;
    }
    setSerialConnected(false);
    setSerialPortLabel('');
    appendSerialLog('[GUI] Disconnected from USB Serial.', 'sys');
    showToast('USB Serial disconnected · Returned to live backend feed', 'info');
  }, [appendSerialLog, showToast]);

  const claimAdmin = useCallback(
    async (username: string, fullName: string, password: string) => {
      try {
        const res = await fetch('/api/auth/claim-admin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, fullName, password }),
        });
        const data = await res.json();
        if (!res.ok) return { ok: false, error: data.error || 'Failed to create admin account' };
        setAuthToken(data.token);
        setUser(data.user);
        setHasAdmin(true);
        setAuthModalOpen(false);
        showToast(`Signed in as ${data.user.fullName} (Administrator)`, 'success');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error while creating admin account' };
      }
    },
    [showToast]
  );

  const login = useCallback(
    async (username: string, password: string) => {
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password }),
        });
        const data = await res.json();
        if (!res.ok) return { ok: false, error: data.error || 'Sign in failed' };
        setAuthToken(data.token);
        setUser(data.user);
        setAuthModalOpen(false);
        showToast(`Signed in as ${data.user.fullName}`, 'success');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error during sign in' };
      }
    },
    [showToast]
  );

  const logout = useCallback(async () => {
    try {
      if (authToken) {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${authToken}` },
        });
      }
    } finally {
      setAuthToken(null);
      setUser(null);
      showToast('Signed out of operator session', 'info');
    }
  }, [authToken, showToast]);

  const firebaseSignIn = useCallback(async (email: string, password: string) => {
    if (!firebaseAuth) return { ok: false, error: 'Firebase is not configured. Check the VITE_FIREBASE settings.' };
    try {
      await signInWithEmailAndPassword(firebaseAuth, email.trim(), password);
      setFirebaseError('');
      return { ok: true };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Firebase sign-in failed';
      setFirebaseError(message);
      return { ok: false, error: message };
    }
  }, []);

  const firebaseSignOut = useCallback(async () => {
    if (firebaseAuth) await signOut(firebaseAuth);
    setFirebaseUser(null);
  }, []);

  const sendCommand = useCallback(
    async (cmd: Record<string, unknown>) => {
      const commandType = String(cmd.type ?? '');
      // Route directly over USB Serial when connected to physical ESP32 hardware
      if (serialConnectedRef.current && serialClientRef.current) {
        const serialCmd = mapCommandToSerialText(cmd);
        if (serialCmd) {
          try {
            await serialClientRef.current.writeLine(serialCmd);
            appendSerialLog(`> ${serialCmd}`, 'tx');
            return { ok: true, message: `Sent "${serialCmd}" to ESP32` };
          } catch (err) {
            const msg = err instanceof Error ? err.message : 'Serial write error';
            appendSerialLog(`[ERROR] ${msg}`, 'sys');
            return { ok: false, error: msg };
          }
        }
      }

      const serialCmd = mapCommandToSerialText(cmd);
      const workflowCommands = new Set([
        'STOP', 'STOP_ALL', 'CHECK_START', 'CHECK', 'START_LOW', 'START_HIGH', 'START_RECIPE',
        'DOOR_READY', 'ACK_DOOR_CLOSED', 'TARE_UPPER', 'TARE_LOWER', 'TARE_LOAD_CELL',
        'CALIBRATE_UPPER', 'CALIBRATE_LOWER', 'PUMP_ON', 'PUMP_OFF', 'MOTOR_ON', 'MOTOR_OFF', 'DOOR_OPEN', 'DOOR_CLOSE',
      ]);
      if (workflowCommands.has(commandType)) {
        return { ok: false, error: 'Connect the ESP32 by USB before sending a local command.' };
      }

      return { ok: false, error: 'This dashboard controls the ESP32 locally over USB.' };
    },
    [appendSerialLog, authToken, firebaseUser]
  );

  const sendSerialRaw = useCallback(
    async (command: string) => {
      const clean = command.trim();
      if (!clean) return { ok: false, error: 'Empty command' };
      return sendCommand({ type: 'RAW_SERIAL_CMD', payload: { command: clean } });
    },
    [sendCommand]
  );

  const updateMachineSettings = useCallback(
    async (partial: Partial<MachineSettings>) => {
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (authToken) headers.Authorization = `Bearer ${authToken}`;
        const res = await fetch('/api/settings', {
          method: 'PUT',
          headers,
          body: JSON.stringify(partial),
        });
        const data = await res.json();
        if (res.status === 401) {
          setAuthModalOpen(true);
          return { ok: false, error: data.error || 'Authentication required.' };
        }
        if (!res.ok) {
          return { ok: false, error: data.error || 'Could not save settings.' };
        }
        setSettings(data.settings);
        showToast('Machine settings updated', 'success');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error while saving settings.' };
      }
    },
    [authToken, showToast]
  );

  const acknowledgeAlertById = useCallback(async (id?: number) => {
    try {
      const res = await fetch('/api/alerts/acknowledge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(typeof id === 'number' ? { id } : {}),
      });
      if (res.ok) {
        const data = await res.json();
        setAlerts(data.alerts ?? []);
      }
    } catch {
      // Ignore
    }
  }, []);

  return (
    <MachineContext.Provider
      value={{
        activePage,
        setActivePage,
        telemetry,
        telemetryHistory,
        wsConnected,
        serialSupported,
        serialConnected,
        serialPortLabel,
        connectSerial,
        disconnectSerial,
        serialLogs,
        lastDataFrame,
        lastDataReceivedAt,
        showRawDataFrames,
        setShowRawDataFrames,
        clearSerialLogs,
        sendSerialRaw,
        firebaseConfigured,
        firebaseUser: firebaseUser ? { uid: firebaseUser.uid, email: firebaseUser.email } : null,
        firebaseRealtimeConnected,
        firebaseTelemetryWriteAt,
        firebaseError,
        firebaseSignIn,
        firebaseSignOut,
        settings,
        refreshSettings,
        updateMachineSettings,
        alerts,
        refreshAlerts,
        acknowledgeAlertById,
        user,
        authToken,
        hasAdmin,
        envPasscodeConfigured,
        authModalOpen,
        setAuthModalOpen,
        claimAdmin,
        login,
        logout,
        sendCommand,
        pendingTransfer,
        setPendingTransfer,
        toast,
        showToast,
      }}
    >
      {children}
    </MachineContext.Provider>
  );
};

export function useMachine(): MachineContextValue {
  const ctx = useContext(MachineContext);
  if (!ctx) throw new Error('useMachine must be used within MachineProvider');
  return ctx;
}
