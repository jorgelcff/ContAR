import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AnimationController } from '../controllers/AnimationController';
import { BoneMapper } from './BoneMapper';
import { FaceMood, MOODS, MOOD_OF, moodShapes } from './faceMood';
import { hasPace, POSE_GROUPS } from './poseMenu';
import { ANIMATED_PRESETS, applyPosePreset } from './posePresets';
import { isSpeakerPreset } from './speakerStyles';
import { beatOf, isStaticPose, STATIC_POSES } from './staticPoses';
import i18n from '../i18n';

/** Standing with the arms out, fingers and all. `biped` hangs the legs from the spine, as Rocketbox does. */
function person({ size = 1, biped = false } = {}) {
  const root = new THREE.Object3D();
  const bones = {};
  const add = (name, parent, x, y, z = 0) => {
    const bone = new THREE.Bone();
    bone.name = name;
    bone.position.set(x, y, z).multiplyScalar(size);
    (bones[parent] || root).add(bone);
    bones[name] = bone;
  };
  add('Hips', null, 0, 1);
  add('Spine', 'Hips', 0, 0.1);
  add('Spine1', 'Spine', 0, 0.15);
  add('Spine2', 'Spine1', 0, 0.12);
  add('Neck', 'Spine2', 0, 0.15);
  add('Head', 'Neck', 0, 0.1);
  for (const [side, d] of [['Left', 1], ['Right', -1]]) {
    add(`${side}Shoulder`, 'Spine2', 0.05 * d, 0.1);
    add(`${side}Arm`, `${side}Shoulder`, 0.12 * d, 0);
    add(`${side}ForeArm`, `${side}Arm`, 0.27 * d, 0);
    add(`${side}Hand`, `${side}ForeArm`, 0.25 * d, 0);
    [['Index', 0.03], ['Middle', 0.01], ['Ring', -0.01], ['Pinky', -0.03]].forEach(([finger, z]) => {
      add(`${side}Hand${finger}1`, `${side}Hand`, 0.09 * d, 0, z);
      add(`${side}Hand${finger}2`, `${side}Hand${finger}1`, 0.035 * d, 0);
      add(`${side}Hand${finger}3`, `${side}Hand${finger}2`, 0.025 * d, 0);
    });
    add(`${side}UpLeg`, biped ? 'Spine' : 'Hips', 0.1 * d, biped ? -0.15 : -0.05);
    add(`${side}Leg`, `${side}UpLeg`, 0, -0.45);
    add(`${side}Foot`, `${side}Leg`, 0, -0.45);
  }
  root.updateMatrixWorld(true);
  const mapper = BoneMapper.fromGLTF({ scene: root });
  const controller = new AnimationController(root, [], mapper);
  const at = (name) => { root.updateMatrixWorld(true); return bones[name].getWorldPosition(new THREE.Vector3()); };
  const pose = (name) => applyPosePreset(root, controller, null, [], name, mapper);
  const watch = (name, seconds) => {
    let last = at(name);
    let path = 0;
    for (let t = 0; t < seconds; t += 1 / 30) { controller.update(1 / 30); const now = at(name); path += now.distanceTo(last); last = now; }
    return path;
  };
  return { at, pose, watch, controller, bones, size };
}

const STILL = STATIC_POSES.filter((p) => p !== 't_pose');

describe('poses made in code', () => {
  it('are never as still as a photograph', () => {
    for (const preset of STILL) {
      const one = person();
      one.pose(preset);
      expect(one.watch('Head', 8), preset).toBeGreaterThan(0.01);
    }
  });

  it('wave waves, then rests before it waves again', () => {
    const one = person();
    one.pose('wave');
    expect(one.watch('RightHandMiddle3', 2.2)).toBeGreaterThan(0.6);
    one.watch('RightHandMiddle3', 0.6);
    expect(one.watch('RightHandMiddle3', 2)).toBeLessThan(0.1);
    expect(one.at('RightHand').y).toBeGreaterThan(one.at('RightArm').y);
  });

  it('keeps the hands where they go on a child as on an adult', () => {
    for (const size of [1, 0.6]) {
      const one = person({ size });
      one.pose('arms_crossed');
      // Each on the other side of the body, which is what crossed means.
      expect(one.at('LeftHandMiddle1').x / size).toBeLessThan(-0.05);
      expect(one.at('RightHandMiddle1').x / size).toBeGreaterThan(0.05);
      one.pose('pray');
      expect(one.at('LeftHandMiddle1').distanceTo(one.at('RightHandMiddle1')) / size).toBeLessThan(0.05);
      one.pose('salute');
      expect(one.at('RightHandMiddle3').distanceTo(one.at('Head')) / size).toBeLessThan(0.22);
    }
  });

  it('closes a fist, and leaves out the finger that points', () => {
    const one = person();
    const far = (finger) => one.at(`RightHand${finger}3`).distanceTo(one.at('RightHand'));
    const open = far('Middle');
    one.pose('point');
    expect(far('Index')).toBeGreaterThan(open * 0.95);
    expect(far('Middle')).toBeLessThan(open * 0.8);
  });

  it('bows in full whatever pose came before', () => {
    // The chest kept the turn of the first pose a character ever took.
    const [fresh, later] = [person(), person()];
    later.pose('neutral');
    later.watch('Head', 3);
    for (const one of [fresh, later]) { one.pose('bow'); one.watch('Head', 2); }
    expect(fresh.at('Head').z).toBeGreaterThan(0.2);
    expect(later.at('Head').distanceTo(fresh.at('Head'))).toBeLessThan(0.03);
  });

  it('leaves the feet on the floor, also when the legs hang from the spine', () => {
    for (const biped of [false, true]) {
      const one = person({ biped });
      const was = one.at('LeftFoot');
      for (const preset of ['sad', 'angry', 'listen', 'neutral']) {
        one.pose(preset);
        one.watch('Head', 2);
        expect(one.at('LeftFoot').distanceTo(was), `${preset} ${biped}`).toBeLessThan(0.002);
      }
    }
  });

  it('in calm mode a hand that waves is only raised', () => {
    const one = person();
    one.controller.setCalm(true);
    one.pose('wave');
    one.watch('RightHand', 2);
    expect(one.watch('RightHandMiddle3', 5)).toBeLessThan(0.1);
    expect(one.at('RightHand').y).toBeGreaterThan(one.at('RightArm').y);
  });

  it('moves between its own ends and never past them', () => {
    for (const preset of STATIC_POSES) {
      const beat = beatOf(preset);
      if (!beat) continue;
      for (let t = 0; t < beat.period; t += 0.05) {
        expect(beat.at(t), `${preset} at ${t}`).toBeGreaterThanOrEqual(-1e-9);
        expect(beat.at(t), `${preset} at ${t}`).toBeLessThanOrEqual(1 + 1e-9);
      }
      // No jump where the loop closes.
      expect(Math.abs(beat.at(beat.period - 1e-6) - beat.at(0)), preset).toBeLessThan(0.02);
    }
  });
});

