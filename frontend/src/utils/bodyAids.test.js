import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AidHold, aidOf, elbowFor, gripOf } from './bodyAids';
import { cane, crutch, sit, walker, wheelchair } from './aidShapes';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

/** A body with its arms out, as the characters of the maker come. */
function person() {
  const root = new THREE.Group();
  const bones = {};
  const add = (name, parent, x, y, z) => {
    const b = new THREE.Bone();
    b.name = name;
    (bones[parent] || root).add(b);
    root.updateMatrixWorld(true);
    b.position.copy(b.parent.worldToLocal(V(x, y, z)));
    bones[name] = b;
  };
  add('Hips', '', 0, 0.99, 0);
  add('Neck', 'Hips', 0, 1.45, 0);
  for (const [side, s] of [['Left', 1], ['Right', -1]]) {
    add(`${side}Arm`, 'Hips', s * 0.17, 1.4, 0);
    add(`${side}ForeArm`, `${side}Arm`, s * 0.43, 1.4, 0);
    add(`${side}Hand`, `${side}ForeArm`, s * 0.66, 1.4, 0);
    add(`${side}UpLeg`, 'Hips', s * 0.08, 0.93, 0.05);
    add(`${side}Leg`, `${side}UpLeg`, s * 0.09, 0.51, 0.05);
    add(`${side}Foot`, `${side}Leg`, s * 0.08, 0.1, 0.03);
  }
  root.updateMatrixWorld(true);
  return { root, bones };
}
const at = (bone) => bone.getWorldPosition(V(0, 0, 0));
const all = (bones) => Object.fromEntries(Object.entries(bones).map(([n, b]) => [n, at(b)]));
const node = (name) => Object.assign(new THREE.Group(), { name });

describe('aidOf', () => {
  it('tells an aid by the name of its node, and nothing else', () => {
    const { root } = person();
    expect(aidOf(root)).toBe(null);
    root.add(node('aid_unknown'));
    expect(aidOf(root)).toBe(null);
    root.add(node('aid_cane'));
    expect(aidOf(root).kind).toBe('cane');
  });
});

describe('elbowFor', () => {
  it('keeps the length of both parts of the arm', () => {
    const { elbow, hand } = elbowFor(V(0, 0, 0), V(0, -0.3, 0.1), 0.26, 0.23, V(0, 0, -1));
    expect(elbow.length()).toBeCloseTo(0.26);
    expect(elbow.distanceTo(hand)).toBeCloseTo(0.23);
    expect(elbow.z).toBeLessThan(0);
  });

  it('brings a place too far to where the arm gets', () => {
    const { hand } = elbowFor(V(0, 0, 0), V(0, -3, 0), 0.26, 0.23, V(0, 0, -1));
    expect(hand.length()).toBeCloseTo(0.49, 2);
  });
});

describe('sit', () => {
  it('bends hips and knees and leaves the feet on the footrest', () => {
    const { root, bones } = person();
    sit(root, bones, 0.09);
    const p = all(bones);
    expect(p.LeftLeg.y).toBeCloseTo(p.LeftUpLeg.y, 1);
    expect(p.LeftLeg.z - p.LeftUpLeg.z).toBeGreaterThan(0.4);
    expect(p.LeftFoot.y).toBeCloseTo(0.19);
    expect(p.RightFoot.y).toBeCloseTo(0.19);
  });

  it('gets a chair that stands on the floor and is wider than the body', () => {
    const { root, bones } = person();
    sit(root, bones);
    const box = new THREE.Box3().setFromObject(wheelchair(all(bones), { half: 0.2, back: 0.15, thigh: 0.08 }));
    expect(box.min.y).toBeCloseTo(0, 2);
    expect(box.max.x).toBeGreaterThan(0.2);
    expect(box.max.y).toBeLessThan(at(bones.Neck).y);
  });
});

