// What a skin carries besides its tone, and beards (/teste/avatar): painted by
// code over the picture, after it takes its colour.
//
// Drawn and not taken from photos, so that each one goes with any face and any
// tone. They are offered as traits like the others, never as a defect: no word
// about health here or on the page.

import { AREA, MIDDLE, light, seededNoise, skinBase } from './avatarMaker';
import { seeded } from './hairShapes';

const picture = (id) => `/characters/parts/${id.toLowerCase()}.webp`;
export const SIGNS = [
  { id: 'freckles', labelKey: 'amSignFreckles' },
  { id: 'moles', labelKey: 'amSignMoles' },
  { id: 'vitiligo', labelKey: 'amSignVitiligo', wholeBody: true },
  { id: 'portwine', labelKey: 'amSignPortWine' },
  { id: 'acne', labelKey: 'amSignAcne' },
  { id: 'burn', labelKey: 'amSignBurn' },
  { id: 'scarcheek', labelKey: 'amSignScarCheek' },
  { id: 'scarbrow', labelKey: 'amSignScarBrow' },
  { id: 'cleft', labelKey: 'amSignCleft' },
].map((s) => ({ ...s, picture: picture(s.id) }));

export const BEARDS = [
  { id: 'stubble', labelKey: 'amBeardStubble' },
  { id: 'moustache', labelKey: 'amBeardMoustache' },
  { id: 'goatee', labelKey: 'amBeardGoatee' },
  { id: 'full', labelKey: 'amBeardFull' },
].map((b) => ({ ...b, picture: picture(b.id) }));

/** Nobody has a beard at that age: the choice is kept for when the age changes back. */
export const canHaveBeard = (age) => age !== 'child';

const ramp = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
const oval = (u, v, x, y, a, b) => Math.hypot((u - x) / a, (v - y) / b);
const LIPS = (u, v) => oval(u, v, MIDDLE, 0.358, 0.07, 0.026);
const EYES = (u, v) => oval(MIDDLE - Math.abs(u - MIDDLE), v, 0.262, 0.212, 0.05, 0.02);

/** Rough noise between 0 and 1, in as many steps as asked, each half the size. */
const rough = (x, y, z, steps = 3) => {
  let sum = 0;
  let all = 0;
  for (let k = 0, a = 1; k < steps; k += 1, a *= 0.5) { sum += a * seededNoise(x * 2 ** k + k * 17, y * 2 ** k, z * 2 ** k); all += a; }
  return sum / all;
};

/**
 * How bare of colour a spot is, 0 to 1. Around the eyes and the mouth and on the
 * hands is where it most often shows, and about the same on both sides.
 * @param {number[]} p  where it is on the body in metres, x to the left
 * @param {number} near  1 on hands and feet, 0 elsewhere
 */
export function vitiligoAt(u, v, p, near) {
  const [x, y, z] = [Math.abs(p[0]) + p[0] * 0.12, p[1], p[2]];
  const onFace = v < 0.5 && u > 0.1 && u < 0.56;
  const round = onFace ? Math.max(0.27 * ramp((2.5 - EYES(u, v)) / 1.6), 0.25 * ramp((1.9 - LIPS(u, v)) / 0.9)) : 0;
  const grain = rough(x * 24, y * 24, z * 24, 4);
  return ramp((grain + round + near * 0.13 - 0.62) / 0.035);
}

const PORTWINE = (u, v) => {
  const d = Math.min(oval(u, v, 0.43, 0.285, 0.07, 0.085), oval(u, v, 0.475, 0.215, 0.055, 0.06), oval(u, v, 0.4, 0.235, 0.05, 0.03));
  return ramp((1.12 + (rough(u * 60, v * 60, 3) - 0.5) * 0.9 - d) / 0.3);
};
const BURN = (u, v) => {
  const d = Math.min(oval(u, v, 0.2, 0.36, 0.06, 0.09), oval(u, v, 0.225, 0.43, 0.07, 0.06));
  return ramp((1.05 + (rough(u * 45, v * 45, 9) - 0.5) * 0.8 - d) / 0.3);
};

