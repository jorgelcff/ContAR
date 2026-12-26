/**
 * The measured body of the character maker (/teste/avatar): MakeHuman's, whose
 * data is CC0. Age, outline, weight and each part of the face are numbers, so a
 * child is not an adult made small and any age in between can be had.
 *
 * Here are its rules, without three.js; utils/humanBuild.js puts it together.
 */

const smooth = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
const between = (x, least, most) => Math.min(most, Math.max(least, x));

export const YEARS = { least: 5, most: 85 };
/** The four choices of age, as years. */
export const YEARS_OF = { child: 8, teen: 14, adult: 32, elder: 74 };
export const ageOf = (years) => (years < 12 ? 'child' : years < 18 ? 'teen' : years < 60 ? 'adult' : 'elder');

// Median stature by age, girls and boys together, in metres (WHO growth reference, 5 to 19 years).
const STATURE = [[5, 1.097], [6, 1.156], [7, 1.212], [8, 1.268], [9, 1.327], [10, 1.382], [11, 1.440], [12, 1.501], [13, 1.561], [14, 1.614], [15, 1.654], [16, 1.677], [18, 1.695]];
export function statureAt(years) {
  if (years <= STATURE[0][0]) return STATURE[0][1];
  for (let i = 1; i < STATURE.length; i += 1) {
    const [[a, x], [b, y]] = [STATURE[i - 1], STATURE[i]];
    if (years <= b) return x + ((y - x) * (years - a)) / (b - a);
  }
  return STATURE.at(-1)[1];
}

// How tall MakeHuman's baby, child and young adult are, between the two outlines.
const MADE = { baby: 0.602, child: 1.309, young: 1.66 };

/**
 * How much of each of the four modelled ages someone is. By stature while they
 * grow, or a child of eight came out as tall as one of six.
 */
export function agesOf(years) {
  if (years >= 25) { const old = between((years - 25) / 65, 0, 1); return { young: 1 - old, old }; }
  const tall = statureAt(years) * (MADE.young / 1.695);
  if (tall >= MADE.child) { const k = between((tall - MADE.child) / (MADE.young - MADE.child), 0, 1); return k < 1 ? { child: 1 - k, young: k } : { young: 1 }; }
  const k = (tall - MADE.baby) / (MADE.child - MADE.baby);
  return { baby: 1 - k, child: k };
}

/** From -1, the more curved outline, to 1, the straighter one: MakeHuman's own scale, never at its ends. */
export const outlineShare = (figure) => 0.5 + 0.46 * between(figure, -1, 1);

/**
 * Faces to start from, shown by number and all in one tone. `origin` is only how
 * MakeHuman's data divides the forms of a head; it is never shown nor tied to a tone.
 */
const face = (id, origin, brows, measures) => ({ id, origin, brows, measures, picture: `/characters/human/faces/${id}.webp` });
export const HUMAN_FACES = [
  face('h1', [0.85, 0.05, 0.1], 0, { oval: 0.6, eyes: 0.35, cheekbones: 0.4, smile: 0.51, browsHigh: 0.3 }),
  face('h2', [0.1, 0.1, 0.8], 1, { oval: 0.4, noseWide: -0.2, smile: 0.42, eyes: 0.2 }),
  face('h3', [0.05, 0.9, 0.05], 0, { round: 0.5, smile: 0.42, eyesFold: 0.3 }),
  face('h4', [0.6, 0.05, 0.35], 3, { square: 0.6, jaw: 0.3, noseWide: 0.3, lipsLow: 0.3, smile: 0.34 }),
  face('h5', [0.2, 0.35, 0.45], 0, { heart: 0.6, eyes: 0.4, chin: -0.2, smile: 0.51 }),
  face('h6', [0.45, 0.35, 0.2], 0, { round: 0.7, cheeks: 0.5, noseWide: 0.4, smile: 0.59 }),
  face('h7', [0.1, 0.05, 0.85], 3, { long: 0.6, noseLong: 0.4, noseHump: 0.5, chinOut: 0.2, smile: 0.34 }),
  face('h8', [0.1, 0.75, 0.15], 2, { diamond: 0.6, cheekbones: 0.6, eyesTilt: 0.4, smile: 0.34 }),
  face('h9', [0.7, 0.2, 0.1], 0, { long: 0.4, cheekbones: 0.5, forehead: 0.3, lipsUp: 0.4, lipsLow: 0.4, smile: 0.42 }),
  face('h10', [0.05, 0.3, 0.65], 0, { round: 0.4, noseTip: 0.5, noseLong: -0.4, eyes: 0.4, cheeks: 0.3, smile: 0.59 }),
  face('h11', [0.35, 0.15, 0.5], 3, { oval: 0.3, browsHigh: -0.3, eyesOpen: -0.2, noseOut: 0.4, jaw: 0.2, smile: 0.26 }),
  face('h12', [0.3, 0.6, 0.1], 3, { square: 0.5, noseWide: 0.5, nostrils: 0.4, cheeks: 0.2, smile: 0.42 }),
];
export const humanFace = (id) => HUMAN_FACES.find((f) => f.id === id) || HUMAN_FACES[0];

