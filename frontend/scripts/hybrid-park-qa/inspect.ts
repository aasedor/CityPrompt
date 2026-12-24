import * as T from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { parkTrials, onMap } from '@/features/designCreator/hybridSites';
import { composePark, scaleBoundary } from '@/features/designCreator/hybridPark';
import { clearance } from '@/features/designCreator/parkFrame';
import { parkLayout } from '@/features/designCreator/parkLayout';
import { defaults, type ParkPlan } from '@/features/designCreator/design';
import { designModel, disposeModel } from '@/features/designCreator/geometry';
import { parkPlacementDraft, placementDraftProperties } from '@/features/pickPlace/generatedPlacement';

const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(1280, 850);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);
const gl = renderer.getContext(),
  ext = gl.getExtension('WEBGL_debug_renderer_info');
const gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unavailable';
const scene = new T.Scene();
scene.background = new T.Color('#e3ebe9');
const sunny = new T.DirectionalLight(0xfff3dd, 2.25);
sunny.position.set(-45, 68, 35);
sunny.castShadow = true;
sunny.shadow.mapSize.set(2048, 2048);
sunny.shadow.normalBias = 0.021;
sunny.shadow.bias = -0.00018;
scene.add(sunny, new T.HemisphereLight(0xf2faff, 0xffe7cb, 1.76));
const surface = new T.Mesh(new T.PlaneGeometry(1000, 1000), new T.MeshStandardMaterial({ color: 0xdddcd1 }));
surface.rotation.x = -Math.PI / 2;
surface.position.y = -0.211;
surface.receiveShadow = true;
scene.add(surface);
let current: T.Group | undefined;
window.build = async (i: number, factor: number, lod: 0 | 1 | 2 | 3) => {
  if (current) {
    scene.remove(current);
    disposeModel(current);
  }
  const trial = parkTrials[i];
  const scaled = scaleBoundary(onMap(trial.vertices), factor);
  if (typeof scaled === 'string') throw Error(scaled);
  const { coordinates, frame } = scaled;
  const recipe = composePark(defaults.park as ParkPlan, trial.style);
  const t = performance.now(),
    model = designModel(recipe, frame, lod),
    genMs = performance.now() - t;
  const fit = parkLayout(recipe, frame);
  const buffer = (await new GLTFExporter().parseAsync(model, { binary: true })) as ArrayBuffer;
  const glb = await new GLTFLoader().parseAsync(buffer, '');
  const root = glb.scene;
  current = root;
  let worst = 0,
    triangles = 0,
    colours = true;
  root.traverse((m) => {
    if (!(m instanceof T.Mesh)) return;
    m.castShadow = m.receiveShadow = true;
    const v = m.geometry.attributes.position;
    colours = colours && !!m.geometry.attributes.color;
    const point = new T.Vector3();
    for (let j = 0; j < v.count; j++) {
      point.fromBufferAttribute(v, j);
      m.localToWorld(point);
      worst = Math.min(worst, clearance([point.x, point.z], frame.ring));
    }
    triangles += m.geometry.index.count / 3;
  });
  if (!colours || worst < -0.002 || !Number.isFinite(worst))
    throw Error('GLB readback failed ' + trial.style + ' ' + factor + ' ' + worst);
  disposeModel(model);
  scene.add(root);
  const r = Math.max(frame.width, frame.depth) * 0.68;
  Object.assign(sunny.shadow.camera, { left: -r, right: r, bottom: -r, top: r, far: 220 });
  sunny.shadow.camera.updateProjectionMatrix();
  window.show = (view: string) => {
    const [cx, cz] = frame.court;
    const camera = new T.PerspectiveCamera(37, 1280 / 850, 0.05, 800);
    if (view === 'eye') {
      const pos = fit.walks[0].reduce((far, p) => (Math.abs(p[0]) > Math.abs(far) ? p[0] : far), 0);
      const u = Math.sign(pos) * Math.min(11, Math.abs(pos) * 0.8);
      const offset =
        recipe.path === 'curved'
          ? Math.min(2.4, frame.clearance * 0.12) * Math.sin((Math.PI * u) / Math.abs(pos))
          : 0;
      camera.fov = 57;
      camera.position.set(cx + u, 1.69, cz + offset + 0.27);
      camera.lookAt(cx, 1.11, cz);
    } else {
      const direction = (
        view === 'plan' ? new T.Vector3(0, 1, 0.00001) : new T.Vector3(0.38, 1.28, 1.13)
      ).normalize();
      const side = new T.Vector3().crossVectors(camera.up, direction).normalize();
      const up = new T.Vector3().crossVectors(direction, side);
      const tangent = Math.tan((camera.fov * Math.PI) / 360);
      let dist = 0;
      for (const [x, z] of frame.ring)
        for (const y of [-0.23, 5.9]) {
          const v = new T.Vector3(x, y, z);
          dist = Math.max(
            dist,
            v.dot(direction) +
              (Math.max(Math.abs(v.dot(side)) / camera.aspect, Math.abs(v.dot(up))) * 1.08) / tangent,
          );
        }
      camera.position.copy(direction.multiplyScalar(dist));
      camera.lookAt(0, 0, 0);
    }
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL('image/png').split(',')[1];
  };
  const file = await new Promise<string>((resolve, reject) => {
    const f = new FileReader();
    f.onload = () => resolve(String(f.result).split(',')[1]);
    f.onerror = reject;
    f.readAsDataURL(new Blob([buffer]));
  });
  const zone = {
    zone_type: 'green_space',
    coordinates,
    properties: { ...placementDraftProperties(parkPlacementDraft(recipe), 1035), studio_park_outline: true },
  };
  return {
    file,
    zone,
    metrics: {
      style: trial.style,
      shape: trial.shape,
      factor,
      lod,
      areaM2: +frame.area.toFixed(3),
      pathWidth: recipe.pathWidth,
      trees: fit.trees.length,
      benches: fit.seats.length,
      beds: fit.beds.length,
      walks: fit.walks.length,
      triangles,
      draws: root.children[0].children.length,
      bytes: buffer.byteLength,
      maxOverrunMm: +(-1000 * worst).toFixed(4),
      genMs: +genMs.toFixed(2),
      gpu,
    },
  };
};
