import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Icon from '../ui/Icon';
import { useCalm, useViewerPrefs } from '../../store/useViewerPrefs';
import { RULES, confirmsChoice, mayUseDefault, remindAfter } from '../../utils/interactionRules';
import { wordsIn } from '../../utils/storyGraph';
import { baseLanguage } from '../../utils/narration';
import { createCueVoice } from '../../utils/cueVoice';
import './player.css';

/**
 * The question at the end of a scene, and its answers
 * (docs/historias-interativas.md, section 3). Nothing here is negative: no
 * wrong answer, no error sound, no running out of time unless the author chose
 * a default option, and never in calm mode or for a visitor who decides.
 *
 * The same in the 2D player and over the camera in AR.
 */
export default function PlayerChoice({ playback, className = '', onTop }) {
  const { question } = playback;
  if (!question) return null;
  // A new question each time it is reached, even the same one after a loop:
  // what was tapped, heard or waited belongs to that time.
  return <Question key={`${question.nodeId}:${playback.steps?.visited.length ?? 0}`} playback={playback} question={question} className={className} onTop={onTop} />;
}

const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

function Question({ playback, question, className, onTop }) {
  const { t } = useTranslation();
  const prefs = useViewerPrefs();
  const calm = useCalm();
  const [voice] = useState(() => createCueVoice());
  const lang = playback.narration?.language || baseLanguage(playback.narrationLanguage) || '';
  const output = { volume: prefs.volume, muted: prefs.muted };
  const prompt = { ...wordsIn(question.prompt, lang), lang };
  const options = question.options || [];
  const tap = question.kind === 'tap';

  // The options come once the question has been said, so they do not compete.
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState('');
  const [chosen, setChosen] = useState(null);
  const [pulse, setPulse] = useState(false);
  const confirm = confirmsChoice(prefs, calm);
  const remind = remindAfter(prefs, calm);
  const useDefault = mayUseDefault(question, { calm, manualAdvance: prefs.manualAdvance });
  const held = playback.isHeld;

  const liveRef = useRef(true);
  const waitedRef = useRef(0);
  const remindedRef = useRef(false);
  const firstRef = useRef(null);
  const listRef = useRef(null);
  const boxRef = useRef(null);

  // Tells whoever is behind it where it starts, as it grows with its answers
  // and as the phone turns.
  useEffect(() => {
    const box = boxRef.current;
    if (!onTop || !box) return undefined;
    const observer = new ResizeObserver(() => onTop(box.offsetTop));
    observer.observe(box);
    if (box.offsetParent) observer.observe(box.offsetParent);
    return () => { observer.disconnect(); onTop(null); };
  }, [onTop]);

  useEffect(() => {
    liveRef.current = true;
    voice.say(prompt, output).then(() => { if (liveRef.current) setOpen(true); });
    return () => { liveRef.current = false; voice.stop(); };
    // Asked once, as the question arrives; a reminder is the only second time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voice]);

  // A pause stops whatever is being said; the question and its options stay.
  useEffect(() => { if (held) voice.stop(); }, [held, voice]);

  useEffect(() => {
    if (open) firstRef.current?.focus({ preventScroll: true });
  }, [open]);

  const say = (words) => voice.say({ ...words, lang }, output);
  const wordsOf = (option) => wordsIn(option?.label, lang);

  const choose = (optionId, { auto = false, heard = false } = {}) => {
    if (chosen !== null) return;
    setChosen(optionId || 'tap');
    const option = options.find((o) => o.optionId === optionId);
    // Hearing the answer said back is the reply; without sound, a moment to see it.
    const said = option && !auto && !heard ? say(wordsOf(option)) : Promise.resolve();
    Promise.all([said, pause(600)]).then(() => {
      if (liveRef.current) playback.answer(optionId, { auto });
    });
  };

  const hear = (option) => {
    playback.note?.('option_heard', { optionId: option.optionId });
    say(wordsOf(option));
  };

  const pick = (option) => {
    if (!confirm) return choose(option.optionId);
    if (selected === option.optionId) return choose(option.optionId, { heard: true });
    setSelected(option.optionId);
    return hear(option);
  };

  // Waiting is counted by the clock, only while the options are there and not
  // paused, so a re-render or a pause never starts it over.
  useEffect(() => {
    if (!open || held || chosen !== null) return undefined;
    let last = Date.now();
    const add = () => {
      const now = Date.now();
      waitedRef.current += (now - last) / 1000;
      last = now;
    };
    const id = setInterval(() => {
      add();
      const waited = waitedRef.current;
      if (remind && !remindedRef.current && waited >= remind) {
        remindedRef.current = true;
        playback.note?.('reminded');
        if (!calm) setPulse(true);
        say(prompt).then(() => { if (liveRef.current) setPulse(false); });
      }
      if (useDefault && waited >= RULES.defaultAfterSeconds) choose(question.defaultOption, { auto: true });
    }, 250);
    return () => { clearInterval(id); add(); };
  });

  // Arrows move between the options, and stay out of the player's own keys.
  const onKeyDown = (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    const cards = [...(listRef.current?.querySelectorAll('.escolha-cartao') || [])];
    const at = cards.indexOf(document.activeElement);
    cards[(at + step + cards.length) % cards.length]?.focus();
  };

  // Every picture's own credit, once: ARASAAC's, and an author's where given.
  const credits = [...new Set(options.map((o) => o.pictogram?.credit).filter(Boolean))];

  return (
    <div
      ref={boxRef}
      className={`escolha ${pulse ? 'escolha-pulso' : ''} ${held ? 'escolha-pausada' : ''} ${className}`}
      role="group"
      aria-label={prompt.text || t('choiceGroup')}
      // The stage underneath takes a tap as "next scene".
      onClick={(e) => e.stopPropagation()}
    >
      {prompt.text && <p className="escolha-pergunta" role="status" lang={lang || undefined}>{prompt.text}</p>}
      {open && tap && (
        <button type="button" ref={firstRef} className="escolha-tocar" onClick={() => choose('')} disabled={chosen !== null}>
          <Icon name="avatar" className="h-6 w-6" />
          {t('choiceTapCharacter')}
        </button>
      )}
      {open && !tap && (
        <ol ref={listRef} className="escolha-opcoes" onKeyDown={onKeyDown}>
          {options.map((option, i) => {
            const words = wordsOf(option);
            const isChosen = chosen === option.optionId;
            return (
              // In the author's order, always: a place on the screen means the
              // same answer every time the story is played.
              <li key={option.optionId} className={chosen !== null && !isChosen ? 'escolha-outra' : ''}>
                <button
                  type="button"
                  ref={i === 0 ? firstRef : undefined}
                  className={`escolha-cartao ${isChosen ? 'escolha-escolhida' : ''}`}
                  aria-pressed={confirm ? selected === option.optionId : undefined}
                  aria-label={words.text ? undefined : t('choiceOption', { number: i + 1 })}
                  onClick={() => pick(option)}
                  disabled={chosen !== null}
                  lang={lang || undefined}
                >
                  <Picture src={option.pictogram?.url} />
                  {words.text && <span>{words.text}</span>}
                </button>
                <button
                  type="button"
                  className="escolha-ouvir"
                  onClick={() => hear(option)}
                  disabled={chosen !== null}
                  aria-label={t('choiceHear', { option: words.text || i + 1 })}
                  title={t('choiceHear', { option: words.text || i + 1 })}
                >
                  <Icon name={prefs.muted ? 'volume-off' : 'volume'} className="h-5 w-5" />
                </button>
              </li>
            );
          })}
        </ol>
      )}
      {open && !tap && confirm && selected && chosen === null && (
        <button type="button" className="escolha-confirmar" onClick={() => choose(selected, { heard: true })}>
          <Icon name="check" className="h-5 w-5" />
          {t('choiceThisOne')}
        </button>
      )}
      {open && !tap && confirm && !selected && <p className="escolha-dica">{t('choiceTapTwice')}</p>}
      {open && credits.length > 0 && <p className="escolha-credito">{credits.join(' · ')}</p>}
    </div>
  );
}

/** A picture that did not load leaves the words, not a broken image. */
function Picture({ src }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return null;
  return <img src={src} alt="" draggable="false" onError={() => setFailed(true)} />;
}