describe('the menu of poses', () => {
  const offered = POSE_GROUPS.flatMap((g) => g.poses);

  it('offers each pose that exists, once, named in the four languages', () => {
    const ids = offered.map(([id]) => id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(isStaticPose(id) || isSpeakerPreset(id) || ANIMATED_PRESETS.includes(id), id).toBe(true);
    for (const id of [...STATIC_POSES, ...ANIMATED_PRESETS]) expect(ids).toContain(id);
    for (const key of [...offered.map(([, k]) => k), ...POSE_GROUPS.map((g) => g.label)]) {
      for (const lang of ['en', 'pt', 'es', 'fr']) expect(i18n.exists(key, { lng: lang, fallbackLng: [] }), `${key} ${lang}`).toBe(true);
    }
  });

  it('asks for speed only where something moves by it', () => {
    expect(hasPace('wave')).toBe(true);
    expect(hasPace('clip:2')).toBe(true);
    expect(hasPace('hands_on_hips')).toBe(false);
  });
});

describe('a feeling on the face', () => {
  const face = (names) => {
    const mesh = { morphTargetInfluences: names.map(() => 0) };
    return { mesh, at: (n) => mesh.morphTargetInfluences[names.indexOf(n)], mood: new FaceMood(names.map((name, index) => ({ name, mesh, index }))) };
  };
  const ARKIT = ['jawOpen', 'mouthFunnel', 'mouthPucker', 'mouthSmileLeft', 'mouthSmileRight', 'browInnerUp', 'browDownLeft', 'browDownRight'];

  it('exists for every pose that names one, on both kinds of names', () => {
    for (const [preset, mood] of Object.entries(MOOD_OF)) {
      expect(MOODS, preset).toContain(mood);
      for (const kind of ['arkit', 'valid', 'rocketbox']) expect(Object.keys(moodShapes(kind, mood)).length).toBeGreaterThan(0);
    }
  });

  it('comes in slowly, and goes when the pose does', () => {
    const { mood, at } = face(ARKIT);
    mood.set('joy');
    mood.update(1 / 60);
    expect(at('mouthSmileLeft')).toBeLessThan(0.1);
    for (let i = 0; i < 120; i += 1) mood.update(1 / 60);
    expect(at('mouthSmileLeft')).toBeGreaterThan(0.6);
    mood.set(null);
    for (let i = 0; i < 180; i += 1) mood.update(1 / 60);
    expect(at('mouthSmileLeft')).toBeCloseTo(0, 2);
  });

  it('shares the lips with speech without piling up, and lets them close', () => {
    const { mood, at, mesh } = face(ARKIT);
    mood.set('surprise');
    for (let i = 0; i < 120; i += 1) mood.update(1 / 60);
    expect(at('jawOpen')).toBeGreaterThan(0.2);
    for (let i = 0; i < 600; i += 1) {
      mood.update(1 / 60, true);
      mood.lift();
      mesh.morphTargetInfluences[0] = 0; // what a "b" writes on the jaw
      mood.lay();
    }
    expect(at('jawOpen')).toBeLessThan(0.01);
    expect(at('browInnerUp')).toBeCloseTo(1, 1);
  });

  it('does nothing to a face with no shapes for it', () => {
    const { mood } = face(['something']);
    expect(mood.works).toBe(false);
    expect(() => { mood.set('joy'); mood.update(0.1); mood.lift(); }).not.toThrow();
  });
});
