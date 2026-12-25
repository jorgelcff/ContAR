// Prints for a shirt (/teste/avatar), drawn by code and laid on whatever top is
// worn. They are placed by where the cloth is on the body, not in its picture:
// in the picture the front of a shirt is cut in pieces and turned.

/** `whole` covers the shirt; the others are one drawing on the chest. */
export const PRINTS = [
  { id: 'stripes', labelKey: 'amPrintStripes', whole: true, dyed: true },
  { id: 'dots', labelKey: 'amPrintDots', whole: true, dyed: true },
  { id: 'star', labelKey: 'amPrintStar', dyed: true },
  { id: 'heart', labelKey: 'amPrintHeart', dyed: true },
  { id: 'cat', labelKey: 'amPrintCat', dyed: true },
  { id: 'sun', labelKey: 'amPrintSun' },
  { id: 'rainbow', labelKey: 'amPrintRainbow' },
  // Signs some people choose to be known by: neurodiversity, and a disability that does not show.
  { id: 'infinity', labelKey: 'amPrintInfinity' },
  { id: 'sunflower', labelKey: 'amPrintSunflower' },
].map((p) => ({ ...p, picture: `/characters/parts/${p.id}.webp` }));
export const printById = (id) => PRINTS.find((p) => p.id === id) || null;

const PLAIN = [250, 204, 80];
const STEP = 0.05; // metres from one stripe, or row of dots, to the next

const inHeart = (x, y) => { const a = x * 1.25; const b = y * 1.25 + 0.15; return (a * a + b * b - 0.72) ** 3 - a * a * b * b * b * 1.9 < 0; };
const inStar = (x, y) => {
  const r = Math.hypot(x, y);
  const turn = (Math.PI * 2) / 5;
  const a = Math.abs((((Math.atan2(x, y) % turn) + turn * 1.5) % turn) - turn / 2);
  // The edge from a point of the star, at 1, to an inner corner, at 0.42.
  const corner = turn / 2;
  return r * (Math.sin(a) * (1 - 0.42 * Math.cos(corner)) + Math.cos(a) * 0.42 * Math.sin(corner)) < 0.42 * Math.sin(corner);
};
const inCat = (x, y) => {
  if (Math.hypot(Math.abs(x) - 0.27, y - 0.02) < 0.1 || Math.hypot(x * 0.8, y + 0.22) < 0.07) return false;
  const ear = y > 0.2 && y < 0.85 && Math.abs(Math.abs(x) - 0.5) < (0.85 - y) * 0.42;
  return ear || Math.hypot(x / 0.8, (y + 0.08) / 0.66) < 1;
};
const BANDS = [[214, 69, 65], [236, 145, 52], [245, 206, 74], [82, 160, 96], [66, 122, 190], [137, 96, 176]];

/** A sunflower that fills the circle of 1 around 0, as on the lanyard too. */
export function sunflowerAt(u, v) {
  const r = Math.hypot(u, v);
  if (r < 0.4) return r > 0.33 || Math.hypot(((u * 9) % 1 + 1) % 1 - 0.5, ((v * 9) % 1 + 1) % 1 - 0.5) < 0.3 ? [92, 56, 30] : [58, 35, 22];
  const petal = (turn, long, wide) => {
    const step = (Math.PI * 2) / 13;
    const a = Math.atan2(u, v) + turn;
    const off = Math.abs(a / step - Math.round(a / step)) * step * r;
    const t = (r - 0.3) / (long - 0.3);
    return t < 1 && off < wide * Math.sqrt(Math.max(0, 1 - t)) * Math.min(1, 0.55 + t);
  };
  if (petal(0, 0.98, 0.17)) return [248, 196, 48];
  return petal(Math.PI / 13, 0.9, 0.17) ? [226, 150, 32] : null;
}

/**
 * The colour of a print at a spot, or null where the cloth shows. On the chest
 * `u` and `v` go from -1 to 1, up and to the right; on the whole shirt they are
 * metres, around it and up.
 */
