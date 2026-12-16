import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';
import { predictRecipeCoconutMilk, PredictorServiceError } from './server/ai/recipePredictor.ts';
import {
  acknowledgeAlert,
  acknowledgeAllAlerts,
  addMaintenanceRecord,
  authenticateUser,
  createAlert,
  createAuthToken,
  createOperatorUser,
  deleteAuthToken,
  getMachineCounters,
  getSettings,
  getUserByToken,
  hasAnyAdminUser,
  initDatabase,
  listAlerts,
  listMaintenanceRecords,
  listOperators,
  listRecipes,
  listSessions,
  resetMaintenanceCounter,
  updateSettings,
} from './server/db.ts';
import { hardwareAdapter, type MachineCommand } from './server/hardware/HardwareAdapter.ts';
import type { AuthUser, MilkThickness, PredictionMode } from './src/types/machine.ts';

initDatabase();
hardwareAdapter.start();

interface AuthenticatedRequest extends Request {
  user?: AuthUser;
  authToken?: string;
}

function extractBearerToken(req: Request): string {
  const header = req.headers.authorization ?? '';
  if (header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  return '';
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  const user = getUserByToken(token);
  if (!user) {
    res.status(401).json({ error: 'Authentication required. Please sign in to operate the machine.' });
    return;
  }
  req.user = user;
  req.authToken = token;
  next();
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.user || req.user.role !== 'admin') {
    res.status(403).json({ error: 'Administrator privileges required to modify safety-critical parameters.' });
    return;
  }
  next();
}

