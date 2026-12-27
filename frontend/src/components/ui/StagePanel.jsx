import '../../i18nStage';
import { useTranslation } from 'react-i18next';
import Icon from './Icon';
import { useSceneStore } from '../../store/useSceneStore';
import { SHOTS } from '../../utils/stageFraming';
import { MAX_PROPS, PLACES, PROPS, REACH, SPOTS, spotOf } from '../../utils/stageSet';

const HEADING = 'text-sm font-semibold text-gray-200';
const CARD = 'flex flex-col overflow-hidden rounded-lg border text-center text-xs font-medium transition-colors disabled:opacity-40';
const chip = (selected) => `rounded-lg px-3 py-1.5 text-sm font-medium transition-colors pointer-coarse:min-h-11 ${
  selected ? 'bg-gray-200 text-gray-900' : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
}`;

/** How close the scene is seen, where it happens, and up to three things on its stage. */
export default function StagePanel() {
  const { t } = useTranslation();
  const { place, props, shot, setShot, setPlace, addProp, moveProp, removeProp } = useSceneStore();
  const full = props.length >= MAX_PROPS;

  return (
    <>
      <div className="flex flex-col gap-1.5" role="group" aria-label={t('shTitle')}>
        <span className={HEADING}>{t('shTitle')}</span>
        <p className="text-xs text-gray-400">{t('shHint')}</p>
        <div className="grid grid-cols-3 gap-2">
          {[{ id: '', labelKey: 'shWhole', picture: '/stage/shot-whole.webp' }, ...SHOTS].map((s) => (
            <button
              key={s.id} type="button" aria-pressed={shot === s.id} onClick={() => setShot(s.id)}
              className={`${CARD} ${shot === s.id ? 'border-gray-200 bg-gray-200 text-gray-900' : 'border-gray-600 bg-gray-800 text-gray-200 hover:border-gray-400'}`}
            >
              <img src={s.picture} alt="" width="160" height="160" loading="lazy" className="aspect-square w-full object-cover" />
              <span className="px-1 py-1.5">{t(s.labelKey)}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-1.5" role="group" aria-label={t('plTitle')}>
        <span className={HEADING}>{t('plTitle')}</span>
        <p className="text-xs text-gray-400">{t('plArHint')}</p>
        <div className="grid grid-cols-3 gap-2">
          {[{ id: '', labelKey: 'plNone' }, ...PLACES].map((p) => (
            <button
              key={p.id} type="button" aria-pressed={place === p.id} onClick={() => setPlace(p.id)}
              className={`${CARD} ${place === p.id ? 'border-gray-200 bg-gray-200 text-gray-900' : 'border-gray-600 bg-gray-800 text-gray-200 hover:border-gray-400'}`}
            >
              {p.picture
                ? <img src={p.picture} alt="" width="160" height="110" loading="lazy" className="aspect-[16/11] w-full object-cover" />
                // The stage as it is without one: dark, with nothing on it.
                : <span className="aspect-[16/11] w-full bg-[#1b1a2e]" />}
              <span className="px-1 py-1.5">{t(p.labelKey)}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-1.5" role="group" aria-label={t('prTitle')}>
        <span className={HEADING}>{t('prTitle')}</span>
        <p className="text-xs text-gray-400">{t('prHint', { max: MAX_PROPS })}</p>
        <div className="grid grid-cols-4 gap-2">
          {PROPS.map((p) => (
            <button
              key={p.id} type="button" disabled={full} onClick={() => addProp(p.id)} aria-label={t('prAdd', { name: t(p.labelKey) })}
              className={`${CARD} border-gray-600 bg-gray-800 text-gray-200 enabled:hover:border-gray-400`}
            >
              <img src={p.picture} alt="" width="110" height="110" loading="lazy" className="aspect-square w-full object-contain" />
              <span className="px-0.5 pb-1.5">{t(p.labelKey)}</span>
            </button>
          ))}
        </div>
        {props.map((prop, i) => {
          const name = t(PROPS.find((p) => p.id === prop.id).labelKey);
          return (
            // The same thing can be there twice, so its place in the list is all that tells them apart.
            <div key={i} role="group" aria-label={name} className="flex flex-col gap-2 rounded-lg border border-gray-700 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-gray-200">{name}</span>
                <button type="button" onClick={() => removeProp(i)} aria-label={t('prRemove', { name })}
                  className="grid h-9 w-9 place-items-center rounded-lg text-gray-300 hover:bg-gray-700 pointer-coarse:h-11 pointer-coarse:w-11">
                  <Icon name="trash" className="h-4 w-4" />
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {SPOTS.map((s) => (
                  <button key={s.id} type="button" aria-pressed={spotOf(prop) === s.id} onClick={() => moveProp(i, { x: s.x, z: s.z })} className={chip(spotOf(prop) === s.id)}>
                    {t(s.labelKey)}
                  </button>
                ))}
              </div>
              {[['x', 'prAcross', -REACH.x, REACH.x], ['z', 'prDepth', REACH.zFar, REACH.zNear]].map(([axis, label, min, max]) => (
                <label key={axis} className="flex items-center gap-3 text-xs text-gray-300">
                  <span className="w-24 shrink-0">{t(label)}</span>
                  <input type="range" min={min} max={max} step={0.05} value={prop[axis]} className="min-w-0 flex-1"
                    onChange={(e) => moveProp(i, { [axis]: Number(e.target.value) })} />
                </label>
              ))}
            </div>
          );
        })}
      </div>
    </>
  );
}
