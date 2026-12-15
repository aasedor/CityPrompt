import * as T from 'three';
import type { BuildingPlan } from './design';
import { designModel, disposeModel } from './geometry';

const width = 1152,
  height = 648;

// Keep verticals parallel. Fit the actual silhouette, even for narrow towers,
// leaning façades and off-centre wings. A level lens with shift keeps the
// ground near the bottom of the frame without cropping the crown.
export function portraitCamera(model: T.Group) {
  const box = new T.Box3().setFromObject(model);
  const focus = box.getCenter(new T.Vector3());
  const size = box.getSize(new T.Vector3());
  const lens = new T.PerspectiveCamera(34, width / height, 0.1, 3000);
  const back = new T.Vector3(0.59, 0, 1).normalize();
  const horizontal = new T.Vector3(back.z, 0, -back.x);
  focus.y = box.min.y + Math.min(6, Math.max(1.7, size.y * 0.17));
  const sample = new T.Vector3();
  const fit = (range: number) => {
    let left = Infinity,
      right = -Infinity,
      bottom = Infinity,
      top = -Infinity;
    const focal = 1 / Math.tan(T.MathUtils.degToRad(lens.fov / 2));
    for (const part of model.children) {
      if (!(part instanceof T.Mesh)) continue;
      const p = part.geometry.getAttribute('position');
      for (let n = 0; n < p.count; n++) {
        sample.fromBufferAttribute(p, n).applyMatrix4(part.matrixWorld).sub(focus);
        const dist = range - sample.dot(back);
        if (dist < 1) return null;
        const x = (sample.dot(horizontal) * focal) / (dist * lens.aspect),
          y = (sample.y * focal) / dist;
        left = Math.min(left, x);
        right = Math.max(right, x);
        bottom = Math.min(bottom, y);
        top = Math.max(top, y);
      }
    }
    return { left, right, top, bottom };
  };
  let near = 0,
    far = size.length() * 4;
  for (let i = 0; i < 10; i++) {
    const mid = (near + far) / 2;
    const frame = fit(mid);
    if (frame && frame.right - frame.left <= 1.76 && frame.top - frame.bottom <= 1.68) far = mid;
    else near = mid;
  }
  const frame = fit(far);
  if (!frame) throw Error('Could not frame the building');
  lens.position.copy(focus).addScaledVector(back, far);
  lens.lookAt(focus);
  const shiftX = (frame.left + frame.right) / 2,
    shiftY = (frame.bottom + frame.top) / 2;
  lens.setViewOffset(width, height, (shiftX * width) / 2, (-shiftY * height) / 2, width, height);
  return lens;
}

