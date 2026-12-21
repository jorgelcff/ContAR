import { useEffect, useRef, useState } from 'react';

/*
 * The two ways a story's narration is played, behind one shape, so usePlayback
 * need not know which it has:
 *
 *   duration          seconds, 0 until known
 *   loadsBeforeStart  whether a clip may be loaded before the visitor's tap
 *   load(narration)   get this narration ready, or go silent if it has none
 *   play / pause / stop  stop also goes back to the beginning
 *   unlock()          inside a tap: allow sound from now on
 *   remaining()       seconds of speech still to come, 0 when not speaking
 */

/** Through useAudio, whose analyser and viseme timeline feed the 3D canvas. */
export function voiceFromAudio(audio) {
  return {
    duration: audio.audioDuration,
    loadsBeforeStart: true,
    load({ audioUrl, text, sentenceTimeline }) {
      audio.applySentenceTimeline(sentenceTimeline);
      if (!audioUrl) {
        audio.stop();
        audio.clearVisemeTimeline();
        return;
      }
      audio.loadUrl(audioUrl);
      // A recording with no text has nothing to derive visemes from, and must
      // not keep the previous language's: the mouth would shape other words.
      if (text) audio.generateVisemeTimelineFromText(text);
      else audio.clearVisemeTimeline();
    },
    play: () => { audio.play().catch(() => {}); },
    pause: () => audio.pause(),
    stop: () => audio.stop(),
    unlock: () => audio.prime(),
    remaining: () => audio.remainingSeconds(),
  };
}

/**
 * Through an <audio> element the host renders, which is what the AR modes
 * need: their render loop reads the element and connects it to its own analyser.
 */
export function useElementVoice() {
  const ref = useRef(null);
  const [duration, setDuration] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const read = () => setDuration(Number.isFinite(el.duration) ? el.duration : 0);
    el.addEventListener('durationchange', read);
    return () => el.removeEventListener('durationchange', read);
  }, []);

  const voice = {
    duration,
    // unlock() plays the element itself, so a clip already in it would be heard.
    loadsBeforeStart: false,
    load({ audioUrl }) {
      const el = ref.current;
      if (!el) return;
      setDuration(0);
      if (audioUrl) {
        el.src = audioUrl;
        el.load();
      } else {
        el.pause();
        el.removeAttribute('src');
      }
    },
    play: () => { ref.current?.play().catch(() => {}); },
    pause: () => ref.current?.pause(),
    stop() {
      const el = ref.current;
      if (!el) return;
      el.pause();
      el.currentTime = 0;
    },
    unlock: () => { ref.current?.play().catch(() => {}); },
    remaining() {
      const el = ref.current;
      if (!el || el.paused || el.ended || !Number.isFinite(el.duration)) return 0;
      return el.duration - el.currentTime;
    },
  };
  return [voice, ref];
}
