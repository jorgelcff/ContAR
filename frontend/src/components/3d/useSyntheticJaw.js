import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { createJawDebugVisuals, repositionSyntheticJaw } from '../../utils/syntheticJaw';
import { resolveJawBones } from './jawBones';

/**
 * The jaw made for a face that has none (utils/syntheticJaw.js), and the
 * editor's way of moving it: by sliders, or by a tap on the mouth.
 */
export function useSyntheticJaw({
  onJawApi, manualJawBoneName,
  containerRef, sceneRef, cameraRef, avatarRef, boneMapperRef, jawBonesRef, lipSyncControllerRef,
}) {
  const syntheticJawRef = useRef(null);
  // Mirrors syntheticJawRef.current: refs can't be read during render, so this
  // is what the "jaw placement" button's visibility reacts to.
  const [hasSyntheticJaw, setHasSyntheticJaw] = useState(false);
  const jawDebugVisualsRef = useRef(null);
  const jawGuideTimerRef = useRef(null);
  const [jawPlacementMode, setJawPlacementMode] = useState(false);
  const [jawOffset, setJawOffset] = useState({ x: 0, y: 0, z: 0 });
  const [jawRadius, setJawRadius] = useState(0.05);
  const [jawBaseWorldPos, setJawBaseWorldPos] = useState(null);
  const onJawApiRef = useRef(onJawApi);
  useEffect(() => {
    onJawApiRef.current = onJawApi;
  }, [onJawApi]);

  // The jaw guide (a dot and a yellow wireframe) used to sit on the face of
  // every avatar without a mouth of its own, for everyone, all the time. It is
  // an aid for placing the jaw: it shows for a moment after each adjustment.
  const rebuildJawGuide = useCallback((jawBone, radius, show = false) => {
    clearTimeout(jawGuideTimerRef.current);
    jawDebugVisualsRef.current?.dispose();
    const guide = createJawDebugVisuals(sceneRef.current, jawBone, radius);
    const setVisible = (visible) => {
      guide.marker.visible = visible;
      guide.radiusSphere.visible = visible;
    };
    setVisible(show);
    if (show) jawGuideTimerRef.current = setTimeout(() => setVisible(false), 3000);
    jawDebugVisualsRef.current = guide;
  }, [sceneRef]);

  /** For each character that arrives: its made jaw, or nothing if it needed none. */
  const adoptJaw = useCallback((made) => {
    syntheticJawRef.current = null;
    setHasSyntheticJaw(false);
    jawDebugVisualsRef.current?.dispose();
    jawDebugVisualsRef.current = null;
    setJawBaseWorldPos(null);
    setJawOffset({ x: 0, y: 0, z: 0 });
    if (made) {
      syntheticJawRef.current = made.jawBone;
      setHasSyntheticJaw(true);
      setJawRadius(made.radius);
      rebuildJawGuide(made.jawBone, made.radius);
      onJawApiRef.current?.({ hasSyntheticJaw: true, radius: made.radius });
    } else {
      onJawApiRef.current?.(null);
    }
  }, [rebuildJawGuide]);

  const jawRepositionHandler = useCallback((offset, radius) => {
    const model = avatarRef.current;
    const jawBone = syntheticJawRef.current;
    const boneMapper = boneMapperRef.current;
    const basePos = jawBaseWorldPos;
    if (!model || !jawBone || !boneMapper || !basePos) return;
    const newPos = basePos.clone().add(new THREE.Vector3(offset.x, offset.y, offset.z));
    const result = repositionSyntheticJaw(model, jawBone, newPos, boneMapper, radius);
    jawBone.updateWorldMatrix(true, false);
    const lipSync = lipSyncControllerRef.current;
    if (lipSync) lipSync._jawRestQuat = jawBone.quaternion.clone();
    jawBone.userData.__jawRestQuat = jawBone.quaternion.clone();
    rebuildJawGuide(jawBone, result.radius, true);
    const jawBones = resolveJawBones(model, manualJawBoneName, boneMapper);
    jawBonesRef.current = jawBones;
    return result;
  }, [jawBaseWorldPos, manualJawBoneName, rebuildJawGuide, avatarRef, boneMapperRef, jawBonesRef, lipSyncControllerRef]);

  useEffect(() => {
    if (!syntheticJawRef.current) { onJawApiRef.current?.(null); return; }
    onJawApiRef.current?.({
      hasSyntheticJaw: true,
      jawPlacementMode,
      jawOffset,
      jawRadius,
      hasBasePos: !!jawBaseWorldPos,
      startPlacement: () => setJawPlacementMode(true),
      setOffset: (newOffset) => {
        setJawOffset(newOffset);
        jawRepositionHandler(newOffset, jawRadius);
      },
      setRadius: (newRadius) => {
        setJawRadius(newRadius);
        jawRepositionHandler(jawOffset, newRadius);
      },
    });
  }, [jawPlacementMode, jawOffset, jawRadius, jawBaseWorldPos, jawRepositionHandler]);

  // ── Jaw placement click handler ──────────────────────────────────────
  useEffect(() => {
    if (!jawPlacementMode) return;
    const container = containerRef.current;
    const camera = cameraRef.current;
    if (!container || !camera) return;

    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();

    const handleClick = (e) => {
      const rect = container.getBoundingClientRect();
      mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(mouse, camera);
      const model = avatarRef.current;
      if (!model) return;

      const meshes = [];
      model.traverse((n) => { if (n.isMesh) meshes.push(n); });
      const hits = raycaster.intersectObjects(meshes, false);
      if (!hits.length) return;

      const hitPoint = hits[0].point;
      const jawBone = syntheticJawRef.current;
      const boneMapper = boneMapperRef.current;
      if (!jawBone || !boneMapper) return;

      const { radius, affected } = repositionSyntheticJaw(
        model, jawBone, hitPoint, boneMapper,
      );

      // Store base position and reset sliders
      setJawBaseWorldPos(hitPoint.clone());
      setJawRadius(radius);
      setJawOffset({ x: 0, y: 0, z: 0 });

      // Update rest quat for lip sync
      jawBone.updateWorldMatrix(true, false);
      const lipSync = lipSyncControllerRef.current;
      if (lipSync) {
        lipSync._jawRestQuat = jawBone.quaternion.clone();
      }
      // Update jawBones ref for SceneCanvas animation loop
      jawBone.userData.__jawRestQuat = jawBone.quaternion.clone();

      rebuildJawGuide(jawBone, radius, true);

      // Re-resolve jaw bones so the animation loop uses the repositioned bone
      const jawBones = resolveJawBones(model, manualJawBoneName, boneMapper);
      jawBonesRef.current = jawBones;

      setJawPlacementMode(false);
      if (import.meta.env.DEV) {
        console.log(`[SyntheticJaw] placed at [${hitPoint.toArray().map(n => n.toFixed(4)).join(', ')}], ${affected} vertices`);
      }
    };

    container.addEventListener('click', handleClick, { once: true });
    return () => container.removeEventListener('click', handleClick);
  }, [jawPlacementMode, manualJawBoneName, rebuildJawGuide, containerRef, cameraRef, avatarRef, boneMapperRef, jawBonesRef, lipSyncControllerRef]);

  const startPlacement = useCallback(() => setJawPlacementMode(true), []);
  return { hasSyntheticJaw, jawPlacementMode, startPlacement, adoptJaw };
}
