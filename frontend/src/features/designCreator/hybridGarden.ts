import clipping, { type MultiPolygon } from 'polygon-clipping';
import { paving } from './parkPaving';
import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Parts } from './geometry';
import type { ParkPlan } from './design';
import type { Point, Landscape } from './landscape';
import { clearance, type ParkFrame } from './parkFrame';
import { parkLayout } from './parkLayout';
import { panel, seat, waterColour } from './landscapeGeometry';
import { bronze } from './parkArt';
import { beam, inlay, landmark, type ParkLod } from './hybridLandmarks';

// Bounded, repeatable variation. Never change the planted coordinates with camera distance.
const tau = Math.PI * 2;
const wood = '#644634',
  iron = '#344945';
function crown(
  p: Parts,
  c: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  aspect = 1,
  phase = 0,
) {
  const g = new T.IcosahedronGeometry(1, 0);
  g.setIndex(Array.from({ length: g.getAttribute('position').count }, (_, i) => i));
  p.put(g.scale(w, h, w * aspect), c, x, y, z, phase);
}

function tree(p: Parts, s: Landscape, d: ParkPlan, i: number, x: number, z: number, lod: ParkLod) {
  const h = 4.55 + 1.85 * (0.5 + 0.5 * Math.sin(i * 3.71));
  const conical = s.treeForm === 'conical';
  const boxed = s.treeForm === 'boxed';
  const r = conical ? 1.07 : 1.42;
  const colors =
    d.hybrid7 === 'pond' && i % 4 === 1
      ? ['#8f4135', '#b14535', '#da7749']
      : s.palette === 'woodland'
        ? ['#234c3d', '#386343', '#628343']
        : s.palette === 'formal'
          ? ['#325b35', '#50743b', '#74904a']
          : ['#466837', '#729048', '#98ad54'];
  if (lod === 3) {
    if (conical) p.put(new T.ConeGeometry(r, h, 6), colors[1], x, h / 2, z);
    else crown(p, colors[1], x, h * 0.61, z, r, h * 0.39);
    return;
  }
  if (boxed) {
    p.box('#715245', x, 0.27, z, 1.16, 0.5, 1.16);
    p.box('#544232', x, 0.525, z, 1, 0.018, 1);
    if (lod === 0) for (const y of [0.12, 0.42]) p.box(iron, x, y, z, 1.19, 0.05, 1.19);
  }
  const trunk = conical ? h * 0.56 : h * 0.66;
  beam(p, wood, [x, 0.019, z], [x, trunk, z], 0.147, 0.075);
  if (conical) {
    for (let j = 0; j < (lod === 2 ? 1 : 3); j++) {
      const base = 1.17 + j * 0.91;
      p.put(new T.ConeGeometry(r - j * 0.19, h - base, 10), colors[j], x, (h + base) / 2, z, i * 0.5);
    }
    return;
  }
  const level = h - 1.61;
  crown(p, colors[1], x, level, z, r * 0.93, 1.63, 1, i);
  if (lod === 2) return;
  const count = lod === 1 ? 4 : 8;
  for (let j = 0; j < count; j++) {
    const a = (tau * j) / count + i,
      dx = 0.706 * Math.cos(a),
      dz = 0.706 * Math.sin(a);
    const y = level + 0.32 * Math.sin(a * 3.2) - 0.36;
    if (lod === 0 && j % 2 === 0) beam(p, wood, [x, trunk * 0.66, z], [x + dx, y, z + dz], 0.072, 0.038);
    crown(p, colors[j % 2], x + dx, y, z + dz, 0.731, 0.948, 0.97, a);
    if (lod === 0) crown(p, colors[2], x + dx * 0.79, y + 0.75, z + dz * 0.8, 0.561, 0.68, 0.91, a + 0.7);
  }
}

