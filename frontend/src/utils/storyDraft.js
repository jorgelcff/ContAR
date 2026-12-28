import { forSave } from './interactionDraft';
import { normalizeAdvanceOn } from './sceneAdvance';
import { baseLanguage } from './narration';

/**
 * The story as it is sent, and whether what is on screen has been sent.
 *
 * Scenes were saved on their own and the story was not: its order, notes and
 * questions waited for "Update story" under a badge that said "Saved". Measured
 * on 2026-12-27: five scenes and a question on screen, none on the server, and
 * a note gone after a reload.
 */
export function storyPayload({ currentStoryId, storyTitle, storyDescription, storyScenes, narrationLanguage }, untitled) {
  return {
    storyId: currentStoryId || undefined,
    metadata: { title: storyTitle || untitled, description: storyDescription || '', language: baseLanguage(narrationLanguage) || 'pt' },
    scenes: (storyScenes || []).map((item, index) => ({
      sceneId: item.sceneId,
      order: index,
      transitionText: item.transitionText || '',
      durationSeconds: Number(item.durationSeconds) || 0,
      advanceOn: normalizeAdvanceOn(item.advanceOn),
      markerUrl: item.markerUrl || '',
      nodeId: item.nodeId || '',
      ...(forSave(item.interaction) && { interaction: forSave(item.interaction) }),
    })),
  };
}

/** What tells two states of a story apart. Ids given on the way are not an edit. */
export function storySignature(state) {
  // The language is the one of the scene on the bench: going to another scene is
  // no edit. Fixed at what it always was, or every story saved before would look unsent.
  const { storyId, metadata: { title, description }, scenes } = storyPayload(state, '');
  const metadata = { title, description, language: 'en' };
  const linked = new Set(scenes.flatMap((s) => [s.interaction?.next, ...(s.interaction?.options || []).map((o) => o.next)]).filter(Boolean));
  return JSON.stringify([storyId, metadata, scenes.map((s) => ({ ...s, nodeId: linked.has(s.nodeId) ? s.nodeId : '' }))]);
}

/** Has the author changed the story since it was last sent or read? */
export function storyIsUnsaved(state) {
  // Another story's record says nothing: while one story opens, the store holds
  // its id and still the scenes of the one before, which must not be sent as its own.
  if (!state.currentStoryId || state.storySaved?.storyId !== state.currentStoryId) return false;
  return state.storySaved.signature !== storySignature(state);
}

/**
 * Which story to show when the editor opens one this browser already holds.
 * 'local': edits never sent, over the very version the server still has.
 * 'merge': edits never sent, but the server moved on; its copy wins, and only
 * scenes it does not know are added. 'server': nothing here is newer.
 */
export function storyToOpen(state, storyId, version) {
  if (state.currentStoryId !== storyId || !state.storyScenes?.length) return 'server';
  // From before this was recorded: as it was done then.
  if (state.storySaved?.storyId !== storyId) return 'merge';
  if (!storyIsUnsaved(state)) return 'server';
  return state.storySaved.version === version ? 'local' : 'merge';
}
