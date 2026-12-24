import * as T from 'three';
import type { ParkPlan } from './design';
import { parkLayout } from './parkLayout';
import type { ParkFrame } from './parkFrame';
import { defaultLandscape } from './landscape';
import type { Parts } from './geometry';
import { bedCurve, panelOutline, type Landscape, type Point } from './landscape';

const tau = 2 * Math.PI;
const signs = [-1, 1];
const leaf = '#466a36',
  stone = '#c7baa1',
  dark = '#234b40',
  soil = '#674c35';
export const waterColour = '#419599';

export function disc(p: Parts, ring: Point[], y: number, colour: string) {
  const shape = new T.Shape(ring.map(([x, z]) => new T.Vector2(x, -z)));
  p.put(new T.ShapeGeometry(shape).rotateX(-Math.PI / 2), colour, 0, y, 0);
}

// Sweep the same indexed cross section along the centreline. Each pair of
// rings has independent normals at its corners for crisp curb and hedge edges.
function sweep(p: Parts, line: Point[], closed: boolean, colour: string, profile: Point[]) {
  const n = line.length;
  const frames = line.map(([x, z], i) => {
    const [ax, az] = line[closed ? (i + n - 1) % n : Math.max(i - 1, 0)];
    const [bx, bz] = line[closed ? (i + 1) % n : Math.min(i + 1, n - 1)];
    const length = Math.hypot(bx - ax, bz - az) || 1;
    return [x, z, (az - bz) / length, (bx - ax) / length];
  });
  const vertices: number[] = [],
    indices: number[] = [],
    uv: number[] = [];
  for (let j = 1; j < profile.length; j++) {
    const start = vertices.length / 3;
    frames.forEach(([x, z, nx, nz], i) => {
      for (const [offset, y] of [profile[j - 1], profile[j]]) {
        vertices.push(x + nx * offset, y, z + nz * offset);
        uv.push(i / n, offset);
      }
      if (closed || i < n - 1) {
        const a = start + i * 2,
          b = start + ((i + 1) % n) * 2;
        indices.push(a, a + 1, b, b, a + 1, b + 1);
      }
    });
  }
  const g = new T.BufferGeometry();
  g.setIndex(indices);
  g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  p.put(g, colour, 0, 0, 0);
}

function clipped(p: Parts, line: Point[], closed: boolean, height: number, half: number) {
  const shoulder = height - Math.min(0.07, half * 0.45);
  sweep(p, line, closed, '#34572f', [
    [-half, 0.015],
    [-half * 0.94, shoulder],
    [-half * 0.77, height],
  ]);
  sweep(p, line, closed, leaf, [
    [-half * 0.77, height],
    [half * 0.77, height],
  ]);
  sweep(p, line, closed, '#3d6134', [
    [half * 0.77, height],
    [half * 0.94, shoulder],
    [half, 0.015],
  ]);
  if (!closed)
    for (const [x, z] of [line[0], line[line.length - 1]])
      p.drum(leaf, x, height / 2, z, half, height, half * 0.9);
}

// Two inward spirals and a tangent transition, scaled with the *usable* panel.
// Keep the turns near-circular even on a long, narrow site.
export function scrollLine(rx: number, rz: number): Point[] {
  const r = Math.min(rx * 0.46, rz * 0.92);
  const left: Point[] = Array.from({ length: 61 }, (_, i) => {
    const t = i / 60,
      angle = -1.27 - (1 - t) * tau * 1.06;
    const radius = r * (0.135 + 0.865 * t);
    return [-rx + r + Math.cos(angle) * radius, Math.sin(angle) * radius];
  });
  const [x, z] = left[left.length - 1];
  const mid: Point[] = Array.from({ length: 23 }, (_, i) => {
    const t = (i + 1) / 24,
      u = 1 - t;
    return [x * (1 - 2 * t), z * (u * u * u + 3 * t * u * u - 3 * u * t * t - t * t * t)];
  });
  return [...left, ...mid, ...left.reverse().map(([a, b]): Point => [-a, -b])];
}

