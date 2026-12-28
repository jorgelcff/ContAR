import * as THREE from 'three';
import { AvatarActor } from './AvatarActor';
import { faceOf } from '../../utils/faceMood';
import { SHUT } from '../../utils/speechMouth';

const MARK_COLOR = 0xf2b544;

/**
 * The second character and the turns between the two
 * (docs/historias-interativas.md, section 5), the same in the 2D view and in
 * both AR modes: each host keeps its own first character, renderer and loop,
 * and hands this the parent the second stands in.
 *
 * Who has the floor ("focus", 0 or 1) moves, gestures with their pose and has
 * the bubble; the other stands idle and turns their head toward them. A soft
 * ring on the floor marks who is speaking: no blinking, and it simply moves
 * from one to the other, so there is nothing to animate with reduced motion.
 */
export class DialogueStage {
  /**
   * @param {object} options
   * @param {THREE.Object3D} options.parent  where the second character stands
   * @param {{ load: Function }} options.loader  a GLTFLoader set up for avatars
   * @param {(url: string, ok: boolean) => void} [options.onSettled]
   *   called once the second model has arrived or failed, with its URL
   * @param {(url: string, event: ProgressEvent) => void} [options.onProgress]
   * @param {(model: THREE.Object3D, gltf: object) => void} [options.place]
   *   stands a freshly loaded model where it belongs
   */
  constructor({ parent, loader, onSettled, onProgress, place }) {
    this.parent = parent;
    this.loader = loader;
    this.onSettled = onSettled;
    this.onProgress = onProgress;
    this.place = place;
    this.url = '';
    this.actor = null;
    this.preset = 'idle';
    this.face = '';
    this.motion = {};
    this.loadId = 0;
    this.focus = null;
    this.mark = new THREE.Mesh(
      new THREE.RingGeometry(0.28, 0.36, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: MARK_COLOR, transparent: true, opacity: 0.5, depthWrite: false, toneMapped: false }),
    );
    this.mark.name = 'speaker-mark';
    // A host that empties its own group to change the first character leaves
    // what carries this alone (pages/ARPage.jsx, pages/ar/PseudoARScene.jsx).
    this.mark.userData.dialogueStage = true;
    this.mark.visible = false;
    this.mark.renderOrder = 1;
    parent.add(this.mark);
    this._spot = new THREE.Vector3();
  }

  /** The second character's model, for the bubble; null while there is none. */
  get model() { return this.actor?.model || null; }

  /**
   * Puts this character on stage, or takes the one there off with null.
   * Loads only when the model changes; a new pose or place is applied as is.
   */
  setSecond(second, { motion = {} } = {}) {
    this.motion = motion;
    const url = typeof second?.modelUrl === 'string' ? second.modelUrl.trim() : '';
    this.preset = second?.posePreset || 'idle';
    this.face = faceOf(second);
    if (url === this.url) {
      if (this.actor) {
        this.place?.(this.actor.model, this.actor.gltf);
        this._pose(true);
      }
      return;
    }
    this._release();
    this.url = url;
    if (!url) return;
    const id = ++this.loadId;
    this.loader.load(url, (gltf) => {
      if (id !== this.loadId) { disposeTree(gltf.scene); return; }
      const model = gltf.scene;
      model.userData.dialogueStage = true;
      model.traverse((node) => { if (node.isMesh) { node.castShadow = true; node.receiveShadow = true; } });
      this.place?.(model, gltf);
      this.parent.add(model);
      this.actor = new AvatarActor(gltf, { model, motion: this.motion });
      this._pose(true);
      this.actor.usePreset(this.preset);
      this.onSettled?.(url, true);
    }, (event) => { if (id === this.loadId) this.onProgress?.(url, event); }, () => {
      if (id !== this.loadId) return;
      this.onSettled?.(url, false);
    });
  }

  /** Only the face: the body goes on with what it was doing. */
  feel(face) {
    this.face = face || '';
    this.actor?.feel(this.face);
  }

  /** Lets go of the second character, so the next setSecond loads it anew: trying again after a failure. */
  forget() {
    this.loadId += 1;
    this._release();
  }

  /** Stands the second character again, e.g. once the first one has arrived. */
  replace() {
    if (this.actor) this.place?.(this.actor.model, this.actor.gltf);
  }

  setMotion(motion) {
    this.motion = motion;
    this.actor?.setMotion(motion);
  }

  /** The words the second character is saying now, for its gestures; '' when not. */
  setLine(text) { this.actor?.setNarrationText(text || ''); }

  /**
   * Once a frame, after the first character's own update.
   * @param {object} frame
   * @param {number} frame.delta
   * @param {AvatarActor|null} frame.primary  the first character
   * @param {0|1|null} frame.focus  who has the floor
   * @param {{sound: string|null, level: number}} [frame.mouth]  what the second's
   *   mouth says (utils/speechMouth.js); shut unless it is speaking
   * @param {boolean} [frame.still]  reduced motion or calm: turn at once
   */
  frame({ delta, primary, focus, mouth = SHUT, still = false }) {
    const second = this.actor;
    if (focus !== this.focus) {
      this.focus = focus;
      this._pose(false);
    }
    if (!second || !primary) {
      this.mark.visible = false;
      primary?.listenTo(null, { still });
      second?.update(delta);
      second?.say(SHUT, delta);
      return;
    }
    // Targets before the update: the second turns in this very frame, and the
    // first (already updated by its host) in the next one, 16 ms later.
    if (focus === 1) {
      primary.listenTo(second.headPosition(this._spot.clone()), { still });
      second.listenTo(null, { still });
    } else if (focus === 0) {
      second.listenTo(primary.headPosition(this._spot.clone()), { still });
      primary.listenTo(null, { still });
    } else {
      primary.listenTo(null, { still });
      second.listenTo(null, { still });
    }
    second.update(delta);
    second.say(focus === 1 ? mouth : SHUT, delta);
    const speaking = focus === 1 ? second.model : focus === 0 ? primary.model : null;
    this.mark.visible = Boolean(speaking);
    if (speaking) {
      speaking.getWorldPosition(this._spot);
      this.parent.worldToLocal(this._spot);
      this.mark.position.set(this._spot.x, this._spot.y + 0.01, this._spot.z);
    }
  }

  dispose() {
    this._release();
    this.loadId += 1;
    this.parent.remove(this.mark);
    this.mark.geometry.dispose();
    this.mark.material.dispose();
  }

  // Idle while the other speaks, its own pose otherwise.
  _pose(force) {
    if (!this.actor) return;
    const wanted = this.focus === 0 ? 'idle' : this.preset;
    // Listening too: whoever is sad does not stop being so while the other speaks.
    this.actor.feel(this.face);
    if (!force && wanted === this.actor.preset) return;
    this.actor.apply(wanted);
    // A walking pose moves the model; it goes back to its place, as the first
    // character's does in SceneCanvas.
    this.place?.(this.actor.model, this.actor.gltf);
  }

  _release() {
    if (this.actor) {
      this.parent.remove(this.actor.model);
      disposeTree(this.actor.model);
      this.actor.dispose();
      this.actor = null;
    }
    this.url = '';
  }
}

function disposeTree(object) {
  object?.traverse?.((node) => {
    if (!node?.isMesh) return;
    node.geometry?.dispose?.();
    const mats = Array.isArray(node.material) ? node.material : [node.material];
    for (const m of mats) m?.dispose?.();
  });
}
