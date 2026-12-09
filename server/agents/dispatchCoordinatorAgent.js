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

function generateOrderId() {
  return `REL-2026-${crypto.randomInt(1000, 9999)}`;
}

function generateDeliveryOtp() {
  return String(crypto.randomInt(1000, 9999));
}

/**
 * Agent 4: DispatchCoordinatorAgent
 * Generates DispatchOrder records with 4-digit delivery OTPs, timeline audit logs,
 * and Human-in-the-Loop approval readiness (PENDING_APPROVAL by default, or DISPATCHED if autoApproved).
 */
export async function runDispatchCoordinatorAgent(
  _state,
  routeOutput,
  priorSteps = [],
  options = {},
) {
  const startedAt = Date.now();
  const routed = routeOutput?.routedAllocations || [];
  const autoApprove = Boolean(options.autoApprove);
  const isSimulation = Boolean(options.isSimulation);
  const isReroute = Boolean(options.isReroute);
  const preservedOrderIds = options.preservedOrderIdsByVehicle || {};
  const now = new Date();
  const nowIso = now.toISOString();

  const initialStatus = isReroute
    ? 'REROUTED'
    : autoApprove
      ? 'IN_TRANSIT'
      : 'PENDING_APPROVAL';

  const partialTrace = priorSteps.map((s) => ({
    step: s.step,
    agentId: s.agentId,
    agentName: s.agentName,
    confidence: s.confidence,
    model: s.model,
    durationMs: s.durationMs,
    plainEnglishReasoning: s.plainEnglishReasoning,
  }));

  const orders = routed.map((route) => {
    const orderId = preservedOrderIds[route.vehicleId] || generateOrderId();
    const deliveryOtp = generateDeliveryOtp();
    return {
      orderId,
      sosId: route.sosId,
      depotId: route.depotId,
      depotName: route.depotName,
      locationName: route.locationName,
      vehicleId: route.vehicleId,
      vehicleCallsign: route.vehicleCallsign,
      vehicleType: route.vehicleType,
      driverName: route.driverName,
      allocatedCargo: route.allocatedCargo,
      routeGeometry: route.routeGeometry,
      distanceKm: route.distanceKm,
      etaMinutes: route.etaMinutes,
      riskScore: route.riskScore,
      agentReasoningTrace: partialTrace,
      humanApprovedBy: autoApprove ? 'AUTO-SANDBOX-ENGINE' : null,
      deliveryOtp,
      status: initialStatus,
      timelineLogs: [
        {
          event: isReroute ? 'REROUTED_BY_AI' : 'AI_RECOMMENDATION_GENERATED',
          actor: 'DispatchCoordinatorAgent',
          detail: `${route.vehicleCallsign} via ${route.routeGeometry.corridorName} (${route.distanceKm} km, ETA ${route.etaMinutes} min).`,
          timestamp: now,
        },
        ...(autoApprove
          ? [
              {
                event: 'SANDBOX_AUTO_DISPATCHED',
                actor: 'AUTO-SANDBOX-ENGINE',
                detail: `Convoy dispatched immediately in Simulation Sandbox (OTP ${deliveryOtp}).`,
                timestamp: now,
              },
            ]
          : []),
      ],
      isSimulation,
      createdAt: nowIso,
    };
  });

  const prompt = [
    'You are Agent 4 (DispatchCoordinatorAgent) for AegisRelief AI.',
    'Review generated dispatch orders, 4-digit OTP protocols, and operator approval status.',
    'Return confidence (0-100), emergencyBroadcastText, and plainEnglishReasoning.',
    `Orders: ${JSON.stringify(orders.map((o) => ({ orderId: o.orderId, sosId: o.sosId, vehicle: o.vehicleCallsign, status: o.status, etaMinutes: o.etaMinutes })))}`,
  ].join('\n');

  const llm = await generateStructuredDecision({
    prompt,
    responseSchema: DISPATCH_SCHEMA,
    aiClient: options.aiClient,
  });

  const confidence = Number.isFinite(Number(llm.data?.confidence))
    ? Math.max(75, Math.min(99, Math.round(Number(llm.data.confidence))))
    : 96;

  const plainEnglishReasoning =
    llm.data?.plainEnglishReasoning ||
    (orders.length > 0
      ? `Prepared ${orders.length} dispatch manifest(s) (${orders.map((o) => o.orderId).join(', ')}) with 4-digit field delivery OTPs. Status: ${initialStatus}.`
      : 'No new dispatch orders generated.');

  const step4 = {
    step: 4,
    agentId: 'dispatch-coordinator',
    agentName: 'DispatchCoordinatorAgent',
    status: 'completed',
    durationMs: Math.max(4, Date.now() - startedAt),
    confidence,
    model: llm.model,
    usedFallback: llm.usedFallback,
    plainEnglishReasoning,
    inputPayload: {
      routedCount: routed.length,
      autoApprove,
      isSimulation,
    },
    outputPayload: {
      orders: orders.map((o) => ({
        ...o,
        agentReasoningTrace: [
          ...partialTrace,
          {
            step: 4,
            agentId: 'dispatch-coordinator',
            agentName: 'DispatchCoordinatorAgent',
            confidence,
            model: llm.model,
            plainEnglishReasoning,
          },
        ],
      })),
      emergencyBroadcastText:
        llm.data?.emergencyBroadcastText ||
        (autoApprove
          ? `SANDBOX ACTIVE: ${orders.length} relief convoy(s) mobilized across verified OSRM routes.`
          : `ACTION REQUIRED: ${orders.length} AI dispatch recommendation(s) awaiting operator approval.`),
    },
    timestamp: nowIso,
  };

  return step4;
}
