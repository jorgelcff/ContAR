import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as THREE from 'three';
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
  ACCESSORIES, BASES, CLOTHES_COLORS, HAIR_COLORS, HAIR_STYLES, NEW_LOOK, SKIN_TONES, ownHair, withAge, withBase,
} from '../utils/avatarMaker';
import { BOTTOMS, HEADWEAR, OVERS, TOPS, ownBottom } from '../utils/outfits';
import { buildLook, lookToFile } from '../utils/avatarBuild';

const FIELD = 'w-full rounded-lg border border-gray-600 bg-gray-900 px-3 py-2.5 text-base text-white focus:border-cyan-500 focus:outline-none sm:text-sm';
const PRIMARY = 'flex min-h-12 flex-1 items-center justify-center rounded-lg bg-cyan-700 px-4 text-sm font-semibold text-white hover:bg-cyan-600 disabled:opacity-50';
const chip = (on) => `min-h-11 min-w-11 rounded-lg px-3 text-sm font-medium ${on ? 'bg-gray-200 text-gray-900' : 'bg-gray-700 text-gray-200 hover:bg-gray-600'}`;
const LETTERS = { A: 'A', B: 'P · B · M', C: 'E · I', D: 'T · D · N · L', E: 'O', F: 'U', G: 'F · V', H: 'S · CH' };
const POSES = { idle: 'amPoseStill', wave: 'amPoseWave', point: 'amPosePoint', walk: 'amPoseWalk' };
const AGE_KEYS = { child: 'amAgeChild', teen: 'amAgeTeen', adult: 'amAgeAdult', elder: 'amAgeElder' };
const BUILD_KEYS = { slim: 'amBuildSlim', medium: 'amBuildMedium', wide: 'amBuildWide' };
const AID_KEYS = { wheelchair: 'amAidWheelchair', cane: 'amAidCane', whitecane: 'amAidWhiteCane' };
const LIMB_KEYS = { leg: 'amLimbLeg', arm: 'amLimbArm' };
const PARTS = { body: 'amPartBody', head: 'amPartHead', clothes: 'amPartClothes' };
const keysOf = (list) => Object.fromEntries(list.map((c) => [c.id, c.labelKey]));
const [TOP_KEYS, BOTTOM_KEYS, OVER_KEYS, HEADWEAR_KEYS] = [TOPS, BOTTOMS, OVERS, HEADWEAR].map(keysOf);
const ACCESSORY_KEYS = { glasses: 'amGlasses', hearing: 'amHearing', headphones: 'amHeadphones' };

const tools = {
  load: (url) => new Promise((resolve, reject) => { createAvatarGLTFLoader().load(url, resolve, undefined, reject); }),
  loadImage: (url) => new THREE.ImageLoader().loadAsync(url),
};

function Group({ title, note, children }) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-semibold">{title}</legend>
      {children}
      {note && <p className="text-sm text-gray-300">{note}</p>}
    </fieldset>
  );
}

