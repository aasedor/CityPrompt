import * as T from 'three';
import { rad } from './sphere';
import { tilt, type Frame } from './axonCamera';
import { districtFiles, unpack } from './districtGeometry';
import { facade, pen } from './districtShaders';

function target(size: number) {
  return new T.WebGLRenderTarget(size, size, {
    depthTexture: new T.DepthTexture(size, size, T.UnsignedIntType),
    minFilter: T.LinearFilter,
    magFilter: T.LinearFilter,
  });
}

export async function district(canvas: HTMLCanvasElement, signal: AbortSignal) {
  signal.throwIfAborted();
  const packets = await districtFiles();
  signal.throwIfAborted();
  if (!canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' }))
    throw Error('WebGL2 unavailable');
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: false,
    antialias: false,
    powerPreference: 'high-performance',
  });
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 7400);
  const light = new T.OrthographicCamera(-1570, 1570, 1550, -1550, 2, 5400);
  light.up.set(0, 0, 1);
  light.position.set(-1030, -420, 2470);
  light.lookAt(140, 360, 0);
  light.updateMatrixWorld();
  const sun = new T.Vector3().subVectors(light.position, new T.Vector3(140, 360, 0)).normalize();
  const lightVP = new T.Matrix4().multiplyMatrices(light.projectionMatrix, light.matrixWorldInverse);
  const base = [{}, { PRINT: 1 }, { ROOFLINES: 1 }].map(
    (defines, i) =>
      new T.ShaderMaterial({
        side: T.DoubleSide,
        vertexColors: true,
        defines,
        ...facade,
        uniforms: {
          lightVP: { value: lightVP },
          sun: { value: sun },
          shadeMap: { value: null },
          fog: { value: i === 1 ? 0.035 : 0 },
        },
      }),
  );
  const depth = new T.MeshBasicMaterial({ side: T.DoubleSide, colorWrite: false });
  const post = new T.ShaderMaterial({
    ...pen,
    uniforms: {
      pixel: { value: new T.Vector2() },
      tex: { value: null },
      dep: { value: null },
      scale: { value: 1 },
    },
  });
  const paper = new T.Mesh(new T.PlaneGeometry(2, 2), post);
  const flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  const dim = Math.min(renderer.capabilities.maxTextureSize, canvas.clientWidth < 700 ? 1280 : 2304);
  // Phase 0 is shared. Each of the two alternatives gets an independent
  // light pass and depth target, so future shadows cannot cross the slider.
  const states = [1, 2].map((phase) => ({ phase, light: target(dim), image: target(1), view: '' }));
  const meshes: T.Mesh[] = [];
  const phaseOn = (phase: number) => {
    for (const m of meshes) m.visible = m.userData.phase === 0 || m.userData.phase === phase;
  };
  let timer = 0,
    animation: number | undefined;
  function dispose() {
    clearTimeout(timer);
    if (animation !== undefined) cancelAnimationFrame(animation);
    for (const m of meshes) {
      if (m instanceof T.InstancedMesh) m.dispose();
      m.geometry.dispose();
    }
    for (const state of states) {
      state.light.dispose();
      state.image.dispose();
    }
    for (const m of [...base, depth, post, paper.geometry]) m.dispose();
    renderer.dispose();
  }
  try {
    for (const packet of packets)
      unpack(packet, base[0], (mesh, phase, style) => {
        mesh.userData.phase = phase;
        mesh.material = base[style];
        scene.add(mesh);
        meshes.push(mesh);
      });
    renderer.setClearColor(0xfbf5e5);
    scene.overrideMaterial = depth;
    for (const state of states) {
      phaseOn(state.phase);
      renderer.setRenderTarget(state.light);
      renderer.render(scene, light);
    }
    scene.overrideMaterial = null;
    renderer.setRenderTarget(null);
  } catch (e) {
    dispose();
    throw e;
  }

  function paint(f: Frame, split: number, moving: boolean) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr =
      Math.min(2, Math.max(1.5, window.devicePixelRatio), Math.sqrt(2800000 / (w * h))) *
      (moving ? 0.66 : 1);
    const width = Math.round(w * dpr),
      height = Math.round(h * dpr);
    if (canvas.width !== width || canvas.height !== height) renderer.setSize(width, height, false);
    const a = f.yaw * rad;
    camera.position.set(
      f.x - 3500 * Math.sin(a) * Math.cos(tilt),
      f.y - 3500 * Math.cos(a) * Math.cos(tilt),
      f.z + 3500 * Math.sin(tilt),
    );
    camera.up.set(0, 0, 1);
    camera.lookAt(f.x, f.y, f.z);
    Object.assign(camera, {
      left: -f.width / 2,
      right: f.width / 2,
      top: f.height / 2,
      bottom: -f.height / 2,
    });
    camera.updateProjectionMatrix();
    const key = JSON.stringify([f, width, height]);
    const cut = Math.round((split * width) / 100);
    post.uniforms.pixel.value.set(1 / width, 1 / height);
    post.uniforms.scale.value = f.width / width;
    for (const state of states) {
      const existing = state.phase === 1;
      if (existing ? cut === 0 : cut === width) continue;
      if (state.view !== key) {
        phaseOn(state.phase);
        state.image.setSize(width, height);
        for (const m of base) m.uniforms.shadeMap.value = state.light.depthTexture;
        renderer.setRenderTarget(state.image);
        renderer.render(scene, camera);
        state.view = key;
        renderer.setRenderTarget(null);
      }
      renderer.setScissorTest(true);
      renderer.setScissor(existing ? 0 : cut, 0, existing ? cut : width - cut, height);
      post.uniforms.tex.value = state.image.texture;
      post.uniforms.dep.value = state.image.depthTexture;
      renderer.render(paper, flat);
      renderer.setScissorTest(false);
    }
  }
  let prev = '',
    last = 0;
  let latest: Frame;
  let divider: number;
  function paintLatest() {
    animation = undefined;
    paint(latest, divider, true);
  }
  function settle() {
    if (animation !== undefined) cancelAnimationFrame(animation);
    animation = undefined;
    paint(latest, divider, false);
  }
  function draw(frame: Frame, split: number) {
    const view = JSON.stringify(frame),
      now = performance.now();
    const moving = prev !== '' && prev !== view && now - last < 145;
    prev = view;
    last = now;
    latest = frame;
    divider = split;
    clearTimeout(timer);
    if (!moving) return settle();
    // Fast pointer streams must update the pending frame, never postpone it.
    animation ??= requestAnimationFrame(paintLatest);
    timer = window.setTimeout(settle, 155);
  }
  return { dispose, draw };
}
