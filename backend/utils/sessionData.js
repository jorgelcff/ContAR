const { EVENT_TYPES, FINAL_EVENTS, INTERACTION_EVENTS } = require('../models/Session');

const MAX_SECONDS = 12 * 60 * 60;
const MAX_SCENE = 999;
const MAX_EVENTS = 3000;

const rate = (v) => typeof v === 'number' && v >= 0.5 && v <= 1.5;
const flag = (v) => typeof v === 'boolean';
/** The only settings kept. The volume is left out: it answers no question. */
const SETTINGS = {
  calm: flag,
  manualAdvance: flag,
  muted: flag,
  speechRate: rate,
  motionRate: rate,
  captions: (v) => ['author', 'subtitle', 'bubble', 'none'].includes(v),
  // Interactive stories. Absent means "follow calm mode", which is not stored.
  confirmChoice: flag,
  remindSeconds: (v) => [0, 10, 20, 40].includes(v),
};

/** What a child's profile keeps: the same, and the volume, which is there to be applied. */
const PROFILE = { ...SETTINGS, volume: (v) => typeof v === 'number' && v >= 0 && v <= 1 };

const only = (fields, from) => Object.fromEntries(
  Object.entries(fields).filter(([name, valid]) => valid(from?.[name])).map(([name]) => [name, from[name]]),
);
const cleanProfile = (settings) => only(PROFILE, settings);

// The ids of utils/storyGraph.js, for scenes and options alike.
const NODE_RE = /^[a-z0-9]{4,12}$/;
const WITH_OPTION = ['option_heard', 'option_chosen', 'default_used'];

/**
 * One event as it may be stored, or null. Built from the known fields rather
 * than checked and passed on: anything else a client sends goes nowhere.
 */
function cleanEvent(raw) {
  if (!raw || !EVENT_TYPES.includes(raw.type)) return null;
  const whole = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;
  if (!whole(raw.scene, MAX_SCENE) || !whole(raw.t, MAX_SECONDS)) return null;
  const event = { type: raw.type, scene: raw.scene, t: raw.t };
  if (raw.type === 'settings') event.settings = only(SETTINGS, raw.settings);
  // A scene saved before node ids existed has none: the event still counts.
  if (NODE_RE.test(raw.node || '')) event.node = raw.node;
  if (INTERACTION_EVENTS.includes(raw.type) && !event.node) return null;
  if (WITH_OPTION.includes(raw.type)) {
    if (!NODE_RE.test(raw.optionId || '')) return null;
    event.optionId = raw.optionId;
  }
  if (raw.type === 'interaction_shown') {
    if (!['tap', 'choice', 'yesno'].includes(raw.kind) || !whole(raw.count, 3)) return null;
    Object.assign(event, { kind: raw.kind, count: raw.count });
  }
  return event;
}

const isFinal = (event) => FINAL_EVENTS.includes(event?.type);
const isInteraction = (event) => INTERACTION_EVENTS.includes(event?.type);

/** How it ended. 'unfinished': no last word arrived — the browser died or the connection dropped. */
function outcome(events) {
  const last = events[events.length - 1];
  return isFinal(last) ? last.type : 'unfinished';
}

const seconds = (session) => Math.round((session.endedAt - session.startedAt) / 1000);

function summary(session) {
  return {
    sessionId: session._id,
    storyId: session.storyId,
    participantCode: session.participantCode,
    mode: session.mode,
    appVersion: session.appVersion,
    startedAt: session.startedAt,
    durationSeconds: seconds(session),
    scenesCompleted: new Set(session.events.filter((e) => e.type === 'scene_completed').map((e) => e.scene)).size,
    outcome: outcome(session.events),
  };
}

const withEvents = (session) => ({ ...summary(session), events: session.events });

/** The scene that comes up most, or null. A tie goes to the more recent session. */
function mostFrequent(places) {
  const counts = new Map();
  for (const { storyId, scene } of places) {
    const key = `${storyId} ${scene}`;
    counts.set(key, { storyId, scene, count: (counts.get(key)?.count || 0) + 1 });
  }
  return [...counts.values()].reduce((best, place) => (place.count > (best?.count || 0) ? place : best), null);
}

/**
 * Where a child is, told as what happened and no more: no score, nothing to
 * compare with another child (docs/mediacao.md, section 6).
 *
 * @param sessions  newest first
 */
function progress(sessions, titleOf) {
  const places = (type) => mostFrequent(sessions.flatMap(({ storyId, events }) => (
    events.filter((e) => e.type === type).map(({ scene }) => ({ storyId, scene })))));
  const titled = (place) => place && { ...place, storyTitle: titleOf(place.storyId) };
  return {
    sessions: sessions.length,
    storiesCompleted: new Set(sessions.filter((s) => outcome(s.events) === 'story_completed').map((s) => s.storyId)).size,
    pausedMostAt: titled(places('paused')),
    leftMostAt: titled(places('abandoned')),
  };
}

/** One row per event. Every value is a number or comes from a closed list, so none can be a formula. */
function toCsv(sessions) {
  const names = Object.keys(SETTINGS);
  // node and option are ids (letters and digits only), never an option's words.
  const head = ['session', 'participant', 'story', 'started_at', 'duration_s', 'mode', 'app_version', 'outcome',
    'event', 'scene', 't_s', ...names, 'node', 'option', 'kind', 'options'];
  const rows = sessions.flatMap((s) => {
    const own = [s._id, s.participantCode, s.storyId, s.startedAt.toISOString(), seconds(s), s.mode, s.appVersion, outcome(s.events)];
    return s.events.map((e) => [...own, e.type, e.scene + 1, e.t, ...names.map((n) => e.settings?.[n] ?? ''),
      e.node ?? '', e.optionId ?? '', e.kind ?? '', e.count ?? '']);
  });
  return [head, ...rows].map((row) => row.join(',')).join('\r\n');
}

module.exports = { MAX_EVENTS, cleanEvent, cleanProfile, isFinal, isInteraction, outcome, progress, summary, withEvents, toCsv };
