import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';

import {
  clearSimulationSandbox,
  commitDispatchedOrdersToState,
  handleNewHazardImpact,
  recalculateOrderSafeRoute,
  runFourAgentOrchestration,
} from './agents/orchestrator.js';
import {
  createInitialRuntimeState,
  createSimulationHazards,
  createSimulationSosBatch,
} from './data/disasterSeedData.js';
import {
  connectAndSeedMongo,
  getDbHealth,
  persistDepotUpdate,
  persistFullOperationalState,
  persistHazardZone,
  persistSosRequest,
  persistVehicleUpdate,
} from './db/mongoPersistence.js';
import { SUPPLY_KEYS, normalizeInventory } from './models/DisasterModels.js';
import { getRoutingServiceStatus } from './services/routingService.js';
import { getWeatherServiceStatus } from './services/weatherService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.resolve(__dirname, '../dist');

const VALID_DISASTER_TYPES = new Set([
  'FLOOD',
  'CYCLONE',
  'LANDSLIDE',
  'EARTHQUAKE',
  'MEDICAL_EMERGENCY',
]);

const VALID_HAZARD_TYPES = new Set([
  'FLOODED_ROAD',
  'BRIDGE_COLLAPSE',
  'STORM_SURGE',
  'LANDSLIDE',
]);

const VALID_URGENCIES = new Set(['CRITICAL', 'HIGH', 'MODERATE']);

function sanitizeText(value, maxLength = 200) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x1F\x7F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function getOperatorToken() {
  return process.env.OPERATOR_TOKEN?.trim() || 'AEGIS-OPS-2026';
}

function getOperatorPin() {
  return process.env.OPERATOR_PIN?.trim() || '2026';
}

