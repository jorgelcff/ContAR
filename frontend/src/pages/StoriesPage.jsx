import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Header from '../components/ui/Header';
import Icon from '../components/ui/Icon';
import StoryQrModal from '../components/ui/StoryQrModal';
import CoverCard, { CoverCardSkeleton } from '../components/ui/CoverCard';
import { listStories, saveStory, deleteStory, sceneCoverUrl } from '../api/sceneApi';
import { getSessionAccess } from '../api/sessionsApi';
import { timeAgo } from '../utils/timeAgo';
import { useSceneStore } from '../store/useSceneStore';
import { useTranslation } from 'react-i18next';

const PRIMARY = 'inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg bg-cyan-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-cyan-600 disabled:opacity-50';
const ACTION = 'inline-flex min-h-10 items-center gap-2 rounded-lg border border-gray-600 px-3.5 text-sm font-medium text-gray-200 transition-colors hover:bg-gray-800';

function StoryCard({ story, onDelete, deleting, hasSessions }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const id = encodeURIComponent(story.storyId);
  const shareUrl = `${window.location.origin}/story/${id}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* ignore */ }
  };

  return (
    <>
      <CoverCard
        id={story.storyId}
        title={story.metadata?.title || t('storiesEmptyTitle')}
        cover={sceneCoverUrl(story.cover?.sceneId, story.cover?.thumbnailAt)}
        to={`/editor?storyId=${id}`}
        badge={story.isPublic ? '' : t('storiesCardDraft')}
        menu={[
          ...(story.isPublic ? [{ label: t('lpCopyLink'), icon: 'link', onSelect: handleCopy }] : []),
          ...(hasSessions ? [{ label: t('sessionsTitle'), icon: 'story', onSelect: () => navigate(`/stories/${id}/sessions`) }] : []),
          {
            label: t('delete'), icon: 'trash', danger: true,
            disabled: deleting === story.storyId,
            onSelect: () => onDelete(story.storyId, story.metadata?.title),
          },
        ]}
        actions={(
          <>
            <Link to={`/story/${id}`} target="_blank" rel="noopener noreferrer" className={ACTION}>
              <Icon name="play" className="h-4 w-4" /> {t('storiesCardView')}
            </Link>
            {/* Only once published: before that the link opens for nobody else. */}
            {story.isPublic && (
              <button onClick={() => setShowQr(true)} className={ACTION}>
                <Icon name="qrcode" className="h-4 w-4" /> {t('qrButton')}
              </button>
            )}
            {copied && <span role="status" className="self-center text-sm text-emerald-400">{t('storiesCardCopied')}</span>}
          </>
        )}
      >
        <p>
          {t('storiesCardScenes', { count: story.sceneCount ?? 0 })}
          {' · '}
          {t('storiesCardEdited', { time: timeAgo(story.updatedAt, i18n.language) })}
        </p>
        {/* A draft nobody can open has no reach to report, and a zero there
            reads like failure rather than "not yet". */}
        {story.isPublic ? (
          <p>
            {t('storiesCardViews', { count: story.views ?? 0 })}
            {story.views > 0 && <>{' · '}{t('storiesCardCompleted', { count: story.completions ?? 0 })}</>}
          </p>
        ) : (
          <p>{t('storiesCardNotPublishedHint')}</p>
        )}
      </CoverCard>
      {showQr && <StoryQrModal url={shareUrl} title={story.metadata?.title} onClose={() => setShowQr(false)} />}
    </>
  );
}

export default function StoriesPage() {
  const { t } = useTranslation();
  const navigate  = useNavigate();
  const titleRef  = useRef(null);

  const [stories, setStories]   = useState([]);
  const [loading, setLoading]   = useState(true);
  const [saving, setSaving]     = useState(false);
  const [error, setError]       = useState('');
  const [deleting, setDeleting] = useState(null);
  const [showCreate, setShowCreate] = useState(false);
  const [newTitle, setNewTitle]     = useState('');
  const [newDesc, setNewDesc]       = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await listStories();
      setStories(data?.stories || []);
    } catch (err) {
      setError(err?.response?.data?.error || err.message || t('storiesErrorLoad'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => { load(); }, [load]);

  // Only for the few accounts that may record, or that once did.
  const [hasSessions, setHasSessions] = useState(false);
  useEffect(() => {
    // Only for an account with sessions from before the groups: nothing new is recorded there.
    getSessionAccess().then((a) => setHasSessions(a.hasData)).catch(() => {});
  }, []);

  // Focus title input when form opens
  useEffect(() => {
    if (showCreate) setTimeout(() => titleRef.current?.focus(), 50);
  }, [showCreate]);

  const handleCreate = async (e) => {
    e?.preventDefault();
    setSaving(true);
    setError('');
    try {
      const result = await saveStory({
        metadata: {
          title:       newTitle.trim() || t('storiesCreateSectionTitle'),
          description: newDesc.trim()  || '',
          language:    'pt',
        },
        scenes: [],
      });
      useSceneStore.getState().resetSceneForNew();
      navigate(`/editor?storyId=${encodeURIComponent(result.storyId)}`);
    } catch (err) {
      setError(err?.response?.data?.error || t('storiesErrorCreate'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (storyId, title) => {
    if (!window.confirm(t(hasSessions ? 'storiesDeleteConfirmSessions' : 'storiesDeleteConfirm', { title: title || '' }))) return;
    setDeleting(storyId);
    try {
      await deleteStory(storyId);
      setStories((prev) => prev.filter((s) => s.storyId !== storyId));
    } catch (err) {
      setError(err?.response?.data?.error || t('storiesErrorDelete'));
    } finally {
      setDeleting(null);
    }
  };

  return (
    <div className="flex flex-col h-dvh bg-gray-900 text-white overflow-hidden">
      <Header />

      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-8 md:px-8">

          <div className="flex items-end justify-between gap-3">
            <div>
              <h1 className="text-3xl font-bold md:text-4xl">{t('storiesPageTitle')}</h1>
              <p className="mt-1 text-gray-400">
                {loading ? '…' : t('storiesCount', { count: stories.length })}
              </p>
            </div>
            <button
              onClick={() => { setShowCreate((v) => !v); setNewTitle(''); setNewDesc(''); }}
              className={showCreate ? ACTION : PRIMARY}
            >
              {showCreate ? t('storiesCancelBtn') : t('storiesNewBtn')}
            </button>
          </div>

          {/* Create form */}
          {showCreate && (
            <form
              onSubmit={handleCreate}
              className="flex max-w-2xl flex-col gap-3 border-l-4 border-cyan-700 pl-5"
            >
              <p className="text-lg font-semibold">{t('storiesCreateSectionTitle')}</p>
              <input
                ref={titleRef}
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder={t('storiesCreateTitlePlaceholder')}
                className="w-full rounded-lg bg-gray-800 border border-gray-600 text-white px-3 py-2.5 placeholder-gray-400 focus:outline-none focus:border-cyan-500"
              />
              <textarea
                rows={2}
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder={t('storiesCreateDescPlaceholder')}
                className="w-full rounded-lg bg-gray-800 border border-gray-600 text-white px-3 py-2.5 placeholder-gray-400 focus:outline-none focus:border-cyan-500 resize-none"
              />
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={saving}
                  className={PRIMARY}
                >
                  {saving ? t('storiesCreateSubmitting') : t('storiesCreateSubmit')}
                </button>
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className={ACTION}
                >
                  {t('cancel')}
                </button>
              </div>
            </form>
          )}

          {/* Error */}
          {error && (
            <div className="rounded-xl border border-red-700/60 bg-red-950/70 px-4 py-3 text-sm text-red-200 flex items-center justify-between gap-2">
              <span>{error}</span>
              <button onClick={() => setError('')} className="text-red-400 hover:text-red-200 text-lg leading-none">×</button>
            </div>
          )}

          {/* Stories list */}
          {loading ? (
            <div className="grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3].map((i) => <CoverCardSkeleton key={i} />)}
            </div>
          ) : stories.length === 0 ? (
            <div className="flex flex-col items-start gap-4 border-t border-gray-700 pt-10">
              <h2 className="text-2xl font-bold">{t('storiesEmptyTitle')}</h2>
              <p className="max-w-md text-gray-400">{t('storiesEmptyDesc')}</p>
              <button onClick={() => setShowCreate(true)} className={PRIMARY}>{t('storiesEmptyBtn')}</button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
              {stories.map((story) => (
                <StoryCard
                  key={story.storyId}
                  story={story}
                  onDelete={handleDelete}
                  deleting={deleting}
                  hasSessions={hasSessions}
                />
              ))}
            </div>
          )}

        </div>
      </div>
    </div>
  );
}
