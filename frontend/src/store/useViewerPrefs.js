import { useSyncExternalStore } from 'react';
import { create } from 'zustand';
import { DEFAULT_PREFS, PREFS_KEY, cleanPrefs } from '../utils/viewerPrefs';

function read() {
  try {
    return cleanPrefs(JSON.parse(localStorage.getItem(PREFS_KEY)));
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

/** The preferences of whoever is watching on this device — utils/viewerPrefs.js. */
export const useViewerPrefs = create((set, get) => {
  const keep = (next) => {
    const prefs = cleanPrefs({ ...get(), ...next });
    // Private browsing can refuse storage; the choice still holds for the visit.
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* not kept */ }
    set(prefs);
  };
  return { ...read(), change: keep, reset: () => keep(DEFAULT_PREFS) };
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
