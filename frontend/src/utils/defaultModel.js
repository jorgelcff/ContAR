/**
 * The character ContAR offers when there is none: a guest's first scene, the
 * second character's default, and AR with no avatar chosen.
 *
 * It has a shape for each sound, eyes and teeth; the one before it,
 * /default_model.glb, has none of the three, and its mouth can only be opened
 * by pulling the chin down (utils/syntheticJaw.js). That file stays where it
 * is: scenes made with it store its address, and must not change character.
 */
export const DEFAULT_MODEL = '/default_avatar.glb';

/** Either of the two that come with ContAR, by path or full address. */
export const isDefaultModel = (url) => /(^|\/)default_(avatar|model)\.glb$/i.test(String(url || ''));
