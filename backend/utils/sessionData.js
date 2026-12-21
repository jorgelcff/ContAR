const { EVENT_TYPES, FINAL_EVENTS } = require('../models/Session');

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
};

/**
 * One event as it may be stored, or null. Built from the known fields rather
 * than checked and passed on: anything else a client sends goes nowhere.
 */
function cleanEvent(raw) {
  if (!raw || !EVENT_TYPES.includes(raw.type)) return null;
  const whole = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;
  if (!whole(raw.scene, MAX_SCENE) || !whole(raw.t, MAX_SECONDS)) return null;
  const event = { type: raw.type, scene: raw.scene, t: raw.t };
  if (raw.type === 'settings') {
    event.settings = {};
    for (const [name, valid] of Object.entries(SETTINGS)) {
      if (valid(raw.settings?.[name])) event.settings[name] = raw.settings[name];
    }
  }
  return event;
}

const isFinal = (event) => FINAL_EVENTS.includes(event?.type);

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

/** One row per event. Every value is a number or comes from a closed list, so none can be a formula. */
function toCsv(sessions) {
  const names = Object.keys(SETTINGS);
  const head = ['session', 'participant', 'story', 'started_at', 'duration_s', 'mode', 'app_version', 'outcome',
    'event', 'scene', 't_s', ...names];
  const rows = sessions.flatMap((s) => {
    const own = [s._id, s.participantCode, s.storyId, s.startedAt.toISOString(), seconds(s), s.mode, s.appVersion, outcome(s.events)];
    return s.events.map((e) => [...own, e.type, e.scene + 1, e.t, ...names.map((n) => e.settings?.[n] ?? '')]);
  });
  return [head, ...rows].map((row) => row.join(',')).join('\r\n');
}

module.exports = { MAX_EVENTS, cleanEvent, isFinal, summary, withEvents, toCsv };
