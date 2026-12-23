/** 95 → "1:35", 3700 → "1:01:40". */
export function clock(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  const two = (n) => String(n).padStart(2, '0');
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor(s / 60) % 60;
  return hours ? `${hours}:${two(minutes)}:${two(s % 60)}` : `${minutes}:${two(s % 60)}`;
}

/** The day and the hour, never minutes: the server only keeps the hour, and ":00" would read as exact. */
export function approximateTime(date, language) {
  const say = (options) => new Intl.DateTimeFormat(language, options).format(new Date(date));
  const hour = say({ hour: 'numeric' });
  // Portuguese and Spanish answer a bare "14".
  return `${say({ dateStyle: 'medium' })}, ~${/^\d+$/.test(hour) ? `${Number(hour)}h` : hour}`;
}

export const EVENT_LABELS = {
  scene_started: 'sessionEventSceneStarted',
  scene_completed: 'sessionEventSceneCompleted',
  paused: 'sessionEventPaused',
  resumed: 'sessionEventResumed',
  went_back: 'sessionEventWentBack',
  replayed: 'sessionEventReplayed',
  scene_skipped: 'sessionEventSkipped',
  settings: 'sessionEventSettings',
  interaction_shown: 'sessionEventAsked',
  option_heard: 'sessionEventHeard',
  option_chosen: 'sessionEventChose',
  character_tapped: 'sessionEventTapped',
  reminded: 'sessionEventReminded',
  default_used: 'sessionEventDefault',
  story_completed: 'sessionEventCompleted',
  recording_stopped: 'sessionEventStopped',
  abandoned: 'sessionEventAbandoned',
};

export const OUTCOME_LABELS = {
  story_completed: 'sessionOutcomeCompleted',
  recording_stopped: 'sessionOutcomeStopped',
  abandoned: 'sessionOutcomeAbandoned',
  unfinished: 'sessionOutcomeUnfinished',
};

const CAPTIONS = {
  author: 'prefCaptionsAuthor', subtitle: 'displaySubtitle', bubble: 'displayBubble', none: 'prefCaptionsNone',
};

/**
 * Only what differs from how a story plays untouched — or from the settings
 * before it, when there were any: "calm mode on" says more than six values.
 */
export function describeSettings(settings, before, t, language) {
  const usual = { calm: false, manualAdvance: false, muted: false, speechRate: 1, motionRate: 1, captions: 'author', volume: 1 };
  const was = before || usual;
  const rate = (v) => `${new Intl.NumberFormat(language).format(v)}×`;
  const onOff = (v) => t(v ? 'sessionSettingOn' : 'sessionSettingOff');
  const say = {
    calm: (v) => `${t('prefCalm')}: ${onOff(v)}`,
    manualAdvance: (v) => `${t('prefManual')}: ${onOff(v)}`,
    muted: (v) => `${t('sessionSettingSound')}: ${onOff(!v)}`,
    speechRate: (v) => `${t('prefSpeechRate')}: ${rate(v)}`,
    motionRate: (v) => `${t('prefMotionRate')}: ${rate(v)}`,
    captions: (v) => `${t('prefCaptions')}: ${t(CAPTIONS[v])}`,
    confirmChoice: (v) => `${t('prefConfirmChoice')}: ${onOff(v)}`,
    remindSeconds: (v) => `${t('prefRemind')}: ${v ? t('prefRemindAfter', { seconds: v }) : t('prefRemindOff')}`,
    // Only in a child's profile: a session does not record it.
    volume: (v) => `${t('prefVolume')}: ${Math.round(v * 100)}%`,
  };
  return Object.keys(say)
    .filter((name) => settings?.[name] !== undefined && settings[name] !== was[name])
    .map((name) => say[name](settings[name]));
}

/** Hands the browser a file made here. */
export function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
