import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { skirtOf } from './garments';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const joints = {
  index: { Hips: 0, Spine: 1, LeftUpLeg: 2, RightUpLeg: 3, LeftLeg: 4, RightLeg: 5, Spine1: 6 },
  at: { Hips: V(0, 0.99, 0), Spine: V(0, 1.03, 0), Spine1: V(0, 1.15, 0), LeftUpLeg: V(0.08, 0.93, 0), RightUpLeg: V(-0.08, 0.93, 0), LeftLeg: V(0.09, 0.51, 0), RightLeg: V(-0.09, 0.51, 0), LeftFoot: V(0.08, 0.1, 0), RightFoot: V(-0.08, 0.1, 0) },
};
// A drum for a trunk and two for legs.
const points = [];
for (let y = 0; y < 1.2; y += 0.02) {
  for (let a = 0; a < 24; a += 1) {
    const w = (a / 24) * Math.PI * 2;
    if (y > 0.85) points.push(0.17 * Math.sin(w), y, 0.12 * Math.cos(w));
    else for (const s of [-1, 1]) points.push(s * 0.09 + 0.07 * Math.sin(w), y, 0.07 * Math.cos(w));
  }
}

describe('skirtOf', () => {
  const geometry = skirtOf(points, () => true, joints, { from: 1.05, to: 0.53, flare: 0.2 });
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;

  it('goes from the waist to the hem, wider at the hem', () => {
    expect(max.y).toBeCloseTo(1.05, 1);
    expect(min.y).toBeCloseTo(0.53, 1);
    expect(max.x).toBeGreaterThan(0.17);
  });

  it('is held by the bones wholly, so that no spot is left behind', () => {
    const { skinWeight, position } = geometry.attributes;
    expect(skinWeight.count).toBe(position.count);
    for (let i = 0; i < skinWeight.count; i += 1) {
      const sum = skinWeight.getX(i) + skinWeight.getY(i) + skinWeight.getZ(i) + skinWeight.getW(i);
      expect(sum).toBeCloseTo(1, 4);
    }
    expect([...position.array].every(Number.isFinite)).toBe(true);
  });
});
