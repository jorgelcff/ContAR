/**
 * Whether a tap reached the character, for "tap the character" questions
 * (docs/historias-interativas.md, 3.1).
 *
 * By the character's box on the screen, made larger, rather than its mesh: a
 * child's finger is wide and lands beside an arm as often as on it, and the
 * mesh of a skinned model would be hit where it rests, not where it is drawn.
 */

/** A margin around the character: a share of the stage, never less than a fingertip. */
export const marginFor = (width, height) => Math.max(24, Math.round(Math.min(width, height) * 0.08));

/** The screen rectangle covering points already projected to pixels, or null. */
export function rectOf(points) {
  const seen = points.filter((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y));
  if (!seen.length) return null;
  const xs = seen.map((p) => p.x);
  const ys = seen.map((p) => p.y);
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}

export function withinReach(point, rect, margin) {
  if (!rect || !point) return false;
  return point.x >= rect.left - margin && point.x <= rect.right + margin
    && point.y >= rect.top - margin && point.y <= rect.bottom + margin;
}
