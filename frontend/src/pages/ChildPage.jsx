import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { child as childApi } from '../api/groupsApi';
import Page from '../components/groups/Page';
import Permission from '../components/groups/Permission';
import Profile from '../components/groups/Profile';
import Progress from '../components/groups/Progress';
import ChoiceSummary from '../components/groups/ChoiceSummary';
import MediatedSession from '../components/groups/MediatedSession';
import Stories from '../components/groups/Stories';
import { useAction } from '../components/groups/useAction';
import SessionRow from '../components/sessions/SessionRow';
import { ACTION } from '../components/sessions/styles';
import { download } from '../utils/sessionView';
import { stripEmojis } from '../utils/text';

/** One child of a group: the permission first, since everything else hangs on it. */
export default function ChildPage() {
  const { groupId, participantId } = useParams();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const api = useMemo(() => childApi(groupId, participantId), [groupId, participantId]);
  const { error, run } = useAction();
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');

  const load = useCallback(() => api.load()
    .then((loaded) => { setData(loaded); setLoadError(''); })
    .catch((err) => setLoadError(t([403, 404].includes(err?.response?.status) ? 'childNotFound' : 'sessionsErrorGeneric'))), [api, t]);
  useEffect(() => { load(); }, [load]);

  const active = data?.status === 'active';
  const mayChange = active && !data.suspended;
  const exportAs = (format) => run(async () => {
    const content = await api.exportAs(format);
    if (format === 'csv') download(`contar-${data.code}.csv`, content, 'text/csv');
    else download(`contar-${data.code}.json`, JSON.stringify(content, null, 2), 'application/json');
  });

  return (
    <Page
      back={{ to: `/groups/${groupId}`, label: t('childBack', { group: data?.groupName || '…' }) }}
      title={data ? <span className="font-mono">{data.code}</span> : '…'} error={loadError || error}
    >
      {data && (
        <>
          {data.suspended && <p role="status" className="border-l-4 border-amber-500 pl-4">{t('groupSuspended')}</p>}
          <Permission data={data} api={api} onChanged={load} onErased={() => navigate(`/groups/${groupId}`, { replace: true })} />
          {mayChange && <MediatedSession
              data={data} api={api} groupId={groupId} participantId={participantId} onChanged={load}
              onSaveProfile={async (next) => { await api.saveSettings(next); await load(); }}
            />}
          {mayChange && <Profile settings={data.settings} onSave={async (next) => { await api.saveSettings(next); await load(); }} />}
          {active && (
            <Stories
              title={t('childStories')} hint={t('childStoriesHint')} stories={data.stories} fromGroup={data.groupStories} groupPath={`/groups/${groupId}`} canAssign={mayChange}
              onAssign={async (id) => { await api.assign(id); await load(); }} onUnassign={async (id) => { await api.unassign(id); await load(); }}
            />
          )}
          {(active || data.sessionCount > 0) && (
            <>
              <section aria-labelledby="progress">
                <h2 id="progress" className="text-xl font-bold">{t('progressTitle')}</h2>
                <Progress progress={data.progress} />
                <ChoiceSummary choices={data.choices} />
              </section>
              <section aria-labelledby="sessions">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 id="sessions" className="text-xl font-bold">{t('sessionsTitle')}</h2>
                  {data.isOwner && data.sessionCount > 0 && (
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => exportAs('csv')} className={ACTION}>{t('sessionsExport', { format: 'CSV' })}</button>
                      <button type="button" onClick={() => exportAs('json')} className={ACTION}>{t('sessionsExport', { format: 'JSON' })}</button>
                    </div>
                  )}
                </div>
                <p className="mt-1 max-w-2xl text-sm text-gray-400">{t(data.sessionCount ? 'childSessionsHint' : 'childSessionsNone')}</p>
                {data.sessionCount > data.sessions.length && (
                  <p className="mt-1 text-sm text-amber-300">{t('sessionsPartial', { shown: data.sessions.length, total: data.sessionCount })}</p>
                )}
                <ul className="mt-4">
                  {data.sessions.map((s) => (
                    <SessionRow
                      key={s.sessionId} session={s} label={stripEmojis(s.storyTitle) || t('storyUnavailable')} loadOne={() => api.session(s.sessionId)}
                      onDelete={data.isOwner ? async () => { await api.deleteSession(s.sessionId); await load(); } : undefined}
                    />
                  ))}
                </ul>
              </section>
            </>
          )}
        </>
      )}
    </Page>
  );
}
