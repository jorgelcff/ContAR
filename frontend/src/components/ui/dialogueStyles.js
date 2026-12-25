// Shared by the dialogue's two views: the lines (DialoguePanel) and the second
// character's own (SecondCharacterPanel).

// One colour per character, the same on its card, its lines and the buttons
// that give it a line: who says what reads at a glance.
export const TONE = [
  // sky, not cyan: the theme turns cyan into the brand's urucum, too close to amber.
  // The chosen chip's colours are fixed: the light theme turns gray-900 white
  // and amber-300 dark, which left dark ink on dark amber.
  { dot: 'bg-sky-400', bar: 'border-l-sky-400', on: 'bg-[#7dd3fc] text-[#111827]' },
  { dot: 'bg-amber-400', bar: 'border-l-amber-400', on: 'bg-[#fcd34d] text-[#111827]' },
];

export const FIELD = 'w-full rounded-lg border border-gray-600 bg-gray-900 px-3 py-2.5 text-sm text-white placeholder-gray-400 focus:border-cyan-500 focus:outline-none';
export const SECONDARY = 'flex min-h-10 items-center justify-center gap-2 rounded-lg border border-gray-600 px-3 text-sm font-medium text-gray-200 transition-colors hover:bg-gray-700 disabled:opacity-50 pointer-coarse:min-h-11';
export const PRIMARY = 'flex min-h-11 items-center justify-center gap-2 rounded-lg bg-cyan-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-cyan-600 disabled:opacity-50';
export const HEADING = 'text-sm font-semibold text-gray-200';
export const ICON_BUTTON = 'flex h-9 w-9 items-center justify-center rounded-lg text-gray-300 hover:bg-gray-700 disabled:opacity-30 pointer-coarse:h-11 pointer-coarse:w-11';
export const LINK = 'rounded-md px-2 py-1 text-sm font-medium text-cyan-300 hover:bg-gray-700 pointer-coarse:min-h-11';
