import React from 'react';

const SHAPES = {
  // Nudged right: a triangle centred by its box looks off-centre in a circle.
  play: 'M9 5.5v13l10.5-6.5z',
  pause: 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z',
  stop: 'M6.5 6.5h11v11h-11z',
};

/** Solid transport symbols for round buttons — the outlined icons already have
 * a circle of their own, and one inside the other read as a target. */
export default function PlayGlyph({ shape = 'play', className = 'h-6 w-6' }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d={SHAPES[shape]} />
    </svg>
  );
}
