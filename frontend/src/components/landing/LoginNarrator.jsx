import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { ARPoseRig, createAvatarGLTFLoader, disposeObject3D } from '../../pages/ar/arShared';
import { blink, caretX, gazeAt, reaction, refusal } from '../../utils/loginGaze';
import { NARRATOR_URL, createDisc, lightNarrator } from './narratorSet';

// Fractions of the avatar's height. On a phone the stage is a short strip.
const DESKTOP = { y: 0.74, dist: 1.75, disc: { y: 0.76, r: 0.4 } };
const PHONE = { y: 0.86, dist: 0.95, disc: { y: 0.86, r: 0.28 } };

// The model's eyes are wide open at rest, which up close reads as a stare.
const RESTING_LID = 0.2;

const ruler = document.createElement('canvas').getContext('2d');

/** The input being used, and the point on the page its text has reached. */
function readField() {
  const el = document.activeElement;
  if (el?.tagName !== 'INPUT') return null;
  const box = el.getBoundingClientRect();
  const password = /password/.test(el.autocomplete);
  const style = getComputedStyle(el);
  ruler.font = style.font;
  // Nothing about a password leaves this line but whether it is visible.
  const typed = password ? 0 : ruler.measureText(el.value).width;
  return {
    field: password ? 'password' : 'text',
    shown: password && el.type === 'text',
    point: { x: caretX({ left: box.left, width: box.width, padding: parseFloat(style.paddingLeft) || 0 }, typed), y: box.top + box.height / 2 },
  };
}

/**
 * The narrator beside the sign-in form, reacting to it: reads along while you
 * type, looks away from your password, shakes its head at a wrong one.
 *
 * It reads the focused input from the page, per frame, so typing never
 * re-renders React. `refusals` counts failed attempts.
 */
