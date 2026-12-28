import '../../i18nScript';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Icon from '../ui/Icon';
import { getScene, saveScene } from '../../api/sceneApi';
import { recordSpeech } from '../../api/recordSpeech';
import { useSceneStore } from '../../store/useSceneStore';
import { withAudio } from '../../utils/interactionDraft';
import { cuesOf, placeOf, revoiced, sayings } from '../../utils/storyVoice';
import { TTS_VOICES } from '../../utils/ttsVoices';

const PRIMARY = 'min-h-11 rounded-lg bg-cyan-700 px-4 text-sm font-semibold text-white hover:bg-cyan-600 disabled:opacity-50';
const SECONDARY = 'min-h-11 rounded-lg border border-gray-600 px-4 text-sm text-gray-200 hover:bg-gray-800 disabled:opacity-50';

/**
 * One voice for this character in every scene of the story, and in the questions
 * of the scenes it tells. Says first how much will be recorded again.
 *
 * @param onBench  gives the recordings of the scene open in the editor to the
 *   editor, which saves it: written straight to the server, the next autosave
 *   would put the old ones back.
 */
export default function StoryVoiceDialog({ speaker, model, language, voice, onBench, onClose }) {
  const { t } = useTranslation();
  const ref = useRef(null);
  // [{ sceneId, scene (null for the one on the bench), content, place, say }], and what is left out.
  const [work, setWork] = useState(null);
  const [state, setState] = useState('counting');
  const [doneIds, setDoneIds] = useState([]);
  const isPublic = useSceneStore((s) => s.isStoryPublic);
  const name = TTS_VOICES.find((v) => v.id === voice)?.name || voice;

  useEffect(() => {
    const dialog = ref.current;
    if (dialog?.showModal && !dialog.open) dialog.showModal();
    return () => { if (dialog?.open) dialog.close?.(); };
  }, []);

  useEffect(() => {
    let live = true;
    const { storyScenes, currentSceneId, buildScenePayload } = useSceneStore.getState();
    const ids = [...new Set(storyScenes.map((s) => s.sceneId).filter(Boolean))];
    Promise.all(ids.map(async (sceneId) => {
      const scene = sceneId === currentSceneId ? null : await getScene(sceneId);
      const content = scene ? scene.content : buildScenePayload(sceneId).content;
      const place = placeOf(content, model, speaker);
      return { sceneId, scene, content, place, ...sayings(content, place, language) };
    })).then((all) => {
      if (!live) return;
      const scenes = all.filter((s) => s.place >= 0);
      const cues = cuesOf(storyScenes, scenes.filter((s) => s.place === 0).map((s) => s.sceneId), language);
      setWork({ scenes, cues, theirs: scenes.reduce((n, s) => n + s.theirs, 0) });
      setState('ready');
    }).catch(() => { if (live) setState('unread'); });
    return () => { live = false; };
  }, [model, speaker, language]);

  const run = async () => {
    setState('working');
    const said = new Map();
    const finished = [...doneIds];
    const finish = (id) => { finished.push(id); setDoneIds([...finished]); };
    try {
      // A scene at a time, whole or not at all: stopped half way, no scene is left
      // with two voices, and going on starts from the first one not done.
      for (const { sceneId, scene, content, place, say } of work.scenes) {
        if (finished.includes(sceneId)) continue;
        const made = await Promise.all(say.map(async (s) => ({ ...s, ...await recordSpeech(s.text, voice, said) })));
        if (scene) {
          await saveScene({
            sceneId, metadata: scene.metadata, baseUpdatedAt: scene.updatedAt,
            content: revoiced(content, { place, language, voice, made }),
          });
        } else onBench({ place, voice, language, made });
        finish(sceneId);
      }
      if (work.cues.length && !finished.includes('cues')) {
        const made = await Promise.all(work.cues.map(async (c) => ({ ...c, url: (await recordSpeech(c.text, voice, said)).audioUrl })));
        useSceneStore.getState().setStoryScenes((now) => withAudio(now, made));
        finish('cues');
      }
      setState('done');
    } catch (err) {
      const status = err?.response?.status;
      setState(status === 429 ? 'limit' : status === 409 ? 'elsewhere' : 'failed');
    }
  };

  const count = work ? work.scenes.reduce((n, s) => n + s.say.length, 0) + work.cues.length : 0;
  const steps = work ? work.scenes.length + (work.cues.length ? 1 : 0) : 0;
  const working = state === 'working';
  const stopped = ['limit', 'failed', 'elsewhere'].includes(state);
  return (
    <dialog
      ref={ref} aria-labelledby="story-voice-title"
      onCancel={(e) => { e.preventDefault(); if (!working) onClose(); }}
      className="m-auto w-[min(30rem,calc(100vw-1.5rem))] flex-col gap-3 rounded-2xl border border-gray-700 bg-gray-900 p-5 text-left text-gray-100 backdrop:bg-gray-950/80 open:flex"
    >
      <div className="flex items-start gap-3">
        <h2 id="story-voice-title" className="flex-1 text-lg font-bold text-white">{t('svTitle')}</h2>
        <button type="button" onClick={onClose} disabled={working} aria-label={t('close')} className="-mr-2 -mt-2 grid h-11 w-11 place-items-center rounded-md hover:bg-gray-800 disabled:opacity-50">
          <Icon name="close" className="h-5 w-5" />
        </button>
      </div>
      {state === 'counting' && <p className="text-sm text-gray-300">{t('svCounting')}</p>}
      {state === 'unread' && <p role="alert" className="text-sm text-amber-200">{t('svUnread')}</p>}
      {work && state !== 'done' && (
        <>
          <p className="text-sm">{t('svWhat', { voice: name, scenes: t('svScenes', { count: work.scenes.length }), language: language.toUpperCase() })}</p>
          <p className="text-sm text-gray-300">{t('svCount', { count })}{work.cues.length > 0 && ` ${t('svWithCues')}`}</p>
          {work.theirs > 0 && <p className="text-sm text-gray-300">{t('svTheirs', { count: work.theirs })}</p>}
          {isPublic && <p className="text-sm text-amber-200">{t('svPublic')}</p>}
          {count > 30 && !stopped && <p className="text-sm text-amber-200">{t('svMany')}</p>}
        </>
      )}
      <p role="status" className="text-sm empty:hidden">
        {working && t('svProgress', { done: doneIds.length, total: steps })}
        {state === 'done' && `${t('svDone')}${isPublic && work.cues.length ? ` ${t('svPublicCues')}` : ''}`}
      </p>
      {stopped && <p role="alert" className="text-sm text-amber-200">{t({ limit: 'svLimit', failed: 'svFailed', elsewhere: 'svElsewhere' }[state])} {t('svSoFar', { done: doneIds.length, total: steps })}</p>}
      <div className="mt-1 flex justify-end gap-2">
        {state === 'done' ? <button type="button" className={PRIMARY} onClick={onClose}>{t('close')}</button> : (
          <>
            <button type="button" className={SECONDARY} disabled={working} onClick={onClose}>{t('cancel')}</button>
            {work && state !== 'elsewhere' && <button type="button" className={PRIMARY} disabled={working || !count} onClick={run}>{t(working ? 'svWorking' : stopped ? 'svGoOn' : 'svRun')}</button>}
          </>
        )}
      </div>
    </dialog>
  );
}
