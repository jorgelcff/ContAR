import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import Header from '../components/ui/Header';
import { useAuth } from '../auth/AuthContext';
import { generateTTS, keepCharacter, uploadModel } from '../api/sceneApi';
import { AvatarActor } from '../components/3d/AvatarActor';
import { createAvatarGLTFLoader, disposeObject3D } from './ar/arShared';
import { baseLanguage } from '../utils/narration';
import { SOUNDS, soundAt } from '../utils/mouthShapes';
import { optimizeModel } from '../utils/optimizeModel';
import { faceFrame } from '../utils/syntheticJaw';
import { defaultVoiceFor } from '../utils/ttsVoices';
import {
  BODY_ACCESSORIES, CLOTHES_COLORS, HAIR_COLORS, HAIR_STYLES, HEAD_ACCESSORIES, NEW_LOOK, SKIN_TONES, armCovered, outlineOf, toggleAccessory, withAge, withPerson,
} from '../utils/avatarMaker';
import { FACE_PARTS } from '../utils/bodyShapes';
import { YEARS, YEARS_OF } from '../utils/human';
import { armHidden, fromHuman, isHuman, offerOf, toHuman, withYears } from '../utils/humanLooks';
import { HEADWEAR, OVERS } from '../utils/outfits';
import { PRINTS, printById } from '../utils/prints';
import { BEARDS, SIGNS, canHaveBeard } from '../utils/skinMarks';
import { PEOPLE, keepDraft, randomLook, readDraft, redo, startSteps, step, undo } from '../utils/makerLooks';
import '../i18nMaker';
import { buildLook, lookToFile } from '../utils/avatarBuild';

const FIELD = 'w-full rounded-lg border border-gray-600 bg-gray-900 px-3 py-2.5 text-base text-white focus:border-cyan-500 focus:outline-none sm:text-sm';
const PRIMARY = 'flex min-h-12 flex-1 items-center justify-center rounded-lg bg-cyan-700 px-4 text-sm font-semibold text-white hover:bg-cyan-600 disabled:opacity-50';
const chip = (on) => `min-h-11 min-w-11 rounded-lg px-3 text-sm font-medium ${on ? 'bg-gray-200 text-gray-900' : 'bg-gray-700 text-gray-200 hover:bg-gray-600'}`;
const LETTERS = { A: 'A', B: 'P · B · M', C: 'E · I', D: 'T · D · N · L', E: 'O', F: 'U', G: 'F · V', H: 'S · CH' };
const LOOKS = [
  { key: 'amTurnLeft', sign: '↺', move: { turn: Math.PI / 6 } },
  { key: 'amTurnRight', sign: '↻', move: { turn: -Math.PI / 6 } },
  { key: 'amFarther', sign: '−', move: { zoom: 1.25 } },
  { key: 'amNearer', sign: '+', move: { zoom: 0.8 } },
];
const POSES = { idle: 'amPoseStill', wave: 'amPoseWave', walk: 'amPoseWalk', happy: 'poseHappy', sad: 'poseSad', surprised: 'poseSurprised', angry: 'poseAngry', listen: 'poseListen' };
const AGE_KEYS = { child: 'amAgeChild', teen: 'amAgeTeen', adult: 'amAgeAdult', elder: 'amAgeElder' };
const OUTLINE_KEYS = { curved: 'amOutlineCurved', straight: 'amOutlineStraight' };
const partOf = (id, labelKey) => ({ id, labelKey, picture: `/characters/parts/${labelKey.slice(2).toLowerCase()}.webp` });
const AIDS = [partOf('wheelchair', 'amAidWheelchair'), partOf('cane', 'amAidCane'), partOf('whitecane', 'amAidWhiteCane')];
const LIMBS = [partOf('leg', 'amLimbLeg'), partOf('arm', 'amLimbArm')];
const PARTS = { body: 'amPartBody', face: 'amPartFace', top: 'amPartTop', clothes: 'amPartClothes' };
const BODIES = { '': 'amBodyNow', measured: 'amBodyNew' };
const BODY_SLIDERS = ['build', 'height', 'shoulders'];
const labelOf = (list, id) => list.find((c) => c.id === id)?.labelKey;
const sliderKey = (id) => `amAdj${id[0].toUpperCase()}${id.slice(1)}`;
// What needs the character built again; the rest is only paint.
const COLORS = ['skin', 'shirt', 'trousers', 'hair', 'overColor', 'headwearColor', 'aidColor', 'print', 'printColor', 'signs', 'beard'];
const paintOf = (look) => Object.fromEntries([...COLORS, 'faceMix', 'age'].map((k) => [k, look[k]]));
const shapeOf = (look) => JSON.stringify(Object.entries(look).filter(([k]) => !COLORS.includes(k) && (k !== 'faceMix' || isHuman(look))));
const ACCESSORY_KEYS = { glasses: 'amGlasses', darkglasses: 'amDarkGlasses', hearing: 'amHearing', cochlear: 'amCochlear', headphones: 'amHeadphones', lanyard: 'amLanyard', glucose: 'amGlucose', pump: 'amPump' };
const accessory = (id) => ({ id, labelKey: ACCESSORY_KEYS[id], picture: `/characters/parts/${id}.webp` });
const ON_HEAD = HEAD_ACCESSORIES.map(accessory);
const ON_BODY = BODY_ACCESSORIES.map(accessory);
const GAZE_KEYS = { '': 'amGazeAhead', in: 'amGazeIn', out: 'amGazeOut' };

