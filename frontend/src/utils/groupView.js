/** What each state of a child's permission is called (backend/utils/groupData.js, statusOf). */
export const STATUS_LABELS = {
  waiting: 'childWaiting',
  to_confirm: 'childToConfirm',
  active: 'participantActive',
  withdrawn: 'participantStopped',
  outdated: 'participantOldTerm',
};

const ID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi;

/**
 * The story in a pasted link: the player's, the AR's (?storyId=) or a bare id.
 * The last id wins: an address can carry others before it.
 */
export const storyIdFrom = (pasted) => String(pasted || '').match(ID)?.at(-1).toLowerCase() || '';

/** The code after the #, which browsers never send to a server. */
export const codeFromHash = (hash) => {
  try { return decodeURIComponent(String(hash || '').replace(/^#/, '')).slice(0, 40); } catch { return ''; }
};