/** What can be adjusted, each from -1 to 1, and the measures of MakeHuman it moves. */
export const HUMAN_PARTS = {
  eyes: { eyes: 1 }, eyesApart: { eyesApart: 0.8 }, eyesTilt: { eyesTilt: 0.9 }, noseWide: { noseWide: 1, nostrils: 0.4 }, noseLong: { noseLong: 0.8, noseOut: 0.4 },
  mouthWide: { mouthWide: 0.8 }, lips: { lipsUp: 0.8, lipsLow: 0.8, lipsHighUp: 0.4, lipsHighLow: 0.4 }, cheeks: { cheeks: 1 }, jaw: { jaw: 0.9 }, chin: { chin: 0.8 }, ears: { ears: 0.8, earsOut: 0.3 }, uneven: { uneven: 1 },
};

const CALM = 0.22;
export const canBePregnant = (years) => years >= 18;

/** Two faces and how far from one to the other, with the adjustments, as measures. */
export function measuresOf({ who, face: other, faceMix = 0, tune = {}, shoulders = 0, belly = 0, years = 32 }) {
  const [a, b] = [humanFace(who), other ? humanFace(other) : null];
  const mix = b ? faceMix : 0;
  const out = {};
  for (const [f, k] of b ? [[a, 1 - mix], [b, mix]] : [[a, 1]]) for (const [name, v] of Object.entries(f.measures)) out[name] = (out[name] || 0) + v * k;
  for (const [part, moves] of Object.entries(HUMAN_PARTS)) {
    const v = tune[part] || 0;
    if (v) for (const [name, k] of Object.entries(moves)) out[name] = (out[name] || 0) + v * k;
  }
  // As they come, the inner ends of the brows are low, which reads as anger: at
  // rest nobody here should look cross.
  out.browsTilt = (out.browsTilt || 0) + CALM;
  if (shoulders) { out.shoulders = shoulders * 0.8; out.chest = shoulders * 0.3; }
  // Whatever the outline: who can be pregnant is not told by it. Adults only.
  if (belly && canBePregnant(years)) out.belly = belly * 0.78;
  // A jaw, a brow or a hump that an adult grew: less of it on a child.
  const grown = smooth((years - 8) / 10);
  for (const name of ['noseHump', 'square', 'jaw', 'chinOut', 'noseLong', 'noseOut', 'long', 'cheekbones']) if (out[name] > 0) out[name] *= 0.35 + 0.65 * grown;
  if (years < 13) out.young = 0.45 * (1 - smooth((years - 7) / 6));
  return { origin: a.origin.map((v, i) => v * (1 - mix) + (b ? b.origin[i] * mix : 0)), measures: out, brows: (mix > 0.5 ? b : a).brows };
}

const ORIGINS = ['african', 'asian', 'caucasian'];

/** Which lists of the age files add up to someone, and by how much: { age: [[name, share], …] }. */
export function mixOf(look) {
  const { years = 32, figure = 0, build = 0, height = 0 } = look;
  const { origin } = measuresOf(look);
  const total = origin.reduce((t, v) => t + v, 0);
  const straight = outlineShare(figure);
  const out = {};
  for (const [age, much] of Object.entries(agesOf(years))) {
    if (!much) continue;
    const list = [];
    for (const [sex, share] of [['female', 1 - straight], ['male', straight]]) {
      ORIGINS.forEach((o, i) => { if (origin[i]) list.push([`${sex}.${o}`, (much * share * origin[i]) / total]); });
      if (build) list.push([`${sex}.${build > 0 ? 'maxweight' : 'minweight'}`, much * share * Math.abs(build) * (build > 0 ? 0.85 : 0.8)]);
      if (height) list.push([`${sex}.${height > 0 ? 'maxheight' : 'minheight'}`, much * share * Math.abs(height) * 0.2]);
    }
    out[age] = list;
  }
  return out;
}

/** Every spot the body is made of, in metres, feet on the floor. `ages` are the packs named by mixOf. */
export function shapeOf(look, body, ages) {
  const out = new Float32Array(body.more.count * 3);
  for (const [age, list] of Object.entries(mixOf(look))) {
    for (const [name, share] of list) {
      const from = ages[age].get(name);
      for (let i = 0; i < out.length; i += 1) out[i] += from[i] * share;
    }
  }
  // The measures are those of an adult's head; a smaller one moves less.
  const small = 0.62 + 0.38 * smooth(((look.years ?? 32) - 4) / 14);
  for (const [name, v] of Object.entries(measuresOf(look).measures)) {
    const list = `measure.${name}${v < 0 ? '-' : '+'}`;
    if (!v || !body.has(list)) continue;
    const at = body.get(`${list}.i`);
    const by = body.get(list);
    const k = Math.abs(v) * small;
    for (let n = 0; n < at.length; n += 1) for (let c = 0; c < 3; c += 1) out[at[n] * 3 + c] += by[n * 3 + c] * k;
  }
  let floor = 0;
  const ground = body.get('ground');
  for (const i of ground) floor += out[i * 3 + 1] / ground.length;
  for (let i = 1; i < out.length; i += 3) out[i] -= floor;
  return out;
}

