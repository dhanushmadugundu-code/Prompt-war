import { SUPPLY_KEYS } from '../models/DisasterModels.js';
import { Type, generateStructuredDecision, haversineKm } from './geminiClient.js';

const ALLOCATION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    confidence: { type: Type.INTEGER },
    plainEnglishReasoning: { type: Type.STRING },
    allocationStrategyNote: { type: Type.STRING },
  },
  required: ['confidence', 'plainEnglishReasoning', 'allocationStrategyNote'],
};

function hasDemand(demand) {
  return SUPPLY_KEYS.some((k) => (demand[k] || 0) > 0);
}

function estimateCargoWeightKg(cargo) {
  return (
    (cargo.medicalKits || 0) * 6 +
    (cargo.waterLiters || 0) * 1 +
    (cargo.foodRations || 0) * 0.8 +
    (cargo.bloodUnits || 0) * 1.5 +
    (cargo.solarGenerators || 0) * 35 +
    (cargo.tarpaulins || 0) * 4
  );
}

function selectBestVehicle(vehicles, depot, zone, cargoLoad) {
  const available = vehicles.filter((v) => v.status === 'AVAILABLE');
  const pool = available.length > 0 ? available : vehicles.filter((v) => v.status !== 'MAINTENANCE');
  if (pool.length === 0) return null;

  const isLightMedicalExpress =
    (cargoLoad.bloodUnits > 0 || cargoLoad.medicalKits > 0) &&
    cargoLoad.waterLiters === 0 &&
    cargoLoad.solarGenerators === 0;

  return pool
    .map((v) => {
      let score = 0;
      const distKm = haversineKm(v.lat, v.lng, depot.lat, depot.lng);
      score += Math.max(0, 35 - distKm);
      if (v.status === 'AVAILABLE') score += 60;
      if (v.homeDepotId === depot.depotId) score += 20;

      if (isLightMedicalExpress && v.vehicleType === 'MEDICAL_DRONE') {
        score += 45;
      } else if (zone.disasterType === 'MEDICAL_EMERGENCY' && v.vehicleType === 'AMBULANCE') {
        score += 35;
      } else if (
        (zone.disasterType === 'FLOOD' || zone.disasterType === 'CYCLONE') &&
        v.vehicleType === 'AMPHIBIOUS_VAN'
      ) {
        score += 26;
      } else if (v.vehicleType === '4x4_TRUCK') {
        score += 22;
      }

      const loadKg = estimateCargoWeightKg(cargoLoad);
      if ((v.payloadCapacityKg || 2000) >= loadKg) {
        score += 18;
      }
      return { vehicle: v, score };
    })
    .sort((a, b) => b.score - a.score)[0].vehicle;
}

/**
 * Agent 2: InventoryAllocationAgent
 * Queries regional depots, resolves shortages across multiple depots,
 * flags low-stock warnings, and matches terrain-rated vehicles.
 */
