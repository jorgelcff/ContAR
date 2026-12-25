import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AvatarActor } from './AvatarActor';
import { rigged } from './testRig';
import { ARPoseRig, createARLipSync } from '../../pages/ar/arShared';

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

  it('changes from sounds to volume through a shut mouth, and closes after the last sound', () => {
    const actor = new AvatarActor(rigged());
    const jaw = actor.lipSync._jawBone;
    const rest = jaw.quaternion.clone();
    for (let i = 0; i < 30; i += 1) actor.say({ sound: 'A', level: 1 }, 1 / 60);
    expect(jaw.quaternion.angleTo(rest)).toBeGreaterThan(0.1);
    expect(actor.mouthOpenBySound).toBe(true);
    actor.say({ sound: null, level: 0 }, 1 / 60);
    expect(jaw.quaternion.angleTo(rest)).toBeLessThan(1e-3);
    expect(actor.mouthOpenBySound).toBe(false);
    for (let i = 0; i < 30; i += 1) actor.say({ sound: 'A', level: 1 }, 1 / 60);
    for (let i = 0; i < 40; i += 1) actor.say({ sound: 'X', level: 0 }, 1 / 60);
    expect(actor.mouthOpenBySound).toBe(false);
    actor.dispose();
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

  it('turns a listener’s head toward the speaker, without adding up, and back', () => {
    const actor = new AvatarActor(rigged());
    const head = actor.boneMapper.get('head');
    const yaw = () => {
      actor.model.updateMatrixWorld(true);
      const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(head.getWorldQuaternion(new THREE.Quaternion()));
      return Math.atan2(forward.x, forward.z);
    };
    const step = (n) => { for (let i = 0; i < n; i += 1) actor.update(1 / 60); };
    // The speaker stands to the listener's +X, level with its head.
    actor.listenTo(new THREE.Vector3(2, 1.65, 0), { still: true });
    step(1);
    expect(yaw()).toBeCloseTo((35 * Math.PI) / 180, 3);
    // A clip-less head would gain the turn every frame if it were not taken back.
    step(120);
    expect(yaw()).toBeCloseTo((35 * Math.PI) / 180, 3);
    actor.listenTo(null, { still: true });
    step(1);
    expect(yaw()).toBeCloseTo(0, 5);
    actor.dispose();
  });
});
