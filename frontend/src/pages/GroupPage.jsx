import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/AuthContext';
import { group as groupApi } from '../api/groupsApi';
import CopyButton from '../components/groups/CopyButton';
import Page from '../components/groups/Page';
import Stories from '../components/groups/Stories';
import { useAction } from '../components/groups/useAction';
import { Field } from '../components/sessions/fields';
import { ACTION, DANGER, FIELD, PRIMARY } from '../components/sessions/styles';
import { STATUS_LABELS } from '../utils/groupView';

function Children({ data, busy, onAdd }) {
  const { t, i18n } = useTranslation();
  return (
    <section aria-labelledby="children">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="children" className="text-xl font-bold">{t('childrenTitle')}</h2>
        {!data.suspended && <button type="button" disabled={busy} onClick={onAdd} className={PRIMARY}>{t('childNew')}</button>}
      </div>
      <p className="mt-1 max-w-2xl text-sm text-gray-400">{t('childrenHint')}</p>
      {!data.participants.length && <p className="mt-3 text-gray-300">{t('childrenNone')}</p>}
      <ul className="mt-4">
        {data.participants.map((p) => (
          <li key={p.participantId} className="border-t border-gray-700 py-3">
            <Link to={`/groups/${data.groupId}/${p.participantId}`} className="inline-flex min-h-11 items-center font-mono text-xl font-bold text-cyan-300 underline-offset-4 hover:underline">{p.code}</Link>
            <p className="text-sm text-gray-400">
              {t(STATUS_LABELS[p.status])} · {t('participantSessions', { count: p.sessionCount })}
              {p.inviteExpiresAt && <> · {t('inviteOpen', { date: new Date(p.inviteExpiresAt).toLocaleDateString(i18n.language) })}</>}
            </p>
            {p.toConfirm && p.status !== 'to_confirm' && <p className="text-sm text-amber-300">{t('childToConfirm')}</p>}
            {/* The panel is on the child's page: that is where the child is chosen. */}
            {p.status === 'active' && !data.suspended && (
              <Link to={`/groups/${data.groupId}/${p.participantId}`} className="text-sm font-medium text-cyan-300 underline underline-offset-4">{t('childStartSession')}</Link>
            )}
          </li>
        ))}
      </ul>
      {data.summary && (
        <p className="mt-3 text-gray-300">
          {t('groupSummary')} {t('participantSessions', { count: data.summary.sessions })}, {t('groupSummaryCompleted', { count: data.summary.completed })}
        </p>
      )}
    </section>
  );
}

