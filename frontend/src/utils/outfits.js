/**
 * What is worn over the clothes and on the head in /teste/avatar, all made here
 * (utils/coat.js, utils/headwear.js). The clothes themselves are in utils/human.js.
 */
const drawn = (list) => list.map((c) => ({ ...c, picture: `/characters/parts/${c.labelKey.slice(2).toLowerCase()}.webp` }));
export const OVERS = drawn([
  { id: 'coat', labelKey: 'amOverCoat' },
  { id: 'labcoat', labelKey: 'amOverLab' },
]);
export const HEADWEAR = drawn([
  { id: 'hijab', labelKey: 'amHeadHijab' },
  { id: 'turban', labelKey: 'amHeadTurban' },
  { id: 'scarf', labelKey: 'amHeadScarf' },
]);

