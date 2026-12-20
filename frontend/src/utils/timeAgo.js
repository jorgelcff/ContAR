const STEPS = [
  ['minute', 60_000],
  ['hour', 3_600_000],
  ['day', 86_400_000],
  ['month', 30 * 86_400_000],
  ['year', 365 * 86_400_000],
];

/**
 * "há 2 horas", "2 hours ago"… in the interface's language. Both lists had
 * their own copy of this with the words written in Portuguese, so someone using
 * the app in English still read "Edited há 2h".
 */
export function timeAgo(date, language, now = Date.now()) {
  const then = new Date(date).getTime();
  if (!date || Number.isNaN(then)) return '';
  const elapsed = Math.max(0, now - then);
  const format = new Intl.RelativeTimeFormat(language, { numeric: 'auto' });
  if (elapsed < 60_000) return format.format(0, 'second');
  const [unit, size] = STEPS.findLast(([, ms]) => elapsed >= ms);
  return format.format(-Math.floor(elapsed / size), unit);
}
