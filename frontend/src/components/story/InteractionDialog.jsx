import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Icon from '../ui/Icon';
import PictogramPicker from './PictogramPicker';
import { useSceneStore } from '../../store/useSceneStore';
import { RULES } from '../../utils/interactionRules';
import { END, meetingPoint, spillsOf, toNodes, unevenBranches, validate } from '../../utils/storyGraph';
import { LANGUAGES, YES_NO_PICTOGRAMS, blankOption, changeKind, forSave, sceneName, setWords } from '../../utils/interactionDraft';
import { getPictogramConfig, importArasaacPictogram } from '../../api/sceneApi';
import { baseLanguage } from '../../utils/narration';

const field = 'w-full rounded-md border border-gray-600 bg-gray-900 px-2 py-1.5 text-sm text-white placeholder-gray-400 focus:border-cyan-500 focus:outline-none pointer-coarse:min-h-11';
// Touch screens get 44 px targets (Apple's guideline; measured 22-38 px on
// tablets before), the desk keeps its denser layout.
const KINDS = ['none', 'tap', 'choice', 'yesno'];
const KIND_LABEL = { none: 'qKindNone', tap: 'qKindTap', choice: 'qKindChoice', yesno: 'qKindYesNo' };
const KIND_INFO = { none: 'qKindNoneInfo', tap: 'qKindTapInfo', choice: 'qKindChoiceInfo', yesno: 'qKindYesNoInfo' };

/**
 * The question at the end of one scene, and where each answer leads
 * (docs/historias-interativas.md, section 5). Changes stay here until "Done",
 * so closing it leaves the story as it was.
 */
