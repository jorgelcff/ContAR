/**
 * Gives every story saved before interactive stories a node id per scene and
 * writes down that it is linear (docs/historias-interativas.md, section 2).
 *
 *   node scripts/migrate-story-flow.js --dry-run   # how many it would change
 *   node scripts/migrate-story-flow.js             # changes them
 *
 * Safe to run twice: a story that already has both is left alone. It changes
 * no link, no scene, no order and no count. Stories it has not reached yet
 * still play: a story without a flow reads as linear.
 */
require('dotenv').config();
const mongoose = require('mongoose');
const { migrateStories } = require('../utils/storyMigration');

(async () => {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('MONGODB_URI is not set: nothing to connect to.');
    process.exit(1);
  }
  const dryRun = process.argv.includes('--dry-run');
  await mongoose.connect(uri);
  const { checked, changed } = await migrateStories({ dryRun });
  console.log(`${checked} stories checked, ${changed} ${dryRun ? 'would change' : 'changed'}.`);
  await mongoose.disconnect();
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
