const TOKEN_KEY = 'cafe.token';

export function getStoredToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || null;
  } catch {
    return null;
  }
}

export function setStoredToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage failures
  }
}

async function request(url, options = {}) {
  const token = getStoredToken();
  const headers = {
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  const res = await fetch(url, {
    ...options,
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export const api = {
  login: (username, password) =>
    request('/api/auth/login', { method: 'POST', body: { username, password } }),
  logout: (releaseZone = false) =>
    request('/api/auth/logout', { method: 'POST', body: { releaseZone } }),
  getState: () => request('/api/state'),
  claimZone: (zoneId) => request(`/api/zones/${encodeURIComponent(zoneId)}/claim`, { method: 'POST' }),
  releaseZone: (zoneId) => request(`/api/zones/${encodeURIComponent(zoneId)}/release`, { method: 'POST' }),
  assignZone: (zoneId, waiterId) =>
    request(`/api/zones/${encodeURIComponent(zoneId)}/assign`, { method: 'POST', body: { waiterId } }),
  ackRequest: (id) => request(`/api/requests/${encodeURIComponent(id)}/ack`, { method: 'POST' }),
  startRequest: (id) => request(`/api/requests/${encodeURIComponent(id)}/start`, { method: 'POST' }),
  completeRequest: (id) => request(`/api/requests/${encodeURIComponent(id)}/complete`, { method: 'POST' }),
  markNotificationsRead: () => request('/api/notifications/read', { method: 'POST' }),
  clearNotifications: () => request('/api/notifications', { method: 'DELETE' }),
  getHardwareStatus: () => request('/api/hardware/status'),
  updateHardwareConfig: (body) => request('/api/hardware/config', { method: 'POST', body }),
  connectSerial: (port, baudRate = 115200) =>
    request('/api/hardware/serial/connect', { method: 'POST', body: { port, baudRate } }),
  disconnectSerial: () => request('/api/hardware/serial/disconnect', { method: 'POST' }),
  simulatePress: (table, category) =>
    request('/api/hardware/simulate', { method: 'POST', body: { table, category } }),
  sendHardwareRequest: (body) =>
    request('/api/request', { method: 'POST', body }),
  resetDemo: () => request('/api/reset', { method: 'POST' }),
};
