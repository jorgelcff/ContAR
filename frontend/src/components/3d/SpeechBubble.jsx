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
 *   above      – metres between the head and the bubble
 *   insideTop, insideBottom – pixels covered at the top and bottom, to keep
 *                the bubble on screen between them even when the head is not
 *                (AR: the phone turns, and the narrator leaves the frame or
 *                goes behind it; the words should not leave with it). Off
 *                when not given, as in the viewer, where the head is framed.
 *
 * Sideways the bubble is always kept on the stage, its tail still under the
 * head: with two characters each stands near an edge of a phone, and the bubble
 * centred on one of them lost the first words of every line.
 */
const EDGE = 8;

export default function SpeechBubble({ text, avatarRef, camera, renderer, headroom = 0, above = 0.12, insideTop = headroom, insideBottom }) {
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
      const headPos = new THREE.Vector3(center.x, box.max.y + above, center.z);

      // Project to NDC
      const ndc = headPos.clone().project(camera);

      const canvas = renderer.domElement;
      const keepInside = insideBottom !== undefined;
      // Only show if in front of the camera
      if (ndc.z >= 1 && !keepInside) { setPos(null); return; }

      let x = (ndc.x * 0.5 + 0.5) * canvas.clientWidth;
      let y = (-ndc.y * 0.5 + 0.5) * canvas.clientHeight;
      if (keepInside) {
        const w = canvas.clientWidth;
        const h = canvas.clientHeight;
        // Behind the camera the projection is mirrored: low and centred instead.
        if (ndc.z >= 1) { x = w / 2; y = h; }
        // Room for two lines under whatever covers the top.
        y = Math.min(Math.max(y, insideTop + 72), h - insideBottom);
      }
      setPos({ x, y });
    };

    update();
    const id = setInterval(update, 50);
    return () => clearInterval(id);
  }, [text, avatarRef, camera, renderer, above, insideTop, insideBottom]);

  if (!text || !pos) return null;

  const stageWidth = renderer.domElement.clientWidth;
  // Not past the round corners, which a tail would stick out of.
  const tail = Math.min(Math.max(pos.x, EDGE + 24), stageWidth - EDGE - 24);
  return (
    <>
    <div
      style={{
        position: 'absolute',
        left: 0,
        top: pos.y - 16,
        // The percentages are of the bubble itself, whose width its words decide.
        transform: `translate(max(${EDGE}px, min(${pos.x}px - 50%, ${stageWidth - EDGE}px - 100%)), -100%)`,
        pointerEvents: 'none',
        zIndex: 10,
        // Wide rather than tall: above the head is where room is short.
        width: 'max-content',
        maxWidth: Math.min(320, stageWidth - 24),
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
    </div>
    {/* Tail */}
    <div
      data-testid="narration-tail"
      style={{
        position: 'absolute',
        left: tail - 8,
        top: pos.y - 16,
        width: 0,
        height: 0,
        pointerEvents: 'none',
        zIndex: 10,
        borderLeft: '8px solid transparent',
        borderRight: '8px solid transparent',
        borderTop: '8px solid white',
      }}
    />
    </>
  );
}
