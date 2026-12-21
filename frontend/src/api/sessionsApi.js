import { api, apiBaseUrl, getStoredAuthToken } from './sceneApi';

/**
 * For the recorder: `keepalive` lets the last event leave after the page is
 * gone, which axios cannot do.
 */
export async function postKeepingAlive(path, body) {
  const res = await fetch(`${apiBaseUrl}${path}`, {
    method: 'POST',
    keepalive: true,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getStoredAuthToken()}` },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
  return res.json();
}

const get = async (path, params) => (await api.get(path, { params })).data;
const post = async (path, body) => (await api.post(path, body)).data;
const remove = async (path, params) => (await api.delete(path, { params })).data;

export const getSessionAccess = () => get('/sessions/access');
export const listSessions = (storyId) => get('/sessions', { storyId });
export const getSession = (id) => get(`/sessions/${encodeURIComponent(id)}`);
export const deleteSession = (id) => remove(`/sessions/${encodeURIComponent(id)}`);
export const deleteStorySessions = (storyId) => remove('/sessions', { storyId });
export const exportSessions = (storyId, format) => get('/sessions/export', { storyId, format });

export const getConsentTerm = (params) => get('/consents/term', params);
export const listParticipants = () => get('/consents');
export const createConsent = (body) => post('/consents', body);
export const getConsent = (id) => get(`/consents/${encodeURIComponent(id)}`);
export const revokeConsent = (id, keepSessions) => post(`/consents/${encodeURIComponent(id)}/revoke`, { keepSessions });

// The guardian's code always goes in the body, never in an address.
export const guardianView = (code) => post('/guardian/view', { code });
export const guardianExport = (code) => post('/guardian/export', { code });
export const guardianRevoke = (code, keepSessions) => post('/guardian/revoke', { code, keepSessions });
