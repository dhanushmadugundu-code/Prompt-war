import { saveOrchestrationResultsToDb } from '../db/mongoPersistence.js';
import { runDispatchCoordinatorAgent } from './dispatchCoordinatorAgent.js';
import { runInventoryAllocationAgent } from './inventoryAllocationAgent.js';
import { runSafeRouteAgent } from './safeRouteAgent.js';
import { runWeatherHazardAgent } from './weatherHazardAgent.js';

const SKU_KEYS = [
  'medicalKits',
  'potableWaterLiters',
  'foodRations',
  'traumaBloodUnits',
  'portableGenerators',
];

function applyOrchestrationToState(state, allocationStep, dispatchStep) {
  const updatedDepots = allocationStep.outputPayload.updatedDepots || state.depots;
  const baseVehicles = allocationStep.outputPayload.updatedVehicles || state.vehicles;
  const newOrders = dispatchStep.outputPayload.orders || [];

  const orderByVehicle = new Map(newOrders.map((o) => [o.vehicleId, o]));
  const updatedVehicles = baseVehicles.map((v) => {
    const order = orderByVehicle.get(v.id);
    if (!order) return v;
    return {
      ...v,
      status: order.status,
      assignedOrderId: order.orderId,
      activeWaypoints: order.routeWaypoints,
    };
  });

  // Update fulfilled quantities on shelters
  const fulfilledTotals = new Map();
  for (const order of newOrders) {
    const cur = fulfilledTotals.get(order.shelterId) || {};
    for (const sku of SKU_KEYS) {
      cur[sku] = (cur[sku] || 0) + (order.cargo?.[sku] || 0);
    }
    fulfilledTotals.set(order.shelterId, cur);
  }

  const updatedShelters = state.shelters.map((shelter) => {
    const add = fulfilledTotals.get(shelter.id);
    if (!add) return shelter;
    const nextFulfilled = { ...shelter.fulfilled };
    let fullySupplied = true;
    for (const sku of SKU_KEYS) {
      nextFulfilled[sku] = (nextFulfilled[sku] || 0) + (add[sku] || 0);
      if (nextFulfilled[sku] < (shelter.demand[sku] || 0)) {
        fullySupplied = false;
      }
    }
    return {
      ...shelter,
      fulfilled: nextFulfilled,
      status: fullySupplied ? 'EN_ROUTE_COVERED' : 'PARTIAL_EN_ROUTE',
    };
  });

  return {
    ...state,
    depots: updatedDepots,
    vehicles: updatedVehicles,
    shelters: updatedShelters,
    orders: [...newOrders, ...(state.orders || [])],
  };
}

/**
 * Coordinates the sequential 4-Agent pipeline:
 * Agent 1 (WeatherHazardAgent)
 *   -> Agent 2 (InventoryAllocationAgent)
 *   -> Agent 3 (SafeRouteAgent)
 *   -> Agent 4 (DispatchCoordinatorAgent)
 */
export async function runFourAgentOrchestration(currentState, options = {}) {
  const startedAt = Date.now();

  const step1 = await runWeatherHazardAgent(currentState, options);
  const step2 = await runInventoryAllocationAgent(
    currentState,
    step1.outputPayload,
    options,
  );
  const step3 = await runSafeRouteAgent(
    currentState,
    step2.outputPayload,
    options,
  );
  const step4 = await runDispatchCoordinatorAgent(
    currentState,
    step3.outputPayload,
    options,
  );

  const agentTrace = [step1, step2, step3, step4];
  const nextState = applyOrchestrationToState(currentState, step2, step4);
  nextState.lastTrace = agentTrace;

  let persistedToDb = false;
  if (!options.skipPersistence) {
    persistedToDb = await saveOrchestrationResultsToDb({
      updatedState: nextState,
      newOrders: step4.outputPayload.orders,
      agentTrace,
    });
  }

  return {
    updatedState: nextState,
    newOrders: step4.outputPayload.orders,
    agentTrace,
    persistedToDb,
    totalDurationMs: Math.max(10, Date.now() - startedAt),
    emergencyBroadcastText: step4.outputPayload.emergencyBroadcastText,
  };
}

