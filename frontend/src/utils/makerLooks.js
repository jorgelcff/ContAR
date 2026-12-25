// The character left unfinished in the maker (/teste/avatar), and the way back
// from each choice made in it.
import { cleanLook } from './humanLooks';

const DRAFT = 'contar:avatar-draft';

/** Kept in this browser only, so that closing the page does not lose it. */
export function readDraft(storage = globalThis.localStorage) {
  try {
    const kept = JSON.parse(storage.getItem(DRAFT));
    const look = cleanLook(kept?.look);
    return look && { look, name: String(kept.name || '').slice(0, 60) };
  } catch { return null; }
}
export function keepDraft(draft, storage = globalThis.localStorage) {
  try { storage.setItem(DRAFT, JSON.stringify(draft)); } catch { /* A full or blocked storage loses the draft, not the page. */ }
}

/** What was chosen, one step at a time, to go back and forth. */
export const startSteps = (look) => ({ past: [], look, next: [] });
export const step = (steps, look) => ({ past: [...steps.past, steps.look].slice(-60), look, next: [] });
export const undo = (steps) => (steps.past.length ? { past: steps.past.slice(0, -1), look: steps.past.at(-1), next: [steps.look, ...steps.next] } : steps);
export const redo = (steps) => (steps.next.length ? { past: [...steps.past, steps.look], look: steps.next[0], next: steps.next.slice(1) } : steps);
