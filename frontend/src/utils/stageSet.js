import { SHOTS } from './stageFraming';

/**
 * The place a scene happens in, and the things on its stage. What each looks
 * like is in components/3d/stageShapes.js; the server repeats these ids and
 * limits (backend/utils/stageSet.js): change both.
 *
 * Few things on purpose. Videos of a lesson with displays all over the wall
 * took more of the attention of children, and more so of autistic children,
 * than with bare walls, and they learned less from it (Hanley et al., 2017).
 * So a scene has no place unless its author wants one, no wall has anything
 * written or pinned on it, and at most three things are added.
 */
export const PLACES = [
  { id: 'classroom', labelKey: 'plClassroom' },
  { id: 'playground', labelKey: 'plPlayground' },
  { id: 'cafeteria', labelKey: 'plCafeteria' },
  { id: 'home', labelKey: 'plHome' },
  { id: 'clinic', labelKey: 'plClinic' },
].map((p) => ({ ...p, picture: `/stage/${p.id}.webp` }));

/** `top`: how high something put on it stands. `small`: goes on top of what it is put over. */
export const PROPS = [
  { id: 'ball', labelKey: 'prBall', small: true },
  { id: 'blocks', labelKey: 'prBlocks', small: true },
  { id: 'books', labelKey: 'prBooks', small: true },
  { id: 'backpack', labelKey: 'prBackpack', small: true },
  { id: 'lunch', labelKey: 'prLunch', small: true },
  { id: 'table', labelKey: 'prTable', top: 0.66, reach: [0.5, 0.32] },
  { id: 'chair', labelKey: 'prChair', top: 0.42, reach: [0.2, 0.2] },
  { id: 'plant', labelKey: 'prPlant' },
].map((p) => ({ ...p, picture: `/stage/${p.id}.webp` }));

export const MAX_PROPS = 3;
export const REACH = { x: 2, zNear: 1.2, zFar: -2 };

/** Where a thing goes, in words, seen from who watches. In metres. */
export const SPOTS = [
  { id: 'left', labelKey: 'spLeft', x: -0.75, z: 0.15 },
  { id: 'right', labelKey: 'spRight', x: 0.75, z: 0.15 },
  { id: 'front', labelKey: 'spFront', x: -0.35, z: 0.6 },
  { id: 'behind', labelKey: 'spBehind', x: 0.6, z: -0.8 },
];

const known = (list, id) => list.some((p) => p.id === id);
const within = (value, least, most) => Math.round(Math.min(most, Math.max(least, Number(value) || 0)) * 100) / 100;

export const cleanProp = (p) => ({ id: p.id, x: within(p.x, -REACH.x, REACH.x), z: within(p.z, REACH.zFar, REACH.zNear) });

/** A scene as saved, as { place, props, shot }. Whatever is not known any more goes. */
export function stageFromContent(content) {
  return {
    place: known(PLACES, content?.place) ? content.place : '',
    props: (Array.isArray(content?.props) ? content.props : []).filter((p) => known(PROPS, p?.id)).slice(0, MAX_PROPS).map(cleanProp),
    shot: known(SHOTS, content?.shot) ? content.shot : '',
  };
}

/** What a scene saves: nothing at all when it has neither, as every scene before this. */
export const stageForSave = ({ place, props, shot }) => ({
  ...(place ? { place } : {}), ...(props.length ? { props } : {}), ...(shot ? { shot } : {}),
});

/** The spot a thing is on, or null when it was moved by hand. */
export const spotOf = (prop) => SPOTS.find((s) => s.x === prop.x && s.z === prop.z)?.id || null;

/** One more thing, on the first spot nobody took: two in one place hid each other. */
export function addProp(props, id) {
  if (props.length >= MAX_PROPS || !known(PROPS, id)) return props;
  const taken = props.map(spotOf);
  // What is small goes on a table that is there, which is why it was put there.
  const table = PROPS.find((p) => p.id === id).small && props.find((p) => p.id === 'table');
  const spot = table || SPOTS.find((s) => !taken.includes(s.id)) || SPOTS[0];
  return [...props, { id, x: spot.x, z: spot.z }];
}

/** How high each thing stands: on the floor, or on the table or chair under it. */
export function heights(props) {
  return props.map((p) => {
    if (!PROPS.find((q) => q.id === p.id)?.small) return 0;
    return Math.max(0, ...props.map((under) => {
      const { top, reach } = PROPS.find((q) => q.id === under.id) || {};
      return top && Math.abs(p.x - under.x) <= reach[0] && Math.abs(p.z - under.z) <= reach[1] ? top : 0;
    }));
  });
}
