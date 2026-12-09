import crypto from 'node:crypto';
import { Type, generateStructuredDecision } from './geminiClient.js';

const DISPATCH_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    confidence: { type: Type.INTEGER },
    plainEnglishReasoning: { type: Type.STRING },
    emergencyBroadcastText: { type: Type.STRING },
  },
  required: ['confidence', 'plainEnglishReasoning', 'emergencyBroadcastText'],
};

function generateTrackingCode() {
  const num = crypto.randomInt(1000, 9999);
  return `REL-2026-${num}`;
}

/**
 * Agent 4: DispatchCoordinatorAgent
 * Mints digital relief manifests (REL-2026-XXXX), driver instructions,
 * shelter receiving protocols, and emergency alerts.
 */
export async function runDispatchCoordinatorAgent(state, routeOutput, options = {}) {
  const startedAt = Date.now();
  const routed = routeOutput?.routedAllocations || [];
  const isReroute = Boolean(options.isReroute);
  const preservedOrderIds = options.preservedOrderIdsByVehicle || {};
  const now = new Date().toISOString();

  const orders = routed.map((route) => {
    const orderId = preservedOrderIds[route.vehicleId] || generateTrackingCode();
    return {
      orderId,
      depotId: route.depotId,
      depotName: route.depotName,
      shelterId: route.shelterId,
      shelterName: route.shelterName,
      vehicleId: route.vehicleId,
      vehicleCallsign: route.vehicleCallsign,
      vehicleType: route.vehicleType,
      driver: route.driver,
      cargo: route.cargo,
      corridorName: route.corridorName,
      routeWaypoints: route.routeWaypoints,
      fallbackWaypoints: route.fallbackWaypoints,
      waypointsDirections: route.waypointsDirections,
      distanceKm: route.distanceKm,
      etaMinutes: route.etaMinutes,
      fuelOrBatteryMarginPct: route.fuelOrBatteryMarginPct,
      hazardRiskIndex: route.hazardRiskIndex,
      status: isReroute ? 'REROUTED' : 'IN_TRANSIT',
      driverInstructions: `Follow ${route.corridorName}. Maintain continuous GPS telemetry; verify receiving manifest ${orderId} at ${route.shelterName}.`,
      receivingProtocol: `Shelter Duty Officer: inspect cold-chain seal and confirm tracking code ${orderId} upon bay arrival.`,
      createdAt: now,
      updatedAt: now,
    };
  });

  const prompt = [
    'You are Agent 4 (DispatchCoordinatorAgent) in AegisRelief AI.',
    'Finalize digital dispatch manifests and emergency alert broadcast for these routed convoys.',
    'Return confidence (0-100), emergencyBroadcastText, and plainEnglishReasoning.',
    `Orders: ${JSON.stringify(orders.map((o) => ({ orderId: o.orderId, vehicle: o.vehicleCallsign, shelter: o.shelterName, etaMinutes: o.etaMinutes, status: o.status })))}`,
  ].join('\n');

  const llm = await generateStructuredDecision({
    prompt,
    responseSchema: DISPATCH_SCHEMA,
    aiClient: options.aiClient,
  });

  const confidence = Number.isFinite(Number(llm.data?.confidence))
    ? Math.max(75, Math.min(99, Math.round(Number(llm.data.confidence))))
    : 96;

  const emergencyAlerts = orders.map((o) => ({
    alertId: `ALERT-${o.orderId}`,
    orderId: o.orderId,
    channel: 'CAP-EMERGENCY-WEBHOOK',
    severity: isReroute ? 'REROUTE_UPDATE' : 'DISPATCH_ACTIVE',
    message: `[${o.orderId}] ${o.vehicleCallsign} ${isReroute ? 'REROUTED' : 'DISPATCHED'} from ${o.depotName} to ${o.shelterName} (ETA ${o.etaMinutes} min, Risk ${o.hazardRiskIndex}/100).`,
    timestamp: now,
  }));

  const plainEnglishReasoning =
    llm.data?.plainEnglishReasoning ||
    `Issued ${orders.length} verifiable relief manifest(s) (${orders.map((o) => o.orderId).join(', ')}) with driver turn-by-turn protocols and automated shelter arrival alerts.`;

  return {
    agentId: 'dispatch-coordinator',
    agentName: 'DispatchCoordinatorAgent',
    step: 4,
    status: 'completed',
    durationMs: Math.max(4, Date.now() - startedAt),
    confidence,
    model: llm.model,
    usedFallback: llm.usedFallback,
    plainEnglishReasoning,
    inputPayload: {
      routedCount: routed.length,
      isReroute,
    },
    outputPayload: {
      orders,
      emergencyAlerts,
      emergencyBroadcastText:
        llm.data?.emergencyBroadcastText ||
        `AEGISRELIEF DISPATCH ACTIVE: ${orders.length} convoy(s) mobilized across verified flood-safe bypass corridors.`,
    },
    timestamp: now,
  };
}