const blooms = {
  formal: ['#faf0d5', '#ddd9ed', '#c797bc'],
  woodland: ['#bbc994', '#faf1da', '#a395bb'],
  meadow: ['#dba546', '#c285aa', '#9884bb'],
};
// The other parts of the model are indexed. Use the same representation
// for faceted leaves, including when paving shares a planting colour.
function foliage(radius: number, detail = 0) {
  const g = new T.IcosahedronGeometry(radius, detail);
  g.setIndex(Array.from({ length: g.getAttribute('position').count }, (_, i) => i));
  return g;
}

function flowers(
  p: Parts,
  ring: Point[],
  x: number,
  z: number,
  s: Landscape,
  size: number,
  grounded = false,
) {
  disc(p, ring, 0.055, '#506531');
  // Nested rings follow the user's outline instead of scattering plants across paths.
  const radius = Math.min(0.57, size * 0.157);
  for (const [i, factor] of [0, 0.29, 0.53, 0.76].entries()) {
    const count = [1, 9, 17, 32][i];
    for (let k = 0; k < count; k++) {
      const [px, pz] = ring[Math.floor(((k + i * 0.17) * ring.length) / count)];
      const a = x + (px - x) * factor,
        b = z + (pz - z) * factor;
      const h = radius * (1 + 0.26 * Math.cos(5 * k + i));
      p.put(
        foliage(1).scale(radius * 1.28, grounded ? h * 0.77 : h, radius),
        k % 3 ? '#628342' : '#8d9b45',
        a,
        0.05 + h * (grounded ? 0.69 : 0.48),
        b,
        k,
      );
      if (!grounded)
        p.put(foliage(radius * 0.55), blooms[s.palette][(i + Math.floor(k / 4)) % 3], a, 0.06 + h * 1.4, b);
      else {
        // Taper the flowering heads into the foliage. Keep them small even in large beds.
        for (let bud = 0; bud < 3; bud++) {
          const angle = k + bud * 2.4,
            spread = bud === 0 ? 0 : radius * 0.39;
          const r = Math.min(0.112, radius * 0.24),
            colour = blooms[s.palette][(i + Math.floor(k / 4) + (bud === 1 ? 1 : 0)) % 3];
          p.put(
            new T.CylinderGeometry(r, 0, r * 1.44, 5).rotateZ(0.31 * Math.sin(angle)),
            colour,
            a + spread * Math.cos(angle),
            0.055 + h * (bud === 0 ? 1.39 : 1.27),
            b + spread * Math.sin(angle),
          );
        }
      }
    }
  }
}

