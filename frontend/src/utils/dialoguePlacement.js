// Where a dialogue's second character stands, in the editor's terms (metres
// and degrees, the store's transform), as one of three presets instead of four
// sliders. The fine adjustment is still there for anything else.

export const PLACEMENTS = ['right', 'left', 'facing'];

/** The gap between the two, centre to centre: shoulders apart, not touching. */
export const GAP = 0.8;
/** How far each turns toward the other in "facing": enough to read as talking, still seen from the front. */
export const FACING_DEG = 30;

const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const near = (a, b, tol) => Math.abs(a - b) <= tol;

/**
 * What changes for each character. "facing" keeps the second on the side it
 * is on and turns both toward each other; "right"/"left" undo that turn on
 * the first, but leave alone a turn the author gave it in the Avatar tab.
 */
export function placementPreset(name, first = {}, second = {}) {
  const x = num(first.positionX);
  const z = num(first.positionZ);
  const firstTurn = num(first.rotationY);
  const undoFacing = near(Math.abs(firstTurn), FACING_DEG, 0.5) ? { rotationY: 0 } : {};
  if (name === 'left') {
    return { first: undoFacing, second: { positionX: x - GAP, positionZ: z, rotationY: 0 } };
  }
  if (name === 'facing') {
    const onRight = num(second.positionX, x + GAP) >= x;
    // rotationY > 0 turns a character that faces the camera toward +x.
    return {
      first: { rotationY: onRight ? FACING_DEG : -FACING_DEG },
      second: { positionX: x + (onRight ? GAP : -GAP), positionZ: z, rotationY: onRight ? -FACING_DEG : FACING_DEG },
    };
  }
  return { first: undoFacing, second: { positionX: x + GAP, positionZ: z, rotationY: 0 } };
}

/** Which preset the two stand in now, or null if the author moved them by hand. */
export function presetFor(first = {}, second = {}) {
  for (const name of PLACEMENTS) {
    const { first: f, second: s } = placementPreset(name, first, second);
    const firstOk = !('rotationY' in f) || near(num(first.rotationY), f.rotationY, 0.5);
    const secondOk = Object.entries(s).every(([k, v]) => near(num(second[k]), v, k === 'rotationY' ? 0.5 : 0.01));
    if (firstOk && secondOk) return name;
  }
  return null;
}
