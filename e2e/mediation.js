const { expect, registerUser } = require('./fixtures');
const { API_BASE } = require('./config');

/**
 * Groups, children and mediated sessions straight through the API, for the
 * specs whose subject is something else.
 */

// Set as the admin in backend/scripts/serve-e2e.js.
const ADMIN = { email: 'e2e-admin@example.com', password: 'senha-de-teste-1' };

const auth = (user) => ({ Authorization: `Bearer ${user.token}` });

/** The admin's token. The first test to ask registers it; the others log in. */
async function admin(request) {
  const post = (path, data) => request.post(`${API_BASE}/api/auth/${path}`, { data });
  let res = await post('register', { name: 'Admin', ...ADMIN });
  if (!res.ok()) res = await post('login', ADMIN);
  expect(res.ok()).toBe(true);
  return res.json();
}

async function mediator(request) {
  const user = await registerUser(request);
  const res = await request.put(`${API_BASE}/api/admin/role`, { headers: auth(await admin(request)), data: { email: user.email, role: 'mediator' } });
  expect(res.ok()).toBe(true);
  return user;
}

const call = async (request, user, method, path, data) => {
  const res = await request[method](`${API_BASE}/api${path}`, { headers: auth(user), data });
  expect(res.ok(), `${method} ${path}: ${res.status()}`).toBe(true);
  return res.json();
};

const paper = {
  conductor: 'Ana', contact: 'ana@example.com', guardianName: 'Maria Responsável', relationship: 'mother', language: 'pt',
  acceptsRecording: true, acceptsHealthData: true, guardianChecked: true, termVersion: '2.1',
};

/** A group with one child whose guardian signed on paper, and these stories given to the group. */
async function groupWithChild(request, user, storyIds = []) {
  const { groupId } = await call(request, user, 'post', '/groups', { name: 'Terça' });
  const { participantId } = await call(request, user, 'post', `/groups/${groupId}/participants`);
  const path = `/groups/${groupId}/participants/${participantId}`;
  const { guardianCode } = await call(request, user, 'post', `${path}/consent`, paper);
  for (const storyId of storyIds) await call(request, user, 'post', `/groups/${groupId}/stories`, { storyId });
  const { code } = await call(request, user, 'get', path);
  // path is the API's; page is where the mediator sees the child.
  return { groupId, participantId, path, page: `/groups/${groupId}/${participantId}`, code, guardianCode };
}

/** The code for a QR code, as the panel makes it; the child already asked. */
const passFor = (request, user, path, storyId, mode = 'browser') => call(request, user, 'post', `${path}/passes`, { storyId, mode, childAssent: 'yes' });

/** A whole session, as a device that read the QR code sends it. */
async function throughQr(request, user, path, storyId, events, mode = 'browser') {
  const { code } = await passFor(request, user, path, storyId, mode);
  const claimed = await request.post(`${API_BASE}/api/play/claim`, { data: { code } });
  expect(claimed.ok()).toBe(true);
  const headers = { Authorization: `Pass ${(await claimed.json()).token}` };
  const opened = await request.post(`${API_BASE}/api/play/session`, { headers, data: {} });
  expect(opened.status()).toBe(201);
  const sent = await request.post(`${API_BASE}/api/play/events`, { headers, data: { from: 0, events } });
  expect(sent.ok()).toBe(true);
  return (await opened.json()).sessionId;
}

/** What was recorded for the child, as the group's owner exports it. */
const recorded = async (request, user, path) => (await call(request, user, 'get', `${path}/export`)).sessions;

module.exports = { ADMIN, auth, admin, mediator, call, paper, groupWithChild, passFor, throughQr, recorded };
