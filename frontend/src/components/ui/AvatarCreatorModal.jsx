import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import AvaturnEmbed from './AvaturnEmbed';
import AvatarGallery from './AvatarGallery';
import ValidAvatarGallery from './ValidAvatarGallery';
import CharacterStudioEmbed from './CharacterStudioEmbed';
import MyCharacters from './MyCharacters';
import Icon from './Icon';

const CREATORS = {
  mine:            { labelKey: 'mcTitle',                 icon: 'avatar' },
  avaturn:         { label: 'Criar Avatar — Avaturn',    icon: 'avatar' },
  characterstudio: { label: 'CharacterStudio',           icon: 'palette' },
  gallery:         { label: 'Galeria de Avatares (CC0)', icon: 'folder' },
  valid:           { label: 'VALID (Google)',            icon: 'avatar' },
};

export default function AvatarCreatorModal({ creator, onExport, onClose }) {
  const { t } = useTranslation();
  // Every way in ends here: the model's address and what is known about it.
  const pick = (source) => (url, meta) => { onExport(url, { source, ...meta }); onClose(); };

  // Close on Escape
  useEffect(() => {
    const handler = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  if (!creator) return null;

  const meta = CREATORS[creator] ?? { label: creator, icon: 'avatar' };

  return createPortal(
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="relative flex flex-col w-full h-full sm:h-[92vh] sm:max-w-7xl bg-gray-900 sm:rounded-2xl overflow-hidden shadow-2xl border border-white/10">

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-700 shrink-0">
          <div className="flex items-center gap-2">
            <Icon name={meta.icon} className="w-4 h-4 text-gray-300" />
            <p className="text-sm font-semibold text-gray-100">{meta.labelKey ? t(meta.labelKey) : meta.label}</p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg px-3 py-1.5 text-sm text-gray-400 hover:text-white hover:bg-gray-700 transition-colors flex items-center gap-1"
          >
            <Icon name="close" className="w-4 h-4" /> Fechar
          </button>
        </div>

        {/* Content — fills remaining space */}
        <div className="flex-1 overflow-hidden">
          {creator === 'mine' && <MyCharacters onSelect={pick('')} />}

          {creator === 'avaturn' && (
            <AvaturnEmbed
              onExport={(url) => pick('avaturn')(url, { exported: true })}
              onClose={onClose}
              fullHeight
            />
          )}

          {creator === 'characterstudio' && (
            <CharacterStudioEmbed
              onExport={pick('studio')}
              onClose={onClose}
              fullHeight
            />
          )}

          {creator === 'gallery' && (
            <AvatarGallery
              onSelect={pick('gallery')}
              onClose={onClose}
              fullHeight
            />
          )}

          {creator === 'valid' && (
            <ValidAvatarGallery
              onSelect={pick('valid')}
              onClose={onClose}
              fullHeight
            />
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
