import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as THREE from 'three';
import Header from '../components/ui/Header';
import { useAuth } from '../auth/AuthContext';
import { generateTTS, listCharacters } from '../api/sceneApi';
import { AvatarActor } from '../components/3d/AvatarActor';
import { createAvatarGLTFLoader, disposeObject3D } from './ar/arShared';
import { baseLanguage } from '../utils/narration';
import { VALID_BASE } from '../utils/modelUrl';
import { MouthShapes, SOUNDS, soundAt } from '../utils/mouthShapes';
import { createNarrationMouth } from '../utils/narrationMouth';
import { DEFAULT_MODEL } from '../utils/defaultModel';
import { faceFrame } from '../utils/syntheticJaw';
import { defaultVoiceFor, voicesForLanguage } from '../utils/ttsVoices';

const FIELD = 'w-full rounded-lg border border-gray-600 bg-gray-900 px-3 py-2.5 text-sm text-white focus:border-cyan-500 focus:outline-none';
const PRIMARY = 'flex min-h-12 flex-1 items-center justify-center rounded-lg bg-cyan-700 px-4 text-sm font-semibold text-white hover:bg-cyan-600 disabled:opacity-50';
const SECONDARY = 'flex min-h-11 items-center justify-center rounded-lg border border-gray-600 px-3 text-sm font-medium text-gray-200 hover:bg-gray-700 disabled:opacity-50';
const chip = (on) => `min-h-11 min-w-11 rounded-lg px-3 text-sm font-medium ${on ? 'bg-gray-200 text-gray-900' : 'bg-gray-700 text-gray-200 hover:bg-gray-600'}`;

const SAMPLES = [
  { url: DEFAULT_MODEL, key: 'mouthDefault' },
  { url: '/default_model.glb', key: 'mouthEarlier' },
  { url: `${VALID_BASE}/avatars/Black/Black_M_3_Casual.glb`, key: 'mouthValid' },
];
// What each sound is called, by the letters that make it.
const LETTERS = { A: 'A', B: 'P · B · M', C: 'E · I', D: 'T · D · N · L', E: 'O', F: 'U', G: 'F · V', H: 'S · CH' };

/**
 * Off the menu (/teste/boca): the same avatar twice, saying the same words.
 * On the left the mouth as AR and a dialogue's second character used to move
 * it, by loudness; on the right by sound (utils/mouthShapes.js), as the player
 * does now.
 */
