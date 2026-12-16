import Database from 'better-sqlite3';
import crypto from 'crypto';
import path from 'path';
import type {
  AlertItem,
  AuthUser,
  MachineSettings,
  MaintenanceRecord,
  MilkThickness,
  RecipePreset,
  SessionRecord,
} from '../src/types/machine.ts';

const DB_PATH = path.resolve(process.cwd(), 'cocoflow.db');
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS machine_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      machine_name TEXT NOT NULL DEFAULT 'COCOFLOW Unit CF-01',
      min_rpm_limit INTEGER NOT NULL DEFAULT 600,
      max_rpm_limit INTEGER NOT NULL DEFAULT 1800,
      default_duration_sec INTEGER NOT NULL DEFAULT 90,
      default_target_rpm INTEGER NOT NULL DEFAULT 1200,
      density_thin REAL NOT NULL DEFAULT 1.007,
      density_medium REAL NOT NULL DEFAULT 1.016,
      density_thick REAL NOT NULL DEFAULT 1.028,
      servo_transit_offset_g REAL NOT NULL DEFAULT 1.8,
      filter_clean_interval_cycles INTEGER NOT NULL DEFAULT 10,
      reservoir_clean_interval_days INTEGER NOT NULL DEFAULT 7,
      notify_cycle_complete INTEGER NOT NULL DEFAULT 1,
      notify_low_water INTEGER NOT NULL DEFAULT 1,
      notify_filter_reminder INTEGER NOT NULL DEFAULT 1,
      notify_safety_fault INTEGER NOT NULL DEFAULT 1,
      theme TEXT NOT NULL DEFAULT 'light',
      total_motor_hours REAL NOT NULL DEFAULT 42.6,
      total_cycles INTEGER NOT NULL DEFAULT 128,
      cycles_since_filter_clean INTEGER NOT NULL DEFAULT 6,
      last_reservoir_clean TEXT NOT NULL DEFAULT '2026-11-29T08:30:00Z'
    );

    CREATE TABLE IF NOT EXISTS recipe_presets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      dish_name TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL,
      prep_style TEXT NOT NULL,
      base_servings INTEGER NOT NULL,
      base_volume_ml INTEGER NOT NULL,
      default_thickness TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS processing_sessions (
      id TEXT PRIMARY KEY,
      timestamp TEXT NOT NULL,
      recipe_name TEXT NOT NULL,
      target_volume_ml INTEGER NOT NULL,
      target_weight_g REAL NOT NULL,
      actual_weight_g REAL NOT NULL,
      actual_volume_ml REAL NOT NULL,
      milk_thickness TEXT NOT NULL,
      duration_sec INTEGER NOT NULL,
      target_rpm INTEGER NOT NULL,
      status TEXT NOT NULL,
      source TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_prediction_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      dish_name TEXT NOT NULL,
      servings INTEGER NOT NULL,
      milk_thickness TEXT NOT NULL,
      predicted_ml INTEGER NOT NULL,
      user_adjusted_ml INTEGER,
      model_source TEXT NOT NULL,
      timestamp TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS maintenance_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      activity_type TEXT NOT NULL,
      performed_by TEXT NOT NULL,
      notes TEXT NOT NULL,
      timestamp TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS alerts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      alert_type TEXT NOT NULL,
      message TEXT NOT NULL,
      severity TEXT NOT NULL,
      acknowledged INTEGER NOT NULL DEFAULT 0,
      timestamp TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_operators (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('admin', 'operator')),
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS auth_sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      expires_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES user_operators(id) ON DELETE CASCADE
    );
  `);

  const settingsCount = db.prepare('SELECT COUNT(*) AS count FROM machine_settings').get() as { count: number };
  if (settingsCount.count === 0) {
    db.prepare(`INSERT INTO machine_settings (id) VALUES (1)`).run();
  }

  const presetCount = db.prepare('SELECT COUNT(*) AS count FROM recipe_presets').get() as { count: number };
  if (presetCount.count === 0) {
    const presets: Array<[string, string, string, number, number, MilkThickness]> = [
      ['Dhal Curry', 'Everyday Curry', 'Gravy', 5, 250, 'Medium'],
      ['Chicken Curry', 'Meat Curry', 'Gravy', 4, 200, 'Thick'],
      ['Fish Ambul Thiyal', 'Seafood', 'Dry', 4, 120, 'Thick'],
      ['Kiribath (Milk Rice)', 'Traditional Rice', 'Rice', 6, 420, 'Thick'],
      ['Potato Curry (Ala Hodda)', 'Everyday Curry', 'Gravy', 4, 240, 'Medium'],
      ['Kirihodi (Coconut Gravy)', 'Gravy Base', 'Gravy', 5, 350, 'Thin'],
      ['Pumpkin Curry (Wattakka)', 'Vegetable Curry', 'Gravy', 4, 210, 'Medium'],
      ['Beetroot Curry', 'Vegetable Curry', 'Gravy', 4, 180, 'Medium'],
      ['Polos Curry (Young Jackfruit)', 'Traditional Curry', 'Gravy', 6, 360, 'Thick'],
      ['Cashew Curry (Kaju Maluwa)', 'Festive Curry', 'Gravy', 5, 280, 'Thick'],
      ['Brinjal Curry (Wambatu)', 'Vegetable Curry', 'Dry', 4, 150, 'Medium'],
      ['Egg Curry', 'Protein Curry', 'Gravy', 4, 200, 'Medium'],
      ['Prawn Curry (Isso Hodda)', 'Seafood', 'Gravy', 4, 220, 'Thick'],
      ['Green Bean Curry (Bonchi)', 'Vegetable Curry', 'Dry', 4, 140, 'Thin'],
      ['Soya Meat Curry', 'Everyday Curry', 'Gravy', 4, 190, 'Medium'],
      ['Pol Sambol Moistener', 'Condiment', 'Dry', 4, 60, 'Thick'],
    ];
    const stmt = db.prepare(
      `INSERT INTO recipe_presets (dish_name, category, prep_style, base_servings, base_volume_ml, default_thickness) VALUES (?, ?, ?, ?, ?, ?)`
    );
    for (const row of presets) {
      stmt.run(...row);
    }
  }

  const sessionCount = db.prepare('SELECT COUNT(*) AS count FROM processing_sessions').get() as { count: number };
  if (sessionCount.count === 0) {
    const now = new Date();
    const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600 * 1000).toISOString();
    const seedSessions: Array<[string, string, string, number, number, number, number, MilkThickness, number, number, string, string]> = [
      ['CF-2026-128', hoursAgo(1.5), 'Dhal Curry (5 servings)', 250, 254.0, 253.6, 249.6, 'Medium', 90, 1200, 'Completed', 'AI Assistant'],
      ['CF-2026-127', hoursAgo(3.2), 'Kiribath (6 servings)', 420, 431.8, 431.2, 419.5, 'Thick', 120, 1400, 'Completed', 'Recipe Preset'],
      ['CF-2026-126', hoursAgo(18), 'Chicken Curry (4 servings)', 200, 205.6, 204.9, 199.3, 'Thick', 95, 1350, 'Completed', 'Recipe Preset'],
      ['CF-2026-125', hoursAgo(26), 'Kirihodi (5 servings)', 350, 352.5, 351.8, 349.4, 'Thin', 75, 1100, 'Completed', 'Manual'],
      ['CF-2026-124', hoursAgo(41), 'Potato Curry (4 servings)', 240, 243.8, 244.1, 240.3, 'Medium', 90, 1200, 'Completed', 'AI Assistant'],
      ['CF-2026-123', hoursAgo(50), 'Polos Curry (6 servings)', 360, 370.1, 142.0, 138.1, 'Thick', 44, 1300, 'Stopped', 'Manual'],
      ['CF-2026-122', hoursAgo(68), 'Pumpkin Curry (4 servings)', 210, 213.4, 212.8, 209.4, 'Medium', 85, 1200, 'Completed', 'Recipe Preset'],
      ['CF-2026-121', hoursAgo(92), 'Prawn Curry (4 servings)', 220, 226.2, 225.7, 219.6, 'Thick', 100, 1350, 'Completed', 'AI Assistant'],
    ];
    const insertSession = db.prepare(
      `INSERT INTO processing_sessions (id, timestamp, recipe_name, target_volume_ml, target_weight_g, actual_weight_g, actual_volume_ml, milk_thickness, duration_sec, target_rpm, status, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const s of seedSessions) {
      insertSession.run(...s);
    }
  }

  const maintCount = db.prepare('SELECT COUNT(*) AS count FROM maintenance_records').get() as { count: number };
  if (maintCount.count === 0) {
    const now = new Date();
    const daysAgo = (d: number) => new Date(now.getTime() - d * 86400 * 1000).toISOString();
    const maintRows = [
      ['Stainless-Steel Mesh Filter Sanitization', 'S.L.C. Rathnayaka', 'Removed 120-micron mesh filter basket, hot-water rinsed and sanitized per SL Food Hygiene checklist.', daysAgo(2)],
      ['HX711 Load Cell 500 g Calibration Check', 'S.N.P. Paranagama', 'Verified zero-tare stability and 200 g / 500 g reference mass linearity within ±0.8 g.', daysAgo(4)],
      ['Water Reservoir Flush & Float Switch Inspection', 'R.P. Wickramasekara', 'Drained 2.5 L reservoir, descaled silicone supply tubing, tested reed float switch cutoff.', daysAgo(5)],
      ['TCRT5000 Optical Sensor Lens Cleaning', 'G.S.L. Rajapaksha', 'Cleaned reflective shaft tape and IR sensor window; verified RPM match against digital tachometer.', daysAgo(9)],
    ];
    const stmt = db.prepare(
      `INSERT INTO maintenance_records (activity_type, performed_by, notes, timestamp) VALUES (?, ?, ?, ?)`
    );
    for (const r of maintRows) {
      stmt.run(...r);
    }
  }

  const alertCount = db.prepare('SELECT COUNT(*) AS count FROM alerts').get() as { count: number };
  if (alertCount.count === 0) {
    const now = new Date();
    const stmt = db.prepare(
      `INSERT INTO alerts (alert_type, message, severity, acknowledged, timestamp) VALUES (?, ?, ?, ?, ?)`
    );
    stmt.run('Cycle Complete', 'Session CF-2026-128 (Dhal Curry · 250 mL) dispensed 249.6 mL within ±0.4 mL tolerance.', 'info', 1, new Date(now.getTime() - 5400 * 1000).toISOString());
    stmt.run('Filter Reminder', 'Stainless-steel mesh filter has completed 6/10 cycles since last sanitization.', 'warning', 0, new Date(now.getTime() - 1800 * 1000).toISOString());
  }
}

