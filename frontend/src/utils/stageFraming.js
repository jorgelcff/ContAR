/**
 * Where the narrator's picture goes on a stage with things laid over it: the
 * scene marks at the top and, during a question, the answers at the bottom.
 * In pixels: `top` is where the picture starts, `height` how tall it is. It
 * may start above the stage or run past its end.
 */

// In the picture the camera takes, the head begins about a fifth of the way
// down, and head to waist is about a third of the height.
const HEAD_AT = 0.18;
const HEAD_TO_WAIST = 0.35;
// Three lines of text above the head.
const BUBBLE = 132;
// During a question, the last line stays only where there is room for it and
// for the characters: "do you want to play?" is worth seeing while answering.
const ROOM_FOR_WORDS = 250;
const WORDS = 64;
const GAP = 8;

/** The picture fitted into what is left below the scene marks. */
export function framePlaying(height, headroom = 0) {
  if (!headroom) return { top: 0, height };
  const forBubble = Math.max(0, BUBBLE - 0.2 * (height - headroom));
  const top = Math.min(headroom + forBubble, 0.4 * height);
  return { top, height: height - top };
}

/** Whether the words just said still fit while a question covers `footroom`. */
export const wordsFit = (height, headroom, footroom) => !footroom || height - headroom - footroom >= ROOM_FOR_WORDS;

// Half a character's width with its arms at rest, and a little air.
const HALF_BODY = 0.42;

/**
 * How far to step back, and which way to slide, so that everyone on stage is
 * inside the picture. A phone held upright sees about 1.6 m across, and a
 * second character stands 0.8 m to the side: half of it was out of the picture.
 * Nothing changes while they fit. The slide is in half-widths of the picture
 * before stepping back.
 *
 * @param {Array<{x: number, z?: number, scale?: number}>} people  in metres
 * @param {number} halfWidth  what the picture shows to each side at z = 0
 * @param {number} distance  from the camera to z = 0
 */
export function fitAcross(people, halfWidth, distance) {
  if (!(halfWidth > 0) || people.length < 2) return { back: 1, slide: 0 };
  let left = Infinity;
  let right = -Infinity;
  for (const { x, z = 0, scale = 1 } of people) {
    // Nearer the camera, the picture is narrower.
    const half = halfWidth * Math.max(0.2, (distance - z) / distance);
    left = Math.min(left, (x - HALF_BODY * scale) / half);
    right = Math.max(right, (x + HALF_BODY * scale) / half);
  }
  const back = Math.max(1, (right - left) / 2);
  // Only as far as it takes for the one at the edge to come in.
  const slide = Math.max(right - back, Math.min(left + back, 0));
  return { back, slide };
}

/**
 * The picture while a question covers the bottom. On a 360 px phone the
 * answers took two thirds of the stage and hid both characters: fitting whole
 * bodies in the rest would make them tiny, so they are shown from the waist up.
 */
export function frameAsking(height, headroom, footroom) {
  const room = Math.max(60, height - headroom - footroom);
  const above = headroom + GAP + (wordsFit(height, headroom, footroom) ? WORDS : 0);
  const picture = Math.min(height - headroom, Math.max(40, room - (above - headroom)) / HEAD_TO_WAIST);
  return { top: above - HEAD_AT * picture, height: picture };
}

/** What a scene shows of its characters; without one, their whole bodies. The server repeats these (backend/utils/stageSet.js). */
export const SHOTS = [
  { id: 'waist', labelKey: 'shWaist' },
  { id: 'face', labelKey: 'shFace' },
].map((s) => ({ ...s, picture: `/stage/shot-${s.id}.webp` }));

// Room at the bottom for a caption of a few lines, so it lies on the chest.
const CAPTION = 84;
// From the top of the head down, in metres: a part that is the same for all
// and a share of the height, as a child's head is large for its body.
const DOWN = { waist: [0.34, 0.36], face: [0.36, 0.1] };
// To each side of a head, in metres.
const ASIDE = { waist: 0.34, face: 0.26 };

/**
 * The part of the plain picture to show when a scene is seen from closer.
 *
 * A crop of the same picture, not a camera that walks up: nearer than a metre
 * a face is distorted by perspective, and the place behind it would change.
 *
 * With two characters both stay in view, whoever speaks: cutting from one to
 * the other would be a change nobody asked for. So it is as close as both fit.
 *
 * @param {Array<{x, top, metre, scale, tall}>} people  the top of each head in
 *   the plain picture and how many of its pixels a metre is there; `tall` is
 *   the height of the head, in metres
 * @param {'bubble'|'caption'|''} room.words  where the words said go
 * @param {number} room.plainWidth  the width shown otherwise: never show more
 */
export function frameClose(shot, people, { width, height, covered = 0, foot = 0, words = '', plainWidth = width }) {
  if (!DOWN[shot] || !people.length) return null;
  const free = height - covered - foot;
  const above = covered + (words === 'bubble' ? Math.min(BUBBLE, 0.32 * free) : Math.max(GAP, 0.05 * free));
  const room = Math.max(40, height - foot - above - (words === 'caption' ? Math.min(CAPTION, 0.2 * free) : 0));
  const [fixed, share] = DOWN[shot];
  const top = Math.min(...people.map((p) => p.top));
  const bottom = Math.max(...people.map((p) => p.top + (fixed * p.scale + share * p.tall) * p.metre));
  const left = Math.min(...people.map((p) => p.x - ASIDE[shot] * p.scale * p.metre));
  const right = Math.max(...people.map((p) => p.x + ASIDE[shot] * p.scale * p.metre));
  const zoom = Math.min(room / (bottom - top), width / (right - left));
  if (zoom * plainWidth <= width) return null;
  // Where width is the limit there is height to spare: some of it goes above.
  const spare = room - (bottom - top) * zoom;
  return {
    x: (left + right) / 2 - width / 2 / zoom,
    y: top - (above + spare / 3) / zoom,
    width: width / zoom,
    height: height / zoom,
  };
}
