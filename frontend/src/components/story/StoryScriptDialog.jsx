import '../../i18nScript';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Icon from '../ui/Icon';
import {
  generateTTS, getPictogramConfig, importArasaacPictogram, proposeScript, saveScene, searchPictograms, uploadAudio,
} from '../../api/sceneApi';
import { useSceneStore } from '../../store/useSceneStore';
import { packCues } from '../../utils/mouthCues';
import { baseLanguage } from '../../utils/narration';
import { READY_CHARACTERS, readyModelUrl } from '../../utils/readyCharacters';
import { changedParts, entriesOf, isWhole, sceneToSave, scenesOf } from '../../utils/storyScript';
import { defaultVoiceFor } from '../../utils/ttsVoices';

const FIELD = 'w-full rounded-lg border border-gray-600 bg-gray-900 px-3 py-2 text-sm text-white placeholder-gray-400 focus:border-cyan-500 focus:outline-none';
const PRIMARY = 'min-h-11 rounded-lg bg-cyan-700 px-4 text-sm font-semibold text-white hover:bg-cyan-600 disabled:opacity-50';
const SECONDARY = 'min-h-11 rounded-lg border border-gray-600 px-4 text-sm text-gray-200 hover:bg-gray-800 disabled:opacity-50';
const BOX = 'flex w-full flex-col gap-2 rounded-lg border border-gray-600 p-3';
const LABEL = 'text-xs font-semibold text-gray-300';

const Mark = ({ children }) => <span className="ml-2 rounded bg-amber-200 px-1.5 py-0.5 text-[0.7rem] text-gray-950">{children}</span>;

/** One way down, for a wide screen's fork and join and between a phone's steps. */
const Down = ({ className = '' }) => (
  <svg aria-hidden="true" viewBox="0 0 12 20" className={`mx-auto h-5 w-3 shrink-0 text-gray-400 ${className}`} fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M6 0v18M1.5 13 6 18l4.5-5" />
  </svg>
);

/** The bar from which the answers part (or at which they meet), over columns of equal width. */
const Bar = ({ ways }) => (
  <div aria-hidden="true" className="hidden border-t-2 border-gray-400 md:block" style={{ marginInline: `calc(${50 / ways}% - 1px)` }} />
);

function Words({ label, mark, value, onChange, rows = 2, max = 400, ...rest }) {
  return (
    <label className="flex flex-col gap-1" data-changed={mark ? '' : undefined}>
      <span className={LABEL}>{label}{mark && <Mark>{mark}</Mark>}</span>
      <textarea className={`${FIELD} resize-y ${mark ? 'border-amber-400' : ''}`} rows={rows} maxLength={max} value={value} onChange={(e) => onChange(e.target.value)} {...rest} />
    </label>
  );
}

async function record(text, language) {
  try {
    const { audioBase64, visemeTimeline, sentenceTimeline } = await generateTTS(text, defaultVoiceFor(language));
    const bytes = Uint8Array.from(atob(audioBase64), (c) => c.charCodeAt(0));
    return { audioUrl: await uploadAudio(new Blob([bytes], { type: 'audio/mpeg' })), mouth: packCues(visemeTimeline), sentenceTimeline: sentenceTimeline || [] };
  } catch {
    return null;
  }
}

/**
 * A prototype: the AI proposes a whole short story, and the author reads,
 * changes or refuses it. Nothing is saved, and nothing becomes a scene, before
 * "create" (docs/registro-de-pesquisa.md, 2026-12-27).
 */
