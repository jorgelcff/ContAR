import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Icon from './Icon';
import { coverVariant } from '../../utils/cover';

/** The brand disc on ink, for what has not been photographed yet. The disc sits
 * somewhere different for each id, so a list without photos is not a wall of
 * identical tiles. */
function BlankCover({ id }) {
  const { x, y, size, paper } = coverVariant(id);
  return (
    <span
      className="absolute inset-0 overflow-hidden"
      style={{ background: paper ? 'var(--contar-marfim)' : 'var(--contar-nanquim)' }}
    >
      <span
        className="absolute aspect-square rounded-full"
        style={{ width: `${size}%`, left: `${x}%`, top: `${y}%`, background: 'var(--contar-urucum)' }}
      />
    </span>
  );
}

function Cover({ id, src }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return <BlankCover id={id} />;
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
      className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03] motion-reduce:transition-none"
    />
  );
}

/** What is done rarely, or cannot be undone, one tap away from the rest. */
function CardMenu({ items }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => {
      if (e.type === 'keydown' ? e.key === 'Escape' : !ref.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative -mr-2 shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('cardMoreActions')}
        className="grid h-9 w-9 place-items-center rounded-md text-gray-300 transition-colors hover:bg-gray-700 hover:text-white"
      >
        <svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5" aria-hidden="true">
          <circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" />
        </svg>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-20 mt-1 flex w-48 flex-col overflow-hidden rounded-lg border border-gray-700 bg-gray-800 py-1 shadow-xl">
          {items.map(({ label, icon, danger, disabled, onSelect }) => (
            <button
              key={label}
              type="button"
              role="menuitem"
              disabled={disabled}
              onClick={() => { setOpen(false); onSelect(); }}
              className={`flex items-center gap-2.5 px-3 py-2.5 text-left text-sm transition-colors hover:bg-gray-700 disabled:opacity-50 ${danger ? 'text-red-300' : 'text-gray-200'}`}
            >
              <Icon name={icon} className="h-4 w-4 shrink-0" />
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * A story or a scene in a list: its narrator first, then its name. The picture
 * and the title both open the editor — the one thing most visits are for — so
 * nothing in the card has to shout.
 */
export default function CoverCard({ id, title, cover, to, badge, children, menu, actions }) {
  return (
    <article className="group flex min-w-0 flex-col rounded-2xl">
      <Link to={to} tabIndex={-1} aria-hidden="true" className="relative block aspect-[8/5] overflow-hidden rounded-xl bg-gray-800">
        <Cover id={id} src={cover} />
        {badge && (
          <span className="absolute left-3 top-3 rounded-full bg-[var(--contar-marfim)] px-3 py-1 text-xs font-semibold text-[var(--contar-nanquim)]">
            {badge}
          </span>
        )}
      </Link>
      <div className="mt-3 flex items-start gap-2">
        <h3 className="min-w-0 flex-1 text-lg font-semibold leading-snug">
          <Link to={to} title={title} className="line-clamp-2 underline-offset-4 hover:underline">{title}</Link>
        </h3>
        <CardMenu items={menu} />
      </div>
      <div className="mt-1 flex flex-col gap-1 text-sm text-gray-400">{children}</div>
      <div className="mt-3 flex flex-wrap gap-2">{actions}</div>
    </article>
  );
}

export function CoverCardSkeleton() {
  return (
    <div className="flex animate-pulse flex-col gap-3">
      <div className="aspect-[8/5] rounded-xl bg-gray-800" />
      <div className="h-5 w-2/3 rounded bg-gray-800" />
      <div className="h-4 w-1/2 rounded bg-gray-800" />
    </div>
  );
}
