import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import Icon from './Icon';
import { useSceneStore } from '../../store/useSceneStore';
import { QuestionButton, StoryMapButton } from '../story/StoryChoices';

const DEFAULT_TITLES = new Set(['untitled scene', 'untitled', 'sem título', 'sem titulo']);

function resolveSceneTitle(sceneTitlesById, sceneId) {
  const raw = String(sceneTitlesById?.[sceneId] || '').trim();
  if (!raw || DEFAULT_TITLES.has(raw.toLowerCase())) {
    return sceneId.slice(0, 8);
  }
  return raw;
}

// Touch-friendly counterpart to StoryBuilderPanel (which is desktop-only —
// its reordering is drag-based, mouse-only). Reordering here is done with
// up/down buttons instead of drag, which also works with a single tap.
export default function MobileStoryScenes() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const {
    storyScenes,
    sceneTitlesById,
    currentStoryId,
    currentSceneId,
    removeStoryScene,
    reorderStoryScenes,
  } = useSceneStore();
  const [confirmDeleteIndex, setConfirmDeleteIndex] = useState(null);

  if (!storyScenes.length) return null;

  const handleEditScene = (sceneId) => {
    const params = new URLSearchParams({ sceneId });
    if (currentStoryId) params.set('storyId', currentStoryId);
    navigate(`/editor?${params.toString()}`);
  };

  return (
    <div data-testid="mobile-story-scenes" className="md:hidden flex flex-col gap-2">
      <div className="flex items-center gap-3">
        <p className="text-sm font-semibold text-gray-200">{t('storyScenesTitle')}</p>
        <StoryMapButton />
      </div>
      <div className="flex flex-col gap-2">
        {storyScenes.map((item, index) => {
          const isPendingDelete = confirmDeleteIndex === index;
          const isActive = item.sceneId === currentSceneId;
          return (
            <div
              key={`${item.sceneId}-${index}`}
              className={`rounded-lg border p-3 flex flex-col gap-2 transition-colors ${
                isPendingDelete
                  ? 'border-red-600 bg-red-950/40'
                  : isActive
                    ? 'border-cyan-500 bg-gray-900'
                    : 'border-gray-700 bg-gray-900'
              }`}
            >
              <div className="text-sm text-gray-100 font-medium truncate flex items-center gap-1.5">
                <span>#{index + 1} {resolveSceneTitle(sceneTitlesById, item.sceneId)}</span>
              </div>

              {!isPendingDelete && <QuestionButton index={index} className="min-h-10" />}
              {isPendingDelete ? (
                <div className="flex flex-col gap-2 py-1">
                  <p className="text-xs text-red-300 text-center">{t('removeSceneConfirm')}</p>
                  <div className="flex gap-2">
                    <button
                      onClick={() => { removeStoryScene(index); setConfirmDeleteIndex(null); }}
                      className="flex-1 py-1.5 rounded bg-red-600 hover:bg-red-500 text-xs text-white font-medium"
                    >
                      {t('removeBtn')}
                    </button>
                    <button
                      onClick={() => setConfirmDeleteIndex(null)}
                      className="flex-1 py-1.5 rounded bg-gray-600 hover:bg-gray-500 text-xs text-white"
                    >
                      {t('cancel')}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex gap-1.5">
                  <button
                    onClick={() => reorderStoryScenes(index, index - 1)}
                    disabled={index === 0}
                    title={t('moveSceneUp')}
                    className="grid h-10 w-10 place-items-center rounded-md border border-gray-600 hover:bg-gray-700 disabled:opacity-30 disabled:pointer-events-none text-gray-200"
                  >
                    <Icon name="chevron-up" className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => reorderStoryScenes(index, index + 1)}
                    disabled={index === storyScenes.length - 1}
                    title={t('moveSceneDown')}
                    className="grid h-10 w-10 place-items-center rounded-md border border-gray-600 hover:bg-gray-700 disabled:opacity-30 disabled:pointer-events-none text-gray-200"
                  >
                    <Icon name="chevron-down" className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => handleEditScene(item.sceneId)}
                    title={t('editSceneTitle')}
                    className="ml-auto min-h-10 px-3 rounded-md border border-gray-600 hover:bg-gray-700 text-sm text-gray-200 flex items-center gap-1.5"
                  >
                    <Icon name="edit" className="w-3.5 h-3.5" /> {t('editSceneTitle')}
                  </button>
                  <button
                    onClick={() => setConfirmDeleteIndex(index)}
                    title={t('removeFromStoryTitle')}
                    className="grid h-10 w-10 place-items-center rounded-md border border-gray-600 text-red-300 hover:bg-gray-700"
                  >
                    <Icon name="close" className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
