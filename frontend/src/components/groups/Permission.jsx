import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getGroupTerm } from '../../api/groupsApi';
import { STATUS_LABELS } from '../../utils/groupView';
import ConsentForm from '../sessions/ConsentForm';
import ConsentTerm from '../sessions/ConsentTerm';
import WithdrawConsent from '../sessions/WithdrawConsent';
import { RELATIONSHIPS } from '../sessions/fields';
import { ACTION, DANGER, PRIMARY } from '../sessions/styles';
import InviteGuardian from './InviteGuardian';
import { useAction } from './useAction';

/** Who accepted. Looking it up is written down, so it takes a click. */
function Guardian({ guardian, onAnswer }) {
  const { t, i18n } = useTranslation();
  const { busy, error, run } = useAction();
  const answer = (isGuardian) => run(() => onAnswer(guardian.consentId, isGuardian), { 409: 'confirmGone' });
  return (
    <div className="flex max-w-2xl flex-col gap-3">
      <p>
        {t('consentGivenBy', {
          name: guardian.guardianName || '—',
          relationship: guardian.relationship ? t(RELATIONSHIPS[guardian.relationship]) : '—',
          date: new Date(guardian.acceptedAt).toLocaleDateString(i18n.language),
          method: t(guardian.method === 'paper' ? 'consentMethodPaper' : 'confirmByLink'),
        })}
      </p>
      {!guardian.confirmed && !guardian.revokedAt && (
        <>
          <p className="text-gray-300">{t('confirmQuestion')}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => answer(true)} className={PRIMARY}>{t('confirmYes')}</button>
            <button type="button" disabled={busy} onClick={() => answer(false)} className={DANGER}>{t('confirmNo')}</button>
          </div>
          <p className="text-sm text-gray-400">{t('confirmNoHint')}</p>
        </>
      )}
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      <ConsentTerm term={guardian.term} />
    </div>
  );
}

/** Where a child's permission stands, and what can be done about it. */
export default function Permission({ data, api, onChanged, onErased }) {
  const { t, i18n } = useTranslation();
  const { busy, error, run } = useAction();
  // '', 'invite', 'paper', 'withdraw' or the guardian's record.
  const [open, setOpen] = useState('');
  const close = () => { setOpen(''); onChanged(); };
  const { status, toConfirm, inviteExpiresAt, isOwner, suspended } = data;
  // The first acceptance or, with one in force, the renewal waiting beside it.
  const waitsForMe = toConfirm;
  const active = status === 'active';
  const canStop = active || status === 'outdated' || toConfirm;

  const showGuardian = () => (open?.consentId
    ? setOpen('')
    : run(async () => setOpen(await api.guardian()), { 403: 'confirmNotYours' }));

  if (open === 'paper') {
    return <ConsentForm participantCode={data.code} paper={{ getTerm: getGroupTerm, submit: api.registerPaper }} onDone={close} onCancel={close} />;
  }
  return (
    <section aria-labelledby="permission" className="flex flex-col gap-4">
      <div>
        <h2 id="permission" className="text-xl font-bold">{t('permissionTitle')}</h2>
        <p className="mt-1">{t(STATUS_LABELS[status])}</p>
        {toConfirm && active && <p className="mt-1 text-amber-300">{t('childToConfirm')}</p>}
        {inviteExpiresAt && (
          <p className="mt-1 text-gray-300">
            {t('inviteOpen', { date: new Date(inviteExpiresAt).toLocaleDateString(i18n.language) })}{' '}
            <button type="button" disabled={busy} onClick={() => run(async () => { await api.cancelInvite(); onChanged(); })} className="font-medium text-cyan-300 underline">
              {t('inviteCancel')}
            </button>
          </p>
        )}
        {status === 'waiting' && <p className="mt-1 max-w-2xl text-sm text-gray-400">{t('childWaitingHint')}</p>}
      </div>
      {/* Out of the way while the link is up: it is shown once, and one tap here would lose it. */}
      {open !== 'invite' && <div className="flex flex-wrap gap-2">
        {(waitsForMe || status !== 'waiting') && (
          <button type="button" disabled={busy} aria-expanded={Boolean(open?.consentId)} onClick={showGuardian} className={waitsForMe ? PRIMARY : ACTION}>
            {t(waitsForMe ? 'confirmOpen' : 'consentView')}
          </button>
        )}
        {!suspended && (
          <>
            <button type="button" onClick={() => setOpen('invite')} className={status === 'waiting' && !inviteExpiresAt ? PRIMARY : ACTION}>
              {t(inviteExpiresAt ? 'inviteAgain' : status === 'waiting' ? 'inviteGuardian' : 'consentAskAgain')}
            </button>
            <button type="button" onClick={() => setOpen('paper')} className={ACTION}>{t('invitePaper')}</button>
          </>
        )}
        {(isOwner || canStop) && (
          <button type="button" aria-expanded={open === 'withdraw'} onClick={() => setOpen(open === 'withdraw' ? '' : 'withdraw')} className={DANGER}>
            {t(canStop ? 'consentWithdraw' : 'childErase')}
          </button>
        )}
      </div>}
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      {open === 'withdraw' && (
        <WithdrawConsent
          alreadyStopped={!canStop} canErase={isOwner}
          onWithdraw={async (keep) => {
            if (keep) { await api.stop(); close(); } else { await api.erase(); onErased(); }
          }}
          onCancel={() => setOpen('')}
        />
      )}
      {open === 'invite' && <InviteGuardian code={data.code} onInvite={api.invite} onDone={close} />}
      {open?.consentId && <Guardian guardian={open} onAnswer={async (id, yes) => { await api.confirm(id, yes); close(); }} />}
    </section>
  );
}