export function getSettings(): MachineSettings {
  const row = db.prepare('SELECT * FROM machine_settings WHERE id = 1').get() as Record<string, unknown>;
  return {
    machineName: String(row.machine_name),
    minRpmLimit: Number(row.min_rpm_limit),
    maxRpmLimit: Number(row.max_rpm_limit),
    defaultDurationSec: Number(row.default_duration_sec),
    defaultTargetRpm: Number(row.default_target_rpm),
    densityThin: Number(row.density_thin),
    densityMedium: Number(row.density_medium),
    densityThick: Number(row.density_thick),
    servoTransitOffsetG: Number(row.servo_transit_offset_g),
    filterCleanIntervalCycles: Number(row.filter_clean_interval_cycles),
    reservoirCleanIntervalDays: Number(row.reservoir_clean_interval_days),
    notifyCycleComplete: Boolean(row.notify_cycle_complete),
    notifyLowWater: Boolean(row.notify_low_water),
    notifyFilterReminder: Boolean(row.notify_filter_reminder),
    notifySafetyFault: Boolean(row.notify_safety_fault),
    theme: row.theme === 'dark' ? 'dark' : 'light',
  };
}

export function updateSettings(partial: Partial<MachineSettings>): MachineSettings {
  const current = getSettings();
  const next = { ...current, ...partial };
  db.prepare(`
    UPDATE machine_settings SET
      machine_name = ?,
      min_rpm_limit = ?,
      max_rpm_limit = ?,
      default_duration_sec = ?,
      default_target_rpm = ?,
      density_thin = ?,
      density_medium = ?,
      density_thick = ?,
      servo_transit_offset_g = ?,
      filter_clean_interval_cycles = ?,
      reservoir_clean_interval_days = ?,
      notify_cycle_complete = ?,
      notify_low_water = ?,
      notify_filter_reminder = ?,
      notify_safety_fault = ?,
      theme = ?
    WHERE id = 1
  `).run(
    next.machineName,
    next.minRpmLimit,
    next.maxRpmLimit,
    next.defaultDurationSec,
    next.defaultTargetRpm,
    next.densityThin,
    next.densityMedium,
    next.densityThick,
    next.servoTransitOffsetG,
    next.filterCleanIntervalCycles,
    next.reservoirCleanIntervalDays,
    next.notifyCycleComplete ? 1 : 0,
    next.notifyLowWater ? 1 : 0,
    next.notifyFilterReminder ? 1 : 0,
    next.notifySafetyFault ? 1 : 0,
    next.theme
  );
  return getSettings();
}

