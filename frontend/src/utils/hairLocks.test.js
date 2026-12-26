import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { COMBS, hairLocks, ponytail, twoBraids } from './hairLocks';
import { hairTint, headSurface } from './hairShapes';
import { HAIR_STYLES } from './avatarMaker';

// A head of 9 cm, its cap of hair the upper half and a little larger.
const ball = new THREE.SphereGeometry(0.09, 32, 24);
const centre = new THREE.Vector3();
const surface = headSurface(ball.attributes.position.array, ball.index.array, centre);
const half = new THREE.SphereGeometry(0.092, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2);
const cap = { points: half.attributes.position.array, index: half.index.array };
const spots = (g) => Array.from({ length: g.attributes.position.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(g.attributes.position, i));

describe('locks', () => {
  it('has a way to comb each, for a style that exists', () => {
    const ids = HAIR_STYLES.filter((h) => h.painted).map((h) => h.id);
    for (const id of Object.keys(COMBS)) expect(ids).toContain(id);
  });

  it('lay every style on the head, never in it, not past the hairline, and light enough for a phone', () => {
    for (const [id, comb] of Object.entries(COMBS)) {
      const g = hairLocks(cap, surface, comb);
      const all = spots(g);
      expect(all.length, id).toBeGreaterThan(500);
      expect(g.index.count / 3, id).toBeLessThan(32000);
      for (const p of all) { expect(p.length(), id).toBeGreaterThan(0.086); expect(p.y, id).toBeGreaterThan(-0.03); }
    }
  });

  it('come out the same every time, and none from where the hair has ended', () => {
    const [a, b] = [0, 1].map(() => hairLocks(cap, surface, COMBS.short));
    expect(a.attributes.position.array).toEqual(b.attributes.position.array);
    const above = Float32Array.from({ length: cap.points.length / 3 }, (_, i) => cap.points[i * 3 + 1] - 0.04);
    for (const p of spots(hairLocks({ ...cap, above }, surface, COMBS.fade))) expect(p.y).toBeGreaterThan(0.02);
  });
});

describe('tied hair', () => {
  it('hangs a tail behind, and a braid on each side, down to the shoulder', () => {
    const tail = new THREE.Box3().setFromBufferAttribute(ponytail(surface).locks.attributes.position);
    expect(tail.max.z).toBeLessThan(0);
    expect(tail.min.y).toBeLessThan(-0.1);
    const two = new THREE.Box3().setFromBufferAttribute(twoBraids(surface, () => -0.14).braids.attributes.position);
    expect(two.min.x).toBeCloseTo(-two.max.x, 1);
    expect(two.min.y).toBeGreaterThan(-0.16);
  });
});

describe('the colour of hair', () => {
  it('stays the one chosen, and in range for a file', () => {
    for (const hex of ['#1f1b1a', '#a7a7a7', '#5a78c8', '#ffffff']) for (const v of hairTint(hex).toArray()) { expect(v).toBeGreaterThan(0); expect(v).toBeLessThanOrEqual(1); }
    const [dark, grey] = ['#1f1b1a', '#a7a7a7'].map((h) => hairTint(h).r);
    expect(grey).toBeGreaterThan(dark * 4);
  });
});
