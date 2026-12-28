import { describe, it, expect } from 'vitest';
import { storyIsUnsaved, storyPayload, storySignature, storyToOpen } from './storyDraft';

const scene = (sceneId, more) => ({ sceneId, transitionText: '', durationSeconds: 8, nodeId: `node${sceneId}`, ...more });
const saved = (state, version = 3) => ({ ...state, storySaved: { storyId: state.currentStoryId, version, signature: storySignature(state) } });
const story = saved({ currentStoryId: 'A', storyTitle: 'T', storyDescription: '', storyScenes: [scene('1'), scene('2')] });

describe('whether the story on screen was sent', () => {
  it('knows an added scene, a note, a question and a new title as unsent', () => {
    expect(storyIsUnsaved(story)).toBe(false);
    expect(storyIsUnsaved({ ...story, storyTitle: 'U' })).toBe(true);
    expect(storyIsUnsaved({ ...story, storyScenes: [...story.storyScenes, scene('3')] })).toBe(true);
    expect(storyIsUnsaved({ ...story, storyScenes: [scene('1', { transitionText: 'nota' }), scene('2')] })).toBe(true);
    expect(storyIsUnsaved({ ...story, storyScenes: [scene('1', { interaction: { kind: 'none', next: 'end' } }), scene('2')] })).toBe(true);
  });
  it('does not take an id given on the way for an edit', () => {
    expect(storyIsUnsaved({ ...story, storyScenes: [scene('1', { nodeId: 'other' }), scene('2')] })).toBe(false);
  });
  it('never says one story is unsent because of the scenes of another', () => {
    // Opening B: the store has its id and, until it answers, the scenes of A.
    expect(storyIsUnsaved({ ...story, currentStoryId: 'B' })).toBe(false);
  });
});

describe('which copy to open', () => {
  const edited = { ...story, storyScenes: [scene('2')] };
  it('keeps edits that were never sent, a removed scene included', () => expect(storyToOpen(edited, 'A', 3)).toBe('local'));
  it('lets the server win when it moved on elsewhere', () => expect(storyToOpen(edited, 'A', 4)).toBe('merge'));
  it('takes the server’s when nothing here is unsent, or for another story', () => {
    expect(storyToOpen(story, 'A', 9)).toBe('server');
    expect(storyToOpen(edited, 'B', 3)).toBe('server');
  });
});

describe('the language a story is sent with', () => {
  it('is the one of the scene on the bench, not always English, and is no edit by itself', () => {
    expect(storyPayload({ ...story, narrationLanguage: 'es' }, 'x').metadata.language).toBe('es');
    expect(storyPayload(story, 'x').metadata.language).toBe('pt');
    expect(storyIsUnsaved({ ...story, narrationLanguage: 'fr' })).toBe(false);
  });
});