function requireOperatorAuth(req, res, next) {
  const headerToken =
    req.get('x-operator-token') ||
    (req.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();

  if (!headerToken || headerToken !== getOperatorToken()) {
    return res.status(401).json({
      error: 'Operator authentication required. Sign in with Operator PIN or Demo Operator Access.',
    });
  }
  return next();
}

export function createApp() {
  const app = express();
  let missionState = createInitialRuntimeState();

  const dbInitPromise = connectAndSeedMongo(missionState).then((dbInit) => {
    if (dbInit?.hydratedState) {
      missionState = dbInit.hydratedState;
    }
    return dbInit;
  });

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: [
            "'self'",
            'data:',
            'blob:',
            'https://*.tile.openstreetmap.org',
            'https://*.basemaps.cartocdn.com',
          ],
          connectSrc: [
            "'self'",
            'https://*.tile.openstreetmap.org',
            'https://*.basemaps.cartocdn.com',
          ],
          fontSrc: ["'self'", 'data:'],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
        },
      },
      crossOriginEmbedderPolicy: false,
      xFrameOptions: { action: 'deny' },
    }),
  );

  app.use(cors());
  app.use(express.json({ limit: '2mb' }));

  app.use(
    '/api',
    rateLimit({
      windowMs: 60 * 1000,
      max: 240,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
    }),
  );

  app.use('/api', async (_req, _res, next) => {
    await dbInitPromise;
    next();
  });

  // 1. Health & Telemetry Diagnostics
  app.get('/api/health', (_req, res) => {
    const activeVehicles = missionState.vehicles.filter(
      (v) => v.status !== 'MAINTENANCE',
    ).length;
    const openSosCount = missionState.sosRequests.filter(
      (s) => s.status !== 'FULFILLED',
    ).length;

    const dbHealth = getDbHealth({ activeVehicles, openSosCount });
    res.json({
      ...dbHealth,
      status: 'ok',
      service: 'aegis-relief-ai',
      version: '2.0.0',
      timestamp: new Date().toISOString(),
      ai: {
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
        model: 'gemini-2.5-flash',
      },
      weatherFeed: getWeatherServiceStatus(),
      routingService: getRoutingServiceStatus(),
    });
  });

  // 2. Full Operational State Snapshot
  app.get('/api/state', (_req, res) => {
    res.json({ state: missionState });
  });

  // 3. Operator Auth (PIN or Demo Operator Access)
  app.post('/api/auth/operator', (req, res) => {
    const { pin = '', demoAccess = false, operatorName = 'EOC Duty Commander' } = req.body || {};
    if (demoAccess === true || String(pin).trim() === getOperatorPin()) {
      return res.json({
        authenticated: true,
        token: getOperatorToken(),
        operatorName: sanitizeText(String(operatorName), 80) || 'EOC Duty Commander',
        role: 'COMMAND_OPERATOR',
      });
    }
    return res.status(401).json({ error: 'Invalid operator PIN.' });
  });

  // 4. Multi-Agent Orchestration (Production Open SOS or Simulation Sandbox)
  app.post('/api/orchestrate', requireOperatorAuth, async (req, res, next) => {
    try {
      const { isSimulation = false, autoApprove = false } = req.body || {};

      if (isSimulation) {
        missionState = await clearSimulationSandbox(missionState);
        const simSos = createSimulationSosBatch();
        const simHazards = createSimulationHazards();
        missionState = {
          ...missionState,
          sosRequests: [...simSos, ...missionState.sosRequests],
          hazards: [...simHazards, ...missionState.hazards],
        };
      }

      const result = await runFourAgentOrchestration(missionState, {
        isSimulation: Boolean(isSimulation),
        autoApprove: Boolean(autoApprove),
      });
      missionState = result.updatedState;

      res.json({
        state: missionState,
        newOrders: result.newOrders,
        agentTrace: result.agentTrace,
        persistedToDb: result.persistedToDb,
        totalDurationMs: result.totalDurationMs,
        emergencyBroadcastText: result.emergencyBroadcastText,
      });
    } catch (error) {
      next(error);
    }
  });

  // 5. Human-in-the-Loop AI Dispatch Approval & Cargo Modification
  app.post('/api/orders/:orderId/approve', requireOperatorAuth, async (req, res, next) => {
    try {
      const { orderId } = req.params;
      const order = missionState.orders.find((o) => o.orderId === orderId);
      if (!order) {
        return res.status(404).json({ error: 'Dispatch order not found.' });
      }
      if (order.status !== 'PENDING_APPROVAL') {
        return res.status(400).json({ error: `Order ${orderId} is already ${order.status}.` });
      }

      const humanApprovedBy =
        sanitizeText(String(req.body?.humanApprovedBy || 'EOC Duty Commander'), 80) ||
        'EOC Duty Commander';

      const modifiedCargo = req.body?.allocatedCargo
        ? normalizeInventory(req.body.allocatedCargo)
        : order.allocatedCargo;

      // Clamp modified cargo to depot available inventory
      const depot = missionState.depots.find((d) => d.depotId === order.depotId);
      const finalCargo = { ...modifiedCargo };
      if (depot) {
        for (const key of SUPPLY_KEYS) {
          finalCargo[key] = Math.min(finalCargo[key] || 0, depot.inventory?.[key] || 0);
        }
      }

      const approvedOrder = {
        ...order,
        allocatedCargo: finalCargo,
        humanApprovedBy,
        status: 'IN_TRANSIT',
        timelineLogs: [
          ...(order.timelineLogs || []),
          {
            event: 'OPERATOR_APPROVED_DISPATCH',
            actor: humanApprovedBy,
            detail: `Approved dispatch with OTP ${order.deliveryOtp}. Cargo locked and vehicle en route.`,
            timestamp: new Date(),
          },
        ],
      };

      missionState = {
        ...missionState,
        orders: missionState.orders.map((o) => (o.orderId === orderId ? approvedOrder : o)),
      };
      missionState = commitDispatchedOrdersToState(missionState, [approvedOrder]);
      await persistFullOperationalState(missionState);

      return res.json({ order: approvedOrder, state: missionState });
    } catch (error) {
      return next(error);
    }
  });

  // 6. Live Mid-Route Hazard Recalculation
  app.post('/api/orders/:orderId/recalculate', requireOperatorAuth, async (req, res, next) => {
    try {
      const { orderId } = req.params;
      const recalculated = await recalculateOrderSafeRoute(missionState, orderId, {
        actor: sanitizeText(String(req.body?.operatorName || 'EOC Operator'), 60),
      });
      if (!recalculated) {
        return res.status(404).json({ error: 'Dispatch order not found.' });
      }
      missionState = recalculated.updatedState;
      return res.json({
        order: recalculated.updatedOrder,
        state: missionState,
      });
    } catch (error) {
      return next(error);
    }
  });

  // 7. Field Driver Delivery Completion via 4-Digit OTP
  app.post('/api/orders/:orderId/complete', async (req, res, next) => {
    try {
      const { orderId } = req.params;
      const submittedOtp = sanitizeText(String(req.body?.deliveryOtp || ''), 12);
      const order = missionState.orders.find((o) => o.orderId === orderId);

      if (!order) {
        return res.status(404).json({ error: 'Dispatch order not found.' });
      }
      if (order.status === 'DELIVERED') {
        return res.status(400).json({ error: 'Order already marked delivered.' });
      }
      if (!submittedOtp || submittedOtp !== String(order.deliveryOtp)) {
        return res.status(400).json({
          error: 'Invalid 4-digit Delivery OTP. Confirm code with shelter/command manifest.',
        });
      }

      const sos = missionState.sosRequests.find((s) => s.sosId === order.sosId);
      const completedOrder = {
        ...order,
        status: 'DELIVERED',
        timelineLogs: [
          ...(order.timelineLogs || []),
          {
            event: 'DELIVERY_OTP_CONFIRMED',
            actor: order.driverName || order.vehicleCallsign,
            detail: `Confirmed 4-digit OTP (${submittedOtp}) at ${order.locationName}.`,
            timestamp: new Date(),
          },
        ],
      };

      const nextOrders = missionState.orders.map((o) =>
        o.orderId === orderId ? completedOrder : o,
      );

      let updatedVehicle = null;
      const nextVehicles = missionState.vehicles.map((v) => {
        if (v.vehicleId !== order.vehicleId) return v;
        updatedVehicle = {
          ...v,
          status: 'AVAILABLE',
          activeOrderId: null,
          lat: sos ? sos.lat : v.lat,
          lng: sos ? sos.lng : v.lng,
          lastPingAt: new Date().toISOString(),
        };
        return updatedVehicle;
      });

      const nextSos = missionState.sosRequests.map((s) => {
        if (s.sosId !== order.sosId) return s;
        const anyRemainingOrder = nextOrders.some(
          (o) => o.sosId === s.sosId && o.status !== 'DELIVERED',
        );
        return {
          ...s,
          status: anyRemainingOrder ? 'IN_TRANSIT' : 'FULFILLED',
        };
      });

      missionState = {
        ...missionState,
        orders: nextOrders,
        vehicles: nextVehicles,
        sosRequests: nextSos,
      };
      await persistFullOperationalState(missionState);

      return res.json({ order: completedOrder, state: missionState });
    } catch (error) {
      return next(error);
    }
  });

  // 8. Depot Inventory Restock Manager
  app.post('/api/depots/:depotId/restock', requireOperatorAuth, async (req, res, next) => {
    try {
      const { depotId } = req.params;
      const depot = missionState.depots.find((d) => d.depotId === depotId);
      if (!depot) {
        return res.status(404).json({ error: 'Depot not found.' });
      }

      const additions = normalizeInventory(req.body?.additions || req.body);
      const nextInventory = { ...depot.inventory };
      for (const key of SUPPLY_KEYS) {
        nextInventory[key] = (nextInventory[key] || 0) + (additions[key] || 0);
      }

      const updatedDepot = {
        ...depot,
        inventory: nextInventory,
        updatedAt: new Date().toISOString(),
      };

      missionState = {
        ...missionState,
        depots: missionState.depots.map((d) => (d.depotId === depotId ? updatedDepot : d)),
      };
      await persistDepotUpdate(updatedDepot);

      return res.json({ depot: updatedDepot, state: missionState });
    } catch (error) {
      return next(error);
    }
  });

  // 9. Public Citizen SOS Submission
  app.post('/api/sos', async (req, res, next) => {
    try {
      const body = req.body || {};
      const reporterName = sanitizeText(String(body.reporterName || 'Citizen Reporter'), 100);
      const reporterPhone = sanitizeText(String(body.reporterPhone || '+1-813-555-0199'), 40);
      const locationName = sanitizeText(String(body.locationName || ''), 140);
      const disasterType = VALID_DISASTER_TYPES.has(String(body.disasterType || '').toUpperCase())
        ? String(body.disasterType).toUpperCase()
        : 'FLOOD';
      const urgency = VALID_URGENCIES.has(String(body.urgency || '').toUpperCase())
        ? String(body.urgency).toUpperCase()
        : 'CRITICAL';
      const lat = Number(body.lat);
      const lng = Number(body.lng);
      const affectedPeople = Math.max(1, Math.min(50000, Math.round(Number(body.affectedPeople) || 25)));

      const errors = [];
      if (locationName.length < 3) errors.push('locationName must be at least 3 characters.');
      if (!Number.isFinite(lat) || lat < -90 || lat > 90) errors.push('Valid lat (-90..90) is required.');
      if (!Number.isFinite(lng) || lng < -180 || lng > 180) errors.push('Valid lng (-180..180) is required.');

      if (errors.length > 0) {
        return res.status(400).json({ error: 'Validation failed', details: errors });
      }

      const sosId = `SOS-${crypto.randomInt(100000, 999999)}`;
      const newSos = {
        sosId,
        reporterName: reporterName || 'Citizen Reporter',
        reporterPhone: reporterPhone || 'N/A',
        locationName,
        lat: Number(lat.toFixed(5)),
        lng: Number(lng.toFixed(5)),
        disasterType,
        affectedPeople,
        urgency,
        requestedSupplies: normalizeInventory(body.requestedSupplies || body.demand),
        fulfilledSupplies: normalizeInventory({}),
        verified: Boolean(body.verified),
        status: 'OPEN',
        isSimulation: Boolean(body.isSimulation),
        createdAt: new Date().toISOString(),
      };

      missionState = {
        ...missionState,
        sosRequests: [newSos, ...missionState.sosRequests],
      };
      await persistSosRequest(newSos);

      return res.status(201).json({
        sosRequest: newSos,
        state: missionState,
      });
    } catch (error) {
      return next(error);
    }
  });

  // 10. Public Citizen SOS Status Lookup
  app.get('/api/sos/:sosId', (req, res) => {
    const sos = missionState.sosRequests.find(
      (s) => s.sosId.toUpperCase() === String(req.params.sosId || '').trim().toUpperCase(),
    );
    if (!sos) {
      return res.status(404).json({ error: 'SOS ticket not found.' });
    }
    const assignedOrders = missionState.orders.filter((o) => o.sosId === sos.sosId);
    return res.json({ sosRequest: sos, assignedOrders });
  });

  // 11. Field Driver GPS Telemetry Stream
  app.post('/api/vehicles/:id/telemetry', async (req, res, next) => {
    try {
      const vehicleId = req.params.id;
      const existing = missionState.vehicles.find((v) => v.vehicleId === vehicleId);
      if (!existing) {
        return res.status(404).json({ error: 'Vehicle not found.' });
      }

      const lat = Number(req.body?.lat);
      const lng = Number(req.body?.lng);
      if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
        return res.status(400).json({ error: 'Valid lat and lng GPS coordinates are required.' });
      }

      const updatedVehicle = {
        ...existing,
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
        heading: Number.isFinite(Number(req.body?.heading))
          ? Math.max(0, Math.min(360, Math.round(Number(req.body.heading))))
          : existing.heading,
        speedKmh: Number.isFinite(Number(req.body?.speedKmh))
          ? Math.max(0, Math.min(180, Math.round(Number(req.body.speedKmh))))
          : existing.speedKmh,
        fuelPercent: Number.isFinite(Number(req.body?.fuelPercent))
          ? Math.max(0, Math.min(100, Math.round(Number(req.body.fuelPercent))))
          : existing.fuelPercent,
        status: ['AVAILABLE', 'EN_ROUTE', 'DELIVERING', 'MAINTENANCE'].includes(req.body?.status)
          ? req.body.status
          : existing.status,
        lastPingAt: new Date().toISOString(),
      };

      missionState = {
        ...missionState,
        vehicles: missionState.vehicles.map((v) =>
          v.vehicleId === vehicleId ? updatedVehicle : v,
        ),
      };
      await persistVehicleUpdate(updatedVehicle);

      return res.json({ vehicle: updatedVehicle, state: missionState });
    } catch (error) {
      return next(error);
    }
  });

  // 12. Report Live Field Road Blockage / HazardZone & Trigger Route Recalculation
  app.post('/api/hazards', async (req, res, next) => {
    try {
      const body = req.body || {};
      const title = sanitizeText(String(body.title || ''), 140);
      const type = VALID_HAZARD_TYPES.has(String(body.type || '').toUpperCase())
        ? String(body.type).toUpperCase()
        : 'FLOODED_ROAD';
      const severity = VALID_URGENCIES.has(String(body.severity || '').toUpperCase())
        ? String(body.severity).toUpperCase()
        : 'CRITICAL';
      const lat = Number(body.lat);
      const lng = Number(body.lng);

      if (title.length < 3 || !Number.isFinite(lat) || !Number.isFinite(lng)) {
        return res.status(400).json({
          error: 'Validation failed',
          details: ['title (>=3 chars), valid lat, and valid lng are required.'],
        });
      }

      const delta = 0.018;
      const polygonCoords =
        Array.isArray(body.polygonCoords) && body.polygonCoords.length >= 3
          ? body.polygonCoords
          : [
              [lat + delta, lng - delta],
              [lat + delta, lng + delta],
              [lat - delta, lng + delta],
              [lat - delta, lng - delta],
            ];

      const newHazard = {
        hazardId: `HAZ-${crypto.randomInt(1000, 9999)}`,
        title,
        type,
        severity,
        polygonCoords,
        radiusMeters: Math.max(200, Math.min(15000, Math.round(Number(body.radiusMeters) || 1800))),
        active: true,
        reportedBy: sanitizeText(String(body.reportedBy || 'Field Unit'), 80) || 'Field Unit',
        isSimulation: Boolean(body.isSimulation),
        createdAt: new Date().toISOString(),
      };

      await persistHazardZone(newHazard);
      const impact = await handleNewHazardImpact(missionState, newHazard);
      missionState = impact.updatedState;

      return res.status(201).json({
        hazard: newHazard,
        reroutedOrders: impact.reroutedOrders,
        state: missionState,
      });
    } catch (error) {
      return next(error);
    }
  });

  // 13. Clear Simulation Sandbox Data (Preserves Production Records)
  app.post('/api/simulation/clear', requireOperatorAuth, async (_req, res, next) => {
    try {
      missionState = await clearSimulationSandbox(missionState);
      res.json({ status: 'simulation_cleared', state: missionState });
    } catch (error) {
      next(error);
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (fs.existsSync(DIST_DIR)) {
    app.use(express.static(DIST_DIR, { maxAge: '1d' }));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  } else {
    app.get('/', (_req, res) => {
      res.json({
        service: 'AegisRelief AI Operational Platform',
        message: 'Frontend bundle not yet built. Run `npm run build` to build dist/.',
      });
    });
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err?.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Invalid JSON request payload.' });
    }
    const statusCode = Number.isInteger(err?.status) ? err.status : 500;
    console.error('[server] Error:', err?.message || err);
    return res.status(statusCode).json({
      error: statusCode >= 500 ? 'Internal server error.' : err?.message || 'Request failed.',
    });
  });

  return app;
}

export const app = createApp();

export function startServer(port = Number(process.env.PORT) || 8080) {
  return app.listen(port, '0.0.0.0', () => {
    console.log(`AegisRelief AI Operational Server listening on http://0.0.0.0:${port}`);
  });
}

const isDirectExecution =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  startServer();
}