async function startServer() {
  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  app.use(express.json({ limit: '1mb' }));

  // Broadcast live hardware telemetry and serial frames over WebSocket
  hardwareAdapter.on('telemetry', (telemetry) => {
    const msg = JSON.stringify({ type: 'telemetry', data: telemetry });
    wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(msg);
      }
    });
  });

  hardwareAdapter.on('serial', (entry: { line: string; timestamp: string }) => {
    const msg = JSON.stringify({ type: 'serial', data: entry });
    wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(msg);
      }
    });
  });

  hardwareAdapter.on('serial_data', (line: string) => {
    const msg = JSON.stringify({ type: 'serial_data', data: { line, timestamp: new Date().toISOString() } });
    wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(msg);
      }
    });
  });

  wss.on('connection', (ws) => {
    ws.send(JSON.stringify({ type: 'telemetry', data: hardwareAdapter.getTelemetry() }));
  });

  // --- Auth Endpoints ---
  app.get('/api/auth/status', (req: AuthenticatedRequest, res) => {
    const token = extractBearerToken(req);
    const user = getUserByToken(token);
    res.json({
      hasAdmin: hasAnyAdminUser(),
      envPasscodeConfigured: Boolean((process.env.ADMIN_PASSCODE ?? '').trim()),
      user,
    });
  });

  app.post('/api/auth/claim-admin', (req, res) => {
    if (hasAnyAdminUser() || Boolean((process.env.ADMIN_PASSCODE ?? '').trim())) {
      res.status(409).json({ error: 'Administrator account is already configured. Please sign in.' });
      return;
    }
    const { username, fullName, password } = req.body ?? {};
    if (typeof username !== 'string' || username.trim().length < 3) {
      res.status(400).json({ error: 'Username must be at least 3 characters.' });
      return;
    }
    if (typeof fullName !== 'string' || fullName.trim().length < 2) {
      res.status(400).json({ error: 'Full name is required.' });
      return;
    }
    if (typeof password !== 'string' || password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }
    try {
      const user = createOperatorUser(username, fullName, 'admin', password);
      const token = createAuthToken(user.id);
      res.status(201).json({ user, token });
    } catch {
      res.status(409).json({ error: 'Username already exists.' });
    }
  });

  app.post('/api/auth/login', (req, res) => {
    const { username, password } = req.body ?? {};
    if (typeof username !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Username and password are required.' });
      return;
    }
    const user = authenticateUser(username, password);
    if (!user) {
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }
    const token = createAuthToken(user.id);
    res.json({ user, token });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) deleteAuthToken(token);
    res.json({ ok: true });
  });

  app.get('/api/auth/users', requireAuth, requireAdmin, (_req, res) => {
    res.json({ users: listOperators() });
  });

  app.post('/api/auth/users', requireAuth, requireAdmin, (req, res) => {
    const { username, fullName, role, password } = req.body ?? {};
    if (typeof username !== 'string' || username.trim().length < 3) {
      res.status(400).json({ error: 'Username must be at least 3 characters.' });
      return;
    }
    if (typeof fullName !== 'string' || fullName.trim().length < 2) {
      res.status(400).json({ error: 'Full name is required.' });
      return;
    }
    if (role !== 'admin' && role !== 'operator') {
      res.status(400).json({ error: 'Role must be admin or operator.' });
      return;
    }
    if (typeof password !== 'string' || password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }
    try {
      const created = createOperatorUser(username, fullName, role, password);
      res.status(201).json({ user: created });
    } catch {
      res.status(409).json({ error: 'Username already exists.' });
    }
  });

  // --- Machine Telemetry & Command Endpoints ---
  app.get('/api/telemetry', (_req, res) => {
    res.json(hardwareAdapter.getTelemetry());
  });

  app.post('/api/machine/command', (req: AuthenticatedRequest, res) => {
    const cmd = req.body as MachineCommand | undefined;
    if (!cmd || typeof cmd.type !== 'string') {
      res.status(400).json({ error: 'Invalid command payload.' });
      return;
    }

    // Simulation interlock triggers and emergency STOP can run immediately;
    // operational actuator commands require authenticated operator/admin sign-in.
    if (cmd.type !== 'SIM_SET_CONDITION' && cmd.type !== 'SIM_RESET_ALL' && cmd.type !== 'STOP') {
      const token = extractBearerToken(req);
      const user = getUserByToken(token);
      if (!user) {
        res.status(401).json({ error: 'Sign in as an authorized operator to control the machine.' });
        return;
      }
      req.user = user;
    }

    const result = hardwareAdapter.executeCommand(cmd);
    if (!result.ok) {
      res.status(409).json({ error: result.message, telemetry: result.telemetry });
      return;
    }
    res.json(result);
  });

  // --- Recipe & AI Portion Prediction ---
  app.get('/api/recipes', (_req, res) => {
    res.json({ recipes: listRecipes() });
  });

  app.post('/api/recipes/predict', async (req, res) => {
    const { dishName, servings, milkThickness, mode } = req.body ?? {};
    if (typeof dishName !== 'string' || dishName.trim().length < 2) {
      res.status(400).json({ error: 'Please enter a valid dish name.' });
      return;
    }
    const parsedServings = Number(servings);
    if (!Number.isFinite(parsedServings) || parsedServings < 1 || parsedServings > 30) {
      res.status(400).json({ error: 'Servings must be between 1 and 30.' });
      return;
    }
    const validThickness: MilkThickness =
      milkThickness === 'Thin' || milkThickness === 'Thick' ? milkThickness : 'Medium';
    const validMode: PredictionMode = mode === 'local' ? 'local' : 'real_world';

    try {
      const prediction = await predictRecipeCoconutMilk(dishName, parsedServings, validThickness, validMode);
      res.json(prediction);
    } catch (err) {
      if (err instanceof PredictorServiceError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      const message = err instanceof Error ? err.message : 'Unable to generate recipe prediction.';
      res.status(500).json({ error: message, code: 'PREDICTION_INTERNAL_ERROR' });
    }
  });

  // --- Dispensing History ---
  app.get('/api/history', (req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const status = typeof req.query.status === 'string' ? req.query.status : 'All';
    const from = typeof req.query.from === 'string' ? req.query.from : '';
    const to = typeof req.query.to === 'string' ? req.query.to : '';

    let sessions = listSessions(200);
    if (search) {
      sessions = sessions.filter(
        (s) =>
          s.id.toLowerCase().includes(search) ||
          s.recipeName.toLowerCase().includes(search) ||
          s.source.toLowerCase().includes(search)
      );
    }
    if (status !== 'All') {
      sessions = sessions.filter((s) => s.status === status);
    }
    if (from) {
      const fromTs = new Date(from).getTime();
      if (!Number.isNaN(fromTs)) {
        sessions = sessions.filter((s) => new Date(s.timestamp).getTime() >= fromTs);
      }
    }
    if (to) {
      const toTs = new Date(to).getTime() + 86400 * 1000;
      if (!Number.isNaN(toTs)) {
        sessions = sessions.filter((s) => new Date(s.timestamp).getTime() <= toTs);
      }
    }
    res.json({ sessions });
  });

  app.get('/api/history/export', (_req, res) => {
    const sessions = listSessions(500);
    const header = [
      'Session ID',
      'Timestamp',
      'Recipe',
      'Source',
      'Target Volume (mL)',
      'Target Mass (g)',
      'Actual Mass (g)',
      'Actual Volume (mL)',
      'Milk Thickness',
      'Duration (s)',
      'Target RPM',
      'Status',
    ].join(',');
    const escapeCsv = (val: string | number) => `"${String(val).replace(/"/g, '""')}"`;
    const rows = sessions.map((s) =>
      [
        escapeCsv(s.id),
        escapeCsv(s.timestamp),
        escapeCsv(s.recipeName),
        escapeCsv(s.source),
        s.targetVolumeMl,
        s.targetWeightG,
        s.actualWeightG,
        s.actualVolumeMl,
        escapeCsv(s.milkThickness),
        s.durationSec,
        s.targetRpm,
        escapeCsv(s.status),
      ].join(',')
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="cocoflow_dispensing_history.csv"');
    res.send([header, ...rows].join('\n'));
  });

  // --- Maintenance ---
  app.get('/api/maintenance', (_req, res) => {
    res.json({
      counters: getMachineCounters(),
      records: listMaintenanceRecords(),
      settings: getSettings(),
    });
  });

  app.post('/api/maintenance', requireAuth, (req: AuthenticatedRequest, res) => {
    const { activityType, notes, resetTarget } = req.body ?? {};
    if (typeof activityType !== 'string' || activityType.trim().length < 3) {
      res.status(400).json({ error: 'Activity type is required.' });
      return;
    }
    const performer = req.user?.fullName || req.user?.username || 'Operator';
    const record = addMaintenanceRecord(
      activityType.trim(),
      performer,
      typeof notes === 'string' && notes.trim() ? notes.trim() : 'Completed standard preventive procedure.'
    );
    if (resetTarget === 'filter') resetMaintenanceCounter('filter');
    if (resetTarget === 'reservoir') resetMaintenanceCounter('reservoir');
    createAlert('Maintenance Logged', `${activityType.trim()} recorded by ${performer}.`, 'info');
    res.status(201).json({
      record,
      counters: getMachineCounters(),
    });
  });

  // --- Alerts ---
  app.get('/api/alerts', (_req, res) => {
    res.json({ alerts: listAlerts(40) });
  });

  app.post('/api/alerts/acknowledge', (req, res) => {
    const { id } = req.body ?? {};
    if (typeof id === 'number') {
      acknowledgeAlert(id);
    } else {
      acknowledgeAllAlerts();
    }
    res.json({ alerts: listAlerts(40) });
  });

  // --- Settings ---
  app.get('/api/settings', (_req, res) => {
    res.json({ settings: getSettings() });
  });

  app.put('/api/settings', requireAuth, (req: AuthenticatedRequest, res) => {
    const body = req.body ?? {};
    const safetyCriticalKeys = [
      'minRpmLimit',
      'maxRpmLimit',
      'densityThin',
      'densityMedium',
      'densityThick',
      'servoTransitOffsetG',
      'filterCleanIntervalCycles',
      'reservoirCleanIntervalDays',
    ];
    const touchesSafety = safetyCriticalKeys.some((k) => k in body);
    if (touchesSafety && req.user?.role !== 'admin') {
      res.status(403).json({
        error: 'Only administrators can modify safety-critical motor limits and density calibration constants.',
      });
      return;
    }

    const current = getSettings();
    const nextMinRpm =
      typeof body.minRpmLimit === 'number' ? Math.max(300, Math.min(1200, body.minRpmLimit)) : current.minRpmLimit;
    const nextMaxRpm =
      typeof body.maxRpmLimit === 'number'
        ? Math.max(nextMinRpm + 200, Math.min(2400, body.maxRpmLimit))
        : current.maxRpmLimit;

    const updated = updateSettings({
      machineName: typeof body.machineName === 'string' && body.machineName.trim() ? body.machineName.trim() : current.machineName,
      minRpmLimit: nextMinRpm,
      maxRpmLimit: nextMaxRpm,
      defaultDurationSec:
        typeof body.defaultDurationSec === 'number'
          ? Math.max(15, Math.min(300, body.defaultDurationSec))
          : current.defaultDurationSec,
      defaultTargetRpm:
        typeof body.defaultTargetRpm === 'number'
          ? Math.max(nextMinRpm, Math.min(nextMaxRpm, body.defaultTargetRpm))
          : current.defaultTargetRpm,
      densityThin:
        typeof body.densityThin === 'number' ? Math.max(0.95, Math.min(1.15, body.densityThin)) : current.densityThin,
      densityMedium:
        typeof body.densityMedium === 'number'
          ? Math.max(0.95, Math.min(1.15, body.densityMedium))
          : current.densityMedium,
      densityThick:
        typeof body.densityThick === 'number' ? Math.max(0.95, Math.min(1.15, body.densityThick)) : current.densityThick,
      servoTransitOffsetG:
        typeof body.servoTransitOffsetG === 'number'
          ? Math.max(0, Math.min(10, body.servoTransitOffsetG))
          : current.servoTransitOffsetG,
      filterCleanIntervalCycles:
        typeof body.filterCleanIntervalCycles === 'number'
          ? Math.max(1, Math.min(50, body.filterCleanIntervalCycles))
          : current.filterCleanIntervalCycles,
      reservoirCleanIntervalDays:
        typeof body.reservoirCleanIntervalDays === 'number'
          ? Math.max(1, Math.min(30, body.reservoirCleanIntervalDays))
          : current.reservoirCleanIntervalDays,
      notifyCycleComplete:
        typeof body.notifyCycleComplete === 'boolean' ? body.notifyCycleComplete : current.notifyCycleComplete,
      notifyLowWater: typeof body.notifyLowWater === 'boolean' ? body.notifyLowWater : current.notifyLowWater,
      notifyFilterReminder:
        typeof body.notifyFilterReminder === 'boolean' ? body.notifyFilterReminder : current.notifyFilterReminder,
      notifySafetyFault:
        typeof body.notifySafetyFault === 'boolean' ? body.notifySafetyFault : current.notifySafetyFault,
      theme: body.theme === 'dark' || body.theme === 'light' ? body.theme : current.theme,
    });

    res.json({ settings: updated });
  });

  // Vite middleware in dev / static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT ?? 3000);
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`COCOFLOW server listening on http://localhost:${PORT}`);
  });
}

startServer();