export default function StoryScriptDialog({ onClose, onCreated }) {
  const { t, i18n } = useTranslation();
  const ref = useRef(null);
  const language = baseLanguage(i18n.language) || 'pt';
  const avatarUrl = useSceneStore((s) => s.avatarUrl);
  const [situation, setSituation] = useState('');
  const [goal, setGoal] = useState('');
  const [script, setScript] = useState(null);
  // Per answer: what ARASAAC found for it, and which of them is shown.
  const [pictures, setPictures] = useState([]);
  const [change, setChange] = useState('');
  // The texts from before the AI's last change, and what that change touched.
  const [before, setBefore] = useState(null);
  const [marks, setMarks] = useState([]);
  const [notice, setNotice] = useState('');
  const [who, setWho] = useState(() => (avatarUrl && !avatarUrl.startsWith('blob:') ? avatarUrl : readyModelUrl(READY_CHARACTERS[0], window.location.origin)));
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const dialog = ref.current;
    if (dialog?.showModal && !dialog.open) dialog.showModal();
    return () => { if (dialog?.open) dialog.close?.(); };
  }, []);

  // The change was asked below the story: show where it landed.
  useEffect(() => {
    if (marks.length) ref.current?.querySelector('[data-changed]')?.scrollIntoView({ block: 'center' });
  }, [marks]);

  /** An answer that keeps its picture word keeps the picture the author chose. */
  const picturesFor = async (answers) => {
    const offered = (await getPictogramConfig())?.arasaac;
    return Promise.all(answers.map(async (a) => {
      const kept = script?.answers.findIndex((b) => b.picture === a.picture && (b.label === a.label || b.scene.text === a.scene.text)) ?? -1;
      if (kept >= 0) return pictures[kept];
      return { results: offered ? await searchPictograms(a.picture || a.label, language).catch(() => []) : [], at: 0 };
    }));
  };

  const ask = async (kind) => {
    setBusy(kind);
    setError('');
    setNotice('');
    try {
      const proposed = await proposeScript({ situation, goal, language, ...(kind === 'change' ? { script, change } : {}) });
      const found = await picturesFor(proposed.answers);
      if (kind === 'change') {
        const touched = changedParts(script, proposed);
        const same = !touched.length && proposed.answers.length === script.answers.length;
        setMarks(touched);
        setNotice(same ? t('scUnchanged') : touched.length ? t('scChanged', { count: touched.length }) : '');
        if (!same) { setBefore({ script, pictures }); setChange(''); }
      }
      setPictures(found);
      setScript(proposed);
    } catch (err) {
      const status = err?.response?.status;
      setError(t(status === 422 ? 'scRefused' : status === 429 ? 'scTooMany' : 'scFailed'));
    } finally {
      setBusy('');
    }
  };

  const undo = () => {
    setScript(before.script);
    setPictures(before.pictures);
    setBefore(null);
    setMarks([]);
    setNotice('');
  };
  const again = () => {
    setScript(null);
    setBefore(null);
    setMarks([]);
    setNotice('');
    setError('');
  };

  const setAnswer = (k, words) => setScript((s) => ({ ...s, answers: s.answers.map((a, i) => (i === k ? { ...a, ...words } : a)) }));
  const dropAnswer = (k) => {
    setScript((s) => ({ ...s, answers: s.answers.filter((_, i) => i !== k) }));
    setPictures((p) => p.filter((_, i) => i !== k));
    // The marks are by position, which has just moved.
    setMarks([]);
  };
  const nextPicture = (k) => setPictures((p) => p.map((x, i) => (i === k ? { ...x, at: (x.at + 1) % x.results.length } : x)));

  const create = async () => {
    setBusy('create');
    setError('');
    try {
      const scenes = scenesOf(script);
      const [recordings, pictograms] = await Promise.all([
        Promise.all(scenes.map((s) => record(s.text.trim(), language))),
        Promise.all(pictures.map(({ results, at }) => (results[at] ? importArasaacPictogram(results[at].ref).catch(() => null) : null))),
      ]);
      const saved = await Promise.all(scenes.map((s, i) => saveScene(sceneToSave(s, { modelUrl: who, language, recording: recordings[i] || {} }))));
      const ids = saved.map((s) => s.sceneId);
      onCreated({
        entries: entriesOf(script, ids, { language, pictograms }),
        titles: Object.fromEntries(ids.map((id, i) => [id, scenes[i].title.trim()])),
        message: t(recordings.every(Boolean) ? 'scReady' : 'scNoVoice'),
      });
    } catch {
      setError(t('scCreateFailed'));
      setBusy('');
    }
  };

  const mark = (key) => (marks.includes(key) ? t('scMark') : undefined);
  const ways = script?.answers.length;
  const part = (key, name) => (
    <Words label={name} mark={mark(key)} lang={language} value={script[key].text} onChange={(text) => setScript((s) => ({ ...s, [key]: { ...s[key], text } }))} />
  );

  return (
    <dialog
      ref={ref} aria-labelledby="script-title"
      // Escape would throw away a script being reviewed.
      onCancel={(e) => { e.preventDefault(); if (!script && !busy) onClose(); }}
      className={`m-auto max-h-[calc(100dvh-1.5rem)] ${script ? 'w-[min(64rem,calc(100vw-1.5rem))]' : 'w-[min(44rem,calc(100vw-1.5rem))]'} flex-col overflow-hidden rounded-2xl border border-gray-700 bg-gray-900 p-0 text-gray-100 backdrop:bg-gray-950/80 open:flex`}
    >
      <div className="flex shrink-0 items-center gap-3 border-b border-gray-800 px-5 py-3">
        <h2 id="script-title" className="flex-1 text-lg font-bold text-white">{t('scTitle')}</h2>
        <button type="button" onClick={onClose} disabled={busy === 'create'} aria-label={t('close')} className="grid h-11 w-11 place-items-center rounded-md hover:bg-gray-800">
          <Icon name="close" className="h-5 w-5" />
        </button>
      </div>

      {!script ? (
        <form onSubmit={(e) => { e.preventDefault(); ask('ask'); }} className="flex min-h-0 flex-col gap-4 overflow-y-auto px-5 py-4">
          <p className="text-sm text-gray-300">{t('scIntro')}</p>
          <Words label={t('scSituation')} rows={3} max={600} value={situation} onChange={setSituation} placeholder={t('scSituationHint')} required minLength={10} />
          <Words label={t('scGoal')} rows={2} max={300} value={goal} onChange={setGoal} />
          <p className="flex gap-2 text-sm text-gray-300"><Icon name="lock" className="mt-0.5 h-4 w-4 shrink-0" />{t('scPrivacy')}</p>
          {error && <p role="alert" className="text-sm text-amber-200">{error}</p>}
          <button type="submit" className={PRIMARY} disabled={Boolean(busy) || situation.trim().length < 10}>{t(busy ? 'scAsking' : 'scAsk')}</button>
        </form>
      ) : (
        <>
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
            <p className="text-sm text-gray-300">{t('scReview')}</p>
            {/* The story's own shape, and the only place its texts are edited: a drawing
                beside a form would be two things to keep in step while reading. */}
            <fieldset disabled={Boolean(busy)} data-script-flow className="min-w-0">
              <legend className="sr-only">{t('scFlow')}</legend>
              <div className={`${BOX} mx-auto md:max-w-xl`}>
                {part('opening', t('scOpening'))}
                <Words label={t('scQuestion')} mark={mark('question')} rows={1} max={300} lang={language} value={script.question} onChange={(question) => setScript((s) => ({ ...s, question }))} />
              </div>
              <div aria-hidden="true" className="mx-auto hidden h-3 w-0.5 bg-gray-400 md:block" />
              <Bar ways={ways} />
              <ol className="flex flex-col md:grid" style={{ gridTemplateColumns: `repeat(${ways}, minmax(0, 1fr))` }}>
                {script.answers.map((a, k) => {
                  const picture = pictures[k]?.results[pictures[k].at];
                  return (
                    <li key={k} className="relative ml-3 flex flex-col border-l-2 border-gray-400 pl-4 pt-3 md:ml-0 md:border-l-0 md:px-1.5 md:pt-0">
                      {/* On a phone the answers are stacked: a branch each, or they read as steps in a row. */}
                      <div aria-hidden="true" className="absolute left-0 top-10 h-0.5 w-4 bg-gray-400 md:hidden" />
                      <Down className="hidden md:block" />
                      <div className={`${BOX} flex-1`}>
                        <div className="flex items-center gap-2">
                          <span className="flex-1 text-sm font-semibold">{t('scAnswer', { number: k + 1 })}</span>
                          {ways > 2 && (
                            <button type="button" onClick={() => dropAnswer(k)} aria-label={t('scRemove', { number: k + 1 })} className="grid h-11 w-11 place-items-center rounded-md hover:bg-gray-800">
                              <Icon name="close" className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                        <div className="flex gap-3">
                          <button type="button" onClick={() => nextPicture(k)} disabled={(pictures[k]?.results.length || 0) < 2}
                            aria-label={picture ? t('scOtherPicture', { label: a.label }) : t('scNoPicture')} title={picture ? t('scOtherPicture', { label: a.label }) : undefined}
                            className={`grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-md ${picture ? 'bg-white p-1' : 'border border-dashed border-gray-500 text-xs text-gray-400'}`}>
                            {picture ? <img src={picture.preview} alt="" className="h-full w-full object-contain" /> : t('scNoPicture')}
                          </button>
                          <div className="min-w-0 flex-1">
                            <Words label={t('scAnswerWords')} mark={mark(`label${k}`)} max={60} lang={language} value={a.label} onChange={(label) => setAnswer(k, { label: label.replace(/\n/g, ' ') })} />
                          </div>
                        </div>
                        <Words label={t('scAnswerScene')} mark={mark(`scene${k}`)} rows={4} lang={language} value={a.scene.text} onChange={(text) => setAnswer(k, { scene: { ...a.scene, text } })} />
                      </div>
                      <div aria-hidden="true" className="mx-auto hidden h-3 w-0.5 bg-gray-400 md:block" />
                    </li>
                  );
                })}
              </ol>
              <Bar ways={ways} />
              <Down className="ml-[0.4375rem] md:mx-auto" />
              <div className={`${BOX} mx-auto md:max-w-xl`}>{part('ending', t('scEnding'))}</div>
            </fieldset>
            <form onSubmit={(e) => { e.preventDefault(); ask('change'); }} className="flex flex-col gap-2 rounded-lg bg-gray-800 p-3">
              <Words label={t('scChange')} rows={2} max={300} value={change} onChange={setChange} placeholder={t('scChangeHint')} disabled={Boolean(busy)} />
              <p className="text-xs text-gray-300">{t('scChangePrivacy')}</p>
              <div className="flex flex-wrap items-center gap-2">
                <button type="submit" className={SECONDARY} disabled={Boolean(busy) || change.trim().length < 3 || !isWhole(script)}>{t(busy === 'change' ? 'scChanging' : 'scChangeAsk')}</button>
                {before && <button type="button" className={SECONDARY} disabled={Boolean(busy)} onClick={undo}>{t('scUndo')}</button>}
              </div>
            </form>
            <fieldset>
              <legend className={`${LABEL} mb-1`}>{t('scWho')}</legend>
              <div className="flex gap-2 overflow-x-auto pb-2">
                {READY_CHARACTERS.map((c) => {
                  const url = readyModelUrl(c, window.location.origin);
                  return (
                    <button key={c.id} type="button" aria-pressed={who === url} aria-label={t(c.labelKey)} title={t(c.labelKey)} onClick={() => setWho(url)}
                      className={`h-16 w-16 shrink-0 overflow-hidden rounded-lg border-2 ${who === url ? 'border-gray-100' : 'border-gray-600'}`}>
                      <img src={c.picture} alt="" className="h-full w-full object-cover" />
                    </button>
                  );
                })}
              </div>
            </fieldset>
          </div>
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-gray-800 px-5 py-3">
            <p role="status" className="w-full text-sm text-gray-200 empty:hidden">{notice}</p>
            {error && <p role="alert" className="w-full text-sm text-amber-200">{error}</p>}
            <button type="button" className={SECONDARY} disabled={Boolean(busy)} onClick={again}>{t('scBack')}</button>
            <button type="button" className={PRIMARY} disabled={Boolean(busy) || !isWhole(script)} onClick={create}>
              {busy === 'create' ? t('scCreating') : t('scCreate', { count: script.answers.length + 2 })}
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
