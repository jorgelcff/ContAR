import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Icon from './Icon';
import AvatarCreatorModal from './AvatarCreatorModal';
import { useSceneStore } from '../../store/useSceneStore';
import { useToast } from '../../context/ToastContext';
import { generateTTS, keepCharacter, uploadAudio, uploadModel } from '../../api/sceneApi';
import { useDialogueEnabled } from '../../hooks/useAppConfig';
import { defaultVoiceFor, secondVoiceFor, voicesForLanguage } from '../../utils/ttsVoices';
import { canonicalModelUrl } from '../../utils/modelUrl';
import { fileTitle, MAX_MODEL_MB, MAX_PICKED_MB, optimizeModel } from '../../utils/optimizeModel';
import { MAX_LINES, missingLineAudio, withLineAudio } from '../../utils/dialogueDraft';

// The poses that read as part of a conversation; the full list stays with the
// first character, in the Avatar tab.
const SECOND_POSES = [
  ['idle', 'poseIdle'], ['speaker', 'poseSpeaker'], ['speaker_calm', 'poseSpeakerCalm'],
  ['speaker_excited', 'poseSpeakerExcited'], ['agree', 'poseAgree'], ['disagree', 'poseDisagree'],
  ['wave', 'poseWave'], ['think', 'poseThink'], ['point', 'posePoint'], ['shrug', 'poseShrug'],
  ['hands_on_hips', 'poseHandsOnHips'], ['arms_crossed', 'poseArmsCrossed'], ['sad', 'poseSad'],
  ['celebrate', 'poseCelebrate'], ['present', 'posePresent'], ['bow', 'poseBow'],
];

const FIELD = 'w-full rounded-lg border border-gray-600 bg-gray-900 px-3 py-2.5 text-sm text-white placeholder-gray-400 focus:border-cyan-500 focus:outline-none';
const SECONDARY = 'flex min-h-10 items-center justify-center gap-2 rounded-lg border border-gray-600 px-3 text-sm font-medium text-gray-200 transition-colors hover:bg-gray-700 disabled:opacity-50';
const HEADING = 'text-sm font-semibold text-gray-200';
const ICON_BUTTON = 'flex h-9 w-9 items-center justify-center rounded-lg text-gray-300 hover:bg-gray-700 disabled:opacity-30 pointer-coarse:h-11 pointer-coarse:w-11';
const chip = (selected) => `rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
  selected ? 'bg-gray-200 text-gray-900' : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
}`;

/**
 * The Fala tab's second character and its lines in turns
 * (docs/historias-interativas.md, section 5). Acts on the language the tab is
 * pointed at, like the narration above it.
 */
