import * as THREE from 'three';
import { frameClose } from '../../utils/stageFraming';

const point = new THREE.Vector3();
const box = new THREE.Box3();

/**
 * Where the heads are, for a scene the author asked to see from closer: the
 * part of the plain picture to show (utils/stageFraming.js, frameClose).
 *
 * The picture does not chase the head. A pose sways it a few centimetres all
 * the time, and following that would move the whole scene; it goes after it
 * only when it went somewhere else, as in a bow or when the author moves the
 * character.
 */
export class CloseShot {
  constructor() { this.heads = []; }

  _head(i, actor, distance, delta, cut) {
    const { model, boneMapper } = actor;
    const scale = model.scale.y || 1;
    const bone = boneMapper?.get('head');
    if (bone) bone.getWorldPosition(point);
    else { box.setFromObject(model).getCenter(point); point.y = box.max.y - 0.25 * scale; }
    let kept = this.heads[i];
    if (kept?.model !== model) {
      // Hair and hats count, measured once: it goes through every vertex. A
      // seated body's box may still be the standing one, hence the limit.
      const above = box.setFromObject(model).max.y - point.y;
      kept = { model, at: point.clone(), above: above > 0.1 * scale && above < 0.42 * scale ? above : 0.24 * scale };
      this.heads[i] = kept;
    }
    const away = kept.at.distanceTo(point);
    if (away > 0.08 * scale) kept.moving = true;
    if (kept.moving && cut) kept.at.copy(point);
    else if (kept.moving) kept.at.lerp(point, 1 - Math.exp(-4 * delta));
    if (away < 0.01 * scale || cut) kept.moving = false;
    return {
      at: kept.at,
      above: kept.above,
      scale,
      tall: Math.max(0.3 * scale, kept.at.y - model.position.y),
      distance: Math.max(0.5, distance - kept.at.z),
    };
  }

  /** The middle of the heads, or null while nobody is there. */
  middle() {
    if (!this.heads.length) return null;
    return this.heads.reduce((sum, h) => sum.add(h.at), new THREE.Vector3()).divideScalar(this.heads.length);
  }

  /** @returns {{x, y, width, height} | null} null while nobody is there, or when it would not be closer. */
  view({ shot, actors, camera, distance, width, height, covered, foot, words, plainWidth, delta, cut }) {
    if (!shot || !actors.length) return null;
    this.heads.length = Math.min(this.heads.length, actors.length);
    camera.updateMatrixWorld();
    const focal = height / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const people = actors.map((actor, i) => {
      const head = this._head(i, actor, distance, delta, cut);
      point.copy(head.at);
      point.y += head.above;
      point.applyMatrix4(camera.matrixWorldInverse);
      const deep = Math.max(0.1, -point.z);
      return {
        x: width / 2 + (point.x / deep) * focal,
        top: height / 2 - (point.y / deep) * focal,
        // As from where the camera starts: turning the wheel still zooms.
        metre: focal / head.distance,
        scale: head.scale,
        tall: head.tall,
      };
    });
    return frameClose(shot, people, { width, height, covered, foot, words, plainWidth });
  }
}
