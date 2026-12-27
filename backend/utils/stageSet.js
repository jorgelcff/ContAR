/**
 * The place a scene happens in and the things on its stage, as ids: the shapes
 * are the browser's (frontend/src/utils/stageSet.js, same ids and limits:
 * change both). Left out of the document when there are none.
 */
const PLACES = ['classroom', 'playground', 'cafeteria', 'home', 'clinic'];
const PROPS = ['ball', 'blocks', 'books', 'backpack', 'lunch', 'table', 'chair', 'plant'];
// How close the characters are seen (frontend/src/utils/stageFraming.js, SHOTS).
const SHOTS = ['waist', 'face'];
const MAX_PROPS = 3;
const REACH = { x: 2, zNear: 1.2, zFar: -2 };

const within = (value, least, most) => Math.round(Math.min(most, Math.max(least, Number(value) || 0)) * 100) / 100;

function sanitizeStage(content) {
  const props = (Array.isArray(content?.props) ? content.props : [])
    .filter((p) => PROPS.includes(p?.id)).slice(0, MAX_PROPS)
    .map((p) => ({ id: p.id, x: within(p.x, -REACH.x, REACH.x), z: within(p.z, REACH.zFar, REACH.zNear) }));
  return { place: PLACES.includes(content?.place) ? content.place : '', props, shot: SHOTS.includes(content?.shot) ? content.shot : '' };
}

module.exports = { PLACES, PROPS, SHOTS, MAX_PROPS, REACH, sanitizeStage };
