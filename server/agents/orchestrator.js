import {
  clearSimulationRecordsFromDb,
  persistFullOperationalState,
} from '../db/mongoPersistence.js';
import { SUPPLY_KEYS } from '../models/DisasterModels.js';
import { computeSafeRoadRoute, evaluateHazardIntersections } from '../services/routingService.js';
import { runDispatchCoordinatorAgent } from './dispatchCoordinatorAgent.js';
import { runInventoryAllocationAgent } from './inventoryAllocationAgent.js';
import { runSafeRouteAgent } from './safeRouteAgent.js';
import { runWeatherHazardAgent } from './weatherHazardAgent.js';

/**
 * Commits depot stock deductions, vehicle assignment, and SOS fulfillment
 * when an order is approved by an operator (or auto-approved in simulation mode).
 */
export function commitDispatchedOrdersToState(state, approvedOrders = []) {
  if (approvedOrders.length === 0) return state;

  const nextDepots = state.depots.map((d) => ({ ...d, inventory: { ...d.inventory } }));
  const depotMap = new Map(nextDepots.map((d) => [d.depotId, d]));

  const nextVehicles = state.vehicles.map((v) => ({ ...v }));
  const vehicleMap = new Map(nextVehicles.map((v) => [v.vehicleId, v]));

  const nextSos = state.sosRequests.map((s) => ({
    ...s,
    fulfilledSupplies: { ...(s.fulfilledSupplies || {}) },
  }));
  const sosMap = new Map(nextSos.map((s) => [s.sosId, s]));

  for (const order of approvedOrders) {
    const depot = depotMap.get(order.depotId);
    if (depot) {
      for (const key of SUPPLY_KEYS) {
        const amt = Number(order.allocatedCargo?.[key]) || 0;
        depot.inventory[key] = Math.max(0, (depot.inventory[key] || 0) - amt);
      }
      depot.updatedAt = new Date().toISOString();
    }

    const vehicle = vehicleMap.get(order.vehicleId);
    if (vehicle) {
      vehicle.status = 'EN_ROUTE';
      vehicle.activeOrderId = order.orderId;
      vehicle.lastPingAt = new Date().toISOString();
    }

    const sos = sosMap.get(order.sosId);
    if (sos) {
      for (const key of SUPPLY_KEYS) {
        sos.fulfilledSupplies[key] =
          (sos.fulfilledSupplies[key] || 0) + (Number(order.allocatedCargo?.[key]) || 0);
      }
      sos.status = 'IN_TRANSIT';
    }
  }

  return {
    ...state,
    depots: nextDepots,
    vehicles: nextVehicles,
    sosRequests: nextSos,
  };
}

/**
 * Coordinates the sequential 4-Agent pipeline:
 * WeatherHazardAgent (Open-Meteo)
 *   -> InventoryAllocationAgent
 *   -> SafeRouteAgent (OSRM + HazardZones)
 *   -> DispatchCoordinatorAgent (HITL PENDING_APPROVAL or auto-approved sandbox)
 */
export async function runFourAgentOrchestration(currentState, options = {}) {
  const startedAt = Date.now();
  const autoApprove = Boolean(options.autoApprove);

  const step1 = await runWeatherHazardAgent(currentState, options);
  const step2 = await runInventoryAllocationAgent(currentState, step1.outputPayload, options);
  const step3 = await runSafeRouteAgent(currentState, step2.outputPayload, options);
  const step4 = await runDispatchCoordinatorAgent(
    currentState,
    step3.outputPayload,
    [step1, step2, step3],
    options,
  );

  const agentTrace = [step1, step2, step3, step4];
  const newOrders = step4.outputPayload.orders || [];

  let nextState = {
    ...currentState,
    weatherTelemetry: step1.outputPayload.liveWeather || currentState.weatherTelemetry,
    orders: [...newOrders, ...(currentState.orders || [])],
    lastTrace: agentTrace,
  };

  if (autoApprove) {
    nextState = commitDispatchedOrdersToState(nextState, newOrders);
  } else if (newOrders.length > 0) {
    // Mark SOS as ASSIGNED (pending operator sign-off)
    const assignedSosIds = new Set(newOrders.map((o) => o.sosId));
    nextState = {
      ...nextState,
      sosRequests: nextState.sosRequests.map((s) =>
        assignedSosIds.has(s.sosId) && s.status === 'OPEN'
          ? { ...s, status: 'ASSIGNED' }
          : s,
      ),
    };
  }

  let persistedToDb = false;
  if (!options.skipPersistence) {
    persistedToDb = await persistFullOperationalState(nextState);
  }

  return {
    updatedState: nextState,
    newOrders,
    agentTrace,
    persistedToDb,
    totalDurationMs: Math.max(10, Date.now() - startedAt),
    emergencyBroadcastText: step4.outputPayload.emergencyBroadcastText,
  };
}

/**
 * Recalculates an active order's OSRM road route around newly reported active HazardZones.
 */
