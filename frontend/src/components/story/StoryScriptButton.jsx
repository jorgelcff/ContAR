import { lazy, Suspense, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Icon from '../ui/Icon';
import { getAppConfig } from '../../api/sceneApi';
import { useToast } from '../../context/ToastContext';
import { useSceneStore } from '../../store/useSceneStore';

const BUTTON = 'flex min-h-11 items-center justify-center gap-2 rounded-lg border border-cyan-600 px-4 text-sm font-semibold text-cyan-200 hover:bg-cyan-950/40';
const StoryScriptDialog = lazy(() => import('./StoryScriptDialog'));

/**
 * The two ways to begin with something written: a template, always, and a script
 * by the AI, only where the server has it on. Only for a story with no scenes
 * yet, so neither ever lands on someone's work.
 */
export default function StoryScriptButton({ className = '' }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { addToast } = useToast();
  const [offered, setOffered] = useState(false);
  const [open, setOpen] = useState('');
  const storyId = useSceneStore((s) => s.currentStoryId);
  const empty = useSceneStore((s) => s.storyScenes.length === 0);
  useEffect(() => {
    let live = true;
    getAppConfig().then((c) => { if (live) setOffered(Boolean(c.storyScript)); });
    return () => { live = false; };
  }, []);
  if (!storyId || !empty) return null;

  const created = ({ entries, titles, message }) => {
    const store = useSceneStore.getState();
    store.setSceneTitlesById(titles);
    store.setStoryScenes(entries);
    setOpen('');
    addToast(message, 'success', 7000);
    navigate(`/editor?${new URLSearchParams({ storyId, sceneId: entries[0].sceneId })}`);
  };
  return (
    <>
      <button type="button" onClick={() => setOpen('templates')} data-template-button className={`${BUTTON} ${className}`}>
        <Icon name="copy" className="h-4 w-4" /> {t('templateButton')}
      </button>
      {offered && (
        <button type="button" onClick={() => setOpen('ai')} data-script-button className={`${BUTTON} ${className}`}>
          <Icon name="sparkles" className="h-4 w-4" /> {t('scriptButton')}
        </button>
      )}
      {open && <Suspense fallback={null}><StoryScriptDialog from={open} onClose={() => setOpen('')} onCreated={created} /></Suspense>}
    </>
  );
}
