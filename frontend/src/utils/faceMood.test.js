import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import i18n from '../i18n';
import '../i18nStage';
import { FACES, FaceMood, faceOf, moodFor, MOODS } from './faceMood';
import { dialogueFromContent, storedSecond } from './dialogueDraft';

const server = createRequire(import.meta.url)('../../../backend/utils/face.js');

describe('the face an author chooses', () => {
  it('is one of a list the server knows, each with a picture and a name', () => {
    expect(server.FACES).toEqual(FACES.map((f) => f.id));
    for (const { id, picture, labelKey } of FACES) {
      expect(id === 'neutral' || MOODS.includes(id), id).toBe(true);
      expect(existsSync(`public${picture}`), picture).toBe(true);
      for (const lng of ['pt', 'en', 'es', 'fr']) expect(i18n.exists(labelKey, { lng, fallbackLng: [] }), `${labelKey} ${lng}`).toBe(true);
    }
  });

  it('wins over the pose; without one the pose keeps its own', () => {
    expect(moodFor('wave', '')).toBe('warmth');
    expect(moodFor('wave', 'sadness')).toBe('sadness');
    expect(moodFor('happy', 'neutral')).toBe(null);
    expect(moodFor('idle', '')).toBe(null);
  });

  it('is read from a saved character, also from what a VRM scene had', () => {
    expect(faceOf({ face: 'joy' })).toBe('joy');
    expect(faceOf({ face: 'evil' })).toBe('');
    expect(faceOf({ vrmExpression: 'relaxed' })).toBe('warmth');
    expect(faceOf(undefined)).toBe('');
  });

  it('goes and comes back with the second character', () => {
    const second = { modelUrl: 'https://a/b.glb', posePreset: 'wave', face: 'worry', transform: {} };
    expect(storedSecond(second).face).toBe('worry');
    expect(dialogueFromContent({ avatar2: storedSecond(second) }).second.face).toBe('worry');
    expect(storedSecond({ ...second, face: '' })).not.toHaveProperty('face');
  });
});

describe('what each face can show', () => {
  it('is nothing without shapes', () => {
    expect(new FaceMood([]).moods).toEqual([]);
  });

  it('is what a VRM has expressions for, moved by their own shapes', () => {
    const mesh = { morphTargetInfluences: [0, 0, 0] };
    const vrm = { expressionManager: { expressions: [
      { expressionName: 'happy', binds: [{ primitives: [mesh], index: 1, weight: 0.5 }] },
      { expressionName: 'aa', binds: [{ primitives: [mesh], index: 2, weight: 1 }] },
      { expressionName: 'sad', binds: [{ material: {} }] },
    ] } };
    const face = new FaceMood([], vrm);
    expect(face.moods).toEqual(['joy', 'warmth']);
    face.set('joy');
    for (let i = 0; i < 120; i += 1) face.update(1 / 60);
    expect(mesh.morphTargetInfluences[1]).toBeCloseTo(0.45, 2);
    expect(mesh.morphTargetInfluences[2]).toBe(0);
    expect(face.shown).toBe('joy');
    // Wiped by whoever moves the mouth, it is not shown, whatever was chosen.
    mesh.morphTargetInfluences.fill(0);
    expect(face.shown).toBe(null);
  });
});
