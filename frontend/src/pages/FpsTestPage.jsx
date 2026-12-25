import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Header from '../components/ui/Header';
import { FPS_TARGET, holdsTarget, summarizeFrames } from '../utils/fpsMeter';
import { useDialogueEnabled } from '../hooks/useAppConfig';
import { DEFAULT_MODEL } from '../utils/defaultModel';

const SceneCanvas = lazy(() => import('../components/3d/SceneCanvas'));

const PRIMARY = 'flex min-h-12 items-center justify-center gap-2 rounded-lg bg-cyan-700 px-4 text-sm font-semibold text-white hover:bg-cyan-600 disabled:opacity-50';
const SECONDARY = 'flex min-h-11 items-center justify-center gap-2 rounded-lg border border-gray-600 px-3 text-sm font-medium text-gray-200 hover:bg-gray-700';
const WARMUP_MS = 3000;
const FIRST_AT = { positionX: -0.45, positionY: 0, positionZ: 0, rotationY: 0, scale: 1 };

/**
 * Off the menu (/teste/fps): how many frames this device draws with one
 * character, then with two, in the same scene the player uses. The question it
 * answers is docs/historias-interativas.md, section 5: below 30 with two, the
 * dialogue can be turned off on the server (DIALOGUE_ENABLED=false).
 * ?seconds= sets each run's length (default 10), ?model= the model to test.
 */