describe('AidHold', () => {
  it('does nothing to a body without an aid', () => {
    const { root, bones } = person();
    const hold = new AidHold(root);
    bones.LeftArm.rotation.z = -1;
    const before = at(bones.LeftHand);
    hold.update();
    expect(hold.seated).toBe(false);
    expect(at(bones.LeftHand).distanceTo(before)).toBe(0);
  });

  it('puts the legs back on the chair whatever a pose did with them', () => {
    const { root, bones } = person();
    sit(root, bones);
    root.add(node('aid_wheelchair'));
    const seated = all(bones);
    const hold = new AidHold(root);
    bones.Hips.position.y += 0.4;
    bones.LeftUpLeg.rotation.x = 1;
    bones.RightLeg.rotation.x = -1;
    hold.update();
    for (const n of ['Hips', 'LeftFoot', 'RightFoot']) expect(at(bones[n]).distanceTo(seated[n])).toBeLessThan(1e-6);
  });

  it('rests on the thighs a hand that hangs, and leaves a raised one', () => {
    const { root, bones } = person();
    sit(root, bones);
    root.add(node('aid_wheelchair'));
    const hold = new AidHold(root);
    bones.LeftArm.rotation.z = -Math.PI / 2;
    bones.RightArm.rotation.z = -0.8;
    root.updateMatrixWorld(true);
    const raised = at(bones.RightHand);
    hold.update();
    const p = all(bones);
    expect(p.LeftHand.y).toBeGreaterThan(p.LeftUpLeg.y + 0.05);
    expect(p.LeftHand.z).toBeGreaterThan(p.LeftUpLeg.z);
    expect(p.RightHand.distanceTo(raised)).toBeLessThan(1e-6);
  });

  // Quick AR scales and turns the character: everything is worked out in its own space.
  it('keeps the hand on the cane, also when the character was scaled and turned', () => {
    const { root, bones } = person();
    root.add(cane('cane', all(bones)));
    const hold = new AidHold(root);
    const grip = gripOf('cane', { shoulder: V(0.17, 1.4, 0), elbow: V(0.43, 1.4, 0), wrist: V(0.66, 1.4, 0) });
    root.scale.setScalar(1.3);
    root.rotation.y = 0.8;
    root.position.set(1, 0, 2);
    bones.LeftArm.rotation.set(0.3, 0.2, 0.9);
    hold.update();
    expect(root.worldToLocal(at(bones.LeftHand)).distanceTo(grip)).toBeLessThan(0.12);
    const first = at(bones.LeftHand);
    hold.update();
    expect(at(bones.LeftHand).distanceTo(first)).toBeLessThan(1e-4);
  });

  it('moves the cane with the opposite foot', () => {
    const { root, bones } = person();
    const stick = cane('cane', all(bones));
    root.add(stick);
    const hold = new AidHold(root);
    bones.RightUpLeg.rotation.x = -0.4;
    hold.update();
    expect(stick.position.z).toBeGreaterThan(0.05);
  });
});

describe('a white cane', () => {
  it('sweeps to the other side of the foot in front, and stays in the hand', () => {
    const { root, bones } = person();
    const stick = cane('whitecane', all(bones));
    root.add(stick);
    const hold = new AidHold(root);
    const grip = gripOf('whitecane', { shoulder: V(0.17, 1.4, 0), elbow: V(0.43, 1.4, 0), wrist: V(0.66, 1.4, 0) });
    bones.RightUpLeg.rotation.x = -0.4;
    hold.update();
    expect(stick.rotation.y).toBeGreaterThan(0.1);
    expect(grip.clone().applyEuler(stick.rotation).add(stick.position).distanceTo(grip)).toBeLessThan(1e-9);
  });
});

describe('what takes both hands', () => {
  const both = (make) => { const { root, bones } = person(); make(all(bones)).forEach((n) => root.add(n)); return { root, bones, hold: new AidHold(root) }; };
  const pair = (joints) => ['Left', 'Right'].map((side) => crutch(joints, side));

  it('is held on both sides alike, and stands on the floor', () => {
    for (const make of [pair, (joints) => [walker(joints)]]) {
      const { root, bones, hold } = both(make);
      expect(new THREE.Box3().setFromObject(root).min.y).toBeCloseTo(0, 1);
      for (const s of ['Left', 'Right']) bones[`${s}Arm`].rotation.z = s === 'Left' ? -1.4 : 1.4;
      hold.update();
      const [l, r] = [at(bones.LeftHand), at(bones.RightHand)];
      expect(l.x).toBeCloseTo(-r.x);
      expect(l.y).toBeCloseTo(r.y);
      expect(l.y).toBeLessThan(1);
    }
  });

  it('lets go of the one a pose raises: that crutch hangs from the forearm', () => {
    const { root, bones, hold } = both(pair);
    bones.RightArm.rotation.z = -0.6;
    bones.LeftArm.rotation.z = -1.4;
    root.updateMatrixWorld(true);
    const raised = at(bones.RightHand);
    hold.update();
    expect(at(bones.RightHand).distanceTo(raised)).toBeLessThan(1e-6);
    expect(root.getObjectByName('aid_crutch_right').position.y).toBeGreaterThan(0.3);
    expect(root.getObjectByName('aid_crutch').position.y).toBeCloseTo(0);
  });

  it('puts a cane in the right hand when it was made for it', () => {
    const { root, bones } = person();
    root.add(cane('cane', all(bones), 'Right'));
    const left = at(bones.LeftHand);
    new AidHold(root).update();
    expect(at(bones.RightHand).y).toBeLessThan(1);
    expect(at(bones.LeftHand).distanceTo(left)).toBe(0);
  });
});

describe('cane', () => {
  it('reaches the floor, both kinds', () => {
    const { bones } = person();
    for (const kind of ['cane', 'whitecane']) expect(Math.abs(new THREE.Box3().setFromObject(cane(kind, all(bones))).min.y)).toBeLessThan(0.03);
  });
});
