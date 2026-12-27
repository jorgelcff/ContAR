// The feeling on a face, for the poses that have one (utils/staticPoses.js).
//
// Every character spoke well and felt nothing: sad was a bent back under the
// same blank face. The shapes were there all along on most of them, under each
// library's own names; a face that only came with sounds gets its own made
// from where those move it (utils/syntheticMood.js).
import { mouthKind, plainName } from './mouthShapes';

const two = (name, w) => ({ [`${name}Left`]: w, [`${name}Right`]: w });
const RL = (name, w) => ({ [`R${name}`]: w, [`L${name}`]: w });
// The brow above the nose is one shape in ARKit and a pair on the measured body.
const inner = (w) => ({ browInnerUp: w, ...two('browInnerUp', w) });

const ARKIT = {
  // Wide as well as curved: a smile of the corners alone looked malicious.
  joy: { ...two('mouthSmile', 0.7), ...two('mouthStretch', 0.4), ...two('cheekSquint', 0.8), ...two('eyeSquint', 0.4), jawOpen: 0.08, viseme_I: 0.35 },
  warmth: { ...two('mouthSmile', 0.5), ...two('cheekSquint', 0.25) },
  sadness: { ...two('mouthFrown', 0.85), ...inner(0.85), ...two('eyeSquint', 0.35) },
  surprise: { ...inner(1), ...two('browOuterUp', 0.55), ...two('eyeWide', 0.8), jawOpen: 0.25 },
  anger: { ...two('browDown', 1.15), ...two('eyeSquint', 0.4), ...two('noseSneer', 0.5), ...two('mouthPress', 0.4), ...two('mouthFrown', 0.25) },
  worry: { ...inner(0.9), ...two('mouthFrown', 0.15), ...two('mouthStretch', 0.5), ...two('eyeWide', 0.5) },
  attention: { ...inner(0.25), ...two('browOuterUp', 0.2), ...two('mouthSmile', 0.25) },
  thought: { ...two('browDown', 0.35), ...two('eyeSquint', 0.2), ...two('mouthPress', 0.25) },
};

const VALID = {
  joy: { ...RL('smileClose', 0.9), ...RL('smileOpen', 0.8), ...RL('squint', 0.3), ...RL('browUp', 0.3) },
  warmth: { ...RL('smileClose', 0.95), ...RL('browUp', 0.15) },
  sadness: { ...RL('mouthSad', 1.1), ...RL('sad', 1.1), ...RL('browUp', 0.5) },
  surprise: { ...RL('browUp', 0.9), RRbrowUp: 0.9, LLbrowUp: 0.9, ...RL('eyeOpen', 0.8), MouthOpen: 0.3, t_MouthOpen: 0.3 },
  anger: { ...RL('browDown', 0.9), RRbrowDown: 0.5, LLbrowDown: 0.5, ...RL('squint', 0.35), ...RL('mouthSad', 0.25) },
  worry: { ...RL('pityful', 1.2), ...RL('sad', 0.6), ...RL('browUp', 0.4), ...RL('mouthSad', 0.4), ...RL('eyeOpen', 0.35) },
  attention: { ...RL('browUp', 0.3), ...RL('smileClose', 0.25) },
  thought: { ...RL('browDown', 0.35), ...RL('squint', 0.25) },
};

// A VRM has whole expressions instead, the same few in every file.
const VRM = {
  joy: { happy: 0.9 }, warmth: { happy: 0.4 }, sadness: { sad: 0.9 }, surprise: { surprised: 0.9 }, anger: { angry: 0.9 },
};

export const MOODS = Object.keys(ARKIT);

/** What each pose has on its face. The others keep the face they have. */
export const MOOD_OF = {
  happy: 'joy', celebrate: 'joy', clap: 'joy', wave: 'warmth', thumbs_up: 'warmth', present: 'warmth',
  sad: 'sadness', surprised: 'surprise', angry: 'anger', worried: 'worry', listen: 'attention', think: 'thought', shrug: 'attention',
};

/**
 * What an author can put on a face apart from the pose. Attention and thought
 * are not offered: without the body that goes with them, nobody could tell them
 * from a face at rest. The server repeats the
 * list (backend/utils/face.js): change both. '' is not here: it leaves the face
 * to the pose, as in every scene before this.
 */
export const FACES = [
  { id: 'neutral', labelKey: 'fcNeutral' },
  { id: 'joy', labelKey: 'fcJoy' },
  { id: 'warmth', labelKey: 'fcWarmth' },
  { id: 'sadness', labelKey: 'fcSadness' },
  { id: 'worry', labelKey: 'fcWorry' },
  { id: 'anger', labelKey: 'fcAnger' },
  { id: 'surprise', labelKey: 'fcSurprise' },
].map((f) => ({ ...f, picture: `/characters/moods/${f.id}.webp` }));

// What VRM scenes saved, when they had a choice of their own.
const FROM_VRM = { happy: 'joy', relaxed: 'warmth', sad: 'sadness', angry: 'anger', surprised: 'surprise' };

/** The face chosen for a saved character, or '' for the pose's own. */
export function faceOf(avatar) {
  if (FACES.some((f) => f.id === avatar?.face)) return avatar.face;
  return FROM_VRM[avatar?.vrmExpression] || '';
}

/** The feeling to show: the one chosen, else the pose's. Null for none. */
export function moodFor(preset, face) {
  if (face) return face === 'neutral' ? null : face;
  return MOOD_OF[String(preset || 'idle').toLowerCase()] || null;
}

