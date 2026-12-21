import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SettingsFields } from '../player/PlayerSettings';
import { cleanPrefs } from '../../utils/viewerPrefs';
import { describeSettings } from '../../utils/sessionView';
import { ACTION, PRIMARY } from '../sessions/styles';
import { useAction } from './useAction';
import '../player/player.css';

/** How stories are shown to this child: the player's own settings, kept with them. */
export default function Profile({ settings, onSave }) {
  const { t, i18n } = useTranslation();
  const [draft, setDraft] = useState(null);
  const { busy, error, run } = useAction();
  const save = (next) => run(async () => { await onSave(next); setDraft(null); }, { 409: 'childNoConsent' });
  const say = describeSettings(settings || {}, null, t, i18n.language).join(', ');

  return (
    <section aria-labelledby="profile">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="profile" className="text-xl font-bold">{t('profileTitle')}</h2>
        {!draft && <button type="button" onClick={() => setDraft(cleanPrefs(settings))} className={ACTION}>{t('profileEdit')}</button>}
      </div>
      <p className="mt-1 max-w-2xl text-sm text-gray-400">{t('profileHint')}</p>
      {!draft && <p className="mt-3">{say || t('profileNone')}</p>}
      {draft && (
        <form onSubmit={(e) => { e.preventDefault(); save({ ...draft, calm: Boolean(draft.calm) }); }} className="mt-4 flex max-w-md flex-col gap-4">
          <div className="ajustes ajustes-na-pagina">
            <SettingsFields id="profile" prefs={draft} calm={Boolean(draft.calm)} change={(next) => setDraft((d) => cleanPrefs({ ...d, ...next }))} />
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className={PRIMARY}>{t('save')}</button>
            <button type="button" onClick={() => setDraft(null)} className={ACTION}>{t('cancel')}</button>
            {settings && <button type="button" disabled={busy} onClick={() => save(null)} className={ACTION}>{t('prefReset')}</button>}
          </div>
        </form>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-red-300">{error}</p>}
    </section>
  );
}