export function getMachineCounters() {
  const row = db.prepare('SELECT total_motor_hours, total_cycles, cycles_since_filter_clean, last_reservoir_clean FROM machine_settings WHERE id = 1').get() as {
    total_motor_hours: number;
    total_cycles: number;
    cycles_since_filter_clean: number;
    last_reservoir_clean: string;
  };
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todayCountRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM processing_sessions WHERE status = 'Completed' AND timestamp >= ?`)
    .get(todayStart.toISOString()) as { cnt: number };
  return {
    totalMotorHours: Number(row.total_motor_hours.toFixed(2)),
    totalCycles: row.total_cycles,
    cyclesSinceFilterClean: row.cycles_since_filter_clean,
    lastReservoirClean: row.last_reservoir_clean,
    todayCompletedCount: todayCountRow.cnt,
  };
}

export function incrementMachineCounters(durationSec: number): void {
  const addHours = durationSec / 3600;
  db.prepare(`
    UPDATE machine_settings SET
      total_motor_hours = total_motor_hours + ?,
      total_cycles = total_cycles + 1,
      cycles_since_filter_clean = cycles_since_filter_clean + 1
    WHERE id = 1
  `).run(addHours);
}

export function resetMaintenanceCounter(kind: 'filter' | 'reservoir'): void {
  if (kind === 'filter') {
    db.prepare(`UPDATE machine_settings SET cycles_since_filter_clean = 0 WHERE id = 1`).run();
  } else {
    db.prepare(`UPDATE machine_settings SET last_reservoir_clean = ? WHERE id = 1`).run(new Date().toISOString());
  }
}

export function listRecipes(): RecipePreset[] {
  const rows = db.prepare('SELECT * FROM recipe_presets ORDER BY dish_name ASC').all() as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: Number(r.id),
    dishName: String(r.dish_name),
    category: String(r.category),
    prepStyle: r.prep_style as 'Gravy' | 'Dry' | 'Rice',
    baseServings: Number(r.base_servings),
    baseVolumeMl: Number(r.base_volume_ml),
    defaultThickness: r.default_thickness as MilkThickness,
  }));
}

export function logAiPrediction(entry: {
  dishName: string;
  servings: number;
  milkThickness: MilkThickness;
  predictedMl: number;
  modelSource: string;
}): number {
  const res = db
    .prepare(
      `INSERT INTO ai_prediction_logs (dish_name, servings, milk_thickness, predicted_ml, model_source, timestamp) VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(entry.dishName, entry.servings, entry.milkThickness, entry.predictedMl, entry.modelSource, new Date().toISOString());
  return Number(res.lastInsertRowid);
}

