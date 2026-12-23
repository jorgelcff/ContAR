import React, { useEffect, useId, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { QRCodeCanvas } from 'qrcode.react';
import { claimPlay } from '../../api/playApi';
import { playLink, playerPath } from '../../utils/playAccess';
import { profileDrift, withDrift } from '../../utils/profileDrift';
import { describeSettings } from '../../utils/sessionView';
import { stripEmojis } from '../../utils/text';
import { Field } from '../sessions/fields';
import { ACTION, FIELD, PRIMARY } from '../sessions/styles';
import CopyButton from './CopyButton';
import { useAction } from './useAction';

const WATCH_EVERY_MS = 4000;
const OPEN = ['waiting', 'playing'];
// Answered for these sessions, while the page lives: asked once each.
const answered = new Set();

/** The stories this child may be given, each once. */
const playable = (data) => {
  const seen = new Set();
  return [...data.stories, ...data.groupStories].filter((s) => s.available && !seen.has(s.storyId) && seen.add(s.storyId));
};

/**
 * Starting a mediated session for this child (docs/mediacao.md, section 6):
 * a story, a way of playing it, and then either this device or another one
 * through a QR code. The code is shown once and is not kept anywhere: a
 * reloaded panel can watch and end the session, but not show it again.
 */
export default function MediatedSession({ data, api, groupId, participantId, onChanged, onSaveProfile }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const id = useId();
  const { busy, error, run } = useAction();
  const stories = playable(data);
  const [storyId, setStoryId] = useState('');
  const [mode, setMode] = useState('browser');
  const [askChild, setAskChild] = useState(false);
  const [childSaidNo, setChildSaidNo] = useState(false);
  // The panel's own copy, with the code while it is fresh; the server's otherwise.
  const [pass, setPass] = useState(null);
  const shown = pass || data.lastPass;
  const open = shown && OPEN.includes(shown.status);
  const chosen = storyId || (stories.length === 1 ? stories[0].storyId : '');
  const time = (at) => new Date(at).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' });
  const titleOf = (sid) => stripEmojis(stories.find((s) => s.storyId === sid)?.title) || t('storyUnavailable');

  // Watching while it is open: the device is somewhere else, and says nothing here.
  const passId = open ? shown.passId : '';
  useEffect(() => {
    if (!passId) return undefined;
    let current = true;
    const timer = setInterval(async () => {
      const next = await api.pass(passId).catch(() => null);
      if (!current || !next) return;
      setPass((before) => ({ ...next, code: before?.passId === next.passId && next.status === 'waiting' ? before.code : undefined }));
      if (!OPEN.includes(next.status)) onChanged();
    }, WATCH_EVERY_MS);
    return () => { current = false; clearInterval(timer); };
  }, [api, passId, onChanged]);

  // Once it is over: what the session was played with that the profile does
  // not say, read from the session itself, so it works whichever device it was.
  const [drift, setDrift] = useState(null);
  const endedSession = !open && shown?.sessionId && !answered.has(shown.sessionId) ? shown.sessionId : '';
  useEffect(() => {
    if (!endedSession) return undefined;
    let current = true;
    api.session(endedSession)
      .then((session) => { if (current) setDrift({ sessionId: endedSession, changes: profileDrift(data.settings, session.events) }); })
      .catch(() => {});
    return () => { current = false; };
  }, [api, endedSession, data.settings]);
  const changes = drift?.sessionId === endedSession ? drift.changes : {};
  const changed = describeSettings(changes, {}, t, i18n.language);
  const settle = (keep) => run(async () => {
    if (keep) await onSaveProfile(withDrift(data.settings, changes));
    answered.add(endedSession);
    setDrift(null);
  }, { 409: 'childNoConsent' });

  const start = (childAssent) => run(async () => {
    try {
      setPass(await api.startPass({ storyId: chosen, mode, ...(childAssent && { childAssent }) }));
      setAskChild(false);
    } catch (err) {
      if (err?.response?.status === 409 && err.response.data?.askChild) { setAskChild(true); return; }
      throw err;
    }
  }, { 404: 'storyNotFound', 409: 'playNoPermission' });

  const end = () => run(async () => { setPass(await api.endPass(shown.passId)); onChanged(); });
  // Here, on this device: the same code, claimed at once, and back to this page afterwards.
  const here = () => run(async () => {
    const access = await claimPlay(shown.code, { returnTo: `/groups/${groupId}/${participantId}` });
    navigate(playerPath(access.storyId, access.mode));
  }, { 404: 'playGoneText' });

  const link = shown?.code ? playLink(window.location.origin, shown.code) : '';
  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-4">
      <h2 id={`${id}-title`} className="text-xl font-bold">{t('playTitle')}</h2>
      <p className="max-w-2xl text-sm text-gray-400">{t('playHint')}</p>

      {open && shown.status === 'waiting' && (
        <div className="flex max-w-xl flex-col gap-4 rounded-xl border-2 border-cyan-700 p-4">
          <p className="font-semibold">{t('playReady', { story: titleOf(shown.storyId), mode: t(shown.mode === 'ar' ? 'playModeAr' : 'playModeBrowser') })}</p>
          {link ? (
            <>
              <div className="self-start rounded-lg bg-white p-2">
                <QRCodeCanvas value={link} size={208} marginSize={3} title={t('playQr')} style={{ maxWidth: '100%' }} />
              </div>
              <p className="text-sm text-gray-300">{t('playQrHint', { time: time(shown.claimBy) })}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={busy} onClick={here} className={PRIMARY}>{t('playHere')}</button>
                <CopyButton text={link}>{t('playCopyLink')}</CopyButton>
              </div>
            </>
          ) : (
            <p className="text-sm text-gray-300">{t('playCodeHidden', { time: time(shown.claimBy) })}</p>
          )}
          <button type="button" disabled={busy} onClick={end} className={`${ACTION} self-start`}>{t('playEnd')}</button>
        </div>
      )}

      {open && shown.status === 'playing' && (
        <div role="status" className="flex max-w-xl flex-col gap-3 rounded-xl border-2 border-red-700 p-4">
          <p className="flex items-center gap-2 font-semibold">
            <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full bg-red-500" />
            {t('playPlaying', { story: titleOf(shown.storyId) })}
          </p>
          <p className="text-sm text-gray-300">{t('playPlayingHint', { since: time(shown.claimedAt), until: time(shown.endsAt) })}</p>
          <button type="button" disabled={busy} onClick={end} className={`${ACTION} self-start`}>{t('playEnd')}</button>
        </div>
      )}

      {shown && !open && (
        <p role="status" className="border-l-4 border-gray-500 pl-4 text-gray-300">
          {t(`playEnded_${shown.status === 'expired' ? 'expired' : shown.endReason || 'mediator'}`)}
        </p>
      )}

      {changed.length > 0 && (
        <div role="status" className="flex max-w-xl flex-col gap-3 rounded-xl border-2 border-amber-600 p-4">
          <p className="font-semibold">{t('playDriftTitle')}</p>
          <ul className="list-disc pl-5 text-gray-200">{changed.map((line) => <li key={line}>{line}</li>)}</ul>
          <p className="text-sm text-gray-300">{t('playDriftHint')}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => settle(true)} className={PRIMARY}>{t('playDriftKeep')}</button>
            <button type="button" disabled={busy} onClick={() => settle(false)} className={ACTION}>{t('playDriftSkip')}</button>
          </div>
        </div>
      )}

      {!open && (
        stories.length ? (
          <form onSubmit={(e) => { e.preventDefault(); start(); }} className="flex max-w-xl flex-col gap-4 rounded-xl border border-gray-700 p-4">
            <Field label={t('playStory')}>
              <select className={FIELD} value={chosen} onChange={(e) => setStoryId(e.target.value)}>
                {stories.length > 1 && <option value="">{t('consentChoose')}</option>}
                {stories.map((s) => <option key={s.storyId} value={s.storyId}>{stripEmojis(s.title) || '—'}</option>)}
              </select>
            </Field>
            <fieldset className="flex flex-col gap-1">
              <legend className="mb-1 font-semibold">{t('playMode')}</legend>
              {[['browser', 'playModeBrowser'], ['ar', 'playModeAr']].map(([value, label]) => (
                <label key={value} className="flex min-h-11 items-center gap-3">
                  <input type="radio" name={`${id}-mode`} checked={mode === value} onChange={() => setMode(value)} className="h-5 w-5 accent-cyan-600" />
                  {t(label)}
                </label>
              ))}
            </fieldset>

            {askChild && (
              <fieldset className="flex flex-col gap-2 rounded-xl border border-amber-600 p-4">
                <legend className="px-2 font-semibold">{t('consentChildTitle')}</legend>
                <p className="text-gray-300">{t('playAskChild')}</p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={busy} onClick={() => start('yes')} className={ACTION}>{t('consentChildYes')}</button>
                  <button type="button" disabled={busy} onClick={() => { setChildSaidNo(true); setAskChild(false); }} className={ACTION}>{t('consentChildNo')}</button>
                  <button type="button" disabled={busy} onClick={() => start('not_possible')} className={ACTION}>{t('consentChildNotPossible')}</button>
                </div>
              </fieldset>
            )}
            {childSaidNo && <p role="status" className="text-amber-300">{t('consentChildSaidNo')}</p>}
            {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
            {!askChild && (
              <button type="submit" disabled={busy || !chosen} className={`${PRIMARY} self-start`}>
                {t(shown ? 'playStartAnother' : 'playStart')}
              </button>
            )}
          </form>
        ) : (
          <p className="text-gray-300">{t('playNoStories')}</p>
        )
      )}
      {open && error && <p role="alert" className="text-sm text-red-300">{error}</p>}
    </section>
  );
}
