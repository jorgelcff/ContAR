import '../../i18nScript';
import '../../i18nStage';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Icon from '../ui/Icon';
import {
  generateTTS, getPictogramConfig, importArasaacPictogram, pictogramPreview, proposeScript, saveScene, searchPictograms, uploadAudio,
} from '../../api/sceneApi';
import { useDialogueEnabled } from '../../hooks/useAppConfig';
import { useSceneStore } from '../../store/useSceneStore';
import { packCues } from '../../utils/mouthCues';
import { missingAudio, withAudio } from '../../utils/interactionDraft';
import { baseLanguage } from '../../utils/narration';
import { voiceForCharacter } from '../../utils/characterVoice';
import { READY_CHARACTERS, readyCharacter, readyModelUrl } from '../../utils/readyCharacters';
import { changedParts, entriesOf, isWhole, linesOf, sceneToSave, scenesOf } from '../../utils/storyScript';
import { PLACES } from '../../utils/stageSet';
import { TEMPLATES, about, templateScript } from '../../utils/storyTemplates';
import { secondVoiceFor } from '../../utils/ttsVoices';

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

/**
 * What a scene says: its text, or a field for each line where two talk, beside
 * the face of who says it.
 */
function SceneWords({ label, scene, faces, rows, onChange, ...rest }) {
  const { t } = useTranslation();
  if (!scene.lines) return <Words label={label} rows={rows} value={scene.text} onChange={(text) => onChange({ ...scene, text })} {...rest} />;
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className={`${LABEL} mb-1`}>{label}</legend>
      {scene.lines.map((l, i) => (
        <div key={i} className="flex items-end gap-2" data-line={l.speaker}>
          {faces[l.speaker] ? <img src={faces[l.speaker]} alt="" className="mb-1 h-10 w-10 shrink-0 rounded-full border border-gray-600 object-cover" /> : null}
          <div className="min-w-0 flex-1">
            <Words label={t(l.speaker ? 'smOther' : 'smTeller')} value={l.text} {...rest}
              onChange={(text) => onChange({ ...scene, lines: scene.lines.map((x, k) => (k === i ? { ...x, text } : x)) })} />
          </div>
        </div>
      ))}
    </fieldset>
  );
}

