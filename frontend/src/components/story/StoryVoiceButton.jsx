import { lazy, Suspense, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSceneStore } from '../../store/useSceneStore';

const StoryVoiceDialog = lazy(() => import('./StoryVoiceDialog'));

/**
 * Under a character's voice: use it in the whole story. Only where there is a
 * story of more than one scene, and a character kept on the server to look for.
 */
export default function StoryVoiceButton({ speaker = 0, language, voice, onOpen, onBench, disabled = false }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const model = useSceneStore((s) => (speaker ? s.second?.modelUrl : s.avatarUrl)) || '';
  const inStory = useSceneStore((s) => Boolean(s.currentStoryId) && s.storyScenes.length > 1 && s.storyScenes.some((e) => e.sceneId === s.currentSceneId));
  if (!inStory || !/^https?:/i.test(model)) return null;
  return (
    <>
      <button type="button" disabled={disabled} onClick={() => { onOpen?.(); setOpen(true); }} data-story-voice={speaker}
        className="min-h-9 self-start text-left text-sm text-cyan-300 underline underline-offset-4 hover:text-cyan-200 disabled:opacity-50 pointer-coarse:min-h-11">
        {t('storyVoiceButton')}
      </button>
      {open && (
        <Suspense fallback={null}>
          <StoryVoiceDialog speaker={speaker} model={model} language={language} voice={voice} onBench={onBench} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  );
}