export function panel(
  p: Parts,
  s: Landscape,
  beds: boolean,
  sx: number,
  sz: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  grounded = false,
) {
  const x = (sx * (maxX + minX)) / 2,
    z = (sz * (maxZ + minZ)) / 2;
  const rx = (maxX - minX) / 2,
    rz = (maxZ - minZ) / 2;
  const size = Math.min(rx, rz);
  const height = s.hedgeHeight / 100,
    half = Math.min(0.29, size * 0.085);
  const quadrant = sz < 0 ? (sx < 0 ? 0 : 1) : sx < 0 ? 3 : 2;
  const curve = bedCurve(panelOutline(s.outline, quadrant));
  if (s.hedge === 'scroll') {
    const turn = rz > rx,
      length = Math.max(rx, rz);
    const local = scrollLine(length * 0.9, size * 0.85);
    const place = (a: number, b: number): Point => [x + sx * (turn ? b : a), z + sz * (turn ? a : b)];
    const points = local.map(([a, b]) => place(a, b));
    // A narrow boxwood border and gravel ribbon frame the two opposed scrolls.
    const border: Point[] = Array.from({ length: 72 }, (_, i) => {
      const angle = (i * tau) / 72;
      const corner = (v: number) => Math.sign(v) * Math.abs(v) ** 0.24;
      return place(corner(Math.cos(angle)) * length * 0.97, corner(Math.sin(angle)) * size * 0.96);
    });
    const edge = Math.min(0.14, half * 0.52);
    clipped(p, border, true, Math.max(0.15, height * 0.52), edge);
    const w = half * 1.62;
    sweep(p, points, false, '#decba7', [
      [-w, 0.052],
      [w, 0.052],
    ]);
    clipped(p, points, false, height, half);
    if (beds) {
      // Fit an ellipse in the gap between the S and its rim. Measure in
      // normalized coordinates so a narrow plot gets a long planted drift.
      const stretch = Math.max(1, (0.86 * length) / size);
      let fit = { u: 0, v: 0, r: 0 };
      for (const tx of [0.14, 0.22, 0.3, 0.38, 0.46])
        for (const tz of [0.4, 0.5, 0.6, 0.7]) {
          const u = length * tx,
            v = -size * tz;
          let r = Math.min((length * 0.89 - u) / stretch, size * 0.89 + v, Math.hypot(u / stretch, v));
          for (let j = 1; j < local.length; j++) {
            const [x0, z0] = local[j - 1],
              [x1, z1] = local[j];
            const dx = (x1 - x0) / stretch,
              dz = z1 - z0;
            const du = (u - x0) / stretch,
              dv = v - z0;
            const t = T.MathUtils.clamp((du * dx + dv * dz) / (dx * dx + dz * dz), 0, 1);
            r = Math.min(r, Math.hypot(du - t * dx, dv - t * dz) - w);
          }
          if (r > fit.r) fit = { u, v, r };
        }
      for (const sign of signs) {
        const { u, v, r } = fit;
        const [cx, cz] = place(sign * u, sign * v);
        const petals = curve.map(
          ([a, b]): Point => [
            cx + sign * a * (turn ? 1 : stretch) * r * 0.92,
            cz + sign * b * (turn ? stretch : 1) * r * 0.92,
          ],
        );
        flowers(p, petals, cx, cz, s, r, grounded);
      }
    }
    return;
  }
  const ring: Point[] = curve.map(([a, b]) => [x + a * rx * 0.88, z + b * rz * 0.88]);
  if (beds) flowers(p, ring, x, z, s, size, grounded);
  if (s.hedge === 'border' || s.hedge === 'topiary') {
    clipped(p, ring, true, height, half);
    if (s.hedge === 'topiary')
      for (const i of [0, 16, 32, 48]) {
        const [tx, tz] = ring[i];
        const r = Math.min(0.62, size * 0.19);
        p.drum('#385833', tx, height + 0.28, tz, r, height * 1.8 + 0.53, 0.04);
        p.bush(leaf, tx, 1.9 * height + 0.55, tz, r * 0.28, r * 0.35);
      }
  }
}

export function basin(p: Parts, d: ParkPlan) {
  const channel = d.centre === 'rill';
  const pond = d.centre === 'pond';
  const ring: Point[] = Array.from({ length: 72 }, (_, i) => {
    const a = (i * tau) / 72;
    const r = pond ? 2.52 + 0.43 * Math.cos(3 * a) + 0.26 * Math.sin(2 * a) : 2.83;
    const x = Math.cos(a),
      z = Math.sin(a);
    if (!channel) return [x * r, z * r];
    const u = 3.43 * Math.sign(x) * Math.pow(Math.abs(x), 0.42);
    const v = 0.9 * Math.sign(z) * Math.pow(Math.abs(z), 0.42);
    return d.width >= d.depth ? [u, v] : [v, u];
  });
  disc(p, ring, 0.223, waterColour);
  sweep(p, ring, true, stone, [
    [-0.23, 0.04],
    [-0.23, 0.32],
    [-0.18, 0.36],
    [0.08, 0.36],
    [0.08, 0.2],
  ]);
  sweep(p, ring, true, '#8fbfba', [
    [0.081, 0.226],
    [0.148, 0.226],
  ]);
  if (pond)
    for (let i = 0; i < 15; i++) {
      const [x, z] = ring[(i * 2 + 4) % 72];
      p.bush(i % 2 ? leaf : '#8da35a', x * 1.16, 0.22, z * 1.16, 0.2, 0.18 + 0.22 * Math.sin(i) ** 2);
    }
}

