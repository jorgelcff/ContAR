import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { headSurface } from './hairShapes';
import { knotOf, wrap } from './headwear';

const ball = new THREE.IcosahedronGeometry(0.1, 5);
const points = Array.from(ball.attributes.position.array);
const index = Array.from({ length: points.length / 3 }, (_, i) => i);
const surface = headSurface(points, index, new THREE.Vector3(), () => false);

describe('wrap', () => {
  for (const big of [true, false]) {
    it(`covers the top of the head and never goes into it (${big ? 'turban' : 'scarf'})`, () => {
      const { geometry, nape } = wrap(surface, new THREE.Vector3(0, 0, 0.09), 1, big);
      const p = geometry.attributes.position;
      const spot = new THREE.Vector3();
      let top = 0;
      for (let i = 0; i < p.count; i += 1) {
        spot.fromBufferAttribute(p, i);
        expect(spot.length()).toBeGreaterThan(0.097);
        top = Math.max(top, spot.y);
      }
      expect(top).toBeGreaterThan(0.1);
      expect(nape.z).toBeLessThan(0);
      expect(knotOf(nape, 1).length).toBeGreaterThan(0);
    });
  }
});
