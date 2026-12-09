const WEATHER_CACHE_TTL_MS = 5 * 60 * 1000;
const weatherCache = new Map();

let lastWeatherStatus = {
  source: 'telemetry-init',
  liveAvailable: false,
  lastCheckedAt: null,
};

const WMO_LABELS = new Map([
  [0, 'Clear Sky'],
  [1, 'Mainly Clear'],
  [2, 'Partly Cloudy'],
  [3, 'Overcast'],
  [45, 'Fog'],
  [51, 'Light Drizzle'],
  [53, 'Moderate Drizzle'],
  [55, 'Dense Drizzle'],
  [61, 'Slight Rain'],
  [63, 'Moderate Rain'],
  [65, 'Heavy Rain'],
  [80, 'Rain Showers'],
  [81, 'Moderate Rain Showers'],
  [82, 'Violent Rain Showers'],
  [95, 'Thunderstorm'],
  [96, 'Thunderstorm with Hail'],
  [99, 'Severe Thunderstorm with Heavy Hail'],
]);

function describeWmoCode(code) {
  return WMO_LABELS.get(Number(code)) || 'Unsettled Conditions';
}

function buildFallbackReading(point) {
  return {
    id: point.id || 'regional',
    name: point.name || 'Regional Zone',
    lat: Number(point.lat),
    lng: Number(point.lng),
    rainfallMm: 12.4,
    precipitationMm: 14.0,
    windSpeedKmh: 44,
    windGustsKmh: 62,
    weatherCode: 63,
    condition: 'Moderate Rain (Telemetry Fallback)',
    source: 'telemetry-fallback',
  };
}

/**
 * Fetches live Open-Meteo weather telemetry for a single coordinate with caching & timeout.
 */
export async function fetchPointWeather(point, options = {}) {
  const lat = Number(point?.lat);
  const lng = Number(point?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return buildFallbackReading(point || {});
  }

  const cacheKey = `${lat.toFixed(2)},${lng.toFixed(2)}`;
  const cached = weatherCache.get(cacheKey);
  if (!options.bypassCache && cached && Date.now() - cached.cachedAt < WEATHER_CACHE_TTL_MS) {
    return { ...cached.reading, id: point.id, name: point.name };
  }

  const fetchImpl = options.fetchFn || (typeof fetch === 'function' ? fetch : null);
  const skipNetwork = process.env.NODE_ENV === 'test' && !options.fetchFn;

  if (!fetchImpl || skipNetwork) {
    return buildFallbackReading(point);
  }

  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}` +
      `&longitude=${encodeURIComponent(lng)}` +
      '&current=rain,precipitation,wind_speed_10m,wind_gusts_10m,weather_code&forecast_days=1';

    const response = await fetchImpl(url, {
      signal: AbortSignal.timeout(3500),
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      throw new Error(`Open-Meteo HTTP ${response.status}`);
    }
    const payload = await response.json();
    const cur = payload?.current || {};

    const reading = {
      id: point.id || 'point',
      name: point.name || 'Coordinate',
      lat,
      lng,
      rainfallMm: Number(cur.rain ?? 0),
      precipitationMm: Number(cur.precipitation ?? 0),
      windSpeedKmh: Number(cur.wind_speed_10m ?? 0),
      windGustsKmh: Number(cur.wind_gusts_10m ?? 0),
      weatherCode: Number(cur.weather_code ?? 0),
      condition: describeWmoCode(cur.weather_code),
      source: 'open-meteo-live',
    };

    weatherCache.set(cacheKey, { reading, cachedAt: Date.now() });
    lastWeatherStatus = {
      source: 'open-meteo-live',
      liveAvailable: true,
      lastCheckedAt: new Date().toISOString(),
    };
    return reading;
  } catch {
    lastWeatherStatus = {
      source: 'telemetry-fallback',
      liveAvailable: false,
      lastCheckedAt: new Date().toISOString(),
    };
    return buildFallbackReading(point);
  }
}

/**
 * Fetches meteorological conditions across multiple depots & SOS coordinates in parallel.
 */
export async function fetchLiveWeatherForPoints(points = [], options = {}) {
  const samplePoints = points.slice(0, 6);
  if (samplePoints.length === 0) {
    samplePoints.push({ id: 'tampa-bay', name: 'Regional Grid', lat: 27.88, lng: -82.48 });
  }

  const readings = await Promise.all(
    samplePoints.map((pt) => fetchPointWeather(pt, options)),
  );

  const maxRainfallMm = Math.max(...readings.map((r) => r.rainfallMm || 0));
  const maxWindSpeedKmh = Math.max(...readings.map((r) => r.windSpeedKmh || 0));
  const maxGustKmh = Math.max(...readings.map((r) => r.windGustsKmh || 0));
  const anyLive = readings.some((r) => r.source === 'open-meteo-live');

  const alerts = [];
  if (maxRainfallMm >= 20) alerts.push(`Heavy precipitation (${maxRainfallMm} mm) detected`);
  if (maxWindSpeedKmh >= 55) alerts.push(`High wind advisory (${maxWindSpeedKmh} km/h sustained)`);
  if (maxGustKmh >= 75) alerts.push(`Dangerous gusts (${maxGustKmh} km/h) affecting coastal bridges`);

  const summary = {
    source: anyLive ? 'open-meteo-live' : 'telemetry-fallback',
    rainfallMm: Number(maxRainfallMm.toFixed(1)),
    windSpeedKmh: Math.round(maxWindSpeedKmh),
    windGustsKmh: Math.round(maxGustKmh),
    alerts,
    pointReadings: readings,
    updatedAt: new Date().toISOString(),
  };

  lastWeatherStatus = {
    source: summary.source,
    liveAvailable: anyLive,
    lastCheckedAt: summary.updatedAt,
  };

  return summary;
}

export function getWeatherServiceStatus() {
  return { ...lastWeatherStatus };
}