export default function LoginNarrator({ refusals, onReady, onError }) {
  const hostRef = useRef(null);
  const refusedAt = useRef(-Infinity);
  const callbacks = useRef({ onReady, onError });

  useEffect(() => { callbacks.current = { onReady, onError }; }, [onReady, onError]);
  useEffect(() => { if (refusals) refusedAt.current = performance.now(); }, [refusals]);

  useEffect(() => {
    const host = hostRef.current;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch (err) {
      callbacks.current.onError?.(err);
      return undefined;
    }
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 60);
    const timer = new THREE.Clock();
    const disc = createDisc();
    scene.add(disc);

    let disposed = false;
    let frame = 0;
    let rig = null;
    let model = null;
    let height = 1.8;
    let environment = null;
    let lightsIn = false;
    let pointer = null;
    let blinkAt = 2;
    let time = 0;
    let bones = null;
    let lids = [];
    const pose = { yaw: 0, pitch: 0, left: 0, right: 0 };
    const eyes = { yaw: 0, pitch: 0 };

    const resize = () => {
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (!w || !h) return;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h, false);
      const shot = window.innerWidth >= 1024 ? DESKTOP : PHONE;
      camera.aspect = w / h;
      camera.position.set(0, shot.y * height, shot.dist * height);
      camera.lookAt(0, shot.y * height, 0);
      camera.updateProjectionMatrix();
      disc.position.set(0, shot.disc.y * height, -0.5 * height);
      disc.scale.setScalar(shot.disc.r * height);
    };

    // Turns a bone about the page's axes, whatever the bone's own are.
    const parent = new THREE.Quaternion();
    const turn = new THREE.Quaternion();
    const angles = new THREE.Euler(0, 0, 0, 'YXZ');
    const rotate = (bone, yaw, pitch) => {
      bone.parent.getWorldQuaternion(parent);
      turn.setFromEuler(angles.set(pitch, yaw, 0));
      bone.quaternion.premultiply(parent).premultiply(turn).premultiply(parent.invert());
    };

    // Where the idle itself has the face pointing. It stands looking well off
    // to one side, so turning from there never reached the form. Smoothed, so
    // the aim corrects the stance but leaves its small movements alone.
    const facing = new THREE.Vector3();
    const idle = { yaw: 0, pitch: 0 };
    const trackIdle = (blend) => {
      bones.head.getWorldQuaternion(turn).multiply(bones.headBind);
      facing.set(0, 0, 1).applyQuaternion(turn);
      idle.yaw += (Math.atan2(facing.x, facing.z) - idle.yaw) * blend;
      idle.pitch += (Math.asin(-facing.y) - idle.pitch) * blend;
    };

    const headPoint = new THREE.Vector3();
    const react = (dt) => {
      const box = host.getBoundingClientRect();
      bones.head.getWorldPosition(headPoint).project(camera);
      const head = {
        x: box.left + ((headPoint.x + 1) / 2) * box.width,
        y: box.top + ((1 - headPoint.y) / 2) * box.height,
      };
      const using = readField();
      const point = using?.point || pointer;
      const gaze = point ? gazeAt(head, point, 700) : { yaw: 0, pitch: 0 };
      const goal = reaction({ field: using?.field ?? null, shown: using?.shown, gaze });
      trackIdle(1 - Math.exp(-dt * 1.5));
      const slow = 1 - Math.exp(-dt * 6);
      const fast = 1 - Math.exp(-dt * 16);
      pose.yaw += (goal.yaw - pose.yaw) * slow;
      pose.pitch += (goal.pitch - pose.pitch) * slow;
      pose.left += (goal.left - pose.left) * fast;
      pose.right += (goal.right - pose.right) * fast;
      // The eyes get there before the head, then settle back as it catches up.
      eyes.yaw += (THREE.MathUtils.clamp(goal.yaw - pose.yaw * 0.8, -0.45, 0.45) - eyes.yaw) * fast;
      eyes.pitch += (THREE.MathUtils.clamp(goal.pitch - pose.pitch * 0.8, -0.25, 0.25) - eyes.pitch) * fast;

      const yaw = pose.yaw * 0.8 - idle.yaw + refusal((performance.now() - refusedAt.current) / 1000);
      const pitch = pose.pitch * 0.8 - idle.pitch;
      rotate(bones.neck, yaw * 0.4, pitch * 0.4);
      bones.neck.updateWorldMatrix(false, false);
      rotate(bones.head, yaw * 0.6, pitch * 0.6);
      bones.head.updateWorldMatrix(false, false);
      for (const eye of bones.eyes) rotate(eye, eyes.yaw, eyes.pitch);

      if (time > blinkAt + 0.2) blinkAt = time + 2 + Math.random() * 3;
      const lid = blink(time - blinkAt);
      for (const { mesh, left, right } of lids) {
        mesh.morphTargetInfluences[left] = Math.max(RESTING_LID, pose.left, lid);
        mesh.morphTargetInfluences[right] = Math.max(RESTING_LID, pose.right, lid);
      }
    };

    // The mixer skips writing a bone whose value did not change, so what was
    // added last frame has to be taken off first or it would pile up.
    const turned = () => [bones.neck, bones.head, ...bones.eyes];
    let clean = null;
    const step = (dt) => {
      if (clean) turned().forEach((b, i) => b.quaternion.copy(clean[i]));
      rig.update(dt);
      clean = turned().map((b) => b.quaternion.clone());
      model.updateMatrixWorld(true);
    };

    const tick = () => {
      frame = 0;
      if (disposed || document.hidden || !model) return;
      const dt = Math.min(timer.getDelta(), 0.1);
      time += dt;
      step(dt);
      react(dt);
      renderer.render(scene, camera);
      frame = requestAnimationFrame(tick);
    };
    const wake = () => {
      if (frame || disposed || document.hidden) return;
      timer.getDelta();
      frame = requestAnimationFrame(tick);
    };
    // The photo is a frame of this scene: replace it only once it would match.
    const reveal = () => {
      if (disposed || !model || !lightsIn) return;
      resize();
      tick();
      callbacks.current.onReady?.();
    };

    lightNarrator(scene, (texture) => {
      if (disposed) { texture?.dispose(); return; }
      environment = texture;
      scene.environment = texture;
      lightsIn = true;
      reveal();
    });

    createAvatarGLTFLoader().load(NARRATOR_URL, (gltf) => {
      if (disposed) { disposeObject3D(gltf.scene); return; }
      const loaded = gltf.scene;
      loaded.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(loaded, true);
      height = box.max.y - box.min.y;
      loaded.position.y -= box.min.y;
      loaded.traverse((n) => {
        if (!n.isMesh) return;
        n.frustumCulled = false;
        const { eyeBlinkLeft: left, eyeBlinkRight: right } = n.morphTargetDictionary || {};
        if (left !== undefined && right !== undefined) lids.push({ mesh: n, left, right });
      });
      const find = (name) => loaded.getObjectByName(name);
      bones = { neck: find('Neck'), head: find('Head'), eyes: [find('LeftEye'), find('RightEye')].filter(Boolean) };
      if (bones.head) bones.headBind = bones.head.getWorldQuaternion(new THREE.Quaternion()).invert();
      if (!bones.neck || !bones.head) { callbacks.current.onError?.(new Error('avatar without a neck')); return; }
      rig = new ARPoseRig(gltf, loaded);
      model = loaded;
      scene.add(loaded);
      rig.apply('idle');
      // Run the fade out of the bind pose before anyone sees it.
      for (let i = 0; i < 60; i += 1) step(1 / 30);
      trackIdle(1);
      reveal();
    }, undefined, (err) => { if (!disposed) callbacks.current.onError?.(err); });

    const onPointer = (e) => { if (e.pointerType === 'mouse') pointer = { x: e.clientX, y: e.clientY }; };
    const onLeave = () => { pointer = null; };
    const ro = new ResizeObserver(resize);
    ro.observe(host);
    window.addEventListener('pointermove', onPointer, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
    document.addEventListener('visibilitychange', wake);

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      ro.disconnect();
      window.removeEventListener('pointermove', onPointer);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      document.removeEventListener('visibilitychange', wake);
      rig?.dispose();
      disposeObject3D(scene);
      environment?.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return <div ref={hostRef} aria-hidden="true" className="absolute inset-0 [&>canvas]:block [&>canvas]:h-full [&>canvas]:w-full" />;
}
