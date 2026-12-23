import { useSyncExternalStore } from 'react';
import { getPlayAccess, subscribePlayAccess } from '../utils/playAccess';

/** The mediated session's access on this device, or null: utils/playAccess.js. */
export const usePlayAccess = () => useSyncExternalStore(subscribePlayAccess, getPlayAccess);
