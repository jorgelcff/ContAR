import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import * as THREE from 'three';
import SpeechBubble from './SpeechBubble';

// Regression test for a real bug: the bubble used `bg-white text-gray-900`.
// index.css's light-theme remap turns --color-gray-900 into pure white (it's
// meant for card *backgrounds*), so any `text-gray-900` usage silently became
// white-on-white in light mode. Fixed to `text-black`, which the remap never
// touches. This doesn't exercise the CSS cascade itself (jsdom has no real
// layout engine) — it locks in that the broken class never comes back.
function renderBubble() {
  const avatarRef = { current: new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1)) };
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
  camera.position.set(0, 1, 3);
  camera.lookAt(0, 1, 0);
  camera.updateMatrixWorld();
  const renderer = { domElement: { clientWidth: 800, clientHeight: 600 } };

  return render(
    <SpeechBubble text="Ola, mundo!" avatarRef={avatarRef} camera={camera} renderer={renderer} />
  );
}

describe('SpeechBubble', () => {
  it('renders the bubble text once positioned over the avatar', async () => {
    renderBubble();
    await waitFor(() => expect(screen.getByTestId('narration-bubble')).toBeInTheDocument());
    expect(screen.getByText('Ola, mundo!')).toBeInTheDocument();
  });

  it('never uses text-gray-900 on the white bubble (invisible in light theme)', async () => {
    renderBubble();
    const bubble = await screen.findByTestId('narration-bubble');
    expect(bubble.className).not.toMatch(/\btext-gray-900\b/);
    expect(bubble.className).toMatch(/\bbg-white\b/);
  });

  // AR: the phone turns and the narrator leaves the frame; the words stay.
  it('in AR, stays on screen between what covers the top and the bottom', async () => {
    const avatarRef = { current: new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1)) };
    const camera = new THREE.PerspectiveCamera(50, 360 / 560, 0.1, 100);
    camera.position.set(0, 1, 3);
    camera.lookAt(0, 8, 0); // looking far above the head: it projects below the screen
    camera.updateMatrixWorld();
    const renderer = { domElement: { clientWidth: 360, clientHeight: 560 } };
    const { container } = render(
      <SpeechBubble text="Oi" avatarRef={avatarRef} camera={camera} renderer={renderer} insideTop={90} insideBottom={90} />
    );
    await screen.findByTestId('narration-bubble');
    const box = container.firstChild;
    expect(parseFloat(box.style.top) + 16).toBe(560 - 90);
    // The tail is 16 px wide; the bubble's own place needs a browser (e2e/story-script.spec.js).
    expect(parseFloat(screen.getByTestId('narration-tail').style.left) + 8).toBe(180);
  });

  it('in AR, still shows when the narrator is behind the phone', async () => {
    const avatarRef = { current: new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1)) };
    const camera = new THREE.PerspectiveCamera(50, 360 / 560, 0.1, 100);
    camera.position.set(0, 1, 3);
    camera.lookAt(0, 1, 10);
    camera.updateMatrixWorld();
    const renderer = { domElement: { clientWidth: 360, clientHeight: 560 } };
    render(<SpeechBubble text="Oi" avatarRef={avatarRef} camera={camera} renderer={renderer} insideTop={0} insideBottom={80} />);
    expect(await screen.findByTestId('narration-bubble')).toBeInTheDocument();
  });

  it('in the viewer, hides when the head is behind the camera, as before', async () => {
    const avatarRef = { current: new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1)) };
    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
    camera.position.set(0, 1, 3);
    camera.lookAt(0, 1, 10);
    camera.updateMatrixWorld();
    const renderer = { domElement: { clientWidth: 800, clientHeight: 600 } };
    render(<SpeechBubble text="Oi" avatarRef={avatarRef} camera={camera} renderer={renderer} />);
    await new Promise((r) => setTimeout(r, 120));
    expect(screen.queryByTestId('narration-bubble')).toBeNull();
  });
});