const tools = {
  load: (url) => new Promise((resolve, reject) => { createAvatarGLTFLoader().load(url, resolve, undefined, reject); }),
  loadImage: (url) => new THREE.ImageLoader().loadAsync(url),
};

function Group({ title, note, children }) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-2 text-sm font-semibold">{title}</legend>
      {children}
      {note && <p className="text-sm text-gray-300">{note}</p>}
    </fieldset>
  );
}

/** `value` is a list where more than one can be chosen. */
function Pictures({ label, items, value, none, onPick, named = false }) {
  const { t } = useTranslation();
  const on = (id) => (Array.isArray(value) ? value.includes(id) : value === id);
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {none && <button aria-pressed={!value?.length} onClick={() => onPick('')} className={chip(!value?.length)}>{none}</button>}
      {items.map((c, i) => {
        const name = c.labelKey ? t(c.labelKey) : t('amWhoN', { n: i + 1 });
        return (
          <button key={c.id} aria-pressed={on(c.id)} aria-label={name} title={name} onClick={() => onPick(c.id)} className="w-16 text-center text-xs leading-tight text-gray-200">
            <span className={`block h-16 w-16 overflow-hidden rounded-lg border-2 bg-[#dfe3ea] ${on(c.id) ? 'border-cyan-400 ring-2 ring-cyan-400' : 'border-gray-700 hover:border-gray-500'}`}>
              <img src={c.picture} alt="" loading="lazy" className="h-full w-full object-cover" />
            </span>
            {named && <span className="mt-1 block">{name}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** From -1 to 1. What it gives is one step to undo, not one for each point it passes. */
function Slider({ id, value, onPick }) {
  const { t } = useTranslation();
  const [held, setHeld] = useState(null);
  const wait = useRef(0);
  const settle = useRef(onPick);
  useEffect(() => { settle.current = onPick; });
  useEffect(() => () => clearTimeout(wait.current), []);
  const key = sliderKey(id);
  const now = held ?? value;
  const move = (next) => {
    // The middle holds a little, so that it can be found again.
    const v = Math.abs(next) < 0.06 ? 0 : next;
    setHeld(v);
    clearTimeout(wait.current);
    wait.current = setTimeout(() => { settle.current(v); setHeld(null); }, 250);
  };
  const said = now === 0 ? t('amBuildMedium') : t(now < 0 ? `${key}Low` : `${key}High`);
  return (
    <label className="flex flex-col text-sm">
      <span>{t(key)}</span>
      <input type="range" min="-1" max="1" step="0.05" value={now} aria-valuetext={said} onChange={(e) => move(Number(e.target.value))} className="h-11 w-full accent-cyan-500" />
      <span aria-hidden="true" className="-mt-2 flex justify-between text-xs text-gray-300"><span>{t(`${key}Low`)}</span><span>{t(`${key}High`)}</span></span>
    </label>
  );
}

/** Age in years, one step to undo however far it is dragged. */
function Years({ value, onPick }) {
  const { t } = useTranslation();
  const [held, setHeld] = useState(null);
  const wait = useRef(0);
  const settle = useRef(onPick);
  useEffect(() => { settle.current = onPick; });
  useEffect(() => () => clearTimeout(wait.current), []);
  const now = held ?? value;
  const move = (years) => {
    setHeld(years);
    clearTimeout(wait.current);
    wait.current = setTimeout(() => { settle.current(years); setHeld(null); }, 250);
  };
  return (
    <label className="flex flex-col text-sm">
      <span>{t('amYears', { years: now })}</span>
      <input type="range" min={YEARS.least} max={YEARS.most} step="1" value={now} onChange={(e) => move(Number(e.target.value))} className="h-11 w-full accent-cyan-500" />
    </label>
  );
}

function Choices({ label, keys, value, none, onPick }) {
  const { t } = useTranslation();
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {none && <button aria-pressed={!value} onClick={() => onPick('')} className={chip(!value)}>{none}</button>}
      {Object.entries(keys).map(([id, key]) => <button key={id} aria-pressed={value === id} onClick={() => onPick(id)} className={chip(value === id)}>{t(key)}</button>)}
    </div>
  );
}

function Colors({ label, colors, value, onPick }) {
  const { t } = useTranslation();
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      <button aria-pressed={!value} onClick={() => onPick('')} className={chip(!value)}>{t('amAsIs')}</button>
      {colors.map((c, i) => (
        <button key={c} aria-pressed={value === c} aria-label={t('amColor', { name: label, n: i + 1 })} onClick={() => onPick(c)} style={{ backgroundColor: c }}
          className={`h-11 w-11 rounded-full border-2 ${value === c ? 'border-white ring-2 ring-cyan-400' : 'border-gray-600'}`} />
      ))}
    </div>
  );
}

/**
 * Off the menu (/teste/avatar): a proof of concept for making a character here,
 * out of parts of the ones ContAR already offers, that still speaks and takes
 * every pose. The rules are in utils/avatarMaker.js.
 */
export default function AvatarMakerPage() {
  const { t, i18n } = useTranslation();
  const { isAuthenticated } = useAuth();
  const [draft] = useState(readDraft);
  const [steps, setSteps] = useState(() => startSteps(draft?.look || PEOPLE[0].look || NEW_LOOK));
  const { look } = steps;
  const [state, setState] = useState('loading'); // loading | ready | failed
  const [attempt, setAttempt] = useState(0);
  const [pose, setPose] = useState('idle');
  const [close, setClose] = useState(false);
  const [part, setPart] = useState('body'); // see PARTS
  const [held, setHeld] = useState('');
  const [name, setName] = useState(draft?.name || '');
  const [voice, setVoice] = useState('idle'); // idle | busy | failed
  const [saving, setSaving] = useState({ step: 'idle' }); // idle | busy | done | failed
  const canvasRef = useRef(null);
  const audioRef = useRef(null);
  const stage = useRef(null);
  const live = useRef({ held: '', close: false, cues: [], look, pose: 'idle' });
  const spoken = useRef({ of: '', url: '' });
  const language = baseLanguage(i18n.language);

  const go = (to) => {
    setSteps(to);
    setSaving((s) => (s.step === 'busy' ? s : { step: 'idle' }));
  };
  const change = (some) => go((was) => step(was, { ...was.look, ...(typeof some === 'function' ? some(was.look) : some) }));
  useEffect(() => { keepDraft({ look, name }); }, [look, name]);

  useEffect(() => { live.current.held = held; }, [held]);
  useEffect(() => { live.current.close = close; stage.current?.reset(); }, [close]);
  // Pressed again, it goes back to where it started.
  const seeFrom = (near) => { setClose(near); if (near === close) stage.current?.reset(); };

  useEffect(() => {
    const canvas = canvasRef.current;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#1f2937');
    scene.add(new THREE.HemisphereLight('#ffffff', '#8890a0', 2.2));
    const key = new THREE.DirectionalLight('#ffffff', 1.8);
    key.position.set(1, 3, 2);
    scene.add(key);
    const camera = new THREE.PerspectiveCamera(26, 1, 0.01, 30);
    // Turned and brought near as in the editor: drag, wheel, two fingers. The
    // buttons do the same for who uses a keyboard or cannot pinch.
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.12;
    controls.minDistance = 0.45;
    controls.maxDistance = 8;
    controls.minPolarAngle = 0.35;
    controls.maxPolarAngle = 1.72; // no looking from under the floor
    const reset = () => {
      const { view } = stage.current;
      if (!view) return;
      const near = live.current.close;
      controls.target.copy(near ? view.face : view.middle);
      camera.position.copy(controls.target).addScaledVector(view.forward, near ? 0.95 : 4.6).addScaledVector(view.left, near ? 0.2 : 0.6);
      controls.update();
    };
    const orbit = ({ turn = 0, zoom = 1 }) => {
      const way = camera.position.clone().sub(controls.target);
      way.applyAxisAngle(new THREE.Vector3(0, 1, 0), turn);
      way.setLength(THREE.MathUtils.clamp(way.length() * zoom, controls.minDistance, controls.maxDistance));
      camera.position.copy(controls.target).add(way);
      controls.update();
    };
    stage.current = { scene, actor: null, view: null, reset, orbit, tall: '' };
    let raf = 0;
    let last = performance.now();
    const frame = (now) => {
      raf = requestAnimationFrame(frame);
      const delta = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { actor, view } = stage.current;
      if (view) {
        // Moved aside, never away from the character.
        controls.target.clamp(new THREE.Vector3(-0.5, 0, -0.5), new THREE.Vector3(0.5, view.face.y + 0.1, 0.5));
        controls.update();
      }
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      const ratio = renderer.getPixelRatio();
      if (canvas.width !== Math.floor(width * ratio) || canvas.height !== Math.floor(height * ratio)) renderer.setSize(width, height, false);
      if (actor) {
        const audio = audioRef.current;
        const playing = Boolean(audio?.src && !audio.paused && !audio.ended);
        const sound = live.current.held || (playing ? soundAt(live.current.cues, audio.currentTime) : 'X');
        actor.update(delta);
        actor.say({ sound, level: 1 }, delta);
      }
      camera.aspect = width / Math.max(1, height);
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(frame);
    const kept = spoken.current;
    return () => {
      cancelAnimationFrame(raf);
      const { actor } = stage.current;
      if (actor) { actor.dispose(); disposeObject3D(actor.model); }
      controls.dispose();
      stage.current = null;
      if (kept.url) URL.revokeObjectURL(kept.url);
      renderer.dispose();
    };
  }, []);

  // Another body, face, hair or accessory is built apart, and takes the stage
  // only when whole; until then the one before stays. One at a time: someone
  // trying one choice after the other would have a phone build them all at once.
  const shape = shapeOf(look);
  const work = useRef({ busy: false, wanted: '' });
  useEffect(() => { live.current.look = look; }, [look]);
  useEffect(() => {
    const queue = work.current;
    queue.wanted = `${attempt}${shape}`;
    setState('loading');
    if (queue.busy) return;
    queue.busy = true;
    (async () => {
      let made = '';
      while (made !== queue.wanted && stage.current) {
        made = queue.wanted;
        let built = null;
        try {
          built = await buildLook(live.current.look, tools);
          const on = stage.current;
          if (!on || made !== queue.wanted) { disposeObject3D(built.gltf.scene); continue; }
          const { scene: model } = built.gltf;
          const actor = new AvatarActor(built.gltf);
          const { forward, left } = faceFrame(model, actor.boneMapper);
          const head = actor.headPosition();
          const view = { forward, left, face: head.clone().add(new THREE.Vector3(0, 0.05, 0)), middle: head.clone().setY(head.y * 0.56) };
          if (on.actor) { on.scene.remove(on.actor.model); on.actor.dispose(); disposeObject3D(on.actor.model); }
          Object.assign(on, { actor, view, built });
          // From where it was being looked at; a child's face is not where an adult's was.
          if (on.tall !== head.y.toFixed(2)) { on.tall = head.y.toFixed(2); on.reset(); }
          on.scene.add(model);
          // Chosen while this was being built.
          built.setMix(live.current.look.faceMix);
          built.paint(paintOf(live.current.look));
          actor.apply(live.current.pose);
          actor.usePreset(live.current.pose);
          setState('ready');
        } catch (err) {
          console.warn('Avatar not built:', err?.message || err);
          if (stage.current && made === queue.wanted) setState('failed');
        }
      }
      queue.busy = false;
    })();
  }, [shape, attempt]);

  const paint = JSON.stringify(paintOf(look));
  useEffect(() => {
    const built = stage.current?.built;
    // A character of another shape is on its way, and comes painted.
    if (!built || work.current.busy) return;
    const colors = JSON.parse(paint);
    built.setMix(colors.faceMix);
    built.paint(colors);
  }, [paint]);
  useEffect(() => {
    live.current.pose = pose;
    const actor = stage.current?.actor;
    if (!actor) return;
    actor.apply(pose);
    actor.usePreset(pose);
  }, [pose]);

  const speak = async () => {
    setHeld('');
    const audio = audioRef.current;
    const text = t('mouthPhrase');
    if (spoken.current.of !== text) {
      setVoice('busy');
      try {
        const { audioBase64, visemeTimeline } = await generateTTS(text, defaultVoiceFor(language));
        const bytes = Uint8Array.from(atob(audioBase64), (c) => c.charCodeAt(0));
        if (spoken.current.url) URL.revokeObjectURL(spoken.current.url);
        Object.assign(spoken.current, { of: text, url: URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' })) });
        live.current.cues = visemeTimeline || [];
        audio.src = spoken.current.url;
      } catch {
        setVoice('failed');
        return;
      }
      setVoice('idle');
    }
    audio.currentTime = 0;
    audio.play().catch(() => {});
  };

  const save = async () => {
    setSaving({ step: 'busy' });
    try {
      const title = name.trim() || t('amUntitled');
      const file = await optimizeModel(await lookToFile(look, tools, title));
      const url = await uploadModel(file);
      await keepCharacter({ url, name: title, source: 'upload' });
      setSaving({ step: 'done', mb: (file.size / 1024 / 1024).toFixed(1) });
    } catch (err) {
      console.warn('Avatar not saved:', err?.message || err);
      setSaving({ step: 'failed' });
    }
  };

  const human = isHuman(look);
  const offer = { people: PEOPLE, parts: FACE_PARTS, ...offerOf(look) };
  const loading = state === 'loading';
  return (
    <div className="flex min-h-dvh flex-col bg-gray-950 text-white">
      <Header />
      <main data-testid="avatar-maker" data-state={state} className="mx-auto grid w-full max-w-6xl flex-1 content-start gap-5 p-4 lg:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="lg:col-span-2">
          <h1 className="text-base font-semibold">{t('amTitle')}</h1>
          <p className="text-sm text-gray-300">{t('amIntro')}</p>
        </div>

        <div className="sticky top-0 z-10 -mx-4 flex min-w-0 flex-col gap-2 self-start bg-gray-950 px-4 pb-2 lg:top-4 lg:mx-0 lg:px-0">
          <div className="relative">
            <canvas ref={canvasRef} className="block h-[38dvh] w-full rounded-lg bg-gray-800 lg:h-[62dvh] cursor-grab touch-none active:cursor-grabbing" />
            <div className="pointer-events-none absolute inset-x-2 top-2 flex justify-between">
              <button onClick={() => go(undo)} disabled={!steps.past.length} className={`pointer-events-auto ${chip(false)} disabled:opacity-50`}>{t('amUndo')}</button>
              <button onClick={() => go(redo)} disabled={!steps.next.length} className={`pointer-events-auto ${chip(false)} disabled:opacity-50`}>{t('amRedo')}</button>
            </div>
            <div role="group" aria-label={t('amLook')} className="pointer-events-none absolute inset-x-2 bottom-2 flex justify-between">
              {[LOOKS.slice(0, 2), LOOKS.slice(2)].map((pair) => (
                <span key={pair[0].key} className="flex gap-2">
                  {pair.map(({ key, sign, move }) => (
                    <button key={key} aria-label={t(key)} title={t(key)} onClick={() => stage.current?.orbit(move)} className={`pointer-events-auto text-lg ${chip(false)}`}><span aria-hidden="true">{sign}</span></button>
                  ))}
                </span>
              ))}
            </div>
            {loading && <p role="status" className="absolute inset-x-0 bottom-3 text-center text-sm">{t('amBuilding')}</p>}
          </div>
          {state === 'failed' && (
            <div role="alert" className="flex items-center justify-between gap-3 text-sm text-amber-200">
              {t('amFailed')}
              <button onClick={() => setAttempt((n) => n + 1)} className={chip(false)}>{t('amRetry')}</button>
            </div>
          )}
          <div className="flex gap-2">
            <button aria-pressed={close} onClick={() => seeFrom(true)} className={`flex-1 ${chip(close)}`}>{t('amFace')}</button>
            <button aria-pressed={!close} onClick={() => seeFrom(false)} className={`flex-1 ${chip(!close)}`}>{t('amWhole')}</button>
            <button onClick={speak} disabled={!isAuthenticated || voice === 'busy' || state !== 'ready'} className={`flex-1 ${chip(false)} disabled:opacity-50`}>
              {voice === 'busy' ? t('dlgMakingAudio') : t('mouthSpeak')}
            </button>
          </div>
          {voice === 'failed' && <p role="alert" className="text-sm text-amber-200">{t('mouthFailed')}</p>}
          <audio ref={audioRef} className="hidden" />
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <Group title={t('amBodyWhich')} note={t(human ? 'amBodyNewNote' : 'amBodyNowNote')}>
            <Choices label={t('amBodyWhich')} keys={BODIES} value={look.body || ''} onPick={(id) => { if (Boolean(id) !== human) go((was) => step(was, id ? toHuman(was.look) : fromHuman(was.look))); }} />
          </Group>
          <Group title={t('amPeople')} note={t('amPeopleNote')}>
            <div role="group" aria-label={t('amPeople')} className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-2 pt-1">
              {offer.people.map((p) => (
                <button key={p.id} aria-label={t(p.labelKey)} title={t(p.labelKey)} onClick={() => { change(p.look); setClose(false); }} className="h-28 w-20 shrink-0 overflow-hidden rounded-lg border-2 border-gray-700 bg-[#dfe3ea] hover:border-cyan-400">
                  <img src={p.picture} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
            <button onClick={() => { change((offer.random || randomLook)()); setClose(false); }} className={`self-start ${chip(false)}`}>{t('amSurprise')}</button>
          </Group>

          <div role="group" aria-label={t('amParts')} className="flex gap-2">
            {Object.entries(PARTS).map(([id, key]) => <button key={id} aria-pressed={part === id} onClick={() => { setPart(id); setClose(['face', 'top'].includes(id)); }} className={`flex-1 ${chip(part === id)}`}>{t(key)}</button>)}
          </div>

          {part === 'body' && (
            <>
              <Group title={t('amSkin')}><Colors label={t('amSkin')} colors={SKIN_TONES} value={look.skin} onPick={(c) => change({ skin: c })} /></Group>
              <Group title={t('amAge')}>
                <Choices label={t('amAge')} keys={AGE_KEYS} value={look.age} onPick={(id) => change((was) => (human ? withYears(was, YEARS_OF[id]) : withAge(was, id)))} />
                {human && <Years value={look.years} onPick={(years) => change((was) => withYears(was, years))} />}
              </Group>
              <Group title={t('amOutline')}>{human ? <Slider id="figure" value={look.figure} onPick={(figure) => change({ figure })} /> : <Choices label={t('amOutline')} keys={OUTLINE_KEYS} value={outlineOf(look)} onPick={(outline) => change((was) => withPerson(was, { outline }))} />}</Group>
              <Group title={t('amAdjustBody')}>
                {BODY_SLIDERS.map((id) => <Slider key={id} id={id} value={look[id]} onPick={(v) => change({ [id]: v })} />)}
              </Group>
              <Group title={t('amAid')}>
                <Pictures named label={t('amAid')} items={AIDS} value={look.aid} none={t('amNone')} onPick={(id) => change({ aid: id })} />
                {['wheelchair', 'cane'].includes(look.aid) && <Colors label={t(labelOf(AIDS, look.aid))} colors={CLOTHES_COLORS} value={look.aidColor} onPick={(c) => change({ aidColor: c })} />}
              </Group>
              <Group title={t('amLimb')} note={look.limb === 'leg' ? t('amLimbNote') : ''}><Pictures named label={t('amLimb')} items={LIMBS} value={look.limb} none={t('amNone')} onPick={(id) => change({ limb: id })} /></Group>
            </>
          )}

          {part === 'face' && (
            <>
              <Group title={t('amWho')} note={t('amWhoNote')}><Pictures label={t('amWho')} items={offer.faces} value={offer.who} onPick={(who) => change((was) => (human ? { who, face: was.face === who ? '' : was.face } : withPerson(was, { who })))} /></Group>
              <details open={Boolean(look.face)}>
                <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">{t('amMix')}</summary>
                <div className="flex flex-col gap-2">
                <p className="text-sm text-gray-300">{t('amMixNote')}</p>
                <Pictures label={t('amMix')} items={offer.faces} value={look.face} none={t('amNobody')} onPick={(id) => change({ face: id === offer.who ? '' : id })} />
                {look.face && (
                  <label className="flex flex-col gap-1 text-sm">
                    {t('amHowMuch', { percent: Math.round(look.faceMix * 100) })}
                    <input type="range" min="0" max="1" step="0.05" value={look.faceMix} onChange={(e) => { const faceMix = Number(e.target.value); go((was) => ({ ...was, look: { ...was.look, faceMix } })); }} className="h-11 w-full accent-cyan-500" />
                  </label>
                )}
              </div>
              </details>
              <Group title={t('amAdjustFace')}>
                {offer.parts.map((id) => <Slider key={id} id={id} value={look.tune[id] || 0} onPick={(v) => change((was) => ({ tune: { ...was.tune, [id]: v } }))} />)}
                <button disabled={!Object.values(look.tune).some(Boolean)} onClick={() => change({ tune: {} })} className={`self-start ${chip(false)} disabled:opacity-50`}>{t('amReset')}</button>
              </Group>
              <Group title={t('amSigns')} note={t('amSignsNote')}><Pictures named label={t('amSigns')} items={SIGNS} value={look.signs} none={t('amNone')} onPick={(id) => change((was) => ({ signs: !id ? [] : was.signs.includes(id) ? was.signs.filter((s) => s !== id) : [...was.signs, id] }))} /></Group>
              {canHaveBeard(look.age) && <Group title={t('amBeard')} note={look.beard ? t('amBeardNote') : ''}><Pictures named label={t('amBeard')} items={BEARDS} value={look.beard} none={t('amNone')} onPick={(id) => change({ beard: id })} /></Group>}
              <Group title={t('amGaze')}><Choices label={t('amGaze')} keys={GAZE_KEYS} value={look.gaze} onPick={(id) => change({ gaze: id })} /></Group>
            </>
          )}

          {part === 'top' && (
            <>
              <Group title={t('amHair')}>
                <Pictures label={t('amHairFrom')} items={HAIR_STYLES} value={look.hairStyle} onPick={(id) => change({ hairStyle: id })} />
                <Colors label={t('amHair')} colors={HAIR_COLORS} value={look.hair} onPick={(c) => change({ hair: c })} />
              </Group>
              <Group title={t('amHeadwear')} note={look.headwear ? t('amHeadwearNote') : ''}>
                <Pictures named label={t('amHeadwear')} items={HEADWEAR} value={look.headwear} none={t('amNone')} onPick={(id) => change({ headwear: id })} />
                {look.headwear && <Colors label={t(labelOf(HEADWEAR, look.headwear))} colors={CLOTHES_COLORS} value={look.headwearColor} onPick={(c) => change({ headwearColor: c })} />}
              </Group>
              <Group title={t('amAccessory')}>
                <Pictures named label={t('amAccessory')} items={ON_HEAD} value={look.accessories.filter((a) => HEAD_ACCESSORIES.includes(a))} onPick={(id) => change((was) => ({ accessories: toggleAccessory(was.accessories, id) }))} />
              </Group>
            </>
          )}

          {part === 'clothes' && (
            <>
              <Group title={t('amShirt')}>
                <Pictures named label={t('amShirt')} items={offer.tops} value={look.top} onPick={(id) => change({ top: id })} />
                <Colors label={t('amShirt')} colors={CLOTHES_COLORS} value={look.shirt} onPick={(c) => change({ shirt: c })} />
              </Group>
              <Group title={t('amPrint')}>
                <Pictures named label={t('amPrint')} items={PRINTS} value={look.print} none={t('amNone')} onPick={(id) => change({ print: id })} />
                {printById(look.print)?.dyed && <Colors label={t('amPrintColor')} colors={CLOTHES_COLORS} value={look.printColor} onPick={(c) => change({ printColor: c })} />}
              </Group>
              {offer.bottoms.length > 0 && <Group title={t('amBottom')}>
                <Pictures named label={t('amBottom')} items={offer.bottoms} value={look.bottom} onPick={(id) => change({ bottom: id })} />
                <Colors label={t('amBottom')} colors={CLOTHES_COLORS} value={look.trousers} onPick={(c) => change({ trousers: c })} />
              </Group>}
              <Group title={t('amOver')}>
                <Pictures named label={t('amOver')} items={OVERS} value={look.over} none={t('amNone')} onPick={(id) => change({ over: id })} />
                {look.over && <Colors label={t(labelOf(OVERS, look.over))} colors={CLOTHES_COLORS} value={look.overColor} onPick={(c) => change({ overColor: c })} />}
              </Group>
              <Group title={t('amWorn')} note={look.accessories.includes('glucose') && (human ? armHidden : armCovered)(look) ? t('amGlucoseNote') : ''}>
                <Pictures named label={t('amWorn')} items={ON_BODY} value={look.accessories.filter((a) => BODY_ACCESSORIES.includes(a))} onPick={(id) => change((was) => ({ accessories: toggleAccessory(was.accessories, id) }))} />
              </Group>
            </>
          )}

          <Group title={t('amTry')}>
            <div role="group" aria-label={t('amPose')} className="flex flex-wrap gap-1.5">
              {Object.entries(POSES).map(([id, label]) => <button key={id} aria-pressed={pose === id} onClick={() => { setPose(id); setClose(false); }} className={chip(pose === id)}>{t(label)}</button>)}
            </div>
            <div role="group" aria-label={t('mouthEach')} className="flex flex-wrap gap-1.5">
              {SOUNDS.map((s) => (
                <button key={s} aria-pressed={held === s} onClick={() => { audioRef.current?.pause(); setClose(true); setHeld(held === s ? '' : s); }} className={chip(held === s)}>{LETTERS[s]}</button>
              ))}
            </div>
          </Group>

          <Group title={t('amSave')}>
            <input aria-label={t('amName')} placeholder={t('amName')} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} className={FIELD} />
            <p className="text-sm text-gray-300">{t('amDraftKept')}</p>
            {!isAuthenticated && <p role="note" className="text-sm text-amber-200">{t('amSignIn')}</p>}
            <div className="flex"><button onClick={save} disabled={!isAuthenticated || saving.step === 'busy' || state !== 'ready'} className={PRIMARY}>{saving.step === 'busy' ? t('amSaving') : t('amSaveButton')}</button></div>
            {saving.step === 'done' && <p role="status" className="text-sm text-green-300">{t('amSaved', { mb: saving.mb })}</p>}
            {saving.step === 'failed' && <p role="alert" className="text-sm text-amber-200">{t('amSaveFailed')}</p>}
          </Group>
          <p className="text-xs text-gray-400">
            {t('amCredits')}{" "}
            <a href={`${import.meta.env.BASE_URL}licenses.txt`} target="_blank" rel="noreferrer" className="underline">{t('licencesLink')}</a>
          </p>
        </div>
      </main>
    </div>
  );
}
