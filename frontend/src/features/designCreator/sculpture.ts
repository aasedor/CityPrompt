import * as T from 'three';
import clipping, { type Pair, type Ring, type Polygon } from 'polygon-clipping';
import type { Parts } from './geometry';
import { centreOf, scaledRing, volumePlan, type Sculpted, type Volume } from './volumePlan';

const metal = '#33424c',
  zinc = '#89959a',
  shadow = '#26323c',
  sill = '#c2c6c3';
const glass = ['#476475', '#608292', '#507082', '#39596b', '#69909c'];
const grade = 0.16;
const floorY = (i: number) => (i === 0 ? grade : 4.2 + (i - 1) * 3.2);
const xyz = ([x, z]: Pair, y: number) => new T.Vector3(x, y, z);
const lerp = T.MathUtils.lerp;
type Vertex = T.Vector3;

// Retain hard arrises. Batch by finish so one hundred windows don't need a hundred meshes.
class Shell {
  private caps = new Map<number, { plates: Polygon[]; colour: string; down: boolean }>();
  private batches = new Map<string, { positions: number[]; indices: number[] }>();
  face(colour: string, a: Vertex, b: Vertex, c: Vertex, d?: Vertex) {
    let batch = this.batches.get(colour);
    if (!batch) {
      batch = { positions: [], indices: [] };
      this.batches.set(colour, batch);
    }
    const { positions, indices } = batch;
    const i = positions.length / 3;
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    indices.push(i, i + 1, i + 2);
    if (d) {
      positions.push(d.x, d.y, d.z);
      indices.push(i, i + 2, i + 3);
    }
  }
  cap(ring: Ring, y: number, colour: string, down = false, opening?: Ring) {
    // Equal-height roofs (or soffits) share one surface and finish. Overlapping
    // coplanar faces otherwise darken each other in downstream GLB viewers.
    const cap = this.caps.get(y) ?? { plates: [] as Polygon[], colour, down };
    cap.plates.push(opening ? [ring, opening] : [ring]);
    this.caps.set(y, cap);
  }
  private joinCaps() {
    for (const [
      y,
      {
        plates: [first, ...others],
        colour,
        down,
      },
    ] of this.caps) {
      for (const polygon of clipping.union(first, ...others)) {
        const [outer, ...holes] = polygon.map((r) => r.slice(0, -1).map(([x, z]) => new T.Vector2(x, z)));
        const triangles = T.ShapeUtils.triangulateShape(outer, holes);
        const points = [outer, ...holes].flat().map((v) => new T.Vector3(v.x, y, v.y));
        for (const [a, b, c] of triangles)
          this.face(colour, points[a], points[down ? b : c], points[down ? c : b]);
      }
    }
  }
  band(lower: Ring, upper: Ring, base: number, top: number, colour: string) {
    lower.forEach((pt, i) => {
      const j = (i + 1) % lower.length;
      this.face(colour, xyz(pt, base), xyz(upper[i], top), xyz(upper[j], top), xyz(lower[j], base));
    });
  }
  finish(p: Parts) {
    this.joinCaps();
    for (const [colour, { positions, indices }] of this.batches) {
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
      geo.setAttribute('uv', new T.BufferAttribute(new Float32Array((positions.length / 3) * 2), 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      p.put(geo, colour, 0, 0, 0);
    }
  }
}

function strut(p: Parts, a: Vertex, b: Vertex, radius: number, colour: string, top = radius) {
  const direction = b.clone().sub(a);
  const g = new T.CylinderGeometry(top, radius, direction.length(), 8);
  g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), direction.normalize()));
  const mid = a.clone().lerp(b, 0.5);
  p.put(g, colour, mid.x, mid.y, mid.z);
}

