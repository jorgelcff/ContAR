import React, { useEffect, useState } from 'react';
import * as THREE from 'three';

/**
 * SpeechBubble — HTML overlay that projects the avatar's head position
 * into screen space every 50 ms, so the bubble always "floats" above
 * the avatar as the camera moves.
 *
 * Props:
 *   text       – string to display (falsy → hidden)
 *   avatarRef  – React ref containing the THREE.Object3D avatar
 *   camera     – THREE.Camera
 *   renderer   – THREE.WebGLRenderer (used for canvas dimensions)
 *   headroom   – pixels at the top of the canvas that something else covers
 */
export default function SpeechBubble({ text, avatarRef, camera, renderer, headroom = 0 }) {
  const [pos, setPos] = useState(null);

  useEffect(() => {
    if (!text || !avatarRef || !camera || !renderer) {
      // Clears a stale position so a later re-mount with a fresh camera/renderer
      // doesn't briefly render the bubble at its last known screen coordinates.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPos(null);
      return;
    }

    const update = () => {
      const model = avatarRef.current;
      if (!model) { setPos(null); return; }

      // Compute world-space point just above the avatar's bounding box
      const box = new THREE.Box3().setFromObject(model);
      const center = new THREE.Vector3();
      box.getCenter(center);
      const headPos = new THREE.Vector3(center.x, box.max.y + 0.12, center.z);

      // Project to NDC
      const ndc = headPos.clone().project(camera);

      // Only show if in front of the camera
      if (ndc.z >= 1) { setPos(null); return; }

      const canvas = renderer.domElement;
      setPos({
        x: (ndc.x * 0.5 + 0.5) * canvas.clientWidth,
        y: (-ndc.y * 0.5 + 0.5) * canvas.clientHeight,
      });
    };

    update();
    const id = setInterval(update, 50);
    return () => clearInterval(id);
  }, [text, avatarRef, camera, renderer]);

  if (!text || !pos) return null;

  return (
    <div
      style={{
        position: 'absolute',
        left: pos.x,
        top: pos.y - 16,
        transform: 'translate(-50%, -100%)',
        pointerEvents: 'none',
        zIndex: 10,
        // Wide rather than tall: above the head is where room is short.
        width: 'max-content',
        maxWidth: Math.min(320, renderer.domElement.clientWidth - 24),
      }}
    >
      {/* Bubble body — bg-white + text-black (not text-gray-900): the light-theme
          remap turns --color-gray-900 into white for card surfaces, which would
          make gray-900 text on a white bubble invisible in light mode. This
          bubble is meant to look the same in both themes, so it avoids the
          remapped token entirely. */}
      {/* Capped and scrollable: the bubble had a width limit but no height one,
          so a long narration grew without bound. It also grows *upward* from
          the head, so the cap has to be the room actually available above it —
          a fixed fraction of the viewport still pushed the top off-screen when
          the avatar sat high in frame. */}
      {/* 99%, not 100%: Chrome skips painting what a fully opaque scroller
          hides, and got the place wrong here — a dark band across the narrator
          on a 320 px screen, with the canvas itself intact. */}
      <div
        data-testid="narration-bubble"
        className="bg-white/99 text-black rounded-2xl px-3 py-2 text-sm shadow-xl leading-snug wrap-break-word overflow-y-auto"
        // Takes the finger back from the canvas, or what does not fit could not
        // be reached by scrolling.
        style={{ maxHeight: Math.max(48, pos.y - 24 - headroom), pointerEvents: 'auto' }}
      >
        {text}
      </div>
      {/* Tail */}
      <div
        style={{
          position: 'absolute',
          bottom: -8,
          left: '50%',
          transform: 'translateX(-50%)',
          width: 0,
          height: 0,
          borderLeft: '8px solid transparent',
          borderRight: '8px solid transparent',
          borderTop: '8px solid white',
        }}
      />
    </div>
  );
}
