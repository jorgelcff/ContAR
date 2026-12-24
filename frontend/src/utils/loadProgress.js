/**
 * How far a scene's characters are, 0 to 99, or null when it cannot be told:
 * a server that does not say a file's size leaves no honest percentage.
 * Never 100: after the last byte there is still the model to build.
 *
 * @param {{ url: string, done?: boolean }[]} wanted  the characters of the scene
 * @param {Record<string, { loaded: number, total: number }>} seen  by address
 */
export function loadPercent(wanted, seen) {
  // The same character twice on stage is one download.
  const files = [...new Map(wanted.filter((w) => w.url).map((w) => [w.url, w])).values()];
  if (!files.length) return null;
  let loaded = 0;
  let total = 0;
  for (const { url, done } of files) {
    const bytes = seen[url];
    // Already here, from the cache: nothing to wait for, whatever its size.
    if (!bytes && done) continue;
    if (!bytes?.total) return null;
    total += bytes.total;
    loaded += done ? bytes.total : Math.min(bytes.loaded, bytes.total);
  }
  return total ? Math.min(99, Math.floor((loaded / total) * 100)) : null;
}
