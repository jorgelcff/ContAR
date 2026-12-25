import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { boxBraids, coilyHair, cornrows, finer, headReach, scalpPatch, seeded } from './hairShapes';

// A head: a ball of 9 cm, hair on what is above and behind the face.
const ball = new THREE.SphereGeometry(0.09, 32, 24);
const points = Float32Array.from(ball.attributes.position.array);
const uv = ball.attributes.uv.array;
const index = ball.index.array;
const centre = new THREE.Vector3(0, 0, 0);
const directions = (u, v) => ({ x: -Math.cos(u * 2 * Math.PI) * Math.sin(v * Math.PI), y: Math.cos(v * Math.PI), z: Math.sin(u * 2 * Math.PI) * Math.sin(v * Math.PI) });
const patch = scalpPatch(points, uv, index, (u, v) => { const d = directions(u, 1 - v); return d.y > 0.35 || (d.z < -0.1 && d.y > -0.4); });
const reach = headReach(points, centre);
const each = (geometry, see) => { const p = new THREE.Vector3(); for (let i = 0; i < geometry.attributes.position.count; i += 1) see(p.fromBufferAttribute(geometry.attributes.position, i)); };

describe('the scalp', () => {
  it('has one hairline, not one more at each seam of the picture', () => {
    // On the seam at the back of the ball, well inside the hair.
    const back = patch.position.map((p, i) => [p, patch.edge[i]]).filter(([p]) => p.y > 0.07);
    expect(back.length).toBeGreaterThan(5);
    for (const [, d] of back) expect(d).toBeGreaterThan(0.02);
    expect(patch.edge.some((d) => d === 0)).toBe(true);
  });

  it('is the same scalp with four times the triangles', () => {
    const fine = finer(patch);
    expect(fine.faces).toHaveLength(patch.faces.length * 4);
    expect(fine.edge.every(Number.isFinite)).toBe(true);
  });
});

describe('hair made here', () => {
  it('comes out the same every time', () => {
    const [a, b] = [seeded(3), seeded(3)];
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    const twice = [0, 1].map(() => boxBraids(patch, centre, reach).attributes.position.array);
    expect(twice[0]).toEqual(twice[1]);
  });

  it('grows an afro outward, to nothing at the hairline', () => {
    const { solid, loose } = coilyHair(patch, centre, { depth: 0.07, layers: 4 });
    const box = new THREE.Box3();
    each(solid, (p) => { expect(p.length()).toBeGreaterThan(0.089); box.expandByPoint(p); });
    expect(box.max.y).toBeGreaterThan(0.14);
    expect(box.max.y).toBeLessThan(0.19);
    expect(loose.index.count).toBe(patch.faces.length * 3 * 4);
  });

  it('keeps braids off the face, on the head and light enough for a phone', () => {
    const braids = boxBraids(patch, centre, reach);
    let onFace = 0;
    let inside = 0;
    each(braids, (p) => {
      if (p.y < 0.01 && p.z > 0.05) onFace += 1;
      if (p.length() < 0.08) inside += 1;
    });
    expect(onFace).toBe(0);
    expect(inside).toBeLessThan(braids.attributes.position.count * 0.02);
    expect(braids.index.count / 3).toBeLessThan(40_000);
    expect([...braids.attributes.position.array].every(Number.isFinite)).toBe(true);
  });

  it('lays cornrows along the scalp', () => {
    const rows = cornrows(patch, centre, reach, { tail: 0.01 });
    expect(rows.index.count).toBeGreaterThan(0);
    each(rows, (p) => { if (p.y > 0.03) { expect(p.length()).toBeGreaterThan(0.08); expect(p.length()).toBeLessThan(0.115); } });
  });
});