// Lines healed over: [width, ...where it passes], in the picture.
const SCARS = {
  scarcheek: [[0.0026, [0.392, 0.262], [0.402, 0.283], [0.408, 0.306], [0.421, 0.33]]],
  scarbrow: [[0.0023, [0.386, 0.158], [0.391, 0.174], [0.395, 0.19], [0.402, 0.204]]],
  cleft: [[0.0022, [0.306, 0.306], [0.3045, 0.316], [0.3015, 0.327], [0.3025, 0.339]]],
};
const toLine = (u, v, points) => {
  let best = Infinity;
  let where = 0;
  for (let i = 0; i + 1 < points.length; i += 1) {
    const [[a, b], [c, d]] = [points[i], points[i + 1]];
    const t = Math.min(1, Math.max(0, ((u - a) * (c - a) + (v - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2)));
    const far = Math.hypot(u - a - (c - a) * t, v - b - (d - b) * t);
    if (far < best) { best = far; where = (i + t) / (points.length - 1); }
  }
  return [best, where];
};

/** Little round marks: [u, v, radius, strength], the same every time. */
export function dotsOf(kind) {
  if (kind === 'moles') return [[0.413, 0.318, 0.0036, 0.95], [0.286, 0.331, 0.0024, 0.85], [0.228, 0.392, 0.003, 0.8], [0.36, 0.118, 0.0024, 0.75], [0.452, 0.24, 0.0022, 0.7], [0.262, 0.262, 0.0019, 0.65]];
  const random = seeded(kind === 'acne' ? 23 : 31);
  const bell = () => (random() + random() + random()) / 1.5 - 1;
  const out = [];
  if (kind === 'freckles') {
    // Thickest over the nose and the top of the cheeks, where the sun falls.
    while (out.length < 300) {
      const [u, v] = [MIDDLE + bell() * 0.17, 0.262 + bell() * 0.062];
      if (EYES(u, v) < 1.25 || LIPS(u, v) < 1.2) continue;
      out.push([u, v, 0.0008 + random() ** 2 * 0.0013, 0.22 + random() * 0.45]);
    }
    return out;
  }
  while (out.length < 34) {
    const [side, u, v] = [random() < 0.5 ? -1 : 1, 0.075 + bell() * 0.045, 0.3 + bell() * 0.07];
    const spot = out.length < 9 ? [MIDDLE + bell() * 0.085, 0.115 + bell() * 0.03] : [MIDDLE + side * u, v];
    if (EYES(...spot) < 1.5 || LIPS(...spot) < 1.25) continue;
    out.push([...spot, 0.002 + random() * 0.0018, 0.4 + random() * 0.45]);
  }
  return out;
}

/**
 * How much beard grows at a spot of the face, 0 to 1, with the edge a razor
 * leaves on the cheek and under the jaw.
 */
export function beardAt(kind, u, v) {
  const far = Math.abs(u - MIDDLE);
  const lips = ramp((LIPS(u, v) - 1.0) / 0.12);
  const lip = ramp((0.084 - far) / 0.018) * ramp((v - 0.311 - far * 0.13) / 0.009) * ramp((0.375 - v) / 0.02);
  if (kind === 'moustache') return lip * lips * ramp((0.35 + far * 0.28 - v) / 0.008);
  const chin = ramp((1 - oval(u, v, MIDDLE, 0.418, 0.075, 0.042)) / 0.25);
  if (kind === 'goatee') return Math.max(lip * ramp((far + 0.01) / 0.02), chin, ramp((far - 0.066) / 0.008) * ramp((0.09 - far) / 0.01) * ramp((v - 0.33) / 0.012) * ramp((0.43 - v) / 0.02)) * lips;
  // From the ear, down the cheek in a curve, to the corner of the mouth.
  const cheek = 0.333 - 0.085 * ramp((far - 0.1) / 0.085);
  const jaw = 0.452 - 0.06 * ramp((far - 0.05) / 0.13);
  const sides = ramp((v - cheek) / 0.03) * ramp((jaw - v) / 0.016) * ramp((0.196 - far) / 0.012);
  return Math.max(sides, lip) * lips;
}

const BEARD = { stubble: { hairs: 0, under: 0.42 }, moustache: { hairs: 2600, under: 0.62 }, goatee: { hairs: 5200, under: 0.6 }, full: { hairs: 14000, under: 0.62 } };

/** Draws a beard: the shade of many hairs, and over it hairs one by one. */
export function layBeard(px, areas, size, kind, rgb = [38, 30, 26]) {
  const how = BEARD[kind];
  if (!how) return px;
  const ink = (o, k, tone = 1) => { for (let c = 0; c < 3; c += 1) px[o * 4 + c] += (rgb[c] * tone - px[o * 4 + c]) * k; };
  for (let y = Math.floor(size * 0.22); y < size * 0.48; y += 1) {
    for (let x = Math.floor(size * 0.11); x < size * 0.54; x += 1) {
      const o = y * size + x;
      if (areas[o] !== AREA.skin) continue;
      const k = beardAt(kind, (x + 0.5) / size, (y + 0.5) / size);
      if (k) ink(o, k * how.under * (0.72 + 0.56 * seededNoise(x * 0.9, y * 0.9, 5)), 0.85);
    }
  }
  const random = seeded(41);
  for (let n = 0; n < how.hairs; n += 1) {
    const [u, v] = [0.11 + random() * 0.43, 0.24 + random() * 0.23];
    if (random() > beardAt(kind, u, v)) continue;
    // Down, and outward under the nose.
    const lean = (u - MIDDLE) * (v < 0.35 ? 7 : 1.6) + (random() - 0.5) * 0.9;
    const long = size * (0.007 + random() * 0.008);
    const tone = 0.75 + random() * 0.9;
    const steps = Math.ceil(long);
    for (let i = 0; i < steps; i += 1) {
      const t = i / steps;
      const x = Math.round(u * size + Math.sin(lean) * long * t);
      const y = Math.round(v * size + Math.cos(lean) * long * t);
      const o = y * size + x;
      if (areas[o] === AREA.skin && LIPS(x / size, y / size) > 0.97) ink(o, 0.62 * (1 - t * 0.7), tone);
    }
  }
  return px;
}

/**
 * Paints the chosen signs in place.
 * @param {string[]} signs
 * @param {() => {at: Uint32Array, spots: Float32Array}} body  where each spot of the picture
 *   is on the body (`clothSpots`): x, y, z, and 1 on hands and feet. Only asked for when needed
 */
export function layMarks(px, areas, size, signs, body) {
  if (!signs?.length) return px;
  const on = (id) => signs.includes(id);
  const times = (o, rgb, k) => { for (let c = 0; c < 3; c += 1) px[o * 4 + c] *= 1 - k * (1 - rgb[c]); };
  const toward = (o, rgb, k) => { for (let c = 0; c < 3; c += 1) px[o * 4 + c] += (rgb[c] - px[o * 4 + c]) * k; };
  const shade = [0, 0, 0, 0];
  for (let y = Math.floor(size * 0.2); y < size * 0.4; y += 2) {
    for (let x = Math.floor(size * 0.16); x < size * 0.49; x += 2) {
      const o = y * size + x;
      if (areas[o] === AREA.skin) { for (let c = 0; c < 3; c += 1) shade[c] += px[o * 4 + c]; shade[3] += 1; }
    }
  }
  const skin = shade.slice(0, 3).map((c) => c / Math.max(1, shade[3]));
  const usual = Math.max(1, light(...skin));
  // On a dark skin a scar is lighter than it, on a light one pinker.
  const healed = [0, 1, 2].map((c) => Math.min(245, skin[c] * [1.08, 1.03, 1.06][c] + [30, 24, 26][c]));

  if (on('vitiligo')) {
    const bare = skinBase('#f3e7db');
    const { at, spots } = body();
    // A spot between two triangles is listed for both: painted twice, the mesh showed.
    const done = new Uint8Array(areas.length);
    for (let i = 0; i < at.length; i += 1) {
      const o = at[i];
      if (areas[o] !== AREA.skin || done[o]) continue;
      done[o] = 1;
      const s = i * 5;
      const k = vitiligoAt((o % size) / size, Math.floor(o / size) / size, [spots[s], spots[s + 1], spots[s + 2]], spots[s + 3]);
      if (!k) continue;
      const l = Math.min(1.1, (light(px[o * 4], px[o * 4 + 1], px[o * 4 + 2]) / usual) ** 0.55);
      // Lips and lids keep a little of their own.
      toward(o, bare.map((c) => c * l), k * 0.93);
    }
  }
  for (let y = Math.floor(size * 0.09); y < size * 0.5; y += 1) {
    for (let x = Math.floor(size * 0.12); x < size * 0.55; x += 1) {
      const o = y * size + x;
      if (areas[o] !== AREA.skin) continue;
      const [u, v] = [(x + 0.5) / size, (y + 0.5) / size];
      if (on('portwine')) { const k = PORTWINE(u, v); if (k) times(o, [0.84, 0.54, 0.6], k * (0.62 + 0.5 * (rough(u * 130, v * 130, 1) - 0.5))); }
      if (on('burn')) {
        const k = BURN(u, v);
        if (k) {
          const web = Math.abs(rough(u * 95, v * 60, 4) - 0.5) * 2;
          toward(o, healed, k * 0.5);
          times(o, [0.93, 0.76, 0.74], k * (0.3 + 0.4 * (1 - ramp(web / 0.5))));
        }
      }
      for (const id of ['scarcheek', 'scarbrow', 'cleft']) {
        if (!on(id)) continue;
        for (const [width, ...points] of SCARS[id]) {
          const [far, where] = toLine(u, v, points);
          if (far > width * 3.5) continue;
          const ends = Math.min(1, where * 6 + 0.25, (1 - where) * 6 + 0.25);
          toward(o, healed, 0.85 * ends * ramp((width * 1.2 - far) / (width * 0.7)));
          times(o, [0.86, 0.68, 0.66], 0.5 * ends * Math.exp(-(((far - width * 1.5) / (width * 0.7)) ** 2)));
        }
      }
    }
  }
  const INK = { freckles: [0.62, 0.47, 0.38], moles: [0.3, 0.2, 0.17], acne: [0.92, 0.52, 0.5] };
  for (const [id, ink] of Object.entries(INK)) {
    if (!on(id)) continue;
    for (const [u, v, r, k] of dotsOf(id)) {
      const reach = Math.ceil(r * size * 1.7);
      for (let y = Math.floor(v * size) - reach; y <= v * size + reach; y += 1) {
        for (let x = Math.floor(u * size) - reach; x <= u * size + reach; x += 1) {
          const o = y * size + x;
          if (areas[o] !== AREA.skin) continue;
          // The picture is stretched sideways over the cheeks: narrower there, to come out round.
          const wide = 1 + 0.9 * ramp((Math.abs(u - MIDDLE) - 0.05) / 0.09);
          const d = Math.hypot(((x + 0.5) / size - u) * wide, (y + 0.5) / size - v) / r;
          times(o, ink, k * ramp((1.45 - d) / 0.8));
          if (id === 'acne' && d < 0.45) toward(o, healed, 0.35 * (1 - d / 0.45));
        }
      }
    }
  }
  return px;
}
