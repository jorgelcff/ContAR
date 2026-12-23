import { api } from './sceneApi';

const get = async (path, params) => (await api.get(path, { params })).data;
const post = async (path, body = {}) => (await api.post(path, body)).data;
const put = async (path, body) => (await api.put(path, body)).data;
const remove = async (path) => (await api.delete(path)).data;

const at = (...parts) => `/groups/${parts.map(encodeURIComponent).join('/')}`;

export const listGroups = () => get('/groups');
export const createGroup = (name) => post('/groups', { name });
export const joinGroup = (code) => post('/groups/join', { code });
export const getGroupTerm = (params) => get('/groups/term', params);

/** Everything about one group. */
export const group = (groupId) => ({
  load: () => get(at(groupId)),
  rename: async (name) => (await api.patch(at(groupId), { name })).data,
  close: () => remove(at(groupId)),
  offerTo: (userId) => post(at(groupId, 'transfer'), { userId }),
  acceptOffer: () => post(`${at(groupId, 'transfer')}/accept`),
  inviteMediator: () => post(`${at(groupId, 'mediators')}/invite`),
  removeMediator: (userId) => remove(at(groupId, 'mediators', userId)),
  addChild: () => post(at(groupId, 'participants')),
  assign: (storyId) => post(at(groupId, 'stories'), { storyId }),
  unassign: (storyId) => remove(at(groupId, 'stories', storyId)),
});

/** Everything about one child of it. */
export const child = (groupId, participantId) => {
  const path = at(groupId, 'participants', participantId);
  return {
    load: () => get(path),
    erase: () => remove(path),
    invite: (asking) => post(`${path}/invite`, asking),
    cancelInvite: () => remove(`${path}/invite`),
    registerPaper: (body) => post(`${path}/consent`, body),
    guardian: () => get(`${path}/guardian`),
    confirm: (consentId, isGuardian) => post(`${path}/confirm`, { consentId, isGuardian }),
    stop: () => post(`${path}/revoke`),
    saveSettings: (settings) => put(`${path}/settings`, { settings }),
    assign: (storyId) => post(`${path}/stories`, { storyId }),
    unassign: (storyId) => remove(`${path}/stories/${encodeURIComponent(storyId)}`),
    session: (id) => get(`${path}/sessions/${encodeURIComponent(id)}`),
    deleteSession: (id) => remove(`${path}/sessions/${encodeURIComponent(id)}`),
    // A mediated session: the code comes back once, here, and is never stored.
    startPass: (body) => post(`${path}/passes`, body),
    pass: (id) => get(`${path}/passes/${encodeURIComponent(id)}`),
    endPass: (id) => post(`${path}/passes/${encodeURIComponent(id)}/end`),
    exportAs: (format) => get(`${path}/export`, { format }),
  };
};

// The invite's code always goes in the body, never in an address.
export const viewInvite = (code, language) => post('/invites/view', { code, language });
export const acceptInvite = (body) => post('/invites/accept', body);
export const declineInvite = (code) => post('/invites/decline', { code });

export const listMediators = () => get('/admin/mediators');
export const setRole = (email, role) => put('/admin/role', { email, role });
export const transferGroup = (groupId, userId) => post(`/admin/groups/${encodeURIComponent(groupId)}/transfer`, { userId });