function specimen(p: Parts, x: number, z: number, s: Landscape, i: number) {
  const boxed = s.treeForm === 'boxed';
  if (boxed) {
    p.box(dark, x, 0.43, z, 1.12, 0.8, 1.12);
    p.box(soil, x, 0.84, z, 1, 0.04, 1);
    for (const a of signs) {
      for (const b of signs) {
        p.box('#48735c', x + a * 0.54, 0.5, z + b * 0.54, 0.105, 0.92, 0.105);
        p.bush('#bda161', x + a * 0.54, 1, z + b * 0.54, 0.08, 0.08);
      }
      for (const h of [0.16, 0.79]) {
        p.box('#548067', x, h, z + a * 0.56, 1.13, 0.085, 0.06);
        p.box('#548067', x + a * 0.56, h, z, 0.06, 0.085, 1.13);
      }
    }
  } else p.drum(soil, x, 0.045, z, 0.63, 0.052);
  const height = boxed ? 2.53 : 2.48 + (i % 4) * 0.24;
  p.drum('#735439', x, height / 2, z, 0.114, height, 0.075);
  if (s.treeForm === 'conical') {
    for (let j = 0; j < 3; j++)
      p.drum(['#245440', '#32694e', '#467554'][j], x, 1.65 + j * 0.91, z, 1 - j * 0.18, 2.45, 0.065);
    return;
  }
  p.bush('#3e6835', x, height, z, 1.02, boxed ? 1.04 : 1.38);
  for (let k = 0; k < 9; k++) {
    const a = i + k * 2.4,
      b = (k - 4) * 0.16,
      r = 0.72 * Math.sqrt(1 - b * b);
    const cx = x + r * Math.cos(a),
      cz = z + r * Math.sin(a);
    p.put(foliage(0.49, 1), ['#588339', '#799540', '#486e32'][k % 3], cx, height + b, cz, k);
    if (boxed)
      p.bush('#efad38', cx + 0.43 * Math.cos(a), height + b + 0.08, cz + 0.43 * Math.sin(a), 0.086, 0.09);
  }
}

export function seat(p: Parts, x: number, z: number, angle: number) {
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const slat = (colour: string, u: number, y: number, v: number, w: number, h: number, t: number) =>
    p.box(colour, x + u * c + v * s, y, z - u * s + v * c, w, h, t, angle);
  for (const a of signs) slat(dark, a * 0.6, 0.26, 0, 0.095, 0.48, 0.45);
  for (let i = -1; i <= 1; i++) slat('#bc8452', 0, 0.525, i * 0.17, 1.54, 0.075, 0.15);
  for (let i = 0; i < 3; i++) slat('#936239', 0, 0.614 + i * 0.14, 0.22, 1.54, 0.13, 0.07);
}

// Leave the final approach straight and centred at each plot edge. Curves
// vary within a reserved corridor, preserving open entry and exit widths.
export function approach(length: number, amplitude: number, at: number) {
  const t = T.MathUtils.clamp((Math.abs(at) - 4) / (length - 6), 0, 1);
  return Math.sign(at) * amplitude * Math.sin(Math.PI * t) ** 2;
}

export function fittedPark(p: Parts, d: ParkPlan, frame: ParkFrame, centre: (r: number) => void) {
  const { ring, walks, beds, trees, seats, loop, links } = parkLayout(d, frame);
  const s = d.landscape ?? defaultLandscape;
  const shape = new T.Shape(ring.map(([x, z]) => new T.Vector2(x, -z)));
  const ground = new T.ExtrudeGeometry(shape, { depth: 0.22, bevelEnabled: false }).rotateX(-Math.PI / 2);
  // Index the base as well so a matching path colour can share its batch.
  ground.setIndex(Array.from({ length: ground.attributes.position.count }, (_, i) => i));
  p.put(ground, '#85a766', 0, -0.2, 0);
  walks.forEach((walk, i) => disc(p, walk, 0.036 + i * 0.006, d.colour));
  links.forEach((link, i) => disc(p, link, 0.044 + i * 0.001, d.colour));
  if (loop) p.put(new T.RingGeometry(5, 5 + d.pathWidth, 80).rotateX(-Math.PI / 2), d.colour, 0, 0.052, 0);
  if (['pool', 'pond', 'rill'].includes(d.centre)) {
    p.drum(d.colour, 0, 0.065, 0, 4.6, 0.05);
    basin(p, d);
  } else centre(4.6);
  for (const { sx, sz, left, right, near, far } of beds) panel(p, s, d.beds, sx, sz, left, right, near, far);
  seats.forEach((args) => seat(p, ...args));
  trees.forEach(([x, z], i) => specimen(p, x, z, s, i));
  for (const batch of p.batches.values())
    for (const part of batch) part.translate(frame.court[0], 0, frame.court[1]);
}