type Fit = ReturnType<typeof parkLayout>;
// A second planting layer follows the *actual* concave parcel instead of filling a bounding box.
function marginPlanting(p: Parts, d: ParkPlan, fit: Fit, lod: ParkLod) {
  if (lod > 1 || !d.beds) return;
  const { ring, walks, links, seats, beds, trees } = fit;
  const formal = d.landscape?.palette === 'formal';
  const stems: Point[] = [];
  for (let i = 0; i < ring.length; i++) {
    const [x, z] = ring[i],
      [u, v] = ring[(i + 1) % ring.length],
      len = Math.hypot(x - u, z - v);
    const n = Math.floor(len / (formal ? 1.32 : 1.09));
    for (let j = 0; j < n; j++) {
      const t = (j + 0.5) / n;
      const a = x + (u - x) * t,
        b = z + (v - z) * t;
      const push = (formal ? 0.93 : 1.12 + 0.33 * Math.sin(j * 0.5)) / len;
      for (const side of [-1, 1]) {
        const xx = a + side * push * (z - v),
          zz = b + side * push * (u - x),
          pos: Point = [xx, zz];
        if (
          clearance(pos, ring) < 0.74 ||
          Math.hypot(xx, zz) < (fit.loop ? 5 + d.pathWidth : 4.6) + 0.9 ||
          walks.some((w) => clearance(pos, w) > -0.9) ||
          links.some((w) => clearance(pos, w) > -0.9) ||
          seats.some(([m, n]) => Math.hypot(xx - m, zz - n) < 1.66) ||
          trees.some(([m, n]) => Math.hypot(xx - m, zz - n) < 0.95) ||
          beds.some(
            ({ sx, sz, left, right, near, far }) =>
              xx * sx > left - 0.75 &&
              xx * sx < right + 0.75 &&
              zz * sz > near - 0.75 &&
              zz * sz < far + 0.75,
          ) ||
          stems.some(([m, n]) => Math.hypot(xx - m, zz - n) < 0.88)
        )
          continue;
        stems.push(pos);
        const height = formal ? 0.47 : 0.34 + 0.2 * Math.cos(0.6 * j);
        const leaf = ['#547144', '#778f4d', '#45633d'][Math.floor(j / 3) % 3];
        crown(p, leaf, xx, 0.045 + height * 0.77, zz, 0.67, height, 0.87, j);
        if (lod === 0)
          for (let k = -1; k <= 1; k++) {
            const flower =
              d.hybrid7 === 'memorial'
                ? '#b84647'
                : formal
                  ? '#f2dbab'
                  : d.hybrid7 === 'pond'
                    ? '#c38999'
                    : ['#cd9051', '#a68ba6', '#ead788'][i % 3];
            crown(
              p,
              flower,
              xx + 0.22 * k,
              0.046 + height * 1.44,
              zz + 0.136 * Math.sin(k * j),
              0.113,
              0.117,
              0.98,
              k,
            );
          }
        break;
      }
    }
  }
}

function lamp(p: Parts, x: number, z: number, lod: ParkLod) {
  const g = (r: number, y: number, h: number, c: string, top = r) =>
    p.put(new T.CylinderGeometry(top, r, h, 8), c, x, y, z);
  g(0.07, 1.3, 2.56, iron, 0.048);
  g(0.154, 2.74, 0.35, '#ffe5ad', 0.206);
  g(0.25, 3, 0.18, iron, 0.045);
  if (lod === 0) {
    g(0.145, 0.22, 0.4, iron, 0.117);
    g(0.135, 2.54, 0.075, iron, 0.154);
    for (const u of [-1, 1])
      for (const v of [-1, 1]) p.box(iron, x + u * 0.11, 2.74, z + v * 0.11, 0.024, 0.37, 0.024);
  }
}

function lights(p: Parts, fit: Fit, lod: ParkLod) {
  if (lod > 1) return;
  const placed: Point[] = [];
  for (const [x, z, a] of fit.seats) {
    for (const side of [-1, 1]) {
      const u = x + side * 1.16 * Math.cos(a),
        v = z - side * 1.16 * Math.sin(a),
        pos: Point = [u, v];
      if (
        clearance(pos, fit.ring) < 0.37 ||
        Math.hypot(u, v) < 5 ||
        fit.walks.some((w) => clearance(pos, w) > -0.28) ||
        fit.links.some((w) => clearance(pos, w) > -0.28) ||
        fit.seats.some(([m, n]) => Math.hypot(m - u, n - v) < 1.09) ||
        fit.trees.some(([m, n]) => Math.hypot(m - u, n - v) < 1.7) ||
        placed.some(([m, n]) => Math.hypot(m - u, n - v) < 4) ||
        fit.beds.some(
          ({ sx, sz, left, right, near, far }) =>
            u * sx > left - 0.35 && u * sx < right + 0.35 && v * sz > near - 0.35 && v * sz < far + 0.35,
        )
      )
        continue;
      lamp(p, u, v, lod);
      placed.push([u, v]);
      break;
    }
  }
}

