import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Icon from '../ui/Icon';
import InteractionDialog from './InteractionDialog';
import { useSceneStore } from '../../store/useSceneStore';
import { END, exitsOf, levels, spillsOf, toNodes, validate } from '../../utils/storyGraph';
import { forSave, questionSummary, sceneName, withNodeIds } from '../../utils/interactionDraft';
import { baseLanguage } from '../../utils/narration';

const nodesOf = (entries) => toNodes(entries.map((s, i) => ({ ...s, order: i })));

/** What happens at the end of one scene, as a button that opens its question. */
export function QuestionButton({ index, className = '' }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const entry = useSceneStore((s) => s.storyScenes[index]);
  const summary = questionSummary(entry?.interaction);
  const openIt = () => {
    // Links point at node ids: every scene needs one before a link is made.
    const { storyScenes, setStoryScenes } = useSceneStore.getState();
    const named = withNodeIds(storyScenes);
    if (named !== storyScenes) setStoryScenes(named);
    setOpen(true);
  };
  return (
    <>
      <button type="button" onClick={openIt} data-question-button
        className={`flex min-h-8 items-center gap-1.5 rounded-md border border-gray-600 px-2 py-1 text-left text-xs text-gray-200 hover:border-cyan-500 ${className}`}>
        <Icon name="speech" className="h-3.5 w-3.5 shrink-0" />
        <span className="min-w-0 truncate">{t(summary.key, { count: summary.count })}</span>
      </button>
      {open && <InteractionDialog index={index} onClose={() => setOpen(false)} />}
    </>
  );
}

/** The story as a map: who leads where, and what keeps it from being published. */
export function StoryMapButton({ className = '' }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const storyScenes = useSceneStore((s) => s.storyScenes);
  const nodes = nodesOf(storyScenes);
  const problems = validate(nodes);
  const branching = storyScenes.some((s) => forSave(s.interaction));
  if (!branching && !problems.length) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} data-story-map-button
        className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs ${problems.length ? 'border-amber-600 text-amber-200' : 'border-gray-600 text-gray-200'} hover:border-cyan-500 ${className}`}>
        <Icon name="grid" className="h-3.5 w-3.5" />
        {problems.length ? t('mapButtonProblems', { count: problems.length }) : t('mapButton')}
      </button>
      {open && <StoryMap onClose={() => setOpen(false)} />}
    </>
  );
}

function StoryMap({ onClose }) {
  const { t, i18n } = useTranslation();
  const ref = useRef(null);
  const { storyScenes, sceneTitlesById } = useSceneStore();
  const lang = baseLanguage(i18n.language);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog?.showModal && !dialog.open) dialog.showModal();
    return () => { if (dialog?.open) dialog.close?.(); };
  }, []);

  const nodes = nodesOf(storyScenes);
  const problems = validate(nodes);
  const depth = levels(nodes);
  const spills = nodes.flatMap((_, i) => spillsOf(nodes, i));
  const columns = [];
  depth.forEach((d, i) => {
    const at = d < 0 ? 'away' : d;
    (columns.find((c) => c.at === at) || columns[columns.push({ at, items: [] }) - 1]).items.push(i);
  });
  columns.sort((a, b) => (a.at === 'away') - (b.at === 'away') || a.at - b.at);
  const name = (i) => sceneName(storyScenes, sceneTitlesById, i, t);
  const where = (target) => (target === END ? t('qGoEnd') : name(target));

  return (
    <dialog
      ref={ref}
      aria-labelledby="story-map-title"
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      className="m-auto w-[min(64rem,calc(100vw-1.5rem))] max-h-[calc(100dvh-1.5rem)] overflow-y-auto rounded-2xl border border-gray-700 bg-gray-900 p-0 text-gray-100 backdrop:bg-gray-950/80"
    >
      <div className="flex flex-col gap-4 p-5">
        <div className="flex items-center gap-3">
          <h2 id="story-map-title" className="flex-1 text-lg font-bold text-white">{t('mapTitle')}</h2>
          <button type="button" onClick={onClose} aria-label={t('close')} className="grid h-9 w-9 place-items-center rounded-md hover:bg-gray-800">
            <Icon name="close" className="h-5 w-5" />
          </button>
        </div>
        <p className="text-sm text-gray-400">{t('mapHint')}</p>
        <div className="flex gap-3 overflow-x-auto pb-2">
          {columns.map((column) => (
            <section key={column.at} className="flex w-56 shrink-0 flex-col gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-400">
                {column.at === 'away' ? t('mapUnreached') : t('mapStep', { count: column.at + 1 })}
              </h3>
              {column.items.map((i) => {
                const node = nodes[i];
                const options = node.interaction?.options || [];
                const exits = exitsOf(nodes, i);
                const mine = problems.filter((p) => p.nodeId === node.nodeId);
                return (
                  <article key={node.nodeId} className={`rounded-lg border p-2.5 text-xs ${mine.length ? 'border-amber-600' : 'border-gray-700'} bg-gray-800`}>
                    <p className="truncate text-sm font-medium text-white">{name(i)}</p>
                    <p className="mb-1 text-gray-400">{t(questionSummary(node.interaction).key, { count: options.length })}</p>
                    <ul className="flex flex-col gap-0.5">
                      {options.length
                        ? options.map((o, k) => (
                          <li key={o.optionId} className="truncate">
                            {o.label?.[lang]?.text || Object.values(o.label || {}).find((w) => w?.text)?.text || t('choiceOption', { number: k + 1 })} → {where(exits[k])}
                          </li>
                        ))
                        : <li className="truncate">→ {where(exits[0])}</li>}
                    </ul>
                    {spills.filter((s) => s.at === i).slice(0, 1).map((s) => <p key="spill" className="mt-1 text-amber-200">{t('mapSpill', { into: name(s.into) })}</p>)}
                    {mine.map((p) => <p key={p.code} className="mt-1 text-amber-200">{t(`graph_${p.code}`)}</p>)}
                  </article>
                );
              })}
            </section>
          ))}
        </div>
        {problems.some((p) => !p.nodeId) && <p className="text-sm text-amber-200">{t('graph_too_many_nodes')}</p>}
        <p className="text-sm">{problems.length ? t('mapProblems', { count: problems.length }) : t(spills.length ? 'mapSpills' : 'mapAllGood')}</p>
      </div>
    </dialog>
  );
}