function facade(
  mesh: Shell,
  v: Volume,
  floor: number,
  lower: Ring,
  upper: Ring,
  i: number,
  door: boolean,
  lobby: boolean,
) {
  const j = (i + 1) % lower.length;
  const bottom = floorY(floor),
    top = floorY(floor + 1);
  const left = xyz(lower[i], bottom),
    right = xyz(lower[j], bottom);
  const tl = xyz(upper[i], top),
    tr = xyz(upper[j], top);
  const tangent = right.clone().sub(left).add(tr).sub(tl).normalize();
  const normal = new T.Vector3(tangent.z, 0, -tangent.x);
  const span = (left.distanceTo(right) + tl.distanceTo(tr)) / 2;
  const point = (x: number, y: number, out: number) => {
    const a = left.clone().lerp(tl, y),
      b = right.clone().lerp(tr, y);
    return a.lerp(b, x).addScaledVector(normal, out);
  };
  function panel(c: string, x0: number, y0: number, x1: number, y1: number, out = 0) {
    mesh.face(c, point(x0, y0, out), point(x0, y1, out), point(x1, y1, out), point(x1, y0, out));
  }
  // Four reveals, with real depth, for punched openings and projecting surrounds.
  function surround(c: string, x0: number, y0: number, x1: number, y1: number, start: number, end: number) {
    const a = point(x0, y0, start),
      b = point(x0, y1, start),
      e = point(x1, y1, start),
      f = point(x1, y0, start);
    const u = point(x0, y0, end),
      s = point(x0, y1, end),
      h = point(x1, y1, end),
      k = point(x1, y0, end);
    mesh.face(c, a, u, s, b);
    mesh.face(c, b, s, h, e);
    mesh.face(c, e, h, k, f);
    mesh.face(c, f, k, u, a);
  }
  const mullion = Math.min(0.065, 0.055 / span);
  const glassIndex = (i * 13 + floor * 7 + Math.floor(i / 3)) % glass.length;
  const pane = glass[glassIndex];
  const balcony = v.skin.endsWith('balconies');
  if (door || lobby || balcony || v.skin === 'curtain wall' || v.skin === 'ribbon') {
    const ribbon = !door && !lobby && v.skin === 'ribbon';
    const shade = balcony
      ? '#' + new T.Color(pane).lerp(new T.Color('#17273b'), 0.62).getHexString()
      : lobby || door || ribbon
        ? pane
        : '#' + new T.Color(v.colour).lerp(new T.Color(pane), 0.53).getHexString();
    const low = ribbon ? 0.24 : door ? 0.024 : 0.08,
      high = ribbon ? 0.83 : door ? 0.73 : 0.93;
    panel(ribbon ? v.colour : zinc, 0, 0, 1, low);
    panel(shade, 0, low, 1, high);
    panel(ribbon ? v.colour : metal, 0, high, 1, 1);
    panel(shadow, 0, 0, mullion, 1, 0.026);
    panel(metal, 1 - mullion * 0.45, 0, 1, 1, 0.015);
    panel(sill, 0, high - 0.012, 1, high, 0.018);
    panel(metal, 0, low, 1, low + 0.02, 0.021);
    if (!ribbon) {
      const light = '#' + new T.Color(shade).lerp(new T.Color('#d9e6eb'), 0.17).getHexString();
      panel(light, mullion, low + 0.023, mullion + 0.084, high - 0.013, 0.008);
      panel(metal, 0, high - 0.13, 1, high - 0.118, 0.018);
      panel(zinc, 0, low + 0.02, 1, low + 0.031, 0.023);
    }
    const divisions = Math.max(door ? 2 : 1, Math.round(span / 1.65));
    for (let k = 1; k < divisions; k++)
      panel(metal, k / divisions - mullion * 0.45, low, k / divisions + mullion * 0.45, high, 0.02);
    if (door) {
      panel(zinc, 0.14, 0.25, 0.86, 0.277, 0.055);
      panel(shadow, 0, 0.72, 1, 0.77, 1.22);
      surround(metal, 0, 0.72, 1, 0.77, 0, 1.22);
      panel(sill, 0, 0.755, 1, 0.77, 1.227);
      panel('#b29164', 0, 0.72, 1, 0.73, 1.23);
    }
    return;
  }
  const projecting = v.skin === 'projecting windows';
  const wave = v.rhythm === 'wave';
  const stagger = v.rhythm === 'staggered';
  const phase = (2 * Math.PI * (i + 0.5) * Math.max(1, Math.round(lower.length / 6))) / lower.length;
  const shift = wave ? 0.105 * Math.sin(phase + floor * 0.39) : 0;
  const dx = stagger ? ((floor + i) % 2 ? -0.1 : 0.1) : wave ? 0.05 * Math.cos(phase + floor * 0.8) : 0;
  const x0 = 0.18 + dx,
    x1 = 0.82 + dx,
    y0 = 0.2 + shift,
    y1 = 0.84 + shift;
  const trim = Math.min(0.072, 0.115 / span);
  const offset = projecting ? Math.min(0.48, 0.14 + span * 0.09) : 0.045;
  panel(v.colour, 0, 0, 1, y0);
  panel(v.colour, 0, y1, 1, 1);
  panel(v.colour, 0, y0, x0, y1);
  panel(v.colour, x1, y0, 1, y1);
  // A narrow continuous shadow line follows the spandrel around each wing.
  const contour = (k: number) =>
    wave
      ? 0.087 +
        0.067 *
          Math.sin(
            (2 * Math.PI * k * Math.max(1, Math.round(lower.length / 6))) / lower.length + floor * 0.39,
          )
      : 0.03;
  const a = contour(i),
    b = contour(j);
  mesh.face(
    zinc,
    point(0, a, 0.016),
    point(0, a + 0.018, 0.016),
    point(1, b + 0.018, 0.016),
    point(1, b, 0.016),
  );
  surround(projecting ? zinc : metal, x0, y0, x1, y1, 0, offset);
  panel(metal, x0, y0, x1, y0 + 0.043, offset);
  panel(metal, x0, y1 - 0.044, x1, y1, offset);
  panel(metal, x0, y0 + 0.043, x0 + trim, y1 - 0.044, offset);
  panel(metal, x1 - trim, y0 + 0.043, x1, y1 - 0.044, offset);
  surround(shadow, x0 + trim, y0 + 0.043, x1 - trim, y1 - 0.044, offset, offset - 0.1);
  panel(pane, x0 + trim, y0 + 0.043, x1 - trim, y1 - 0.044, offset - 0.1);
  const mid = 0.5 + dx;
  panel(sill, x0, y0, x1, y0 + 0.018, offset + 0.018);
  panel(zinc, x0, y1 - 0.013, x1, y1, offset + 0.009);
  panel(zinc, mid - trim * 0.22, y0 + 0.043, mid + trim * 0.22, y1 - 0.044, offset - 0.055);
  panel(metal, x0 + trim, y1 - 0.18, x1 - trim, y1 - 0.16, offset - 0.06);
}

