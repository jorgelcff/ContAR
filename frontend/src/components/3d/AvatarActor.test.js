import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AvatarActor } from './AvatarActor';
import { ARPoseRig, createARLipSync } from '../../pages/ar/arShared';

/** A small rig with the bone names the mappers look for, skinned to one mesh. */
function rigged({ clips = [] } = {}) {
  const scene = new THREE.Group();
  const bones = [];
  const make = (name, parent, y) => {
    const bone = new THREE.Bone();
    bone.name = name;
    bone.position.set(0, y, 0);
    if (parent) parent.add(bone);
    bones.push(bone);
    return bone;
  };
  const hips = make('Hips', null, 1);
  const spine = make('Spine', hips, 0.2);
  const neck = make('Neck', spine, 0.3);
  make('Head', neck, 0.15);
  // A head-sized box around the head bone, all of it weighted to the head.
  const geometry = new THREE.BoxGeometry(0.2, 0.25, 0.2, 2, 2, 2).translate(0, 1.75, 0);
  const count = geometry.attributes.position.count;
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Array(count * 4).fill(0).map((_, i) => (i % 4 === 0 ? 3 : 0)), 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Array(count * 4).fill(0).map((_, i) => (i % 4 === 0 ? 1 : 0)), 4));
  const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshBasicMaterial());
  scene.add(hips, mesh);
  scene.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));
  return { scene, animations: clips, userData: {} };
}

const clip = (name) => new THREE.AnimationClip(name, 1, [new THREE.NumberKeyframeTrack('Hips.position[x]', [0, 1], [0, 0])]);

describe('AvatarActor', () => {
  it('keeps the model’s own clips first and adds only the extras it lacks', () => {
    const own = clip('idle');
    const actor = new AvatarActor(rigged({ clips: [own] }), { extraClips: [clip('idle'), clip('walk')] });
    expect(actor.avatarClips.map((c) => c.name)).toEqual(['idle', 'walk']);
    expect(actor.idleClip).toBe(own);
    actor.dispose();
  });

  it('uses the idle it is given, as the editor does with the first model’s', () => {
    const given = clip('library-idle');
    const actor = new AvatarActor(rigged({ clips: [clip('own')] }), { idleClip: given });
    expect(actor.idleClip).toBe(given);
    actor.dispose();
  });

  it('poses, moves and lets go without errors', () => {
    const actor = new AvatarActor(rigged());
    actor.apply('idle');
    actor.setMotion({ pace: 0.5, calm: true });
    for (let i = 0; i < 30; i += 1) actor.update(1 / 60);
    actor.setMouth(0.8);
    actor.setMouth(0);
    actor.dispose();
    expect(actor.controller).toBeNull();
    expect(actor.model.userData.__avatarActor).toBeUndefined();
  });

  it('gives AR its own mouth back, so a face never gets a second jaw', () => {
    const gltf = rigged();
    const rig = new ARPoseRig(gltf, gltf.scene);
    const jaws = () => {
      let n = 0;
      gltf.scene.traverse((node) => { if (node.isBone && /jaw/i.test(node.name)) n += 1; });
      return n;
    };
    expect(rig.syntheticJaw).not.toBeNull();
    const before = jaws();
    expect(before).toBe(1);
    expect(createARLipSync(gltf.scene, rig.boneMapper)).toBe(rig.lipSync);
    expect(jaws()).toBe(before);
    rig.dispose();
  });
});
