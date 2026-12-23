import { useSyncExternalStore } from 'react';
import { create } from 'zustand';
import { DEFAULT_PREFS, PREFS_KEY, cleanPrefs } from '../utils/viewerPrefs';
import { subscribePlayAccess } from '../utils/playAccess';

function read() {
  try {
    return cleanPrefs(JSON.parse(localStorage.getItem(PREFS_KEY)));
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

// During a mediated session: the child's profile, which is not this device's.
let childsOwn = null;

/** The preferences of whoever is watching on this device — utils/viewerPrefs.js. */
export const useViewerPrefs = create((set, get) => {
  const keep = (next) => {
    const prefs = cleanPrefs({ ...get(), ...next });
    // Private browsing can refuse storage; the choice still holds for the visit.
    // A change during a mediated session is the child's, for that session: the
    // device keeps its own, and the mediator is asked afterwards (utils/profileDrift.js).
    if (!childsOwn) {
      try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* not kept */ }
    }
    set(prefs);
  };
  return { ...read(), change: keep, reset: () => keep(childsOwn || DEFAULT_PREFS) };
});

// The child's profile on top of the player's defaults, not of whatever the
// last person left on this device; and the device's own back when it ends.
subscribePlayAccess((access) => {
  if (access) {
    childsOwn = cleanPrefs({ ...DEFAULT_PREFS, ...access.settings });
    useViewerPrefs.setState(childsOwn);
  } else if (childsOwn) {
    childsOwn = null;
    useViewerPrefs.setState(read());
  }
});

const query = () => window.matchMedia?.('(prefers-reduced-motion: reduce)');
const subscribe = (notify) => {
  const media = query();
  media?.addEventListener?.('change', notify);
  return () => media?.removeEventListener?.('change', notify);
};

/** Whether to play calmly: the visitor's choice, or else what the device asks for. */
export function useCalm() {
  const chosen = useViewerPrefs((prefs) => prefs.calm);
  const reduced = useSyncExternalStore(subscribe, () => Boolean(query()?.matches));
  return chosen ?? reduced;
}