// Keep the actual walking surface level. Only the fascia and wind screens
// sweep up towards the sides of each bay. All are outside the enclosed floor plate.
function balconyBand(mesh: Shell, ring: Ring, y: number, v: Volume) {
  const [cx, cz] = centreOf(ring);
  const scallop = v.skin === 'arched balconies';
  const rx = Math.max(...ring.map(([x]) => Math.abs(x - cx)));
  const radii = ring.map(([x, z]) => Math.hypot(x - cx, z - cz));
  const reach = Math.min(1.32, Math.min(...radii) * 0.36);
  const edge = ring.map(([x, z], i) => {
    const k = reach / Math.max(0.001, radii[i]);
    return [x + (x - cx) * k, z + (z - cz) * k] as Pair;
  });
  const rail = ring.map(([x, z], i): Pair => [lerp(x, edge[i][0], 0.9), lerp(z, edge[i][1], 0.9)]);
  const rise = ring.map(([x]) => (scallop ? 2.24 * Math.pow(Math.abs(x - cx) / rx, 4.6) : 0));
  const soffit = '#' + new T.Color(v.colour).multiplyScalar(0.63).getHexString();
  // Adjacent wings can share a balcony slab. Draw each exposed surface once.
  mesh.cap(edge, y, '#a69f96', false, ring);
  mesh.cap(edge, y - 0.19, soffit, true, ring);
  const fascia = (i: number, dy: number) => xyz(edge[i], y + dy + rise[i]);
  const inside = (i: number, dy: number) => fascia(i, dy).lerp(xyz(ring[i], y + dy + rise[i]), 0.065);
  for (let i = 0; i < ring.length; i++) {
    const j = (i + 1) % ring.length;
    const a = edge[i],
      b = edge[j];
    mesh.face(v.colour, xyz(a, y - 0.19), fascia(i, 0.23), fascia(j, 0.23), xyz(b, y - 0.19));
    mesh.face(soffit, inside(j, -rise[j]), inside(j, 0.27), inside(i, 0.27), inside(i, -rise[i]));
    mesh.face(v.colour, fascia(i, 0.27), inside(i, 0.27), inside(j, 0.27), fascia(j, 0.27));
    mesh.face('#ffffff', fascia(i, 0.23), fascia(i, 0.27), fascia(j, 0.27), fascia(j, 0.23));
    const u = rail[i],
      w = rail[j];
    mesh.face(i % 3 ? '#415469' : '#4a5c71', xyz(u, y), xyz(u, y + 1.04), xyz(w, y + 1.04), xyz(w, y));
    mesh.face(zinc, xyz(u, y + 1.04), xyz(u, y + 1.09), xyz(w, y + 1.09), xyz(w, y + 1.04));
  }
}

