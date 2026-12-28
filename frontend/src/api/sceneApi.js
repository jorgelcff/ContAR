import axios from 'axios';
import i18n from '../i18n';
import { getPlayAccess, playAccessFor } from '../utils/playAccess';
import { withCanonicalModel } from '../utils/modelUrl';
import { isOwn, ownFor, ownPictogram } from '../utils/ownPictograms';

// VITE_API_BASE_URL is the backend's origin (e.g. https://host.example.com),
// not its full API root — every backend route lives under /api (see
// backend/app.js), so that's appended here rather than trusted to already be
// part of the configured value. Getting this wrong silently 404s every
// request ("Cannot POST /auth/login" instead of /api/auth/login).
const configuredApiBase = String(import.meta.env.VITE_API_BASE_URL || '')
  .trim()
  .replace(/\/+$/, '');
export const apiBaseUrl = configuredApiBase ? `${configuredApiBase}/api` : '/api';

export const api = axios.create({ baseURL: apiBaseUrl });
export const AUTH_TOKEN_KEY = 'auth:token';
export const AVATURN_USER_ID_KEY = 'avaturn:userId';
export const AVATURN_LAST_SESSION_URL_KEY = 'avaturn:lastSessionUrl';
export const AVATURN_LAST_SESSION_TOKEN_KEY = 'avaturn:lastSessionToken';

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(AUTH_TOKEN_KEY) || '';
  if (token) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Guest mode has no token, so every server write comes back 401 anyway.
// Rather than wrap each button — and miss one — the viewer registers a handler
// here and hears about all of them: text-to-speech, uploads, saves, whatever
// gets added later.
let unauthorizedHandler = null;
export function onUnauthorized(handler) {
  unauthorizedHandler = handler;
  return () => { if (unauthorizedHandler === handler) unauthorizedHandler = null; };
}

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error?.response?.status === 401 && unauthorizedHandler) {
      // The handler decides whether this is worth interrupting for; a signed-in
      // user whose token expired should still get the normal error path.
      unauthorizedHandler(error);
    }
    return Promise.reject(error);
  },
);

export function getStoredAuthToken() {
  return localStorage.getItem(AUTH_TOKEN_KEY) || '';
}

export function logoutUser() {
  localStorage.removeItem(AUTH_TOKEN_KEY);
}

export async function registerUser(name, email, password) {
  // The language goes with it so the confirmation mail arrives in whatever the
  // visitor is reading the app in, rather than always in Portuguese.
  const { data } = await api.post('/auth/register', { name, email, password, language: i18n.language });
  if (data?.token) {
    localStorage.setItem(AUTH_TOKEN_KEY, data.token);
  }
  return data;
}

export async function loginUser(email, password) {
  const { data } = await api.post('/auth/login', { email, password });
  if (data?.token) {
    localStorage.setItem(AUTH_TOKEN_KEY, data.token);
  }
  return data;
}

export async function getCurrentUser() {
  const { data } = await api.get('/auth/me');
  return data;
}

/** Save or update a scene. Returns { sceneId, updatedAt }.
 *  Pass `baseUpdatedAt` (the updatedAt the editor started from) to get a 409
 *  instead of silently overwriting a copy someone else has since saved. */
export async function saveScene(payload) {
  const { data } = await api.post('/scene', payload);
  return data;
}

/** Save or update a story. Returns { storyId, sceneCount }. */
export async function saveStory(payload) {
  const { data } = await api.post('/story', payload);
  return data;
}

/** Publish or unpublish a story — only this makes it reachable via its
 * public share link; saving content never changes it. Returns { storyId, isPublic }. */
export async function publishStory(storyId, isPublic) {
  const { data } = await api.put(`/story/${encodeURIComponent(storyId)}/publish`, { isPublic });
  return data;
}

/**
 * With a mediated session's access instead of an account (utils/playAccess.js).
 * fetch, not axios: the interceptor above would put the account's token in its
 * place, and the device may not have one at all.
 */
