import '../../i18nStage';
import { useTranslation } from 'react-i18next';
import { FACES } from '../../utils/faceMood';

/**
 * The feeling on a character's face, chosen by looking at one. Shown on one
 * same person, so that what tells two apart is only the face.
 *
 * @param moods  which ones this character's face can show; null while unknown.
 * @param label, noneLabel  for a line of a dialogue, whose own none is another.
 */
export default function FacePicker({ value, onChange, moods, label, noneLabel }) {
  const { t } = useTranslation();
  const none = Array.isArray(moods) && moods.length === 0;
  const can = (id) => !id || id === 'neutral' || !moods || moods.includes(id);
  return (
    <div className="flex flex-col gap-2" role="group" aria-label={label || t('fcTitle')}>
      {!label && <span className="text-sm font-semibold text-gray-200">{t('fcTitle')}</span>}
      {none ? <p className="text-xs text-gray-400">{t('fcNone')}</p> : (
        <>
          <button
            type="button" aria-pressed={!value} onClick={() => onChange('')}
            className={`min-h-10 rounded-lg px-3 text-left text-sm font-medium pointer-coarse:min-h-11 ${value ? 'bg-gray-700 text-gray-200 hover:bg-gray-600' : 'bg-gray-200 text-gray-900'}`}
          >
            {noneLabel || t('fcPose')}
          </button>
          <div className="grid grid-cols-3 gap-2">
            {FACES.map((f) => (
              <button
                key={f.id} type="button" aria-pressed={value === f.id} disabled={!can(f.id)} onClick={() => onChange(f.id)}
                className={`flex flex-col overflow-hidden rounded-lg border text-center text-xs font-medium transition-colors disabled:opacity-40 ${
                  value === f.id ? 'border-gray-200 bg-gray-200 text-gray-900' : 'border-gray-600 bg-gray-800 text-gray-200 enabled:hover:border-gray-400'
                }`}
              >
                <img src={f.picture} alt="" width="160" height="140" loading="lazy" className="aspect-[8/7] w-full object-cover" />
                <span className="px-0.5 py-1.5">{t(f.labelKey)}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