/** The characters to choose from, `first` ahead of the others: far along the row, it looked as if nobody was chosen. */
function People({ legend, first, chosen, onChoose }) {
  const { t } = useTranslation();
  const people = [...READY_CHARACTERS].sort((a, b) => (b.id === first) - (a.id === first));
  return (
    // A fieldset is as wide as its content unless told otherwise: the row pushed the whole review sideways.
    <fieldset className="min-w-0">
      <legend className={`${LABEL} mb-1`}>{legend}</legend>
      <div className="flex gap-2 overflow-x-auto pb-2">
        {people.map((c) => {
          const url = urlOf(c.id);
          return (
            <button key={c.id} type="button" aria-pressed={chosen === url} aria-label={t(c.labelKey)} title={t(c.labelKey)} onClick={() => onChoose(url)}
              className={`h-16 w-16 shrink-0 overflow-hidden rounded-lg border-2 ${chosen === url ? 'border-gray-100' : 'border-gray-600'}`}>
              <img src={c.picture} alt="" className="h-full w-full object-cover" />
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/** `said`: what this story had synthesised already, for a sentence said in more than one scene. */
async function record(text, voice, said = new Map()) {
  try {
    const key = `${voice} ${text}`;
    if (!said.has(key)) said.set(key, generateTTS(text, voice));
    const { audioBase64, visemeTimeline, sentenceTimeline } = await said.get(key);
    const bytes = Uint8Array.from(atob(audioBase64), (c) => c.charCodeAt(0));
    return { audioUrl: await uploadAudio(new Blob([bytes], { type: 'audio/mpeg' })), mouth: packCues(visemeTimeline), sentenceTimeline: sentenceTimeline || [] };
  } catch {
    return null;
  }
}

const urlOf = (id) => readyModelUrl(READY_CHARACTERS.find((c) => c.id === id), window.location.origin);
const pictureOf = (id) => READY_CHARACTERS.find((c) => c.id === id)?.picture;
const placeOf = (template) => PLACES.find((p) => p.id === template.place);

/** The templates, each by its place and who tells it. */
function TemplateList({ language, busy, onPick }) {
  const { t } = useTranslation();
  // Where this server plays dialogue off, one voice would say both sides.
  const two = useDialogueEnabled();
  return (
    <div className="flex min-h-0 flex-col gap-4 overflow-y-auto px-5 py-4">
      <p className="text-sm text-gray-300">{t('smIntro')}</p>
      <ul className="grid gap-3 sm:grid-cols-2">
        {TEMPLATES.filter((m) => two || !m.other).map((m) => {
          const { name, practises } = about(m.id, language);
          return (
            <li key={m.id}>
              <button type="button" onClick={() => onPick(m)} disabled={busy} data-template={m.id}
                className="flex h-full w-full items-center gap-3 rounded-lg border border-gray-600 p-2 text-left hover:bg-gray-800 disabled:opacity-50">
                <span className="relative h-20 w-24 shrink-0 overflow-hidden rounded-md">
                  <img src={placeOf(m).picture} alt="" className="h-full w-full object-cover" />
                  <span className="absolute bottom-1 right-1 flex -space-x-3">
                    {[m.character, m.other].filter(Boolean).map((id) => (
                      <img key={id} src={pictureOf(id)} alt="" className="h-12 w-12 rounded-full border-2 border-gray-900 object-cover" />
                    ))}
                  </span>
                </span>
                <span className="flex min-w-0 flex-col gap-1">
                  <span className="text-sm font-semibold text-white">{name}</span>
                  <span className="text-xs text-gray-300">{practises}</span>
                  {m.other && <span className="text-xs font-semibold text-gray-200">{t('smTwo')}</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * A whole short story to begin from, proposed by the AI (a prototype) or taken
 * from a template: the author reads, changes or refuses it. Nothing is saved, and nothing becomes a scene, before
 * "create" (docs/registro-de-pesquisa.md, 2026-12-27).
 */
export default function StoryScriptDialog({ from = 'ai', onClose, onCreated }) {
  const { t, i18n } = useTranslation();
  const ref = useRef(null);
  const language = baseLanguage(i18n.language) || 'pt';
  const avatarUrl = useSceneStore((s) => s.avatarUrl);
  const [situation, setSituation] = useState('');
  const [goal, setGoal] = useState('');
  const [script, setScript] = useState(null);
  const [template, setTemplate] = useState(null);
  const fromTemplate = from === 'templates';
  // Per answer: what ARASAAC found for it, and which of them is shown.
  const [pictures, setPictures] = useState([]);
  const [change, setChange] = useState('');
  // The texts from before the AI's last change, and what that change touched.
  const [before, setBefore] = useState(null);
  const [marks, setMarks] = useState([]);
  const [notice, setNotice] = useState('');
  const [who, setWho] = useState(() => (avatarUrl && !avatarUrl.startsWith('blob:') ? avatarUrl : readyModelUrl(READY_CHARACTERS[0], window.location.origin)));
  // The second character, where the template has one.
  const [other, setOther] = useState('');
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
      if (!offered) return { results: [], at: 0 };
      const found = await searchPictograms(a.picture || a.label, language).catch(() => []);
      // A template's was chosen by looking at it; what the search finds are its alternatives.
      return { results: a.ref ? [{ ref: a.ref, preview: pictogramPreview(a.ref) }, ...found.filter((p) => p.ref !== a.ref)] : found, at: 0 };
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

  const pick = async (chosen) => {
    setBusy('ask');
    const words = templateScript(chosen.id, language);
    setPictures(await picturesFor(words.answers).catch(() => words.answers.map(() => ({ results: [], at: 0 }))));
    // Its own character, and not the one on the editor's stage: the words are that person's.
    setWho(urlOf(chosen.character));
    setOther(chosen.other ? urlOf(chosen.other) : '');
    setTemplate(chosen);
    setScript(words);
    setBusy('');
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
      const voice = voiceForCharacter(who, language);
      const theirs = other && voiceForCharacter(other, language);
      // Two who sound the same are one person talking to themselves.
      const second = other ? { modelUrl: other, voice: theirs === voice ? secondVoiceFor(language, voice) : theirs } : undefined;
      const said = new Map();
      const [recordings, pictograms] = await Promise.all([
        Promise.all(scenes.map((s) => Promise.all(linesOf(s).map((l) => record(l.text, l.speaker ? second.voice : voice, said))))),
        Promise.all(pictures.map(({ results, at }) => (results[at] ? importArasaacPictogram(results[at].ref).catch(() => null) : null))),
      ]);
      const saved = await Promise.all(scenes.map((s, i) => saveScene(sceneToSave(s, { modelUrl: who, language, voice, other: second, recordings: recordings[i].map((r) => r || {}) }))));
      const ids = saved.map((s) => s.sceneId);
      const entries = entriesOf(script, ids, { language, pictograms });
      // By the same voice as the scenes: unrecorded, the question was read by the
      // device's own, and another person seemed to have come in.
      const cues = await Promise.all(missingAudio(entries).map(async (m) => ({ ...m, url: (await record(m.text, voice, said))?.audioUrl })));
      onCreated({
        entries: withAudio(entries, cues),
        titles: Object.fromEntries(ids.map((id, i) => [id, scenes[i].title.trim()])),
        message: t(recordings.flat().every(Boolean) && cues.every((c) => c.url) ? 'scReady' : 'scNoVoice'),
      });
    } catch {
      setError(t('scCreateFailed'));
      setBusy('');
    }
  };

  const mark = (key) => (marks.includes(key) ? t('scMark') : undefined);
  const ways = script?.answers.length;
  const faces = [who, other].map((url) => readyCharacter(url)?.picture);
  const part = (key, name) => (
    <SceneWords label={name} mark={mark(key)} rows={3} lang={language} scene={script[key]} faces={faces} onChange={(scene) => setScript((s) => ({ ...s, [key]: scene }))} />
  );

  return (
    <dialog
      ref={ref} aria-labelledby="script-title"
      // Escape would throw away a script being reviewed.
      onCancel={(e) => { e.preventDefault(); if (!script && !busy) onClose(); }}
      className={`m-auto max-h-[calc(100dvh-1.5rem)] ${script ? 'w-[min(64rem,calc(100vw-1.5rem))]' : 'w-[min(44rem,calc(100vw-1.5rem))]'} flex-col overflow-hidden rounded-2xl border border-gray-700 bg-gray-900 p-0 text-gray-100 backdrop:bg-gray-950/80 open:flex`}
    >
      <div className="flex shrink-0 items-center gap-3 border-b border-gray-800 px-5 py-3">
        <h2 id="script-title" className="flex-1 text-lg font-bold text-white">{t(fromTemplate ? 'smTitle' : 'scTitle')}</h2>
        <button type="button" onClick={onClose} disabled={busy === 'create'} aria-label={t('close')} className="grid h-11 w-11 place-items-center rounded-md hover:bg-gray-800">
          <Icon name="close" className="h-5 w-5" />
        </button>
      </div>

      {!script && fromTemplate && <TemplateList language={language} busy={Boolean(busy)} onPick={pick} />}
      {!script && !fromTemplate && (
        <form onSubmit={(e) => { e.preventDefault(); ask('ask'); }} className="flex min-h-0 flex-col gap-4 overflow-y-auto px-5 py-4">
          <p className="text-sm text-gray-300">{t('scIntro')}</p>
          <Words label={t('scSituation')} rows={3} max={600} value={situation} onChange={setSituation} placeholder={t('scSituationHint')} required minLength={10} />
          <Words label={t('scGoal')} rows={2} max={300} value={goal} onChange={setGoal} />
          <p className="flex gap-2 text-sm text-gray-300"><Icon name="lock" className="mt-0.5 h-4 w-4 shrink-0" />{t('scPrivacy')}</p>
          {error && <p role="alert" className="text-sm text-amber-200">{error}</p>}
          <button type="submit" className={PRIMARY} disabled={Boolean(busy) || situation.trim().length < 10}>{t(busy ? 'scAsking' : 'scAsk')}</button>
        </form>
      )}
      {script && (
        <>
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
            <p className="text-sm text-gray-300">{t(fromTemplate ? 'smReview' : 'scReview')}</p>
            {template && <p className="text-sm text-gray-300">{t('smComes', { place: t(placeOf(template).labelKey) })} {template.other && t('smLines')}</p>}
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
                        <SceneWords label={t('scAnswerScene')} mark={mark(`scene${k}`)} rows={4} lang={language} scene={a.scene} faces={faces} onChange={(scene) => setAnswer(k, { scene })} />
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
            {!fromTemplate && <form onSubmit={(e) => { e.preventDefault(); ask('change'); }} className="flex flex-col gap-2 rounded-lg bg-gray-800 p-3">
              <Words label={t('scChange')} rows={2} max={300} value={change} onChange={setChange} placeholder={t('scChangeHint')} disabled={Boolean(busy)} />
              <p className="text-xs text-gray-300">{t('scChangePrivacy')}</p>
              <div className="flex flex-wrap items-center gap-2">
                <button type="submit" className={SECONDARY} disabled={Boolean(busy) || change.trim().length < 3 || !isWhole(script)}>{t(busy === 'change' ? 'scChanging' : 'scChangeAsk')}</button>
                {before && <button type="button" className={SECONDARY} disabled={Boolean(busy)} onClick={undo}>{t('scUndo')}</button>}
              </div>
            </form>}
            <People legend={t(template?.other ? 'smWhoTells' : 'scWho')} first={template?.character} chosen={who} onChoose={setWho} />
            {template?.other && <People legend={t('smWhoAnswers')} first={template.other} chosen={other} onChoose={setOther} />}
          </div>
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-gray-800 px-5 py-3">
            <p role="status" className="w-full text-sm text-gray-200 empty:hidden">{notice}</p>
            {error && <p role="alert" className="w-full text-sm text-amber-200">{error}</p>}
            <button type="button" className={SECONDARY} disabled={Boolean(busy)} onClick={again}>{t(fromTemplate ? 'smBack' : 'scBack')}</button>
            <button type="button" className={PRIMARY} disabled={Boolean(busy) || !isWhole(script)} onClick={create}>
              {busy === 'create' ? t('scCreating') : t('scCreate', { count: script.answers.length + 2 })}
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
