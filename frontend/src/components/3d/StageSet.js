import * as THREE from 'three';
import { heights } from '../../utils/stageSet';
import { buildPlace, buildProp } from './stageShapes';

const discard = (object) => object.traverse((node) => { if (node.isMesh) { node.geometry.dispose(); node.material.dispose(); } });

/** The place and the things of the scene on stage, changed only where they changed. */
export class StageSet {
  constructor(parent) {
    this.group = new THREE.Group();
    this.group.name = 'stage_set';
    parent.add(this.group);
    this.placeId = '';
    this.place = null;
    this.props = [];
    this.shown = 1;
  }

  set(place, props) {
    if (place !== this.placeId) {
      if (this.place) { this.group.remove(this.place); discard(this.place); }
      this.placeId = place;
      this.place = place ? buildPlace(place) : null;
      if (this.place) this.group.add(this.place);
      this.fit(this.aspect);
    }
    // The same things in the same order only move: dragged along a slider, one was built again at every step.
    if (props.map((p) => p.id).join() !== this.props.map((p) => p.userData.id).join()) {
      this.props.forEach((mesh) => { this.group.remove(mesh); discard(mesh); });
      this.props = props.map(({ id }) => { const mesh = buildProp(id); mesh.userData.id = id; this.group.add(mesh); return mesh; });
    }
    const up = heights(props);
    this.props.forEach((mesh, i) => mesh.position.set(props[i].x, up[i], props[i].z));
    this.fade(this.shown, true);
  }

  /**
   * On an upright phone what stood at the sides was out of the picture, and
   * every place was a bare wall: there, both sides come closer to the middle.
   */
  fit(aspect = 1.6) {
    this.aspect = aspect;
    const inward = 0.55 * THREE.MathUtils.clamp((1.1 - aspect) / 0.5, 0, 1);
    this.place?.children.slice(1).forEach((half, i) => { half.position.x = i ? -inward : inward; });
  }

  /** Comes and goes with the title card, which has the dark stage to itself. */
  fade(shown, force = false) {
    if (shown === this.shown && !force) return;
    this.shown = shown;
    this.group.visible = shown > 0;
    this.group.traverse((node) => {
      if (!node.isMesh) return;
      if (node.material.transparent !== shown < 1) { node.material.transparent = shown < 1; node.material.needsUpdate = true; }
      node.material.opacity = shown;
    });
  }

  dispose() { discard(this.group); this.group.removeFromParent(); }
}
