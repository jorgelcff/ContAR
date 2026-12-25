import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  boxBraids, boxParting, coilyHair, cornrows, finer, headSurface, puffs, rowParting, scalpPatch, seeded, shouldersUnder,
} from './hairShapes';

// A head: a ball of 9 cm, hair on what is above and behind the face.
const ball = new THREE.SphereGeometry(0.09, 32, 24);
const points = Float32Array.from(ball.attributes.position.array);
const uv = ball.attributes.uv.array;
const index = ball.index.array;
const centre = new THREE.Vector3(0, 0, 0);
const directions = (u, v) => ({ x: -Math.cos(u * 2 * Math.PI) * Math.sin(v * Math.PI), y: Math.cos(v * Math.PI), z: Math.sin(u * 2 * Math.PI) * Math.sin(v * Math.PI) });
const hairy = (d) => d.y > 0.35 || (d.z < -0.1 && d.y > -0.4);
const patch = scalpPatch(points, uv, index, (u, v) => hairy(directions(u, 1 - v)));
const surface = headSurface(points, index, centre);
const grows = (p) => hairy(p.clone().normalize());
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
    const twice = [0, 1].map(() => boxBraids(surface, grows).attributes.position.array);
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
    const braids = boxBraids(surface, grows);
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
    const rows = cornrows(surface, grows, { tail: 0.01 });
    expect(rows.index.count).toBeGreaterThan(0);
    each(rows, (p) => { if (p.y > 0.03) { expect(p.length()).toBeGreaterThan(0.084); expect(p.length()).toBeLessThan(0.097); } });
  });

  it('starts each row at the hairline, not in front of it', () => {
    const rows = cornrows(surface, grows, { tail: 0.01 });
    each(rows, (p) => { if (p.z > 0.02) expect(p.y / p.length()).toBeGreaterThan(0.25); });
  });

  it('follows a head that is no ball', () => {
    // A dent in the crown, which the evened-out ball of before went straight over.
    const dented = Float32Array.from(points);
    for (let i = 0; i < dented.length; i += 3) {
      const k = 1 - 0.12 * Math.exp(-((dented[i] / 0.03) ** 2) - ((dented[i + 2] / 0.03) ** 2)) * (dented[i + 1] > 0 ? 1 : 0);
      dented[i] *= k; dented[i + 1] *= k; dented[i + 2] *= k;
    }
    const head = headSurface(dented, index, centre);
    expect(head.reach(new THREE.Vector3(0, 1, 0))).toBeCloseTo(0.0792, 3);
    let far = 0;
    each(cornrows(head, grows, { tail: 0.01 }), (p) => {
      if (p.y > 0.04) far = Math.max(far, p.length() - head.reach(p.clone().normalize()));
    });
    expect(far).toBeLessThan(0.008);
  });

  it('sets two puffs on the head, one on each side and none on the face', () => {
    const { solid, loose, bands } = puffs(surface);
    const x = [];
    each(solid, (p) => { x.push(p.x); expect(p.z).toBeLessThan(0.07); expect(p.y).toBeGreaterThan(0); });
    expect(Math.max(...x)).toBeCloseTo(-Math.min(...x), 2);
    expect((solid.index.count + loose.index.count + bands.index.count) / 3).toBeLessThan(26000);
  });

  it('stops hanging braids at the shoulders', () => {
    const floor = () => -0.1;
    each(boxBraids(surface, grows, { floor }), (p) => expect(p.y).toBeGreaterThan(-0.101));
    const under = shouldersUnder([0.1, -0.2, 0, 0.1, -0.25, 0, 0, 0.05, 0], centre);
    expect(under(0.1, 0)).toBe(-0.2);
    expect(under(0, 0)).toBe(-Infinity);
  });

  it('parts the scalp between braids, not under them', () => {
    // A row runs down the middle, and so does the middle of a section at the back.
    expect(rowParting(new THREE.Vector3(0, 1, 0))).toBeGreaterThan(0.005);
    const across = Array.from({ length: 200 }, (_, i) => new THREE.Vector3(Math.sin(i / 200), Math.cos(i / 200), 0));
    for (const parting of [rowParting, boxParting]) {
      const all = across.map(parting);
      expect(Math.min(...all)).toBeLessThan(0.0005);
      expect(all.every((d) => d >= 0)).toBe(true);
    }
  });
});
