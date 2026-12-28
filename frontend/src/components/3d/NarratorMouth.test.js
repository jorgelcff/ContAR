import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { DEFAULT_LIP_SYNC_CONFIG, NarratorMouth } from './NarratorMouth';
import { isPseudoJawRig, resolveJawBones } from './jawBones';

const bone = (name) => Object.assign(new THREE.Bone(), { name });

/** An analyser hearing a wave of this height, 0 to 1. */
const hearing = (loud) => ({
  frequencyBinCount: 64, fftSize: 128, context: { sampleRate: 48000 },
  getByteTimeDomainData: (a) => a.forEach((_, i) => { a[i] = 128 + (i % 2 ? 1 : -1) * loud * 127; }),
  getByteFrequencyData: (a) => a.fill(loud * 255),
});

function stage(...names) {
  const model = new THREE.Group();
  names.forEach((n) => model.add(bone(n)));
  const jawBones = resolveJawBones(model, '');
  const mood = { lift: vi.fn(), lay: vi.fn() };
  const mouth = new NarratorMouth();
  const run = (frames, more) => {
    for (let i = 0; i < frames; i += 1) {
      mouth.frame({ delta: 1 / 60, actor: { mood }, lipSync: null, jawBones, config: DEFAULT_LIP_SYNC_CONFIG, audioUrl: '', speaking: true, time: 0, ...more });
    }
    return Math.abs(jawBones[0].rotation.x);
  };
  return { jawBones, mood, mouth, run };
}

describe('the mouth of the narrator', () => {
  it('opens with the voice, and shuts once it stops', () => {
    const { run } = stage('Head', 'Jaw');
    expect(run(30, { analyser: hearing(0.5) })).toBeGreaterThan(0.05);
    expect(run(1, { analyser: null })).toBe(0);
  });

  it('stays shut while the second character speaks', () => {
    const { run, mouth } = stage('Jaw');
    expect(run(30, { analyser: hearing(0.5), secondSpeaks: true })).toBe(0);
    expect(mouth.seen.mouthOpen).toBe(0);
  });

  it('takes the feeling off the face before writing on it, and puts it back', () => {
    const { run, mood } = stage('Jaw');
    run(1, { analyser: hearing(0.5) });
    expect(mood.lift.mock.invocationCallOrder[0]).toBeLessThan(mood.lay.mock.invocationCallOrder[0]);
  });
});

describe('which bone opens the mouth', () => {
  it('is the jaw, or the head and neck, held back, when there is none', () => {
    expect(isPseudoJawRig(stage('Head', 'Jaw').jawBones)).toBe(false);
    const { jawBones } = stage('Neck', 'Head');
    expect(jawBones.map((b) => b.name)).toEqual(['Head', 'Neck']);
    expect(isPseudoJawRig(jawBones)).toBe(true);
  });

  it('is the one the author named, when they did', () => {
    const model = new THREE.Group();
    model.add(bone('Jaw'), bone('Chin_01'));
    expect(resolveJawBones(model, 'Chin_01').map((b) => b.name)).toEqual(['Chin_01']);
  });
});
