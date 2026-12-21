import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/AuthContext';
import { createGroup, group, joinGroup, listGroups } from '../api/groupsApi';
import Page from '../components/groups/Page';
import { useAction } from '../components/groups/useAction';
import { Field } from '../components/sessions/fields';
import { ACTION, FIELD, PRIMARY } from '../components/sessions/styles';

/** The groups a mediator is in, and the two ways into another. */
export default function GroupsPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { busy, error, run } = useAction();
  const [groups, setGroups] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const isMediator = Boolean(user?.isMediator);

  const load = useCallback(() => listGroups()
    .then((data) => { setGroups(data.groups); setLoadError(''); })
    .catch(() => setLoadError(t('sessionsErrorGeneric'))), [t]);
  useEffect(() => { if (isMediator) load(); }, [isMediator, load]);

  if (!isMediator) {
    return <Page title={t('groupsTitle')}><p className="max-w-2xl text-gray-300">{t('groupsNotMediator')}</p></Page>;
  }
  const submit = (what, messages) => (e) => {
    e.preventDefault();
    run(async () => navigate(`/groups/${(await what()).groupId}`), messages);
  };

  return (
    <Page title={t('groupsTitle')} error={loadError || error}>
      <section aria-label={t('groupsTitle')}>
        <p className="max-w-2xl text-gray-300">{t('groupsIntro')}</p>
        {groups?.length === 0 && <p className="mt-4 text-gray-300">{t('groupsEmpty')}</p>}
        <ul className="mt-6">
          {groups?.map((g) => (
            <li key={g.groupId} className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-700 py-4">
              <div className="min-w-0">
                <Link to={`/groups/${g.groupId}`} className="break-words text-xl font-bold text-cyan-300 underline-offset-4 hover:underline">{g.name}</Link>
                <p className="text-sm text-gray-400">
                  {t('groupChildren', { count: g.participants })} · {t('groupMediatorCount', { count: g.mediators })}
                  {g.isOwner && <> · {t('groupYours')}</>}
                </p>
                {g.suspended && <p className="text-sm text-amber-300">{t('groupSuspended')}</p>}
              </div>
              {g.offeredToMe && !g.suspended && (
                <button type="button" disabled={busy} onClick={() => run(async () => { await group(g.groupId).acceptOffer(); await load(); })} className={ACTION}>
                  {t('groupAcceptOffer')}
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>

      <div className="grid gap-10 md:grid-cols-2">
        <form onSubmit={submit(() => createGroup(name))} className="flex flex-col gap-3">
          <h2 className="text-xl font-bold">{t('groupNew')}</h2>
          <Field label={t('groupName')} hint={t('groupNameHint')}>
            <input required maxLength={40} autoComplete="off" placeholder={t('groupNameExample')} className={FIELD} value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <button type="submit" disabled={busy || !name.trim()} className={`${PRIMARY} self-start`}>{t('groupCreate')}</button>
        </form>
        <form onSubmit={submit(() => joinGroup(code), { 404: 'groupJoinWrong', 429: 'guardianTooMany' })} className="flex flex-col gap-3">
          <h2 className="text-xl font-bold">{t('groupJoinTitle')}</h2>
          <Field label={t('groupJoinCode')} hint={t('groupJoinHint')}>
            <input
              required autoComplete="off" autoCapitalize="characters" spellCheck="false" placeholder="XXXX-XXXX-XXXX"
              className={`${FIELD} font-mono uppercase tracking-wider`} value={code} onChange={(e) => setCode(e.target.value)}
            />
          </Field>
          <button type="submit" disabled={busy || !code.trim()} className={`${PRIMARY} self-start`}>{t('groupJoin')}</button>
        </form>
      </div>
    </Page>
  );
}
