import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { AvatarActor } from './AvatarActor';
import { DialogueStage } from './DialogueStage';
import { rigged } from './testRig';

vi.mock('../../utils/animationLibrary', async (real) => ({
  ...(await real()),
  loadClipsForPresets: vi.fn(async () => []),
}));

/** A loader that answers at once with a fresh rig, or fails for "bad" URLs. */
function fakeLoader() {
  const calls = [];
  return {
    calls,
    load(url, onLoad, _progress, onError) {
      calls.push(url);
      if (url.includes('bad')) onError(new Error('404'));
      else onLoad(rigged());
    },
  };
}

function stageWithPrimary() {
  const parent = new THREE.Group();
  const loader = fakeLoader();
  const settled = [];
  const place = vi.fn((model) => { model.position.set(1, 0, 0); });
  const stage = new DialogueStage({ parent, loader, place, onSettled: (url, ok) => settled.push([url, ok]) });
  const primaryGltf = rigged();
  parent.add(primaryGltf.scene);
  const primary = new AvatarActor(primaryGltf, { model: primaryGltf.scene });
  return { parent, loader, settled, place, stage, primary };
}

const headYawOf = (actor) => actor.headYaw;

describe('DialogueStage', () => {
  it('loads the second character once, places it and reports it settled', () => {
    const { parent, loader, settled, place, stage } = stageWithPrimary();
    stage.setSecond({ modelUrl: ' https://x/b.glb ', posePreset: 'wave' });
    stage.setSecond({ modelUrl: 'https://x/b.glb', posePreset: 'wave' });
    expect(loader.calls).toEqual(['https://x/b.glb']);
    expect(settled).toEqual([['https://x/b.glb', true]]);
    expect(stage.model.parent).toBe(parent);
    expect(place).toHaveBeenCalled();
    expect(stage.model.position.x).toBe(1);
  });

  it('reports a model that fails too, so the story is not held forever', () => {
    const { settled, stage } = stageWithPrimary();
    stage.setSecond({ modelUrl: 'https://x/bad.glb' });
    expect(settled).toEqual([['https://x/bad.glb', false]]);
    expect(stage.model).toBeNull();
  });

  it('puts the listener in idle, turns its head and rings whoever speaks', () => {
    const { parent, stage, primary } = stageWithPrimary();
    stage.setSecond({ modelUrl: 'https://x/b.glb', posePreset: 'wave' });
    const second = stage.actor;
    const ring = stage.mark;

    parent.updateMatrixWorld(true);
    stage.frame({ delta: 1 / 60, primary, focus: 0, still: true });
    expect(second.preset).toBe('idle');
    expect(ring.visible).toBe(true);
    expect(ring.position.x).toBeCloseTo(0);
    expect(Math.abs(headYawOf(second))).toBeGreaterThan(0.1);
    expect(headYawOf(primary)).toBe(0);

    stage.frame({ delta: 1 / 60, primary, focus: 1, still: true });
    primary.update(1 / 60); // the host's own update, one frame later

    expect(second.preset).toBe('wave');
    expect(ring.position.x).toBeCloseTo(1);
    expect(Math.abs(headYawOf(primary))).toBeGreaterThan(0.1);
    // The model went back to its place after the pose changed.
    expect(stage.model.position.x).toBe(1);

    stage.frame({ delta: 1 / 60, primary, focus: null, still: true });
    expect(ring.visible).toBe(false);
  });

  it('takes the second off stage with null and leaves nothing behind on dispose', () => {
    const { parent, stage } = stageWithPrimary();
    stage.setSecond({ modelUrl: 'https://x/b.glb' });
    const model = stage.model;
    stage.setSecond(null);
    expect(model.parent).toBeNull();
    expect(stage.model).toBeNull();
    stage.dispose();
    expect(parent.getObjectByName('speaker-mark')).toBeUndefined();
  });
});