function roof(mesh: Shell, p: Parts, ring: Ring, h: number, v: Volume) {
  if (v.crown === 'vault') {
    const inset = scaledRing(ring, 0.94);
    mesh.band(ring, inset, h, h + 1.4, glass[3]);
    ring.forEach((point, i) => strut(p, xyz(point, h), xyz(inset[i], h + 1.4), 0.036, metal));
    let previous = inset,
      low = h + 1.4;
    for (let i = 1; i <= 6; i++) {
      const a = (i * Math.PI) / 13;
      const next = scaledRing(inset, Math.cos(a));
      const high = h + 1.4 + 1.2 * Math.sin(a);
      mesh.band(previous, next, low, high, v.colour);
      previous = next;
      low = high;
    }
    mesh.band(previous, previous, low, h + 2.6, v.colour);
    mesh.cap(previous, h + 2.6, v.colour);
    return;
  }
  mesh.band(ring, ring, h, h + 0.19, metal);
  mesh.band(ring, ring, h + 0.19, h + 0.52, v.skin === 'curtain wall' ? zinc : v.colour);
  mesh.band(ring, ring, h + 0.52, h + 0.6, sill);
  mesh.cap(ring, h + 0.6, '#737c80');
  if (v.crown === 'flat') return;
  const inner = scaledRing(ring, 0.58);
  if (v.crown === 'lantern') {
    const cap = scaledRing(inner, 0.87);
    mesh.band(inner, cap, h + 0.6, h + 2.45, glass[0]);
    for (let i = 0; i < inner.length; i++)
      strut(p, xyz(inner[i], h + 0.6), xyz(cap[i], h + 2.45), 0.05, zinc);
    mesh.band(cap, cap, h + 2.45, h + 2.6, metal);
    mesh.cap(cap, h + 2.6, sill);
    return;
  }
  const [x, z] = centreOf(ring);
  const rx = Math.max(...inner.map((q) => Math.abs(q[0] - x))),
    rz = Math.max(...inner.map((q) => Math.abs(q[1] - z)));
  const basket = (a: number, t: number) => {
    const r = Math.cos(t * 1.34);
    return new T.Vector3(
      x + rx * r * Math.cos(a),
      h + 0.6 + 1.92 * Math.sin((t * Math.PI) / 2),
      z + rz * r * Math.sin(a),
    );
  };
  for (let i = 0; i < 14; i++) {
    const a = (i * Math.PI) / 7;
    for (const side of [-1, 1]) {
      for (let j = 0; j < 5; j++) {
        const rib = (k: number) => basket(a + side * 0.27 * k, k / 5);
        strut(p, rib(j), rib(j + 1), 0.047, side > 0 ? metal : zinc);
      }
    }
    strut(p, basket(a, 1), basket(a + Math.PI / 7, 1), 0.073, metal);
  }
}

