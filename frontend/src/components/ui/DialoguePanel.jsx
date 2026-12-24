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
import { placementPreset, PLACEMENTS, presetFor } from '../../utils/dialoguePlacement';

// The poses that read as part of a conversation; the full list stays with the
// first character, in the Avatar tab.
const SECOND_POSES = [
  ['idle', 'poseIdle'], ['speaker', 'poseSpeaker'], ['speaker_calm', 'poseSpeakerCalm'],
  ['speaker_excited', 'poseSpeakerExcited'], ['agree', 'poseAgree'], ['disagree', 'poseDisagree'],
  ['wave', 'poseWave'], ['think', 'poseThink'], ['point', 'posePoint'], ['shrug', 'poseShrug'],
  ['hands_on_hips', 'poseHandsOnHips'], ['arms_crossed', 'poseArmsCrossed'], ['sad', 'poseSad'],
  ['celebrate', 'poseCelebrate'], ['present', 'posePresent'], ['bow', 'poseBow'],
];

// One colour per character, the same on its card, its lines and the buttons
// that give it a line: who says what reads at a glance.
const TONE = [
  // sky, not cyan: the theme turns cyan into the brand's urucum, too close to amber.
  // The chosen chip's colours are fixed: the light theme turns gray-900 white
  // and amber-300 dark, which left dark ink on dark amber.
  { dot: 'bg-sky-400', bar: 'border-l-sky-400', on: 'bg-[#7dd3fc] text-[#111827]' },
  { dot: 'bg-amber-400', bar: 'border-l-amber-400', on: 'bg-[#fcd34d] text-[#111827]' },
];

const FIELD = 'w-full rounded-lg border border-gray-600 bg-gray-900 px-3 py-2.5 text-sm text-white placeholder-gray-400 focus:border-cyan-500 focus:outline-none';
const SECONDARY = 'flex min-h-10 items-center justify-center gap-2 rounded-lg border border-gray-600 px-3 text-sm font-medium text-gray-200 transition-colors hover:bg-gray-700 disabled:opacity-50 pointer-coarse:min-h-11';
const PRIMARY = 'flex min-h-11 items-center justify-center gap-2 rounded-lg bg-cyan-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-cyan-600 disabled:opacity-50';
const HEADING = 'text-sm font-semibold text-gray-200';
const ICON_BUTTON = 'flex h-9 w-9 items-center justify-center rounded-lg text-gray-300 hover:bg-gray-700 disabled:opacity-30 pointer-coarse:h-11 pointer-coarse:w-11';
const LINK = 'rounded-md px-2 py-1 text-sm font-medium text-cyan-300 hover:bg-gray-700 pointer-coarse:min-h-11';

/** Closed until asked for, like the editor's other "more" sections. */
function Disclosure({ label, children, defaultOpen = false }) {
  return (
    <details open={defaultOpen} className="group">
      <summary className="flex min-h-10 cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-gray-300 hover:text-gray-100 [&::-webkit-details-marker]:hidden">
        <Icon name="chevron-right" className="h-4 w-4 transition-transform group-open:rotate-90" />
        {label}
      </summary>
      <div className="flex flex-col gap-3 pt-2">{children}</div>
    </details>
  );
}

/**
 * The Fala tab in dialogue mode (docs/historias-interativas.md, section 5):
 * who is on stage, each one's voice, and the lines in turns. Acts on the
 * language the tab is pointed at, like the narration.
 */
