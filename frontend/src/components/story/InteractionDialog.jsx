import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Icon from '../ui/Icon';
import PictogramPicker from './PictogramPicker';
import { useSceneStore } from '../../store/useSceneStore';
import { RULES } from '../../utils/interactionRules';
import { END, toNodes, unevenBranches, validate } from '../../utils/storyGraph';
import { LANGUAGES, blankOption, changeKind, forSave, sceneName, setWords } from '../../utils/interactionDraft';
import { baseLanguage } from '../../utils/narration';

const field = 'w-full rounded-md border border-gray-600 bg-gray-900 px-2 py-1.5 text-sm text-white placeholder-gray-400 focus:border-cyan-500 focus:outline-none';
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

  useEffect(() => {
    const dialog = ref.current;
    if (dialog?.showModal && !dialog.open) dialog.showModal();
    return () => { if (dialog?.open) dialog.close?.(); };
  }, []);
  if (!entry) return null;

  // Checked as it would be saved, with this question in place.
  const nodes = toNodes(storyScenes.map((s, i) => ({ ...s, order: i, interaction: i === index ? forSave(draft) : s.interaction })));
  const problems = validate(nodes).filter((p) => p.nodeId === entry.nodeId);
  const kind = draft.kind || 'none';
  const choosing = kind === 'choice' || kind === 'yesno';
  const asks = kind !== 'none';
  const options = draft.options || [];

  const setOption = (k, change) => setDraft((d) => ({ ...d, options: d.options.map((o, i) => (i === k ? { ...o, ...change } : o)) }));
  const done = () => {
    updateStoryScene(index, 'interaction', forSave(draft));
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
            {sceneName(storyScenes, sceneTitlesById, i)}{i === index ? ` (${t('qThisScene')})` : ''}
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
      <div className="flex shrink-0 items-start gap-3 border-b border-gray-800 px-5 pb-3 pt-5">
        <div className="min-w-0 flex-1">
          <h2 id="question-title" className="text-lg font-bold text-white">{t('qTitle')}</h2>
          <p className="truncate text-sm text-gray-400">{sceneName(storyScenes, sceneTitlesById, index)}</p>
        </div>
        <button type="button" onClick={onClose} aria-label={t('close')} className="grid h-9 w-9 place-items-center rounded-md hover:bg-gray-800">
          <Icon name="close" className="h-5 w-5" />
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-5 py-4">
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
                  checked={kind === k} onChange={() => setDraft((d) => changeKind(d, k))}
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
                  className="rounded-full border border-gray-600 px-2.5 py-0.5 uppercase aria-pressed:border-cyan-500 aria-pressed:bg-cyan-950/50">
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
          <ol className="flex flex-col gap-3">
            {options.map((option, k) => (
              <li key={option.optionId} className="flex flex-col gap-2 rounded-lg border border-gray-700 p-3">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold">{t('choiceOption', { number: k + 1 })}</span>
                  {kind === 'choice' && options.length > RULES.minOptions && (
                    <button type="button" className="ml-auto text-xs text-gray-400 underline"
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
                <PictogramPicker
                  value={option.pictogram} language={lang} suggestion={option.label?.[lang]?.text || ''}
                  onChange={(pictogram) => setOption(k, { pictogram })}
                />
                {target(option.next, (next) => setOption(k, { next }), t('qOptionGoes'))}
              </li>
            ))}
          </ol>
        )}
        {kind === 'choice' && options.length < RULES.maxOptions && (
          <button type="button" onClick={() => setDraft((d) => ({ ...d, options: [...d.options, blankOption()] }))}
            className="self-start rounded-md border border-dashed border-gray-600 px-3 py-1.5 text-sm text-gray-200 hover:border-cyan-500">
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

        {choosing && unevenBranches(nodes, index) && <p className="text-xs text-amber-300">{t('qUneven')}</p>}
        {choosing && <p className="text-xs text-gray-400">{t('qNoWrongAnswer')}</p>}
        {asks && <p className="flex gap-1.5 text-xs text-gray-400"><Icon name="info" className="mt-0.5 h-3.5 w-3.5 shrink-0" />{t('qRecorded')}</p>}

        {problems.length > 0 && (
          <ul className="flex flex-col gap-1 rounded-md border border-amber-700/60 bg-amber-950/30 p-2 text-xs text-amber-200" aria-live="polite">
            {problems.map((p) => <li key={p.code}>{t(`graph_${p.code}`)}</li>)}
          </ul>
        )}
      </div>

      <div className="flex shrink-0 justify-end gap-2 border-t border-gray-800 px-5 py-3">
        <button type="button" onClick={onClose} className="rounded-md border border-gray-600 px-4 py-2 text-sm">{t('cancel')}</button>
        <button type="button" onClick={done} className="rounded-md bg-cyan-700 px-4 py-2 text-sm font-semibold text-white hover:bg-cyan-600">{t('qDone')}</button>
      </div>
    </dialog>
  );
}
