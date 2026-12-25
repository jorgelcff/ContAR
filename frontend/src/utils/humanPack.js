import { gunzipSync } from 'three/examples/jsm/libs/fflate.module.js';

/**
 * Reads the files made by scripts/makehuman.py. Kept apart from what is done
 * with them (utils/human.js, utils/humanBuild.js), and without three.js.
 */

/** @returns {{more: object, get: (name: string) => Float32Array|Int32Array|null, has: (name: string) => boolean}} */
export function readPack(bytes) {
  const raw = gunzipSync(bytes);
  const length = new DataView(raw.buffer, raw.byteOffset).getUint32(0, true);
  const { table, ...more } = JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + length)));
  const kept = new Map();
  const read = (name) => {
    const { at, n, wide, step, sign, from, size } = table[name];
    const low = 4 + length + at;
    const high = low + n * wide;
    const out = step ? new Float32Array(n * wide) : new Int32Array(n * wide);
    for (let c = 0; c < wide; c += 1) {
      let value = 0;
      for (let i = 0; i < n; i += 1) {
        const k = c * n + i;
        // Each is a step from the one before, in sixteen bits.
        value = (value + raw[low + k] + (raw[high + k] << 8)) & 0xffff;
        out[i * wide + c] = (sign && value > 32767 ? value - 65536 : value) * (step || 1);
        if (from) out[i * wide + c] = (out[i * wide + c] - from[c]) / size[c];
      }
    }
    return out;
  };
  return {
    more,
    has: (name) => Boolean(table[name]),
    get: (name) => {
      if (!table[name]) return null;
      if (!kept.has(name)) kept.set(name, read(name));
      return kept.get(name);
    },
  };
}
