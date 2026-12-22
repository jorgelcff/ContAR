import React, { useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { listStories } from '../../api/sceneApi';
import { stripEmojis } from '../../utils/text';
import { storyIdFrom } from '../../utils/groupView';
import { Field } from '../sessions/fields';
import { ACTION, FIELD, PRIMARY } from '../sessions/styles';
import { useAction } from './useAction';

function AssignForm({ already, onAssign, onClose }) {
  const { t } = useTranslation();
  const { busy, error, run } = useAction();
  const [mine, setMine] = useState([]);
  const [chosen, setChosen] = useState('');
  const [link, setLink] = useState('');
  useEffect(() => {
    // Without the list there is still the link.
    listStories().then(({ stories }) => setMine(stories)).catch(() => {});
  }, []);

  const storyId = link ? storyIdFrom(link) : chosen;
  const submit = (e) => {
    e.preventDefault();
    run(async () => { await onAssign(storyId); onClose(); }, { 404: 'storyNotFound' });
  };
  return (
    <form onSubmit={submit} className="mt-4 flex max-w-xl flex-col gap-4 rounded-xl border border-gray-700 p-4">
      <Field label={t('storyMine')}>
        <select className={FIELD} value={chosen} onChange={(e) => { setChosen(e.target.value); setLink(''); }}>
          <option value="">{t('consentChoose')}</option>
          {mine.filter((s) => !already.includes(s.storyId)).map((s) => (
            <option key={s.storyId} value={s.storyId}>{stripEmojis(s.metadata?.title) || '—'}</option>
          ))}
        </select>
      </Field>
      <Field label={t('storyLink')} hint={t('storyLinkHint')}>
        <input className={FIELD} autoComplete="off" value={link} onChange={(e) => { setLink(e.target.value); setChosen(''); }} />
      </Field>
      {link && !storyId && <p role="status" className="text-sm text-amber-300">{t('storyLinkWrong')}</p>}
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy || !storyId} className={PRIMARY}>{t('storyAssign')}</button>
        <button type="button" onClick={onClose} className={ACTION}>{t('cancel')}</button>
      </div>
    </form>
  );
}

/** The stories of a group or of one child, and choosing them. */
/** @param groupPath  where the group's own are taken out, for a child's page. */
export default function Stories({ title, hint, stories, fromGroup = [], groupPath, canAssign, onAssign, onUnassign }) {
  const { t } = useTranslation();
  const id = useId();
  const [adding, setAdding] = useState(false);
  const { busy, error, run } = useAction();
  const row = (story, own) => {
    const name = story.available ? stripEmojis(story.title) || '—' : t('storyUnavailable');
    return (
      <li key={`${own}${story.storyId}`} className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-700 py-3">
        <span className={story.available ? '' : 'text-gray-400'}>
          {name}{!own && <span className="text-sm text-gray-400"> · {t('storyOfGroup')}</span>}
        </span>
        {/* Not taken out here: it would be out for every child. A row with no button read as broken. */}
        {!own && groupPath && (
          <Link to={groupPath} className="inline-flex min-h-11 items-center text-sm font-medium text-cyan-300 underline-offset-4 hover:underline">
            {t('storyRemoveInGroup')}
          </Link>
        )}
        {own && (
          <button type="button" disabled={busy} onClick={() => run(() => onUnassign(story.storyId))} aria-label={t('storyRemoveNamed', { story: name })} className={ACTION}>
            {t('storyRemove')}
          </button>
        )}
      </li>
    );
  };
  return (
    <section aria-labelledby={id}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={id} className="text-xl font-bold">{title}</h2>
        {canAssign && !adding && <button type="button" onClick={() => setAdding(true)} className={ACTION}>{t('storyAssign')}</button>}
      </div>
      <p className="mt-1 max-w-2xl text-sm text-gray-400">{hint}</p>
      {adding && <AssignForm already={[...stories, ...fromGroup].map((s) => s.storyId)} onAssign={onAssign} onClose={() => setAdding(false)} />}
      {error && <p role="alert" className="mt-2 text-sm text-red-300">{error}</p>}
      {stories.length + fromGroup.length
        ? <ul className="mt-4">{stories.map((s) => row(s, true))}{fromGroup.map((s) => row(s, false))}</ul>
        : <p className="mt-3 text-gray-300">{t('groupStoriesNone')}</p>}
    </section>
  );
}
