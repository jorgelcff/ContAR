import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BoneMapper } from './BoneMapper';
import { openArms } from './openArms';

/** Shoulders, elbows and hands, the arms `down` degrees below level. */
function person(down, turned = 0) {
  const model = new THREE.Group();
  const hips = new THREE.Bone();
  hips.name = 'Hips';
  hips.position.y = 1;
  model.add(hips);
  const mapper = new BoneMapper();
  mapper.set('hips', hips);
  for (const [side, x] of [['left', 1], ['right', -1]]) {
    const at = THREE.MathUtils.degToRad(down);
    let parent = hips;
    ['UpperArm', 'LowerArm', 'Hand'].forEach((part, i) => {
      const bone = new THREE.Bone();
      bone.name = side + part;
      if (i) bone.position.set(x * 0.3, 0, 0); else { bone.position.set(x * 0.2, 0.4, 0); bone.rotation.z = -x * at; }
      parent.add(bone);
      mapper.set(side + part, bone);
      parent = bone;
    });
  }
  model.rotation.y = turned;
  return { model, mapper };
}
const slope = ({ model, mapper }, side) => {
  model.updateMatrixWorld(true);
  const [a, b] = ['UpperArm', 'Hand'].map((p) => mapper.get(side + p).getWorldPosition(new THREE.Vector3()));
  return THREE.MathUtils.radToDeg(Math.asin((a.y - b.y) / a.distanceTo(b)));
};

describe('opening the arms of an A pose', () => {
  it('levels both, whichever way the character faces', () => {
    for (const turned of [0, 2]) {
      const p = person(50, turned);
      expect(slope(p, 'left')).toBeCloseTo(50);
      expect(openArms(p.model, p.mapper)).toBe(true);
      expect(slope(p, 'left')).toBeCloseTo(0);
      expect(slope(p, 'right')).toBeCloseTo(0);
      expect(p.mapper.get('leftHand').getWorldPosition(new THREE.Vector3()).distanceTo(p.mapper.get('rightHand').getWorldPosition(new THREE.Vector3()))).toBeCloseTo(1.6);
    }
  });

  it('leaves a T pose exactly as it is', () => {
    const p = person(4);
    const before = p.mapper.get('leftUpperArm').quaternion.toArray();
    expect(openArms(p.model, p.mapper)).toBe(false);
    expect(p.mapper.get('leftUpperArm').quaternion.toArray()).toEqual(before);
  });

  it('does not touch someone who is already in a pose, nor a VRM', () => {
    const posed = person(80);
    posed.mapper.get('leftUpperArm').userData.__restQuat = new THREE.Quaternion();
    expect(openArms(posed.model, posed.mapper)).toBe(false);
    const vrm = person(50);
    vrm.mapper.source = 'vrm';
    expect(openArms(vrm.model, vrm.mapper)).toBe(false);
  });

  it('does nothing without arms', () => {
    expect(openArms(new THREE.Group(), new BoneMapper())).toBe(false);
  });
});