export function printAt(id, u, v, color = PLAIN) {
  if (id === 'stripes') return ((v / STEP) % 1 + 1) % 1 < 0.42 ? color : null;
  if (id === 'dots') {
    const row = Math.floor(v / STEP);
    const x = (((u / STEP + (row % 2 ? 0.5 : 0)) % 1) + 1) % 1 - 0.5;
    const y = v / STEP - row - 0.5;
    return Math.hypot(x, y) < 0.23 ? color : null;
  }
  if (Math.abs(u) > 1 || Math.abs(v) > 1) return null;
  if (id === 'star') return inStar(u, v) ? color : null;
  if (id === 'heart') return inHeart(u, v) ? color : null;
  if (id === 'cat') return inCat(u, v) ? color : null;
  const r = Math.hypot(u, v);
  if (id === 'sun') {
    if (r < 0.5) return [247, 190, 60];
    return r > 0.6 && r < 0.95 && Math.abs((((Math.atan2(u, v) / (Math.PI / 5)) % 1) + 1.5) % 1 - 0.5) < 0.2 ? [240, 150, 50] : null;
  }
  if (id === 'rainbow') {
    const far = Math.hypot(u, v + 0.45);
    const band = Math.floor((0.98 - far) / 0.1);
    return v > -0.45 && BANDS[band] ? BANDS[band] : null;
  }
  if (id === 'infinity') {
    // A figure of eight on its side, by its nearest point, each colour once around.
    let best = 1;
    let where = 0;
    for (let k = 0; k < 96; k += 1) {
      const a = (k / 96) * Math.PI * 2;
      const wide = 0.84 / (1 + Math.sin(a) ** 2);
      const d = Math.hypot(u - wide * Math.cos(a), v - wide * Math.sin(a) * Math.cos(a) * 1.25);
      if (d < best) { best = d; where = k / 96; }
    }
    // A white edge, or a band was lost on a shirt of its own colour.
    return best < 0.105 ? BANDS[Math.floor(where * BANDS.length)] : best < 0.145 ? [248, 248, 246] : null;
  }
  if (id === 'sunflower') return sunflowerAt(u, v);
  return null;
}

/**
 * Which spots of the picture are cloth, and where each is on the body.
 * @param {{index: ArrayLike<number>, uv: ArrayLike<number>, takes: (i: number) => boolean, spot: (i: number, onSleeve: boolean) => number[], around: number, sleeve?: (a: number, b: number, c: number) => boolean}} body
 *   `spot` gives [around, up, x on the chest, y on the chest, in front?] of a vertex
 * @returns {{at: Uint32Array, spots: Float32Array}} pixels, and four numbers for each
 */
export function clothSpots({ index, uv, takes, spot, around, sleeve = () => false }, size) {
  const at = [];
  const spots = [];
  const seen = new Uint8Array(size * size);
  for (let f = 0; f < index.length; f += 3) {
    const [a, b, c] = [index[f], index[f + 1], index[f + 2]];
    if (!takes(a) || !takes(b) || !takes(c)) continue;
    // One way of measuring for the whole triangle: half and half gave a torn print at the shoulder.
    const onSleeve = sleeve(a, b, c);
    const [p, q, r] = [a, b, c].map((i) => spot(i, onSleeve));
    // Down the back the way around starts again.
    for (const s of [q, r]) { if (s[0] - p[0] > around / 2) s[0] -= around; else if (p[0] - s[0] > around / 2) s[0] += around; }
    const [ax, ay, bx, by, cx, cy] = [a, a, b, b, c, c].map((i, k) => uv[i * 2 + (k % 2)] * size - 0.5);
    const whole = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(whole) < 1e-9) continue;
    for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy))); y <= Math.min(size - 1, Math.ceil(Math.max(ay, by, cy))); y += 1) {
      for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx))); x <= Math.min(size - 1, Math.ceil(Math.max(ax, bx, cx))); x += 1) {
        const k = y * size + x;
        const u = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / whole;
        const v = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / whole;
        // A little over the edge, or a seam shows between two pieces.
        if (seen[k] || u < -0.15 || v < -0.15 || u + v > 1.15) continue;
        if (u >= 0 && v >= 0 && u + v <= 1) seen[k] = 1;
        at.push(k);
        for (let n = 0; n < 5; n += 1) spots.push(p[n] + (q[n] - p[n]) * u + (r[n] - p[n]) * v);
      }
    }
  }
  return { at: Uint32Array.from(at), spots: Float32Array.from(spots) };
}

/** Prints on the picture, keeping the folds of the cloth. `areas` says what is shirt. */
export function layPrint(px, areas, shirt, { at, spots }, id, color) {
  const print = printById(id);
  if (!print) return px;
  let mean = 0;
  let n = 0;
  const light = (o) => px[o] * 0.3 + px[o + 1] * 0.59 + px[o + 2] * 0.11;
  for (const k of at) if (areas[k] === shirt) { mean += light(k * 4); n += 1; }
  mean = Math.max(24, mean / Math.max(1, n));
  const done = new Uint8Array(areas.length);
  for (let i = 0; i < at.length; i += 1) {
    const k = at[i];
    if (areas[k] !== shirt || done[k] || (!print.whole && spots[i * 5 + 4] < 0.5)) continue;
    const ink = print.whole ? printAt(id, spots[i * 5], spots[i * 5 + 1], color) : printAt(id, spots[i * 5 + 2], spots[i * 5 + 3], color);
    if (!ink) continue;
    done[k] = 1;
    const fold = Math.min(1.25, Math.max(0.55, light(k * 4) / mean));
    for (let c = 0; c < 3; c += 1) px[k * 4 + c] = Math.min(255, ink[c] * (0.45 + 0.55 * fold));
  }
  return px;
}
