import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { ARDialogue, placeSecondInAR, secondBesideCentre } from './arShared';
import { AvatarActor } from '../../components/3d/AvatarActor';
import { rigged } from '../../components/3d/testRig';

vi.mock('../../utils/animationLibrary', async (real) => ({
  ...(await real()),
  loadClipsForPresets: vi.fn(async () => []),
}));

const raw = (x, { z = 0, yaw = 0, scale = 1 } = {}) => ({
  transform: { position: [x, 0, z], rotation: [0, yaw, 0], scale: [scale, scale, scale] },
});

describe('the things of a scene in AR', () => {
  it('stand around the first character as in the editor, and stay when it changes', () => {
    const root = new THREE.Group();
    const dialogue = new ARDialogue({ modelRoot: root, loader: { load: () => {} } });
    const first = new THREE.Group();
    first.scale.setScalar(1.2);
    root.add(first);
    dialogue.setScene({ first: raw(-0.4), second: null, motion: {} });
    dialogue.setProps([{ id: 'table', x: 0.6, z: 0.5 }]);
    root.updateMatrixWorld(true);
    const table = root.getObjectByName('stage_set').children[0].getWorldPosition(new THREE.Vector3());
    expect(table.x).toBeCloseTo(1.2);
    expect(table.y).toBeCloseTo(0);
    expect(table.z).toBeCloseTo(0.6);
    expect(dialogue.primary()).toBe(first);
    expect(dialogue.spread().map((i) => i.x)).toEqual([0, 1.2]);
    dialogue.setProps([]);
    expect(dialogue.spread()).toHaveLength(1);
    dialogue.dispose();
    expect(root.getObjectByName('stage_set')).toBeUndefined();
  });
});

describe('the second character in AR', () => {
  it('keeps the editor’s gap and relative size at the first one’s AR scale, on the floor', () => {
    const primary = new THREE.Group();
    primary.scale.setScalar(1.25); // what fitModelToGround gave the first one
    const second = rigged().scene;
    placeSecondInAR(second, primary, raw(-0.4), raw(0.4, { scale: 0.8 }));
    expect(second.scale.x).toBeCloseTo(1.25 * 0.8);
    second.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(second);
    expect(box.min.y).toBeCloseTo(0);
    expect(box.getCenter(new THREE.Vector3()).x).toBeCloseTo(0.8 * 1.25);
  });

  it('turns it by the difference between the two authored turns', () => {
    const primary = new THREE.Group();
    const second = rigged().scene;
    placeSecondInAR(second, primary, raw(0, { yaw: 0.2 }), raw(0.6, { yaw: -0.5 }));
    expect(second.rotation.y).toBeCloseTo(-0.7);
  });

  it('stands it beside a first character at the centre, for the 3D fallback', () => {
    const out = secondBesideCentre(raw(-0.3, { scale: 1 }), { modelUrl: 'https://x/b.glb', ...raw(0.5) }, 2);
    expect(out.transform.position).toEqual([1.6, 0, 0]);
    expect(out.transform.scale[0]).toBe(2);
    expect(out.modelUrl).toBe('https://x/b.glb');
  });

  it('is left alone when the host empties its group for another first character', () => {
    const root = new THREE.Group();
    const loader = { load: (url, ok) => ok(rigged()) };
    const dialogue = new ARDialogue({ modelRoot: root, loader, onSettled: () => {} });
    const first = rigged();
    root.add(first.scene);
    const rig = new AvatarActor(first, { model: first.scene });
    dialogue.setScene({ first: raw(0), second: { modelUrl: 'https://x/b.glb', ...raw(0.6) }, motion: {} });
    expect(dialogue.primary()).toBe(first.scene);
    const kept = root.children.filter((c) => ARDialogue.isOwn(c));
    expect(kept).toHaveLength(2); // the second character and its ring
    dialogue.frame({ delta: 1 / 60, primaryRig: rig, focus: 1, audio: null, analyser: null, still: true });
    expect(root.getObjectByName('speaker-mark').visible).toBe(true);
    dialogue.dispose();
    expect(root.children.filter((c) => ARDialogue.isOwn(c))).toHaveLength(0);
  });
});
