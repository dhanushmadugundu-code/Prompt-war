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
  runFourAgentOrchestration,
  runMidRouteCollapseReroute,
} from './agents/orchestrator.js';
import {
  buildMidRouteCollapseEvent,
  createInitialSeedState,
} from './data/disasterSeedData.js';
import {
  connectAndSeedMongo,
  getPersistenceStatus,
  markOrderDeliveredInDb,
  resetMongoToSeed,
  saveSosRequestToDb,
} from './db/mongoPersistence.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.resolve(__dirname, '../dist');

function sanitizeText(value, maxLength = 240) {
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

export function createApp() {
  const app = express();
  let missionState = createInitialSeedState();

  // Connect to MongoDB Atlas (db: aegis_relief) & seed empty collections on startup,
  // with automatic graceful fallback to in-memory seed data if MONGODB_URI is absent/unreachable.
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
      max: 200,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
    }),
  );
  app.use('/api', async (_req, _res, next) => {
    await dbInitPromise;
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'aegis-relief-ai',
      version: '1.0.0',
      timestamp: new Date().toISOString(),
      ai: {
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
        model: 'gemini-2.5-flash',
      },
      database: getPersistenceStatus(),
      counts: {
        shelters: missionState.shelters.length,
        depots: missionState.depots.length,
        vehicles: missionState.vehicles.length,
        hazards: missionState.hazards.length,
        orders: missionState.orders.length,
      },
    });
  });

  app.get('/api/state', (_req, res) => {
    res.json({ state: missionState });
  });

  /**
   * Core 4-Agent Orchestration Pipeline:
   * WeatherHazardAgent -> InventoryAllocationAgent -> SafeRouteAgent -> DispatchCoordinatorAgent
   */
  app.post('/api/orchestrate', async (req, res, next) => {
    try {
      const { resetFirst = false, weatherOverride = null } = req.body || {};

      if (resetFirst) {
        missionState = createInitialSeedState();
        await resetMongoToSeed(missionState);
      }

      if (weatherOverride && typeof weatherOverride === 'object') {
        missionState = {
          ...missionState,
          weatherTelemetry: {
            ...missionState.weatherTelemetry,
            rainfallMmHr: Number.isFinite(Number(weatherOverride.rainfallMmHr))
              ? Math.max(0, Math.min(300, Number(weatherOverride.rainfallMmHr)))
              : missionState.weatherTelemetry.rainfallMmHr,
            windSpeedKmh: Number.isFinite(Number(weatherOverride.windSpeedKmh))
              ? Math.max(0, Math.min(320, Number(weatherOverride.windSpeedKmh)))
              : missionState.weatherTelemetry.windSpeedKmh,
            maxFloodDepthMeters: Number.isFinite(Number(weatherOverride.maxFloodDepthMeters))
              ? Math.max(0, Math.min(10, Number(weatherOverride.maxFloodDepthMeters)))
              : missionState.weatherTelemetry.maxFloodDepthMeters,
            updatedAt: new Date().toISOString(),
          },
        };
      }

      const result = await runFourAgentOrchestration(missionState);
      missionState = result.updatedState;

      res.json({
        state: missionState,
        newOrders: result.newOrders,
        agentTrace: result.agentTrace,
        persistedToDb: result.persistedToDb,
        database: getPersistenceStatus(),
        totalDurationMs: result.totalDurationMs,
        emergencyBroadcastText: result.emergencyBroadcastText,
      });
    } catch (error) {
      next(error);
    }
  });

  /**
   * Dynamic Mid-Route Road Collapse Simulation:
   * Blocks an active route segment mid-transit and forces the 4 agents to re-allocate & re-route.
   */
  app.post('/api/simulate/collapse', async (_req, res, next) => {
    try {
      const activeOrder = missionState.orders.find(
        (o) => o.status === 'IN_TRANSIT' || o.status === 'DISPATCHED' || o.status === 'REROUTED',
      );
      const collapseEvent = buildMidRouteCollapseEvent(activeOrder);
      const result = await runMidRouteCollapseReroute(missionState, collapseEvent);
      missionState = result.updatedState;

      res.json({
        collapseEvent,
        state: missionState,
        newOrders: result.newOrders,
        agentTrace: result.agentTrace,
        totalDurationMs: result.totalDurationMs,
        emergencyBroadcastText: result.emergencyBroadcastText,
      });
    } catch (error) {
      next(error);
    }
  });

  /**
   * Interactive SOS Request Injection:
   * Validates custom shelter/hospital SOS demand, updates optional weather severity,
   * and triggers all 4 agents to autonomously dispatch relief.
   */
  app.post('/api/sos', async (req, res, next) => {
    try {
      const body = req.body || {};
      const name = sanitizeText(String(body.name || ''), 140);
      const disasterType = sanitizeText(String(body.disasterType || 'Flash Flood & Medical Surge'), 120);
      const severity = ['CRITICAL', 'HIGH', 'MODERATE'].includes(String(body.severity || '').toUpperCase())
        ? String(body.severity).toUpperCase()
        : 'CRITICAL';
      const lat = Number(body.lat);
      const lng = Number(body.lng);
      const evacuees = Math.max(10, Math.min(50000, Math.round(Number(body.evacuees) || 180)));

      const errors = [];
      if (name.length < 3) errors.push('Shelter/hospital name must be at least 3 characters.');
      if (!Number.isFinite(lat) || lat < -90 || lat > 90) errors.push('Valid lat (-90..90) is required.');
      if (!Number.isFinite(lng) || lng < -180 || lng > 180) errors.push('Valid lng (-180..180) is required.');

      if (errors.length > 0) {
        return res.status(400).json({ error: 'Validation failed', details: errors });
      }

      const rawDemand = body.demand || {};
      const newShelter = {
        id: `shelter-sos-${crypto.randomBytes(3).toString('hex')}`,
        name,
        type: sanitizeText(String(body.type || 'Emergency SOS Site'), 80) || 'Emergency SOS Site',
        lat: Number(lat.toFixed(5)),
        lng: Number(lng.toFixed(5)),
        severity,
        evacuees,
        status: severity === 'CRITICAL' ? 'SOS_CRITICAL' : 'SOS_HIGH',
        disasterType,
        demand: {
          medicalKits: Math.max(0, Math.round(Number(rawDemand.medicalKits) || 0)),
          potableWaterLiters: Math.max(0, Math.round(Number(rawDemand.potableWaterLiters) || 0)),
          foodRations: Math.max(0, Math.round(Number(rawDemand.foodRations) || 0)),
          traumaBloodUnits: Math.max(0, Math.round(Number(rawDemand.traumaBloodUnits) || 0)),
          portableGenerators: Math.max(0, Math.round(Number(rawDemand.portableGenerators) || 0)),
        },
        fulfilled: {
          medicalKits: 0,
          potableWaterLiters: 0,
          foodRations: 0,
          traumaBloodUnits: 0,
          portableGenerators: 0,
        },
        reportedAt: new Date().toISOString(),
      };

      const weatherOverride = body.weatherTelemetry || null;
      missionState = {
        ...missionState,
        ...(weatherOverride
          ? {
              weatherTelemetry: {
                ...missionState.weatherTelemetry,
                rainfallMmHr: Number.isFinite(Number(weatherOverride.rainfallMmHr))
                  ? Number(weatherOverride.rainfallMmHr)
                  : missionState.weatherTelemetry.rainfallMmHr,
                windSpeedKmh: Number.isFinite(Number(weatherOverride.windSpeedKmh))
                  ? Number(weatherOverride.windSpeedKmh)
                  : missionState.weatherTelemetry.windSpeedKmh,
                maxFloodDepthMeters: Number.isFinite(Number(weatherOverride.maxFloodDepthMeters))
                  ? Number(weatherOverride.maxFloodDepthMeters)
                  : missionState.weatherTelemetry.maxFloodDepthMeters,
                updatedAt: new Date().toISOString(),
              },
            }
          : {}),
        shelters: [newShelter, ...missionState.shelters],
      };

      await saveSosRequestToDb(newShelter);
      const result = await runFourAgentOrchestration(missionState);
      missionState = result.updatedState;

      return res.status(201).json({
        shelter: newShelter,
        state: missionState,
        newOrders: result.newOrders,
        agentTrace: result.agentTrace,
        persistedToDb: result.persistedToDb,
        totalDurationMs: result.totalDurationMs,
      });
    } catch (error) {
      return next(error);
    }
  });

  app.post('/api/telemetry', (req, res) => {
    const body = req.body || {};
    missionState = {
      ...missionState,
      weatherTelemetry: {
        ...missionState.weatherTelemetry,
        rainfallMmHr: Number.isFinite(Number(body.rainfallMmHr))
          ? Math.max(0, Math.min(300, Number(body.rainfallMmHr)))
          : missionState.weatherTelemetry.rainfallMmHr,
        windSpeedKmh: Number.isFinite(Number(body.windSpeedKmh))
          ? Math.max(0, Math.min(320, Number(body.windSpeedKmh)))
          : missionState.weatherTelemetry.windSpeedKmh,
        maxFloodDepthMeters: Number.isFinite(Number(body.maxFloodDepthMeters))
          ? Math.max(0, Math.min(10, Number(body.maxFloodDepthMeters)))
          : missionState.weatherTelemetry.maxFloodDepthMeters,
        updatedAt: new Date().toISOString(),
      },
    };
    res.json({ state: missionState });
  });

  app.post('/api/orders/:orderId/deliver', async (req, res, next) => {
    try {
      const { orderId } = req.params;
      const order = missionState.orders.find((o) => o.orderId === orderId);
      if (!order) {
        return res.status(404).json({ error: 'Relief order not found.' });
      }

      const updatedOrders = missionState.orders.map((o) =>
        o.orderId === orderId
          ? { ...o, status: 'DELIVERED', updatedAt: new Date().toISOString() }
          : o,
      );

      const shelter = missionState.shelters.find((s) => s.id === order.shelterId);
      let deliveredVehicle = null;
      const updatedVehicles = missionState.vehicles.map((v) => {
        if (v.id !== order.vehicleId) return v;
        deliveredVehicle = {
          ...v,
          status: 'AVAILABLE',
          assignedOrderId: null,
          activeWaypoints: [],
          lat: shelter ? shelter.lat : v.lat,
          lng: shelter ? shelter.lng : v.lng,
        };
        return deliveredVehicle;
      });

      missionState = {
        ...missionState,
        orders: updatedOrders,
        vehicles: updatedVehicles,
      };

      await markOrderDeliveredInDb(orderId, deliveredVehicle);
      return res.json({ state: missionState });
    } catch (error) {
      return next(error);
    }
  });

  app.post('/api/reset', async (_req, res, next) => {
    try {
      missionState = createInitialSeedState();
      await resetMongoToSeed(missionState);
      res.json({
        status: 'reset',
        database: getPersistenceStatus(),
        state: missionState,
      });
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
        service: 'AegisRelief AI Tactical Command API',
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
    console.log(`AegisRelief AI Command Center listening on http://0.0.0.0:${port}`);
  });
}

const isDirectExecution =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  startServer();
}
