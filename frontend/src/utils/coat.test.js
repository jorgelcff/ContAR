import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Cloth, blendHolds } from './coat';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const spot = (x, y, z = 0, hold = [[0, 1]]) => ({ p: V(x, y, z), n: V(0, 0, 1), hold });
/** A flat piece of cloth, 1 by 1, `n` squares a side. */
function sheet(n = 8) {
  const cloth = new Cloth();
  cloth.addGrid(Array.from({ length: n + 1 }, (_, r) => Array.from({ length: n + 1 }, (__, c) => spot(c / n, 1 - r / n))));
  return cloth;
}
const area = (cloth) => cloth.faces.reduce((s, [a, b, c]) => {
  const [p, q, r] = [a, b, c].map((i) => cloth.spots[i].p);
  return s + q.clone().sub(p).cross(r.clone().sub(p)).length() / 2;
}, 0);

describe('blendHolds', () => {
  it('goes from one to the other, and always adds up to one', () => {
    expect(blendHolds([[1, 1]], [[2, 1]], 0.25)).toEqual([[1, 0.75], [2, 0.25]]);
    const many = blendHolds([[1, 0.4], [2, 0.3], [3, 0.3]], [[4, 0.5], [5, 0.5]], 0.5);
    expect(many).toHaveLength(4);
    expect(many.reduce((s, [, w]) => s + w, 0)).toBeCloseTo(1);
  });
});

describe('Cloth', () => {
  it('cuts straight through the triangles, not along them', () => {
    const cloth = sheet().cut((p) => 0.53 - p.x, 'side');
    expect(area(cloth)).toBeCloseTo(0.53);
    const edge = cloth.marked('side');
    expect(edge.length).toBeGreaterThan(8);
    for (const i of edge) expect(cloth.spots[i].p.x).toBeCloseTo(0.53);
  });

  it('remembers both cuts at a corner', () => {
    const cloth = sheet().cut((p) => 0.53 - p.x, 'side').cut((p) => p.y - 0.31, 'hem');
    expect(area(cloth)).toBeCloseTo(0.53 * 0.69);
    const both = cloth.marked('side').filter((i) => cloth.marked('hem').includes(i));
    expect(both.some((i) => cloth.spots[i].p.distanceTo(V(0.53, 0.31, 0)) < 1e-6)).toBe(true);
  });

  it('joins rows of different counts without a hole', () => {
    const cloth = new Cloth([spot(0, 1), spot(0.2, 1), spot(1, 1), spot(0, 0), spot(0.5, 0), spot(0.7, 0), spot(0.9, 0), spot(1, 0)]);
    cloth.zip([0, 1, 2], [3, 4, 5, 6, 7], (p) => p.x);
    expect(cloth.faces).toHaveLength(6);
    expect(area(cloth)).toBeCloseTo(1);
  });

  it('gives thickness to the edges only', () => {
    const cloth = sheet(4);
    const before = area(cloth);
    cloth.settle().hem(0.01);
    expect(area(cloth) - before).toBeCloseTo(4 * 0.01, 3);
  });

  it('a tube has no edge along its length', () => {
    const cloth = new Cloth();
    const ring = (y) => Array.from({ length: 24 }, (_, c) => spot(Math.sin(c / 24 * Math.PI * 2), y, Math.cos(c / 24 * Math.PI * 2)));
    cloth.addGrid([ring(1), ring(0)], true);
    const faces = cloth.faces.length;
    cloth.settle().hem(0.01);
    expect(cloth.faces.length - faces).toBe(2 * 24 * 2);
  });

  it('drops the folds of what is under it, and never goes into the body', () => {
    // A body with a ridge in the middle.
    const n = 12;
    const cloth = new Cloth();
    cloth.addGrid(Array.from({ length: n + 1 }, (_, r) => Array.from({ length: n + 1 }, (__, c) => spot(c / n, 1 - r / n, c === 6 ? 0.05 : 0))));
    const body = cloth.spots.map((s) => s.p.z);
    cloth.loosen(() => 0.02, () => 0.01);
    cloth.spots.forEach((s, i) => expect(s.p.z - body[i]).toBeGreaterThanOrEqual(0.01 - 1e-9));
    const row = (c) => cloth.spots[6 * (n + 1) + c].p.z;
    expect(row(6) - row(5)).toBeLessThan(0.05);
  });

  it('comes out as a geometry held wholly by its bones', () => {
    const g = sheet(3).settle().geometry();
    const w = g.attributes.skinWeight;
    for (let i = 0; i < w.count; i += 1) expect(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i)).toBeCloseTo(1);
  });
});