export default function InteractionDialog({ index, onClose }) {
  const { t, i18n } = useTranslation();
  const ref = useRef(null);
  const { storyScenes, sceneTitlesById, updateStoryScene } = useSceneStore();
  const entry = storyScenes[index];
  const [draft, setDraft] = useState(() => entry?.interaction || { kind: 'none', next: '' });
  const own = baseLanguage(i18n.language);
  const [lang, setLang] = useState(LANGUAGES.includes(own) ? own : 'pt');
  // The option whose picture is being chosen, in a step of its own inside the
  // dialog: the search, the results and a licence no longer pile up in the list.
  const [picking, setPicking] = useState('');
  const [filling, setFilling] = useState(false);
  // Where the answers' scenes go next, while they would run into each other.
  // null until touched: a new question then has its ways meet, and one that
  // already existed stays as its author left it.
  const [meetAt, setMeetAt] = useState(null);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog?.showModal && !dialog.open) dialog.showModal();
    return () => { if (dialog?.open) dialog.close?.(); };
  }, []);
  if (!entry) return null;

  // Checked as it would be saved, with this question in place.
  const drafted = toNodes(storyScenes.map((s, i) => ({ ...s, order: i, interaction: i === index ? forSave(draft) : s.interaction })));
  const spills = ['choice', 'yesno'].includes(draft.kind) ? spillsOf(drafted, index) : [];
  const isNew = !['choice', 'yesno'].includes(entry.interaction?.kind);
  const meeting = meetAt ?? (isNew && spills.length ? meetingPoint(drafted, index) : '');
  const goesTo = (scene, i) => (meeting && spills.some((s) => s.at === i) ? { ...(scene.interaction || { kind: 'none' }), next: meeting } : scene.interaction);
  const nodes = drafted.map((n, i) => ({ ...n, interaction: goesTo(n, i) }));
  const problems = validate(nodes).filter((p) => p.nodeId === entry.nodeId);
  const kind = draft.kind || 'none';
  const choosing = kind === 'choice' || kind === 'yesno';
  const asks = kind !== 'none';
  const options = draft.options || [];

  const setOption = (k, change) => setDraft((d) => ({ ...d, options: d.options.map((o, i) => (i === k ? { ...o, ...change } : o)) }));
  const pickedAt = options.findIndex((o) => o.optionId === picking);
  const pickedOption = pickedAt >= 0 ? options[pickedAt] : null;

  // Yes or no comes with ARASAAC's tick and cross, so the author only says
  // where each answer leads. Only a card still without a picture gets one, and
  // only while the question is still yes or no when the copy arrives.
  const fillYesNo = async (next) => {
    const empty = next.options.map((o, i) => [o.optionId, YES_NO_PICTOGRAMS[i]]).filter(([id], i) => id && !next.options[i].pictogram?.url);
    if (!empty.length || !(await getPictogramConfig())?.arasaac) return;
    setFilling(true);
    await Promise.allSettled(empty.map(async ([optionId, ref]) => {
      const pictogram = await importArasaacPictogram(ref);
      setDraft((d) => (d.kind !== 'yesno' ? d : {
        ...d,
        options: d.options.map((o) => (o.optionId === optionId && !o.pictogram?.url ? { ...o, pictogram } : o)),
      }));
    }));
    setFilling(false);
  };
  const pickKind = (k) => {
    const next = changeKind(draft, k);
    setDraft(next);
    if (k === 'yesno') fillYesNo(next);
  };
  const done = () => {
    updateStoryScene(index, 'interaction', forSave(draft));
    if (meeting) spills.forEach(({ at }) => updateStoryScene(at, 'interaction', goesTo(storyScenes[at], at)));
    onClose();
  };

  const target = (value, onChange, label) => (
    <label className="flex flex-col gap-1 text-xs text-gray-400">
      {label}
      <select className={field} value={value || ''} onChange={(e) => onChange(e.target.value)}>
        <option value="">{t('qGoNextInList')}</option>
        <option value={END}>{t('qGoEnd')}</option>
        {storyScenes.map((s, i) => (
          <option key={s.nodeId || i} value={s.nodeId} disabled={!s.nodeId}>
            {sceneName(storyScenes, sceneTitlesById, i, t)}{i === index ? ` (${t('qThisScene')})` : ''}
          </option>
        ))}
      </select>
    </label>
  );

  // One size from the start: switching kinds used to grow and shrink the
  // dialog under the pointer. Only the middle scrolls; title and buttons stay.
  // "open:flex", not "flex": a plain display would show it before showModal.
  return (
    <dialog
      ref={ref}
      aria-labelledby="question-title"
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      className="m-auto h-[min(44rem,calc(100dvh-1.5rem))] w-[min(42rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl border border-gray-700 bg-gray-900 p-0 text-gray-100 backdrop:bg-gray-950/80 open:flex"
    >
      {/* A phone on its side is ~360-430 px tall: title and buttons took 150 of
          322 px there, so on short screens they shrink and the title shares its line. */}
      <div className="flex shrink-0 items-start gap-3 border-b border-gray-800 px-5 pb-3 pt-5 [@media(max-height:30rem)]:items-center [@media(max-height:30rem)]:py-1.5">
        <div className="min-w-0 flex-1 [@media(max-height:30rem)]:flex [@media(max-height:30rem)]:items-baseline [@media(max-height:30rem)]:gap-2">
          <h2 id="question-title" className="text-lg font-bold text-white [@media(max-height:30rem)]:shrink-0 [@media(max-height:30rem)]:text-base">{t('qTitle')}</h2>
          <p className="truncate text-sm text-gray-400">{sceneName(storyScenes, sceneTitlesById, index, t)}</p>
        </div>
        <button type="button" onClick={onClose} aria-label={t('close')} className="grid h-9 w-9 place-items-center rounded-md hover:bg-gray-800 pointer-coarse:h-11 pointer-coarse:w-11">
          <Icon name="close" className="h-5 w-5" />
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-5 py-4 [@media(max-height:30rem)]:py-3">
        {pickedOption ? (
          <section aria-labelledby="picture-title" className="flex flex-col gap-3">
            <div>
              <h3 id="picture-title" className="text-sm font-semibold text-white">{t('qPictureTitle', { number: pickedAt + 1 })}</h3>
              {pickedOption.label?.[lang]?.text && <p className="text-sm text-gray-400">“{pickedOption.label[lang].text}”</p>}
            </div>
            <PictogramPicker
              autoSearch value={pickedOption.pictogram} language={lang} suggestion={pickedOption.label?.[lang]?.text || ''}
              onChange={(pictogram) => setOption(pickedAt, { pictogram })}
              onPicked={() => setPicking('')}
            />
          </section>
        ) : (<>
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1 text-sm font-semibold">{t('qKind')}</legend>
          <div className="grid grid-cols-1 gap-1.5 min-[360px]:grid-cols-2">
            {KINDS.map((k) => (
              // The name stays the short title (aria-labelledby); the line
              // under it is the description, read after it.
              <label key={k} className="flex cursor-pointer items-start gap-2 rounded-md border border-gray-700 px-2.5 py-2 has-checked:border-cyan-500 has-checked:bg-cyan-950/40">
                <input
                  type="radio" name="question-kind" className="mt-0.5 shrink-0"
                  aria-labelledby={`kind-${k}`} aria-describedby={`kind-${k}-info`}
                  checked={kind === k} onChange={() => pickKind(k)}
                />
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span id={`kind-${k}`} className="text-sm font-medium text-white">{t(KIND_LABEL[k])}</span>
                  <span id={`kind-${k}-info`} className="text-xs leading-snug text-gray-400">
                    {t(KIND_INFO[k], { min: RULES.minOptions, max: RULES.maxOptions })}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        {asks && (
          <div className="flex flex-col gap-1.5">
            {/* Words per language: the player shows only the narration's own. */}
            <div className="flex flex-wrap items-center gap-1.5 text-xs" role="group" aria-label={t('qLanguage')}>
              <span className="text-gray-400">{t('qLanguage')}</span>
              {LANGUAGES.map((l) => (
                <button key={l} type="button" aria-pressed={lang === l} onClick={() => setLang(l)}
                  className="rounded-full border border-gray-600 px-2.5 py-0.5 uppercase aria-pressed:border-cyan-500 aria-pressed:bg-cyan-950/50 pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:px-3">
                  {l}
                </button>
              ))}
            </div>
            <label className="flex flex-col gap-1 text-xs text-gray-400">
              {t(kind === 'tap' ? 'qPromptTap' : 'qPrompt')}
              <textarea
                className={field} rows={2} maxLength={RULES.maxPrompt} lang={lang}
                value={draft.prompt?.[lang]?.text || ''}
                onChange={(e) => setDraft((d) => ({ ...d, prompt: setWords(d.prompt, lang, e.target.value) }))}
              />
            </label>
          </div>
        )}

        {!choosing && target(draft.next, (next) => setDraft((d) => ({ ...d, next })), t(kind === 'tap' ? 'qAfterTap' : 'qAfterScene'))}

        {choosing && (
          <ol className="flex flex-col gap-2">
            {/* One card per row, as the child will see it: picture, words, and where it leads. */}
            {options.map((option, k) => (
              <li key={option.optionId} className="flex gap-3 rounded-lg border border-gray-700 p-2.5">
                <button
                  type="button" onClick={() => setPicking(option.optionId)}
                  aria-label={t(option.pictogram?.url ? 'qPictureChange' : 'qPictureChoose', { number: k + 1 })}
                  className={`grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-md ${option.pictogram?.url ? 'bg-white p-1' : 'border border-dashed border-gray-500 text-gray-400 hover:border-cyan-500 hover:text-cyan-300'}`}
                >
                  {option.pictogram?.url
                    ? <img src={option.pictogram.url} alt="" className="h-full w-full object-contain" />
                    : <span className="flex flex-col items-center gap-1 text-xs"><Icon name="plus" className="h-5 w-5" />{t(filling && kind === 'yesno' ? 'pictogramWorking' : 'qPictureSlot')}</span>}
                </button>
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-gray-300">{t('choiceOption', { number: k + 1 })}</span>
                    {kind === 'choice' && options.length > RULES.minOptions && (
                      <button type="button" className="ml-auto text-xs text-gray-400 underline pointer-coarse:min-h-11 pointer-coarse:px-2"
                        onClick={() => setDraft((d) => ({ ...d, options: d.options.filter((_, i) => i !== k), defaultOption: d.defaultOption === option.optionId ? '' : d.defaultOption }))}>
                        {t('qRemoveOption')}
                      </button>
                    )}
                  </div>
                  <input
                    className={field} maxLength={RULES.maxLabel} lang={lang} placeholder={t('qOptionLabel')} aria-label={t('qOptionLabel')}
                    value={option.label?.[lang]?.text || ''}
                    onChange={(e) => setOption(k, { label: setWords(option.label, lang, e.target.value) })}
                  />
                  {target(option.next, (next) => setOption(k, { next }), t('qOptionGoes'))}
                </div>
              </li>
            ))}
          </ol>
        )}
        {kind === 'yesno' && (filling || options.some((o) => o.pictogram?.source === 'arasaac')) && <p className="text-xs text-gray-400">{t('qYesNoPicturesHint')}</p>}
        {kind === 'choice' && options.length < RULES.maxOptions && (
          <button type="button" onClick={() => setDraft((d) => ({ ...d, options: [...d.options, blankOption()] }))}
            className="self-start rounded-md border border-dashed border-gray-600 px-3 py-1.5 text-sm text-gray-200 hover:border-cyan-500 pointer-coarse:min-h-11">
            {t('qAddOption')}
          </button>
        )}

        {choosing && (
          <label className="flex flex-col gap-1 text-xs text-gray-400">
            {t('qDefault')}
            <select className={field} value={draft.defaultOption || ''} onChange={(e) => setDraft((d) => ({ ...d, defaultOption: e.target.value }))}>
              <option value="">{t('qDefaultNone')}</option>
              {options.map((o, k) => (
                <option key={o.optionId} value={o.optionId}>{o.label?.[lang]?.text || t('choiceOption', { number: k + 1 })}</option>
              ))}
            </select>
            <span>{t('qDefaultHint')}</span>
          </label>
        )}

        {spills.length > 0 && (
          <div className={`flex flex-col gap-2 rounded-lg border p-3 ${meeting ? 'border-gray-700' : 'border-amber-600'}`}>
            <p className={`text-sm ${meeting ? 'text-gray-200' : 'text-amber-200'}`}>
              {t(meeting ? 'qMeetSet' : 'qSpill', { from: sceneName(storyScenes, sceneTitlesById, spills[0].at, t), into: sceneName(storyScenes, sceneTitlesById, spills[0].into, t) })}
            </p>
            <label className="flex flex-col gap-1 text-xs text-gray-400">
              {t('qMeetAt')}
              <select className={field} value={meeting} onChange={(e) => setMeetAt(e.target.value)}>
                {storyScenes.map((s, i) => (i !== index && !spills.some((x) => x.at === i || x.into === i)
                  ? <option key={s.nodeId || i} value={s.nodeId}>{sceneName(storyScenes, sceneTitlesById, i, t)}</option> : null))}
                <option value={END}>{t('qGoEnd')}</option>
                <option value="">{t('qMeetNone')}</option>
              </select>
            </label>
          </div>
        )}
        {choosing && unevenBranches(nodes, index) && <p className="text-xs text-amber-300">{t('qUneven')}</p>}
        {choosing && <p className="text-xs text-gray-400">{t('qNoWrongAnswer')}</p>}
        {asks && <p className="flex gap-1.5 text-xs text-gray-400"><Icon name="info" className="mt-0.5 h-3.5 w-3.5 shrink-0" />{t('qRecorded')}</p>}

        {problems.length > 0 && (
          <ul className="flex flex-col gap-1 rounded-md border border-amber-700/60 bg-amber-950/30 p-2 text-xs text-amber-200" aria-live="polite">
            {problems.map((p) => <li key={p.code}>{t(`graph_${p.code}`)}</li>)}
          </ul>
        )}
        </>)}
      </div>

      <div className="flex shrink-0 justify-end gap-2 border-t border-gray-800 px-5 py-3 [@media(max-height:30rem)]:py-1.5">
        {pickedOption ? (
          <button type="button" onClick={() => setPicking('')} className="rounded-md bg-cyan-700 px-4 py-2 text-sm font-semibold text-white hover:bg-cyan-600 pointer-coarse:min-h-11">{t('qPictureBack')}</button>
        ) : (<>
          <button type="button" onClick={onClose} className="rounded-md border border-gray-600 px-4 py-2 text-sm pointer-coarse:min-h-11">{t('cancel')}</button>
          <button type="button" onClick={done} className="rounded-md bg-cyan-700 px-4 py-2 text-sm font-semibold text-white hover:bg-cyan-600 pointer-coarse:min-h-11">{t('qDone')}</button>
        </>)}
      </div>
    </dialog>
  );
}