export function landscapedPark(p: Parts, d: ParkPlan, s: Landscape, centre: (radius: number) => void) {
  const w = d.width / 2,
    l = d.depth / 2,
    r = d.pathWidth / 2;
  p.box('#89a65a', 0, -0.09, 0, d.width, 0.22, d.depth);
  const amplitude = (length: number, across: number) =>
    d.path === 'curved' ? Math.min(4, (length - 6) * 0.125, across * 0.145) : 0;
  const ax = amplitude(w, l),
    az = amplitude(l, w);
  const loop = d.path === 'loop';
  const inset = loop ? 2.98 + 2 * r : 2.92;
  // On very small loop sites put the benches beside the outer walk.
  const axis = (length: number, across: number, bend: number, turn: boolean) => {
    const line: Point[] = Array.from({ length: 81 }, (_, i) => {
      const a = length * (i / 40 - 1),
        b = approach(length, bend, a);
      return turn ? [b, a] : [a, b];
    });
    const base = turn ? 0.044 : 0.037;
    sweep(p, line, false, d.colour, [
      [-r, base],
      [r, base],
    ]);
    if (bend)
      for (const side of signs)
        sweep(p, line, false, stone, [
          [side * r - 0.06, base + 0.004],
          [side * r + 0.06, base + 0.004],
        ]);
    if (loop)
      for (const side of signs) {
        const a = length - 2.83 - r,
          b = side * (across - 2.83 - r);
        p.box(
          d.colour,
          turn ? b : 0,
          turn ? 0.038 : 0.034,
          turn ? 0 : b,
          turn ? 2 * r : 2 * (a + r),
          0.045,
          turn ? 2 * (a + r) : 2 * r,
        );
      }
    for (let i = 0; i < 4; i++) {
      if (i + (turn ? 4 : 0) >= d.benches) break;
      const side = i < 2 ? -1 : 1;
      const u = (i % 2 ? 1 : -1) * (loop ? (length - 2.83 - r) * 0.475 : length * 0.59);
      const offset = loop
        ? side * (across - 2.83 - 2 * r - 0.47)
        : approach(length, bend, u) + side * (r + 0.63);
      const slope = Math.atan2(approach(length, bend, u + 0.05) - approach(length, bend, u - 0.05), 0.1);
      const flip = (turn ? -1 : 1) * (loop ? -side : side) < 0 ? Math.PI : 0;
      seat(p, turn ? offset : u, turn ? u : offset, turn ? Math.PI / 2 + slope + flip : -slope + flip);
    }
  };
  axis(w, l, ax, false);
  axis(l, w, az, true);
  // Keep the apron out of the planting corners even on a 24 m site.
  const apron = loop && d.benches ? Math.min(4.6, 3.85 + Math.min(w, l) - 12 + 2 - r) : 4.6;
  if (['pool', 'pond', 'rill'].includes(d.centre)) {
    p.drum(d.colour, 0, 0.065, 0, apron, 0.05);
    basin(p, d);
  } else centre(apron);

  // Reserve full tree, furniture and walk bands before fitting the panels.
  const gap = d.benches ? 1.27 : 0.3;
  const span = (half: number, bend: number) => {
    const outer = half - inset - (loop ? gap : 0);
    const inner = loop ? Math.min(3.48, outer - 1.15) : Math.max(3.48, bend + r + gap);
    return { inner, outer };
  };
  const horizontal = span(w, az),
    vertical = span(l, ax);
  for (const sx of signs)
    for (const sz of signs)
      panel(p, s, d.beds, sx, sz, horizontal.inner, horizontal.outer, vertical.inner, vertical.outer);

  for (let i = 0; i < d.trees; i++) {
    const edge = i % 4,
      turn = edge % 2 === 1,
      side = edge < 2 ? -1 : 1;
    const length = turn ? l : w;
    const count = Math.ceil((d.trees - edge) / 4);
    const index = Math.floor(i / 4);
    // Fill both halves outwards while keeping gateways clear.
    const n = index % 2 ? Math.floor(count / 2) : Math.ceil(count / 2);
    const along = (index % 2 ? -1 : 1) * (3.52 + ((length - 5.87) * (Math.floor(index / 2) + 0.5)) / n);
    const edgePosition = side * ((turn ? w : l) - 1.42);
    specimen(p, turn ? edgePosition : along, turn ? along : edgePosition, s, i);
  }
}
