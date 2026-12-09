import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runFourAgentOrchestration } from '../server/agents/orchestrator.js';
import { runWeatherHazardAgent } from '../server/agents/weatherHazardAgent.js';
import {
  createInitialRuntimeState,
  createSimulationHazards,
  createSimulationSosBatch,
} from '../server/data/disasterSeedData.js';
import {
  connectAndSeedMongo,
  seedBaselineIfEmpty,
} from '../server/db/mongoPersistence.js';
import { app } from '../server/index.js';
import {
  Depot,
  DispatchOrder,
  HazardZone,
  SosRequest,
  Vehicle,
} from '../server/models/DisasterModels.js';
import { computeSafeRoadRoute } from '../server/services/routingService.js';
import { fetchLiveWeatherForPoints } from '../server/services/weatherService.js';

describe('AegisRelief AI — Operational Logistics, Weather, OSRM & MongoDB Suite', () => {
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

  it('fetches Open-Meteo weather with live mock and degrades cleanly offline', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        current: {
          rain: 34.5,
          precipitation: 38.2,
          wind_speed_10m: 78,
          wind_gusts_10m: 102,
          weather_code: 95,
        },
      }),
    });

    const live = await fetchLiveWeatherForPoints(
      [{ id: 'test-pt', name: 'Test Coastal', lat: 27.91, lng: -82.59 }],
      { fetchFn: mockFetch, bypassCache: true },
    );

    expect(live.source).toBe('open-meteo-live');
    expect(live.rainfallMm).toBe(34.5);
    expect(live.windSpeedKmh).toBe(78);
    expect(live.alerts.length).toBeGreaterThanOrEqual(2);

    const offline = await fetchLiveWeatherForPoints([
      { id: 'off', name: 'Offline Pt', lat: 27.88, lng: -82.48 },
    ]);
    expect(offline.source).toBe('telemetry-fallback');
  });

  it('computes real OSRM road route and automatically recalculates detour around HazardZones', async () => {
    const hazard = createSimulationHazards()[0]; // Covers ~27.92, -82.57
    let callCount = 0;

    const mockOsrmFetch = vi.fn().mockImplementation(async () => {
      callCount += 1;
      if (callCount === 1) {
        // Primary OSRM route passes straight through active hazard polygon
        return {
          ok: true,
          json: async () => ({
            routes: [
              {
                distance: 22400,
                duration: 1400,
                geometry: {
                  type: 'LineString',
                  coordinates: [
                    [-82.485, 28.055],
                    [-82.575, 27.925],
                    [-82.638, 27.771],
                  ],
                },
                legs: [
                  {
                    steps: [
                      { maneuver: { type: 'depart', modifier: 'south' }, name: 'I-275 S', distance: 22400 },
                    ],
                  },
                ],
              },
            ],
          }),
        };
      }
      // Second call: OSRM recalculated detour inland east bypassing hazard
      return {
        ok: true,
        json: async () => ({
          routes: [
            {
              distance: 36800,
              duration: 2100,
              geometry: {
                type: 'LineString',
                coordinates: [
                  [-82.485, 28.055],
                  [-82.345, 27.915],
                  [-82.375, 27.795],
                  [-82.638, 27.771],
                ],
              },
              legs: [
                {
                  steps: [
                    { maneuver: { type: 'depart', modifier: 'east' }, name: 'I-75 Bypass', distance: 36800 },
                  ],
                },
              ],
            },
          ],
        }),
      };
    });

    const route = await computeSafeRoadRoute({
      origin: [28.055, -82.485],
      destination: [27.771, -82.638],
      vehicleType: '4x4_TRUCK',
      activeHazards: [hazard],
      fetchFn: mockOsrmFetch,
    });

    expect(mockOsrmFetch).toHaveBeenCalledTimes(2);
    expect(route.routingSource).toBe('osrm-detour');
    expect(route.distanceKm).toBe(36.8);
    expect(route.avoidedHazards).toContain(hazard.hazardId);
    expect(route.instructions[0]).toContain('REROUTED');
  });

  it('invokes @google/genai gemini-2.5-flash in WeatherHazardAgent when client configured', async () => {
    const state = {
      ...createInitialRuntimeState(),
      sosRequests: createSimulationSosBatch(),
      hazards: createSimulationHazards(),
    };

    const mockAiClient = {
      models: {
        generateContent: vi.fn().mockResolvedValue({
          text: JSON.stringify({
            overallSeverity: 'CRITICAL',
            confidence: 96,
            plainEnglishReasoning: 'Severe flood hazards detected; prioritizing ICU trauma site.',
            prioritizedSosIds: ['SOS-SIM-901', 'SOS-SIM-902', 'SOS-SIM-903'],
            operationalAdvisory: 'Deploy high-clearance 4x4 & aerial drone assets.',
          }),
        }),
      },
    };

    const step1 = await runWeatherHazardAgent(state, {
      isSimulation: true,
      aiClient: mockAiClient,
    });

    expect(step1.usedFallback).toBe(false);
    expect(step1.model).toBe('gemini-2.5-flash');
    expect(step1.confidence).toBe(96);
    expect(mockAiClient.models.generateContent).toHaveBeenCalledTimes(1);
  });

  it('validates all 5 Mongoose schemas, empty-only seeding, and unreachable MongoDB fallback', async () => {
    const base = createInitialRuntimeState();
    const simSos = createSimulationSosBatch()[0];
    const simHaz = createSimulationHazards()[0];

    await expect(new Depot(base.depots[0]).validate()).resolves.toBeUndefined();
    await expect(new Vehicle(base.vehicles[0]).validate()).resolves.toBeUndefined();
    await expect(new SosRequest(simSos).validate()).resolves.toBeUndefined();
    await expect(new HazardZone(simHaz).validate()).resolves.toBeUndefined();

    const orch = await runFourAgentOrchestration(
      { ...base, sosRequests: [simSos], hazards: [simHaz] },
      { isSimulation: true, skipPersistence: true },
    );
    await expect(new DispatchOrder(orch.newOrders[0]).validate()).resolves.toBeUndefined();
    expect(orch.newOrders[0].status).toBe('PENDING_APPROVAL');
    expect(orch.newOrders[0].deliveryOtp).toMatch(/^\d{4}$/);

    // Empty-only seeding test
    const dCount = vi.spyOn(Depot, 'countDocuments').mockResolvedValueOnce(1);
    const vCount = vi.spyOn(Vehicle, 'countDocuments').mockResolvedValueOnce(0);
    const dInsert = vi.spyOn(Depot, 'insertMany').mockResolvedValueOnce([]);
    await seedBaselineIfEmpty(base);
    expect(dInsert).not.toHaveBeenCalled();
    dCount.mockRestore();
    vCount.mockRestore();
    dInsert.mockRestore();

    delete process.env.MONGODB_URI;
    const fb = await connectAndSeedMongo(base);
    expect(fb.dbConnected).toBe(false);
    expect(fb.hydratedState.depots).toHaveLength(4);
  });

  it('enforces full operational flow: Health, Operator Auth, Citizen SOS, HITL Approval, Restock, Driver GPS, Hazard Reroute, OTP Delivery, and Sandbox Isolation', async () => {
    // 1. Health endpoint exact schema
    const health = await request(app).get('/api/health').expect(200);
    expect(health.body).toMatchObject({
      dbConnected: false,
      dbName: 'aegis_relief',
      activeVehicles: 5,
      openSosCount: 0,
      status: 'ok',
    });

    // 2. Reject unauthenticated operator calls with 401
    await request(app).post('/api/orchestrate').send({ isSimulation: false }).expect(401);

    // 3. Operator authentication via PIN
    const authRes = await request(app)
      .post('/api/auth/operator')
      .send({ pin: '2026' })
      .expect(200);
    const token = authRes.body.token;
    expect(token).toBeTruthy();

    // 4. Public Citizen SOS submission & tracking lookup
    const sosRes = await request(app)
      .post('/api/sos')
      .send({
        reporterName: 'Maria Alvarez',
        reporterPhone: '+1-813-555-0142',
        locationName: 'Clearwater Community Shelter',
        lat: 27.965,
        lng: -82.785,
        disasterType: 'FLOOD',
        affectedPeople: 120,
        urgency: 'CRITICAL',
        requestedSupplies: {
          medicalKits: 20,
          waterLiters: 500,
          foodRations: 200,
          bloodUnits: 5,
          solarGenerators: 1,
          tarpaulins: 20,
        },
      })
      .expect(201);
    const prodSosId = sosRes.body.sosRequest.sosId;
    expect(prodSosId).toMatch(/^SOS-\d{6}$/);

    const trackRes = await request(app).get(`/api/sos/${prodSosId}`).expect(200);
    expect(trackRes.body.sosRequest.status).toBe('OPEN');

    // 5. Run 4-agent production recommendation (PENDING_APPROVAL)
    const orchRes = await request(app)
      .post('/api/orchestrate')
      .set('x-operator-token', token)
      .send({ isSimulation: false, autoApprove: false })
      .expect(200);
    const prodOrder = orchRes.body.newOrders[0];
    expect(prodOrder.status).toBe('PENDING_APPROVAL');
    expect(prodOrder.isSimulation).toBe(false);

    // 6. Human-in-the-Loop approval with modified cargo
    const approveRes = await request(app)
      .post(`/api/orders/${prodOrder.orderId}/approve`)
      .set('x-operator-token', token)
      .send({
        humanApprovedBy: 'Commander Sarah Chen',
        allocatedCargo: { ...prodOrder.allocatedCargo, medicalKits: 15 },
      })
      .expect(200);
    expect(approveRes.body.order.status).toBe('IN_TRANSIT');
    expect(approveRes.body.order.humanApprovedBy).toBe('Commander Sarah Chen');
    expect(approveRes.body.order.allocatedCargo.medicalKits).toBe(15);

    // 7. Depot restock
    const restockRes = await request(app)
      .post(`/api/depots/${prodOrder.depotId}/restock`)
      .set('x-operator-token', token)
      .send({ additions: { medicalKits: 50 } })
      .expect(200);
    expect(restockRes.body.depot.inventory.medicalKits).toBeGreaterThan(50);

    // 8. Field Driver telemetry ping & hazard report triggering reroute
    const pingRes = await request(app)
      .post(`/api/vehicles/${prodOrder.vehicleId}/telemetry`)
      .send({ lat: 27.99, lng: -82.55, speedKmh: 52, fuelPercent: 78 })
      .expect(200);
    expect(pingRes.body.vehicle.lat).toBe(27.99);

    const midPoint = approveRes.body.order.routeGeometry.waypoints[1] || [27.99, -82.55];
    const hazRes = await request(app)
      .post('/api/hazards')
      .send({
        title: 'Field Washout on Primary Artery',
        type: 'FLOODED_ROAD',
        severity: 'CRITICAL',
        lat: midPoint[0],
        lng: midPoint[1],
        reportedBy: prodOrder.vehicleCallsign,
      })
      .expect(201);
    expect(hazRes.body.reroutedOrders.some((o) => o.orderId === prodOrder.orderId)).toBe(true);

    // 9. Reject wrong OTP, accept valid 4-digit OTP
    await request(app)
      .post(`/api/orders/${prodOrder.orderId}/complete`)
      .send({ deliveryOtp: '0000' })
      .expect(400);

    const completeRes = await request(app)
      .post(`/api/orders/${prodOrder.orderId}/complete`)
      .send({ deliveryOtp: prodOrder.deliveryOtp })
      .expect(200);
    expect(completeRes.body.order.status).toBe('DELIVERED');
    expect(
      completeRes.body.state.sosRequests.find((s) => s.sosId === prodSosId)?.status,
    ).toBe('FULFILLED');

    // 10. Simulation Sandbox & Clear Simulation Data preserves production records
    const simRes = await request(app)
      .post('/api/orchestrate')
      .set('x-operator-token', token)
      .send({ isSimulation: true, autoApprove: true })
      .expect(200);
    expect(simRes.body.newOrders.every((o) => o.isSimulation === true)).toBe(true);

    const clearRes = await request(app)
      .post('/api/simulation/clear')
      .set('x-operator-token', token)
      .expect(200);
    expect(clearRes.body.state.orders.some((o) => o.isSimulation)).toBe(false);
    expect(clearRes.body.state.orders.some((o) => o.orderId === prodOrder.orderId)).toBe(true);
    expect(clearRes.body.state.sosRequests.some((s) => s.sosId === prodSosId)).toBe(true);
  });
});
