import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { AGES, BUILDS, FACE_PARTS, faceOf, growthOf, isChanged, reshape } from './bodyShapes';

// A stick figure in a T pose, as tall as the VALID one and with its bone names:
// one small tetrahedron around each joint, held by that joint alone.
function figure() {
  const tree = {
    Hips: [0, 0.99, 0, null], Spine: [0, 1.03, 0, 'Hips'], Spine1: [0, 1.11, 0, 'Spine'], Spine2: [0, 1.2, 0, 'Spine1'], Neck: [0, 1.45, 0.03, 'Spine2'],
    Head: [0, 1.55, 0.06, 'Neck'], HeadEnd: [0, 1.7, 0.06, 'Head'], LeftEye: [0.03, 1.6, 0.12, 'Head'], RightEye: [-0.03, 1.6, 0.12, 'Head'],
  };
  for (const [side, x] of [['Left', 1], ['Right', -1]]) {
    Object.assign(tree, {
      [`${side}Shoulder`]: [0.03 * x, 1.41, 0, 'Spine2'], [`${side}Arm`]: [0.17 * x, 1.4, 0, `${side}Shoulder`], [`${side}ForeArm`]: [0.43 * x, 1.4, 0, `${side}Arm`],
      [`${side}Hand`]: [0.66 * x, 1.4, 0, `${side}ForeArm`], [`${side}UpLeg`]: [0.08 * x, 0.93, 0, 'Hips'], [`${side}Leg`]: [0.09 * x, 0.51, 0, `${side}UpLeg`],
      [`${side}Foot`]: [0.08 * x, 0.02, 0, `${side}Leg`],
    });
  }
  const model = new THREE.Group();
  const bones = {};
  for (const [name, [x, y, z, parent]] of Object.entries(tree)) {
    const bone = Object.assign(new THREE.Bone(), { name });
    const up = parent ? tree[parent] : [0, 0, 0];
    bone.position.set(x - up[0], y - up[1], z - up[2]);
    (parent ? bones[parent] : model).add(bone);
    bones[name] = bone;
  }
  model.updateMatrixWorld(true);
  const names = Object.keys(tree);
  const [xyz, normals, joints, weights, index, opens] = [[], [], [], [], [], []];
  names.forEach((name, j) => {
    const [x, y, z] = tree[name];
    [[0.02, 0, 0], [0, 0.02, 0], [0, 0, 0.02], [-0.02, -0.02, -0.02]].forEach((d) => {
      xyz.push(x + d[0], y + d[1], z + d[2]);
      normals.push(...new THREE.Vector3(...d).normalize());
      joints.push(j, 0, 0, 0);
      weights.push(1, 0, 0, 0);
      opens.push(0, name === 'Head' ? -0.02 : 0, 0);
    });
    index.push(...[0, 1, 2, 0, 3, 1, 1, 3, 2, 2, 3, 0].map((i) => i + j * 4));
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(joints, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
  geometry.setIndex(index);
  geometry.morphAttributes.position = [new THREE.Float32BufferAttribute(opens, 3)];
  geometry.morphTargetsRelative = true;
  const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshBasicMaterial());
  model.add(mesh);
  mesh.bind(new THREE.Skeleton(names.map((n) => bones[n])));
  return { model, mesh, bones };
}

const measure = ({ model, mesh }) => { model.updateMatrixWorld(true); mesh.computeBoundingBox(); return mesh.boundingBox; };

describe('another age and build', () => {
  it('leaves the adult of medium build as it came', () => {
    expect(isChanged({})).toBe(false);
    expect(isChanged({ age: 'adult', build: 'medium' })).toBe(false);
    for (const age of AGES) for (const build of BUILDS) expect(isChanged({ age, build })).toBe(age !== 'adult' || build !== 'medium');
  });

  it('makes a child short, with a head that has nearly grown', () => {
    const child = { age: 'child' };
    expect(growthOf('Head', child)[1]).toBeGreaterThan(0.9);
    expect(growthOf('LeftUpLeg', child)[1]).toBeLessThan(0.75);
    const was = figure();
    const now = figure();
    reshape(now.model, child);
    const ratio = measure(now).max.y / measure(was).max.y;
    expect(ratio).toBeGreaterThan(0.7);
    expect(ratio).toBeLessThan(0.78);
  });

  it('keeps the feet on the floor and both sides alike, whatever the body', () => {
    for (const age of AGES) {
      for (const build of BUILDS) {
        const one = figure();
        reshape(one.model, { age, build });
        const box = measure(one);
        expect(box.min.y).toBeCloseTo(0, 5);
        const [left, right] = ['LeftHand', 'RightHand'].map((n) => one.bones[n].getWorldPosition(new THREE.Vector3()));
        expect(left.x).toBeCloseTo(-right.x, 5);
        expect([...one.mesh.geometry.attributes.position.array].every(Number.isFinite)).toBe(true);
      }
    }
  });

  it('writes the body into its rest pose: no scale is left on a bone, and turning one still works', () => {
    const { model, mesh, bones } = figure();
    reshape(model, { age: 'child', build: 'wide' });
    model.updateMatrixWorld(true);
    Object.values(bones).forEach((b) => expect(b.scale.toArray()).toEqual([1, 1, 1]));
    const p = new THREE.Vector3();
    const at = mesh.geometry.attributes.position;
    for (let i = 0; i < at.count; i += 1) expect(mesh.getVertexPosition(i, p).distanceTo(new THREE.Vector3().fromBufferAttribute(at, i))).toBeLessThan(1e-5);
    const hand = Object.keys(bones).indexOf('LeftHand') * 4;
    const before = mesh.getVertexPosition(hand, new THREE.Vector3()).distanceTo(bones.LeftForeArm.getWorldPosition(new THREE.Vector3()));
    bones.LeftForeArm.rotation.z = 1;
    model.updateMatrixWorld(true);
    expect(mesh.getVertexPosition(hand, new THREE.Vector3()).distanceTo(bones.LeftForeArm.getWorldPosition(new THREE.Vector3()))).toBeCloseTo(before, 5);
  });

  it('gives mouth shapes the size of the new head', () => {
    const { model, mesh, bones } = figure();
    reshape(model, { age: 'child' });
    const opens = mesh.geometry.morphAttributes.position[0];
    const head = Object.keys(bones).indexOf('Head') * 4;
    expect(opens.getY(head)).toBeLessThan(-0.01);
    expect(opens.getY(head)).toBeGreaterThan(-0.02);
    expect(opens.getY(0)).toBe(0);
  });

  it('works the face out again when it was mixed after', () => {
    const { model, mesh, bones } = figure();
    const mixed = mesh.geometry.attributes.position;
    const shape = reshape(model, { age: 'child' });
    const head = Object.keys(bones).indexOf('Head') * 4;
    const was = mesh.geometry.attributes.position.getX(head);
    mixed.setX(head, mixed.getX(head) + 0.01);
    shape.again();
    expect(mesh.geometry.attributes.position.getX(head) - was).toBeGreaterThan(0.005);
    expect(measure({ model, mesh }).min.y).toBeCloseTo(0, 5);
  });

  it('changes a face without tearing it down the middle', () => {
    const eye = { x: 0.03, z: 0 };
    for (const kind of [{ child: 1 }, { cheeks: 1 }, { old: 1 }, { cheeks: -0.6 }]) {
      for (let y = -0.1; y < 0.08; y += 0.01) {
        const [l, r] = [-1e-5, 1e-5].map((x) => faceOf(new THREE.Vector3(x, y, 0.03), kind, eye));
        expect(l.distanceTo(r)).toBeLessThan(1e-4);
        const [a, b] = [-0.04, 0.04].map((x) => faceOf(new THREE.Vector3(x, y, 0.02), kind, eye));
        expect(a.x).toBeCloseTo(-b.x, 8);
        expect(a.y).toBeCloseTo(b.y, 8);
      }
    }
  });
});

describe('fine adjustments', () => {
  it('goes between the builds by a number, and stops at them', () => {
    expect(growthOf('Spine', { build: 1 })).toEqual(growthOf('Spine', { build: 'wide' }));
    expect(growthOf('Spine', { build: 5 })).toEqual(growthOf('Spine', { build: 'wide' }));
    expect(growthOf('Spine', { build: 0.5 })[0]).toBeGreaterThan(growthOf('Spine', {})[0]);
    expect(growthOf('Spine', { build: 0.5 })[0]).toBeLessThan(growthOf('Spine', { build: 1 })[0]);
  });

  it('makes someone taller mostly in the legs, and not in the head', () => {
    const [tall, usual] = [{ height: 1 }, {}];
    expect(growthOf('LeftLeg', tall)[1]).toBeGreaterThan(growthOf('Spine', tall)[1]);
    expect(growthOf('Head', tall)).toEqual(growthOf('Head', usual));
  });

  it('counts as changed only when something is', () => {
    expect(isChanged({ build: 0, height: 0, shoulders: 0, tune: { jaw: 0 } })).toBe(false);
    for (const look of [{ build: 0.1 }, { height: -0.2 }, { shoulders: 1 }, { tune: { jaw: 0.3 } }]) expect(isChanged(look)).toBe(true);
  });

  const eye = { x: 0.031, z: 0 };
  const face = [[0.031, 0, 0.01], [0.012, -0.04, 0.05], [0, -0.041, 0.06], [0.02, -0.07, 0.045], [0.005, -0.078, 0.052], [0.045, -0.05, 0.025], [0.05, -0.09, 0], [0, -0.112, 0.035]];
  it.each(FACE_PARTS)('%s moves the face one way and the other, the same on both sides', (part) => {
    const moved = (k, side) => face.map(([x, y, z]) => faceOf(new THREE.Vector3(x * side, y, z), part === 'cheeks' ? { cheeks: k } : { tune: { [part]: k } }, eye));
    const far = (k) => Math.max(...moved(k, 1).map((p, i) => p.distanceTo(new THREE.Vector3(...face[i]))));
    for (const k of [-1, 1]) {
      expect(far(k)).toBeGreaterThan(0.0004);
      expect(far(k)).toBeLessThan(0.02);
      moved(k, 1).forEach((p, i) => expect(p.x).toBeCloseTo(-moved(k, -1)[i].x, 6));
    }
    expect(far(0)).toBe(0);
  });
});
