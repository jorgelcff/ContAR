import '../../i18nStage';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import FacePicker from './FacePicker';
import Icon from './Icon';
import { FIELD, HEADING, ICON_BUTTON, LINK, PRIMARY, SECONDARY, TONE } from './dialogueStyles';
import { useSceneStore } from '../../store/useSceneStore';
import { useToast } from '../../context/ToastContext';
import { generateTTS, uploadAudio } from '../../api/sceneApi';
import { useDialogueEnabled } from '../../hooks/useAppConfig';
import { defaultVoiceFor, secondVoiceFor, voicesForLanguage } from '../../utils/ttsVoices';
import { FACES, faceOf } from '../../utils/faceMood';
import { modelSource } from '../../utils/modelSource';
import { MAX_LINES, missingLineAudio, withLineAudio } from '../../utils/dialogueDraft';
import { packCues } from '../../utils/mouthCues';
import StoryVoiceButton from '../story/StoryVoiceButton';

/**
 * The Fala tab in dialogue mode (docs/historias-interativas.md, section 5):
 * each character's voice, and the lines in turns. Acts on the
 * language the tab is pointed at, like the narration. The second character's
 * model, pose and place are chosen in the Characters tab (SecondCharacterPanel).
 */
export default function DialoguePanel({ language, faces, uploading, onSetup, onStoryVoice }) {
  const { t } = useTranslation();
  const { addToast } = useToast();
  const enabled = useDialogueEnabled();
  const {
    avatarUrl, second, clearDialogue,
    dialogueLines: lines, addLine, editLine, setLineSpeaker, setLineFace, lineOnStage, showLine, moveLine, removeLine, setDialogueLines,
    voices, setVoice,
  } = useSceneStore();
  const [making, setMaking] = useState(false);
  // The stage goes back to the scene's own faces when this is left.
  useEffect(() => () => showLine(null), [showLine]);
  const LANG = language.toUpperCase();
  const who = (speaker) => (speaker === 1 ? t('dlgSecondShort') : t('dlgFirst'));
  const voiceList = voicesForLanguage(language);
  // Each character's voice here, chosen or the one it starts with.
  const firstVoice = voices?.[0]?.[language] || defaultVoiceFor(language);
  const voiceOf = [firstVoice, voices?.[1]?.[language] || secondVoiceFor(language, firstVoice)];
  const missing = missingLineAudio(lines, language, [{ [language]: voiceOf[0] }, { [language]: voiceOf[1] }], firstVoice);
  // Recordings for the lines that have words and none, in this language, each
  // in its speaker's voice. What fails stays without audio and is shown for
  // its reading time in the player.
  const makeAudio = async () => {
    setMaking(true);
    try {
      const made = await Promise.all(missing.map(async (m) => {
        try {
          const { audioBase64, visemeTimeline } = await generateTTS(m.text, m.voice);
          const bytes = Uint8Array.from(atob(audioBase64), (c) => c.charCodeAt(0));
          return { ...m, url: await uploadAudio(new Blob([bytes], { type: 'audio/mpeg' })), mouth: packCues(visemeTimeline) };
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
    <>
    <label className="flex items-center gap-2 text-xs text-gray-300">
      <span className="w-10 shrink-0">{t('dlgVoice')}</span>
      <select value={voiceOf[speaker]} onChange={(e) => setVoice(speaker, language, e.target.value)} className={`${FIELD} py-2`}>
        {voiceList.map((v) => <option key={v.id} value={v.id}>{v.name} ({v.locale})</option>)}
      </select>
    </label>
    <StoryVoiceButton speaker={speaker} language={language} voice={voiceOf[speaker]} onBench={onStoryVoice} disabled={making} />
    </>
  );

  return (
    <section data-testid="dialogue-panel" className="flex flex-col gap-5">
      {!enabled && <p role="note" className="rounded-lg bg-amber-900/40 px-3 py-2 text-xs text-amber-100">{t('dlgOff')}</p>}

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

        {second ? (
          <div className="flex flex-col gap-2 rounded-lg border border-gray-700 p-3" data-testid="character-2" data-model-url={second.modelUrl}>
            <div className="flex items-center gap-2">
              <span aria-hidden className={`h-3 w-3 rounded-full ${TONE[1].dot}`} />
              <span className="text-sm font-semibold text-gray-100">{t('dlgSecondShort')}</span>
            </div>
            <p className="-mt-1 truncate text-xs text-gray-400">{uploading ? t('dlgUploading') : modelSource(second.modelUrl, avatarUrl, t)}</p>
            {voicePicker(1)}
            {/* Not while audio is being made: this view goes away and its
                button would come back offering the same recordings again. */}
            <button onClick={() => onSetup('adjust')} disabled={making} className={SECONDARY}>
              {t('dlgAdjust')}
              <Icon name="chevron-right" className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <button onClick={() => onSetup('choose')} disabled={making} className="flex min-h-14 items-center justify-center gap-2 rounded-lg border border-dashed border-gray-500 text-sm font-semibold text-gray-200 hover:bg-gray-700 disabled:opacity-50">
            <span aria-hidden className={`h-3 w-3 rounded-full ${TONE[1].dot}`} />
            + {t('dlgAddSecondShort')}
          </button>
        )}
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
            const felt = FACES.find((f) => f.id === faceOf(l));
            const choosing = lineOnStage === l.id;
            const faceLabel = t('fcLine', { n: i + 1 });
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
                <button type="button" aria-expanded={choosing} aria-label={`${faceLabel}: ${felt ? t(felt.labelKey) : t('fcScene')}`} onClick={() => showLine(choosing ? null : l.id)} className={`${SECONDARY} justify-start text-xs`}>
                  {felt && <img src={felt.picture} alt="" width="160" height="140" className="-ml-1.5 h-8 w-9 rounded object-cover" />}
                  <span className="min-w-0 truncate">{t('fcShort')}: {felt ? t(felt.labelKey) : t('fcScene')}</span>
                  <Icon name="chevron-right" className={`ml-auto h-4 w-4 shrink-0 ${choosing ? '-rotate-90' : 'rotate-90'}`} />
                </button>
                {choosing && (
                  <>
                    <p className="text-xs text-gray-400">{t('fcLineHint')}</p>
                    <FacePicker label={faceLabel} noneLabel={t('fcScene')} value={felt?.id || ''} onChange={(face) => setLineFace(l.id, face)} moods={faces?.[speaker]} />
                  </>
                )}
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
