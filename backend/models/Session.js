const crypto = require('crypto');
const mongoose = require('mongoose');

/** Nothing comes after one of these. */
const FINAL_EVENTS = ['story_completed', 'recording_stopped', 'abandoned'];
/**
 * What a child chose or tapped in a story with questions
 * (docs/historias-interativas.md, section 7). Kept only under a consent that
 * names it (term 1.1 or 2.1): see Session.recordsChoices.
 */
const INTERACTION_EVENTS = ['interaction_shown', 'option_heard', 'option_chosen', 'character_tapped', 'reminded', 'default_used'];
const EVENT_TYPES = [
  'scene_started', 'scene_completed', 'paused', 'resumed', 'went_back', 'replayed', 'scene_skipped', 'settings',
  ...INTERACTION_EVENTS,
  ...FINAL_EVENTS,
];

const EventSchema = new mongoose.Schema({
  type: { type: String, enum: EVENT_TYPES, required: true },
  scene: { type: Number, required: true },
  // Seconds since the start, never a time of day.
  t: { type: Number, required: true },
  settings: { type: mongoose.Schema.Types.Mixed, default: undefined },
  // The scene in the story's graph, which a position cannot say once a story
  // branches. Ids only: the words of an option can hold a family's names.
  node: { type: String, default: undefined },
  optionId: { type: String, default: undefined },
  kind: { type: String, default: undefined },
  count: { type: Number, default: undefined },
}, { _id: false });

/** One child, one story, one sitting — only ever created under an active Consent. */
const SessionSchema = new mongoose.Schema({
  // Not an ObjectId: that carries the second it was made in, which is exactly
  // what rounding startedAt to the hour is there to leave out.
  _id: { type: String, default: () => crypto.randomUUID() },
  // One account's, or a group's (docs/mediacao.md).
  ownerId: { type: String, default: undefined },
  groupId: { type: String, default: undefined },
  participantId: { type: String, default: undefined, index: true },
  storyId: { type: String, required: true },
  participantCode: { type: String, required: true },
  consentId: { type: String, required: true, index: true },
  mode: { type: String, enum: ['browser', 'ar'], required: true },
  appVersion: { type: String, default: '' },
  // The story's version when the session began: what each option meant then
  // (docs/historias-interativas.md, section 7). Missing on older sessions.
  storyVersion: { type: Number, default: undefined },
  // Whether the consent covers choices and taps (term 1.1 or 2.1). Decided
  // once, at the start: the events of one session follow one rule.
  recordsChoices: { type: Boolean, default: false },
  startedAt: { type: Date, required: true },
  // startedAt plus how long it lasted, so it is as approximate as the start.
  endedAt: { type: Date, required: true },
  events: { type: [EventSchema], default: [] },
  expiresAt: { type: Date, required: true },
});

SessionSchema.index({ ownerId: 1, storyId: 1, startedAt: -1 });
SessionSchema.index({ ownerId: 1, participantCode: 1 });
// Mongo deletes them by itself: a retention promise that needs someone to
// remember to run a script is not one.
SessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('Session', SessionSchema);
module.exports.EVENT_TYPES = EVENT_TYPES;
module.exports.FINAL_EVENTS = FINAL_EVENTS;
module.exports.INTERACTION_EVENTS = INTERACTION_EVENTS;