function Faces({ label, items, value, none, onPick }) {
  const { t } = useTranslation();
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {none && <button aria-pressed={!value} onClick={() => onPick('')} className={chip(!value)}>{none}</button>}
      {items.map((c) => (
        <button key={c.id} aria-pressed={value === c.id} aria-label={t(c.labelKey)} title={t(c.labelKey)} onClick={() => onPick(c.id)}
          className={`h-16 w-14 overflow-hidden rounded-lg border-2 ${value === c.id ? 'border-cyan-400' : 'border-gray-700 hover:border-gray-500'}`}>
          <img src={c.picture} alt="" className="h-full w-full object-cover object-top" />
        </button>
      ))}
    </div>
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
  const [look, setLook] = useState(NEW_LOOK);
  const [state, setState] = useState('loading'); // loading | ready | failed
  const [attempt, setAttempt] = useState(0);
  const [pose, setPose] = useState('idle');
  const [close, setClose] = useState(false);
  const [part, setPart] = useState('body'); // body | head | clothes
  const [held, setHeld] = useState('');
  const [name, setName] = useState('');
  const [voice, setVoice] = useState('idle'); // idle | busy | failed
  const [saving, setSaving] = useState({ step: 'idle' }); // idle | busy | done | failed
  const canvasRef = useRef(null);
  const audioRef = useRef(null);
  const stage = useRef(null);
  const live = useRef({ held: '', close: false, cues: [], look, pose: 'idle' });
  const spoken = useRef({ of: '', url: '' });
  const language = baseLanguage(i18n.language);

  const change = (part) => {
    setLook((was) => ({ ...was, ...part }));
    setSaving((s) => (s.step === 'busy' ? s : { step: 'idle' }));
  };

  useEffect(() => { live.current.held = held; live.current.close = close; }, [held, close]);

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
    stage.current = { scene, actor: null, view: null };
    let raf = 0;
    let last = performance.now();
    const frame = (now) => {
      raf = requestAnimationFrame(frame);
      const delta = Math.min(0.1, (now - last) / 1000);
      last = now;
      const { actor, view } = stage.current;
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
        const near = live.current.close;
        const at = near ? view.face : view.middle;
        camera.position.copy(at).addScaledVector(view.forward, near ? 0.95 : 4.6).addScaledVector(view.left, near ? 0.2 : 0.6);
        camera.lookAt(at);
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
      stage.current = null;
      if (kept.url) URL.revokeObjectURL(kept.url);
      renderer.dispose();
    };
  }, []);

  // Another body, face, hair or accessory is built apart, and takes the stage
  // only when whole; until then the one before stays.
  const { base, face, hairStyle, age, build, top, bottom, over, headwear, aid, limb } = look;
  const worn = look.accessories.join();
  useEffect(() => {
    let active = true;
    setState('loading');
    buildLook({ ...live.current.look, base, face, hairStyle, age, build, top, bottom, over, headwear, aid, limb, accessories: worn ? worn.split(',') : [] }, tools).then((built) => {
      const on = stage.current;
      if (!active || !on) { disposeObject3D(built.gltf.scene); return; }
      const { scene: model } = built.gltf;
      const actor = new AvatarActor(built.gltf);
      const { forward, left } = faceFrame(model, actor.boneMapper);
      const head = actor.headPosition();
      const view = { forward, left, face: head.clone().add(new THREE.Vector3(0, 0.05, 0)), middle: head.clone().setY(head.y * 0.56) };
      if (on.actor) { on.scene.remove(on.actor.model); on.actor.dispose(); disposeObject3D(on.actor.model); }
      Object.assign(on, { actor, view, built });
      on.scene.add(model);
      // Chosen while this was being built.
      built.setMix(live.current.look.faceMix);
      built.paint(live.current.look);
      actor.apply(live.current.pose);
      actor.usePreset(live.current.pose);
      setState('ready');
    }).catch((err) => { console.warn('Avatar not built:', err?.message || err); if (active) setState('failed'); });
    return () => { active = false; };
  }, [base, face, hairStyle, age, build, top, bottom, over, headwear, aid, limb, worn, attempt]);

  const { faceMix, skin, shirt, trousers, hair, overColor, headwearColor, aidColor } = look;
  useEffect(() => { live.current.look = look; }, [look]);
  useEffect(() => { stage.current?.built?.setMix(faceMix); }, [faceMix]);
  useEffect(() => { stage.current?.built?.paint({ skin, shirt, trousers, hair, faceMix, age, overColor, headwearColor, aidColor }); }, [skin, shirt, trousers, hair, faceMix, age, overColor, headwearColor, aidColor]);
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

  const loading = state === 'loading';
  return (
    <div className="flex min-h-dvh flex-col bg-gray-950 text-white">
      <Header />
      <main data-testid="avatar-maker" data-state={state} className="mx-auto grid w-full max-w-6xl flex-1 content-start gap-5 p-4 lg:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="lg:col-span-2">
          <h1 className="text-base font-semibold">{t('amTitle')}</h1>
          <p className="text-sm text-gray-300">{t('amIntro')}</p>
        </div>

        <div className="sticky top-0 z-10 -mx-4 flex flex-col gap-2 self-start bg-gray-950 px-4 pb-2 lg:top-4 lg:mx-0 lg:px-0">
          <div className="relative">
            <canvas ref={canvasRef} className="block h-[38dvh] w-full rounded-lg bg-gray-800 lg:h-[62dvh]" />
            {loading && <p role="status" className="absolute inset-x-0 bottom-3 text-center text-sm">{t('amBuilding')}</p>}
          </div>
          {state === 'failed' && (
            <div role="alert" className="flex items-center justify-between gap-3 text-sm text-amber-200">
              {t('amFailed')}
              <button onClick={() => setAttempt((n) => n + 1)} className={chip(false)}>{t('amRetry')}</button>
            </div>
          )}
          <div className="flex gap-2">
            <button aria-pressed={close} onClick={() => setClose(true)} className={`flex-1 ${chip(close)}`}>{t('amFace')}</button>
            <button aria-pressed={!close} onClick={() => setClose(false)} className={`flex-1 ${chip(!close)}`}>{t('amWhole')}</button>
            <button onClick={speak} disabled={!isAuthenticated || voice === 'busy' || state !== 'ready'} className={`flex-1 ${chip(false)} disabled:opacity-50`}>
              {voice === 'busy' ? t('dlgMakingAudio') : t('mouthSpeak')}
            </button>
          </div>
          {voice === 'failed' && <p role="alert" className="text-sm text-amber-200">{t('mouthFailed')}</p>}
          <audio ref={audioRef} className="hidden" />
        </div>

        <div className="flex flex-col gap-6">
          <div role="group" aria-label={t('amParts')} className="flex gap-2">
            {Object.entries(PARTS).map(([id, key]) => <button key={id} aria-pressed={part === id} onClick={() => { setPart(id); setClose(id === 'head'); }} className={`flex-1 ${chip(part === id)}`}>{t(key)}</button>)}
          </div>

          {part === 'body' && (
            <>
              <Group title={t('amBase')}>
                <Faces label={t('amBase')} items={BASES} value={base} onPick={(id) => { setLook((was) => withBase(was, id)); setSaving({ step: 'idle' }); }} />
              </Group>
              <Group title={t('amAge')}><Choices label={t('amAge')} keys={AGE_KEYS} value={age} onPick={(id) => change(withAge(look, id))} /></Group>
              <Group title={t('amBuild')}><Choices label={t('amBuild')} keys={BUILD_KEYS} value={build} onPick={(id) => change({ build: id })} /></Group>
              <Group title={t('amSkin')}><Colors label={t('amSkin')} colors={SKIN_TONES} value={skin} onPick={(c) => change({ skin: c })} /></Group>
              <Group title={t('amAid')}>
                <Choices label={t('amAid')} keys={AID_KEYS} value={aid} none={t('amNone')} onPick={(id) => change({ aid: id })} />
                {['wheelchair', 'cane'].includes(aid) && <Colors label={t(AID_KEYS[aid])} colors={CLOTHES_COLORS} value={aidColor} onPick={(c) => change({ aidColor: c })} />}
              </Group>
              <Group title={t('amLimb')} note={limb === 'leg' ? t('amLimbNote') : ''}><Choices label={t('amLimb')} keys={LIMB_KEYS} value={limb} none={t('amNone')} onPick={(id) => change({ limb: id })} /></Group>
            </>
          )}

          {part === 'head' && (
            <>
              <Group title={t('amMix')} note={t('amMixNote')}>
                <Faces label={t('amMix')} items={BASES.filter((b) => b.id !== base)} value={face} none={t('amNobody')} onPick={(id) => change({ face: id })} />
                {face && (
                  <label className="flex flex-col gap-1 text-sm">
                    {t('amHowMuch', { percent: Math.round(faceMix * 100) })}
                    <input type="range" min="0" max="1" step="0.05" value={faceMix} onChange={(e) => change({ faceMix: Number(e.target.value) })} className="h-11 w-full accent-cyan-500" />
                  </label>
                )}
              </Group>
              <Group title={t('amHair')}>
                <Faces label={t('amHairFrom')} items={HAIR_STYLES} value={hairStyle || ownHair(base)} onPick={(id) => change({ hairStyle: id })} />
                <Colors label={t('amHair')} colors={HAIR_COLORS} value={hair} onPick={(c) => change({ hair: c })} />
              </Group>
              <Group title={t('amHeadwear')} note={headwear ? t('amHeadwearNote') : ''}>
                <Choices label={t('amHeadwear')} keys={HEADWEAR_KEYS} value={headwear} none={t('amNone')} onPick={(id) => change({ headwear: id })} />
                {headwear && <Colors label={t(HEADWEAR_KEYS[headwear])} colors={CLOTHES_COLORS} value={headwearColor} onPick={(c) => change({ headwearColor: c })} />}
              </Group>
              <Group title={t('amAccessory')}>
                <div role="group" aria-label={t('amAccessory')} className="flex flex-wrap gap-2">
                  {ACCESSORIES.map((a) => {
                    const on = look.accessories.includes(a);
                    return <button key={a} aria-pressed={on} onClick={() => change({ accessories: on ? look.accessories.filter((x) => x !== a) : [...look.accessories, a] })} className={chip(on)}>{t(ACCESSORY_KEYS[a])}</button>;
                  })}
                </div>
              </Group>
            </>
          )}

          {part === 'clothes' && (
            <>
              <Group title={t('amShirt')}>
                <Choices label={t('amShirt')} keys={TOP_KEYS} value={top || base} onPick={(id) => change({ top: id })} />
                <Colors label={t('amShirt')} colors={CLOTHES_COLORS} value={shirt} onPick={(c) => change({ shirt: c })} />
              </Group>
              <Group title={t('amBottom')}>
                <Choices label={t('amBottom')} keys={BOTTOM_KEYS} value={bottom || ownBottom(base)} onPick={(id) => change({ bottom: id })} />
                <Colors label={t('amBottom')} colors={CLOTHES_COLORS} value={trousers} onPick={(c) => change({ trousers: c })} />
              </Group>
              <Group title={t('amOver')}>
                <Choices label={t('amOver')} keys={OVER_KEYS} value={over} none={t('amNone')} onPick={(id) => change({ over: id })} />
                {over && <Colors label={t(OVER_KEYS[over])} colors={CLOTHES_COLORS} value={overColor} onPick={(c) => change({ overColor: c })} />}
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
            {!isAuthenticated && <p role="note" className="text-sm text-amber-200">{t('amSignIn')}</p>}
            <div className="flex"><button onClick={save} disabled={!isAuthenticated || saving.step === 'busy' || state !== 'ready'} className={PRIMARY}>{saving.step === 'busy' ? t('amSaving') : t('amSaveButton')}</button></div>
            {saving.step === 'done' && <p role="status" className="text-sm text-green-300">{t('amSaved', { mb: saving.mb })}</p>}
            {saving.step === 'failed' && <p role="alert" className="text-sm text-amber-200">{t('amSaveFailed')}</p>}
          </Group>
          <p className="text-xs text-gray-400">{t('amCredits')}</p>
        </div>
      </main>
    </div>
  );
}
