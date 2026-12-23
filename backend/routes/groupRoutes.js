const express = require('express');
const groups = require('../controllers/groupController');
const children = require('../controllers/childController');
const invites = require('../controllers/inviteController');
const play = require('../controllers/playController');
const admin = require('../controllers/adminController');
const { requireAuth } = require('../middleware/authMiddleware');
const { noStore } = require('../middleware/recordingAccess');
const {
  requireMediator, requireGroup, requireParticipant, requireOwner, requireLive, requireAdmin,
} = require('../middleware/groupAccess');
const { perAccountLimiter, perAddressLimiter } = require('../middleware/rateLimits');

const reads = () => perAccountLimiter(600, 'GROUP_READ_RATE_LIMIT_MAX');
const writes = () => perAccountLimiter(300, 'GROUP_WRITE_RATE_LIMIT_MAX');

// Who may use each of these is checked, for every kind of account, in
// test/groupPermissions.test.js — which fails if a route here is missing from it.
const groupRoutes = express.Router();
groupRoutes.use(noStore, requireAuth);
groupRoutes.get('/', reads(), requireMediator, groups.listGroups);
groupRoutes.post('/', writes(), requireMediator, groups.createGroup);
groupRoutes.get('/term', reads(), requireMediator, groups.getTerm);
// Where a code could be guessed at, so it has a counter of its own.
groupRoutes.post('/join', perAccountLimiter(20, 'GROUP_JOIN_RATE_LIMIT_MAX'), requireMediator, groups.joinGroup);

const group = '/:groupId';
groupRoutes.get(group, reads(), requireGroup, groups.getGroup);
groupRoutes.patch(group, writes(), requireGroup, requireOwner, requireLive, groups.renameGroup);
groupRoutes.delete(group, writes(), requireGroup, requireOwner, groups.closeGroup);
groupRoutes.post(`${group}/transfer`, writes(), requireGroup, requireOwner, requireLive, groups.offerGroup);
groupRoutes.post(`${group}/transfer/accept`, writes(), requireGroup, requireLive, groups.acceptGroup);
groupRoutes.post(`${group}/mediators/invite`, writes(), requireGroup, requireOwner, requireLive, groups.inviteMediator);
groupRoutes.delete(`${group}/mediators/:userId`, writes(), requireGroup, groups.removeMediator);
groupRoutes.post(`${group}/stories`, writes(), requireGroup, requireLive, children.assignToGroup);
groupRoutes.delete(`${group}/stories/:storyId`, writes(), requireGroup, children.unassignFromGroup);
groupRoutes.post(`${group}/participants`, writes(), requireGroup, requireLive, groups.addParticipant);

const child = `${group}/participants/:participantId`;
groupRoutes.get(child, reads(), requireGroup, requireParticipant, children.getChild);
groupRoutes.delete(child, writes(), requireGroup, requireParticipant, requireOwner, groups.removeParticipant);
groupRoutes.post(`${child}/invite`, writes(), requireGroup, requireParticipant, requireLive, groups.inviteGuardian);
groupRoutes.delete(`${child}/invite`, writes(), requireGroup, requireParticipant, groups.cancelInvite);
groupRoutes.post(`${child}/consent`, writes(), requireGroup, requireParticipant, requireLive, groups.registerPaper);
groupRoutes.get(`${child}/guardian`, reads(), requireGroup, requireParticipant, groups.getGuardian);
groupRoutes.post(`${child}/confirm`, writes(), requireGroup, requireParticipant, requireLive, groups.confirmGuardian);
groupRoutes.post(`${child}/revoke`, writes(), requireGroup, requireParticipant, groups.stopParticipant);

// Whatever keeps something about the child asks for the permission as well.
const allowed = [requireGroup, requireParticipant, requireLive, children.requireActive];
groupRoutes.put(`${child}/settings`, writes(), ...allowed, children.setSettings);
groupRoutes.post(`${child}/stories`, writes(), ...allowed, children.assignToChild);
groupRoutes.delete(`${child}/stories/:storyId`, writes(), requireGroup, requireParticipant, children.unassignFromChild);
groupRoutes.get(`${child}/export`, reads(), requireGroup, requireParticipant, requireOwner, children.exportChild);
groupRoutes.post(`${child}/sessions`, writes(), ...allowed, children.createSession);
// The mediated session: a QR code for a device, the panel watching it.
groupRoutes.post(`${child}/passes`, writes(), ...allowed, play.createPass);
groupRoutes.get(`${child}/passes/:passId`, reads(), requireGroup, requireParticipant, play.getPass);
groupRoutes.post(`${child}/passes/:passId/end`, writes(), requireGroup, requireParticipant, play.endByMediator);
const session = `${child}/sessions/:sessionId`;
groupRoutes.get(session, reads(), requireGroup, requireParticipant, children.getSession);
groupRoutes.delete(session, writes(), requireGroup, requireParticipant, requireOwner, children.deleteSession);
// A send every ten seconds is 90 per window for each device in the room.
groupRoutes.post(`${session}/events`, perAccountLimiter(5000, 'SESSION_EVENTS_RATE_LIMIT_MAX'),
  requireGroup, requireParticipant, requireLive, children.addEvents);

// No account here, only the code. One counter for the three. Roomier than the
// one for the code that opens a child's records: a whole school accepting on
// the same evening shares an address, and 57 bits are not guessed either way.
const inviteRoutes = express.Router();
inviteRoutes.use(noStore, perAddressLimiter(200, 'INVITE_RATE_LIMIT_MAX'));
inviteRoutes.post('/view', invites.viewInvite);
inviteRoutes.post('/accept', invites.acceptInvite);
inviteRoutes.post('/decline', invites.declineInvite);

const adminRoutes = express.Router();
adminRoutes.use(noStore, requireAuth, reads(), requireAdmin);
adminRoutes.get('/mediators', admin.listMediators);
adminRoutes.put('/role', admin.setRole);
adminRoutes.post('/groups/:groupId/transfer', admin.transferGroup);

module.exports = { groupRoutes, inviteRoutes, adminRoutes };