export default function DialoguePanel({ language }) {
  const { t } = useTranslation();
  const { addToast } = useToast();
  const enabled = useDialogueEnabled();
  const {
    avatarUrl, transform, setTransform,
    second, setSecond, setSecondTransform, clearDialogue,
    dialogueLines: lines, addLine, editLine, setLineSpeaker, moveLine, removeLine, setDialogueLines,
    voices, setVoice,
  } = useSceneStore();
  const [choosing, setChoosing] = useState(false);
  const [pickingMine, setPickingMine] = useState(false);
  const [address, setAddress] = useState('');
  const [uploading, setUploading] = useState(false);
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
  const placement = second ? presetFor(transform, second.transform) : null;

  const source = (url) => {
    if (!url) return '';
    if (url === avatarUrl) return t('dlgSameAsFirst');
    if (url.endsWith('/default_model.glb')) return t('dlgDefaultModel');
    if (url.startsWith('blob:') || /cloudinary|\/uploads\//.test(url)) return t('dlgSourceUploaded');
    return t('dlgSourceAddress');
  };

  // Chosen once, the second stands to the first one's right.
  const choose = (modelUrl) => {
    const isNew = !second;
    setSecond({ modelUrl });
    if (isNew) {
      const { first, second: place } = placementPreset('right', transform);
      Object.entries(place).forEach(([k, v]) => useSceneStore.getState().setSecondTransform(k, v));
      Object.entries(first).forEach(([k, v]) => setTransform(k, v));
    }
    setChoosing(false);
  };

  const place = (name) => {
    const { first, second: at } = placementPreset(name, transform, second?.transform);
    Object.entries(at).forEach(([k, v]) => setSecondTransform(k, v));
    Object.entries(first).forEach(([k, v]) => setTransform(k, v));
  };

  const pickModel = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const tooLarge = (bytes) => addToast(t('lpModelTooLarge', { size: (bytes / 1024 / 1024).toFixed(1), max: MAX_MODEL_MB }), 'error', 8000);
    if (file.size > MAX_PICKED_MB * 1024 * 1024) { tooLarge(file.size); return; }
    if (blobRef.current) URL.revokeObjectURL(blobRef.current);
    const blobUrl = URL.createObjectURL(file);
    blobRef.current = blobUrl;
    choose(blobUrl);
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

  const voicePicker = (speaker) => (
    <label className="flex items-center gap-2 text-xs text-gray-300">
      <span className="w-10 shrink-0">{t('dlgVoice')}</span>
      <select value={voiceOf[speaker]} onChange={(e) => setVoice(speaker, language, e.target.value)} className={`${FIELD} py-2`}>
        {voiceList.map((v) => <option key={v.id} value={v.id}>{v.name} ({v.locale})</option>)}
      </select>
    </label>
  );

  const chooser = (
    <div className="flex flex-col gap-2" data-testid="second-chooser">
      <p className={HEADING}>{t('dlgWhoIsSecond')}</p>
      {[
        { key: 'same', label: t('dlgSameAsFirst'), hint: t('dlgSameAsFirstHint'), icon: 'avatar', go: () => choose(sameModel), off: !sameModel },
        { key: 'default', label: t('dlgDefaultModel'), hint: t('dlgDefaultHint'), icon: 'avatar', go: () => choose(defaultModel) },
        { key: 'mine', label: t('mcTitle'), hint: t('dlgMineHint'), icon: 'avatar', go: () => setPickingMine(true) },
        { key: 'upload', label: t('dlgUploadModel'), hint: t('dlgUploadHint'), icon: 'upload', go: () => fileRef.current?.click() },
      ].filter((o) => !o.off).map((o) => (
        <button key={o.key} onClick={o.go} className="flex min-h-14 items-center gap-3 rounded-lg border border-gray-600 px-3 py-2 text-left hover:bg-gray-700">
          <Icon name={o.icon} className="h-5 w-5 shrink-0 text-gray-300" />
          <span className="flex flex-col">
            <span className="text-sm font-semibold text-gray-100">{o.label}</span>
            <span className="text-xs text-gray-400">{o.hint}</span>
          </span>
        </button>
      ))}
      <Disclosure label={t('dlgFromAddress')}>
        <div className="flex gap-2">
          <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="https://…/modelo.glb" inputMode="url" aria-label={t('dlgModelUrl')} className={FIELD} />
          <button onClick={() => choose(canonicalModelUrl(address))} disabled={!/^https?:\/\/\S+$/i.test(address.trim())} className={SECONDARY}>{t('dlgUse')}</button>
        </div>
      </Disclosure>
      {second && <button onClick={() => setChoosing(false)} className={`${LINK} self-start`}>{t('cancel')}</button>}
    </div>
  );

  return (
    <section data-testid="dialogue-panel" className="flex flex-col gap-5">
      {!enabled && <p role="note" className="rounded-lg bg-amber-900/40 px-3 py-2 text-xs text-amber-100">{t('dlgOff')}</p>}
      <input ref={fileRef} type="file" accept=".glb,.vrm,model/gltf-binary,model/vrm" onChange={pickModel} className="hidden" />
      {pickingMine && (
        <AvatarCreatorModal
          creator="mine"
          onExport={(url) => { setPickingMine(false); choose(canonicalModelUrl(url)); }}
          onClose={() => setPickingMine(false)}
        />
      )}

      {/* ── Who is on stage ── */}
      <div className="flex flex-col gap-2">
        <p className={HEADING}>{t('dlgCharacters')}</p>

        <div className="flex flex-col gap-2 rounded-lg border border-gray-700 p-3" data-testid="character-1">
          <div className="flex items-center gap-2">
            <span aria-hidden className={`h-3 w-3 rounded-full ${TONE[0].dot}`} />
            <span className="text-sm font-semibold text-gray-100">{t('dlgFirst')}</span>
          </div>
          <p className={`text-xs ${avatarUrl ? 'text-gray-400' : 'text-amber-200'}`}>{avatarUrl ? t('dlgFromAvatarTab') : t('dlgNoFirst')}</p>
          {voicePicker(0)}
        </div>

        {second && !choosing ? (
          <div className="flex flex-col gap-2 rounded-lg border border-gray-700 p-3" data-testid="character-2" data-model-url={second.modelUrl}>
            <div className="flex items-center gap-2">
              <span aria-hidden className={`h-3 w-3 rounded-full ${TONE[1].dot}`} />
              <span className="text-sm font-semibold text-gray-100">{t('dlgSecondShort')}</span>
              <button onClick={() => setChoosing(true)} className={`${LINK} ml-auto`}>{t('dlgChange')}</button>
            </div>
            <p className="-mt-1 truncate text-xs text-gray-400">{uploading ? t('uploading') : source(second.modelUrl)}</p>
            {uploading && <p className="text-xs text-gray-400">{t('dlgUploading')}</p>}
            {voicePicker(1)}
            <Disclosure label={t('dlgAdjust')}>
              <label className="flex flex-col gap-1 text-xs text-gray-300">
                {t('dlgPose')}
                <select value={second.posePreset} onChange={(e) => setSecond({ posePreset: e.target.value })} className={FIELD}>
                  {SECOND_POSES.map(([value, key]) => <option key={value} value={value}>{t(key)}</option>)}
                </select>
              </label>
              <div className="flex flex-col gap-1.5">
                <p className="text-xs text-gray-300">{t('dlgWhere')}</p>
                <div className="grid grid-cols-3 gap-1">
                  {PLACEMENTS.map((name) => (
                    <button
                      key={name}
                      onClick={() => place(name)}
                      aria-pressed={placement === name}
                      className={`min-h-10 rounded-lg px-2 text-xs font-medium pointer-coarse:min-h-11 ${placement === name ? 'bg-gray-200 text-gray-900' : 'bg-gray-700 text-gray-200 hover:bg-gray-600'}`}
                    >
                      {t({ right: 'dlgRight', left: 'dlgLeft', facing: 'dlgFacing' }[name])}
                    </button>
                  ))}
                </div>
                {placement === 'facing' && <p className="text-xs text-gray-400">{t('dlgFacingHint')}</p>}
              </div>
              <Disclosure label={t('dlgFineTune')}>
                {[
                  ['positionX', 'dlgSide', -2, 2, 0.05, (v) => `${v.toFixed(2)} m`],
                  ['positionZ', 'dlgDepth', -2, 2, 0.05, (v) => `${v.toFixed(2)} m`],
                  ['rotationY', 'dlgTurn', -90, 90, 5, (v) => `${Math.round(v)}°`],
                  ['scale', 'dlgSize', 0.5, 1.5, 0.05, (v) => `${Math.round(v * 100)}%`],
                ].map(([key, label, min, max, step, show]) => {
                  const value = Number(second.transform?.[key] ?? 0);
                  return (
                    <label key={key} className="flex items-center gap-2 text-xs text-gray-300">
                      <span className="w-28 shrink-0">{t(label)}</span>
                      <input type="range" min={min} max={max} step={step} value={value}
                        onChange={(e) => setSecondTransform(key, Number(e.target.value))} className="flex-1 accent-cyan-400" />
                      <span className="w-12 text-right font-mono tabular-nums">{show(value)}</span>
                    </label>
                  );
                })}
              </Disclosure>
              <button
                onClick={() => { if (window.confirm(t('dlgRemoveSecondConfirm'))) setSecond(null); }}
                className={`${LINK} self-start text-red-300`}
              >
                {t('dlgRemoveSecond')}
              </button>
            </Disclosure>
          </div>
        ) : choosing || !second ? (
          choosing ? <div className="rounded-lg border border-gray-600 p-3">{chooser}</div> : (
            <button onClick={() => setChoosing(true)} className="flex min-h-14 items-center justify-center gap-2 rounded-lg border border-dashed border-gray-500 text-sm font-semibold text-gray-200 hover:bg-gray-700">
              <span aria-hidden className={`h-3 w-3 rounded-full ${TONE[1].dot}`} />
              + {t('dlgAddSecondShort')}
            </button>
          )
        ) : null}
      </div>

      {/* ── The lines ── */}
      <div className="flex flex-col gap-2">
        <div>
          <p className={HEADING}>{t('dlgLines', { lang: LANG })}</p>
          <p className="text-xs text-gray-400">{lines.length ? t('dlgLinesHint') : t('dlgNoLines')}</p>
        </div>
        <ol className="flex flex-col gap-2">
          {lines.map((l, i) => {
            const words = l.line[language] || { text: '', audioUrl: '' };
            const speaker = second ? l.speaker : 0;
            return (
              <li key={l.id} data-testid="dialogue-line" className={`flex flex-col gap-2 rounded-lg border border-gray-700 border-l-4 p-2.5 ${TONE[speaker].bar}`}>
                {second ? (
                  <div role="radiogroup" aria-label={t('dlgWho')} className="grid grid-cols-2 gap-1">
                    {[0, 1].map((s) => (
                      <button key={s} role="radio" aria-checked={speaker === s} onClick={() => setLineSpeaker(l.id, s)}
                        className={`min-h-9 rounded-md px-2 text-xs font-semibold pointer-coarse:min-h-11 ${speaker === s ? TONE[s].on : 'bg-gray-700 text-gray-300 hover:bg-gray-600'}`}>
                        {who(s)}
                      </button>
                    ))}
                  </div>
                ) : (
                  <span className="text-xs font-semibold text-gray-300">{t('dlgLineN', { n: i + 1 })}</span>
                )}
                <textarea
                  rows={2}
                  value={words.text}
                  onChange={(e) => editLine(l.id, language, { text: e.target.value })}
                  placeholder={t('dlgLinePlaceholder', { who: who(speaker).toLowerCase() })}
                  aria-label={`${t('dlgLineN', { n: i + 1 })}: ${who(speaker)}`}
                  className={`${FIELD} resize-none`}
                />
                <div className="flex items-center gap-1 text-xs">
                  {words.audioUrl ? (
                    <>
                      <span className="flex items-center gap-1 text-emerald-300"><Icon name="check" className="h-3.5 w-3.5" />{t('dlgHasAudio')}</span>
                      <button onClick={() => listen(words.audioUrl)} className={`${LINK} text-xs`}>{t('dlgListen')}</button>
                    </>
                  ) : words.text.trim() ? (
                    <span className="text-gray-400">{t('dlgNoAudio')}</span>
                  ) : null}
                  <span className="ml-auto flex shrink-0">
                    <button onClick={() => moveLine(l.id, -1)} disabled={i === 0} aria-label={t('dlgMoveUp')} className={ICON_BUTTON}>
                      <Icon name="chevron-right" className="h-4 w-4 -rotate-90" />
                    </button>
                    <button onClick={() => moveLine(l.id, 1)} disabled={i === lines.length - 1} aria-label={t('dlgMoveDown')} className={ICON_BUTTON}>
                      <Icon name="chevron-right" className="h-4 w-4 rotate-90" />
                    </button>
                    <button onClick={() => removeLine(l.id)} aria-label={t('dlgDelete')} className={ICON_BUTTON}>
                      <Icon name="trash" className="h-4 w-4" />
                    </button>
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
        <div className="flex flex-col gap-2">
          {[0, ...(second ? [1] : [])].map((s) => (
            <button key={s} onClick={() => addLine(s)} disabled={lines.length >= MAX_LINES} className={SECONDARY}>
              <span aria-hidden className={`h-2.5 w-2.5 rounded-full ${TONE[s].dot}`} />
              + {s === 1 ? t('dlgAddLineSecond') : t('dlgAddLineFirst')}
            </button>
          ))}
        </div>
        {lines.length >= MAX_LINES && <p className="text-xs text-gray-400">{t('dlgMax')}</p>}
        {missing.length > 0 && (
          <button onClick={makeAudio} disabled={making} className={PRIMARY}>
            <Icon name="volume" className="h-4 w-4" />
            {making ? t('dlgMakingAudio') : t('dlgMakeAudio', { count: missing.length })}
          </button>
        )}
      </div>

      {(second || lines.length > 0) && (
        <button
          onClick={() => { if (window.confirm(t('dlgRemoveConfirm'))) clearDialogue(); }}
          className={`${LINK} self-start text-gray-400`}
        >
          {t('dlgRemove')}
        </button>
      )}
    </section>
  );
}