export default function MouthTestPage() {
  const { t, i18n } = useTranslation();
  const { isAuthenticated } = useAuth();
  const [mine, setMine] = useState([]);
  const [model, setModel] = useState(SAMPLES[0].url);
  const [shown, setShown] = useState({ url: '', kind: '', failed: false });
  const [text, setText] = useState(() => t('mouthPhrase'));
  const language = baseLanguage(i18n.language);
  const [voice, setVoice] = useState('');
  const chosenVoice = voice && voicesForLanguage(language).some((v) => v.id === voice) ? voice : defaultVoiceFor(language);
  const [spoken, setSpoken] = useState({ of: '', url: '', cues: [] });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [slow, setSlow] = useState(false);
  const [held, setHeld] = useState('');
  const canvasRef = useRef(null);
  const audioRef = useRef(null);
  const live = useRef({ held: '', cues: [] });
  useEffect(() => { live.current = { held, cues: spoken.cues }; }, [held, spoken.cues]);

  useEffect(() => {
    if (!isAuthenticated) return undefined;
    let active = true;
    listCharacters().then((list) => { if (active) setMine(list || []); }).catch(() => {});
    return () => { active = false; };
  }, [isAuthenticated]);

  useEffect(() => {
    const canvas = canvasRef.current;
    let active = true;
    let raf = 0;
    let actors = [];
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    renderer.setScissorTest(true);
    const loader = createAvatarGLTFLoader();
    const load = () => new Promise((resolve, reject) => { loader.load(model, resolve, undefined, reject); });

    // Twice, not a clone: each needs a skeleton and shapes of its own.
    Promise.all([load(), load()]).then((files) => {
      if (!active) { files.forEach((g) => disposeObject3D(g.scene)); return; }
      actors = files.map((gltf) => new AvatarActor(gltf));
      const views = actors.map((actor) => {
        const scene = new THREE.Scene();
        scene.background = new THREE.Color('#1f2937');
        scene.add(new THREE.HemisphereLight('#ffffff', '#8890a0', 2.2));
        actor.model.updateMatrixWorld(true);
        const { forward, left } = faceFrame(actor.model, actor.boneMapper);
        const key = new THREE.DirectionalLight('#ffffff', 1.8);
        key.position.copy(forward).multiplyScalar(2).add(left).setY(3);
        scene.add(actor.model, key);
        const size = new THREE.Box3().setFromObject(actor.model).getSize(new THREE.Vector3()).y / 1.8;
        const face = actor.headPosition().add(new THREE.Vector3(0, 0.045 * size, 0));
        const camera = new THREE.PerspectiveCamera(26, 1, 0.01, 20);
        // A little to one side, where an opening mouth shows best.
        camera.position.copy(face).addScaledVector(forward, 0.68 * size).addScaledVector(left, 0.2 * size);
        camera.lookAt(face);
        return { scene, camera };
      });
      const shapes = new MouthShapes(actors[1].lipSync);
      const loudness = createNarrationMouth();
      setShown({ url: model, kind: shapes.kind, failed: false });

      let last = performance.now();
      const frame = (now) => {
        raf = requestAnimationFrame(frame);
        const delta = Math.min(0.1, (now - last) / 1000);
        last = now;
        const audio = audioRef.current;
        const hold = live.current.held;
        const playing = Boolean(audio && audio.src && !audio.paused && !audio.ended);
        const level = hold ? (hold === 'B' ? 0 : 1) : loudness.level(audio, null);
        actors[0].setMouth(level);
        shapes.update(delta, hold || (playing ? soundAt(live.current.cues, audio.currentTime) : 'X'), level);

        const width = canvas.clientWidth;
        const height = canvas.clientHeight;
        const ratio = renderer.getPixelRatio();
        if (canvas.width !== Math.floor(width * ratio) || canvas.height !== Math.floor(height * ratio)) renderer.setSize(width, height, false);
        views.forEach(({ scene, camera }, i) => {
          camera.aspect = width / 2 / height;
          camera.updateProjectionMatrix();
          renderer.setViewport((i * width) / 2, 0, width / 2, height);
          renderer.setScissor((i * width) / 2, 0, width / 2, height);
          renderer.render(scene, camera);
        });
      };
      raf = requestAnimationFrame(frame);
    }).catch(() => { if (active) setShown({ url: model, kind: '', failed: true }); });

    return () => {
      active = false;
      cancelAnimationFrame(raf);
      actors.forEach((actor) => { actor.dispose(); disposeObject3D(actor.model); });
      renderer.dispose();
    };
  }, [model]);

  useEffect(() => () => { if (spoken.url) URL.revokeObjectURL(spoken.url); }, [spoken.url]);

  const play = (url) => {
    const audio = audioRef.current;
    if (url) audio.src = url;
    audio.playbackRate = slow ? 0.5 : 1;
    audio.defaultPlaybackRate = audio.playbackRate;
    audio.currentTime = 0;
    audio.play().catch(() => {});
  };

  const speak = async () => {
    setHeld('');
    const of = `${chosenVoice}|${text.trim()}`;
    if (spoken.of === of) { play(''); return; }
    setBusy(true);
    setError(false);
    try {
      const { audioBase64, visemeTimeline } = await generateTTS(text.trim(), chosenVoice);
      const bytes = Uint8Array.from(atob(audioBase64), (c) => c.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' }));
      setSpoken({ of, url, cues: visemeTimeline || [] });
      live.current.cues = visemeTimeline || [];
      play(url);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  const loading = shown.url !== model;
  return (
    <div className="flex min-h-dvh flex-col bg-gray-950 text-white">
      <Header />
      <main data-testid="mouth-test" data-kind={loading ? '' : shown.kind} className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 p-4">
        <div>
          <h1 className="text-base font-semibold">{t('mouthTitle')}</h1>
          <p className="text-sm text-gray-300">{t('mouthIntro')}</p>
        </div>

        <label className="flex flex-col gap-1 text-sm">
          {t('mouthWho')}
          <select value={model} onChange={(e) => { setHeld(''); setModel(e.target.value); }} className={FIELD}>
            {SAMPLES.map((s) => <option key={s.url} value={s.url}>{t(s.key)}</option>)}
            {mine.filter((c) => !SAMPLES.some((s) => c.url.endsWith(s.url))).map((c) => (
              <option key={c.url} value={c.url}>{c.name || c.url.split('/').pop()}</option>
            ))}
          </select>
        </label>

        <div className="relative">
          <canvas ref={canvasRef} className="block h-72 w-full rounded-lg bg-gray-800 sm:h-96" />
          <div aria-hidden className="absolute inset-y-0 left-1/2 w-px bg-gray-950" />
          <p className="absolute left-2 top-2 rounded bg-gray-950/80 px-2 py-1 text-xs">{t('mouthToday')}</p>
          <p className="absolute left-[calc(50%+0.5rem)] top-2 rounded bg-gray-950/80 px-2 py-1 text-xs">{t('mouthNew')}</p>
          {loading && <p role="status" className="absolute inset-x-0 bottom-3 text-center text-sm">{t('fpsLoading')}</p>}
        </div>
        <p role="status" className="text-sm text-gray-300">
          {!loading && (shown.failed ? t('arCharFailed') : t({ visemes: 'mouthKindVisemes', arkit: 'mouthKindArkit', valid: 'mouthKindValid', jaw: 'mouthKindJaw' }[shown.kind]))}
        </p>

        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold">{t('mouthEach')}</p>
          <div className="flex flex-wrap gap-1.5">
            {SOUNDS.map((s) => (
              <button key={s} aria-pressed={held === s} disabled={loading} onClick={() => { audioRef.current?.pause(); setHeld(held === s ? '' : s); }} className={chip(held === s)}>
                {LETTERS[s]}
              </button>
            ))}
          </div>
        </div>

        <label className="flex flex-col gap-1 text-sm">
          {t('mouthSay')}
          <textarea rows={2} value={text} maxLength={200} onChange={(e) => setText(e.target.value)} className={`${FIELD} resize-none`} />
        </label>
        <select aria-label={t('dlgVoice')} value={chosenVoice} onChange={(e) => setVoice(e.target.value)} className={FIELD}>
          {voicesForLanguage(language).map((v) => <option key={v.id} value={v.id}>{v.name} ({v.locale})</option>)}
        </select>
        {!isAuthenticated && <p role="note" className="text-sm text-amber-200">{t('mouthSignIn')}</p>}
        {error && <p role="alert" className="text-sm text-amber-200">{t('mouthFailed')}</p>}
        <div className="flex gap-2">
          <button onClick={speak} disabled={!isAuthenticated || busy || loading || !text.trim()} className={PRIMARY}>{busy ? t('dlgMakingAudio') : t('mouthSpeak')}</button>
          <button aria-pressed={slow} onClick={() => { setSlow(!slow); if (audioRef.current) audioRef.current.playbackRate = slow ? 1 : 0.5; }} className={`${SECONDARY} ${slow ? 'bg-gray-200 !text-gray-900' : ''}`}>{t('mouthSlow')}</button>
        </div>
        <audio ref={audioRef} className="hidden" />
      </main>
    </div>
  );
}
