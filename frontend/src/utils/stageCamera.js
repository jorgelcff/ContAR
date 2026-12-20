/**
 * The landing page's camera, as plain numbers.
 *
 * Scrolling the stage moves through four shots. Each is described relative to
 * the avatar's height, so swapping the model keeps the framing. Kept free of
 * three.js so the framing can be tested without a WebGL context.
 *
 *   y     what the camera looks at, as a fraction of the avatar's height
 *   dist  how far it stands, in avatar heights
 *   az/el angle around / above the avatar, in degrees
 *   disc  the urucum disc: centre height, distance behind, radius (avatar
 *         heights) and tilt — 0 stands upright behind the avatar, 1 lies on
 *         the floor, where it becomes the AR anchor
 */
export const SHOTS = [
  { y: 0.76, dist: 1.75, az: 16, el: 1, disc: { y: 0.74, back: 0.75, r: 0.46, tilt: 0 } },
  { y: 0.5, dist: 3.0, az: -32, el: 4, disc: { y: 0.6, back: 0.85, r: 0.5, tilt: 0 } },
  { y: 0.9, dist: 0.95, az: 6, el: -1, disc: { y: 0.9, back: 0.7, r: 1.9, tilt: 0 } },
  { y: 0.44, dist: 3.5, az: -14, el: 20, disc: { y: 0.004, back: 0, r: 0.3, tilt: 1 } },
];

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const ease = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a * (1 - t) + b * t;

/** How much of each shot's scroll is held still, so the text can be read. */
const HOLD = 0.4;

/**
 * Where in the sequence a scroll fraction lands: 0 = first shot, 3 = last.
 * Each shot holds before moving on; `stepped` (reduced motion) cuts instead.
 */
export function shotPosition(progress, count = SHOTS.length, stepped = false) {
  const p = clamp01(Number.isFinite(progress) ? progress : 0) * (count - 1);
  if (stepped) return Math.round(p);
  const i = Math.min(count - 2, Math.floor(p));
  const t = clamp01((p - i - HOLD / 2) / (1 - HOLD));
  return i + ease(t);
}

/** The shot at a (fractional) position in the sequence. */
export function shotAt(position, shots = SHOTS) {
  const p = Math.max(0, Math.min(shots.length - 1, position));
  const i = Math.min(shots.length - 2, Math.floor(p));
  const t = p - i;
  const a = shots[i];
  const b = shots[i + 1];
  const mix = (k) => lerp(a[k], b[k], t);
  const mixDisc = (k) => lerp(a.disc[k], b.disc[k], t);
  return {
    y: mix('y'), dist: mix('dist'), az: mix('az'), el: mix('el'),
    disc: { y: mixDisc('y'), back: mixDisc('back'), r: mixDisc('r'), tilt: mixDisc('tilt') },
  };
}

/**
 * How far to slide the picture so the avatar clears the text, as fractions of
 * the canvas: aside on a wide screen, upwards on a narrow one. Also how much
 * to step back on a narrow screen, where the avatar has less room, and to
 * shrink the disc: full size, it ran under the logo and hid its "AR".
 */
export function stageOffset(width, height) {
  const wide = width >= 900 && width > height;
  return wide ? { x: -0.2, y: 0, back: 1, disc: 1 } : { x: 0, y: 0.17, back: 1.45, disc: 0.8 };
}
