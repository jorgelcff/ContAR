import React, { useRef, useState } from 'react';
import { normalizeAdvanceOn, ADVANCE_ON_NARRATION } from '../../utils/sceneAdvance';
import { MARKER_AR_ENABLED } from '../../utils/features';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import Icon from './Icon';
import { useSceneStore } from '../../store/useSceneStore';
import StoryScriptButton from '../story/StoryScriptButton';
import { QuestionButton, StoryMapButton } from '../story/StoryChoices';

const DEFAULT_TITLES = new Set(['untitled scene', 'untitled', 'sem título', 'sem titulo']);

function resolveSceneTitle(sceneTitlesById, sceneId) {
  const raw = String(sceneTitlesById?.[sceneId] || '').trim();
  if (!raw || DEFAULT_TITLES.has(raw.toLowerCase())) {
    return sceneId.slice(0, 8);
  }
  return raw;
}

export default function StoryBuilderPanel({ onAddScene, onDuplicateScene, isAddingScene }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const {
    storyScenes,
    sceneTitlesById,
    currentStoryId,
    currentSceneId,
    updateStoryScene,
    removeStoryScene,
    reorderStoryScenes
  } = useSceneStore();
  const dragIndexRef = useRef(-1);
  const [confirmDeleteIndex, setConfirmDeleteIndex] = useState(null);

  const handleEditScene = (sceneId) => {
    const params = new URLSearchParams({ sceneId });
    if (currentStoryId) params.set('storyId', currentStoryId);
    navigate(`/editor?${params.toString()}`);
  };

  const handleDeleteClick = (index) => setConfirmDeleteIndex(index);
  const handleDeleteConfirm = () => {
    if (confirmDeleteIndex !== null) removeStoryScene(confirmDeleteIndex);
    setConfirmDeleteIndex(null);
  };
  const handleDeleteCancel = () => setConfirmDeleteIndex(null);

  return (
    <section className="shrink-0 border-t border-gray-700 bg-gray-900 px-4 pt-3 pb-2 hidden md:block">
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center gap-3">
          <p className="text-sm font-semibold text-gray-200">{t('storyScenesTitle')}</p>
          <StoryMapButton />
          <StoryScriptButton />
        </div>

        {storyScenes.length === 0 && (
          <p className="text-xs text-gray-400">{t('noStoryScenes')}</p>
        )}

        {/* Right-edge fade hints that the row scrolls horizontally when the
            cards overflow; cards keep their full width so they never get
            cramped, and a scroll-snap makes the swipe feel intentional. */}
        <div className="relative">
          <div className="flex gap-3 overflow-x-auto pb-2 pr-6">
          {storyScenes.map((item, index) => {
            const isPendingDelete = confirmDeleteIndex === index;
            const isActive = item.sceneId === currentSceneId;
            return (
              <div
                key={`${item.sceneId}-${index}`}
                // A fixed 288px in a horizontal strip: anything added to a row
                // in here has to be measured against this box, not the
                // viewport. The hook is so a test can find it exactly.
                data-scene-card
                className={`w-72 min-w-72  rounded-lg border p-2.5 flex flex-col gap-2 transition-colors ${
                  isPendingDelete
                    ? 'border-red-600 bg-red-950/40'
                    : isActive
                      ? 'border-cyan-500 bg-gray-800'
                      : 'border-gray-700 bg-gray-800'
                }`}
                draggable={!isPendingDelete}
                onDragStart={() => { dragIndexRef.current = index; }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const from = dragIndexRef.current;
                  const to = index;
                  if (from < 0 || from === to) return;
                  reorderStoryScenes(from, to);
                  dragIndexRef.current = -1;
                }}
              >
                <div className="flex items-center gap-1">
                  <span
                    className="min-w-0 flex-1 truncate text-sm font-medium text-gray-100"
                    aria-current={isActive ? 'true' : undefined}
                    title={isActive ? t('storySceneEditing') : undefined}
                  >
                    {index + 1}. {resolveSceneTitle(sceneTitlesById, item.sceneId)}
                  </span>
                  {!isPendingDelete && (
                    <>
                      <button
                        onClick={() => handleEditScene(item.sceneId)}
                        className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-gray-300 transition-colors hover:bg-gray-700 hover:text-white disabled:opacity-40"
                        title={t('editSceneTitle')}
                      >
                        <Icon name="edit" className="h-4 w-4" />
                      </button>
                      {/* Eleven scenes that differ only in their line used to
                          mean rebuilding the avatar, pose and pacing eleven
                          times. The copy lands right after its original. */}
                      <button
                        onClick={() => onDuplicateScene?.(index)}
                        disabled={isAddingScene}
                        className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-gray-300 transition-colors hover:bg-gray-700 hover:text-white disabled:opacity-40"
                        title={t('duplicateSceneTitle')}
                        aria-label={t('duplicateSceneTitle')}
                      >
                        <Icon name="copy" className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => handleDeleteClick(index)}
                        className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-gray-300 transition-colors hover:bg-gray-700 hover:text-white disabled:opacity-40"
                        title={t('removeFromStoryTitle')}
                      >
                        <Icon name="close" className="h-4 w-4" />
                      </button>
                    </>
                  )}
                </div>

                {isPendingDelete ? (
                  <div className="flex flex-col gap-2 py-1">
                    <p className="text-xs text-red-300 text-center">{t('removeSceneConfirm')}</p>
                    <div className="flex gap-2">
                      <button
                        onClick={handleDeleteConfirm}
                        className="flex-1 py-1.5 rounded bg-red-600 hover:bg-red-500 text-xs text-white font-medium"
                      >
                        {t('removeBtn')}
                      </button>
                      <button
                        onClick={handleDeleteCancel}
                        className="flex-1 py-1.5 rounded bg-gray-600 hover:bg-gray-500 text-xs text-white"
                      >
                        {t('cancel')}
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <input
                      type="text"
                      value={item.transitionText}
                      onChange={(e) => updateStoryScene(index, 'transitionText', e.target.value)}
                      placeholder={t('transitionText')}
                      className="w-full rounded-md border border-gray-600 bg-gray-900 text-white text-xs px-2 py-1.5 placeholder-gray-400 focus:outline-none focus:border-cyan-500"
                    />
                    {/* What happens at the end of the scene: a question, or where it goes. */}
                    <QuestionButton index={index} />
                    {/* Marker AR is switched off — see utils/features.js. */}
                    {MARKER_AR_ENABLED && (
                      <input
                        type="text"
                        value={item.markerUrl || ''}
                        onChange={(e) => updateStoryScene(index, 'markerUrl', e.target.value)}
                        placeholder={t('markerUrlPlaceholder')}
                        className="w-full rounded-md border border-gray-600 bg-gray-900 text-white text-xs px-2 py-1.5 placeholder-gray-400 focus:outline-none focus:border-cyan-500"
                      />
                    )}
                    {/* The fixed 288px of the card has to hold this row: the
                        select gives way, the seconds do not. */}
                    <div className="flex items-center gap-2">
                      <label className="flex min-w-0 flex-1 items-center gap-2">
                        <span className="shrink-0 text-xs text-gray-400">{t('advanceOnLabel')}</span>
                        <select
                          value={normalizeAdvanceOn(item.advanceOn)}
                          onChange={(e) => updateStoryScene(index, 'advanceOn', e.target.value)}
                          className="min-w-0 flex-1 rounded-md border border-gray-600 bg-gray-900 px-2 py-1.5 text-xs text-white focus:border-cyan-500 focus:outline-none"
                        >
                          <option value="time">{t('advanceOnTime')}</option>
                          <option value="narration">{t('advanceOnNarration')}</option>
                        </select>
                      </label>
                      {/* Shown in both modes, because it governs the scene in
                          both. "Lasts as long as the narration" was hidden
                          next to a hidden seconds box, and a scene with no
                          narration has no narration to last as long as — it
                          held for these seconds, which the author could
                          neither see nor change without switching the mode.
                          The dropdown beside it already names the mode, so
                          only the hint has to change. */}
                      <input
                        type="number"
                        min={0}
                        value={item.durationSeconds}
                        onChange={(e) => updateStoryScene(index, 'durationSeconds', e.target.value)}
                        placeholder={t('durationSeconds')}
                        title={normalizeAdvanceOn(item.advanceOn) === ADVANCE_ON_NARRATION
                          ? t('durationSecondsFallback')
                          : t('durationSeconds')}
                        className="w-14 shrink-0 rounded-md border border-gray-600 bg-gray-900 text-white text-xs px-2 py-1.5 placeholder-gray-400 focus:outline-none focus:border-cyan-500"
                      />
                    </div>
                  </>
                )}
              </div>
            );
          })}

          {/* Add new scene card */}
          {onAddScene && (
            <button
              onClick={onAddScene}
              disabled={isAddingScene}
              className={`w-40 min-w-40 rounded-lg border border-dashed flex flex-col items-center justify-center gap-2 transition-colors min-h-22 ${
                isAddingScene
                  ? 'border-gray-700 bg-transparent cursor-wait opacity-50'
                  : 'border-gray-600 hover:border-cyan-500 bg-transparent hover:bg-cyan-950/20 cursor-pointer'
              }`}
            >
              <Icon name="plus" className={`w-6 h-6 ${isAddingScene ? 'animate-spin' : 'text-gray-500'}`} />
              <span className="px-2 text-sm text-gray-300">{isAddingScene ? '…' : t('storyAddScene')}</span>
            </button>
          )}
          </div>
          {storyScenes.length > 1 && (
            <div className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-linear-to-l from-gray-900 to-transparent rounded-r-lg" />
          )}
        </div>
      </div>
    </section>
  );
}