export function listSessions(limit = 100): SessionRecord[] {
  const rows = db
    .prepare('SELECT * FROM processing_sessions ORDER BY timestamp DESC LIMIT ?')
    .all(limit) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    timestamp: String(r.timestamp),
    recipeName: String(r.recipe_name),
    targetVolumeMl: Number(r.target_volume_ml),
    targetWeightG: Number(r.target_weight_g),
    actualWeightG: Number(r.actual_weight_g),
    actualVolumeMl: Number(r.actual_volume_ml),
    milkThickness: r.milk_thickness as MilkThickness,
    durationSec: Number(r.duration_sec),
    targetRpm: Number(r.target_rpm),
    status: r.status as 'Completed' | 'Stopped' | 'Error',
    source: r.source as 'Manual' | 'Recipe Preset' | 'AI Assistant',
  }));
}

export function saveSession(record: Omit<SessionRecord, 'id'>): SessionRecord {
  const counters = getMachineCounters();
  const id = `CF-2026-${String(counters.totalCycles + 1).padStart(3, '0')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  db.prepare(
    `INSERT INTO processing_sessions (id, timestamp, recipe_name, target_volume_ml, target_weight_g, actual_weight_g, actual_volume_ml, milk_thickness, duration_sec, target_rpm, status, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    record.timestamp,
    record.recipeName,
    record.targetVolumeMl,
    record.targetWeightG,
    record.actualWeightG,
    record.actualVolumeMl,
    record.milkThickness,
    record.durationSec,
    record.targetRpm,
    record.status,
    record.source
  );
  return { id, ...record };
}

export function listMaintenanceRecords(): MaintenanceRecord[] {
  const rows = db.prepare('SELECT * FROM maintenance_records ORDER BY timestamp DESC').all() as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: Number(r.id),
    activityType: String(r.activity_type),
    performedBy: String(r.performed_by),
    notes: String(r.notes),
    timestamp: String(r.timestamp),
  }));
}

export function addMaintenanceRecord(activityType: string, performedBy: string, notes: string): MaintenanceRecord {
  const ts = new Date().toISOString();
  const res = db
    .prepare(`INSERT INTO maintenance_records (activity_type, performed_by, notes, timestamp) VALUES (?, ?, ?, ?)`)
    .run(activityType, performedBy, notes, ts);
  return { id: Number(res.lastInsertRowid), activityType, performedBy, notes, timestamp: ts };
}

