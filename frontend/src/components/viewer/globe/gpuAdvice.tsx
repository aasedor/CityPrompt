import { useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { WorkingViewQuality } from './useWorkingViewQuality';

/** X2: integrated-GPU laptops struggled with the 3D view (student feedback F1). */
export const GPU_ADVICE_DISMISSED_KEY = 'cityprompt:gpu-advice-dismissed:v1';
/** Below this sustained frame rate the view feels unusable for drawing. */
export const LOW_FPS = 20;
const SAMPLE_DELAY_S = 4;
const SAMPLE_LENGTH_S = 6;

export type GpuKind = 'discrete' | 'integrated' | 'software' | 'unknown';
export interface GpuCheck { renderer: string | null; kind: GpuKind; fps: number | null }

/** Classifies the WebGL renderer string. Apple silicon counts as capable, not integrated. */
export function classifyRenderer(renderer: string | null | undefined): GpuKind {
  if (!renderer) return 'unknown';
  if (/swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer)) return 'software';
  if (/apple m\d|apple gpu/i.test(renderer)) return 'discrete';
  if (/nvidia|geforce|quadro|rtx|radeon rx|radeon pro|arc a\d/i.test(renderer)) return 'discrete';
  if (/intel|uhd|iris|hd graphics|radeon\(tm\) graphics|radeon graphics|vega \d|mali|adreno|powervr/i.test(renderer)) return 'integrated';
  return 'unknown';
}

export function gpuAdviceNeeded(check: GpuCheck | null, dismissed: boolean): boolean {
  if (!check || dismissed) return false;
  if (check.kind === 'software') return true;
  if (check.fps !== null && check.fps < LOW_FPS) return true;
  return check.kind === 'integrated' && check.fps === null;
}

export function readGpuAdviceDismissed(): boolean {
  try { return localStorage.getItem(GPU_ADVICE_DISMISSED_KEY) === '1'; } catch { return false; }
}

function rendererName(gl: WebGLRenderingContext | WebGL2RenderingContext): string | null {
  try {
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    return typeof name === 'string' ? name : null;
  } catch { return null; }
}

/**
 * Mounted inside the Canvas once per visit. Reads the GPU name, waits for the
 * first tiles to settle, measures a few seconds of frames, reports once, then
 * stops. Nothing leaves the browser.
 */
export function GpuAdviceSampler({ onResult }: { onResult: (check: GpuCheck) => void }) {
  const gl = useThree(state => state.gl);
  const sample = useRef({ elapsed: 0, seconds: 0, frames: 0, done: false });
  useFrame((_state, delta) => {
    const current = sample.current;
    if (current.done || document.hidden) return;
    current.elapsed += delta;
    if (current.elapsed < SAMPLE_DELAY_S) return;
    current.seconds += delta; current.frames += 1;
    if (current.seconds < SAMPLE_LENGTH_S) return;
    current.done = true;
    const renderer = rendererName(gl.getContext());
    onResult({ renderer, kind: classifyRenderer(renderer), fps: Math.round(current.frames / current.seconds) });
  });
  return null;
}

/** One-time tip with a one-click switch to Economy detail. Repeated in Help. */
export function GpuAdviceNotice({ check, quality, onEconomy, onDismiss }: {
  check: GpuCheck; quality: WorkingViewQuality; onEconomy: () => void; onDismiss: () => void;
}) {
  const [showSteps, setShowSteps] = useState(false);
  const reason = check.kind === 'software'
    ? 'The browser is drawing 3D without the graphics card.'
    : check.fps !== null && check.fps < LOW_FPS
      ? `The 3D view is running at about ${check.fps} frames per second on this device.`
      : 'This computer seems to be using its built-in graphics.';
  return <section role="status" aria-label="3D performance tip" className="pointer-events-auto max-w-md rounded-2xl border-2 border-slate-900 bg-[#fff9ec] p-3 text-sm text-slate-950 shadow-[3px_3px_0_0_#151515]">
    <p className="font-bold">The 3D view may feel slow here</p>
    <p className="mt-1">{reason} Two things usually help:</p>
    <div className="mt-2 flex flex-wrap gap-2">
      {quality !== 'economy' && <button type="button" onClick={onEconomy} className="min-h-11 rounded-lg border-2 border-slate-900 bg-lime-200 px-3 font-semibold">Use Economy 3D detail</button>}
      <button type="button" aria-expanded={showSteps} onClick={() => setShowSteps(value => !value)} className="min-h-11 rounded-lg border-2 border-slate-900 bg-white px-3 font-semibold">Use the faster graphics card</button>
      <button type="button" onClick={onDismiss} className="min-h-11 rounded-lg px-3 font-semibold underline">Got it</button>
    </div>
    {showSteps && <GpuSteps />}
  </section>;
}

export function GpuSteps() {
  return <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs leading-5">
    <li>Plug the laptop in. Many laptops slow the graphics card on battery.</li>
    <li>Windows: Settings → System → Display → Graphics. Add your browser, choose Options, then High performance. Restart the browser.</li>
    <li>In Chrome (Settings → System) or Edge (Settings → System and performance), make sure “Use graphics acceleration when available” is on.</li>
    <li>Close other 3D apps and browser tabs with maps or video.</li>
  </ol>;
}
