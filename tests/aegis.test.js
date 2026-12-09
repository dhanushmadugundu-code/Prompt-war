import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  runFourAgentOrchestration,
  runMidRouteCollapseReroute,
} from '../server/agents/orchestrator.js';
import { runWeatherHazardAgent } from '../server/agents/weatherHazardAgent.js';
import {
  buildMidRouteCollapseEvent,
  createInitialSeedState,
} from '../server/data/disasterSeedData.js';
import {
  connectAndSeedMongo,
  seedEmptyCollections,
} from '../server/db/mongoPersistence.js';
import { app } from '../server/index.js';
import {
  Depot,
  DispatchOrder,
  SosRequest,
  Vehicle,
  fromDepotDoc,
  fromOrderDoc,
  fromSosDoc,
  fromVehicleDoc,
  toDepotDoc,
  toOrderDoc,
  toSosDoc,
  toVehicleDoc,
} from '../server/models/DisasterModels.js';

describe('AegisRelief AI — Multi-Agent Pipeline & REST API Suite', () => {
  let originalApiKey;

  beforeEach(() => {
    originalApiKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
  });

  afterEach(() => {
    if (originalApiKey !== undefined) {
      process.env.GEMINI_API_KEY = originalApiKey;
    } else {
      delete process.env.GEMINI_API_KEY;
    }
  });

  it('executes sequential 4-agent pipeline with multi-depot splitting, safe bypass routes, and REL tracking codes', async () => {
    const seed = createInitialSeedState();
    const result = await runFourAgentOrchestration(seed);

    expect(result.agentTrace).toHaveLength(4);
    expect(result.agentTrace.map((s) => s.agentName)).toEqual([
      'WeatherHazardAgent',
      'InventoryAllocationAgent',
      'SafeRouteAgent',
      'DispatchCoordinatorAgent',
    ]);
    expect(result.newOrders.length).toBeGreaterThanOrEqual(3);

    result.newOrders.forEach((order) => {
      expect(order.orderId).toMatch(/^REL-2026-\d{4}$/);
      expect(order.routeWaypoints.length).toBeGreaterThanOrEqual(3);
      expect(order.fallbackWaypoints.length).toBeGreaterThanOrEqual(3);
      expect(order.hazardRiskIndex).toBeLessThanOrEqual(35);
      expect(order.status).toBe('IN_TRANSIT');
    });

    // Multi-depot split resolved St. Jude trauma blood demand (45 units)
    const mercyOrders = result.newOrders.filter((o) => o.shelterId === 'shelter-mercy-01');
    const totalBloodAllocated = mercyOrders.reduce(
      (sum, o) => sum + (o.cargo?.traumaBloodUnits || 0),
      0,
    );
    expect(totalBloodAllocated).toBe(45);
  });

  it('invokes @google/genai gemini-2.5-flash structured output when client is configured', async () => {
    const seed = createInitialSeedState();
    const mockAiClient = {
      models: {
        generateContent: vi.fn().mockResolvedValue({
          text: JSON.stringify({
            overallSeverity: 'CRITICAL',
            confidence: 97,
            plainEnglishReasoning: 'Severe storm surge blocks I-275; prioritizing trauma hospital.',
            prioritizedZoneIds: ['shelter-mercy-01', 'shelter-bayfront-02', 'shelter-harbor-03'],
            fleetAdvisory: 'Deploy high-clearance 4x4 trucks and MedWing drone.',
          }),
        }),
      },
    };

    const step1 = await runWeatherHazardAgent(seed, { aiClient: mockAiClient });
    expect(step1.usedFallback).toBe(false);
    expect(step1.model).toBe('gemini-2.5-flash');
    expect(step1.confidence).toBe(97);
    expect(mockAiClient.models.generateContent).toHaveBeenCalledTimes(1);
    expect(mockAiClient.models.generateContent.mock.calls[0][0].model).toBe('gemini-2.5-flash');
  });

  it('reroutes active convoys autonomously when mid-route road collapse occurs', async () => {
    const seed = createInitialSeedState();
    const initial = await runFourAgentOrchestration(seed);
    const collapseEvent = buildMidRouteCollapseEvent(initial.newOrders[0]);
    const rerouted = await runMidRouteCollapseReroute(initial.updatedState, collapseEvent);

    expect(rerouted.agentTrace).toHaveLength(4);
    expect(rerouted.updatedState.blockedCorridors.length).toBe(seed.blockedCorridors.length + 1);
    expect(rerouted.newOrders.some((o) => o.status === 'REROUTED')).toBe(true);
  });

  it('serves /api/health, /api/state, /api/orchestrate, /api/simulate/collapse, /api/sos, /api/orders/:id/deliver, and /api/reset', async () => {
    const health = await request(app).get('/api/health').expect(200);
    expect(health.body.status).toBe('ok');
    expect(health.body.service).toBe('aegis-relief-ai');
    expect(health.body.database.dbName).toBe('aegis_relief');
    expect(health.body.database.backend).toBe('in-memory-fallback');
    expect(health.headers['x-powered-by']).toBeUndefined();
    expect(health.headers['x-frame-options']).toBe('DENY');

    const orch = await request(app)
      .post('/api/orchestrate')
      .send({ resetFirst: true })
      .expect(200);
    expect(orch.body.agentTrace).toHaveLength(4);
    expect(orch.body.newOrders.length).toBeGreaterThanOrEqual(3);

    const collapse = await request(app).post('/api/simulate/collapse').expect(200);
    expect(collapse.body.newOrders.some((o) => o.status === 'REROUTED')).toBe(true);

    const sos = await request(app)
      .post('/api/sos')
      .send({
        name: 'Clearwater Coastal Triage Unit',
        lat: 27.965,
        lng: -82.785,
        severity: 'CRITICAL',
        evacuees: 220,
        demand: {
          medicalKits: 15,
          potableWaterLiters: 400,
          foodRations: 200,
          traumaBloodUnits: 5,
          portableGenerators: 1,
        },
      })
      .expect(201);
    expect(sos.body.shelter.id).toMatch(/^shelter-sos-/);
    expect(sos.body.newOrders.length).toBeGreaterThanOrEqual(1);

    const badSos = await request(app)
      .post('/api/sos')
      .send({ name: 'X', lat: 999, lng: -82 })
      .expect(400);
    expect(badSos.body.error).toBe('Validation failed');

    const targetOrderId = orch.body.newOrders[0].orderId;
    const delivered = await request(app)
      .post(`/api/orders/${targetOrderId}/deliver`)
      .expect(200);
    expect(
      delivered.body.state.orders.find((o) => o.orderId === targetOrderId)?.status,
    ).toBe('DELIVERED');

    const reset = await request(app).post('/api/reset').expect(200);
    expect(reset.body.state.orders).toHaveLength(0);
  });

  it('validates Mongoose schemas, bidirectional mappers, empty-only seeding, and graceful offline MongoDB fallback', async () => {
    const seed = createInitialSeedState();

    // Schema instantiation & validation
    const depotDoc = new Depot(toDepotDoc(seed.depots[0]));
    await expect(depotDoc.validate()).resolves.toBeUndefined();
    expect(depotDoc.supplies.waterLiters).toBe(seed.depots[0].inventory.potableWaterLiters);
    expect(fromDepotDoc(depotDoc).inventory.potableWaterLiters).toBe(
      seed.depots[0].inventory.potableWaterLiters,
    );

    const vehicleDoc = new Vehicle(toVehicleDoc(seed.vehicles[0]));
    await expect(vehicleDoc.validate()).resolves.toBeUndefined();
    expect(vehicleDoc.payloadCapacity).toBe(seed.vehicles[0].capacityScore);
    expect(fromVehicleDoc(vehicleDoc).callsign).toBe(seed.vehicles[0].callsign);

    const sosDoc = new SosRequest(toSosDoc(seed.shelters[0]));
    await expect(sosDoc.validate()).resolves.toBeUndefined();
    expect(sosDoc.requiredSupplies.bloodUnits).toBe(seed.shelters[0].demand.traumaBloodUnits);
    expect(fromSosDoc(sosDoc).demand.traumaBloodUnits).toBe(
      seed.shelters[0].demand.traumaBloodUnits,
    );

    const orchestrated = await runFourAgentOrchestration(seed, { skipPersistence: true });
    const orderDoc = new DispatchOrder(
      toOrderDoc(orchestrated.newOrders[0], orchestrated.agentTrace),
    );
    await expect(orderDoc.validate()).resolves.toBeUndefined();
    expect(orderDoc.agentLogs).toHaveLength(4);
    expect(fromOrderDoc(orderDoc).hazardRiskIndex).toBe(orderDoc.riskScore);

    // Seed only when collections are empty
    const depotCountSpy = vi.spyOn(Depot, 'countDocuments').mockResolvedValueOnce(2);
    const vehicleCountSpy = vi.spyOn(Vehicle, 'countDocuments').mockResolvedValueOnce(0);
    const sosCountSpy = vi.spyOn(SosRequest, 'countDocuments').mockResolvedValueOnce(0);
    const depotInsertSpy = vi.spyOn(Depot, 'insertMany').mockResolvedValueOnce([]);
    const vehicleInsertSpy = vi.spyOn(Vehicle, 'insertMany').mockResolvedValueOnce([]);
    const sosInsertSpy = vi.spyOn(SosRequest, 'insertMany').mockResolvedValueOnce([]);

    await seedEmptyCollections(seed);
    expect(depotInsertSpy).not.toHaveBeenCalled();
    expect(vehicleInsertSpy).toHaveBeenCalledTimes(1);
    expect(sosInsertSpy).toHaveBeenCalledTimes(1);

    depotCountSpy.mockRestore();
    vehicleCountSpy.mockRestore();
    sosCountSpy.mockRestore();
    depotInsertSpy.mockRestore();
    vehicleInsertSpy.mockRestore();
    sosInsertSpy.mockRestore();

    // Graceful fallback when MONGODB_URI is omitted
    delete process.env.MONGODB_URI;
    const fallbackResult = await connectAndSeedMongo(seed);
    expect(fallbackResult.connected).toBe(false);
    expect(fallbackResult.backend).toBe('in-memory-fallback');
    expect(fallbackResult.hydratedState.depots).toHaveLength(4);
  });
});
