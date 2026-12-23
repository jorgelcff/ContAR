import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { recorder } from '../../store/useRecording';
import { leavePlay } from '../../api/playApi';
import { getPlayAccess } from '../../utils/playAccess';

/**
 * Ends a recording when its story leaves the screen.
 *
 * One place that watches the address, rather than each player cleaning up after
 * itself: the danger is a recording that outlives its child, and the next
 * person's visit being written down under the wrong code.
 */
export default function RecordingGuard() {
  const { pathname, search } = useLocation();
  const params = new URLSearchParams(search);
  const place = `${pathname}?${params.get('mode') || ''}`;
  const arStory = pathname === '/ar' ? params.get('storyId') : '';
  const cameFrom = useRef(place);

  useEffect(() => {
    const moved = cameFrom.current !== place;
    cameFrom.current = place;
    // A mediated session's access goes as soon as its story is off the screen:
    // whoever uses the device next is someone else.
    const access = getPlayAccess();
    if (access && pathname !== `/story/${access.storyId}` && arStory !== access.storyId && pathname !== '/m') leavePlay();
    const { status, storyId } = recorder.state;
    if (status === 'off') return;
    const onStage = pathname === `/story/${storyId}` || arStory === storyId;
    // Arriving is how it begins; moving on from there is how it ends.
    if (!onStage || (moved && status !== 'armed')) recorder.leave();
  }, [place, pathname, arStory]);

  useEffect(() => {
    // A reload is a leaving too: the access lives in memory, and the code is spent.
    const leave = () => { recorder.leave(); leavePlay(); };
    window.addEventListener('pagehide', leave);
    return () => window.removeEventListener('pagehide', leave);
  }, []);

  return null;
}
