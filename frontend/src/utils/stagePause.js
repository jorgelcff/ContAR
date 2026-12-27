/**
 * The editor's stage stops drawing while something else fills the screen with
 * 3D of its own: two scenes at once is twice the work, and on a phone twice the
 * heat, for a picture nobody sees.
 */
let holders = 0;
export const stageHeld = () => holders > 0;

/** Holds the stage until what this returns is called. */
export function holdStage() {
  holders += 1;
  let held = true;
  return () => { if (held) { held = false; holders -= 1; } };
}
