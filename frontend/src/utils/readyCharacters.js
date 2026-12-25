import { DEFAULT_MODEL } from './defaultModel';
import { VALID_BASE, canonicalModelUrl } from './modelUrl';
import { ROCKETBOX } from './rocketbox';

const valid = (group, name) => `${VALID_BASE}/avatars/${group}/${name}_Casual.glb`;

/**
 * Characters to start a scene with, one tap away. An author's new scene opened
 * on an empty stage, with nothing to choose but tools to make a character.
 *
 * Few on purpose: the 210 of the VALID library are one step further, under
 * "more options". These five are from it (MIT licence, a shape for each sound),
 * picked for different faces, genders and hair; which ones suit is still to be
 * checked with specialists. Named by their clothes, never by an ethnicity: that
 * is the library's label, not something to read out about a character.
 */
const PEOPLE = [
  { id: 'white-tshirt', labelKey: 'rcWhiteTshirt', model: DEFAULT_MODEL },
  { id: 'gray-tshirt', labelKey: 'rcGrayTshirt', model: valid('Black', 'Black_F_2') },
  { id: 'red-sweater', labelKey: 'rcRedSweater', model: valid('Asian', 'Asian_F_2') },
  { id: 'floral-shirt', labelKey: 'rcFloralShirt', model: valid('MENA', 'MENA_M_1') },
  { id: 'blue-shirt', labelKey: 'rcBlueShirt', model: valid('AIAN', 'AIAN_F_1') },
  { id: 'gray-polo', labelKey: 'rcGrayPolo', model: valid('White', 'White_M_1') },
].map((c) => ({ ...c, group: 'people', picture: `/characters/${c.id}.webp` }));

/**
 * People at work and children, from Rocketbox. Served by us, not by a CDN:
 * their bones and mouth shapes had to be renamed (scripts/rocketbox.mjs).
 * The clothes name them too, so the same white coat may be a doctor or a dentist.
 */
const ROCKETBOX_PEOPLE = Object.keys(ROCKETBOX).map((id) => ({
  id,
  group: id.startsWith('child-') ? 'children' : 'work',
  labelKey: `rc${id.replace(/(?:^|-)(.)/g, (_, c) => c.toUpperCase())}`,
  model: `/characters/rocketbox/${id}.glb`,
  picture: `/characters/rocketbox/${id}.webp`,
}));

export const READY_CHARACTERS = [...PEOPLE, ...ROCKETBOX_PEOPLE];

/** The headings they are shown under, in order. The first needs none. */
export const READY_GROUPS = [
  { id: 'people', labelKey: null },
  { id: 'work', labelKey: 'rcWork' },
  { id: 'children', labelKey: 'rcChildren' },
];

/** The address a scene keeps: whole, so that it works away from this page too. */
export const readyModelUrl = (character, origin) => (
  character.model.startsWith('/') ? `${origin}${character.model}` : character.model
);

/** Which of them this address is, by any of the ways a scene may write it. */
export function readyCharacter(url) {
  const address = canonicalModelUrl(url);
  if (!address) return null;
  return READY_CHARACTERS.find((c) => address === c.model || (c.model.startsWith('/') && address.endsWith(c.model))) || null;
}
