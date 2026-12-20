import { timelineIsVisible } from '../../utils/lipsyncCapability';
import { voicesForLanguage, defaultVoiceFor } from '../../utils/ttsVoices';
import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Icon from './Icon';
import { TooltipIcon } from './Tooltip';

const SECONDARY = 'flex min-h-10 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-gray-600 px-2 text-sm font-medium text-gray-200 transition-colors hover:bg-gray-700 disabled:opacity-50';
const PRIMARY = 'flex w-full min-h-12 items-center justify-center gap-2 rounded-lg bg-cyan-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-cyan-600 disabled:cursor-not-allowed disabled:opacity-50';
const FIELD = 'w-full rounded-lg border border-gray-600 bg-gray-900 px-3 py-2.5 text-sm text-gray-100 placeholder-gray-400 focus:border-cyan-500 focus:outline-none';

const PROVIDERS = [
  { id: 'azure',      labelKey: 'apProviderAzureLabel',     descKey: 'apProviderAzureDesc' },
  { id: 'webspeech',  labelKey: 'apProviderWebspeechLabel', descKey: 'apProviderWebspeechDesc' },
];

const WEB_LANGS = [
  { code: 'pt-BR', label: 'Português (BR)' },
  { code: 'pt-PT', label: 'Português (PT)' },
  { code: 'en-US', label: 'English (US)' },
  { code: 'es-ES', label: 'Español' },
];

