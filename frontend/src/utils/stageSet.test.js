import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import i18n from '../i18n';
import '../i18nStage';
import { buildPlace, buildProp } from '../components/3d/stageShapes';
import { StageSet } from '../components/3d/StageSet';
import { SHOTS } from './stageFraming';
import { addProp, heights, MAX_PROPS, PLACES, PROPS, REACH, SPOTS, spotOf, stageForSave, stageFromContent } from './stageSet';

const server = createRequire(import.meta.url)('../../../backend/utils/stageSet.js');

describe('the lists', () => {
  it('are the same on the server', () => {
    expect(server.PLACES).toEqual(PLACES.map((p) => p.id));
    expect(server.PROPS).toEqual(PROPS.map((p) => p.id));
    expect(server.SHOTS).toEqual(SHOTS.map((s) => s.id));
    expect([server.MAX_PROPS, server.REACH]).toEqual([MAX_PROPS, REACH]);
  });

  it('have a picture and a name in the four languages', () => {
    for (const { picture, labelKey } of [...PLACES, ...PROPS, ...SHOTS, { picture: '/stage/shot-whole.webp', labelKey: 'shWhole' }]) {
      expect(existsSync(`public${picture}`), picture).toBe(true);
      for (const lng of ['pt', 'en', 'es', 'fr']) expect(i18n.exists(labelKey, { lng, fallbackLng: [] }), `${labelKey} ${lng}`).toBe(true);
    }
  });
});

describe('what a scene saves', () => {
  it('is nothing for a scene with neither', () => {
    expect(stageForSave(stageFromContent({}))).toEqual({});
    expect(stageForSave(stageFromContent(undefined))).toEqual({});
  });

  it('comes back the same, and what is not known is dropped', () => {
    const content = { place: 'home', props: [{ id: 'ball', x: 0.75, z: 0.15 }], shot: 'face' };
    expect(stageForSave(stageFromContent(content))).toEqual(content);
    expect(stageFromContent({ place: 'castle', props: [{ id: 'sword' }, null, { id: 'ball', x: 99, z: 'a' }], shot: 'feet' }))
      .toEqual({ place: '', props: [{ id: 'ball', x: 2, z: 0 }], shot: '' });
    expect(server.sanitizeStage(content)).toEqual(stageFromContent(content));
  });
});

describe('putting things', () => {
  it('each on a spot nobody took, and no more than the limit', () => {
    let props = [];
    for (const id of ['ball', 'plant', 'chair', 'books']) props = addProp(props, id);
    expect(props.map(spotOf)).toEqual(['left', 'right', 'front']);
    expect(props).toHaveLength(MAX_PROPS);
  });

  it('what is small goes on the table that is there, and stands on it', () => {
    const props = addProp(addProp([], 'table'), 'lunch');
    expect(heights(props)).toEqual([0, 0.66]);
    expect(heights([props[0], { ...props[1], x: 0.75 }])).toEqual([0, 0]);
  });
});

describe('the shapes', () => {
  it('stand on the floor, and leave the middle to the character', () => {
    for (const { id } of PROPS) expect(new THREE.Box3().setFromObject(buildProp(id)).min.y, id).toBeCloseTo(0, 1);
    for (const { id } of PLACES) {
      const set = new StageSet(new THREE.Scene());
      set.set(id, []);
      // Upright phone: both sides moved in. Nothing may stand where they do.
      set.fit(0.5);
      set.group.updateMatrixWorld(true);
      const v = new THREE.Vector3();
      for (const half of set.place.children.slice(1)) {
        const { position } = half.geometry.attributes;
        for (let i = 0; i < position.count; i += 1) {
          v.fromBufferAttribute(position, i).applyMatrix4(half.matrixWorld);
          expect(v.z > -0.5 && Math.abs(v.x) < 0.5, `${id} ${v.toArray()}`).toBe(false);
        }
      }
      set.dispose();
    }
  });

  it('are light: a place in three draws and under 5000 triangles', () => {
    for (const { id } of PLACES) {
      const { children } = buildPlace(id);
      expect(children).toHaveLength(3);
      expect(children.reduce((n, m) => n + m.geometry.attributes.position.count / 3, 0)).toBeLessThan(5000);
    }
  });

  it('are kept when only moved, and all let go at the end', () => {
    const scene = new THREE.Scene();
    const set = new StageSet(scene);
    set.set('home', [{ id: 'ball', x: 0, z: 0 }]);
    const [ball] = set.props;
    const { place } = set;
    set.set('home', [{ id: 'ball', x: 1, z: 0 }]);
    expect(set.props[0]).toBe(ball);
    expect(set.place).toBe(place);
    expect(ball.position.x).toBe(1);
    set.fade(0);
    set.set('clinic', []);
    expect(set.group.visible).toBe(false);
    expect(set.group.children).toHaveLength(1);
    set.dispose();
    expect(scene.children).toHaveLength(0);
  });

  it('has every spot within reach', () => {
    for (const s of SPOTS) expect(stageFromContent({ props: [{ id: 'ball', x: s.x, z: s.z }] }).props[0]).toEqual({ id: 'ball', x: s.x, z: s.z });
  });
});
