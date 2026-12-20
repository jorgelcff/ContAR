/**
 * How the narrator on the sign-in page reacts to the form, as plain numbers:
 * where the head turns and how closed each eye is. Kept free of three.js so it
 * can be tested without a WebGL context.
 *
 * Angles are radians from looking straight at the visitor. Positive yaw turns
 * towards the right of the screen, positive pitch looks down.
 */
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

/** The head's turn towards a point on the page, both in page pixels. */
export function gazeAt(head, point, depth) {
  return {
    yaw: clamp(Math.atan2(point.x - head.x, depth), -0.95, 0.95),
    pitch: clamp(Math.atan2(point.y - head.y, depth), -0.35, 0.5),
  };
}

/** Where typed text ends inside its input: what someone reading along watches. */
export function caretX({ left, width, padding }, textWidth) {
  return left + clamp(padding + textWidth, padding, Math.max(padding, width - padding));
}

/**
 * The pose for what the visitor is doing.
 *   field   'text' | 'password' | null — the input in use
 *   shown   the password is visible: a peek with one eye, not a stare
 *   gaze    where to look when there is nothing private going on
 */
export function reaction({ field, shown, gaze }) {
  if (field !== 'password') return { ...gaze, left: 0, right: 0 };
  // Away from the form, whichever side of the narrator it is on.
  const side = gaze.yaw < 0 ? 1 : -1;
  if (shown) return { yaw: side * 0.12, pitch: 0.04, left: side < 0 ? 0 : 1, right: side < 0 ? 1 : 0 };
  return { yaw: side * 0.62, pitch: -0.1, left: 1, right: 1 };
}

/** Side-to-side "no" after a refused sign-in: yaw to add, `t` seconds in. */
export function refusal(t) {
  const length = 1.1;
  if (!(t >= 0 && t < length)) return 0;
  return Math.sin((t / length) * Math.PI * 5) * 0.3 * (1 - t / length);
}

/** Eyelid closure of an ordinary blink, `t` seconds in. */
export function blink(t) {
  return t >= 0 && t < 0.18 ? Math.sin((t / 0.18) * Math.PI) : 0;
}
