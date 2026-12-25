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
  joy: { ...two('mouthSmile', 0.75), ...two('cheekSquint', 0.5), ...two('eyeSquint', 0.25), ...two('browOuterUp', 0.2) },
  warmth: { ...two('mouthSmile', 0.4), ...two('cheekSquint', 0.2) },
  sadness: { ...two('mouthFrown', 0.7), ...inner(0.85), ...two('eyeSquint', 0.2) },
  surprise: { ...inner(1), ...two('browOuterUp', 0.55), ...two('eyeWide', 0.8), jawOpen: 0.25 },
  anger: { ...two('browDown', 1.15), ...two('eyeSquint', 0.4), ...two('noseSneer', 0.5), ...two('mouthPress', 0.4), ...two('mouthFrown', 0.25) },
  worry: { ...inner(0.9), ...two('mouthFrown', 0.35), ...two('mouthStretch', 0.3), ...two('eyeWide', 0.25) },
  attention: { ...inner(0.25), ...two('browOuterUp', 0.2), ...two('mouthSmile', 0.25) },
  thought: { ...two('browDown', 0.35), ...two('eyeSquint', 0.2), ...two('mouthPress', 0.25) },
};

const VALID = {
  joy: { ...RL('smileClose', 0.8), ...RL('squint', 0.25), ...RL('browUp', 0.2) },
  warmth: { ...RL('smileClose', 0.45) },
  sadness: { ...RL('mouthSad', 0.7), ...RL('sad', 0.8), ...RL('browUp', 0.35) },
  surprise: { ...RL('browUp', 0.9), RRbrowUp: 0.9, LLbrowUp: 0.9, ...RL('eyeOpen', 0.8), MouthOpen: 0.3, t_MouthOpen: 0.3 },
  anger: { ...RL('browDown', 0.9), RRbrowDown: 0.5, LLbrowDown: 0.5, ...RL('squint', 0.35), ...RL('mouthSad', 0.25) },
  worry: { ...RL('pityful', 0.9), ...RL('mouthSad', 0.4), ...RL('eyeOpen', 0.2) },
  attention: { ...RL('browUp', 0.3), ...RL('smileClose', 0.25) },
  thought: { ...RL('browDown', 0.35), ...RL('squint', 0.25) },
};

export const MOODS = Object.keys(ARKIT);

/** What each pose has on its face. The others keep the face they have. */
export const MOOD_OF = {
  happy: 'joy', celebrate: 'joy', clap: 'joy', wave: 'warmth', thumbs_up: 'warmth', present: 'warmth',
  sad: 'sadness', surprised: 'surprise', angry: 'anger', worried: 'worry', listen: 'attention', think: 'thought', shrug: 'attention',
};

// Its shapes have ARKit's names and go about half as far: at the same weights a
// smile there could not be told from a face at rest.
const ROCKETBOX = 1.7;
const opensMouth = (name) => /jawOpen|MouthOpen/.test(name);

/** The weights of a feeling on this kind of face, by plain name. */
export function moodShapes(kind, mood) {
  const shapes = (kind === 'valid' ? VALID : ARKIT)[mood] || {};
  if (kind !== 'rocketbox') return shapes;
  return Object.fromEntries(Object.entries(shapes).map(([name, w]) => [name, w * (opensMouth(name) ? 1 : ROCKETBOX)]));
}

const EASE = 0.28;
// Of a smile, what is left while talking: all of it and lips never meet for a "p".
const WHILE_TALKING = 0.45;
const onMouth = (name) => /mouth|smile/i.test(name);

/** Holds a feeling on one face, under whatever its mouth is saying. */
export class FaceMood {
  /** @param {Array<{name: string, mesh: object, index: number}>} targets  a LipSyncController's */
  constructor(targets) {
    const all = targets.map(({ name, mesh, index }) => ({ name: plainName(name), mesh, index }));
    this.kind = mouthKind(all.map((e) => e.name));
    const used = new Set(MOODS.flatMap((mood) => Object.keys(moodShapes(this.kind, mood))));
    this.entries = all.filter((e) => used.has(e.name)).map((e) => ({ ...e, laid: 0 }));
    this.weights = Object.fromEntries(this.entries.map((e) => [e.name, 0]));
    this.mood = null;
    this.talk = 0;
  }

  /** Whether this face can show anything. */
  get works() { return this.entries.length > 0; }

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
      const share = opensMouth(e.name) ? 1 - this.talk : onMouth(e.name) ? 1 - (1 - WHILE_TALKING) * this.talk : 1;
      const w = this.weights[e.name] * share;
      if (w < 1e-3) continue;
      e.laid = w;
      e.mesh.morphTargetInfluences[e.index] += w;
    }
  }
}