export async function playRequest(path, { method = 'GET', body, keepalive = false, token = getPlayAccess()?.token } = {}) {
  const res = await fetch(`${apiBaseUrl}/play${path}`, {
    method,
    keepalive,
    headers: { ...(body && { 'Content-Type': 'application/json' }), ...(token && { Authorization: `Pass ${token}` }) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status, response: { status: res.status } });
  return res.json();
}

/** Load a scene by ID: through the session's access while there is one. */
export async function getScene(id) {
  if (getPlayAccess()) return withCanonicalModel(await playRequest(`/scene/${encodeURIComponent(id)}`));
  const { data } = await api.get(`/scene/${id}`);
  return withCanonicalModel(data);
}

/** Load a story by ID. */
export async function getStory(id) {
  const { data } = await api.get(`/story/${id}`);
  return data;
}

/**
 * Load a public story by ID (share link).
 * `from` is the tag printed on whichever QR code or link brought the visitor
 * here — the server keeps a tally per tag so the author can tell which one
 * actually worked.
 */
export async function getPublicStory(id, from = '') {
  // A mediated session counts no view and needs no link: it is not a visit.
  if (playAccessFor(id)) return playRequest('/story');
  const query = from ? `?from=${encodeURIComponent(from)}` : '';
  const { data } = await api.get(`/story/public/${id}${query}`);
  return data;
}

/**
 * Tell the server a visitor reached the last scene. Bookkeeping: it answers
 * with ok no matter what, and nothing in the viewer waits on it or reacts to
 * it failing.
 */
export async function markStoryFinished(id) {
  try {
    await api.post(`/story/${id}/finished`);
  } catch {
    // A counter is never worth showing the visitor an error over.
  }
}

/** List latest stories. */
export async function listStories() {
  const { data } = await api.get('/story');
  return data;
}

/** Link this account to its Avaturn SDK user id, so "load my avatars" works
 * from any device/browser instead of only the one that created them. */
export async function linkAvaturnUserId(avaturnUserId) {
  const { data } = await api.put('/avatar/user-link', { avaturnUserId });
  return data;
}

/** Create a short-lived Avaturn session URL. */
export async function createAvaturnSession(payload) {
  const { data } = await api.post('/avatar/session', payload || {});
  return data;
}

/** Read last session URL stored by frontend. */
export function getStoredAvaturnSessionUrl() {
  return localStorage.getItem(AVATURN_LAST_SESSION_URL_KEY) || '';
}

/** Read last session token-like value stored by frontend (if present in URL). */
export function getStoredAvaturnSessionToken() {
  return localStorage.getItem(AVATURN_LAST_SESSION_TOKEN_KEY) || '';
}

/** List avatars from an Avaturn user ID. */
export async function listAvaturnAvatars(avaturnUserId) {
  const query = avaturnUserId ? `?avaturnUserId=${encodeURIComponent(avaturnUserId)}` : '';
  const { data } = await api.get(`/avatar/list${query}`);
  return data;
}

export async function uploadAudio(blob) {
  const formData = new FormData();
  const ext = { 'audio/webm': 'webm', 'audio/wav': 'wav', 'audio/ogg': 'ogg' }[blob.type] || 'mp3';
  formData.append('file', blob, `narration.${ext}`);
  const { data } = await api.post('/media/audio', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return data.url;
}

export async function uploadModel(file) {
  const formData = new FormData();
  formData.append('file', file, file.name);
  const { data } = await api.post('/media/model', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return data.url;
}

/** The author's characters: the ones kept and the ones their scenes use. */
export async function listCharacters() {
  const { data } = await api.get('/characters');
  return data.characters;
}

/** Keep a character: { url, name, source, thumbUrl, look }. */
export async function keepCharacter(character) {
  const { data } = await api.post('/characters', character);
  return data;
}

/** The same character with another file: { url, storyId, exceptScene }. Returns how many scenes took it. */
export async function replaceCharacter(id, body) {
  const { data } = await api.post(`/characters/${encodeURIComponent(id)}/replace`, body);
  return data.scenes;
}

/** Take a character off the list. Scenes that use it do not change. */
export async function removeCharacter(id) {
  await api.delete(`/characters/${encodeURIComponent(id)}`);
}

/** Where a scene's cover lives; the date makes each new picture a new address. */
export function sceneCoverUrl(sceneId, thumbnailAt) {
  if (!sceneId || !thumbnailAt) return '';
  return `${apiBaseUrl}/scene/${encodeURIComponent(sceneId)}/thumbnail?v=${new Date(thumbnailAt).getTime()}`;
}

export async function saveSceneCover(sceneId, image) {
  const { data } = await api.put(`/scene/${encodeURIComponent(sceneId)}/thumbnail`, { image });
  return data;
}

export async function listScenes() {
  const { data } = await api.get('/scene');
  return data;
}

export async function verifyEmail(token) {
  const { data } = await api.post('/auth/verify-email', { token });
  return data;
}

export async function resendVerification() {
  const { data } = await api.post('/auth/resend-verification', { language: i18n.language });
  return data;
}

export async function deleteScene(sceneId) {
  const { data } = await api.delete(`/scene/${encodeURIComponent(sceneId)}`);
  return data;
}

export async function deleteStory(storyId) {
  const { data } = await api.delete(`/story/${encodeURIComponent(storyId)}`);
  return data;
}

export async function updateAccount(payload) {
  const { data } = await api.put('/auth/account', payload);
  return data;
}

export async function changePassword(currentPassword, newPassword) {
  const { data } = await api.put('/auth/change-password', { currentPassword, newPassword });
  return data;
}

export async function forgotPassword(email) {
  const { data } = await api.post('/auth/forgot-password', { email, language: i18n.language });
  return data;
}

export async function resetPassword(token, password) {
  const { data } = await api.post('/auth/reset-password', { token, password });
  return data;
}

export async function generateTTS(text, voiceId) {
  const { data } = await api.post('/tts/generate', { text, voiceId });
  return data; // { audioBase64, visemeTimeline, sentenceTimeline }
}

/**
 * Ask the backend to map raw avatar bone names to standard humanoid names via OpenAI.
 * Returns a Record<standardName, avatarBoneName> or throws on failure.
 */
export async function mapBones(boneNames) {
  const { data } = await api.post('/bones/map', { bones: boneNames });
  return data.mapping || {};
}

/** Reach numbers for the deployment. 403 for anyone not in ADMIN_EMAILS, which
 *  is how the Account page decides whether to show the panel at all. */
/**
 * Cheapest thing the server answers: no database, no auth, no rate limiter.
 * Used to keep a sleeping host awake, where the point is the request arriving
 * rather than anything in the reply.
 */
export async function pingHealth() {
  const { data } = await api.get('/health');
  return data;
}

/**
 * Removes the account and everything it owns. Irreversible, and the password
 * is required — a session is enough to change things, not to erase someone.
 *
 * Refused with { sharedGroups } when it would take groups other mediators work
 * in, until told to.
 */
export async function deleteAccount(password, { closeGroups = false } = {}) {
  const { data } = await api.delete('/auth/account', { data: { password, closeGroups } });
  logoutUser();
  return data;
}

export async function getStats() {
  const { data } = await api.get('/stats');
  return data;
}

export async function getUserList() {
  const { data } = await api.get('/stats/users');
  return data;
}

// ── What this server offers ────────────────────────────────────────────────

/** A script for a story, proposed by the AI for the author to review (backend/utils/storyScript.js). */
export async function proposeScript(request) {
  const { data } = await api.post('/story-script', request, { timeout: 90_000 });
  return data.script;
}

let appConfig;
/** { dialogue }: asked once per visit; a server that does not answer has it all on. */
export function getAppConfig() {
  appConfig ||= api.get('/config').then(({ data }) => data || {}).catch(() => {
    appConfig = undefined;
    return { dialogue: true };
  });
  return appConfig;
}

// ── Pictures for the options of a question ─────────────────────────────────

let pictogramConfig;
/** Whether ARASAAC is offered here, and its licence: asked once per visit. */
export function getPictogramConfig() {
  pictogramConfig ||= api.get('/pictograms/config').then(({ data }) => data).catch(() => {
    pictogramConfig = undefined;
    return { arasaac: null };
  });
  return pictogramConfig;
}

/** [{ ref, keyword, preview }] from ARASAAC, through the server; our own yes and no ahead of its. */
export async function searchPictograms(q, lang) {
  const { data } = await api.get('/pictograms/search', { params: { q, lang } });
  return [...ownFor(q), ...(data.results || [])];
}

/** The same address the server gives with a search (backend/utils/arasaac.js), for one known by its number. */
export const pictogramPreview = (ref) => `https://static.arasaac.org/pictograms/${ref}/${ref}_300.png`;

/** ContAR's own copy of an ARASAAC pictogram: { source, ref, url, license, credit }. */
export async function importArasaacPictogram(ref) {
  if (isOwn(ref)) return ownPictogram(ref);
  const { data } = await api.post('/media/pictogram/arasaac', { ref });
  return data;
}

/** A picture of the author's own, PNG, JPEG or WebP up to 1 MB. Returns its URL. */
export async function uploadImage(file) {
  const formData = new FormData();
  formData.append('file', file, file.name);
  const { data } = await api.post('/media/image', formData, { headers: { 'Content-Type': 'multipart/form-data' } });
  return data.url;
}
