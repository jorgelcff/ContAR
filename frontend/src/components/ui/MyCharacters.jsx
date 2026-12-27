import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Icon from './Icon';
import { listAvaturnAvatars, listCharacters, removeCharacter, sceneCoverUrl, AVATURN_USER_ID_KEY } from '../../api/sceneApi';
import { useAuth } from '../../auth/AuthContext';
import { canonicalModelUrl, validCharacter } from '../../utils/modelUrl';

const avaturnUrl = (a) => a?.url || a?.modelUrl || a?.glbUrl || '';

function Picture({ character }) {
  // The scene's photo first: it is the character as this author uses it.
  const [failed, setFailed] = useState(0);
  const sources = [
    character.cover && sceneCoverUrl(character.cover.sceneId, character.cover.thumbnailAt),
    character.thumbUrl || validCharacter(character.url)?.thumbUrl,
  ].filter(Boolean);
  if (failed >= sources.length) return <Icon name="avatar" className="h-10 w-10 text-gray-500" />;
  return (
    <img src={sources[failed]} alt="" loading="lazy" onError={() => setFailed((n) => n + 1)} className="h-full w-full object-cover" />
  );
}

/** Characters the author uploaded, picked or used in a scene, ready to use again. */
export default function MyCharacters({ onSelect, onAdjust }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [characters, setCharacters] = useState(null);
  const [avaturn, setAvaturn] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) return undefined;
    let active = true;
    listCharacters()
      .then((list) => { if (active) setCharacters(list); })
      .catch(() => { if (active) setError(t('mcError')); });
    // Avaturn keeps its own list, with characters never brought into a scene.
    // It is a second service: when it does not answer, the rest still shows.
    const avaturnUserId = user.avaturnUserId || localStorage.getItem(AVATURN_USER_ID_KEY)
      || String(import.meta.env.VITE_AVATURN_USER_ID || '').trim();
    if (avaturnUserId) {
      listAvaturnAvatars(avaturnUserId)
        .then((data) => { if (active) setAvaturn((data?.avatars || []).filter(avaturnUrl)); })
        .catch(() => {});
    }
    return () => { active = false; };
  }, [user, t]);

  const nameOf = (c) => c.name || validCharacter(c.url)?.name || (c.sceneTitle ? t('mcFromScene', { title: c.sceneTitle }) : t('mcUnnamed'));

  const remove = async (character) => {
    if (!window.confirm(t('mcRemoveConfirm', { name: nameOf(character) }))) return;
    setError('');
    try {
      await removeCharacter(character.id);
      setCharacters((list) => list.filter((c) => c.id !== character.id));
    } catch {
      setError(t('mcRemoveError'));
    }
  };

  if (!user) return <p className="p-6 text-center text-sm text-gray-300">{t('mcGuest')}</p>;

  return (
    <div className="flex h-full flex-col gap-5 overflow-y-auto p-4">
      <p className="text-sm text-gray-300">{t('mcIntro')}</p>
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      {!characters && !error && (
        <div role="status" aria-label={t('mcLoading')} className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-cyan-400 border-t-transparent" />
      )}
      {characters?.length === 0 && <p className="py-6 text-center text-sm text-gray-300">{t('mcEmpty')}</p>}
      {characters?.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {characters.map((c) => (
            <li key={c.id} className="relative overflow-hidden rounded-xl border border-gray-700 bg-gray-800">
              <button
                type="button"
                onClick={() => onSelect(canonicalModelUrl(c.url), { name: c.name, source: c.source, thumbUrl: c.thumbUrl })}
                className="flex w-full flex-col text-left transition-colors hover:bg-gray-700"
              >
                <span className="flex aspect-square w-full items-center justify-center overflow-hidden bg-gray-900"><Picture character={c} /></span>
                <span className="flex w-full flex-col gap-0.5 p-2 pr-11">
                  <span className="truncate text-sm font-medium text-gray-100">{nameOf(c)}</span>
                  <span className="text-xs text-gray-400">{t('mcScenes', { count: c.scenes })}</span>
                </span>
              </button>
              {c.look && onAdjust && (
                <button type="button" onClick={() => onAdjust(c)} aria-label={t('mkAdjustNamed', { name: nameOf(c) })} title={t('mkAdjustNamed', { name: nameOf(c) })}
                  className="absolute right-1 top-1 flex h-11 w-11 items-center justify-center rounded-lg bg-gray-900/80 text-gray-100 hover:bg-gray-900">
                  <Icon name="edit" className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => remove(c)}
                aria-label={t('mcRemove', { name: nameOf(c) })}
                className="absolute bottom-0 right-0 flex h-11 w-11 items-center justify-center text-gray-400 hover:text-white"
              >
                <Icon name="close" className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {avaturn.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold text-gray-200">{t('mcAvaturn')}</h3>
          <div className="flex flex-wrap gap-2">
            {avaturn.map((a, i) => (
              <button
                key={a.id || a.avatarId || avaturnUrl(a)}
                type="button"
                onClick={() => onSelect(avaturnUrl(a), { source: 'avaturn' })}
                className="min-h-10 rounded-lg border border-gray-600 px-3 text-sm text-gray-200 hover:bg-gray-700"
              >
                {t('mcAvaturnItem', { number: i + 1 })}
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