function texture(w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext('2d');
  if (!c) throw Error('Canvas unavailable');
  paint(c);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

// Seeded leaf clusters and a branching trunk give the street edge scale
// without requiring a second network request or a stored background photo.
function canopy(seed: number) {
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  return texture(512, 768, (ctx) => {
    ctx.translate(256, 768);
    ctx.scale(0.66, 0.96);
    ctx.translate(-256, -768);
    const clusters: number[][] = [];
    function limb(x: number, y: number, length: number, angle: number, d: number) {
      const endX = x + length * Math.sin(angle),
        endY = y - length * Math.cos(angle);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(endX, endY);
      ctx.lineWidth = 1.3 + Math.pow(1.82, d);
      ctx.lineCap = 'round';
      ctx.strokeStyle = d < 2 ? '#51482c' : '#514035';
      ctx.stroke();
      if (!d) {
        clusters.push([endX, endY, 22 + random() * 32]);
        return;
      }
      const next = length * (0.65 + 0.15 * random());
      limb(endX, endY, next, angle * 0.7 + random() * 0.45 - 0.22, d - 1);
      for (const side of [-1, 1])
        limb(
          endX,
          endY,
          next * (0.7 + random() * 0.3),
          angle * 0.58 + side * (random() * 0.55 + 0.42),
          d - 1,
        );
    }
    limb(256, 770, 215, 0, 5);
    const colours = ['#303e24', '#48532a', '#647138', '#7d8b41', '#a5ac51', '#c1bd64'];
    for (const [x, y, r] of clusters) {
      const shade = 1.6 + random() * 2.8 - 0.004 * y;
      for (let i = 0; i < 82; i++) {
        const a = random() * Math.PI * 2,
          b = r * Math.sqrt(random());
        const dx = b * Math.cos(a),
          dy = b * Math.sin(a);
        const light = Math.max(0, Math.min(5, Math.floor(shade + random() * 2 - (dx + dy) / r)));
        ctx.fillStyle = colours[light];
        ctx.beginPath();
        ctx.ellipse(x + dx, y + dy, 2 + random() * 4, 1 + random() * 2, a, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });
}

function finish(canvas: HTMLCanvasElement) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
}

// An independent, local product shot. Context, lights and reflective finishes
// are never written into the placed GLB. The uploaded photo stays private.
export async function buildingPortrait(design: BuildingPlan) {
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
  const scene = new T.Scene();
  const resources: T.Texture[] = [];
  const set = new T.Group();
  let model: T.Group | undefined;
  const sun = new T.DirectionalLight('#fff1da', 2.7);
  try {
    renderer.setSize(width, height, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    model = designModel(design);
    scene.add(model, set);
    const bounds = new T.Box3().setFromObject(model);
    const centre = bounds.getCenter(new T.Vector3());
    const radius = bounds.getSize(new T.Vector3()).length() * 0.55;
    const camera = portraitCamera(model);
    const horizon = (1 + camera.projectionMatrix.elements[9]) / 2;
    const sky = texture(4, 512, (c) => {
      const g = c.createLinearGradient(0, 0, 0, Math.max(64, horizon * 512));
      g.addColorStop(0, '#75a5cc');
      g.addColorStop(0.69, '#ccdfe9');
      g.addColorStop(1, '#fff3df');
      c.fillStyle = g;
      c.fillRect(0, 0, 4, 512);
    });
    resources.push(sky);
    scene.background = sky;
    const glass = texture(512, 256, (c) => {
      const g = c.createLinearGradient(0, 0, 0, 256);
      g.addColorStop(0, '#5686b2');
      g.addColorStop(0.46, '#e3edf5');
      g.addColorStop(0.52, '#ffe7bd');
      g.addColorStop(1, '#697374');
      c.fillStyle = g;
      c.fillRect(0, 0, 512, 256);
      for (let i = 0; i < 128; i++) {
        c.fillStyle = ['#475c67', '#526778', '#7c867d', '#c4b9a7'][i % 4];
        c.fillRect(4 * i, 128 - 18 * (1 + Math.sin(Math.floor(i / 4) * 5)), 4, 72);
      }
    });
    resources.push(glass);
    glass.mapping = T.EquirectangularReflectionMapping;
    for (const mesh of model.children) {
      if (!(mesh instanceof T.Mesh) || !(mesh.material instanceof T.MeshStandardMaterial)) continue;
      const m = mesh.material;
      const { r, g, b } = m.color;
      if (m.name === 'Tinted glazing' || m.roughness < 0.35 || (r * 1.4 < b && g > r && b < 0.47)) {
        m.envMap = glass;
        m.envMapIntensity = 1.85;
        m.roughness = 0.16;
        m.metalness = 0.38;
      }
    }
    const floor = texture(512, 512, (c) => {
      c.fillStyle = '#bcb4a7';
      c.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 8; i++)
        for (let j = 0; j < 4; j++) {
          c.fillStyle = ['#d1cabe', '#d5cfc6', '#d9d3cc', '#d6d0c6', '#d8d3cc'][(i * 17 + j * 9 + i * j) % 5];
          c.fillRect(i * 64, j * 128, 63, 127);
        }
    });
    resources.push(floor);
    floor.wrapS = floor.wrapT = T.RepeatWrapping;
    floor.repeat.setScalar((radius * 20) / 5);
    floor.anisotropy = 4;
    const square = new T.Mesh(
      new T.PlaneGeometry(radius * 20, radius * 20),
      new T.MeshStandardMaterial({ map: floor }),
    );
    square.rotation.x = -Math.PI / 2;
    square.position.y = bounds.min.y - 0.006;
    square.receiveShadow = true;
    set.add(square);
    const distance = camera.position.distanceTo(centre);
    camera.updateMatrixWorld();
    const right = new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const away = camera.getWorldDirection(new T.Vector3());
    const trees = [canopy(8), canopy(74)];
    const range = centre.clone().sub(camera.position).dot(away);
    const span = camera.projectionMatrix.elements[0];
    // Distant trees are behind the entire footprint. The framing pair is
    // placed outside the silhouette, preserving a clear view of every floor.
    const tree = (screen: number, depth: number, h: number, index: number) => {
      const material = new T.MeshBasicMaterial({
        map: trees[index % 2],
        alphaTest: 0.12,
        color: index % 3 ? '#ecedd6' : '#cbdbbd',
        side: T.DoubleSide,
      });
      const plant = new T.Mesh(new T.PlaneGeometry(h * 0.98, h), material);
      const dx = ((screen + camera.projectionMatrix.elements[8]) * depth) / span;
      plant.position.copy(camera.position).addScaledVector(away, depth).addScaledVector(right, dx);
      plant.position.y = bounds.min.y + h / 2;
      plant.quaternion.copy(camera.quaternion);
      plant.castShadow = true;
      set.add(plant);
    };
    const canopyHeight = Math.min(16, 5 + radius * 0.26);
    const count = Math.ceil((range + radius * 1.5) / (0.42 * span * canopyHeight));
    for (let i = -count; i <= count; i++) {
      const depth = range + radius * (1.08 + Math.abs(Math.sin(i * 43)));
      const h = canopyHeight * (0.95 + 0.29 * Math.sin(i * 37));
      tree(i / count, depth, h, Math.abs(i));
      tree((i + 0.42) / count, depth * 1.03, h * 0.59, Math.abs(i + 1));
    }
    // Keep a continuous garden edge at the horizon, including at thumbnail scale.
    const border = new T.Mesh(
      new T.BoxGeometry(range * 3, canopyHeight * 0.27, 2),
      new T.MeshStandardMaterial({ color: '#718441' }),
    );
    border.quaternion.copy(camera.quaternion);
    border.position.copy(camera.position).addScaledVector(away, range + radius * 1.07);
    border.position.y = bounds.min.y + canopyHeight * 0.13;
    set.add(border);
    for (const side of [-1, 1]) {
      const depth = Math.min(range * 0.76, 42);
      const h = Math.min(15, depth * 0.44);
      tree(side * (0.92 + (h * span * 0.22) / depth), depth, h, side < 0 ? 1 : 2);
    }
    scene.fog = new T.Fog('#fff3df', distance + radius * 1.05, distance + radius * 4);
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, {
      left: -radius,
      right: radius,
      top: radius,
      bottom: -radius,
      near: 1,
      far: radius * 6,
    });
    sun.shadow.normalBias = radius * 0.0008;
    sun.shadow.bias = -0.00015;
    sun.shadow.radius = 3;
    sun.position.copy(centre).addScaledVector(new T.Vector3(-1, 1.2, 1.15), radius * 1.48);
    sun.target.position.copy(centre);
    sun.castShadow = true;
    scene.add(sun, sun.target, new T.HemisphereLight('#e5f2ff', '#f4e5d8', 1.62));
    renderer.render(scene, camera);
    if (renderer.getContext().isContextLost()) return null;
    return await finish(renderer.domElement);
  } finally {
    if (model) disposeModel(model);
    disposeModel(set);
    resources.forEach((t) => t.dispose());
    sun.shadow.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
}