function Mediators({ data, me, action, api, onChanged, onLeft }) {
  const { t } = useTranslation();
  const { busy, run } = action;
  const [invite, setInvite] = useState(null);
  const remove = (m) => {
    const leaving = m.userId === me;
    if (!window.confirm(leaving ? t('groupLeaveConfirm') : t('groupRemoveConfirm', { name: m.name }))) return;
    run(async () => { await api.removeMediator(m.userId); await (leaving ? onLeft() : onChanged()); });
  };
  return (
    <section aria-labelledby="mediators">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="mediators" className="text-xl font-bold">{t('groupMediators')}</h2>
        {data.isOwner && !data.suspended && (
          <button type="button" disabled={busy} onClick={() => run(async () => setInvite(await api.inviteMediator()), { 409: 'groupFull' })} className={ACTION}>
            {t('groupInviteMediator')}
          </button>
        )}
      </div>
      <p className="mt-1 max-w-2xl text-sm text-gray-400">{t(data.isOwner ? 'groupMediatorsOwnerHint' : 'groupMediatorsHint')}</p>
      {invite && (
        <div role="status" className="mt-4 flex max-w-xl flex-col gap-2 rounded-xl border-2 border-cyan-700 p-4">
          <p className="text-sm text-gray-200">{t('groupInviteCodeHint')}</p>
          <p data-testid="mediator-code" className="font-mono text-2xl font-bold tracking-wider">{invite.code}</p>
          <CopyButton text={invite.code}>{t('copy')}</CopyButton>
        </div>
      )}
      <ul className="mt-4">
        {data.mediators.map((m) => (
          <li key={m.userId} className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-700 py-3">
            <div className="min-w-0 break-words">
              <p>{m.name}{m.isOwner && <span className="text-sm text-gray-400"> · {t('groupOwner')}</span>}</p>
              <p className="text-sm text-gray-400">{m.email}</p>
            </div>
            {!m.isOwner && (data.isOwner || m.userId === me) && (
              <button type="button" disabled={busy} onClick={() => remove(m)} className={DANGER}>
                {m.userId === me ? t('groupLeave') : t('groupRemove', { name: m.name })}
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function OwnerSection({ data, action, api, onChanged, onClosed }) {
  const { t } = useTranslation();
  const { busy, run } = action;
  const [name, setName] = useState(data.name);
  const [heir, setHeir] = useState('');
  const others = data.mediators.filter((m) => !m.isOwner);
  const offeredTo = others.find((m) => m.userId === data.offeredTo);
  const sessions = data.participants.reduce((n, p) => n + p.sessionCount, 0);
  const offer = (userId) => run(async () => { await api.offerTo(userId); setHeir(''); await onChanged(); });
  const close = () => {
    const what = t('groupCloseConfirm', {
      children: t('groupChildren', { count: data.participants.length }), sessions: t('participantSessions', { count: sessions }),
    });
    if (window.confirm(what)) run(async () => { await api.close(); onClosed(); });
  };
  return (
    <section aria-labelledby="owner" className="flex flex-col gap-6">
      <h2 id="owner" className="text-xl font-bold">{t('groupManage')}</h2>
      {!data.suspended && (
        <form onSubmit={(e) => { e.preventDefault(); run(async () => { await api.rename(name); await onChanged(); }); }} className="flex max-w-xl flex-col gap-3">
          <Field label={t('groupName')} hint={t('groupNameHint')}>
            <input required maxLength={40} autoComplete="off" className={FIELD} value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <button type="submit" disabled={busy || !name.trim() || name === data.name} className={`${ACTION} self-start`}>{t('groupRename')}</button>
        </form>
      )}
      {!data.suspended && offeredTo && (
        <p>
          {t('groupOffered', { name: offeredTo.name })}{' '}
          <button type="button" disabled={busy} onClick={() => offer('')} className="font-medium text-cyan-300 underline">{t('groupOfferCancel')}</button>
        </p>
      )}
      {!data.suspended && !offeredTo && others.length > 0 && (
        <form onSubmit={(e) => { e.preventDefault(); offer(heir); }} className="flex max-w-xl flex-col gap-3">
          <Field label={t('groupPassTo')} hint={t('groupPassHint')}>
            <select className={FIELD} value={heir} onChange={(e) => setHeir(e.target.value)}>
              <option value="">{t('consentChoose')}</option>
              {others.map((m) => <option key={m.userId} value={m.userId}>{m.name} ({m.email})</option>)}
            </select>
          </Field>
          <button type="submit" disabled={busy || !heir} className={`${ACTION} self-start`}>{t('groupPass')}</button>
        </form>
      )}
      <button type="button" disabled={busy} onClick={close} className={`${DANGER} self-start`}>{t('groupClose')}</button>
    </section>
  );
}

/** One group: its children, its stories and who works in it. */
export default function GroupPage() {
  const { groupId } = useParams();
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const api = useMemo(() => groupApi(groupId), [groupId]);
  const action = useAction();
  const { busy, error, run } = action;
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');

  const load = useCallback(() => api.load()
    .then((loaded) => { setData(loaded); setLoadError(''); })
    .catch((err) => setLoadError(t([403, 404].includes(err?.response?.status) ? 'groupNotFound' : 'sessionsErrorGeneric'))), [api, t]);
  useEffect(() => { load(); }, [load]);

  const leave = () => navigate('/groups', { replace: true });
  const addChild = () => run(async () => navigate(`/groups/${groupId}/${(await api.addChild()).participantId}`), { 409: 'groupFull' });

  return (
    <Page back={{ to: '/groups', label: t('groupsBack') }} title={data?.name || '…'} error={loadError || error}>
      {data && (
        <>
          {data.suspended && <p role="status" className="border-l-4 border-amber-500 pl-4">{t('groupSuspended')}</p>}
          {data.offeredToMe && !data.suspended && (
            <div className="flex flex-wrap items-center gap-3 border-l-4 border-cyan-500 pl-4">
              <p>{t('groupOfferedToYou')}</p>
              <button type="button" disabled={busy} onClick={() => run(async () => { await api.acceptOffer(); await load(); })} className={ACTION}>{t('groupAcceptOffer')}</button>
            </div>
          )}
          <Children data={data} busy={busy} onAdd={addChild} />
          <Stories
            title={t('groupStories')} hint={t('groupStoriesHint')} stories={data.stories} canAssign={!data.suspended}
            onAssign={async (id) => { await api.assign(id); await load(); }} onUnassign={async (id) => { await api.unassign(id); await load(); }}
          />
          <Mediators data={data} me={user?.id} action={action} api={api} onChanged={load} onLeft={leave} />
          {data.isOwner && <OwnerSection key={data.name} data={data} action={action} api={api} onChanged={load} onClosed={leave} />}
        </>
      )}
    </Page>
  );
}
