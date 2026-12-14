// Run from frontend. This local scene isolates building rendering from map and API work.
/* global document, requestAnimationFrame -- used inside page.evaluate callbacks that run in the browser */
import { createReadStream } from 'node:fs';
import { open } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const [file, mode = 'authored', countArg = '9'] = process.argv.slice(2);
const count = Number(countArg);
if (!file || !['authored', 'no-transmission'].includes(mode) || ![1, 9].includes(count)) {
  throw new Error('Usage: node scripts/benchmark-building-view.mjs model.glb [authored|no-transmission] [1|9]');
}
const modelPath = resolve(file);
const input = await open(modelPath);
try {
  const magic = Buffer.alloc(4);
  await input.read(magic);
  if (magic.toString() !== 'glTF') throw new Error('Expected a downloaded binary GLB. Check Git LFS.');
} finally {
  await input.close();
}
const server = await createServer({
  mode: 'test',
  server: { host: '127.0.0.1' },
  plugins: [{
    name: 'local-building-benchmark',
    configureServer(vite) {
      vite.middlewares.use('/perf-model.glb', (_req, res) => {
        res.setHeader('Content-Type', 'model/gltf-binary');
        createReadStream(modelPath).on('error', error => res.destroy(error)).pipe(res);
      });
      vite.middlewares.use('/perf-view', (_req, res) => {
        res.setHeader('Content-Type', 'text/html');
        res.end('<!doctype html><title>Building performance trial</title><body></body>');
      });
    },
  }],
});
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
    args: process.env.SOFTWARE_GL === '1' ? ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] : [],
  });
  const page = await browser.newPage();
  await page.goto(new URL('perf-view', server.resolvedUrls.local[0]).href);
  const result = await page.evaluate(async ({ count, mode }) => {
    const THREE = await import('/node_modules/three/build/three.module.js');
    const { GLTFLoader } = await import('/node_modules/three/examples/jsm/loaders/GLTFLoader.js');
    const model = (await new GLTFLoader().loadAsync('/perf-model.glb')).scene;
    if (mode === 'no-transmission') {
      model.traverse(node => {
        if (!node.isMesh) return;
        for (const material of [node.material].flat()) {
          if (material.transmission > 0) material.transmission = 0;
        }
      });
    }
    const renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true, preserveDrawingBuffer: true });
    document.body.appendChild(renderer.domElement);
    renderer.setSize(640, 400);
    renderer.setPixelRatio(0.75);
    const gl = renderer.getContext();
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0xaaaaaa, 2));
    const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
    const spacing = Math.max(size.x, size.z) * 1.35;
    for (let i = 0; i < count; i++) {
      const building = model.clone(true);
      building.position.set(((i % 3) - 1) * spacing, 0, (Math.floor(i / 3) - 1) * spacing);
      scene.add(building);
    }
    for (let i = 0; i < 4; i++) {
      const road = new THREE.Mesh(new THREE.BoxGeometry(spacing * 4, 0.1, i % 2 ? 3 : 8), new THREE.MeshStandardMaterial());
      if (i < 2) road.position.z = (i - 0.5) * spacing;
      else {
        road.rotation.y = Math.PI / 2;
        road.position.x = (i - 2.5) * spacing;
      }
      scene.add(road);
    }
    const camera = new THREE.PerspectiveCamera(45, 1.6, 0.1, 10000);
    camera.position.set(spacing * 2, spacing * 3, spacing * 3);
    const times = [];
    const pixel = new Uint8Array(4);
    for (let frame = 0; frame < 5; frame++) {
      camera.position.x += 0.05;
      camera.lookAt(0, 0, 0);
      const start = performance.now();
      renderer.render(scene, camera);
      gl.readPixels(320, 200, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      if (gl.isContextLost()) throw new Error('WebGL context lost during trial');
      if (frame > 0) times.push(Math.round(performance.now() - start));
      await new Promise(requestAnimationFrame);
    }
    return { gpu, buildings: count, mode, drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles, synchronizedFrameMs: times };
  }, { count, mode });
  console.log(JSON.stringify(result, null, 2));
} finally {
  try { await browser?.close(); } finally { await server.close(); }
}
