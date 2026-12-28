import * as THREE from 'three';

const HOME = { eye: [0, 1.6, 3.5], target: [0, 1, 0] };
// How far the picture may be dragged from who is on stage, in metres.
const REACH = 2.5;
const away = new THREE.Vector3();

/**
 * Where whoever is looking has turned, pulled or dragged the stage to, and the
 * way back. Without limits an author got lost: twelve turns of the wheel and a
 * drag put the camera under the floor, looking up through it at a leg.
 */
export class StageView {
  constructor(camera, controls, onMoved) {
    this.camera = camera;
    this.controls = controls;
    this.onMoved = onMoved;
    this.moved = false;
    camera.position.set(...HOME.eye);
    controls.target.set(...HOME.target);
    // Nearer, perspective swells whatever is in front.
    controls.minDistance = 0.9;
    controls.maxDistance = 14;
    // Level with what it looks at at the lowest, so never under the floor.
    controls.maxPolarAngle = Math.PI / 2;
    // What the view turns around before being dragged anywhere.
    this.anchor = controls.target.clone();
    this.reference = camera.clone();
  }

  /**
   * Before a turn or a zoom of a scene seen from closer: go around the heads.
   * Around the chest, coming near left the head far to the side of the lens,
   * and it was stretched. The camera stays where it is, so nothing jumps.
   */
  aim(point) {
    if (!point) return;
    away.copy(point).sub(this.anchor);
    this.anchor.add(away);
    this.controls.target.add(away);
  }

  /** After the controls, each frame. */
  update() {
    const { camera, controls, anchor } = this;
    away.copy(controls.target).sub(anchor).clampLength(0, REACH).add(anchor);
    away.y = Math.max(0.2, away.y);
    away.sub(controls.target);
    controls.target.add(away);
    camera.position.add(away);
    const moved = camera.position.distanceTo(away.set(...HOME.eye)) > 0.03;
    if (moved !== this.moved) { this.moved = moved; this.onMoved?.(moved); }
  }

  /**
   * The camera as if nothing had been dragged. The crop of a closer scene is
   * found with this one: found with the real one it ran after the head, so a
   * drag did not move the picture and only skewed it.
   */
  undragged() {
    const { camera, controls, anchor, reference } = this;
    reference.fov = camera.fov;
    reference.position.copy(camera.position).sub(controls.target).add(anchor);
    reference.quaternion.copy(camera.quaternion);
    return reference;
  }

  /** Held still, and back where it began: a view locked off the character would stay lost. */
  lock(locked) {
    this.controls.enabled = !locked;
    if (locked) this.home();
  }

  home() {
    const { controls, camera } = this;
    // Whatever turn is still easing out would go on after this.
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = true;
    camera.position.set(...HOME.eye);
    controls.target.set(...HOME.target);
    this.anchor.copy(controls.target);
    controls.update();
  }
}
