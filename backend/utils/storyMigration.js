const Story = require('../models/Story');
const { sanitizeNodes, flowOf } = require('./storyGraph');

/**
 * What a story saved before the graph existed needs: a node id on every entry
 * and its flow written down. null when it has both. Nothing else changes: not
 * the order, not the scenes, not the counts, not the version (which counts
 * the author's saves, and this is not one).
 */
function planMigration(story) {
  const scenes = story.scenes || [];
  if (story.flow && scenes.every((s) => s.nodeId)) return null;
  const nodes = sanitizeNodes(scenes.map((s) => ({ ...s })));
  return {
    // An entry that had no interaction gets none written: "none" is what a
    // missing one already means.
    scenes: nodes.map(({ interaction, ...entry }, i) => (scenes[i].interaction ? { ...entry, interaction } : entry)),
    flow: story.flow || flowOf(nodes),
  };
}

/** Every story that needs it, or with dryRun a count of them. */
async function migrateStories({ dryRun = true } = {}) {
  let checked = 0;
  let changed = 0;
  for await (const story of Story.find({}).select('storyId flow version scenes').lean().cursor()) {
    checked += 1;
    const plan = planMigration(story);
    if (!plan) continue;
    changed += 1;
    if (!dryRun) {
      // Only if the author has not saved it since it was read: every save
      // moves the version. Through the driver, so the filter is not reshaped
      // by the schema's defaults.
      await Story.collection.updateOne(
        { storyId: story.storyId, version: story.version ?? { $exists: false } },
        { $set: { scenes: plan.scenes, flow: plan.flow } },
      );
    }
  }
  return { checked, changed, dryRun };
}

module.exports = { planMigration, migrateStories };