export default function AudioPanel({
  speechText,
  lipsyncCapability: capability,
  narrationLanguage,
  audioDuration,
  audioUrl,
  isPlaying,
  isRecording,
  isTTSLoading,
  isSpeaking,
  error,
  audioMetrics,
  lipSyncConfig,
  visemeTimeline,
  onGenerateTTS,
  onSpeakWebSpeech,
  onStopWebSpeech,
  onLoadFile,
  onLoadVisemeFile,
  onClearVisemeTimeline,
  onGenerateVisemeFromText,
  onPlay,
  onPause,
  onStop,
  onStartRec,
  onStopRec,
  onLipSyncConfigChange,
  // Extra tuning the caller wants under "more options".
  children,
}) {
  const { t } = useTranslation();
  const fileInputRef   = useRef(null);
  const visemeInputRef = useRef(null);
  const [provider, setProvider]       = useState('azure');
  // The picker offers only voices that can speak the language this narration
  // is in — a Brazilian voice reading English text is not a choice anyone
  // wants, and burying it among 110 entries is how it gets picked by accident.
  const voices = voicesForLanguage(narrationLanguage);
  const [selectedVoice, setSelectedVoice] = useState(() => defaultVoiceFor(narrationLanguage));
  // Switching the scene's language strands the previous language's voice in
  // the select, so move to that language's default instead.
  const [voiceLanguage, setVoiceLanguage] = useState(narrationLanguage);
  if (voiceLanguage !== narrationLanguage) {
    setVoiceLanguage(narrationLanguage);
    if (!voices.some((v) => v.id === selectedVoice)) {
      setSelectedVoice(defaultVoiceFor(narrationLanguage));
    }
  }
  const [selectedLang, setSelectedLang]   = useState('pt-BR');
  const [showAdvanced, setShowAdvanced]   = useState(false);
  const [visemeTextInput, setVisemeTextInput] = useState(speechText || '');
  // Keep the lip-sync-from-text box pre-filled with the narrator's text — if the
  // user records/uploads audio that matches it, they can sync with one tap
  // without retyping anything.
  const [syncedSpeechText, setSyncedSpeechText] = useState(speechText || '');
  if ((speechText || '') !== syncedSpeechText) {
    setSyncedSpeechText(speechText || '');
    setVisemeTextInput(speechText || '');
  }

  const hasSpeechText = !!String(speechText || '').trim();
  const isGenerating  = isTTSLoading || isSpeaking;
  const hasAudio      = !!audioUrl;
  const hasVisemes    = !!visemeTimeline?.length;
  // How long the current clip is, and how long the one being recorded has run.
  // The box used to show only two buttons, so after recording there was
  // nothing on screen saying anything had been captured, how long it was, or
  // whether it belonged to the language now selected.
  const [recElapsed, setRecElapsed] = useState(0);
  const recStartRef = useRef(0);
  useEffect(() => {
    if (!isRecording) return undefined;
    recStartRef.current = Date.now();
    const id = setInterval(() => setRecElapsed((Date.now() - recStartRef.current) / 1000), 200);
    return () => { clearInterval(id); setRecElapsed(0); };
  }, [isRecording]);
  const recSeconds = isRecording ? recElapsed : 0;
  // A generated timeline only reaches a face that has mouth shapes to put it
  // on. Saying "synced" to an author whose avatar can only hinge a jaw sends
  // them off hunting a bug in their recording.
  const visemesShow   = timelineIsVisible(capability);

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center gap-1.5 border-t border-gray-700 pt-4">
        <p className="text-sm font-semibold text-gray-200">{t('apVoice')}</p>
        <TooltipIcon text={t('apOverviewHelp')} />
      </div>

      <div className="grid grid-cols-2 gap-1 rounded-lg bg-gray-900 p-1">
        {PROVIDERS.map((p) => (
          <button
            key={p.id}
            onClick={() => setProvider(p.id)}
            aria-pressed={provider === p.id}
            title={t(p.descKey)}
            className={`min-h-9 rounded-md px-2 text-sm font-medium transition-colors ${
              provider === p.id ? 'bg-gray-200 text-gray-900' : 'text-gray-300 hover:text-white'
            }`}
          >
            {t(p.labelKey)}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-3">
        {/* Azure: voice selector */}
        {provider === 'azure' && (
          <select
            aria-label={t('apVoice')}
            value={selectedVoice}
            onChange={(e) => setSelectedVoice(e.target.value)}
            className={FIELD}
          >
            {['f', 'm'].map((gender) => {
              const group = voices.filter((v) => v.gender === gender);
              if (!group.length) return null;
              return (
                <optgroup key={gender} label={gender === 'f' ? t('apVoiceFemale') : t('apVoiceMale')}>
                  {group.map((v) => (
                    <option key={v.id} value={v.id}>{v.name} — {v.locale}</option>
                  ))}
                </optgroup>
              );
            })}
          </select>
        )}

        {/* Web Speech: language selector */}
        {provider === 'webspeech' && (
          <select
            aria-label={t('apLanguage')}
            value={selectedLang}
            onChange={(e) => setSelectedLang(e.target.value)}
            className={FIELD}
          >
            {WEB_LANGS.map((l) => (
              <option key={l.code} value={l.code}>{l.label}</option>
            ))}
          </select>
        )}

        {/* Generate button */}
        {provider === 'azure' && (
          <button
            onClick={() => onGenerateTTS(speechText, selectedVoice)}
            disabled={isTTSLoading || !hasSpeechText}
            className={PRIMARY}
          >
            {isTTSLoading ? (
              <>
                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                {t('apGenerating')}
              </>
            ) : t('apGenerateSpeech')}
          </button>
        )}

        {provider === 'webspeech' && (
          isSpeaking ? (
            <button
              onClick={onStopWebSpeech}
              className="w-full py-2.5 rounded-lg bg-gray-600 hover:bg-gray-500 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-1.5"
            >
              <Icon name="stop" className="w-4 h-4" /> {t('apStopSpeech')}
            </button>
          ) : (
            <button
              onClick={() => onSpeakWebSpeech(speechText, selectedLang)}
              disabled={!hasSpeechText}
              className={PRIMARY}
            >
              {t('apSpeakNow')}
            </button>
          )
        )}

        {/* Status feedback */}
        {!!visemeTimeline?.length && !isGenerating && provider === 'azure' && (
          <p className={`text-xs flex items-center gap-1.5 ${visemesShow ? 'text-emerald-400' : 'text-amber-400'}`}>
            <Icon name={visemesShow ? 'check' : 'warning'} className="w-3.5 h-3.5 shrink-0" />
            {visemesShow
              ? t('apVisemesSynced', { count: visemeTimeline.length })
              : t('apVisemesNotShown')}
          </p>
        )}
        {provider === 'webspeech' && !isSpeaking && (
          <p className="text-xs text-gray-400 flex items-center gap-1.5">
            <Icon name="info" className="w-3.5 h-3.5" /> {t('apLipsyncApprox')}
          </p>
        )}
      </div>

      {/* ── Playback ──────────────────────────────────────────── */}
      {hasAudio && (
        <div className="flex gap-2">
          <button
            onClick={isPlaying ? onPause : onPlay}
            disabled={isRecording}
            className={SECONDARY}
          >
            <Icon name={isPlaying ? 'pause' : 'play'} className="w-4 h-4" />
            {isPlaying ? t('audioPause') : t('audioPlay')}
          </button>
          <button
            onClick={onStop}
            disabled={isRecording}
            className={SECONDARY}
          >
            <Icon name="stop" className="w-4 h-4" />
            {t('audioStop')}
          </button>
        </div>
      )}

      {error && (
        <p className="text-xs text-red-400 bg-red-950/40 border border-red-700/40 rounded-lg px-3 py-2 flex items-center gap-1.5">
          <Icon name="warning" className="w-3.5 h-3.5 shrink-0" /> {error}
        </p>
      )}

      {/* ── Upload / Record ───────────────────────────────────── */}
      <div className="flex flex-col gap-2.5">
        <p className="text-sm text-gray-300">
          {t('apUseOwnAudio')}
        </p>
        <div className="flex gap-2">
          <button
            onClick={() => fileInputRef.current?.click()}
            className={SECONDARY}
          >
            <Icon name="upload" className="w-3.5 h-3.5" /> {t('audioUpload')}
          </button>
          <button
            onClick={isRecording ? onStopRec : onStartRec}
            className={isRecording
              ? 'flex min-h-10 flex-1 animate-pulse items-center justify-center gap-2 rounded-lg bg-red-600 px-3 text-sm font-medium text-white'
              : SECONDARY}
          >
            <Icon name="microphone" className="w-3.5 h-3.5" /> {isRecording ? t('audioStopRec') : t('audioStartRec')}
          </button>
        </div>
        <input ref={fileInputRef} type="file" accept="audio/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) onLoadFile(f); e.target.value = ''; }} className="hidden" />

        {/* What is actually loaded for the language currently selected. */}
        {isRecording ? (
          <p className="text-xs text-red-300 flex items-center gap-1.5" role="status">
            <span aria-hidden className="inline-block w-2 h-2 rounded-full bg-red-500 animate-pulse shrink-0" />
            {t('apRecording')} {formatClock(recSeconds)}
          </p>
        ) : hasAudio ? (
          <p className="text-xs text-gray-300 flex items-center gap-1.5" role="status">
            <Icon name="volume" className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
            {t('apAudioLoaded')}
            {Number.isFinite(audioDuration) && audioDuration > 0 && (
              <span className="text-gray-400">· {formatClock(Math.round(audioDuration))}</span>
            )}
          </p>
        ) : (
          <p className="text-xs text-gray-400 flex items-center gap-1.5" role="status">
            <Icon name="info" className="w-3.5 h-3.5 shrink-0" /> {t('apNoAudioYet')}
          </p>
        )}
      </div>

      {/* ── Advanced (collapsible) ────────────────────────────── */}
      <button
        onClick={() => setShowAdvanced((v) => !v)}
        aria-expanded={showAdvanced}
        className="flex items-center gap-1.5 border-t border-gray-700 pt-3 text-sm font-medium text-gray-300 transition-colors hover:text-gray-100"
      >
        <Icon name="chevron-right" className={`h-4 w-4 transition-transform ${showAdvanced ? 'rotate-90' : ''}`} />
        {t('moreOptions')}
      </button>

      {showAdvanced && (
        <div className="flex flex-col gap-5">
          {children}
        {/* Lip sync for uploaded/recorded audio: estimate visemes from text */}
        {hasAudio && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-1.5">
              <Icon name="waveform" className="w-3.5 h-3.5 text-gray-300" />
              <p className="text-xs font-semibold text-gray-200">{t('apVisemeByText')}</p>
              <TooltipIcon text={t('apVisemeByTextHelp')} />
            </div>
            <textarea
              rows={2}
              value={visemeTextInput}
              onChange={(e) => setVisemeTextInput(e.target.value)}
              placeholder={t('apEstimatedTiming')}
              className="w-full rounded border border-gray-700 bg-gray-900/60 px-2 py-1 text-xs text-gray-100 placeholder-gray-500"
            />
            <div className="flex gap-2">
              <button
                onClick={() => onGenerateVisemeFromText(visemeTextInput)}
                disabled={!visemeTextInput.trim()}
                className="flex-1 rounded-lg border border-gray-600 px-2 py-2 text-sm font-medium text-gray-200 hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {t('apGenLocalTimeline')}
              </button>
              {hasVisemes && (
                <button onClick={onClearVisemeTimeline} className="px-2.5 py-1.5 rounded-lg bg-gray-600 hover:bg-gray-500 text-white text-xs transition-colors">
                  {t('apClear')}
                </button>
              )}
            </div>
            {hasVisemes && (
              <p className={`text-xs flex items-center gap-1.5 ${visemesShow ? 'text-emerald-400' : 'text-amber-400'}`}>
                <Icon name={visemesShow ? 'check' : 'warning'} className="w-3.5 h-3.5 shrink-0" />
                {visemesShow
                  ? t('apVisemesSynced', { count: visemeTimeline.length })
                  : t('apVisemesNotShown')}
              </p>
            )}
          </div>
        )}
          {/* Audio monitor */}
          <div className="text-xs text-gray-300">
            <p className="mb-1.5 text-sm font-semibold text-gray-200 flex items-center gap-1.5">
              <Icon name="monitor" className="w-3.5 h-3.5" /> {t('apMonitor')}
            </p>
            <div className="h-2 rounded bg-gray-900 overflow-hidden">
              <div className="h-full bg-cyan-400 transition-all" style={{ width: `${Math.min(100, Math.round((audioMetrics?.level || 0) * 100))}%` }} />
            </div>
            <div className="mt-1 grid grid-cols-2 gap-x-2 text-xs">
              <span>RMS: {(audioMetrics?.rms || 0).toFixed(3)}</span>
              <span>{audioMetrics?.clipping ? t('apClipping') : 'OK'}</span>
            </div>
          </div>

          {/* Viseme JSON import */}
          <div className="flex gap-2">
            <button onClick={() => visemeInputRef.current?.click()} className="flex-1 py-1.5 rounded-lg bg-gray-700 hover:bg-gray-600 text-white text-xs font-medium transition-colors flex items-center justify-center gap-1.5">
              <Icon name="upload" className="w-3.5 h-3.5" /> {t('apImportVisemeJson')}
            </button>
          </div>
          <input ref={visemeInputRef} type="file" accept=".json" onChange={(e) => { const f = e.target.files?.[0]; if (f) onLoadVisemeFile(f); e.target.value = ''; }} className="hidden" />

          {/* Lip sync tuning */}
          <div className="text-xs text-gray-300">
            <p className="mb-2 text-sm font-semibold text-gray-200 flex items-center gap-1.5">
              <Icon name="settings" className="w-3.5 h-3.5" /> {t('apLipSync')}
            </p>
            <label className="block mb-1">Crossfade: {Math.round(Number(lipSyncConfig?.timelineCrossfadeSec || 0.08) * 1000)} ms</label>
            <input type="range" min="0.02" max="0.18" step="0.005" value={lipSyncConfig?.timelineCrossfadeSec || 0.08} onChange={(e) => onLipSyncConfigChange({ timelineCrossfadeSec: Number(e.target.value) })} className="w-full mb-2" />
            <label className="block mb-1">{t('apVisemeMode')}</label>
            <select value={lipSyncConfig?.visemeMode || 'heuristic'} onChange={(e) => onLipSyncConfigChange({ visemeMode: e.target.value })} className="w-full rounded bg-gray-800 border border-gray-700 px-2 py-1 text-xs">
              <option value="timeline">{t('apTimelineSync')}</option>
              <option value="heuristic">{t('apHeuristic')}</option>
              <option value="amplitude">{t('apAmplitudeOnly')}</option>
            </select>
          </div>
        </div>
      )}
    </section>
  );
}

/** Seconds as m:ss — the only time format this panel needs. */
function formatClock(totalSeconds) {
  const s = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
