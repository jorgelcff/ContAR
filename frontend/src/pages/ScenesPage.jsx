import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Header from '../components/ui/Header';
import Icon from '../components/ui/Icon';
import CoverCard, { CoverCardSkeleton } from '../components/ui/CoverCard';
import { listScenes, deleteScene, sceneCoverUrl } from '../api/sceneApi';
import { timeAgo } from '../utils/timeAgo';
import { useSceneStore } from '../store/useSceneStore';
import { givenTitle } from '../utils/sceneLabel';
import { useTranslation } from 'react-i18next';

const PRIMARY = 'inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg bg-cyan-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-cyan-600';

export default function ScenesPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [scenes, setScenes]   = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState('');
  const [deleting, setDeleting] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await listScenes();
      setScenes(data?.scenes || []);
    } catch (err) {
      setError(err?.response?.data?.error || err.message || t('scenesErrorLoad'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  const handleNewScene = () => {
    useSceneStore.getState().resetSceneForNew();
    navigate('/editor');
  };

  const handleDelete = async (sceneId, scene) => {
    if (!window.confirm(t('scenesDeleteConfirm', { title: givenTitle(scene.metadata?.title) || t('epUntitledScene') }))) return;
    setDeleting(sceneId);
    try {
      await deleteScene(sceneId);
      setScenes((prev) => prev.filter((s) => s.sceneId !== sceneId));
    } catch (err) {
      setError(err?.response?.data?.error || t('scenesErrorDelete'));
    } finally {
      setDeleting(null);
    }
  };

  useEffect(() => { load(); }, [load]);

  return (
    <div className="flex flex-col h-dvh bg-gray-900 text-white overflow-hidden">
      <Header />
      <div className="flex-1 overflow-y-auto">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-8 md:px-8">

        <div className="flex items-end justify-between gap-3">
          <div>
            <h1 className="text-3xl font-bold md:text-4xl">{t('scenesPageTitle')}</h1>
            <p className="mt-1 text-gray-400">{t('scenesSubtitle')}</p>
          </div>
          <button onClick={handleNewScene} className={PRIMARY}>{t('scenesNewBtn')}</button>
        </div>

        {error && (
          <div className="rounded-xl border border-red-700/60 bg-red-950/70 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => <CoverCardSkeleton key={i} />)}
          </div>
        ) : scenes.length === 0 ? (
          <div className="flex flex-col items-start gap-4 border-t border-gray-700 pt-10">
            <h2 className="text-2xl font-bold">{t('scenesEmptyTitle')}</h2>
            <p className="max-w-md text-gray-400">{t('scenesEmptyDesc')}</p>
            <button onClick={handleNewScene} className={PRIMARY}>{t('scenesEmptyBtn')}</button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {scenes.map((scene) => {
              const id = encodeURIComponent(scene.sceneId);
              return (
                <CoverCard
                  key={scene.sceneId}
                  id={scene.sceneId}
                  title={givenTitle(scene.metadata?.title) || t('epUntitledScene')}
                  cover={sceneCoverUrl(scene.sceneId, scene.thumbnailAt)}
                  to={`/editor?sceneId=${id}`}
                  menu={[{
                    label: t('delete'), icon: 'trash', danger: true,
                    disabled: deleting === scene.sceneId,
                    onSelect: () => handleDelete(scene.sceneId, scene),
                  }]}
                  actions={(
                    <Link
                      to={`/scene/${id}`}
                      target="_blank" rel="noopener noreferrer"
                      className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-gray-600 px-3.5 text-sm font-medium text-gray-200 transition-colors hover:bg-gray-800"
                    >
                      <Icon name="play" className="h-4 w-4" /> {t('scenesCardView')}
                    </Link>
                  )}
                >
                  <p>{t('scenesCardEdited', { time: timeAgo(scene.updatedAt, i18n.language) })}</p>
                </CoverCard>
              );
            })}
          </div>
        )}
      </div>
      </div>
    </div>
  );
}
