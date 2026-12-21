import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ACTION, DANGER } from './styles';

/**
 * Withdrawing, for whoever does it: stop and erase, or only stop. Erasing comes
 * first and says what it takes with it; there is no undo to offer afterwards.
 *
 * @param canErase  in a group, only the owner and the guardian do.
 */
export default function WithdrawConsent({ alreadyStopped = false, canErase = true, onWithdraw, onCancel }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const withdraw = async (keepSessions) => {
    setBusy(true);
    setError('');
    try {
      await onWithdraw(keepSessions);
    } catch {
      setError(t('sessionsErrorGeneric'));
      setBusy(false);
    }
  };

  return (
    <div role="group" aria-label={t('consentWithdraw')} className="flex flex-col gap-3 rounded-xl border border-red-800/60 bg-red-950/40 p-4">
      <p className="text-sm text-gray-200">{t(alreadyStopped ? 'consentEraseHint' : canErase ? 'consentWithdrawHint' : 'consentStopHint')}</p>
      <div className="flex flex-wrap gap-2">
        {canErase && (
          <button type="button" disabled={busy} onClick={() => withdraw(false)} className={DANGER}>
            {t(alreadyStopped ? 'consentErase' : 'consentStopAndErase')}
          </button>
        )}
        {!alreadyStopped && (
          <button type="button" disabled={busy} onClick={() => withdraw(true)} className={ACTION}>{t('consentOnlyStop')}</button>
        )}
        <button type="button" disabled={busy} onClick={onCancel} className={ACTION}>{t('cancel')}</button>
      </div>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
    </div>
  );
}
