const API_BASE = '/api';

async function requestJson(url, options = {}) {
  const response = await fetch(`${API_BASE}${url}`, options);
  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await response.json()
    : { error: await response.text() };

  if (!response.ok) {
    const details = Array.isArray(data?.details) ? ` (${data.details.join(' ')})` : '';
    throw new Error(`${data?.error || 'Request failed'}${details}`);
  }
  return data;
}

export const api = {
  getHealth() {
    return requestJson('/health');
  },
  getState() {
    return requestJson('/state');
  },
  orchestrate(payload = {}) {
    return requestJson('/orchestrate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },
  triggerMidRouteCollapse() {
    return requestJson('/simulate/collapse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
  },
  submitSosRequest(payload) {
    return requestJson('/sos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },
  updateTelemetry(payload) {
    return requestJson('/telemetry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },
  markOrderDelivered(orderId) {
    return requestJson(`/orders/${encodeURIComponent(orderId)}/deliver`, {
      method: 'POST',
    });
  },
  resetSimulation() {
    return requestJson('/reset', {
      method: 'POST',
    });
  },
};

export const SOS_PRESET_LOCATIONS = [
  {
    id: 'clearwater-clinic',
    name: 'Clearwater Coastal Triage Unit',
    lat: 27.965,
    lng: -82.785,
  },
  {
    id: 'apollo-beach',
    name: 'Apollo Beach Marine Evacuation Center',
    lat: 27.772,
    lng: -82.409,
  },
  {
    id: 'sun-city-shelter',
    name: 'Southshore Regional Medical Annex',
    lat: 27.712,
    lng: -82.356,
  },
];
