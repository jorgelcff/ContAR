import { useTranslation } from 'react-i18next';
import { READY_CHARACTERS, READY_GROUPS, readyCharacter, readyModelUrl } from '../../utils/readyCharacters';

/** The characters that are ready to use, as pictures to tap. */
export default function ReadyCharacters({ current = '', onSelect }) {
  const { t } = useTranslation();
  const chosen = readyCharacter(current)?.id;
  return (
    <div data-testid="ready-characters" className="flex flex-col gap-3">
      {READY_GROUPS.map((group) => (
        <section key={group.id} aria-label={t(group.labelKey || 'rcTitle')} className="flex flex-col gap-2">
          {group.labelKey && <h3 className="text-xs font-semibold text-gray-300">{t(group.labelKey)}</h3>}
          <ul className="grid grid-cols-3 gap-2">
            {READY_CHARACTERS.filter((c) => c.group === group.id).map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  aria-pressed={chosen === c.id}
                  onClick={() => onSelect(readyModelUrl(c, window.location.origin))}
                  className={`flex h-full w-full flex-col overflow-hidden rounded-lg border-2 text-center ${chosen === c.id ? 'border-gray-100 bg-gray-700' : 'border-gray-600 hover:bg-gray-700'}`}
                >
                  <img src={c.picture} alt="" width="192" height="192" loading="lazy" className="aspect-square w-full bg-gray-900 object-cover" />
                  <span className="px-1 py-1.5 text-xs font-medium leading-tight text-gray-200">{t(c.labelKey)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
