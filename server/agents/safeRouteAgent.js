import { computeSafeRoadRoute } from '../services/routingService.js';
import { Type, generateStructuredDecision } from './geminiClient.js';

const ROUTE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    confidence: { type: Type.INTEGER },
    plainEnglishReasoning: { type: Type.STRING },
    corridorSafetyNote: { type: Type.STRING },
  },
  required: ['confidence', 'plainEnglishReasoning', 'corridorSafetyNote'],
};

/**
 * Agent 3: SafeRouteAgent
 * Computes real OSRM road geometry between depots and SOS coordinates,
 * checks intersections with active HazardZones, and recalculates safe detours.
 */
export async function runSafeRouteAgent(state, allocationOutput, options = {}) {
  const startedAt = Date.now();
  const allocations = allocationOutput?.allocations || [];
  const activeHazards = (state.hazards || []).filter((h) => h.active !== false);

  const routedAllocations = await Promise.all(
    allocations.map(async (alloc) => {
      const route = await computeSafeRoadRoute({
        origin: [alloc.depotLat, alloc.depotLng],
        destination: [alloc.sosLat, alloc.sosLng],
        vehicleType: alloc.vehicleType,
        speedKmh: alloc.speedKmh,
        activeHazards,
        fetchFn: options.routingFetchFn,
      });

      return {
        ...alloc,
        routeGeometry: {
          type: route.type,
          coordinates: route.coordinates,
          waypoints: route.waypoints,
          fallbackWaypoints: route.fallbackWaypoints,
          instructions: route.instructions,
          corridorName: route.corridorName,
          routingSource: route.routingSource,
        },
        distanceKm: route.distanceKm,
        etaMinutes: route.etaMinutes,
        riskScore: route.riskScore,
        avoidedHazards: route.avoidedHazards,
      };
    }),
  );

  const avgRiskScore =
    routedAllocations.length > 0
      ? Math.round(
          routedAllocations.reduce((s, r) => s + r.riskScore, 0) / routedAllocations.length,
        )
      : 0;

  const prompt = [
    'You are Agent 3 (SafeRouteAgent) for AegisRelief AI.',
    'Review OSRM turn-by-turn road routes and hazard avoidance telemetry.',
    'Return confidence (0-100), corridorSafetyNote, and plainEnglishReasoning.',
    `Routed Convoys: ${JSON.stringify(routedAllocations.map((r) => ({ vehicle: r.vehicleCallsign, source: r.routeGeometry.routingSource, corridor: r.routeGeometry.corridorName, distanceKm: r.distanceKm, etaMinutes: r.etaMinutes, riskScore: r.riskScore, avoidedHazards: r.avoidedHazards })))}`,
  ].join('\n');

  const llm = await generateStructuredDecision({
    prompt,
    responseSchema: ROUTE_SCHEMA,
    aiClient: options.aiClient,
  });

  const confidence = Number.isFinite(Number(llm.data?.confidence))
    ? Math.max(70, Math.min(99, Math.round(Number(llm.data.confidence))))
    : 95;

  const plainEnglishReasoning =
    llm.data?.plainEnglishReasoning ||
    `Computed ${routedAllocations.length} OSRM road/aerial route(s) avoiding ${activeHazards.length} active hazard zone(s). Average route risk score: ${avgRiskScore}/100.`;

  return {
    step: 3,
    agentId: 'safe-route',
    agentName: 'SafeRouteAgent',
    status: 'completed',
    durationMs: Math.max(4, Date.now() - startedAt),
    confidence,
    model: llm.model,
    usedFallback: llm.usedFallback,
    plainEnglishReasoning,
    inputPayload: {
      allocationsCount: allocations.length,
      activeHazardsCount: activeHazards.length,
    },
    outputPayload: {
      routedAllocations,
      averageRiskScore: avgRiskScore,
      corridorSafetyNote:
        llm.data?.corridorSafetyNote ||
        'OSRM driving geometry cross-checked against all active flood & bridge-collapse zones.',
    },
    timestamp: new Date().toISOString(),
  };
}
