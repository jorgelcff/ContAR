import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { ARPoseRig, createARLipSync, createAvatarGLTFLoader, disposeObject3D } from '../../pages/ar/arShared';
import { visemeFrameAt } from '../../utils/visemeTrack';
import { SHOTS, shotAt, shotPosition, stageOffset } from '../../utils/stageCamera';

const base = import.meta.env.BASE_URL;
const URUCUM = 0xc8472b;
const DEG = Math.PI / 180;

/**
 * The avatar on the landing page: the product itself, not a picture of it. It
 * is posed, gestured and lip-synced by the same code that plays a story in AR.
 *
 * Loaded lazily by LandingPage, which shows a still until `onReady`. Everything
 * per-frame is read from refs, so scrolling and speaking never re-render React.
 */
export default function NarratorStage({ progressRef, audioRef, speaking, speech, reducedMotion, onReady, onError }) {
  const hostRef = useRef(null);
  const rigRef = useRef(null);
  const liveRef = useRef({ speaking, speech });
  const callbacks = useRef({ onReady, onError });

  useEffect(() => { callbacks.current = { onReady, onError }; }, [onReady, onError]);

  useEffect(() => {
    liveRef.current = { speaking, speech };
    const rig = rigRef.current;
    if (!rig) return;
    rig.setNarrationTimeline(speaking ? speech.sentences : null);
    rig.apply(speaking ? 'speaker' : 'idle');
  }, [speaking, speech]);

  useEffect(() => {
    const host = hostRef.current;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch (err) {
      callbacks.current.onError?.(err);
      return undefined;
    }
    let disposed = false;
    let frame = 0;
    let visible = true;
    let model = null;
    let lipSync = null;
    let height = 1.8;
    let position = shotPosition(progressRef.current, SHOTS.length, reducedMotion);
    const clock = new THREE.Clock();

    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.domElement.setAttribute('aria-hidden', 'true');
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 60);

    // Three-point lighting in the brand's own colours: warm ivory key, ochre
    // rim that cuts the avatar out of the dark, cool ink fill.
    const key = new THREE.DirectionalLight(0xfff1dc, 2.4);
    const rim = new THREE.DirectionalLight(0xffb45c, 3.2);
    const fill = new THREE.HemisphereLight(0xc9c6ff, 0x3a1a12, 0.55);
    key.position.set(2.2, 3, 3.2);
    rim.position.set(-2.6, 2.6, -2.6);
    scene.add(key, rim, fill);
    scene.environmentIntensity = 0.55;

    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(1, 96),
      // Unlit and outside tone mapping, so it stays exactly the brand's urucum.
      new THREE.MeshBasicMaterial({ color: URUCUM, toneMapped: false, side: THREE.DoubleSide }),
    );
    scene.add(disc);

    // A soft contact shadow: enough to stand on, without a shadow pass.
    const shade = document.createElement('canvas');
    shade.width = shade.height = 128;
    const g = shade.getContext('2d');
    const grad = g.createRadialGradient(64, 64, 4, 64, 64, 62);
    grad.addColorStop(0, 'rgba(10,8,20,0.75)');
    grad.addColorStop(1, 'rgba(10,8,20,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    const shadowTexture = new THREE.CanvasTexture(shade);
    shadowTexture.colorSpace = THREE.SRGBColorSpace;
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: shadowTexture, transparent: true, depthWrite: false, toneMapped: false }),
    );
    shadow.rotation.x = -Math.PI / 2;
    scene.add(shadow);

    let environment = null;
    let lightsIn = false;
    // The photo is a frame of this same scene, so the canvas replaces it only
    // once it would draw the same thing: posed and fully lit.
    const reveal = () => {
      if (disposed || !model || !lightsIn) return;
      callbacks.current.onReady?.();
      wake();
    };
    new HDRLoader().load(`${base}brown_photostudio_01.hdr`, (texture) => {
      if (disposed) { texture.dispose(); return; }
      texture.mapping = THREE.EquirectangularReflectionMapping;
      environment = texture;
      scene.environment = texture;
      lightsIn = true;
      reveal();
    }, undefined, () => { lightsIn = true; reveal(); });

    const resize = () => {
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (!w || !h) return;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, w < 900 ? 1.5 : 1.75));
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      const off = stageOffset(w, h);
      camera.setViewOffset(w, h, off.x * w, off.y * h, w, h);
      camera.userData = { back: off.back, disc: off.disc };
      camera.updateProjectionMatrix();
    };

    const frameShot = () => {
      const s = shotAt(position);
      const dist = s.dist * height * camera.userData.back;
      const az = s.az * DEG;
      const el = s.el * DEG;
      const y = s.y * height;
      camera.position.set(Math.sin(az) * Math.cos(el) * dist, y + Math.sin(el) * dist, Math.cos(az) * Math.cos(el) * dist);
      camera.lookAt(0, y, 0);
      // Upright, the disc stays behind the avatar as seen from the camera.
      const behind = s.disc.back * height;
      disc.position.set(-Math.sin(az) * behind, Math.max(0.004, s.disc.y * height), -Math.cos(az) * behind);
      disc.rotation.set(-s.disc.tilt * 90 * DEG, az * (1 - s.disc.tilt), 0, 'YXZ');
      disc.scale.setScalar(s.disc.r * height * camera.userData.disc);
      shadow.scale.setScalar(height * 0.62);
      shadow.position.y = 0.008;
    };

    const tick = () => {
      frame = 0;
      if (disposed || !visible || document.hidden) return;
      const dt = Math.min(clock.getDelta(), 0.1);
      const target = shotPosition(progressRef.current, SHOTS.length, reducedMotion);
      position = reducedMotion ? target : position + (target - position) * (1 - Math.exp(-dt * 6));

      const audio = audioRef.current;
      const talking = liveRef.current.speaking;
      // With reduced motion the body holds still, unless asked to speak.
      if (rigRef.current && (!reducedMotion || talking)) {
        if (talking && audio) rigRef.current.setNarrationTime(audio.currentTime);
        rigRef.current.update(dt);
      }
      // The recordings carry Azure's own viseme timing, so the lips shape each
      // sound instead of just opening with the volume.
      lipSync?.setVisemeFrame(visemeFrameAt(talking ? liveRef.current.speech.visemes : null, audio?.currentTime));
      frameShot();
      renderer.render(scene, camera);
      frame = requestAnimationFrame(tick);
    };
    const wake = () => {
      if (frame || disposed || !visible || document.hidden) return;
      clock.getDelta();
      frame = requestAnimationFrame(tick);
    };

    const ro = new ResizeObserver(resize);
    ro.observe(host);
    resize();
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; wake(); });
    io.observe(host);
    document.addEventListener('visibilitychange', wake);

    // Models are cached for a week (nginx.conf) while the photo is checked on
    // every visit, so a returning visitor saw the new photo turn into the old
    // avatar. Raise the number whenever the file changes.
    createAvatarGLTFLoader().load(`${base}landing/narrador.glb?v=2`, (gltf) => {
      if (disposed) { disposeObject3D(gltf.scene); return; }
      const loaded = gltf.scene;
      loaded.traverse((n) => { if (n.isMesh) n.frustumCulled = false; });
      loaded.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(loaded, true);
      height = box.max.y - box.min.y;
      loaded.position.y -= box.min.y;
      const rig = new ARPoseRig(gltf, loaded);
      lipSync = createARLipSync(loaded, rig.boneMapper);
      // Its own idle, which came with the avatar, stands more relaxed than the
      // library's — and is one file less to download.
      rig.apply(liveRef.current.speaking ? 'speaker' : 'idle');
      rig.setNarrationTimeline(liveRef.current.speaking ? liveRef.current.speech.sentences : null);
      // The idle fades in from the bind pose. Run that out of sight, or the
      // photo dissolves into a second figure with its arms spread.
      for (let i = 0; i < 60; i += 1) rig.update(1 / 30);
      rigRef.current = rig;
      model = loaded;
      scene.add(loaded);
      reveal();
    }, undefined, (err) => { if (!disposed) callbacks.current.onError?.(err); });

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', wake);
      rigRef.current?.dispose();
      rigRef.current = null;
      disposeObject3D(scene);
      shadowTexture.dispose();
      environment?.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [audioRef, progressRef, reducedMotion]);

  return <div ref={hostRef} className="palco-canvas" />;
}
