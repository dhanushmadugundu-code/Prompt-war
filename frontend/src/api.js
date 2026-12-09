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

function authHeaders(token) {
  return {
    'Content-Type': 'application/json',
    ...(token ? { 'x-operator-token': token } : {}),
  };
}

export const api = {
  getHealth() {
    return requestJson('/health');
  },
  getState() {
    return requestJson('/state');
  },
  loginOperator(payload) {
    return requestJson('/auth/operator', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },
  orchestrate(payload, token) {
    return requestJson('/orchestrate', {
      method: 'POST',
      headers: authHeaders(token),
      body: JSON.stringify(payload || {}),
    });
  },
  approveOrder(orderId, payload, token) {
    return requestJson(`/orders/${encodeURIComponent(orderId)}/approve`, {
      method: 'POST',
      headers: authHeaders(token),
      body: JSON.stringify(payload || {}),
    });
  },
  recalculateOrder(orderId, payload, token) {
    return requestJson(`/orders/${encodeURIComponent(orderId)}/recalculate`, {
      method: 'POST',
      headers: authHeaders(token),
      body: JSON.stringify(payload || {}),
    });
  },
  completeOrder(orderId, payload) {
    return requestJson(`/orders/${encodeURIComponent(orderId)}/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {}),
    });
  },
  restockDepot(depotId, payload, token) {
    return requestJson(`/depots/${encodeURIComponent(depotId)}/restock`, {
      method: 'POST',
      headers: authHeaders(token),
      body: JSON.stringify(payload || {}),
    });
  },
  submitSos(payload) {
    return requestJson('/sos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },
  lookupSos(sosId) {
    return requestJson(`/sos/${encodeURIComponent(sosId)}`);
  },
  streamVehicleTelemetry(vehicleId, payload) {
    return requestJson(`/vehicles/${encodeURIComponent(vehicleId)}/telemetry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },
  reportHazard(payload) {
    return requestJson('/hazards', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },
  clearSimulation(token) {
    return requestJson('/simulation/clear', {
      method: 'POST',
      headers: authHeaders(token),
    });
  },
};
