import { act, createRoot, extend } from '@react-three/fiber';
import { useEnvironment } from '@react-three/drei';
import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { GlobeModelEnvironment } from './GlobeModelEnvironment';

it('keeps the model and scene lights through a failed city HDR, then loads it on the next mount', async () => {
  const header = new TextEncoder().encode('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 1 +X 1\n');
  const hdr = new Uint8Array([...header, 128, 128, 128, 129]);
  let rejectLighting!: (error: Error) => void;
  const offline = new Promise<Response>((_, reject) => { rejectLighting = reject; });
  const fetchLighting = vi.fn<typeof fetch>().mockReturnValueOnce(offline)
    .mockImplementation(async () => new Response(hdr));
  vi.stubGlobal('fetch', fetchLighting);
  useEnvironment.clear({ preset: 'city' });
  extend(THREE);
  const scene = new THREE.Scene();
  const canvas = document.createElement('canvas');
  const root = createRoot(canvas);
  root.configure({ scene, frameloop: 'never', gl: () => ({
    domElement: canvas, render: vi.fn(), setSize: vi.fn(), setPixelRatio: vi.fn(),
  } as unknown as THREE.WebGLRenderer) });
  function renderLighting(key: string) {
    return act(async () => { root.render(<>
      <directionalLight name="existing scene light" />
      <mesh name="placed model" />
      <GlobeModelEnvironment key={key} intensity={0.8} />
    </>); });
  }
  try {
    await renderLighting('first');
    expect(fetchLighting).toHaveBeenCalledTimes(1);
    const request = fetchLighting.mock.calls[0][0] as Request;
    expect(new URL(request.url).pathname).toMatch(/\/potsdamer_platz_1k\.hdr$/);
    const light = scene.getObjectByName('existing scene light');
    const model = scene.getObjectByName('placed model');
    expect(light).toBeInstanceOf(THREE.DirectionalLight);
    expect(model).toBeInstanceOf(THREE.Mesh);

    await act(async () => { rejectLighting(new TypeError('Offline environment map')); });
    expect(scene.getObjectByName('existing scene light')).toBe(light);
    expect(scene.getObjectByName('placed model')).toBe(model);
    expect(scene.environment).toBeNull();
    expect(fetchLighting).toHaveBeenCalledTimes(1);

    await renderLighting('next');
    expect(fetchLighting).toHaveBeenCalledTimes(2);
    expect(scene.environment?.isTexture).toBe(true);
    expect(scene.environment?.image).toMatchObject({ width: 1, height: 1 });
    expect(scene.environmentIntensity).toBe(0.8);
  } finally {
    await act(async () => { root.unmount(); });
    useEnvironment.clear({ preset: 'city' });
    vi.unstubAllGlobals();
  }
});
