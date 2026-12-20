/**
 * Azure viseme ids (0–21) → the 15 `viseme_*` blendshapes of an Avaturn T2
 * avatar, as [shape, strength]. Follows Azure's published table:
 * https://learn.microsoft.com/azure/ai-services/speech-service/how-to-speech-synthesis-viseme
 * Vowels stay below 1 because a mouth fully open on every syllable reads as
 * shouting; lip closures (p, b, m, f, v) go all the way or they are not seen.
 */
const AZURE_SHAPES = [
  [],                                      // 0  silence
  [['viseme_aa', 0.65]],                   // 1  æ ə ʌ
  [['viseme_aa', 0.85]],                   // 2  ɑ
  [['viseme_O', 0.8]],                     // 3  ɔ
  [['viseme_E', 0.8]],                     // 4  ɛ ʊ
  [['viseme_RR', 0.7]],                    // 5  ɝ
  [['viseme_I', 0.75]],                    // 6  j i ɪ
  [['viseme_U', 0.85]],                    // 7  w u
  [['viseme_O', 0.85]],                    // 8  o
  [['viseme_aa', 0.55], ['viseme_U', 0.3]], // 9  aʊ
  [['viseme_O', 0.55], ['viseme_I', 0.3]], // 10 ɔɪ
  [['viseme_aa', 0.55], ['viseme_I', 0.3]], // 11 aɪ
  [['viseme_aa', 0.35]],                   // 12 h
  [['viseme_RR', 0.7]],                    // 13 ɹ
  [['viseme_nn', 0.75]],                   // 14 l
  [['viseme_SS', 0.8]],                    // 15 s z
  [['viseme_CH', 0.85]],                   // 16 ʃ tʃ dʒ ʒ
  [['viseme_TH', 0.8]],                    // 17 ð
  [['viseme_FF', 1]],                      // 18 f v
  [['viseme_DD', 0.75]],                   // 19 d t n θ
  [['viseme_kk', 0.75]],                   // 20 k g ŋ
  [['viseme_PP', 1]],                      // 21 p b m
];

const SHAPE_NAMES = [...new Set(AZURE_SHAPES.flat().map(([name]) => name))];

/** Half of the crossfade between neighbouring shapes, in seconds. */
const BLEND = 0.045;

const rise = (time, start) => {
  const x = Math.min(1, Math.max(0, (time - start + BLEND) / (2 * BLEND)));
  return x * x * (3 - 2 * x);
};

/**
 * Blendshape weights at `time`, for `cues` as [seconds, azureVisemeId] in order.
 * Every shape is always present, so applying the frame also clears the last one.
 */
export function visemeFrameAt(cues, time) {
  const frame = Object.fromEntries(SHAPE_NAMES.map((name) => [name, 0]));
  if (!cues?.length || !Number.isFinite(time)) return frame;
  for (let i = 0; i < cues.length; i += 1) {
    const [start, id] = cues[i];
    if (start - BLEND > time) break;
    const next = cues[i + 1];
    const weight = rise(time, start) - (next ? rise(time, next[0]) : 0);
    if (weight <= 0) continue;
    for (const [name, strength] of AZURE_SHAPES[id] || []) frame[name] += weight * strength;
  }
  return frame;
}
