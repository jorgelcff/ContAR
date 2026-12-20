/**
 * Where the disc sits on a cover that has no photo yet. Derived from the id so
 * the same story always looks the same, whatever list it is in.
 */
export function coverVariant(id) {
  let hash = 0;
  for (const ch of String(id || '')) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
  return {
    x: -15 + (hash % 8) * 12,
    y: -40 + ((hash >>> 3) % 6) * 16,
    size: 45 + ((hash >>> 6) % 4) * 12,
    paper: ((hash >>> 8) % 3) === 0,
  };
}
