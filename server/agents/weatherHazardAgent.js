import { SUPPLY_KEYS } from '../models/DisasterModels.js';
import { fetchLiveWeatherForPoints } from '../services/weatherService.js';
import { Type, generateStructuredDecision } from './geminiClient.js';

const WEATHER_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    overallSeverity: { type: Type.STRING },
    confidence: { type: Type.INTEGER },
    plainEnglishReasoning: { type: Type.STRING },
    prioritizedSosIds: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    operationalAdvisory: { type: Type.STRING },
  },
  required: [
    'overallSeverity',
    'confidence',
    'plainEnglishReasoning',
    'prioritizedSosIds',
    'operationalAdvisory',
  ],
};

function computeUnmetDemand(sos) {
  const unmet = {};
  for (const key of SUPPLY_KEYS) {
    const req = Number(sos.requestedSupplies?.[key]) || 0;
    const ful = Number(sos.fulfilledSupplies?.[key]) || 0;
    unmet[key] = Math.max(0, req - ful);
  }
  return unmet;
}

function hasAnyDemand(unmet) {
  return SUPPLY_KEYS.some((k) => (unmet[k] || 0) > 0);
}

/**
 * Agent 1: WeatherHazardAgent
 * Queries live Open-Meteo meteorological telemetry for active depot & SOS coordinates,
 * correlates active HazardZone polygons, and prioritizes OPEN SOS requests.
 */
export async function runWeatherHazardAgent(state, options = {}) {
  const startedAt = Date.now();
  const isSimulation = Boolean(options.isSimulation);

  const openSos = (state.sosRequests || []).filter((s) => {
    if (Boolean(s.isSimulation) !== isSimulation) return false;
    if (s.status === 'FULFILLED') return false;
    return hasAnyDemand(computeUnmetDemand(s));
  });

  const activeHazards = (state.hazards || []).filter((h) => h.active !== false);
  const samplePoints = [
    ...openSos.map((s) => ({ id: s.sosId, name: s.locationName, lat: s.lat, lng: s.lng })),
    ...(state.depots || []).slice(0, 2).map((d) => ({
      id: d.depotId,
      name: d.name,
      lat: d.lat,
      lng: d.lng,
    })),
  ];

  const liveWeather = await fetchLiveWeatherForPoints(samplePoints, {
    fetchFn: options.weatherFetchFn,
  });

  const urgencyWeight = { CRITICAL: 3, HIGH: 2, MODERATE: 1 };
  const deterministicOrder = [...openSos].sort((a, b) => {
    const diff = (urgencyWeight[b.urgency] || 1) - (urgencyWeight[a.urgency] || 1);
    if (diff !== 0) return diff;
    return (b.affectedPeople || 0) - (a.affectedPeople || 0);
  });

  let severity = 'MODERATE';
  if (
    activeHazards.some((h) => h.severity === 'CRITICAL') ||
    liveWeather.windSpeedKmh >= 85 ||
    liveWeather.rainfallMm >= 35 ||
    openSos.some((s) => s.urgency === 'CRITICAL')
  ) {
    severity = 'CRITICAL';
  } else if (
    activeHazards.length > 0 ||
    liveWeather.windSpeedKmh >= 45 ||
    openSos.some((s) => s.urgency === 'HIGH')
  ) {
    severity = 'HIGH';
  }

  const prompt = [
    'You are Agent 1 (WeatherHazardAgent) for AegisRelief AI.',
    'Analyze live Open-Meteo weather telemetry, active field HazardZones, and open SOS requests.',
    'Return overallSeverity (CRITICAL, HIGH, MODERATE), confidence (0-100), prioritizedSosIds ordered by urgency, operationalAdvisory, and plainEnglishReasoning.',
    '',
    `Live Weather Feed (${liveWeather.source}): Rainfall=${liveWeather.rainfallMm}mm, Wind=${liveWeather.windSpeedKmh}km/h, Gusts=${liveWeather.windGustsKmh}km/h, Alerts=${JSON.stringify(liveWeather.alerts)}`,
    `Active Hazards: ${JSON.stringify(activeHazards.map((h) => ({ hazardId: h.hazardId, title: h.title, type: h.type, severity: h.severity })))}`,
    `Open SOS Requests: ${JSON.stringify(deterministicOrder.map((s) => ({ sosId: s.sosId, locationName: s.locationName, urgency: s.urgency, affectedPeople: s.affectedPeople, disasterType: s.disasterType })))}`,
  ].join('\n');

  const llm = await generateStructuredDecision({
    prompt,
    responseSchema: WEATHER_SCHEMA,
    aiClient: options.aiClient,
  });

  const validIds = new Set(deterministicOrder.map((s) => s.sosId));
  const llmIds = Array.isArray(llm.data?.prioritizedSosIds)
    ? llm.data.prioritizedSosIds.filter((id) => validIds.has(id))
    : [];

  const prioritizedSos =
    llmIds.length > 0
      ? [
          ...llmIds.map((id) => deterministicOrder.find((s) => s.sosId === id)),
          ...deterministicOrder.filter((s) => !llmIds.includes(s.sosId)),
        ]
      : deterministicOrder;

  const overallSeverity = ['CRITICAL', 'HIGH', 'MODERATE'].includes(llm.data?.overallSeverity)
    ? llm.data.overallSeverity
    : severity;

  const confidence = Number.isFinite(Number(llm.data?.confidence))
    ? Math.max(70, Math.min(99, Math.round(Number(llm.data.confidence))))
    : 94;

  const plainEnglishReasoning =
    llm.data?.plainEnglishReasoning ||
    `Ingested ${liveWeather.source} telemetry (${liveWeather.rainfallMm}mm rain, ${liveWeather.windSpeedKmh} km/h wind) across ${samplePoints.length} regional coordinate(s). Detected ${activeHazards.length} active hazard(s) and prioritized ${prioritizedSos.length} open SOS request(s) under ${overallSeverity} threat status.`;

  return {
    step: 1,
    agentId: 'weather-hazard',
    agentName: 'WeatherHazardAgent',
    status: 'completed',
    durationMs: Math.max(4, Date.now() - startedAt),
    confidence,
    model: llm.model,
    usedFallback: llm.usedFallback,
    plainEnglishReasoning,
    inputPayload: {
      weatherSource: liveWeather.source,
      rainfallMm: liveWeather.rainfallMm,
      windSpeedKmh: liveWeather.windSpeedKmh,
      activeHazardsCount: activeHazards.length,
      openSosCount: openSos.length,
    },
    outputPayload: {
      severity: overallSeverity,
      liveWeather,
      activeHazards,
      operationalAdvisory:
        llm.data?.operationalAdvisory ||
        'Prioritize flood-rated 4x4 trucks, amphibious vans, and aerial medical drones around active hazard polygons.',
      prioritizedZones: prioritizedSos.map((s, idx) => ({
        priorityRank: idx + 1,
        sosId: s.sosId,
        locationName: s.locationName,
        lat: s.lat,
        lng: s.lng,
        urgency: s.urgency,
        disasterType: s.disasterType,
        affectedPeople: s.affectedPeople,
        unmetDemand: computeUnmetDemand(s),
      })),
    },
    timestamp: new Date().toISOString(),
  };
}
