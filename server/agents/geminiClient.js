import { GoogleGenAI, Type } from '@google/genai';

export const GEMINI_MODEL = 'gemini-2.5-flash';
export { Type };

let cachedClient = null;
let cachedKey = null;

/**
 * Returns a configured GoogleGenAI instance using process.env.GEMINI_API_KEY,
 * or null when absent so agents run deterministic simulation safely.
 */
export function getGeminiClient(overrideClient = null) {
  if (overrideClient) {
    return overrideClient;
  }
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return null;
  }
  if (!cachedClient || cachedKey !== apiKey) {
    cachedClient = new GoogleGenAI({ apiKey });
    cachedKey = apiKey;
  }
  return cachedClient;
}

/**
 * Safely parses JSON text returned by Gemini, stripping code fences if present.
 */
export function parseStructuredJson(rawText) {
  if (!rawText || typeof rawText !== 'string') {
    return null;
  }
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

/**
 * Invokes gemini-2.5-flash with a strict JSON responseSchema and graceful fallback
 * if GEMINI_API_KEY is missing, quota-limited, or unreachable.
 */
export async function generateStructuredDecision({
  prompt,
  responseSchema,
  temperature = 0.2,
  aiClient = null,
}) {
  const client = getGeminiClient(aiClient);
  if (!client) {
    return {
      data: null,
      usedFallback: true,
      model: 'deterministic-tactical-simulator',
      error: 'GEMINI_API_KEY not configured',
    };
  }

  try {
    const response = await client.models.generateContent({
      model: GEMINI_MODEL,
      contents: [{ text: prompt }],
      config: {
        responseMimeType: 'application/json',
        responseSchema,
        temperature,
      },
    });

    const parsed = parseStructuredJson(response?.text);
    if (!parsed) {
      return {
        data: null,
        usedFallback: true,
        model: 'deterministic-tactical-simulator',
        error: 'Malformed structured JSON returned by Gemini',
      };
    }

    return {
      data: parsed,
      usedFallback: false,
      model: GEMINI_MODEL,
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      usedFallback: true,
      model: 'deterministic-tactical-simulator',
      error: err?.message || 'Gemini request failed',
    };
  }
}

/**
 * Computes great-circle distance in kilometers between two [lat, lng] coordinates.
 */
export function haversineKm(lat1, lng1, lat2, lng2) {
  const coords = [lat1, lng1, lat2, lng2].map(Number);
  if (coords.some((n) => !Number.isFinite(n))) {
    return 9999;
  }
  const [aLat, aLng, bLat, bLng] = coords;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return Number((R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(2));
}