export default function FpsTestPage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const seconds = Math.min(60, Math.max(2, Number(params.get('seconds')) || 10));
  const model = params.get('model') || DEFAULT_MODEL;
  const secondUrl = /^https?:\/\//i.test(model) ? model : `${window.location.origin}${model.startsWith('/') ? '' : '/'}${model}`;
  const dialogueOn = useDialogueEnabled();

  // idle → one → two → done, or failed; within a run, loading → warming → measuring.
  const [phase, setPhase] = useState('idle');
  const [step, setStep] = useState('');
  const [results, setResults] = useState({});
  const [focus, setFocus] = useState(0);
  const [ready, setReady] = useState({ status: 'loading', url: '' });
  const [copied, setCopied] = useState(false);
  const stampsRef = useRef([]);

  const second = useMemo(() => (phase === 'two' || phase === 'done'
    ? { modelUrl: secondUrl, posePreset: 'speaker', transform: { position: [0.45, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] } }
    : null), [phase, secondUrl]);
  // The canvas reports "ready" for the first model once both have arrived.
  // Nothing starts before that, not even the button: a run begun during the
  // download would count the wait, or a stage with nobody on it.
  const loaded = Boolean(ready.url) && ready.status === 'ready';
  const stageRef = useRef(null);

  // One run: wait for the models, warm up, then count frames.
  useEffect(() => {
    if (phase !== 'one' && phase !== 'two') return undefined;
    if (!loaded) return undefined;
    let raf = 0;
    let live = true;
    let begin = null;
    stampsRef.current = [];
    const tick = (now) => {
      if (!live) return;
      if (begin === null) { begin = now; setStep('warming'); }
      const elapsed = now - begin;
      if (elapsed >= WARMUP_MS) {
        // A second model that failed also counts as arrived, for the player's
        // sake. Here it would pass one character's numbers off as two.
        const onStage = stageRef.current?.querySelector('[data-characters]')?.dataset.characters;
        if (phase === 'two' && onStage !== '2') { setPhase('failed'); return; }
        if (!stampsRef.current.length) setStep('measuring');
        stampsRef.current.push(now);
      }
      if (elapsed >= WARMUP_MS + seconds * 1000) {
        const summary = summarizeFrames(stampsRef.current);
        setResults((r) => ({ ...r, [phase]: summary }));
        setStep('loading');
        setPhase(phase === 'one' ? 'two' : 'done');
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { live = false; cancelAnimationFrame(raf); };
  }, [phase, loaded, seconds]);

  // With two, the floor changes hands every two seconds, as in a dialogue:
  // the poses switch and the listener turns its head.
  useEffect(() => {
    if (phase !== 'two') return undefined;
    const id = setInterval(() => setFocus((f) => (f === 0 ? 1 : 0)), 2000);
    return () => clearInterval(id);
  }, [phase]);

  const start = () => { setResults({}); setFocus(0); setStep('loading'); setPhase('one'); };
  const failed = phase === 'failed' || ready.status === 'error';
  const running = !failed && (phase === 'one' || phase === 'two');
  const label = !loaded ? t('fpsLoading') : {
    loading: t('fpsLoading'),
    warming: t('fpsWarming'),
    measuring: phase === 'one' ? t('fpsMeasuringOne') : t('fpsMeasuringTwo'),
  }[step];

  const gl = useMemo(() => {
    try {
      const ctx = document.createElement('canvas').getContext('webgl');
      const info = ctx?.getExtension('WEBGL_debug_renderer_info');
      return info ? ctx.getParameter(info.UNMASKED_RENDERER_WEBGL) : '';
    } catch {
      return '';
    }
  }, []);
  const device = `${navigator.userAgent} · DPR ${window.devicePixelRatio} · ${window.screen.width}×${window.screen.height}${gl ? ` · ${gl}` : ''}`;
  const row = (s) => (s ? [s.fps.toFixed(1), s.worst.toFixed(0), `${s.longestMs.toFixed(0)} ms`] : ['…', '…', '…']);
  const report = () => [
    `ContAR fps · ${new Date().toISOString()}`,
    `${t('fpsOne')}: ${row(results.one).join(' / ')}`,
    `${t('fpsTwo')}: ${row(results.two).join(' / ')}`,
    `${t('fpsDevice')}: ${device}`,
  ].join('\n');
  const copy = async () => {
    try { await navigator.clipboard.writeText(report()); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ }
  };

  return (
    <div className="flex h-dvh flex-col bg-gray-950 text-white">
      <Header />
      <div ref={stageRef} className="relative min-h-0 flex-1">
        <Suspense fallback={null}>
          <SceneCanvas
            avatarUrl={model}
            transform={FIRST_AT}
            posePreset="speaker"
            speechText=""
            textDisplayMode="none"
            second={second}
            focus={phase === 'two' ? focus : null}
            onAvatarStatus={(status, url) => setReady({ status, url })}
          />
        </Suspense>
      </div>
      <section data-testid="fps-panel" className="shrink-0 border-t border-gray-800 bg-gray-900 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto flex max-w-xl flex-col gap-3">
          <h1 className="text-base font-semibold">{t('fpsTitle')}</h1>
          {phase === 'idle' && <p className="text-sm text-gray-300">{t('fpsIntro', { seconds })}</p>}
          {!dialogueOn && <p className="text-xs text-amber-200">{t('fpsServerOff')}</p>}
          {failed && <p role="alert" className="text-sm text-amber-200">{t('canvasAvatarFailed')}</p>}
          {running && <p role="status" className="text-sm text-cyan-200">{label}</p>}
          {(results.one || results.two) && (
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-gray-400">
                <tr><th className="py-1 font-medium" />{[t('fpsAverage'), t('fpsWorst'), t('fpsLongest')].map((h) => <th key={h} className="py-1 font-medium">{h}</th>)}</tr>
              </thead>
              <tbody>
                {[['one', t('fpsOne')], ['two', t('fpsTwo')]].map(([key, name]) => (
                  <tr key={key} data-testid={`fps-${key}`}>
                    <th className="py-1 pr-2 font-medium text-gray-300">{name}</th>
                    {row(results[key]).map((v, i) => <td key={i} className="py-1 tabular-nums">{v}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {phase === 'done' && (
            <p role="status" data-testid="fps-verdict" className={`rounded-lg px-3 py-2 text-sm ${holdsTarget(results.two) ? 'bg-emerald-900/40 text-emerald-200' : 'bg-amber-900/40 text-amber-200'}`}>
              {holdsTarget(results.two) ? t('fpsOk', { target: FPS_TARGET }) : t('fpsSlow', { target: FPS_TARGET })}
            </p>
          )}
          <div className="flex gap-2">
            <button onClick={start} disabled={running || !loaded} className={`${PRIMARY} flex-1`}>
              {!loaded && !failed && !running ? t('fpsLoading') : phase === 'idle' ? t('fpsStart') : t('fpsAgain')}
            </button>
            {phase === 'done' && <button onClick={copy} className={SECONDARY}>{copied ? t('fpsCopied') : t('fpsCopy')}</button>}
          </div>
          <p className="break-all text-xs text-gray-500">{t('fpsDevice')}: {device}</p>
        </div>
      </section>
    </div>
  );
}
