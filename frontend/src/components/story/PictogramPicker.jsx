import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Icon from '../ui/Icon';
import { getPictogramConfig, importArasaacPictogram, searchPictograms, uploadImage } from '../../api/sceneApi';

const field = 'w-full rounded-md border border-gray-600 bg-gray-900 px-2 py-1.5 text-sm text-white placeholder-gray-400 focus:border-cyan-500 focus:outline-none pointer-coarse:min-h-11';

/**
 * The picture of one option: from ARASAAC, searched and copied through the
 * server, or the author's own, with its licence and credit
 * (docs/historias-interativas.md, 2.2). ARASAAC's licence and credit are the
 * server's to fill in; an author's own are the author's to say.
 */
export default function PictogramPicker({ value, onChange, language, suggestion = '', autoSearch = false, onPicked }) {
  const { t } = useTranslation();
  const id = useId();
  const [config, setConfig] = useState(null);
  const [mode, setMode] = useState('');
  const [query, setQuery] = useState(autoSearch ? suggestion : '');
  const [results, setResults] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    getPictogramConfig().then((c) => { if (live) setConfig(c); });
    return () => { live = false; };
  }, []);
  const arasaac = Boolean(config?.arasaac);
  const shown = mode || (arasaac ? 'arasaac' : 'upload');

  // Opened for one card, the search for its words is the likely first step:
  // done already, so picking is one tap.
  // (No "done once" flag: StrictMode runs this twice, and the cancelled first
  // run would leave the second with nothing to show.)
  useEffect(() => {
    if (!autoSearch || !arasaac || !suggestion.trim()) return undefined;
    let live = true;
    searchPictograms(suggestion.trim(), language).then((r) => { if (live) setResults(r); }).catch(() => {});
    return () => { live = false; };
  }, [autoSearch, arasaac, suggestion, language]);

  const run = async (work) => {
    setBusy(true);
    setError('');
    try { await work(); } catch (err) { setError(err?.response?.data?.error || t('pictogramFailed')); } finally { setBusy(false); }
  };
  const search = (e) => {
    e.preventDefault();
    const q = (query || suggestion).trim();
    if (!q) return;
    run(async () => setResults(await searchPictograms(q, language)));
  };
  const pickArasaac = (ref) => run(async () => { onChange(await importArasaacPictogram(ref)); setResults(null); onPicked?.(); });
  const upload = (file) => {
    if (!file) return;
    if (file.size > 1024 * 1024) { setError(t('pictogramTooBig')); return; }
    run(async () => onChange({ source: 'upload', ref: '', url: await uploadImage(file), license: value?.source === 'upload' ? value.license : '', credit: value?.source === 'upload' ? value.credit : '' }));
  };

  return (
    <div className="flex flex-col gap-2">
      {value?.url && (
        <div className="flex items-start gap-3">
          <img src={value.url} alt="" className="h-16 w-16 shrink-0 rounded-md bg-white object-contain p-1" />
          <div className="min-w-0 flex-1 text-xs text-gray-400">
            {value.source === 'arasaac' ? <p>{value.credit}</p> : (
              <div className="flex flex-col gap-1.5">
                <input
                  className={field} value={value.license || ''} maxLength={80} placeholder={t('pictogramLicense')}
                  aria-label={t('pictogramLicense')} onChange={(e) => onChange({ ...value, license: e.target.value })}
                />
                <input
                  className={field} value={value.credit || ''} maxLength={160} placeholder={t('pictogramCredit')}
                  aria-label={t('pictogramCredit')} onChange={(e) => onChange({ ...value, credit: e.target.value })}
                />
              </div>
            )}
          </div>
        </div>
      )}
      <div className="flex gap-1.5 text-xs" role="group" aria-label={t('pictogramFrom')}>
        {arasaac && (
          <button type="button" aria-pressed={shown === 'arasaac'} onClick={() => setMode('arasaac')}
            className="rounded-full border border-gray-600 px-3 py-1 text-gray-200 aria-pressed:border-cyan-500 aria-pressed:bg-cyan-950/50 pointer-coarse:min-h-11 pointer-coarse:px-4">
            ARASAAC
          </button>
        )}
        <button type="button" aria-pressed={shown === 'upload'} onClick={() => setMode('upload')}
          className="rounded-full border border-gray-600 px-3 py-1 text-gray-200 aria-pressed:border-cyan-500 aria-pressed:bg-cyan-950/50 pointer-coarse:min-h-11 pointer-coarse:px-4">
          {t('pictogramOwn')}
        </button>
      </div>
      {shown === 'arasaac' && (
        <form onSubmit={search} className="flex flex-col gap-2">
          <div className="flex gap-1.5">
            <input
              className={field} value={query} onChange={(e) => setQuery(e.target.value)} maxLength={60}
              placeholder={suggestion || t('pictogramSearch')} aria-label={t('pictogramSearch')}
            />
            <button type="submit" disabled={busy} className="shrink-0 rounded-md bg-cyan-700 px-3 text-sm font-semibold text-white disabled:opacity-50 pointer-coarse:min-h-11">
              {t('pictogramSearchButton')}
            </button>
          </div>
          {results && !results.length && <p className="text-xs text-gray-400">{t('pictogramNone')}</p>}
          {results?.length > 0 && (
            <ul className="grid max-h-56 grid-cols-4 gap-1.5 overflow-y-auto sm:grid-cols-6">
              {results.map((r) => (
                <li key={r.ref}>
                  <button type="button" disabled={busy} onClick={() => pickArasaac(r.ref)} title={r.keyword}
                    className="block w-full rounded-md bg-white p-1 outline-offset-2 hover:outline-2 hover:outline-cyan-500 disabled:opacity-50">
                    <img src={r.preview} alt={r.keyword} loading="lazy" className="aspect-square w-full object-contain" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="text-[11px] leading-snug text-gray-500">{config?.arasaac?.credit}</p>
        </form>
      )}
      {shown === 'upload' && (
        <label htmlFor={`${id}-file`} className="flex cursor-pointer items-center gap-2 text-sm text-cyan-300 pointer-coarse:min-h-11">
          <Icon name="upload" className="h-4 w-4" />
          {t('pictogramUpload')}
          <input id={`${id}-file`} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={busy}
            onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
      )}
      {busy && <p className="text-xs text-gray-400" role="status">{t('pictogramWorking')}</p>}
      {error && <p className="text-xs text-amber-300" role="alert">{error}</p>}
    </div>
  );
}