export default function DialoguePanel({ language }) {
  const { t } = useTranslation();
  const { addToast } = useToast();
  const enabled = useDialogueEnabled();
  const {
    avatarUrl, second, setSecond, setSecondTransform, clearDialogue,
    dialogueLines: lines, addLine, editLine, setLineSpeaker, moveLine, removeLine, setDialogueLines,
    voices, setVoice,
  } = useSceneStore();
  const [uploading, setUploading] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [making, setMaking] = useState(false);
  const fileRef = useRef(null);
  const blobRef = useRef('');
  const LANG = language.toUpperCase();
  const who = (speaker) => (speaker === 1 ? t('dlgSecondShort') : t('dlgFirst'));
  const voiceList = voicesForLanguage(language);
  // Each character's voice here, chosen or the one it starts with.
  const firstVoice = voices?.[0]?.[language] || defaultVoiceFor(language);
  const voiceOf = [firstVoice, voices?.[1]?.[language] || secondVoiceFor(language, firstVoice)];
  const missing = missingLineAudio(lines, language, [{ [language]: voiceOf[0] }, { [language]: voiceOf[1] }], firstVoice);
  const sameModel = /^https?:\/\//i.test(avatarUrl || '') ? avatarUrl : '';
  const defaultModel = `${window.location.origin}/default_model.glb`;

  const pickModel = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const tooLarge = (bytes) => addToast(t('lpModelTooLarge', { size: (bytes / 1024 / 1024).toFixed(1), max: MAX_MODEL_MB }), 'error', 8000);
    if (file.size > MAX_PICKED_MB * 1024 * 1024) { tooLarge(file.size); return; }
    if (blobRef.current) URL.revokeObjectURL(blobRef.current);
    const blobUrl = URL.createObjectURL(file);
    blobRef.current = blobUrl;
    setSecond({ modelUrl: blobUrl });
    setUploading(true);
    try {
      // Compressed and kept like the first character's (LeftPanel's adoptFile).
      const smaller = await optimizeModel(file);
      if (smaller.size > MAX_MODEL_MB * 1024 * 1024) { tooLarge(smaller.size); return; }
      const url = await uploadModel(smaller);
      keepCharacter({ url, name: fileTitle(file), source: 'upload' }).catch(() => {});
      // Another character chosen meanwhile, or none: that choice stands.
      if (useSceneStore.getState().second?.modelUrl === blobUrl) setSecond({ modelUrl: url });
      URL.revokeObjectURL(blobUrl);
      if (blobRef.current === blobUrl) blobRef.current = '';
    } catch {
      addToast(t('lpModelUploadFailed'), 'warning', 6000);
    } finally {
      setUploading(false);
    }
  };

  // Recordings for the lines that have words and none, in this language, each
  // in its speaker's voice. What fails stays without audio and is shown for
  // its reading time in the player.
  const makeAudio = async () => {
    setMaking(true);
    try {
      const made = await Promise.all(missing.map(async (m) => {
        try {
          const { audioBase64 } = await generateTTS(m.text, m.voice);
          const bytes = Uint8Array.from(atob(audioBase64), (c) => c.charCodeAt(0));
          return { ...m, url: await uploadAudio(new Blob([bytes], { type: 'audio/mpeg' })) };
        } catch {
          return m;
        }
      }));
      setDialogueLines((now) => withLineAudio(now, made));
      const failed = made.filter((m) => !m.url).length;
      if (failed) addToast(t('dlgAudioFailed', { count: failed }), 'warning', 8000);
    } finally {
      setMaking(false);
    }
  };

  const listen = (url) => { new Audio(url).play().catch(() => {}); };

  return (
    <section data-testid="dialogue-panel" className="flex flex-col gap-4 border-t border-gray-700 pt-4">
      <div className="flex flex-col gap-1">
        <p className={HEADING}>{t('dlgHeading')}</p>
        <p className="text-xs text-gray-400">{t('dlgIntro')}</p>
        {!enabled && <p role="note" className="rounded-lg bg-amber-900/40 px-3 py-2 text-xs text-amber-200">{t('dlgOff')}</p>}
      </div>

      {!second ? (
        <button onClick={() => setSecond({ modelUrl: sameModel || defaultModel })} className={SECONDARY}>
          <Icon name="avatar" className="h-4 w-4" />
          {t('dlgAddSecond')}
        </button>
      ) : (
        <div className="flex flex-col gap-3 rounded-lg border border-gray-700 p-3">
          <p className={HEADING}>{t('dlgSecond')}</p>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => setSecond({ modelUrl: sameModel })} disabled={!sameModel} className={SECONDARY}>{t('dlgSameModel')}</button>
            <button onClick={() => setSecond({ modelUrl: defaultModel })} className={SECONDARY}>{t('dlgDefaultModel')}</button>
          </div>
          <button onClick={() => setChoosing(true)} className={SECONDARY}>
            <Icon name="avatar" className="h-4 w-4" />
            {t('mcTitle')}
          </button>
          {choosing && (
            <AvatarCreatorModal
              creator="mine"
              onExport={(url) => setSecond({ modelUrl: canonicalModelUrl(url) })}
              onClose={() => setChoosing(false)}
            />
          )}
          <button onClick={() => fileRef.current?.click()} disabled={uploading} className={SECONDARY}>
            <Icon name="upload" className="h-4 w-4" />
            {uploading ? t('uploading') : t('dlgUploadModel')}
          </button>
          <input ref={fileRef} type="file" accept=".glb,.vrm,model/gltf-binary,model/vrm" onChange={pickModel} className="hidden" />
          {uploading && <p className="text-xs text-gray-400">{t('dlgUploading')}</p>}
          <label className="flex flex-col gap-1 text-xs text-gray-300">
            {t('dlgModelUrl')}
            <input
              value={second.modelUrl.startsWith('blob:') ? '' : second.modelUrl}
              onChange={(e) => setSecond({ modelUrl: canonicalModelUrl(e.target.value) })}
              className={FIELD}
              inputMode="url"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-gray-300">
            {t('dlgPose')}
            <select value={second.posePreset} onChange={(e) => setSecond({ posePreset: e.target.value })} className={FIELD}>
              {SECOND_POSES.map(([value, key]) => <option key={value} value={value}>{t(key)}</option>)}
            </select>
          </label>
          {[
            ['positionX', 'dlgSide', -2, 2, 0.05],
            ['positionZ', 'dlgDepth', -2, 2, 0.05],
            ['rotationY', 'dlgTurn', -90, 90, 5],
            ['scale', 'dlgSize', 0.5, 1.5, 0.05],
          ].map(([key, label, min, max, step]) => (
            <label key={key} className="flex items-center gap-2 text-xs text-gray-300">
              <span className="w-28 shrink-0">{t(label)}</span>
              <input
                type="range" min={min} max={max} step={step}
                value={second.transform?.[key] ?? 0}
                onChange={(e) => setSecondTransform(key, Number(e.target.value))}
                className="flex-1 accent-cyan-400"
              />
            </label>
          ))}
          <button
            onClick={() => { if (window.confirm(t('dlgRemoveConfirm'))) clearDialogue(); }}
            className={`${SECONDARY} text-red-300`}
          >
            {t('dlgRemove')}
          </button>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <p className={HEADING}>{t('dlgVoices', { lang: LANG })}</p>
        {[0, ...(second ? [1] : [])].map((speaker) => (
          <label key={speaker} className="flex items-center gap-2 text-xs text-gray-300">
            <span className="w-28 shrink-0">{who(speaker)}</span>
            <select
              value={voiceOf[speaker]}
              onChange={(e) => setVoice(speaker, language, e.target.value)}
              className={FIELD}
            >
              {voiceList.map((v) => <option key={v.id} value={v.id}>{v.name} ({v.locale})</option>)}
            </select>
          </label>
        ))}
      </div>

      <div className="flex flex-col gap-2">
        <p className={HEADING}>{t('dlgLines', { lang: LANG })}</p>
        {!lines.length && <p className="text-xs text-gray-400">{t('dlgNoLines')}</p>}
        <ol className="flex flex-col gap-3">
          {lines.map((l, i) => {
            const words = l.line[language] || { text: '', audioUrl: '' };
            const speaker = second ? l.speaker : 0;
            return (
              <li key={l.id} data-testid="dialogue-line" className="flex flex-col gap-2 rounded-lg border border-gray-700 p-2.5">
                <div className="flex items-center gap-1">
                  <span className="mr-auto text-xs font-semibold text-gray-300">{t('dlgLineN', { n: i + 1 })}</span>
                  <button onClick={() => moveLine(l.id, -1)} disabled={i === 0} aria-label={t('dlgMoveUp')} className={ICON_BUTTON}>
                    <Icon name="chevron-right" className="h-4 w-4 -rotate-90" />
                  </button>
                  <button onClick={() => moveLine(l.id, 1)} disabled={i === lines.length - 1} aria-label={t('dlgMoveDown')} className={ICON_BUTTON}>
                    <Icon name="chevron-right" className="h-4 w-4 rotate-90" />
                  </button>
                  <button onClick={() => removeLine(l.id)} aria-label={t('dlgDelete')} className={ICON_BUTTON}>
                    <Icon name="trash" className="h-4 w-4" />
                  </button>
                </div>
                {second && (
                  <div role="group" aria-label={t('dlgWho')} className="flex gap-1">
                    {[0, 1].map((s) => (
                      <button key={s} onClick={() => setLineSpeaker(l.id, s)} aria-pressed={speaker === s} className={chip(speaker === s)}>
                        {who(s)}
                      </button>
                    ))}
                  </div>
                )}
                <textarea
                  rows={2}
                  value={words.text}
                  onChange={(e) => editLine(l.id, language, { text: e.target.value })}
                  placeholder={t('dlgLinePlaceholder', { who: who(speaker).toLowerCase() })}
                  aria-label={`${t('dlgLineN', { n: i + 1 })}: ${who(speaker)}`}
                  className={`${FIELD} resize-none`}
                />
                <div className="flex items-center gap-2 text-xs">
                  {words.audioUrl ? (
                    <>
                      <span className="flex items-center gap-1 text-emerald-300"><Icon name="check" className="h-3.5 w-3.5" />{t('dlgHasAudio')}</span>
                      <button onClick={() => listen(words.audioUrl)} className="ml-auto rounded-md px-2 py-1 text-cyan-300 hover:bg-gray-700">{t('dlgListen')}</button>
                    </>
                  ) : words.text.trim() ? (
                    <span className="text-gray-400">{t('dlgNoAudio')}</span>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
        <div className={`grid gap-2 ${second ? 'grid-cols-2' : 'grid-cols-1'}`}>
          <button onClick={() => addLine(0)} disabled={lines.length >= MAX_LINES} className={SECONDARY}>+ {t('dlgAddLineFirst')}</button>
          {second && (
            <button onClick={() => addLine(1)} disabled={lines.length >= MAX_LINES} className={SECONDARY}>+ {t('dlgAddLineSecond')}</button>
          )}
        </div>
        {lines.length >= MAX_LINES && <p className="text-xs text-gray-400">{t('dlgMax')}</p>}
        {missing.length > 0 && (
          <button onClick={makeAudio} disabled={making} className={SECONDARY}>
            <Icon name="volume" className="h-4 w-4" />
            {making ? t('dlgMakingAudio') : t('dlgMakeAudio', { count: missing.length })}
          </button>
        )}
      </div>
    </section>
  );
}
