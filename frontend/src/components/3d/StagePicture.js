import * as THREE from 'three';
import { fitAcross, frameAsking, framePlaying } from '../../utils/stageFraming';
import { CloseShot } from './CloseShot';

// From the camera to where the characters stand, before anyone turns the view.
const STAGE_DISTANCE = 3.5;

/** Opaque in the middle, gone by the rim (alphaMap reads the green channel). */
function createFloorFade() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  const fade = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  fade.addColorStop(0, "#fff");
  fade.addColorStop(0.3, "#999");
  fade.addColorStop(1, "#000");
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(canvas);
}

/** The light, the floor and the title card's disc. */
export function lightStage(scene) {
  // Lights
  const hemi = new THREE.HemisphereLight(0xffeeb1, 0x080820, 1);
  scene.add(hemi);

  const dir = new THREE.DirectionalLight(0xffffff, 1.5);
  dir.position.set(5, 10, 5);
  dir.castShadow = true;
  dir.shadow.mapSize.set(2048, 2048);
  dir.shadow.camera.near = 0.1;
  dir.shadow.camera.far = 50;
  dir.shadow.camera.left = -10;
  dir.shadow.camera.right = 10;
  dir.shadow.camera.top = 10;
  dir.shadow.camera.bottom = -10;
  scene.add(dir);

  // The floor fades out before its edge, so there is light under the feet and
  // a shadow on it but no horizon line cutting across the background.
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(4, 64),
    new THREE.MeshStandardMaterial({
      color: 0x2a2a3e,
      roughness: 0.8,
      transparent: true,
      alphaMap: createFloorFade(),
    }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(0.95, 96),
    new THREE.MeshBasicMaterial({ color: 0xc8472b, toneMapped: false }),
  );
  disc.position.set(0, 1.12, -1.2);
  disc.visible = false;
  scene.add(disc);

  return { ground, disc };
}

/**
 * Which part of the stage the screen shows: under the scene marks, above a
 * question's answers, both characters of a dialogue, a closer view, or the
 * title card. It only ever crops the same picture.
 */
export class StagePicture {
  constructor({ container, camera, controls, view, set, ground, disc, opening, stillness }) {
    Object.assign(this, { container, camera, controls, view, set, ground, disc, stillness });
    // 0 = playing, 1 = title card. Starts already composed when the page opens
    // on the title, and eases from there.
    this.openness = opening ? 1 : 0;
    // The same for a question: 0 = playing, 1 = framed above its answers.
    this.asking = 0;
    this.lastFootroom = 0;
    // And for a scene seen from closer: 0 = whole bodies, 1 = close.
    this.closeness = 0;
    this.closeView = null;
    this.closeShot = new CloseShot();
  }

  /** `first` is an actor, `model` its body, `second` the ./DialogueStage.js. */
  compose(delta, { opening, headroom, footroom, calm, framing, first, model, second }) {
    const { container, camera, controls, view, set, ground, disc, stillness } = this;
    const target = opening ? 1 : 0;
    this.openness = stillness || calm || Math.abs(target - this.openness) < 0.002
      ? target
      : THREE.MathUtils.damp(this.openness, target, 5, delta);
    disc.visible = this.openness > 0;
    set.fade(1 - this.openness);
    // A place has its own floor, level with this one.
    ground.visible = !set.place || !set.shown;
    const covered = headroom;
    const foot = footroom;
    if (foot) this.lastFootroom = foot;
    const askTarget = foot ? 1 : 0;
    this.asking = stillness || calm || Math.abs(askTarget - this.asking) < 0.002
      ? askTarget
      : THREE.MathUtils.damp(this.asking, askTarget, 5, delta);
    // The first one's place counts even while it is empty, in the editor.
    const pair = second?.model ? [model, second.model] : null;
    const wanted = framing.shot;
    if (!this.openness && !covered && !this.asking && !pair && !wanted && !this.closeness) {
      container.dataset.shot = '';
      controls.panSpeed = 1;
      if (camera.view?.enabled) camera.clearViewOffset();
      return;
    }
    disc.scale.setScalar(this.openness);
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (!w || !h) return;
    // Beside the words when there is width for both, above them when not.
    // On a phone the stage also steps back, or the disc would run past both
    // sides of the screen and under the logo.
    const wide = w > h * 1.1;
    const back = wide ? 0 : 0.35 * this.openness;
    // While playing: the same picture, fitted into what is left below.
    const playing = framePlaying(h, covered);
    const asked = this.asking ? frameAsking(h, covered, this.lastFootroom) : playing;
    const top = THREE.MathUtils.lerp(playing.top, asked.top, this.asking) * (1 - this.openness);
    const height = THREE.MathUtils.lerp(THREE.MathUtils.lerp(playing.height, asked.height, this.asking), h, this.openness);
    const fit = h / height;
    const seen = fit + back;
    const x = (wide ? -0.2 * w * this.openness : (-back / 2) * w) - ((fit - 1) / 2) * w;
    const y = (wide ? 0 : (0.2 * this.openness - back / 2) * h) - top * fit;
    // Two characters: back a little more when they do not fit side by side,
    // around the middle of what is free, so the heads stay clear of it.
    const across = pair
      ? fitAcross(
        pair.map((m) => ({ x: m?.position.x ?? 0, z: m?.position.z ?? 0, scale: m?.scale.x ?? 1 })),
        STAGE_DISTANCE * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * (w / h) * seen,
        STAGE_DISTANCE,
      )
      : { back: 1, slide: 0 };
    const extra = 1 + (across.back - 1) * (1 - this.openness);
    const free = (covered + h - this.lastFootroom * this.asking) / 2 / h;
    const plain = {
      x: x - (extra - 1) * 0.5 * w * seen + across.slide * (1 - this.openness) * 0.5 * w * seen,
      y: y - (extra - 1) * free * h * seen,
      width: w * seen * extra,
      height: h * seen * extra,
    };
    const cut = stillness || calm;
    const actors = [first, second?.actor].filter((a) => a?.model);
    const next = this.closeShot.view({
      ...framing,
      actors, camera: view.undragged(), delta, cut, covered,
      distance: STAGE_DISTANCE, width: w, height: h, foot: this.lastFootroom * this.asking, plainWidth: plain.width,
    });
    // Between one character and the next there is nobody to look at: it stays.
    if (next || actors.length) this.closeView = next || this.closeView;
    const closeTarget = wanted && this.closeView && (next || !actors.length) ? 1 : 0;
    this.closeness = cut || Math.abs(closeTarget - this.closeness) < 0.002
      ? closeTarget
      : THREE.MathUtils.damp(this.closeness, closeTarget, 5, delta);
    // For the tests, once it got there.
    container.dataset.shot = this.closeness === 1 && !this.openness ? wanted : '';
    const near = this.closeView ? this.closeness * (1 - this.openness) : 0;
    const mix = (k) => (near ? THREE.MathUtils.lerp(plain[k], this.closeView[k], near) : plain[k]);
    camera.setViewOffset(w, h, mix('x'), mix('y'), mix('width'), mix('height'));
    // So that what is dragged stays under the finger in a crop as well.
    controls.panSpeed = mix('width') / w;
  }
}