// The anchor is an angle around the selected part, independent of the number
// of facade bays. Keep it on the same face if the student changes the glazing.
function entranceArch(mesh: Shell, p: Parts, d: Sculpted, part: ReturnType<typeof volumePlan>[number]) {
  const portal = d.portal!;
  const ring = part.levels[part.raised ? 1 : 0];
  const [cx, cz] = centreOf(ring);
  const a = T.MathUtils.degToRad(portal.bearing);
  const dx = Math.sin(a),
    dz = Math.cos(a);
  // Intersect the ray with a convex perimeter, then orient the frame with its wall.
  let distance = Infinity,
    angle = a;
  ring.forEach(([x, z], i) => {
    const [u, w] = ring[(i + 1) % ring.length];
    const normal = Math.atan2(w - z, x - u);
    const nx = Math.sin(normal),
      nz = Math.cos(normal);
    const dot = dx * nx + dz * nz;
    if (dot <= 0) return;
    const r = ((x - cx) * nx + (z - cz) * nz) / dot;
    if (r < distance) {
      distance = r;
      angle = normal;
    }
  });
  if (part.v.plan === 'oval') {
    // Average adjacent facets at the tip of a curved wing.
    const rx = Math.max(...ring.map(([x]) => Math.abs(x - cx)));
    const rz = Math.max(...ring.map(([, z]) => Math.abs(z - cz)));
    angle = Math.atan2(dx / (rx * rx), dz / (rz * rz));
  }
  const nx = Math.sin(angle),
    nz = Math.cos(angle);
  const x0 = cx + dx * distance,
    z0 = cz + dz * distance;
  const pointed = portal.style === 'pointed arch';
  const height = Math.min(floorY(part.count) - 0.24, pointed ? 10.2 : 6.6);
  // Take the outermost supporting plane across the storeys behind the frame.
  // This clears the actual balcony edge, including between surveyed bay centres.
  const support = Math.max(
    0,
    ...part.levels
      .slice(0, Math.ceil(height / 3.2) + 1)
      .flat()
      .map(([x, z]) => (x - x0) * nx + (z - z0) * nz),
  );
  const face = support + (part.v.skin.endsWith('balconies') ? 1.49 : 0.94);
  const inset = face - 0.095;
  const at = (x: number, y: number, out: number) => {
    const gap = 0.01 + Math.min(0.25, face - out);
    return new T.Vector3(
      T.MathUtils.clamp(x0 + x * nz + nx * out, -d.width / 2 + gap, d.width / 2 - gap),
      y,
      T.MathUtils.clamp(z0 - x * nx + nz * out, -d.depth / 2 + gap, d.depth / 2 - gap),
    );
  };
  const radius = Math.min(
    3.8,
    height * 0.57,
    Math.max(1.5, Math.max(...ring.map(([x, z]) => Math.abs((x - cx) * nz - (z - cz) * nx))) * 0.65),
  );
  const spring = Math.max(2.55, height * (pointed ? 0.27 : 0.48));
  const width = (y: number, inside: boolean) => {
    const t = T.MathUtils.clamp((y - spring) / (height - spring - (inside ? 0.43 : 0)), 0, 1);
    return (radius - (inside ? 0.34 : 0)) * (pointed ? 1 - t * t : Math.sqrt(1 - t * t));
  };
  // Curved ivory reveals with a bronze inner rim and a recessed glazed screen.
  const layers = [
    grade,
    2.43,
    spring,
    ...Array.from({ length: 24 }, (_, i) => spring + ((height - spring - 0.43) * (i + 1)) / 24),
    height,
  ];
  for (let i = 1; i < layers.length; i++) {
    const lo = layers[i - 1],
      hi = layers[i];
    const outer0 = width(lo, false),
      outer1 = width(hi, false);
    const r0 = width(lo, true),
      r1 = width(hi, true);
    if (r0 > 0) {
      // Subdivide across the opening so the glass follows the plot edge
      // instead of cutting a chord through a projecting balcony on a corner.
      const cols = 8;
      const panes = ['#182d41', '#243b53', '#38526a', '#213548', '#172b42'];
      for (let j = 0; j < cols; j++) {
        const x = (j * 2) / cols - 1,
          next = x + 2 / cols;
        const left = at(x * r0, lo, inset),
          right = at(next * r0, lo, inset);
        const tl = at(x * r1, hi, inset),
          tr = at(next * r1, hi, inset);
        const band = Math.floor((i + 1) / 4);
        const k = (j + band) % 2 === 0;
        const a = panes[(j * 3 + band) % panes.length],
          b = panes[(j + band * 2 + 1) % panes.length];
        if (i <= 2 || !r1) mesh.face('#20384d', left, right, tr, r1 > 0 ? tl : undefined);
        else {
          // Split each pane on the diagonal mullion, continuing the same
          // facet across all four strips in a band of the curved reveal.
          const u = ((i - 3) % 4) / 4;
          const start = left.clone().lerp(right, k ? u : 1 - u);
          const end = tl.clone().lerp(tr, k ? u + 0.25 : 0.75 - u);
          if (start.equals(left)) mesh.face(a, left, end, tl);
          else mesh.face(a, left, start, end, end.equals(tl) ? undefined : tl);
          if (start.equals(right)) mesh.face(b, start, tr, end);
          else mesh.face(b, start, right, tr, end.equals(tr) ? undefined : end);
          if (r1 > 0.15) strut(p, start, end, 0.025, '#75838d');
        }
      }
    }
    for (const sign of [-1, 1]) {
      const strip = (c: string, b0: Vertex, b1: Vertex, t1: Vertex, t0: Vertex) => {
        if (sign > 0) mesh.face(c, b0, b1, t1, t0);
        else mesh.face(c, b1, b0, t0, t1);
      };
      const b = at(sign * outer0, lo, face),
        t = at(sign * outer1, hi, face);
      const ib = at(sign * r0, lo, face),
        it = at(sign * r1, hi, face);
      strip(portal.colour, ib, b, t, it);
      strip('#c5b8a5', b, at(sign * outer0, lo, -0.48), at(sign * outer1, hi, -0.48), t);
      if (r0 > 0) strip('#997f58', at(sign * r0, lo, inset), ib, it, at(sign * r1, hi, inset));
    }
  }
  const frame = (x: number, y: number, w: number, h: number, c: string) => {
    const q = at(x, y, inset + 0.042);
    const mx = (Math.abs(nz) * w + Math.abs(nx) * 0.055) / 2;
    const mz = (Math.abs(nx) * w + Math.abs(nz) * 0.055) / 2;
    p.box(
      c,
      T.MathUtils.clamp(q.x, mx - d.width / 2, d.width / 2 - mx),
      q.y,
      T.MathUtils.clamp(q.z, mz - d.depth / 2, d.depth / 2 - mz),
      w,
      h,
      0.055,
      angle,
    );
  };
  const jamb = Math.min(1.06, radius * 0.66);
  for (const x of [-jamb, 0, jamb]) frame(x, 1.32, 0.085, 2.32, '#c2a476');
  frame(0, 2.45, 2 * jamb + 0.09, 0.095, '#c2a476');
  for (const x of [-0.14, 0.14]) frame(x, 1.24, 0.038, 0.74, '#fff0ca');
}