/** Where the spots of a piece go on this body: each hangs from three of its vertices. */
export function placePiece(pack, name, scale, points) {
  const refs = pack.get(`${name}.refs`);
  const shares = pack.get(`${name}.shares`);
  const off = pack.get(`${name}.off`);
  const s = scale.map(([a, b, d], c) => Math.abs(points[a * 3 + c] - points[b * 3 + c]) / d);
  const out = new Float32Array(refs.length);
  for (let i = 0; i < refs.length; i += 3) {
    for (let c = 0; c < 3; c += 1) out[i + c] = off[i + c] * s[c] + points[refs[i] * 3 + c] * shares[i] + points[refs[i + 1] * 3 + c] * shares[i + 1] + points[refs[i + 2] * 3 + c] * shares[i + 2];
  }
  return out;
}

/** The same for a change of shape, from what each vertex of the body moves. */
export function movePiece(pack, name, moves) {
  const refs = pack.get(`${name}.refs`);
  const shares = pack.get(`${name}.shares`);
  const out = new Float32Array(refs.length);
  let any = false;
  for (let i = 0; i < refs.length; i += 1) {
    const m = moves.get(refs[i]);
    if (!m) continue;
    any = true;
    const spot = Math.floor(i / 3) * 3;
    for (let c = 0; c < 3; c += 1) out[spot + c] += m[c] * shares[i];
  }
  return any ? out : null;
}

// ---- what it wears

/** `whole` covers top and bottom; `dyes` says which colour each of its pieces takes. */
const drawn = (list) => list.map((c) => ({ ...c, picture: `/characters/human/parts/${c.id}.webp` }));
export const HUMAN_TOPS = drawn([
  { id: 'tshirt', labelKey: 'amTopTshirt', color: '#5f6670' },
  { id: 'longsleeve', labelKey: 'amTopSweater', color: '#b83a3a' },
  { id: 'shirt', labelKey: 'amTopShirt', color: '#9db7d8' },
  { id: 'shortshirt', labelKey: 'amTopPolo', color: '#e8e6e1' },
  { id: 'jacket', labelKey: 'amTopJacket', color: '#5d6b4a' },
  { id: 'overalls', labelKey: 'amTopOveralls', whole: true, color: '#e8e6e1' },
  { id: 'dress', labelKey: 'amTopDress', whole: true, color: '#3d6fb8' },
  { id: 'tunic', labelKey: 'amTopTunic', whole: true, color: '#8a63b0' },
]);
export const HUMAN_BOTTOMS = drawn([
  { id: 'trousers', labelKey: 'amBottomLong' },
  { id: 'cropped', labelKey: 'amBottomShort' },
  { id: 'skirt', labelKey: 'amBottomSkirt', made: true },
  { id: 'longskirt', labelKey: 'amBottomLongSkirt', made: true },
]);
/** A coat over a tunic had the tunic come through it: its sleeves are wider than the coat's. */
export const takesCoat = (top) => top !== 'tunic';
export const isWhole = (top) => Boolean(HUMAN_TOPS.find((t) => t.id === top)?.whole);

/** The files of clothes to put on, and the skirt to make. */
export function wardrobe({ top, bottom, limb, limbFree }) {
  // MakeHuman's dress tore at the bust and the hem on wide bodies: this one is a
  // T-shirt and ContAR's own skirt, in one colour.
  const dress = top === 'dress';
  const skirt = dress ? 'skirt' : !isWhole(top) && ['skirt', 'longskirt'].includes(bottom) ? bottom : '';
  // Long trousers would leave nothing of an artificial leg to see.
  const legs = isWhole(top) || skirt ? '' : limb === 'leg' && !limbFree ? 'cropped' : bottom;
  return { files: [dress ? 'tshirt' : top, legs, 'sneakers'].filter(Boolean), skirt };
}
export const DYES = { trousers: '#4f6f96', inner: '#e8e6e1' };
/** The colour each piece takes; '' chosen is the garment's own. */
export function dyeOf(dye, look) {
  if (dye === 'top') return look.shirt || HUMAN_TOPS.find((t) => t.id === look.top)?.color || '#5f6670';
  if (dye === 'skirt') return look.top === 'dress' ? dyeOf('top', look) : look.trousers || DYES.trousers;
  if (dye === 'trousers') return look.trousers || DYES.trousers;
  return dye === 'inner' ? DYES.inner : '#ffffff';
}

/** Which pictures of skin to blend, and how much of the second. */
export function skinsOf(look) {
  const { origin } = measuresOf(look);
  const most = ORIGINS[origin.indexOf(Math.max(...origin))];
  const young = `${most}-${(look.figure ?? 0) > 0 && (look.years ?? 32) >= 15 ? 'straight' : 'curved'}`;
  const old = between(((look.years ?? 32) - 42) / 30, 0, 1);
  return { young, old: old ? `${most}-old` : '', share: old };
}
