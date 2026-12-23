/**
 * The voice of a question and its options, apart from the narration's.
 *
 * Nothing here plays by itself: the player asks for the question once the
 * narration is over, and for an option only when the child taps it or its
 * "hear" button (docs/historias-interativas.md, 3.2). One at a time: a new
 * request cuts the one before. Volume and mute are the player's; muted, nothing
 * plays and the words stay on the screen.
 *
 * A recording when the author's save made one; otherwise the device's own
 * voice reads the text, in the story's language.
 */
export function createCueVoice({
  makeAudio = () => new Audio(),
  speech = globalThis.speechSynthesis,
  Utterance = globalThis.SpeechSynthesisUtterance,
  // speechSynthesis on some Android browsers never says it has ended. A cue
  // that never ends would keep the options hidden for good.
  longest = (text) => Math.min(15000, 1500 + String(text).length * 90),
} = {}) {
  let current = null;

  const stop = () => {
    const was = current;
    current = null;
    was?.end();
  };

  /** Resolves when it has been said, cut off, or could not be said at all. */
  const say = ({ text = '', audioUrl = '', lang = '' } = {}, { volume = 1, muted = false } = {}) => {
    stop();
    if (muted || volume <= 0 || (!audioUrl && !text)) return Promise.resolve();
    return new Promise((resolve) => {
      let timer;
      let audio;
      const cue = {
        end: () => {
          clearTimeout(timer);
          if (audio) { audio.onended = null; audio.onerror = null; audio.pause?.(); }
          else speech?.cancel?.();
          if (current === cue) current = null;
          resolve();
        },
      };
      current = cue;
      timer = setTimeout(cue.end, audioUrl ? 30000 : longest(text));
      if (audioUrl) {
        audio = makeAudio();
        audio.volume = volume;
        audio.onended = cue.end;
        // A recording that fails is read instead, if there is text to read.
        audio.onerror = () => { audio = null; if (text && speech && Utterance) speak(); else cue.end(); };
        audio.src = audioUrl;
        Promise.resolve(audio.play?.()).catch(() => audio?.onerror?.());
        return;
      }
      if (!speech || !Utterance) { cue.end(); return; }
      function speak() {
        const utterance = new Utterance(text);
        if (lang) utterance.lang = lang;
        utterance.volume = volume;
        utterance.onend = () => { if (current === cue) cue.end(); };
        utterance.onerror = utterance.onend;
        speech.cancel?.();
        speech.speak(utterance);
      }
      speak();
    });
  };

  return { say, stop };
}
