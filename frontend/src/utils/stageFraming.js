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
