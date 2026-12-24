// Frame rate of a page, from requestAnimationFrame timestamps (ms). The 3D
// views draw in their own requestAnimationFrame loop on the same thread, so a
// frame the scene misses is a frame this misses too.

/** Below this, with two characters on stage, dialogue is a candidate to turn off. */
export const FPS_TARGET = 30;

/**
 * Average frames per second over the run, and the worst one-second window:
 * an average of 40 can hide a second at 12, which is what a visitor sees as
 * a stutter.
 */
export function summarizeFrames(stamps) {
  const t = (stamps || []).filter((v) => Number.isFinite(v));
  if (t.length < 2) return { frames: t.length, seconds: 0, fps: 0, worst: 0, longestMs: 0 };
  const seconds = (t[t.length - 1] - t[0]) / 1000;
  const fps = seconds > 0 ? (t.length - 1) / seconds : 0;
  let longestMs = 0;
  for (let i = 1; i < t.length; i += 1) longestMs = Math.max(longestMs, t[i] - t[i - 1]);
  // Frames in each one-second window, sliding frame by frame.
  let worst = Infinity;
  let j = 0;
  for (let i = 0; i < t.length; i += 1) {
    if (t[i] - t[0] < 1000) continue;
    while (t[i] - t[j] > 1000) j += 1;
    worst = Math.min(worst, i - j);
  }
  if (!Number.isFinite(worst)) worst = fps;
  return { frames: t.length, seconds, fps, worst, longestMs };
}

/** Whether a run holds the target: on average and in its worst second. */
export function holdsTarget(summary, target = FPS_TARGET) {
  return Boolean(summary) && summary.fps >= target && summary.worst >= target * 0.8;
}
