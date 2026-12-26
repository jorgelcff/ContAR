import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { HAIR_GROUPS, HAIR_STYLES, NEW_LOOK, hairSizes } from './avatarMaker';
import { FALLS, knotBand, looseHair, oneBraid, topKnot } from './hairLong';
import { headSurface } from './hairShapes';

// A head of 9 cm, hair on all but the face, and shoulders as a level 19 cm down.
const ball = new THREE.SphereGeometry(0.09, 32, 24);
const surface = headSurface(ball.attributes.position.array, ball.index.array, new THREE.Vector3());
const grows = (p) => p.y > 0.035 || (p.z < 0 && p.y > -0.04);
const shoulders = (x, z) => (Math.abs(z) < 0.05 && Math.abs(x) < 0.18 ? -0.19 : -Infinity);
const made = (id, more = {}) => looseHair(surface, grows, { ...FALLS[id], ...more }, { floor: shoulders });
const spots = (g) => Array.from({ length: g.attributes.position.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(g.attributes.position, i));
const lowest = (g) => Math.min(...spots(g).map((p) => p.y));

describe('hair that falls', () => {
  it('has a way to make each style that says it falls, and no other', () => {
    expect(HAIR_STYLES.filter((h) => h.falls).map((h) => h.id).sort()).toEqual(Object.keys(FALLS).sort());
  });

  it('keeps out of the head and off the face, and is light enough for a phone', () => {
    for (const id of Object.keys(FALLS)) {
      const g = made(id);
      const all = spots(g);
      expect(all.every((p) => [p.x, p.y, p.z].every(Number.isFinite)), id).toBe(true);
      expect(g.index.count / 3, id).toBeLessThan(45000);
      expect(Math.min(...all.map((p) => p.length())), id).toBeGreaterThan(0.085);
      const eyes = all.filter((p) => p.z > 0.07 && Math.abs(p.x) < 0.035 && p.y < -0.01 && p.y > -0.08);
      expect(eyes.length, id).toBe(0);
    }
  });

  it('goes in front of or behind the shoulder, never through it', () => {
    const through = spots(made('longstraight')).filter((p) => p.y < -0.2 && Math.abs(p.z) < 0.04 && Math.abs(p.x) < 0.17);
    expect(through.length).toBe(0);
    expect(lowest(made('longstraight'))).toBeLessThan(-0.3);
  });

  it('is as long as it is asked to be, and the same each time', () => {
    expect(lowest(made('longwavy', { length: 0.2 }))).toBeGreaterThan(lowest(made('longwavy')) + 0.08);
    expect(made('bob').attributes.position.array).toEqual(made('bob').attributes.position.array);
  });

  it('ties a knot on top, a band behind and one braid down the back', () => {
    const box = (g) => new THREE.Box3().setFromBufferAttribute(g.attributes.position);
    expect(box(topKnot(surface).locks).max.y).toBeGreaterThan(0.11);
    expect(box(knotBand(surface)).max.z).toBeLessThan(0);
    const [short, long] = [0.6, 1.4].map((l) => box(oneBraid(surface, shoulders, 1, l).braids));
    expect(short.max.z).toBeLessThan(0);
    expect(long.min.y).toBeLessThan(short.min.y - 0.1);
  });
});

describe('the length and volume of a hairstyle', () => {
  it('changes only what the style has, and nothing in the middle', () => {
    const style = (id) => HAIR_STYLES.find((h) => h.id === id);
    expect(hairSizes(NEW_LOOK, style('longwavy'))).toEqual({ long: 1, full: 1 });
    expect(hairSizes({ hairLength: 1, hairVolume: 1 }, style('bald'))).toEqual({ long: 1, full: 1 });
    expect(hairSizes({ hairLength: 1, hairVolume: -1 }, style('longwavy')).long).toBeGreaterThan(1.4);
    expect(hairSizes({ hairVolume: -1 }, style('afro')).full).toBeGreaterThan(0.4);
  });

  it('has every style in one of the groups shown', () => {
    for (const h of HAIR_STYLES) expect(Object.keys(HAIR_GROUPS), h.id).toContain(h.group);
    expect(new Set(HAIR_STYLES.map((h) => h.id)).size).toBe(HAIR_STYLES.length);
  });
});