export async function recalculateOrderSafeRoute(currentState, orderId, options = {}) {
  const targetOrder = (currentState.orders || []).find((o) => o.orderId === orderId);
  if (!targetOrder) {
    return null;
  }

  const depot = (currentState.depots || []).find((d) => d.depotId === targetOrder.depotId);
  const sos = (currentState.sosRequests || []).find((s) => s.sosId === targetOrder.sosId);
  const vehicle = (currentState.vehicles || []).find((v) => v.vehicleId === targetOrder.vehicleId);
  if (!depot || !sos) return null;

  const origin =
    vehicle && vehicle.status === 'EN_ROUTE'
      ? [vehicle.lat, vehicle.lng]
      : [depot.lat, depot.lng];
  const activeHazards = (currentState.hazards || []).filter((h) => h.active !== false);

  const newRoute = await computeSafeRoadRoute({
    origin,
    destination: [sos.lat, sos.lng],
    vehicleType: vehicle?.vehicleType || targetOrder.vehicleType,
    speedKmh: vehicle?.speedKmh || 52,
    activeHazards,
    fetchFn: options.routingFetchFn,
  });

  const updatedOrder = {
    ...targetOrder,
    routeGeometry: {
      type: newRoute.type,
      coordinates: newRoute.coordinates,
      waypoints: newRoute.waypoints,
      fallbackWaypoints: newRoute.fallbackWaypoints,
      instructions: newRoute.instructions,
      corridorName: newRoute.corridorName,
      routingSource: newRoute.routingSource,
    },
    distanceKm: newRoute.distanceKm,
    etaMinutes: newRoute.etaMinutes,
    riskScore: newRoute.riskScore,
    status: 'REROUTED',
    timelineLogs: [
      ...(targetOrder.timelineLogs || []),
      {
        event: 'MID_ROUTE_HAZARD_REROUTE',
        actor: options.actor || 'SafeRouteAgent (OSRM)',
        detail: `Recalculated bypass via ${newRoute.corridorName} (${newRoute.distanceKm} km, ETA ${newRoute.etaMinutes} min).`,
        timestamp: new Date(),
      },
    ],
  };

  const nextState = {
    ...currentState,
    orders: currentState.orders.map((o) => (o.orderId === orderId ? updatedOrder : o)),
  };

  if (!options.skipPersistence) {
    await persistFullOperationalState(nextState);
  }

  return {
    updatedOrder,
    updatedState: nextState,
  };
}

/**
 * Checks all active EN_ROUTE / DISPATCHED orders against a newly reported hazard
 * and automatically recalculates affected OSRM corridors.
 */
export async function handleNewHazardImpact(currentState, hazard, options = {}) {
  let state = {
    ...currentState,
    hazards: [hazard, ...(currentState.hazards || [])],
  };

  const affectedOrderIds = [];
  for (const order of state.orders || []) {
    if (order.status === 'DELIVERED') continue;
    const waypoints = order.routeGeometry?.waypoints || [];
    const hits = evaluateHazardIntersections(waypoints, [hazard]);
    if (hits.length > 0) {
      affectedOrderIds.push(order.orderId);
    }
  }

  const reroutedOrders = [];
  for (const orderId of affectedOrderIds) {
    const res = await recalculateOrderSafeRoute(state, orderId, {
      ...options,
      actor: `Hazard Alert (${hazard.title})`,
    });
    if (res) {
      state = res.updatedState;
      reroutedOrders.push(res.updatedOrder);
    }
  }

  if (!options.skipPersistence) {
    await persistFullOperationalState(state);
  }

  return {
    updatedState: state,
    reroutedOrders,
  };
}

/**
 * Removes all records tagged isSimulation: true without touching production records.
 */
export async function clearSimulationSandbox(currentState, options = {}) {
  const simOrderIds = new Set(
    (currentState.orders || []).filter((o) => o.isSimulation).map((o) => o.orderId),
  );

  const freedVehicles = [];
  const nextVehicles = (currentState.vehicles || []).map((v) => {
    if (v.activeOrderId && simOrderIds.has(v.activeOrderId)) {
      const home = (currentState.depots || []).find((d) => d.depotId === v.homeDepotId);
      const freed = {
        ...v,
        status: 'AVAILABLE',
        activeOrderId: null,
        lat: home ? home.lat : v.lat,
        lng: home ? home.lng : v.lng,
        lastPingAt: new Date().toISOString(),
      };
      freedVehicles.push(freed);
      return freed;
    }
    return v;
  });

  const nextState = {
    ...currentState,
    sosRequests: (currentState.sosRequests || []).filter((s) => !s.isSimulation),
    hazards: (currentState.hazards || []).filter((h) => !h.isSimulation),
    orders: (currentState.orders || []).filter((o) => !o.isSimulation),
    vehicles: nextVehicles,
    lastTrace: [],
  };

  if (!options.skipPersistence) {
    await clearSimulationRecordsFromDb(freedVehicles);
  }

  return nextState;
}
