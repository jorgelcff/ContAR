import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { marginFor, rectOf, withinReach } from '../../utils/avatarHit';

/** Calls back when a tap lands on the narrator, with room around it. */
export function useAvatarTap(onAvatarTap, { containerRef, avatarRef, cameraRef }) {
  const avatarTapRef = useRef(onAvatarTap);
  useEffect(() => { avatarTapRef.current = onAvatarTap; }, [onAvatarTap]);
  const listensForTap = Boolean(onAvatarTap);
  useEffect(() => {
    const container = containerRef.current;
    if (!listensForTap || !container) return undefined;
    let down = null;
    const onDown = (e) => { down = { x: e.clientX, y: e.clientY }; };
    const onUp = (e) => {
      // A drag turns the camera; only a tap that stayed put is a tap.
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 12) return;
      down = null;
      const model = avatarRef.current;
      const camera = cameraRef.current;
      if (!model || !camera) return;
      const rect = container.getBoundingClientRect();
      const box = new THREE.Box3().setFromObject(model);
      if (box.isEmpty()) return;
      const corners = [];
      for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
        const p = new THREE.Vector3(x, y, z).project(camera);
        // Behind the camera, a corner projects to nonsense.
        if (p.z <= 1) corners.push({ x: (p.x + 1) / 2 * rect.width, y: (1 - p.y) / 2 * rect.height });
      }
      const point = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      if (withinReach(point, rectOf(corners), marginFor(rect.width, rect.height))) avatarTapRef.current?.();
    };
    container.addEventListener('pointerdown', onDown);
    container.addEventListener('pointerup', onUp);
    return () => {
      container.removeEventListener('pointerdown', onDown);
      container.removeEventListener('pointerup', onUp);
    };
  }, [listensForTap, containerRef, avatarRef, cameraRef]);
}