// Merge once per surface type. Keep linear vertex colours through GLTFExporter.
function finish(p: Parts, d: ParkPlan, frame: ParkFrame, lod: ParkLod) {
  const group = new T.Group();
  group.name = d.name;
  group.userData = { method: 'Hybrid RLASM 7.0', landscape: d.hybrid7, lod };
  const batches = new Map<string, T.BufferGeometry[]>();
  for (const [colour, geos] of p.batches) {
    const kind =
      colour === waterColour ? 'water' : colour === bronze || colour === iron ? 'metal' : 'landscape';
    const list = batches.get(kind) ?? [];
    const tint = new T.Color(colour);
    for (const g of geos) {
      // These materials have no texture. Drop UVs rather than padding incomplete attributes.
      g.deleteAttribute('uv');
      const rgb = new Float32Array(3 * g.getAttribute('position').count);
      for (let i = 0; i < rgb.length; i += 3) tint.toArray(rgb, i);
      g.setAttribute('color', new T.BufferAttribute(rgb, 3));
      list.push(g);
    }
    batches.set(kind, list);
  }
  for (const [kind, geos] of batches) {
    const merged = mergeGeometries(geos);
    geos.forEach((g) => g.dispose());
    merged.translate(frame.court[0], 0, frame.court[1]);
    const material = new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: kind === 'water' ? 0.21 : kind === 'metal' ? 0.45 : 0.87,
      metalness: kind === 'metal' ? 0.38 : 0,
    });
    material.name = kind;
    const mesh = new T.Mesh(merged, material);
    mesh.name = kind;
    mesh.castShadow = lod < 2 && kind !== 'water';
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

export function hybridGarden(p: Parts, d: ParkPlan, frame: ParkFrame, lod: ParkLod) {
  if (!d.landscape) throw new Error('Select a landscape for this park.');
  const s = d.landscape;
  const fit = parkLayout(d, frame);
  const { ring, walks, beds, trees, seats, loop, links } = fit;
  const turf = d.hybrid7 === 'pond' ? '#779458' : d.hybrid7 === 'commons' ? '#91a95f' : '#86a95b';
  const shape = new T.Shape(ring.map(([x, z]) => new T.Vector2(x, -z)));
  const ground = new T.ExtrudeGeometry(shape, { depth: 0.22, bevelEnabled: false }).rotateX(-Math.PI / 2);
  // The slab owns only its bottom and edges. At aerial distances the depth buffer
  // can no longer distinguish paving laid centimetres above a full turf plane.
  const shell = Array.from({ length: ground.attributes.position.count }, (_, i) => i).filter(
    (i) => ground.attributes.normal.getY(i) < 0.5,
  );
  ground.setIndex(shell);
  p.put(ground, '#8a7256', 0, -0.2, 0);
  const radius = loop ? 5 + d.pathWidth : 4.6;
  const apron: Point[] = Array.from({ length: 96 }, (_, i) => [
    radius * Math.cos((tau * i) / 96),
    radius * Math.sin((tau * i) / 96),
  ]);
  const paths = clipping.union([apron], ...walks.concat(links).map((w) => [w]));
  const flat = (areas: MultiPolygon, colour: string) => {
    const vertices = (poly: Point[]) => poly.slice(0, -1).map(([x, z]) => new T.Vector2(x, -z));
    for (const [outer, ...holes] of areas) {
      const patch = new T.Shape(vertices(outer));
      patch.holes = holes.map((h) => new T.Path(vertices(h)));
      p.put(new T.ShapeGeometry(patch).rotateX(-Math.PI / 2), colour, 0, 0.02, 0);
    }
  };
  flat(clipping.difference([ring], paths), turf);
  flat(paths, d.colour);
  paving(p, d, walks, links, lod);
  if (loop) {
    if (lod < 2) inlay(p, '#b59e7c', 4.89 + d.pathWidth, 5 + d.pathWidth, 0.066, 96);
  }
  landmark(p, d, lod);
  for (const { sx, sz, left, right, near, far } of beds) {
    if (lod === 0) panel(p, s, d.beds, sx, sz, left, right, near, far, true);
    else if (lod === 1 && s.hedge === 'scroll') panel(p, s, false, sx, sz, left, right, near, far);
    else {
      const x = (left + right) * 0.5 * sx,
        z = (near + far) * 0.5 * sz;
      const h = s.hedge === 'none' ? 0.22 : s.hedgeHeight / 100;
      if (lod > 1) p.box('#506f37', x, 0.02 + h / 2, z, (right - left) * 0.86, h, (far - near) * 0.86);
      else {
        panel(p, s, false, sx, sz, left, right, near, far);
        if (d.beds)
          crown(
            p,
            '#788849',
            x,
            0.03 + 0.44 * h,
            z,
            (right - left) * 0.41,
            h * 0.54,
            (far - near) / (right - left),
          );
      }
    }
  }
  if (lod < 3)
    for (const [x, z, a] of seats) {
      if (lod < 2) seat(p, x, z, a);
      else p.box('#9d6747', x, 0.31, z, 1.54, 0.58, 0.51, a);
    }
  for (const [i, [x, z]] of trees.entries()) tree(p, s, d, i, x, z, lod);
  marginPlanting(p, d, fit, lod);
  lights(p, fit, lod);
  return finish(p, d, frame, lod);
}
