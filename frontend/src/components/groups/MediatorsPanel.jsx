import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { listMediators, setRole, transferGroup } from '../../api/groupsApi';
import { Field } from '../sessions/fields';
import { ACTION, DANGER, FIELD, PRIMARY } from '../sessions/styles';
import { useAction } from './useAction';

/**
 * Who may follow children, for whoever runs this deployment. People and counts
 * only: no group's name, no child. Fetched when opened, like the user list.
 */
export default function MediatorsPanel() {
  const { t } = useTranslation();
  const { busy, error, run } = useAction();
  const [data, setData] = useState(null);
  const [email, setEmail] = useState('');
  const [heirs, setHeirs] = useState({});
  const load = async () => setData(await listMediators());
  const change = (address, role) => run(async () => { await setRole(address, role); setEmail(''); await load(); }, { 404: 'mediatorsNoAccount' });

  return (
    <section aria-labelledby="mediators-panel" className="flex flex-col gap-4 rounded-2xl border border-gray-700 bg-gray-800 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="mediators-panel" className="font-semibold">{t('mediatorsTitle')}</h2>
        <button type="button" disabled={busy} aria-expanded={Boolean(data)} onClick={() => (data ? setData(null) : run(load))} className={ACTION}>
          {t(data ? 'close' : 'guardianOpen')}
        </button>
      </div>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      {data && (
        <>
          <form onSubmit={(e) => { e.preventDefault(); change(email, 'mediator'); }} className="flex flex-col gap-3">
            <Field label={t('mediatorsEmail')} hint={t('mediatorsGrantHint')}>
              <input type="email" required className={FIELD} value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            <button type="submit" disabled={busy} className={`${PRIMARY} self-start`}>{t('mediatorsGrant')}</button>
          </form>
          <ul>
            {data.mediators.map((m) => (
              <li key={m.userId} className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-700 py-3 text-sm">
                <span className="min-w-0 break-words">{m.name || '—'} · {m.email} · {t('mediatorsGroups', { count: m.groups })}</span>
                <button
                  type="button" disabled={busy} aria-label={`${t('mediatorsRevoke')}: ${m.email}`} className={DANGER}
                  onClick={() => window.confirm(t('mediatorsRevokeConfirm', { name: m.email, count: m.groups })) && change(m.email, 'author')}
                >
                  {t('mediatorsRevoke')}
                </button>
              </li>
            ))}
          </ul>
          {data.suspendedGroups.length > 0 && (
            <div className="flex flex-col gap-2">
              <h3 className="font-semibold">{t('mediatorsSuspended')}</h3>
              <p className="text-sm text-gray-300">{t('mediatorsSuspendedHint')}</p>
              {data.suspendedGroups.map((g) => (
                <div key={g.groupId} className="flex flex-wrap items-center gap-2 border-t border-gray-700 py-3 text-sm">
                  <span>{g.owner?.email || '—'}</span>
                  {g.candidates.length ? (
                    <>
                      <select aria-label={t('groupPassTo')} className={`${FIELD} max-w-60`} value={heirs[g.groupId] || ''} onChange={(e) => setHeirs({ ...heirs, [g.groupId]: e.target.value })}>
                        <option value="">{t('groupPassTo')}</option>
                        {g.candidates.map((c) => <option key={c.userId} value={c.userId}>{c.email}</option>)}
                      </select>
                      <button type="button" disabled={busy || !heirs[g.groupId]} onClick={() => run(async () => { await transferGroup(g.groupId, heirs[g.groupId]); await load(); })} className={ACTION}>
                        {t('mediatorsPass')}
                      </button>
                    </>
                  ) : <span className="text-gray-300">{t('mediatorsNoHeir')}</span>}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
