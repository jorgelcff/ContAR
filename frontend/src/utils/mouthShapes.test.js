import { describe, expect, it } from 'vitest';
import { MouthShapes, mouthKind, plainName, shapesFor, soundAt } from './mouthShapes';

const face = (names) => {
  const mesh = { morphTargetInfluences: names.map(() => 0) };
  const opened = [];
  return { mesh, opened, _morphTargets: names.map((name, index) => ({ name, mesh, index })), setMouthOpen: (v) => opened.push(v) };
};
const AVATURN = ['mouthOpen', 'jawOpen', 'mouthFunnel', 'mouthPucker', 'viseme_aa', 'viseme_PP', 'viseme_O', 'eyeBlinkLeft'];

describe('mouth shapes', () => {
  it('tells what a face can do from its shapes’ names', () => {
    expect(mouthKind(AVATURN)).toBe('visemes');
    expect(mouthKind(['jawOpen', 'mouthFunnel', 'mouthPucker', 'mouthClose'])).toBe('arkit');
    expect(mouthKind(['h_expressions.AE_AA_h', 'h_expressions.MPB_Up_h', 'h_expressions.AO_a_h'])).toBe('valid');
    // Rocketbox brings ARKit's shapes too; its own are one per sound.
    expect(mouthKind(['jawOpen', 'mouthFunnel', 'mouthPucker', 'AA_VI_10_aa', 'AA_VI_01_PP', 'AA_VI_13_O'])).toBe('rocketbox');
    expect(mouthKind(['eyeBlinkLeft'])).toBe('jaw');
    expect(plainName('h_teeth.t_FV_h')).toBe('FV');
    expect(plainName('tongueOut')).toBe('tongueOut');
  });

  it('knows the sound at each moment, and silence outside them', () => {
    const cues = [{ start: 0.1, end: 0.2, value: 'B' }, { start: 0.2, end: 0.4, value: 'a' }];
    expect([0, 0.1, 0.25, 0.4].map((t) => soundAt(cues, t))).toEqual(['X', 'B', 'A', 'X']);
  });

  it('shuts the lips for a soft "p" as for a loud one, and shades a vowel', () => {
    expect(shapesFor('visemes', 'B', 0)).toEqual(shapesFor('visemes', 'B', 1));
    expect(shapesFor('visemes', 'A', 0).viseme_aa).toBeLessThan(shapesFor('visemes', 'A', 1).viseme_aa);
  });

  it('goes from one shape to the next, leaving neither the last nor a blink behind', () => {
    const lip = face(AVATURN);
    lip.mesh.morphTargetInfluences[7] = 0.3;
    const mouth = new MouthShapes(lip);
    for (let i = 0; i < 30; i++) mouth.update(1 / 60, 'A');
    expect(lip.mesh.morphTargetInfluences[4]).toBeGreaterThan(0.8);
    for (let i = 0; i < 6; i++) mouth.update(1 / 60, 'B'); // 0.1 s, a "p"
    expect(lip.mesh.morphTargetInfluences[4]).toBeLessThan(0.05);
    expect(lip.mesh.morphTargetInfluences[5]).toBeGreaterThan(0.9);
    // One shape per sound: opening the jaw as well would open it twice.
    expect(lip.mesh.morphTargetInfluences[0]).toBe(0);
    expect(lip.mesh.morphTargetInfluences[7]).toBe(0.3);
  });

  it('moves the jaw by the sound on a face without shapes', () => {
    const lip = face([]);
    const mouth = new MouthShapes(lip);
    for (let i = 0; i < 30; i++) mouth.update(1 / 60, 'A');
    expect(lip.opened.at(-1)).toBeGreaterThan(0.9);
    for (let i = 0; i < 10; i++) mouth.update(1 / 60, 'B');
    expect(lip.opened.at(-1)).toBeLessThan(0.05);
  });
});