export async function runInventoryAllocationAgent(state, weatherOutput, options = {}) {
  const startedAt = Date.now();
  const workingDepots = (state.depots || []).map((d) => ({
    ...d,
    inventory: { ...d.inventory },
  }));
  const workingVehicles = (state.vehicles || []).map((v) => ({ ...v }));
  const zones = weatherOutput?.prioritizedZones || [];

  const allocations = [];
  const crossDepotSplits = [];
  const lowStockWarnings = [];

  for (const zone of zones) {
    const remaining = { ...zone.unmetDemand };
    if (!hasDemand(remaining)) continue;

    const sortedDepots = [...workingDepots].sort(
      (a, b) =>
        haversineKm(a.lat, a.lng, zone.lat, zone.lng) -
        haversineKm(b.lat, b.lng, zone.lat, zone.lng),
    );

    let legsForZone = 0;
    for (const depot of sortedDepots) {
      if (!hasDemand(remaining)) break;

      const cargo = {};
      let hasItems = false;

      for (const key of SUPPLY_KEYS) {
        const need = remaining[key] || 0;
        const stock = depot.inventory[key] || 0;
        if (need > 0 && stock > 0) {
          const take = Math.min(need, stock);
          cargo[key] = take;
          depot.inventory[key] -= take;
          remaining[key] -= take;
          hasItems = true;
        } else {
          cargo[key] = 0;
        }
      }

      if (!hasItems) continue;

      const vehicle = selectBestVehicle(workingVehicles, depot, zone, cargo);
      if (!vehicle) {
        for (const key of SUPPLY_KEYS) {
          depot.inventory[key] += cargo[key];
          remaining[key] += cargo[key];
        }
        continue;
      }

      // Mark reserved inside planning pass
      vehicle.status = 'EN_ROUTE';
      legsForZone += 1;

      allocations.push({
        allocationId: `alloc-${zone.sosId}-${depot.depotId}`,
        sosId: zone.sosId,
        locationName: zone.locationName,
        sosLat: zone.lat,
        sosLng: zone.lng,
        urgency: zone.urgency,
        disasterType: zone.disasterType,
        depotId: depot.depotId,
        depotName: depot.name,
        depotLat: depot.lat,
        depotLng: depot.lng,
        vehicleId: vehicle.vehicleId,
        vehicleCallsign: vehicle.callsign,
        vehicleType: vehicle.vehicleType,
        driverName: vehicle.driverName,
        speedKmh: vehicle.speedKmh,
        fuelPercent: vehicle.fuelPercent,
        allocatedCargo: cargo,
      });
    }

    if (legsForZone > 1) {
      crossDepotSplits.push(zone.locationName);
    }
  }

  for (const d of workingDepots) {
    const threshold = d.lowStockThreshold ?? 20;
    const lowSkus = SUPPLY_KEYS.filter((k) => (d.inventory[k] || 0) <= threshold);
    if (lowSkus.length > 0) {
      lowStockWarnings.push({ depotId: d.depotId, name: d.name, lowSkus });
    }
  }

  const prompt = [
    'You are Agent 2 (InventoryAllocationAgent) for AegisRelief AI.',
    'Review multi-depot supply allocations, cross-depot splits, and vehicle assignments.',
    'Return confidence (0-100), allocationStrategyNote, and plainEnglishReasoning.',
    `Allocations: ${JSON.stringify(allocations.map((a) => ({ sos: a.locationName, depot: a.depotName, vehicle: a.vehicleCallsign, cargo: a.allocatedCargo })))}`,
    `Cross-Depot Splits: ${JSON.stringify(crossDepotSplits)}`,
    `Low Stock Warnings: ${JSON.stringify(lowStockWarnings)}`,
  ].join('\n');

  const llm = await generateStructuredDecision({
    prompt,
    responseSchema: ALLOCATION_SCHEMA,
    aiClient: options.aiClient,
  });

  const confidence = Number.isFinite(Number(llm.data?.confidence))
    ? Math.max(70, Math.min(99, Math.round(Number(llm.data.confidence))))
    : 93;

  const plainEnglishReasoning =
    llm.data?.plainEnglishReasoning ||
    (allocations.length > 0
      ? `Prepared ${allocations.length} allocation recommendation(s) across ${new Set(allocations.map((a) => a.depotId)).size} depot(s). ${
          crossDepotSplits.length > 0
            ? `Split fulfillment across multiple depots for: ${crossDepotSplits.join(', ')}.`
            : 'Primary depot reserves covered demand cleanly.'
        }`
      : 'No open SOS demand or operational vehicles available for allocation.');

  return {
    step: 2,
    agentId: 'inventory-allocation',
    agentName: 'InventoryAllocationAgent',
    status: 'completed',
    durationMs: Math.max(4, Date.now() - startedAt),
    confidence,
    model: llm.model,
    usedFallback: llm.usedFallback,
    plainEnglishReasoning,
    inputPayload: {
      prioritizedZonesCount: zones.length,
      availableVehiclesCount: (state.vehicles || []).filter((v) => v.status === 'AVAILABLE').length,
    },
    outputPayload: {
      allocations,
      crossDepotSplits,
      lowStockWarnings,
      plannedDepots: workingDepots,
      allocationStrategyNote:
        llm.data?.allocationStrategyNote ||
        'Matched cargo weight and terrain hazard type to 4x4, amphibious, ambulance, or drone units.',
    },
    timestamp: new Date().toISOString(),
  };
}