/**
 * Handles dynamic mid-route road collapse:
 * Blocks the active convoy's current corridor, returns its cargo back to origin depot
 * (or marks the vehicle ready for immediate reroute), and re-runs all 4 agents to
 * produce a REROUTED safe corridor and updated manifest.
 */
export async function runMidRouteCollapseReroute(currentState, collapseEvent, options = {}) {
  const activeOrders = (currentState.orders || []).filter(
    (o) => o.status === 'IN_TRANSIT' || o.status === 'DISPATCHED' || o.status === 'REROUTED',
  );

  const targetOrder = activeOrders[0] || null;
  const updatedHazards = [...(currentState.hazards || []), collapseEvent.hazard];
  const updatedCorridors = [...(currentState.blockedCorridors || []), collapseEvent.corridor];

  if (!targetOrder) {
    // No active order yet — inject hazard and run fresh crisis orchestration
    const stateWithHazard = {
      ...currentState,
      hazards: updatedHazards,
      blockedCorridors: updatedCorridors,
    };
    return runFourAgentOrchestration(stateWithHazard, { ...options, isReroute: true });
  }

  // Reclaim the target order's vehicle & shelter unmet demand so the 4-agent pipeline
  // can autonomously reallocate and compute a fresh bypass corridor around the collapse
  const reclaimedDepots = currentState.depots.map((d) => {
    if (d.id !== targetOrder.depotId) return d;
    const restoredInv = { ...d.inventory };
    for (const sku of SKU_KEYS) {
      restoredInv[sku] = (restoredInv[sku] || 0) + (targetOrder.cargo?.[sku] || 0);
    }
    return { ...d, inventory: restoredInv };
  });

  const reclaimedShelters = currentState.shelters.map((s) => {
    if (s.id !== targetOrder.shelterId) return s;
    const adjustedFulfilled = { ...s.fulfilled };
    for (const sku of SKU_KEYS) {
      adjustedFulfilled[sku] = Math.max(
        0,
        (adjustedFulfilled[sku] || 0) - (targetOrder.cargo?.[sku] || 0),
      );
    }
    return {
      ...s,
      fulfilled: adjustedFulfilled,
      status: s.severity === 'CRITICAL' ? 'SOS_CRITICAL' : 'SOS_HIGH',
    };
  });

  const reclaimedVehicles = currentState.vehicles.map((v) =>
    v.id === targetOrder.vehicleId
      ? { ...v, status: 'AVAILABLE', assignedOrderId: null }
      : v,
  );

  const remainingOrders = (currentState.orders || []).filter(
    (o) => o.orderId !== targetOrder.orderId,
  );

  const preRerouteState = {
    ...currentState,
    weatherTelemetry: {
      ...currentState.weatherTelemetry,
      rainfallMmHr: Math.max(currentState.weatherTelemetry.rainfallMmHr || 94, 112),
      windSpeedKmh: Math.max(currentState.weatherTelemetry.windSpeedKmh || 118, 126),
      maxFloodDepthMeters: Math.max(
        currentState.weatherTelemetry.maxFloodDepthMeters || 1.9,
        2.2,
      ),
      updatedAt: new Date().toISOString(),
    },
    hazards: updatedHazards,
    blockedCorridors: updatedCorridors,
    depots: reclaimedDepots,
    shelters: reclaimedShelters,
    vehicles: reclaimedVehicles,
    orders: remainingOrders,
  };

  return runFourAgentOrchestration(preRerouteState, {
    ...options,
    isReroute: true,
    preservedOrderIdsByVehicle: {
      [targetOrder.vehicleId]: targetOrder.orderId,
    },
  });
}
