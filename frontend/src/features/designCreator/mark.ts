import { Raycaster, Vector2, type Object3D, type Camera, type Vector3 } from 'three';
import { centreOf, volumePlan, type Sculpted } from './volumePlan';

export type Target = { wing: number; bearing: number; level: number };
export type Mark = { target: Target; image: File };
export type Circle = { x: number; y: number; rx: number; ry: number };

// Materials are batched across parts in the exported mesh. Use the actual visible
// hit and the closest storey perimeter, never mirrored screen coordinates.
export function identifyPart(design: Sculpted, point: Vector3): Target | undefined {
  if (point.y <= 0.161) return;
  const level = point.y < 4.2 ? 1 : 2 + Math.floor((point.y - 4.2) / 3.2);
  let best = Infinity,
    hit: Target | undefined;
  volumePlan(design).forEach(({ ground, levels, count, raised }, wing) => {
    const floor = Math.min(count, level);
    const lo = floor === 1 ? ground : levels[floor - 1];
    const hi = floor === 1 && raised ? ground : levels[floor];
    const t = Math.min(
      1,
      Math.max(0, floor === 1 ? (point.y - 0.16) / 4.04 : (point.y - 4.2 - (floor - 2) * 3.2) / 3.2),
    );
    const ring = lo.map(([x, z], i): [number, number] => [x + t * (hi[i][0] - x), z + t * (hi[i][1] - z)]);
    const [cx, cz] = centreOf(ring);
    const pt = new Vector2(point.x, point.z);
    const above = Math.max(0, point.y - 4.2 - (count - 1) * 3.2);
    // The top plate belongs to this part even when the hit is far from its rim.
    let inside = true;
    let distance = Infinity;
    ring.forEach(([x, z], i) => {
      const [u, w] = ring[(i + 1) % ring.length];
      const dir = new Vector2(u - x, w - z),
        delta = pt.clone().sub(new Vector2(x, z));
      if (dir.cross(delta) < 0) inside = false;
      const along = Math.max(0, Math.min(1, delta.dot(dir) / dir.lengthSq()));
      distance = Math.min(distance, delta.addScaledVector(dir, -along).length());
    });
    const score = Math.hypot(above > 0 && inside ? 0 : distance, above);
    if (score < best) {
      best = score;
      hit = {
        wing,
        level: floor,
        bearing: (Math.round((Math.atan2(point.x - cx, point.z - cz) * 180) / Math.PI) + 360) % 360,
      };
    }
  });
  return hit;
}

export function pickPart(design: Sculpted, model: Object3D, camera: Camera, c: Circle) {
  const ray = new Raycaster();
  for (const [u, v] of [
    [0, 0],
    [0, -0.4],
    [-0.4, 0],
    [0.4, 0],
    [0, 0.4],
  ]) {
    ray.setFromCamera(new Vector2((c.x + c.rx * u) * 2 - 1, 1 - (c.y + c.ry * v) * 2), camera);
    const hit = ray.intersectObject(model, true)[0];
    if (hit) {
      const target = identifyPart(design, model.worldToLocal(hit.point));
      if (target) return target;
    }
  }
}

export function markedFile(source: HTMLCanvasElement, c: Circle) {
  const copy = document.createElement('canvas');
  const scale = Math.min(1, 1024 / Math.max(source.width, source.height));
  const w = (copy.width = Math.round(source.width * scale)),
    h = (copy.height = Math.round(source.height * scale));
  const ctx = copy.getContext('2d');
  if (!ctx || !w || !h) throw Error();
  ctx.drawImage(source, 0, 0, w, h);
  ctx.beginPath();
  ctx.ellipse(c.x * w, c.y * h, c.rx * w, c.ry * h, 0, 0, 2 * Math.PI);
  for (const [colour, width] of [
    ['#ffffff', 0.011],
    ['#ed1736', 0.007],
  ] as const) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = Math.max(w, h) * width;
    ctx.stroke();
  }
  return new Promise<File>((resolve, reject) =>
    copy.toBlob(
      (blob) => (blob ? resolve(new File([blob], 'selection.jpg', { type: 'image/jpeg' })) : reject(Error())),
      'image/jpeg',
      0.94,
    ),
  );
}
