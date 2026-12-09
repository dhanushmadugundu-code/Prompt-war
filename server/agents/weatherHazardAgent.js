import { Type, generateStructuredDecision } from './geminiClient.js';

const WEATHER_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    overallSeverity: { type: Type.STRING },
    confidence: { type: Type.INTEGER },
    plainEnglishReasoning: { type: Type.STRING },
    prioritizedZoneIds: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    fleetAdvisory: { type: Type.STRING },
  },
  required: [
    'overallSeverity',
    'confidence',
    'plainEnglishReasoning',
    'prioritizedZoneIds',
    'fleetAdvisory',
  ],
};

function computeSeverityFromTelemetry(weather) {
  const rain = Number(weather?.rainfallMmHr) || 0;
  const wind = Number(weather?.windSpeedKmh) || 0;
  const flood = Number(weather?.maxFloodDepthMeters) || 0;

  if (flood >= 1.5 || wind >= 110 || rain >= 85) return 'CRITICAL';
  if (flood >= 0.75 || wind >= 75 || rain >= 50) return 'HIGH';
  return 'MODERATE';
}

function rankSheltersByUrgency(shelters) {
  const weight = { CRITICAL: 3, HIGH: 2, MODERATE: 1 };
  return [...shelters]
    .filter((s) => s.status !== 'SUPPLIED')
    .sort((a, b) => {
      const sevDiff = (weight[b.severity] || 1) - (weight[a.severity] || 1);
      if (sevDiff !== 0) return sevDiff;
      return (b.evacuees || 0) - (a.evacuees || 0);
    });
}

/**
 * Agent 1: WeatherHazardAgent
 * Evaluates meteorological telemetry, flood/storm polygons, blocked road segments,
 * and prioritizes emergency SOS zones for downstream supply allocation.
 */
export async function runWeatherHazardAgent(state, options = {}) {
  const startedAt = Date.now();
  const weather = state.weatherTelemetry || {};
  const hazards = state.hazards || [];
  const blockedCorridors = state.blockedCorridors || [];
  const shelters = state.shelters || [];
  const vehicles = state.vehicles || [];

  const deterministicSeverity = computeSeverityFromTelemetry(weather);
  const rankedShelters = rankSheltersByUrgency(shelters);

  const prompt = [
    'You are Agent 1 (WeatherHazardAgent) in AegisRelief AI.',
    'Analyze the live cyclone/flood telemetry, hazard zones, blocked roads, and SOS shelters.',
    'Return overallSeverity (CRITICAL, HIGH, or MODERATE), confidence (0-100), prioritizedZoneIds ordered by life-safety urgency, fleetAdvisory, and a concise plainEnglishReasoning summary.',
    '',
    `Telemetry: ${JSON.stringify(weather)}`,
    `Active Hazards: ${JSON.stringify(hazards.map((h) => ({ id: h.id, name: h.name, severity: h.severity, floodDepthMeters: h.floodDepthMeters })))}`,
    `Blocked Corridors: ${JSON.stringify(blockedCorridors.map((c) => ({ id: c.id, name: c.name, reason: c.reason })))}`,
    `SOS Shelters: ${JSON.stringify(rankedShelters.map((s) => ({ id: s.id, name: s.name, severity: s.severity, evacuees: s.evacuees, demand: s.demand })))}`,
    `Fleet Count: ${vehicles.length} vehicles (${vehicles.filter((v) => v.status === 'AVAILABLE').length} available)`,
  ].join('\n');

  const llm = await generateStructuredDecision({
    prompt,
    responseSchema: WEATHER_RESPONSE_SCHEMA,
    aiClient: options.aiClient,
  });

  const validZoneIds = new Set(rankedShelters.map((s) => s.id));
  const llmZoneOrder = Array.isArray(llm.data?.prioritizedZoneIds)
    ? llm.data.prioritizedZoneIds.filter((id) => validZoneIds.has(id))
    : [];

  const prioritizedZones =
    llmZoneOrder.length > 0
      ? [
          ...llmZoneOrder.map((id) => rankedShelters.find((s) => s.id === id)),
          ...rankedShelters.filter((s) => !llmZoneOrder.includes(s.id)),
        ]
      : rankedShelters;

  const overallSeverity = ['CRITICAL', 'HIGH', 'MODERATE'].includes(llm.data?.overallSeverity)
    ? llm.data.overallSeverity
    : deterministicSeverity;

  const confidence = Number.isFinite(Number(llm.data?.confidence))
    ? Math.max(70, Math.min(99, Math.round(Number(llm.data.confidence))))
    : 94;

  const availableVehicles = vehicles.filter((v) => v.status === 'AVAILABLE');
  const fleetAdvisory =
    llm.data?.fleetAdvisory ||
    `${availableVehicles.length} relief unit(s) cleared for high-clearance/amphibious/aerial dispatch; standard sedans restricted due to ${weather.maxFloodDepthMeters || 1.9}m surge.`;

  const plainEnglishReasoning =
    llm.data?.plainEnglishReasoning ||
    `Telemetry confirms ${overallSeverity} flood/storm threat (${weather.rainfallMmHr} mm/hr rain, ${weather.windSpeedKmh} km/h wind, ${weather.maxFloodDepthMeters}m surge). ${blockedCorridors.length} highway corridor(s) marked impassable. Prioritized ${prioritizedZones.length} SOS shelter zone(s) led by ${prioritizedZones[0]?.name || 'none'}.`;

  const outputPayload = {
    severity: overallSeverity,
    telemetrySummary: {
      rainfallMmHr: weather.rainfallMmHr,
      windSpeedKmh: weather.windSpeedKmh,
      maxFloodDepthMeters: weather.maxFloodDepthMeters,
      activeHazardsCount: hazards.length,
    },
    blockedRoadSegments: blockedCorridors.map((c) => ({
      id: c.id,
      name: c.name,
      severity: c.severity,
      reason: c.reason,
      coordinates: c.coordinates,
    })),
    prioritizedZones: prioritizedZones.map((s, index) => ({
      priorityRank: index + 1,
      shelterId: s.id,
      shelterName: s.name,
      severity: s.severity,
      evacuees: s.evacuees,
      unmetDemand: {
        medicalKits: Math.max(0, (s.demand.medicalKits || 0) - (s.fulfilled?.medicalKits || 0)),
        potableWaterLiters: Math.max(
          0,
          (s.demand.potableWaterLiters || 0) - (s.fulfilled?.potableWaterLiters || 0),
        ),
        foodRations: Math.max(0, (s.demand.foodRations || 0) - (s.fulfilled?.foodRations || 0)),
        traumaBloodUnits: Math.max(
          0,
          (s.demand.traumaBloodUnits || 0) - (s.fulfilled?.traumaBloodUnits || 0),
        ),
        portableGenerators: Math.max(
          0,
          (s.demand.portableGenerators || 0) - (s.fulfilled?.portableGenerators || 0),
        ),
      },
    })),
    fleetAdvisory,
  };

  return {
    agentId: 'weather-hazard',
    agentName: 'WeatherHazardAgent',
    step: 1,
    status: 'completed',
    durationMs: Math.max(4, Date.now() - startedAt),
    confidence,
    model: llm.model,
    usedFallback: llm.usedFallback,
    plainEnglishReasoning,
    inputPayload: {
      rainfallMmHr: weather.rainfallMmHr,
      windSpeedKmh: weather.windSpeedKmh,
      maxFloodDepthMeters: weather.maxFloodDepthMeters,
      shelterCount: shelters.length,
    },
    outputPayload,
    timestamp: new Date().toISOString(),
  };
}
