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
