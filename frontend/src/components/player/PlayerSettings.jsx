import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import Icon from '../ui/Icon';
import { useCalm, useViewerPrefs } from '../../store/useViewerPrefs';
import { useRecording } from '../../store/useRecording';
import { CAPTION_MODES, RATE_MAX, RATE_MIN, RATE_STEP } from '../../utils/viewerPrefs';
import { RULES, confirmsChoice, remindAfter } from '../../utils/interactionRules';
import './player.css';

const CAPTION_LABEL = {
  author: 'prefCaptionsAuthor', subtitle: 'displaySubtitle', bubble: 'displayBubble', none: 'prefCaptionsNone',
};

/**
 * The gear in every story player, and what it opens: how this person wants
 * stories shown to them (utils/viewerPrefs.js).
 *
 * Not modal, on purpose. The story goes on behind it, so whoever is adjusting
 * the voice or the movement hears and sees the change as they make it.
 *
 * @param container  ref to the element the panel goes in. An immersive AR
 *   session only draws what is inside its overlay; elsewhere, the page.
 */
export default function PlayerSettings({ className = '', container }) {
  const { t } = useTranslation();
  const id = useId();
  const [place, setPlace] = useState(null);
  const buttonRef = useRef(null);
  const panelRef = useRef(null);
  const open = Boolean(place);

  const close = () => {
    setPlace(null);
    buttonRef.current?.focus();
  };

  useEffect(() => { if (open) panelRef.current?.focus(); }, [open]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={t('prefTitle')}
        title={t('prefTitle')}
        aria-haspopup="dialog"
        aria-expanded={open}
        // The canvas underneath takes a tap as "next scene".
        onClick={(e) => {
          e.stopPropagation();
          if (open) close();
          else setPlace(container?.current || document.body);
        }}
        className={`ajustes-botao ${className}`}
      >
        <Icon name="gear" className="h-5 w-5" />
      </button>
      {open && createPortal(
        <div
          ref={panelRef}
          role="dialog"
          aria-labelledby={`${id}-title`}
          tabIndex={-1}
          className="ajustes"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            // The player's own keys (arrows, space) must not fire from in here.
            e.stopPropagation();
            if (e.key === 'Escape') close();
          }}
        >
          <div className="ajustes-topo">
            <h2 id={`${id}-title`}>{t('prefTitle')}</h2>
            <button type="button" onClick={close} aria-label={t('close')}>
              <Icon name="close" className="h-5 w-5" />
            </button>
          </div>
          <OwnSettings id={id} />
        </div>,
        place,
      )}
    </>
  );
}

/** Those of whoever is watching on this device. */
function OwnSettings({ id }) {
  const { t } = useTranslation();
  const prefs = useViewerPrefs();
  const calm = useCalm();
  // "Only on this device" is not true while a session is being recorded.
  const recording = useRecording((r) => r.status === 'armed' || r.status === 'recording');
  return (
    <SettingsFields id={id} prefs={prefs} calm={calm} change={prefs.change}>
      <Switch
        id={`${id}-plain`} label={t('prefPlain')} hint={t('prefPlainHint')}
        checked={prefs.plainStage} onChange={(plainStage) => prefs.change({ plainStage })}
      />
      <Switch
        id={`${id}-lock`} label={t('prefLockView')} hint={t('prefLockViewHint')}
        checked={prefs.lockView} onChange={(lockView) => prefs.change({ lockView })}
      />
      <p>{t(recording ? 'recordingSettings' : 'prefSavedHere')}</p>
      <button type="button" onClick={prefs.reset}>{t('prefReset')}</button>
    </SettingsFields>
  );
}

/** Every setting a story can be played with. Children: what comes after them. */
export function SettingsFields({ id, prefs, calm, change, children }) {
  const { t, i18n } = useTranslation();
  const times = (rate) => `${rate.toLocaleString(i18n.language)}×`;

  const rate = (key, label) => (
    <Slider
      label={t(label)} text={times(prefs[key])} value={prefs[key]}
      min={RATE_MIN} max={RATE_MAX} step={RATE_STEP}
      onChange={(value) => change({ [key]: value })}
    />
  );

  return (
    <>
      <Switch
        id={`${id}-calm`} label={t('prefCalm')} hint={t('prefCalmHint')}
        checked={calm} onChange={(value) => change({ calm: value })}
      />
      <Switch
        id={`${id}-manual`} label={t('prefManual')} hint={t('prefManualHint')}
        checked={prefs.manualAdvance} onChange={(value) => change({ manualAdvance: value })}
      />
      {rate('speechRate', 'prefSpeechRate')}
      {rate('motionRate', 'prefMotionRate')}
      <fieldset className="ajustes-opcoes">
        <legend>{t('prefCaptions')}</legend>
        {CAPTION_MODES.map((mode) => (
          <label key={mode}>
            <input
              type="radio" name={`${id}-captions`} checked={prefs.captions === mode}
              onChange={() => change({ captions: mode })}
            />
            <span>{t(CAPTION_LABEL[mode])}</span>
          </label>
        ))}
      </fieldset>
      {/* Shown as what applies now: until chosen, both follow calm mode. */}
      <Switch
        id={`${id}-confirm`} label={t('prefConfirmChoice')} hint={t('prefConfirmChoiceHint')}
        checked={confirmsChoice(prefs, calm)} onChange={(value) => change({ confirmChoice: value })}
      />
      <fieldset className="ajustes-opcoes">
        <legend>{t('prefRemind')}</legend>
        {RULES.remindChoices.map((seconds) => (
          <label key={seconds}>
            <input
              type="radio" name={`${id}-remind`} checked={remindAfter(prefs, calm) === seconds}
              onChange={() => change({ remindSeconds: seconds })}
            />
            <span>{seconds ? t('prefRemindAfter', { seconds }) : t('prefRemindOff')}</span>
          </label>
        ))}
      </fieldset>
      <Slider
        label={t('prefVolume')} text={prefs.muted ? t('prefMuted') : `${Math.round(prefs.volume * 100)}%`}
        value={prefs.volume} min={0} max={1} step={0.05}
        // Reaching for the volume means wanting to hear it.
        onChange={(volume) => change({ volume, muted: false })}
      />
      <Switch
        id={`${id}-muted`} label={t('prefMute')}
        checked={prefs.muted} onChange={(muted) => change({ muted })}
      />
      {children && <div className="ajustes-fim">{children}</div>}
    </>
  );
}

function Switch({ id, label, hint, checked, onChange }) {
  return (
    <label className="ajustes-chave" htmlFor={id}>
      <span>
        <b id={`${id}-label`}>{label}</b>
        {hint && <small id={`${id}-hint`}>{hint}</small>}
      </span>
      <input
        id={id} type="checkbox" role="switch" checked={checked}
        aria-labelledby={`${id}-label`} aria-describedby={hint ? `${id}-hint` : undefined}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}

function Slider({ label, text, onChange, ...range }) {
  return (
    <label className="ajustes-faixa">
      <span><b>{label}</b><output>{text}</output></span>
      <input
        type="range" aria-label={label} aria-valuetext={text} {...range}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}
