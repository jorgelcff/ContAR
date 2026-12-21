const Group = require('../models/Group');
const Invite = require('../models/Invite');
const User = require('../models/User');
const { noteGroup } = require('../utils/sessionRetention');

/**
 * Who may be a mediator, and what becomes of the groups of someone who no longer
 * is. An admin sees people and how many groups they have: no group name, no
 * child, no guardian.
 */
const person = (user) => ({ userId: String(user._id), name: user.name, email: user.email });

// GET /api/admin/mediators
async function listMediators(_req, res) {
  const [mediators, counts, suspended] = await Promise.all([
    User.find({ role: 'mediator' }).select('name email').sort({ email: 1 }).lean(),
    Group.aggregate([{ $group: { _id: '$ownerId', n: { $sum: 1 } } }]),
    Group.find({ frozenAt: { $ne: null } }).select('groupId ownerId mediators.userId frozenAt').lean(),
  ]);
  const involved = await User.find({ _id: { $in: suspended.flatMap((g) => g.mediators.map((m) => m.userId)) } })
    .select('name email').lean();
  const byId = new Map(involved.map((u) => [String(u._id), person(u)]));
  const owned = new Map(counts.map((c) => [c._id, c.n]));
  return res.json({
    mediators: mediators.map((u) => ({ ...person(u), groups: owned.get(String(u._id)) || 0 })),
    suspendedGroups: suspended.map((g) => ({
      groupId: g.groupId,
      since: g.frozenAt,
      owner: byId.get(g.ownerId) || null,
      candidates: g.mediators.filter((m) => m.userId !== g.ownerId).map((m) => byId.get(m.userId)).filter(Boolean),
    })),
  });
}

// PUT /api/admin/role — { email, role }
async function setRole(req, res) {
  const role = req.body?.role;
  if (!['author', 'mediator'].includes(role)) return res.status(400).json({ error: 'Invalid role' });
  const email = String(req.body.email || '').trim().toLowerCase();
  const user = await User.findOneAndUpdate(
    { email },
    { $set: { role, roleChangedAt: new Date(), roleChangedBy: req.user.userId } },
    { returnDocument: 'after' },
  ).lean();
  if (!user) return res.status(404).json({ error: 'No account with this email' });
  const userId = String(user._id);
  if (role === 'mediator') {
    await Group.updateMany({ ownerId: userId }, { $set: { frozenAt: null } });
  } else {
    await Group.updateMany({ ownerId: userId, frozenAt: null }, { $set: { frozenAt: new Date() } });
    // Out of everyone else's, so no guardian is shown someone who has no access.
    await Group.updateMany({ ownerId: { $ne: userId } }, { $pull: { mediators: { userId } } });
    await Group.updateMany({ transferTo: userId }, { $set: { transferTo: '' } });
    await Invite.deleteMany({ invitedBy: userId });
  }
  await noteGroup(undefined, 'admin', 'role_changed', { actorId: req.user.userId, subjectId: userId });
  return res.json({ ...person(user), role });
}

// POST /api/admin/groups/:groupId/transfer — { userId }. Only a suspended group,
// and only to someone already in it.
async function transferGroup(req, res) {
  const userId = String(req.body?.userId || '');
  const groupId = String(req.params.groupId);
  const group = await Group.findOne({ groupId, frozenAt: { $ne: null }, 'mediators.userId': userId }).lean();
  if (!group || group.ownerId === userId) return res.status(404).json({ error: 'Not found' });
  await Group.updateOne({ groupId, ownerId: group.ownerId }, {
    $set: { ownerId: userId, frozenAt: null, transferTo: '' },
    $pull: { mediators: { userId: group.ownerId } },
  });
  await noteGroup(groupId, 'admin', 'group_transferred', { actorId: req.user.userId, subjectId: userId });
  return res.json({ transferred: true });
}

module.exports = { listMediators, setRole, transferGroup };
