const User = require('../models/User');
const Group = require('../models/Group');
const Participant = require('../models/Participant');
const { mayMediate, mayAdminister } = require('../config/roles');

/**
 * Who gets into a group (docs/mediacao.md, section 8). All of it MUST come after
 * requireAuth, and all of it reads the database: the token is a week old, and
 * taking someone out has to work now.
 *
 * Whoever may not see something is told it does not exist. "Forbidden" would
 * confirm that the child is there; it is kept for members of the group asking
 * for what only its owner may do.
 */
const NOT_FOUND = { error: 'Not found' };

const account = (req) => User.findById(req.user.userId).select('name email emailVerified role').lean();

/** For routes about no group in particular. */
async function requireMediator(req, res, next) {
  req.account = await account(req);
  if (!mayMediate(req.account)) return res.status(403).json({ error: 'This account is not a mediator' });
  return next();
}

async function requireGroup(req, res, next) {
  const [user, group] = await Promise.all([
    account(req),
    Group.findOne({ groupId: String(req.params.groupId), 'mediators.userId': req.user.userId }).lean(),
  ]);
  if (!group || !mayMediate(user)) return res.status(404).json(NOT_FOUND);
  req.account = user;
  req.group = group;
  req.isOwner = group.ownerId === req.user.userId;
  return next();
}

/** Looked up inside the group, so an id from another one is not found. */
async function requireParticipant(req, res, next) {
  req.participant = await Participant.findOne({
    participantId: String(req.params.participantId), groupId: req.group.groupId,
  }).lean();
  if (!req.participant) return res.status(404).json(NOT_FOUND);
  return next();
}

function requireOwner(req, res, next) {
  if (!req.isOwner) return res.status(403).json({ error: 'Only the owner of the group can do this' });
  return next();
}

/** For whatever adds something. Leaving and erasing stay possible. */
function requireLive(req, res, next) {
  if (req.group.frozenAt) return res.status(409).json({ error: 'This group is suspended' });
  return next();
}

async function requireAdmin(req, res, next) {
  if (!mayAdminister(await account(req))) return res.status(403).json({ error: 'Not an administrator' });
  return next();
}

module.exports = { requireMediator, requireGroup, requireParticipant, requireOwner, requireLive, requireAdmin, NOT_FOUND };
