import { haversineKm } from '../agents/geminiClient.js';

let lastRoutingStatus = {
  source: 'osrm-ready',
  liveAvailable: false,
  lastCheckedAt: null,
};

function pointInPolygon(lat, lng, polygonCoords = []) {
  if (!Array.isArray(polygonCoords) || polygonCoords.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygonCoords.length - 1; i < polygonCoords.length; j = i++) {
    const xi = polygonCoords[i][0];
    const yi = polygonCoords[i][1];
    const xj = polygonCoords[j][0];
    const yj = polygonCoords[j][1];
    const intersect =
      yi > lng !== yj > lng &&
      lat < ((xj - xi) * (lng - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function getHazardCenter(hazard) {
  const poly = hazard?.polygonCoords || [];
  if (poly.length === 0) return null;
  const lat = poly.reduce((s, p) => s + p[0], 0) / poly.length;
  const lng = poly.reduce((s, p) => s + p[1], 0) / poly.length;
  return [lat, lng];
}

/**
 * Checks whether a sequence of [lat, lng] road waypoints intersects any active HazardZone.
 */
export function evaluateHazardIntersections(waypoints = [], activeHazards = []) {
  const hittingHazards = new Map();

  for (let i = 0; i < waypoints.length; i += 1) {
    const [lat, lng] = waypoints[i];
    for (const hazard of activeHazards) {
      if (hazard.active === false) continue;

      const insidePoly = pointInPolygon(lat, lng, hazard.polygonCoords);
      let insideRadius = false;
      const center = getHazardCenter(hazard);
      if (center && hazard.radiusMeters) {
        const distKm = haversineKm(lat, lng, center[0], center[1]);
        insideRadius = distKm * 1000 <= hazard.radiusMeters;
      }

      if (insidePoly || insideRadius) {
        hittingHazards.set(hazard.hazardId, hazard);
      }
    }
  }

  return [...hittingHazards.values()];
}

function computeDetourViaPoint(origin, destination, intersectedHazards) {
  const firstHazard = intersectedHazards[0];
  const center = getHazardCenter(firstHazard) || [
    (origin[0] + destination[0]) / 2,
    (origin[1] + destination[1]) / 2,
  ];

  // Push detour inland east/north-east of Tampa Bay coastal hazards, or perpendicular offset
  const isTampaBaySurge = center[0] > 27.7 && center[0] < 28.05 && center[1] < -82.45;
  if (isTampaBaySurge) {
    return destination[0] < 27.83 ? [27.795, -82.375] : [27.915, -82.345];
  }

  const dLat = destination[0] - origin[0];
  const dLng = destination[1] - origin[1];
  return [
    Number((center[0] - dLng * 0.45 + 0.035).toFixed(4)),
    Number((center[1] + dLat * 0.45 + 0.045).toFixed(4)),
  ];
}

function formatOsrmStep(step) {
  const action = step?.maneuver?.type || 'continue';
  const modifier = step?.maneuver?.modifier ? ` ${step.maneuver.modifier}` : '';
  const road = step?.name ? ` onto ${step.name}` : '';
  const distKm = ((Number(step?.distance) || 0) / 1000).toFixed(1);
  return `${action}${modifier}${road} (${distKm} km)`.trim();
}

async function queryOsrmDriving(points, fetchImpl) {
  const coordsStr = points.map((p) => `${p[1]},${p[0]}`).join(';');
  const url = `https://router.project-osrm.org/route/v1/driving/${coordsStr}?overview=full&geometries=geojson&steps=true`;
  const response = await fetchImpl(url, {
    signal: AbortSignal.timeout(4000),
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error(`OSRM HTTP ${response.status}`);
  }
  const data = await response.json();
  const route = data?.routes?.[0];
  if (!route || !Array.isArray(route.geometry?.coordinates)) {
    throw new Error('OSRM returned empty geometry');
  }

  const geoCoordinates = route.geometry.coordinates; // [lng, lat]
  const waypoints = geoCoordinates.map(([lng, lat]) => [lat, lng]);
  const instructions = [];
  for (const leg of route.legs || []) {
    for (const step of leg.steps || []) {
      if (instructions.length < 8) {
        instructions.push(formatOsrmStep(step));
      }
    }
  }

  return {
    geoCoordinates,
    waypoints,
    distanceKm: Number((Number(route.distance || 0) / 1000).toFixed(2)),
    etaMinutes: Math.max(5, Math.round(Number(route.duration || 600) / 60)),
    instructions:
      instructions.length > 0
        ? instructions
        : ['Proceed along verified OSRM emergency corridor'],
  };
}

function computePolylineKm(waypoints) {
  let km = 0;
  for (let i = 0; i < waypoints.length - 1; i += 1) {
    km += haversineKm(waypoints[i][0], waypoints[i][1], waypoints[i + 1][0], waypoints[i + 1][1]);
  }
  return Number(km.toFixed(2));
}

function buildFallbackRoadRoute(origin, destination, activeHazards, speedKmh) {
  const directSample = [
    origin,
    [(origin[0] + destination[0]) / 2, (origin[1] + destination[1]) / 2],
    destination,
  ];
  const intersected = evaluateHazardIntersections(directSample, activeHazards);
  let waypoints = directSample;
  let corridorName = 'Direct Inland Arterial Corridor';
  let riskScore = 16;

  if (intersected.length > 0) {
    const via = computeDetourViaPoint(origin, destination, intersected);
    waypoints = [origin, via, [Number(((via[0] + destination[0]) / 2).toFixed(4)), Number(((via[1] + destination[1]) / 2).toFixed(4))], destination];
    corridorName = `Hazard Bypass Detour (Avoiding ${intersected[0].title})`;
    riskScore = 24;
  }

  const distanceKm = computePolylineKm(waypoints);
  const etaMinutes = Math.max(8, Math.round((distanceKm / Math.max(25, speedKmh)) * 60 + 5));

  return {
    type: 'LineString',
    coordinates: waypoints.map(([lat, lng]) => [lng, lat]),
    waypoints,
    fallbackWaypoints: [origin, computeDetourViaPoint(origin, destination, intersected), destination],
    instructions: [
      `Depart origin (${origin[0].toFixed(3)}, ${origin[1].toFixed(3)})`,
      intersected.length > 0
        ? `Bypass active hazard zone: ${intersected.map((h) => h.title).join(', ')}`
        : 'Maintain primary highway corridor clear of active hazards',
      `Arrive at SOS site (${destination[0].toFixed(3)}, ${destination[1].toFixed(3)})`,
    ],
    corridorName,
    routingSource: 'geometric-fallback',
    distanceKm,
    etaMinutes,
    riskScore,
    avoidedHazards: intersected.map((h) => h.hazardId),
  };
}

/**
 * Calculates real road routing via OSRM Driving API, evaluates intersections against
 * active HazardZone records, and automatically recalculates safe detours if blocked.
 */
export async function computeSafeRoadRoute({
  origin,
  destination,
  vehicleType = '4x4_TRUCK',
  speedKmh = 52,
  activeHazards = [],
  fetchFn = null,
}) {
  if (vehicleType === 'MEDICAL_DRONE') {
    const mid = [
      Number(((origin[0] + destination[0]) / 2 + 0.014).toFixed(4)),
      Number(((origin[1] + destination[1]) / 2 + 0.014).toFixed(4)),
    ];
    const waypoints = [origin, mid, destination];
    const distanceKm = computePolylineKm(waypoints);
    return {
      type: 'LineString',
      coordinates: waypoints.map(([lat, lng]) => [lng, lat]),
      waypoints,
      fallbackWaypoints: [origin, destination],
      instructions: [
        'Vertical launch from Cold-Chain Drone Pad',
        'Cruise elevated flight vector at 180m AGL above flooded roadways',
        'Final precision landing at SOS emergency pad',
      ],
      corridorName: 'Autonomous MedWing Elevated Flight Vector',
      routingSource: 'aerial-direct',
      distanceKm,
      etaMinutes: Math.max(4, Math.round((distanceKm / Math.max(60, speedKmh)) * 60 + 3)),
      riskScore: 12,
      avoidedHazards: [],
    };
  }

  const fetchImpl = fetchFn || (typeof fetch === 'function' ? fetch : null);
  const skipNetwork = process.env.NODE_ENV === 'test' && !fetchFn;

  if (!fetchImpl || skipNetwork) {
    return buildFallbackRoadRoute(origin, destination, activeHazards, speedKmh);
  }

  try {
    const primary = await queryOsrmDriving([origin, destination], fetchImpl);
    const intersected = evaluateHazardIntersections(primary.waypoints, activeHazards);

    lastRoutingStatus = {
      source: 'osrm-live',
      liveAvailable: true,
      lastCheckedAt: new Date().toISOString(),
    };

    if (intersected.length === 0) {
      return {
        type: 'LineString',
        coordinates: primary.geoCoordinates,
        waypoints: primary.waypoints,
        fallbackWaypoints: [origin, computeDetourViaPoint(origin, destination, []), destination],
        instructions: primary.instructions,
        corridorName: 'OSRM Verified Primary Highway Corridor',
        routingSource: 'osrm-live',
        distanceKm: primary.distanceKm,
        etaMinutes: primary.etaMinutes,
        riskScore: 15,
        avoidedHazards: [],
      };
    }

    // Recalculate alternate OSRM route via safe bypass waypoint avoiding hazard polygons
    const viaPoint = computeDetourViaPoint(origin, destination, intersected);
    const detour = await queryOsrmDriving([origin, viaPoint, destination], fetchImpl);
    const residualHits = evaluateHazardIntersections(detour.waypoints, activeHazards);

    return {
      type: 'LineString',
      coordinates: detour.geoCoordinates,
      waypoints: detour.waypoints,
      fallbackWaypoints: primary.waypoints,
      instructions: [
        `REROUTED around ${intersected.map((h) => h.title).join(', ')}`,
        ...detour.instructions,
      ].slice(0, 8),
      corridorName: `OSRM Safe Detour (Avoiding ${intersected[0].title})`,
      routingSource: 'osrm-detour',
      distanceKm: detour.distanceKm,
      etaMinutes: detour.etaMinutes,
      riskScore: residualHits.length > 0 ? 48 : 22,
      avoidedHazards: intersected.map((h) => h.hazardId),
    };
  } catch {
    lastRoutingStatus = {
      source: 'geometric-fallback',
      liveAvailable: false,
      lastCheckedAt: new Date().toISOString(),
    };
    return buildFallbackRoadRoute(origin, destination, activeHazards, speedKmh);
  }
}

export function getRoutingServiceStatus() {
  return { ...lastRoutingStatus };
}
