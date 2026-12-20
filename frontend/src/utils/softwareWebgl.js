/**
 * Whether WebGL here is running on the CPU rather than a GPU.
 *
 * Without a usable GPU the browser falls back to rendering on the CPU
 * (SwiftShader in Chrome, llvmpipe on Linux, WARP — "Microsoft Basic Render
 * Driver" — on Windows): a school computer with its GPU blocklisted, a virtual
 * machine, a remote desktop. Measured on such a browser, the editor drew 14
 * frames a second and each one held the main thread for about 80 ms, so every
 * click and keystroke waited behind the avatar. The render settings that make
 * a GPU frame look good — multisample antialiasing, a shadow pass, a
 * high-density canvas — are the ones that cost most on a CPU, so the 3D views
 * drop them there.
 */

const SOFTWARE_RENDERERS = [
  /swiftshader/i,
  /llvmpipe/i,
  /softpipe/i,
  /basic render driver/i,
  /\bsoftware\b/i,
];

/** Whether a WebGL renderer name belongs to a CPU fallback. */
export function isSoftwareRenderer(name) {
  const text = String(name || '');
  return SOFTWARE_RENDERERS.some((re) => re.test(text));
}

/**
 * The renderer's real name. The unmasked one says "SwiftShader"; the plain
 * RENDERER parameter often just says "WebKit WebGL", which says nothing.
 */
export function readRendererName(gl) {
  if (!gl) return '';
  try {
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    if (info) return String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL) || '');
    return String(gl.getParameter(gl.RENDERER) || '');
  } catch {
    return '';
  }
}

let cached = null;

/**
 * Probes once per page with a throwaway context, because antialiasing has to
 * be decided before the real renderer is created. Assumes a GPU if it cannot
 * tell — slowing down a real GPU would be the worse mistake.
 */
export function isSoftwareWebGL() {
  if (cached !== null) return cached;
  cached = false;
  try {
    if (typeof document === 'undefined') return cached;
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    cached = isSoftwareRenderer(readRendererName(gl));
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    cached = false;
  }
  return cached;
}