// Its shapes have ARKit's names and go about half as far: at the same weights a
// smile there could not be told from a face at rest.
const ROCKETBOX = 1.7;
// Its two sides were not made alike: sad, one corner fell twice as far as the
// other, and "stretch" pulls the left one down. Measured, and evened here.
const ROCKETBOX_EVEN = { mouthFrownLeft: 0.7, mouthFrownRight: 1.5, mouthStretchLeft: 0.6 };
// Its smile alone curves a mouth that stays narrow, a smirk: the dimples and an
// "ee" widen it, and the brow lifts so that the eyes smile too.
const ROCKETBOX_JOY = { ...two('mouthSmile', 0.82), ...two('mouthDimple', 0.47), ...two('mouthStretch', 0.48), ...two('cheekSquint', 0.6), ...two('eyeSquint', 0.3), browInnerUp: 0.18, AA_VI_12_I: 0.5 };
// Some smile with a sound's shape, the one that shows the teeth, for want of another.
const opensMouth = (name) => /jawOpen|MouthOpen|viseme_|AA_VI_/.test(name);

/** The weights of a feeling on this kind of face, by plain name. */
export function moodShapes(kind, mood) {
  const shapes = (kind === 'rocketbox' && mood === 'joy') ? ROCKETBOX_JOY : ({ valid: VALID, vrm: VRM }[kind] || ARKIT)[mood] || {};
  if (kind !== 'rocketbox') return shapes;
  return Object.fromEntries(Object.entries(shapes).map(([name, w]) => [name, w * (opensMouth(name) ? 1 : ROCKETBOX * (ROCKETBOX_EVEN[name] ?? 1))]));
}

const EASE = 0.28;
// Of a smile, what is left while talking: all of it and lips never meet for a "p".
const WHILE_TALKING = 0.45;
const onMouth = (name) => /mouth|smile/i.test(name);

/** The shapes each expression of a VRM moves, as entries of one: a face can have several for the same feeling. */
function vrmEntries(vrm) {
  return (vrm?.expressionManager?.expressions || []).flatMap((expression) => (expression.binds || [])
    .filter((b) => Array.isArray(b.primitives) && Number.isInteger(b.index))
    .flatMap((b) => b.primitives.map((mesh) => ({ name: expression.expressionName, mesh, index: b.index, part: b.weight ?? 1 }))));
}

/** Holds a feeling on one face, under whatever its mouth is saying. */
export class FaceMood {
  /** @param {Array<{name: string, mesh: object, index: number}>} targets  a LipSyncController's
   *  @param {object} [vrm]  the VRM, when it is one */
  constructor(targets, vrm = null) {
    const own = vrmEntries(vrm);
    const all = own.length ? own : targets.map(({ name, mesh, index }) => ({ name: plainName(name), mesh, index }));
    this.kind = own.length ? 'vrm' : mouthKind(all.map((e) => e.name));
    const used = new Set(MOODS.flatMap((mood) => Object.keys(moodShapes(this.kind, mood))));
    this.entries = all.filter((e) => used.has(e.name)).map((e) => ({ ...e, laid: 0 }));
    this.weights = Object.fromEntries(this.entries.map((e) => [e.name, 0]));
    this.mood = null;
    this.talk = 0;
  }

  /** Whether this face can show anything. */
  get works() { return this.entries.length > 0; }

  /** Which feelings this face has shapes for. */
  get moods() {
    const has = new Set(this.entries.map((e) => e.name));
    return MOODS.filter((mood) => Object.keys(moodShapes(this.kind, mood)).some((name) => has.has(name)));
  }

  /**
   * The feeling its shapes really carry now, or null: something that writes on
   * the face after this can wipe it off, and one did, unnoticed by a test that
   * only asked which feeling was set.
   */
  get shown() {
    return this.mood && this.entries.some((e) => e.laid > 0.05 && e.mesh.morphTargetInfluences[e.index] > e.laid - 1e-3) ? this.mood : null;
  }

  set(mood) { this.mood = mood || null; }

  update(delta, talking = false) {
    this.lift();
    const k = 1 - Math.exp(-delta / EASE);
    this.talk += ((talking ? 1 : 0) - this.talk) * (1 - Math.exp(-delta / 0.12));
    const target = moodShapes(this.kind, this.mood);
    for (const name of Object.keys(this.weights)) this.weights[name] += ((target[name] || 0) - this.weights[name]) * k;
    this.lay();
  }

  /**
   * Speech and feeling share the lips, and each host moves the mouth in its own
   * order. So what the feeling added is taken off before speech writes, and put
   * back over whatever it wrote.
   */
  lift() {
    for (const e of this.entries) {
      if (e.laid) e.mesh.morphTargetInfluences[e.index] -= e.laid;
      e.laid = 0;
    }
  }

  lay() {
    for (const e of this.entries) {
      // A VRM's expression is the whole face, mouth included.
      const share = opensMouth(e.name) ? 1 - this.talk : onMouth(e.name) || this.kind === 'vrm' ? 1 - (1 - WHILE_TALKING) * this.talk : 1;
      const w = this.weights[e.name] * share * (e.part ?? 1);
      if (w < 1e-3) continue;
      e.laid = w;
      e.mesh.morphTargetInfluences[e.index] += w;
    }
  }
}
