/**
 * Which mouth each sound makes, on the faces that can make one.
 *
 * The mouth used to follow loudness alone for a dialogue's second character and
 * for everyone in AR, and stayed ajar during p, b and m everywhere, though the
 * avatars from Avaturn and Streamoji bring 52 shapes or more. /teste/boca shows
 * both ways side by side. Sounds come as the letters the server makes of Azure's visemes (backend/controllers/ttsController.js):
 *
 *   A ah/eh · B p b m · C ee/ih · D t d n l r · E oh · F oo · G f v · H s sh · X silence
 */
export const SOUNDS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

const RECIPES = {
  // One shape per sound, made for this: Avaturn's T2, Ready Player Me.
  visemes: {
    A: { viseme_aa: 0.85 }, B: { viseme_PP: 1 }, C: { viseme_I: 0.75 }, D: { viseme_DD: 0.75 },
    E: { viseme_O: 0.85 }, F: { viseme_U: 0.9 }, G: { viseme_FF: 1 }, H: { viseme_SS: 0.8 },
  },
  // ARKit's 52: parts of a face, put together. Streamoji and others.
  arkit: {
    A: { jawOpen: 0.5, mouthLowerDownLeft: 0.25, mouthLowerDownRight: 0.25, mouthUpperUpLeft: 0.15, mouthUpperUpRight: 0.15 },
    B: { mouthPressLeft: 0.5, mouthPressRight: 0.5, mouthRollLower: 0.25, mouthRollUpper: 0.2 },
    C: { jawOpen: 0.18, mouthStretchLeft: 0.35, mouthStretchRight: 0.35, mouthSmileLeft: 0.25, mouthSmileRight: 0.25, mouthLowerDownLeft: 0.2, mouthLowerDownRight: 0.2 },
    D: { jawOpen: 0.2, mouthLowerDownLeft: 0.25, mouthLowerDownRight: 0.25, mouthUpperUpLeft: 0.15, mouthUpperUpRight: 0.15 },
    E: { jawOpen: 0.35, mouthFunnel: 0.55 },
    F: { jawOpen: 0.12, mouthPucker: 0.7, mouthFunnel: 0.25 },
    G: { jawOpen: 0.08, mouthRollLower: 0.55, mouthUpperUpLeft: 0.25, mouthUpperUpRight: 0.25 },
    H: { jawOpen: 0.06, mouthStretchLeft: 0.3, mouthStretchRight: 0.3, mouthLowerDownLeft: 0.3, mouthLowerDownRight: 0.3, mouthUpperUpLeft: 0.2, mouthUpperUpRight: 0.2 },
  },
  // VALID's own phonemes; the teeth mesh has a t_ copy of each. A and E at
  // about full weight are a shout: the jaw drops to the neck.
  valid: {
    A: { AE_AA: 0.55 }, B: { MPB_Up: 0.8, MPB_Down: 0.8, MPB: 0.8 }, C: { Ax_E: 0.8 }, D: { TD_I: 0.8 },
    E: { AO_a: 0.6 }, F: { UW_U: 0.9 }, G: { FV: 0.9 }, H: { S: 0.8 },
  },
  // Microsoft Rocketbox: the same sounds as 'visemes', but its open vowels go
  // much further. At that recipe's weights every "ah" was a scream.
  rocketbox: {
    A: { AA_VI_10_aa: 0.45 }, B: { AA_VI_01_PP: 1 }, C: { AA_VI_12_I: 0.6 }, D: { AA_VI_04_DD: 0.6 },
    E: { AA_VI_13_O: 0.55 }, F: { AA_VI_14_U: 0.8 }, G: { AA_VI_02_FF: 0.9 }, H: { AA_VI_07_SS: 0.7 },
  },
};

/** How open a jaw alone is for each sound: all a face without shapes can do. */
export const JAW_OPEN = { A: 1, B: 0, C: 0.4, D: 0.35, E: 0.75, F: 0.3, G: 0.12, H: 0.18, X: 0 };

/** A shape's name without its rig's trimmings: 'h_teeth.t_FV_h' is FV. */
export const plainName = (name) => String(name).replace(/^.*\./, '').replace(/^t_(?=.*_h$)/, '').replace(/_h$/, '');

