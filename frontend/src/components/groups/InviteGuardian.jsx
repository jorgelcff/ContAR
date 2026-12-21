import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QRCodeCanvas } from 'qrcode.react';
import { useAuth } from '../../auth/AuthContext';
import { Field } from '../sessions/fields';
import { ACTION, FIELD, PRIMARY } from '../sessions/styles';
import CopyButton from './CopyButton';
import { useAction } from './useAction';
import '../sessions/sessions.css';

/**
 * The link a guardian reads and answers on their own phone. ContAR sends it to
 * nobody: that would mean keeping a phone number or an email.
 */
export default function InviteGuardian({ code, onInvite, onDone }) {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { busy, error, run } = useAction();
  const [who, setWho] = useState({ conductor: user?.name || '', contact: user?.email || '' });
  const [invite, setInvite] = useState(null);

  if (invite) {
    // After the #, so it never reaches a server's log.
    const link = `${window.location.origin}/convite#${invite.code}`;
    const until = new Date(invite.expiresAt).toLocaleDateString(i18n.language, { dateStyle: 'medium' });
    return (
      <section aria-labelledby="invite-ready" className="flex max-w-2xl flex-col gap-4">
        <h3 id="invite-ready" className="text-lg font-bold">{t('inviteReady', { code })}</h3>
        <p className="text-gray-300">{t('inviteReadyHint')}</p>
        <div className="imprimir flex flex-col items-start gap-3 rounded-xl border-2 border-cyan-700 p-5">
          {/* The child's code is not on it: the paper may be left on a table. */}
          <p className="font-semibold">{t('inviteScan', { date: until })}</p>
          <QRCodeCanvas value={link} size={208} marginSize={3} title={t('inviteQr')} style={{ maxWidth: '100%' }} />
          <p data-testid="invite-link" className="break-all font-mono text-sm">{link}</p>
        </div>
        <p className="text-sm text-amber-300">{t('inviteOnce')}</p>
        <div className="flex flex-wrap gap-2">
          <CopyButton text={t('inviteMessage', { link, date: until })}>{t('inviteCopyMessage')}</CopyButton>
          <CopyButton text={link}>{t('inviteCopyLink')}</CopyButton>
          <button type="button" onClick={() => window.print()} className={ACTION}>{t('sessionsPrint')}</button>
          <button type="button" onClick={onDone} className={PRIMARY}>{t('inviteDelivered')}</button>
        </div>
      </section>
    );
  }
  return (
    <form
      onSubmit={(e) => { e.preventDefault(); run(async () => setInvite(await onInvite(who))); }}
      className="flex max-w-2xl flex-col gap-4 rounded-xl border border-gray-700 p-4"
    >
      <p className="text-gray-300">{t('inviteBefore')}</p>
      <p className="border-l-4 border-amber-500 pl-4 text-sm text-gray-200">{t('consentResearch')}</p>
      <Field label={t('consentConductor')} hint={t('consentConductorHint')}>
        <input required maxLength={120} className={FIELD} value={who.conductor} onChange={(e) => setWho({ ...who, conductor: e.target.value })} />
      </Field>
      <Field label={t('consentContact')}>
        <input required maxLength={120} className={FIELD} value={who.contact} onChange={(e) => setWho({ ...who, contact: e.target.value })} />
      </Field>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={PRIMARY}>{t('inviteCreate')}</button>
        <button type="button" onClick={onDone} className={ACTION}>{t('cancel')}</button>
      </div>
    </form>
  );
}
