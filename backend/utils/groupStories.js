const Group = require('../models/Group');
const Participant = require('../models/Participant');
const Story = require('../models/Story');
const User = require('../models/User');
const { mayMediate } = require('../config/roles');

/**
 * A story reaches a group while it is public, or while whoever wrote it is one
 * of the mediators. A story made for one child can carry the child's name, so
 * using it in a group must not take publishing it.
 */
const reaches = (group, story) => Boolean(story)
  && (story.isPublic || group.mediators.some((m) => m.userId === story.ownerId));

/** By id. A story that no longer reaches the group keeps its place, without its title. */
async function storiesOf(group, storyIds) {
  const found = await Story.find({ storyId: { $in: storyIds } })
    .select('storyId ownerId isPublic metadata.title scenes.sceneId').lean();
  const byId = new Map(found.map((s) => [s.storyId, s]));
  return new Map(storyIds.map((storyId) => {
    const story = byId.get(storyId);
    const available = reaches(group, story);
    return [storyId, {
      storyId,
      available,
      title: available ? story.metadata?.title || '' : '',
      sceneCount: available ? story.scenes.length : 0,
    }];
  }));
}

/** May this account open one of these drafts because it was assigned in a group they share with its author? */
async function mayOpenThroughGroup(userId, ownerId, storyIds) {
  if (!userId || !storyIds.length) return false;
  const groups = await Group.find({ 'mediators.userId': { $all: [userId, ownerId] } }).select('groupId stories').lean();
  if (!groups.length) return false;
  const assigned = groups.some((g) => (g.stories || []).some((id) => storyIds.includes(id)))
    || await Participant.exists({ groupId: { $in: groups.map((g) => g.groupId) }, stories: { $in: storyIds } });
  // The role last: it is almost never the reason, and it costs a query.
  return Boolean(assigned) && mayMediate(await User.findById(userId).select('email emailVerified role').lean());
}

/** A story that is gone is not assigned to anyone. */
async function unassignEverywhere(storyId) {
  await Group.updateMany({ stories: storyId }, { $pull: { stories: storyId } });
  await Participant.updateMany({ stories: storyId }, { $pull: { stories: storyId } });
}

module.exports = { reaches, storiesOf, mayOpenThroughGroup, unassignEverywhere };
