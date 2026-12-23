import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { sceneCoverUrl } from '../../api/sceneApi';
import './player.css';

/**
 * "Scene 2 of 5", with a picture of each: where the story is, how much is left
 * and what is coming. Knowing that beforehand is what makes a story
 * predictable. Each picture also goes to its scene.
 *
 * @param playback  what usePlayback returned.
 * @param onHeight  told how many pixels it takes, for whatever is behind it.
 * @param slim  only the marks, for full screen, where the picture is the point.
 */
export default function SceneSteps({ playback, slim = false, className = '', onHeight }) {
  const { t } = useTranslation();
  const { scenes, index, progress, goTo, steps, goToStep } = playback;
  const listRef = useRef(null);
  const navRef = useRef(null);
  // A branching story shows the way taken, then a mark for each scene still
  // possibly ahead; a linear one is its list. Only scenes already seen can be
  // gone back to: ahead depends on the answers.
  const marks = steps
    ? [
      ...steps.visited.map((position, step) => ({ position, step, seen: true })),
      ...Array.from({ length: Math.max(0, (steps.total ?? 0) - steps.visited.length) }, () => ({ ahead: true })),
    ]
    : scenes.map((_, position) => ({ position, step: position, seen: true }));
  const here = steps ? steps.visited.length - 1 : index;
  const total = marks.length;
  const label = (current) => {
    if (!steps) return t('playerSceneOf', { current, total });
    return steps.total === null ? t('playerSceneAt', { current }) : t('playerSceneOfUpTo', { current, total: steps.total });
  };

  // A long story does not fit: keep the current scene in view. Scrolled by
  // hand, because scrollIntoView would move the page as well.
  useEffect(() => {
    const list = listRef.current;
    const item = list?.children[here];
    if (item) list.scrollLeft = item.offsetLeft - (list.clientWidth - item.clientWidth) / 2;
  }, [here, slim]);

  useEffect(() => {
    const nav = navRef.current;
    if (!onHeight || !nav) return undefined;
    // To its bottom edge: the gap above it is just as taken.
    const observer = new ResizeObserver(() => onHeight(nav.offsetTop + nav.offsetHeight));
    observer.observe(nav);
    return () => observer.disconnect();
  }, [onHeight, total]);

  if (!total) return null;
  return (
    <nav
      ref={navRef}
      aria-label={t('playerScenes')}
      className={`passos ${slim ? 'passos-finos' : ''} ${className}`}
      onClick={(e) => e.stopPropagation()}
    >
      <p>{label(here + 1)}</p>
      <ol ref={listRef}>
        {marks.map((mark, i) => {
          const fill = i < here ? 1 : i === here ? progress / 100 : 0;
          if (mark.ahead) {
            return (
              <li key={`ahead-${i}`} aria-hidden="true">
                <span className="passo-adiante">
                  <span className="passo-foto">{i + 1}</span>
                  <i><b style={{ transform: 'scaleX(0)' }} /></i>
                </span>
              </li>
            );
          }
          const scene = scenes[mark.position];
          return (
            <li key={`${scene?.sceneId}-${i}`}>
              <button
                type="button"
                aria-label={label(i + 1)}
                aria-current={i === here ? 'step' : undefined}
                onClick={() => (steps ? goToStep(mark.step) : goTo(mark.position))}
              >
                <Thumbnail number={i + 1} src={sceneCoverUrl(scene?.sceneId, scene?.thumbnailAt)} />
                <i><b style={{ transform: `scaleX(${fill})` }} /></i>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

// A scene never opened in the editor has no picture yet; its number will do.
function Thumbnail({ number, src }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="passo-foto">
      {src && !failed ? <img src={src} alt="" onError={() => setFailed(true)} /> : number}
    </span>
  );
}