/** 'visemes', 'rocketbox', 'arkit', 'valid', or 'jaw' for a face with no shapes to use. */
export function mouthKind(names) {
  const has = new Set(names.map(plainName));
  if (['viseme_aa', 'viseme_PP', 'viseme_O'].every((n) => has.has(n))) return 'visemes';
  // Before ARKit, which these faces also have.
  if (['AA_VI_10_aa', 'AA_VI_01_PP', 'AA_VI_13_O'].every((n) => has.has(n))) return 'rocketbox';
  if (['jawOpen', 'mouthFunnel', 'mouthPucker'].every((n) => has.has(n))) return 'arkit';
  if (['AE_AA', 'MPB_Up', 'AO_a'].every((n) => has.has(n))) return 'valid';
  return 'jaw';
}

/** The sound at a moment of the recording; 'X' between and outside them. */
export function soundAt(cues, time) {
  const cue = cues?.find((c) => time >= c.start && time < c.end);
  return cue ? String(cue.value).toUpperCase() : 'X';
}

// Further apart than this, two frames are a jump (a pause, a seek), not a slow phone.
const SLOWEST_FRAME = 0.25;

/**
 * The sound to show now, given when the last frame was. Lips meet for a p, b
 * or m in as little as 40 ms, and at 12 frames a second one in two of them fell
 * between frames and was never seen. A closure missed that way is shown in the
 * frame after it: a little late reads as speech, open lips on an m do not.
 */
export function soundSince(cues, last, time) {
  const now = soundAt(cues, time);
  const gap = time - last;
  if (now === 'B' || !(gap > 0 && gap <= SLOWEST_FRAME)) return now;
  const missed = cues.some((c) => c.start > last && c.end <= time && String(c.value).toUpperCase() === 'B');
  return missed ? 'B' : now;
}

/**
 * The weights for a sound, by plain name. Loudness only shades the open ones:
 * lips that meet for a "p" or touch the teeth for an "f" do so however softly
 * it is said.
 */
export function shapesFor(kind, sound, level = 1) {
  const recipe = RECIPES[kind]?.[sound] || {};
  const strength = sound === 'B' || sound === 'G' ? 1 : 0.55 + 0.45 * Math.min(1, Math.max(0, level));
  return Object.fromEntries(Object.entries(recipe).map(([name, w]) => [name, w * strength]));
}

// Seconds to get most of the way to a new shape: quicker for lips that meet.
const EASE = 0.045;
const EASE_SHUT = 0.025;

/** Drives one avatar's mouth, sound by sound, through its LipSyncController. */
export class MouthShapes {
  constructor(lipSync) {
    this.lipSync = lipSync;
    this.entries = lipSync._morphTargets.map(({ name, mesh, index }) => ({ name: plainName(name), mesh, index }));
    this.kind = mouthKind(this.entries.map((e) => e.name));
    const used = new Set(Object.values(RECIPES[this.kind] || {}).flatMap(Object.keys));
    this.entries = this.entries.filter((e) => used.has(e.name));
    this.weights = Object.fromEntries([...used].map((n) => [n, 0]));
    this.open = 0;
  }

  /** Lets go of every shape at once. */
  reset() {
    this.open = 0;
    for (const name of Object.keys(this.weights)) this.weights[name] = 0;
    for (const { mesh, index } of this.entries) mesh.morphTargetInfluences[index] = 0;
    if (this.kind === 'jaw') this.lipSync.resetMouth();
  }

  /** Not yet back to a closed mouth. */
  get isOpen() {
    return this.open > 0.01 || Object.values(this.weights).some((w) => w > 0.01);
  }

  /** @param {string} sound  @param {number} level  loudness, 0 to 1 */
  update(delta, sound, level = 1) {
    const ease = 1 - Math.exp(-delta / (sound === 'B' ? EASE_SHUT : EASE));
    if (this.kind === 'jaw') {
      const target = (JAW_OPEN[sound] ?? 0) * (0.55 + 0.45 * Math.min(1, level));
      this.open += (target - this.open) * ease;
      this.lipSync.setMouthOpen(this.open);
      return;
    }
    const target = shapesFor(this.kind, sound, level);
    for (const name of Object.keys(this.weights)) this.weights[name] += ((target[name] || 0) - this.weights[name]) * ease;
    for (const { name, mesh, index } of this.entries) mesh.morphTargetInfluences[index] = this.weights[name];
  }
}
