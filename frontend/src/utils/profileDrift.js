import { confirmsChoice, remindAfter } from './interactionRules';
import { DEFAULT_PREFS, cleanPrefs } from './viewerPrefs';

const RECORDED = ['calm', 'manualAdvance', 'muted', 'speechRate', 'motionRate', 'captions', 'confirmChoice', 'remindSeconds'];

/**
 * What the session was played with that the child's profile does not say
 * (docs/mediacao.md, section 6: "guardar no perfil?"), from the last settings
 * event, which holds what applied rather than "follow calm mode".
 *
 * The profile is made to say the same: calm left to the device counts as
 * off. The two choices of interactive stories, where the profile leaves them
 * to calm, are what the calm the session played with makes them: turning calm
 * off is one change, not three.
 * The volume is not recorded, so a change to it is not seen here.
 *
 * @returns the changed fields with their new values, {} when nothing changed.
 */
export function profileDrift(profile, events) {
  const played = (events || []).findLast((e) => e.type === 'settings')?.settings;
  if (!played) return {};
  const own = cleanPrefs({ ...DEFAULT_PREFS, ...profile });
  const calm = Boolean(own.calm);
  const playedCalm = typeof played.calm === 'boolean' ? played.calm : calm;
  const expected = {
    ...own, calm, confirmChoice: confirmsChoice(own, playedCalm), remindSeconds: remindAfter(own, playedCalm),
  };
  return Object.fromEntries(RECORDED
    .filter((name) => played[name] !== undefined && played[name] !== expected[name])
    .map((name) => [name, played[name]]));
}

/**
 * The profile with what changed. A choice that matches what calm mode would
 * make it is still written down: it was what the child was given.
 */
export const withDrift = (profile, drift) => cleanPrefs({ ...DEFAULT_PREFS, ...profile, ...drift });