export function sculpture(p: Parts, d: Sculpted) {
  const mesh = new Shell();
  p.box('#bcb4a7', 0, grade / 2, 0, d.width, grade, d.depth);
  const wings = volumePlan(d);
  // Select a street-facing bay near the requested side and prefer an exposed facade.
  const target = { left: -0.28, centre: 0, right: 0.28 }[d.entry] * d.width;
  let entry = { wing: -1, bay: -1, score: Infinity };
  wings.forEach(({ ground }, wing) =>
    ground.forEach(([x, z], bay) => {
      const [u, w] = ground[(bay + 1) % ground.length];
      if (u >= x) return;
      const score =
        Math.abs((x + u) / 2 - target) - (z + w) * 0.38 + (Math.abs(w - z) / Math.hypot(u - x, w - z)) * 2;
      if (score < entry.score) entry = { wing, bay, score };
    }),
  );
  wings.forEach(({ v, levels, count, ground, raised }, wing) => {
    if (raised) {
      const deck = levels[1];
      mesh.cap(deck, 4.02, '#bbad98', true);
      mesh.band(deck, deck, 4.02, 4.2, metal);
      const step = Math.max(1, Math.round(deck.length / 12));
      const top = scaledRing(deck, 0.9);
      for (let i = 0; i < deck.length; i += step) {
        const [x, z] = top[i];
        const lean = v.base === 'splayed';
        const [u, w] = lean ? levels[0][(i + 1) % deck.length] : top[i];
        const foot = xyz([lerp(x, u, 0.74), lerp(z, w, 0.74)], grade);
        if (lean) p.drum(zinc, foot.x, grade + 0.08, foot.z, 0.24, 0.16);
        const head = xyz(top[i], 4.13);
        strut(p, foot, head, 0.16, '#d8cbb6', lean ? 0.36 : 0.21);
      }
    }
    for (let i = 0; i < count; i++) {
      const lo = i === 0 ? ground : levels[i];
      if (i > 0 && v.skin.endsWith('balconies')) balconyBand(mesh, lo, floorY(i), v);
      const lobby = i === 0 && raised;
      const hi = lobby ? ground : levels[i + 1];
      for (let k = 0; k < lo.length; k++) {
        facade(mesh, v, i, lo, hi, k, !d.portal && i === 0 && wing === entry.wing && k === entry.bay, lobby);
      }
    }
    roof(mesh, p, levels[count], floorY(count), v);
  });
  if (d.portal) entranceArch(mesh, p, d, wings[d.portal.wing]);
  mesh.finish(p);
}