export function listAlerts(limit = 30): AlertItem[] {
  const rows = db.prepare('SELECT * FROM alerts ORDER BY timestamp DESC LIMIT ?').all(limit) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: Number(r.id),
    alertType: String(r.alert_type),
    message: String(r.message),
    severity: r.severity as 'info' | 'warning' | 'critical',
    acknowledged: Boolean(r.acknowledged),
    timestamp: String(r.timestamp),
  }));
}

export function createAlert(alertType: string, message: string, severity: 'info' | 'warning' | 'critical'): AlertItem {
  const ts = new Date().toISOString();
  const res = db
    .prepare(`INSERT INTO alerts (alert_type, message, severity, acknowledged, timestamp) VALUES (?, ?, ?, 0, ?)`)
    .run(alertType, message, severity, ts);
  return { id: Number(res.lastInsertRowid), alertType, message, severity, acknowledged: false, timestamp: ts };
}

export function acknowledgeAlert(id: number): void {
  db.prepare(`UPDATE alerts SET acknowledged = 1 WHERE id = ?`).run(id);
}

export function acknowledgeAllAlerts(): void {
  db.prepare(`UPDATE alerts SET acknowledged = 1`).run();
}

// --- Secure User & Auth Helpers (scrypt password hashing) ---
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function hasAnyAdminUser(): boolean {
  const row = db.prepare(`SELECT COUNT(*) AS cnt FROM user_operators WHERE role = 'admin'`).get() as { cnt: number };
  return row.cnt > 0;
}

export function createOperatorUser(username: string, fullName: string, role: 'admin' | 'operator', password: string): AuthUser {
  const passwordHash = hashPassword(password);
  const res = db
    .prepare(`INSERT INTO user_operators (username, full_name, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?)`)
    .run(username.trim().toLowerCase(), fullName.trim(), role, passwordHash, new Date().toISOString());
  return {
    id: Number(res.lastInsertRowid),
    username: username.trim().toLowerCase(),
    fullName: fullName.trim(),
    role,
  };
}

export function authenticateUser(username: string, password: string): AuthUser | null {
  const cleanUser = username.trim().toLowerCase();
  // Check env ADMIN_PASSCODE override if configured
  const envPasscode = (process.env.ADMIN_PASSCODE ?? '').trim();
  if (envPasscode && cleanUser === 'admin' && password === envPasscode) {
    let existing = db.prepare(`SELECT id, username, full_name, role FROM user_operators WHERE username = 'admin'`).get() as
      | { id: number; username: string; full_name: string; role: 'admin' | 'operator' }
      | undefined;
    if (!existing) {
      const created = createOperatorUser('admin', 'System Administrator', 'admin', password);
      return created;
    }
    return { id: existing.id, username: existing.username, fullName: existing.full_name, role: existing.role };
  }

  const row = db
    .prepare(`SELECT id, username, full_name, role, password_hash FROM user_operators WHERE username = ?`)
    .get(cleanUser) as { id: number; username: string; full_name: string; role: 'admin' | 'operator'; password_hash: string } | undefined;

  if (!row) return null;
  if (!verifyPassword(password, row.password_hash)) return null;
  return { id: row.id, username: row.username, fullName: row.full_name, role: row.role };
}

export function createAuthToken(userId: number): string {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  db.prepare(`INSERT INTO auth_sessions (token, user_id, expires_at) VALUES (?, ?, ?)`).run(token, userId, expiresAt);
  return token;
}

export function getUserByToken(token: string): AuthUser | null {
  if (!token) return null;
  const row = db
    .prepare(
      `SELECT u.id, u.username, u.full_name, u.role, s.expires_at
       FROM auth_sessions s
       JOIN user_operators u ON s.user_id = u.id
       WHERE s.token = ?`
    )
    .get(token) as { id: number; username: string; full_name: string; role: 'admin' | 'operator'; expires_at: string } | undefined;
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare(`DELETE FROM auth_sessions WHERE token = ?`).run(token);
    return null;
  }
  return { id: row.id, username: row.username, fullName: row.full_name, role: row.role };
}

export function deleteAuthToken(token: string): void {
  db.prepare(`DELETE FROM auth_sessions WHERE token = ?`).run(token);
}

export function listOperators(): AuthUser[] {
  const rows = db.prepare(`SELECT id, username, full_name, role FROM user_operators ORDER BY id ASC`).all() as Array<{
    id: number;
    username: string;
    full_name: string;
    role: 'admin' | 'operator';
  }>;
  return rows.map((r) => ({ id: r.id, username: r.username, fullName: r.full_name, role: r.role }));
}
