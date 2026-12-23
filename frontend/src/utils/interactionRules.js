/**
 * The numbers behind interactive stories, in one place.
 *
 * They are design decisions of this project, to validate with specialists, not
 * findings: the literature consulted does not fix them, and practice guides
 * speak of anything from 2 to 8 options depending on the child
 * (docs/historias-interativas.md, section 1). Change them here.
 *
 * The server keeps the same limits in backend/utils/storyGraph.js (RULES).
 */
export const RULES = {
  minOptions: 2,
  maxOptions: 3,
  maxLabel: 60,
  maxPrompt: 300,
  // Seconds before the question is asked once more, outside calm mode.
  remindSeconds: 20,
  // What the visitor (or the mediator, for a child) may pick; 0 is off.
  remindChoices: [0, 10, 20, 40],
  // Before the author's default option is taken, where it is allowed at all.
  defaultAfterSeconds: 60,
};

/** Second tap to confirm a choice: the visitor's choice, or else on in calm mode only. */
export const confirmsChoice = (prefs, calm) => (typeof prefs?.confirmChoice === 'boolean' ? prefs.confirmChoice : Boolean(calm));

/** Seconds before the question is repeated, 0 for never: the choice, or else 20 outside calm mode. */
export function remindAfter(prefs, calm) {
  if (RULES.remindChoices.includes(prefs?.remindSeconds)) return prefs.remindSeconds;
  return calm ? 0 : RULES.remindSeconds;
}

/** The author's default option, never in calm mode nor for a visitor who decides when to go on. */
export const mayUseDefault = (interaction, { calm, manualAdvance }) => Boolean(interaction?.defaultOption) && !calm && !manualAdvance;
