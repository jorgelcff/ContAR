import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AnimationController } from './AnimationController';
import { BoneMapper } from '../utils/BoneMapper';
import { applyPosePreset } from '../utils/posePresets';

/** A Mixamo-named upper body in a T-pose, which is what the poses expect. */
function buildModel() {
  const root = new THREE.Object3D();
  const bones = {};
  const add = (name, parent, x, y) => {
    const bone = new THREE.Bone();
    bone.name = name;
    bone.position.set(x, y, 0);
    (bones[parent] || root).add(bone);
    bones[name] = bone;
  };
  add('Hips', null, 0, 1);
  add('Spine', 'Hips', 0, 0.2);
  add('Neck', 'Spine', 0, 0.3);
  add('Head', 'Neck', 0, 0.15);
  for (const [side, d] of [['Left', 1], ['Right', -1]]) {
    add(`${side}Arm`, 'Spine', 0.2 * d, 0.2);
    add(`${side}ForeArm`, `${side}Arm`, 0.25 * d, 0);
    add(`${side}Hand`, `${side}ForeArm`, 0.25 * d, 0);
  }
  root.updateMatrixWorld(true);
  return { root, hand: bones.LeftHand };
}

function stage(preset, { calm = false, pace = 1 } = {}) {
  const { root, hand } = buildModel();
  const mapper = BoneMapper.fromGLTF({ scene: root });
  const controller = new AnimationController(root, [], mapper);
  controller.setCalm(calm);
  controller.setPace(pace);
  const pose = (name) => applyPosePreset(root, controller, null, [], name, mapper);
  pose(preset);
  const at = () => { root.updateMatrixWorld(true); return hand.getWorldPosition(new THREE.Vector3()); };
  /** Distance the hand covers over this long, in metres, and its largest step. */
  const watch = (seconds, change = () => {}) => {
    let last = at();
    change();
    let path = 0;
    let jump = 0;
    for (let t = 0; t < seconds; t += 1 / 60) {
      controller.update(1 / 60);
      const now = at();
      const step = now.distanceTo(last);
      path += step;
      jump = Math.max(jump, step);
      last = now;
    }
    return { path, jump };
  };
  return { pose, watch };
}

describe('calm mode', () => {
  it('moves the presenter’s hands at most a third as much', () => {
    const usual = stage('speaker').watch(10).path;
    const calm = stage('speaker', { calm: true }).watch(10).path;
    expect(usual).toBeGreaterThan(0.1);
    expect(calm).toBeGreaterThan(0);
    expect(calm / usual).toBeLessThan(0.34);
  });

  it('spreads a change of pose out instead of cutting to it', () => {
    const change = (calm) => {
      const scene = stage('neutral', { calm });
      scene.watch(1);
      return scene.watch(3, () => scene.pose('hands_on_hips'));
    };
    const usual = change(false);
    const calm = change(true);
    expect(usual.jump).toBeGreaterThan(0.1);
    expect(calm.jump).toBeLessThan(0.02);
    // And it does get there: the way covered is about the distance jumped.
    expect(calm.path).toBeGreaterThan(usual.jump * 0.9);
  });

  it('lands on the same pose, with nothing left over from the blend', () => {
    const end = (calm) => {
      const { root, hand } = buildModel();
      const mapper = BoneMapper.fromGLTF({ scene: root });
      const controller = new AnimationController(root, [], mapper);
      controller.setCalm(calm);
      for (const name of ['neutral', 'hands_on_hips']) {
        applyPosePreset(root, controller, null, [], name, mapper);
        for (let i = 0; i < 180; i += 1) controller.update(1 / 60);
      }
      root.updateMatrixWorld(true);
      return hand.getWorldPosition(new THREE.Vector3());
    };
    // Breathing goes on in both, by different amounts: a hand moves about a centimetre.
    expect(end(true).distanceTo(end(false))).toBeLessThan(0.012);
  });

  it('never eases the first pose out of the T-pose', () => {
    expect(stage('neutral', { calm: true }).watch(1).jump).toBeLessThan(0.002);
  });
});

describe('the pace someone chose', () => {
  it('slows the gestures too, not only the clips', () => {
    const usual = stage('speaker').watch(20).path;
    const slow = stage('speaker', { pace: 0.5 }).watch(20).path;
    expect(slow / usual).toBeGreaterThan(0.35);
    expect(slow / usual).toBeLessThan(0.65);
  });
});
