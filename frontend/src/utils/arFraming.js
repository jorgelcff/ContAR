/**
 * How far away, and how far to one side, quick AR stands a scene so that all
 * of it is in the picture. On an upright phone the camera sees 36° across: at
 * the 1.8 m one character stands at, that is 1.2 m, and the second of a
 * dialogue was out of it even while speaking.
 *
 * One character alone stays where it always was, at `near`.
 *
 * @param {Array<{x: number, z: number, half: number}>} items  what stands
 *   there, in metres from the first character, z toward the viewer; `half` is
 *   half of its width
 * @param {number} aspect  the picture's width over its height
 * @returns {{ middle: number, distance: number }}
 */
export function standBack(items, { aspect, fov, near, far = 4 }) {
  if (items.length < 2) return { middle: 0, distance: near };
  const middle = (Math.min(...items.map((i) => i.x - i.half)) + Math.max(...items.map((i) => i.x + i.half))) / 2;
  const across = Math.tan((fov * Math.PI) / 360) * aspect;
  const needed = items.map((i) => (Math.abs(i.x - middle) + i.half) / across + i.z);
  return { middle, distance: Math.min(far, Math.max(near, ...needed)) };
}

// How much bigger than life a character stands in AR, at 100%. An adult of
// 1.83 m always stood 2.2 m tall there; everyone keeps that proportion now.
export const AR_PER_METRE = 1.2;

/**
 * The scale of a character in AR, from how it measures in its own file. Each
 * used to be stretched to the same 2.2 m, so a child of 1.43 m was as tall as
 * an adult. A file whose size is no person's (some come in centimetres, or as
 * a thing one unit wide) still is.
 */
export function arScale({ x, y, z }) {
  if (y >= 0.7 && y <= 2.4) return AR_PER_METRE;
  const largest = Math.max(x, y, z);
  return largest > 0 ? 2.2 / largest : 1;
}
