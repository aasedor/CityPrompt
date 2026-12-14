import * as T from 'three';
import { fitSpans, mapPosition } from '../pickPlace/fitSpans';
import type { DesignFit } from '../pickPlace/catalogueFit';
type Bands = number[][];
type Selector = (a: number, b: number, c: number, p: ArrayLike<number>) => Bands;
type Rules = Bands | Selector;
// A rule is a sequence of [source start, source end, target start, target end] in metres.
// Reuse a whole band for new bays. Skip whole bays when removing. Keep fixed widths rigid.
const E = 1e-5;
const seg = (a: number, b: number, c = a, d = b + c - a) => [a, b, c, d];
const mirror = (parts: Bands) => [...parts.map(([a, b, c, d]) => [-b, -a, -d, -c]).reverse(), ...parts];
const tail = (a: number, c: number) => seg(a, 200, c);
function aspen(axis: number, p: number) {
  if (axis === 2) {
    const n = p < 0.84 ? 2 : p > 1.16 ? 4 : 3;
    // side glazing, keep 1.5 m sill and glass together
    const half = 6.5 * p,
      step = (2 * half - 0.4) / n;
    const r = [seg(-200, -6.5, -200 - half + 6.5, -half)];
    for (let j = 0; j < n; j++) {
      const src = n === 2 ? [-4.2, 4.2][j] : n === 4 ? [-4.2, 0, 0, 4.2][j] : [-4.2, 0, 4.2][j];
      const dst = -half + 0.2 + (j + 0.5) * step;
      const s0 = j === 0 ? -6.5 : src - 2.1,
        s1 = j === n - 1 ? 6.5 : src + 2.1;
      const d0 = j === 0 ? -half : dst - step * 0.5,
        d1 = j === n - 1 ? half : dst + step * 0.5;
      r.push(
        seg(s0, src - 0.78, d0, dst - 0.78),
        seg(src - 0.78, src + 0.78, dst - 0.78),
        seg(src + 0.78, s1, dst + 0.78, d1),
      );
    }
    return [...r, tail(6.5, half)];
  }
  const n = p < 0.85 ? 1 : p >= 1.16 ? 3 : 2;
  const r = [seg(0, 1.45)],
    end = 9.65 + 12 * (p - 1),
    gap = (end - 1.45 - n * 2.72) / (n + 1);
  for (let i = 0; i < n; i++) {
    const x = i === 0 ? 3.4 : 6.85,
      l = x - 1.36,
      h = x + 1.36,
      d = 1.45 + gap + i * (2.72 + gap);
    const left = i === 0 ? 1.45 : 5.125,
      right = i === n - 1 ? (x === 3.4 ? 5.125 : 9.65) : x + 1.725;
    r.push(
      seg(left, l, d - (i === 0 ? gap : gap / 2), d),
      seg(l, h, d),
      seg(h, right, d + 2.72, d + 2.72 + (i === n - 1 ? gap : gap / 2)),
    );
  }
  r.push(tail(9.65, end));
  return mirror(r);
}
// Matched exterior schedules. The original door and jambs occupy a protected interval.
const fixed = [seg(-200, 200)];
function ends(ext: number, p: number, protectedWidth = 0) {
  const d = ext * (p - 1);
  return mirror([
    ...(protectedWidth ? [seg(0, protectedWidth)] : []),
    seg(protectedWidth, ext, protectedWidth, ext + d),
    tail(ext, ext + d),
  ]);
}
// Splice an entire interval between fixed ends. Any residual is taken up in adjacent wall.
function splice(l: number, h: number, a: number, b: number, delta: number, copies: number) {
  const w = h - l,
    shift = delta / 2,
    step = (b - a + delta - (copies - 1) * w) / (b - a);
  if (!(step > 0)) throw Error('Impossible width');
  const q = a - shift + (l - a) * step;
  const r = [seg(-200, a, -200 - shift), seg(a, l, a - shift, q)];
  for (let i = 0; i < copies; i++) r.push(seg(l, h, q + i * w));
  r.push(seg(h, b, q + w * copies, b + shift), tail(b, b + shift));
  return r;
}
// Round off the residual between adjacent undistorted openings.
function rigidBands(outer: number, delta: number, bands: Bands) {
  const out = [];
  let left = -outer,
    c = -outer - delta / 2;
  out.push(seg(-200, left, -200 - delta / 2));
  for (const [a, b, d] of bands) {
    if (a <= left || d < c) throw Error('Overlapping fixed opening');
    out.push(seg(left, a, c, d), seg(a, b, d));
    left = b;
    c = d + b - a;
  }
  out.push(seg(left, outer, c, outer + delta / 2), tail(outer, outer + delta / 2));
  return out;
}
function timber(axis: number, p: number, mat: string): Selector {
  if (axis === 2) {
    const d = 17 * (p - 1),
      first = -5.2 - d * 0.37,
      last = 2 + d * 0.5;
    const side = rigidBands(8.12, d, [
      [-5.8, -4.6, first - 0.6],
      [1.4, 2.6, last - 0.6],
    ]);
    const upper = rigidBands(8.12, d, [
      [-4.05, -1.95, -4.05 - d * 0.16],
      [3.25, 3.95, 3.25 + d * 0.5],
    ]);
    return (a, b, c, P) => (Math.min(P[a + 1], P[b + 1], P[c + 1]) >= 11.5 || mat === 'PLANT_KIT' ? upper : side);
  }
  const delta = 12.8 * (p - 1),
    copies = p < 0.82 ? 0 : p > 1.18 ? 2 : 1,
    shift = delta / 2;
  const facade = splice(-5.65, -2.8, -6.08, 2.98, delta, copies);
  // Three rear bedroom bays, with an extra or omitted middle pair of panes.
  const rear = splice(-2, 2, -5.95, 5.95, delta, copies);
  const lobby = ends(6.0, p + ((p - 1) * 0.4) / 6, 2.35);
  const deck = rigidBands(6.0, delta, [[-3.58, 0.56, -3.58 - shift * 0.68]]);
  const deckBack = rigidBands(6.0, delta, [[-1.6, 1.6, -1.6]]);
  const garden = ends(5, p + ((p - 1) * 1.4) / 5);
  const canopy = ends(3, p + ((p - 1) * 3.4) / 3);
  // Optional full-height louvres are repeated at their fixed pitch as the house widens.
  const screen = splice(0.125, 3.34, -5.98, 5.98, delta, copies);
  return (a, b, c, P) => {
    const bottom = Math.min(P[a + 1], P[b + 1], P[c + 1]),
      top = Math.max(P[a + 1], P[b + 1], P[c + 1]);
    const z = Math.min(P[a + 2], P[b + 2], P[c + 2]),
      back = Math.max(P[a + 2], P[b + 2], P[c + 2]);
    if (mat === 'PLANT_KIT') return bottom < 3 ? lobby : canopy;
    if (top <= 11.605 && back < -7.7) return rear;
    if (top <= 3.001) return lobby;
    if (bottom >= 2.99 && top <= 11.605 && z > 7.5) return facade;
    if (bottom >= 11.59 && z > 3.2 && back < 3.79 && top > 13) return deck;
    if (bottom >= 11.59 && back < -7.4) return deckBack;
    if (bottom >= 11.59 && z >= 7.68 && mat === 'HARDWARE') return screen;
    return garden;
  };
}
function urban(axis: number, p: number, mat: string): Selector {
  if (axis === 2) {
    const frame = rigidBands(5.95, (p - 1) * 12, [[4.45, 5.91, 4.45 + 6 * (p - 1)]]);
    const infill = ends(5.65, 1 + ((p - 1) * 6) / 5.65);
    return (a, b, c, P) => (Math.max(P[a + 1], P[b + 1], P[c + 1]) < 4.02 ? frame : infill);
  }
  const d = 10 * (p - 1),
    n = p < 0.9 ? 2 : p > 1.1 ? 4 : 3;
  // The two display windows each have n clear lights. Keep the central vestibule,
  // two narrow windows, canopy posts and both outside returns.
  const c = 3.55,
    step = (5.7 + d) / n;
  const r = [seg(0, c), seg(c, 3.75, c, 3.75)];
  for (let i = 0; i < n; i++) {
    const a = i === 0 ? 3.75 : i === n - 1 ? 7.55 : 5.65;
    r.push(seg(a, a + 1.9, 3.75 + i * step, 3.75 + (i + 1) * step));
  }
  r.push(tail(9.45, 9.45 + d));
  const glazing = mirror(r),
    stalls = ends(9.5, 1 + d / 9.5, 1.35);
  const roof = splice(-4, 0, -9.7, 9.7, d * 2, p < 0.9 ? 0 : p > 1.1 ? 2 : 1);
  return (a, b, c, P) => {
    const y = Math.min(P[a + 1], P[b + 1], P[c + 1]);
    const z = Math.min(P[a + 2], P[b + 2], P[c + 2]);
    if (y > 4.8 && ['ROOF', 'TRIM', 'GLASS'].includes(mat)) return roof;
    if (z > 4.4 && mat !== 'TIMBER') return glazing;
    return stalls;
  };
}
function condo(axis: number, p: number, mat: string): Selector {
  const isX = axis === 0;
  const delta = (p - 1) * (isX ? 42 : 32),
    dt = (p - 1) * (isX ? 35 : 26);
  const turns = Math.round(Math.abs(delta) / (isX ? 6 : 6.28)) * Math.sign(delta);
  const count = 1 + Math.sign(turns);
  const lower = isX
    ? splice(-8.97, Math.abs(turns) > 1 ? 2.99 : -2.97, -20.6, 20.6, delta, count)
    : splice(-3.12, 3.12, -15.5, 15.5, delta, count);
  // Change the pair of intermediate bays, sparing the central podium bay.
  let low = lower;
  if (isX && Math.abs(turns) > 1) {
    const r = [seg(0, 3)];
    const n = turns === -2 ? 0 : 2;
    for (let i = 0; i < n; i++) r.push(seg(3, 9, 3 + i * 6));
    r.push(seg(9, 20.45, 3 + 6 * n, 20.45 + delta / 2), tail(20.45, 20.45 + delta / 2));
    low = mirror(r);
  }
  const roof = ends(isX ? 14 : 10, 1 + dt / 2 / (isX ? 14 : 10));
  const landscape = ends(isX ? 18 : 14, 1 + delta / 2 / (isX ? 18 : 14));
  const upper = isX
    ? splice(-1, 6, -14.5, 19.5, dt, 1 + Math.sign(dt))
    : splice(-3.1, 3.1, -12.3, 12.3, dt, Math.abs(dt) < 3.5 ? 1 : 1 + Math.sign(dt));
  const trim = isX ? splice(-2, 6.87, -14.5, 19.5, dt, 1 + Math.sign(dt)) : upper;
  const plant = ends(isX ? 16 : 12, 1 + dt / 2 / (isX ? 16 : 12));
  return (a, b, c, P) => {
    const max = Math.max(P[a + 1], P[b + 1], P[c + 1]),
      min = Math.min(P[a + 1], P[b + 1], P[c + 1]);
    const left = Math.min(P[a], P[b], P[c]),
      right = Math.max(P[a], P[b], P[c]);
    const front = Math.max(P[a + 2], P[b + 2], P[c + 2]),
      rear = Math.min(P[a + 2], P[b + 2], P[c + 2]);
    if (mat === 'PLANTING' || (mat === 'TIMBER' && max < 6) || mat === 'FOUNDATION' || mat === 'STONE')
      return landscape;
    if (min >= 42.5 && mat !== 'TRIM' && mat !== 'PALE') return roof;
    if (min >= 42.5 && mat === 'PALE' && max > 43.07) return roof;
    if ((mat === 'CONCRETE' && min >= 42.25) || (mat === 'HARDWARE' && min > 42)) return roof;
    if (mat === 'CONCRETE' && left >= -1.51 && right <= 6.51 && front <= 2.51 && rear >= -2.51) return fixed;
    if (
      min >= 10.21 ||
      max > 10.45 ||
      ((min >= 9.2 || mat === 'SPANDREL') && front < 13.6 && rear > -13.6 && left > -15.5 && right < 20.5)
    ) {
      if (mat === 'TRIM' && min < 10 && max > 42) return trim;
      if (min >= 43.065) return roof;
      if (mat === 'INTERIOR' || mat === 'BLUE' || mat === 'TIMBER') return plant;
      return upper;
    }
    return low;
  };
}
function recipe(key: string, axis: number, p: number, mat: string): Rules | null {
  if (Math.abs(p - 1) < 1e-7) return null;
  if (key === 'aspen') return aspen(axis, p);
  if (key === 'timber') return timber(axis, p, mat);
  if (key === 'urban') return urban(axis, p, mat);
  if (key === 'condo') return condo(axis, p, mat);
  if (key === 'switchback') {
    // The two entry and stair cores live in the outer 3 m at each end.
    // Insert/remove complete 3 m studio window bays between those cores.
    if (axis === 0) {
      const n = Math.round((p - 1) * 8);
      return splice(-3, Math.abs(n) === 2 ? 3 : 0, -9, 9, n * 3, 1 + Math.sign(n));
    }
    const delta = 14 * (p - 1);
    return rigidBands(6.7, delta, [
      [-4.35, -3.25, -4.35 - delta / 4],
      [3.25, 4.35, 3.25 + delta / 4],
    ]);
  }
  if (key === 'shed' && axis === 2) {
    // A clerestory light and its truss share a 3.32 m pitch.
    const n = Math.round((p - 1) * 8);
    const lights = splice(-1.66, Math.abs(n) === 2 ? 4.98 : 1.66, -9.8, 6.75, 21 * (p - 1), 1 + Math.sign(n));
    // The roof ventilator straddles the centre bay. Preserve it and move
    // only the outer ends of the two ridge caps.
    const ridge = ends(10.5, p, 3.3);
    return (a, b, c, P) =>
      (mat === 'HARDWARE' || mat === 'TRIM') && Math.min(P[a + 1], P[b + 1], P[c + 1]) > 8.1 ? ridge : lights;
  }
  if (key === 'shops' && axis === 2) {
    // Keep all storefronts and the service door. Repeat a full shelving aisle.
    return splice(-4, 0, -10.2, 5.4, 22 * (p - 1), p < 1 ? 0 : 2);
  }
  if (key === 'depot' && axis === 2) {
    // Repeat complete 4 m loading bays along the side, clear of the office.
    const n = Math.round((p - 1) * 8);
    return splice(-12.25, Math.abs(n) === 2 ? -4.25 : -8.25, -16.3, 8, 36 * (p - 1), 1 + Math.sign(n));
  }
  if (key === 'warehouse' && axis === 2) {
    // Empty spans between the tilt-wall ribs. Leave the loading docks and frontage rigid.
    const gaps = [
      [-40.9, -35.1],
      [-34.9, -29.1],
      [-16.9, -11.1],
      [-10.9, -5.1],
      [-4.9, -0.85],
      [1.1, 6.9],
      [7.1, 12.9],
      [13.1, 17.25],
    ];
    const delta = 89 * (p - 1),
      perMetre = delta / gaps.reduce((total, [l, h]) => total + h - l, 0);
    const r = [];
    let last = -200,
      offset = -delta / 2;
    for (const [l, h] of gaps) {
      r.push(seg(last, l, last + offset), seg(l, h, l + offset, h + offset + perMetre * (h - l)));
      offset += perMetre * (h - l);
      last = h;
    }
    return [...r, tail(last, last + offset)];
  }
  throw Error('Unsupported ' + key);
}
function clip(poly: Bands, axis: number, plane: number, sign: number) {
  const out = [];
  let s = poly[poly.length - 1],
    a = (s[axis] - plane) * sign;
  for (const v of poly) {
    const b = (v[axis] - plane) * sign;
    if (a >= 0 !== b >= 0) {
      const f = a / (a - b);
      const q = s.map((t, k) => t + (v[k] - t) * f);
      q[axis] = plane;
      out.push(q);
    }
    if (b >= 0) out.push(v);
    s = v;
    a = b;
  }
  return out;
}
// Faces in the clay exports are packed by material. Consecutive index groups
// retain each original solid's bounds. Apply the same rule to every face of a solid.
function tagSolids(g: T.BufferGeometry, which: Selector): Selector {
  const p = g.attributes.position.array,
    I = g.index?.array;
  if (!I) return which;
  const n = p.length / 3,
    open = new Int32Array(n + 1),
    groups = new Int32Array(n),
    lookup: Bands[] = [];
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i],
      b = I[i + 1],
      c = I[i + 2];
    open[Math.min(a, b, c)]++;
    open[Math.max(a, b, c)]--;
  }
  let v = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity],
    count = 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < 3; j++) {
      v[j] = Math.min(v[j], p[i * 3 + j]);
      v[j + 3] = Math.max(v[j + 3], p[i * 3 + j]);
    }
    groups[i] = lookup.length;
    count += open[i];
    if (!count) {
      lookup.push(which(0, 3, 3, v));
      v = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    }
  }
  return (i) => lookup[groups[i / 3]];
}
// Vegetation has vertex colour and a very high triangle count. Keep the original
// attributes, shifting the two tree crowns as a whole with their respective pots.
function planting(g: T.BufferGeometry, axis: number, p: number) {
  const attr = g.attributes.position,
    P = attr.array;
  for (let i = 0; i < P.length; i += 3) {
    const x = P[i],
      y = P[i + 1],
      z = P[i + 2];
    if (axis === 2) {
      P[i + 2] += 8.5 * (p - 1);
      continue;
    }
    const dx = 6.4 * (p - 1);
    if (y < 3) P[i] += dx * Math.sign(x) * Math.min(1, Math.max(0, (Math.abs(x) - 2.35) / 3.65));
    else if ((y > 12.5 && Math.abs(x) > 3.05) || z < 7.38) P[i] += dx * Math.sign(x);
    else P[i] += dx * Math.min(1, Math.max(-1, x / 5.2));
  }
  attr.needsUpdate = true;
  g.computeBoundingBox();
  g.computeBoundingSphere();
}
function fitGeometry(g: T.BufferGeometry, axis: number, rules: Rules) {
  if (typeof rules === 'function' && g.index) rules = tagSolids(g, rules);
  const P = g.getAttribute('position').array,
    N = g.getAttribute('normal').array,
    I = g.index?.array;
  const out: number[] = [],
    normals: number[] = [];
  const extra = Object.keys(g.attributes)
    .filter((name) => !['position', 'normal'].includes(name))
    .map((name) => ({ name, attr: g.getAttribute(name), values: [] as number[] }));
  function vertex(i: number) {
    const v = [P[i], P[i + 1], P[i + 2], N[i], N[i + 1], N[i + 2]];
    for (const { attr } of extra) for (let j = 0; j < attr.itemSize; j++) v.push(attr.getComponent(i / 3, j));
    return v;
  }
  for (let i = 0; i < (I ? I.length : P.length / 3); i += 3) {
    const a = (I ? I[i] : i) * 3,
      b = (I ? I[i + 1] : i + 1) * 3,
      c = (I ? I[i + 2] : i + 2) * 3;
    const min = Math.min(P[a + axis], P[b + axis], P[c + axis]),
      max = Math.max(P[a + axis], P[b + axis], P[c + axis]);
    const instructions = typeof rules === 'function' ? rules(a, b, c, P) : rules;
    for (const [l, h, s, t] of instructions) {
      if (min >= h - E || max < l - E || (max <= l + E && min < l - E)) continue;
      const sc = (t - s) / (h - l);

      let poly = [vertex(a), vertex(b), vertex(c)];
      if (min < l - E) poly = clip(poly, axis, l, 1);
      if (max > h + E && poly.length) poly = clip(poly, axis, h, -1);
      if (poly.length < 3) continue;
      for (const v of poly) {
        v[axis] = s + (v[axis] - l) * sc;
        v[axis + 3] /= sc;
        const m = Math.hypot(v[3], v[4], v[5]) || 1;
        v[3] /= m;
        v[4] /= m;
        v[5] /= m;
      }
      for (let n = 1; n < poly.length - 1; n++)
        for (const j of [0, n, n + 1]) {
          const v = poly[j];
          out.push(v[0], v[1], v[2]);
          normals.push(v[3], v[4], v[5]);
          let k = 6;
          for (const { attr, values } of extra) for (let j = 0; j < attr.itemSize; j++) values.push(v[k++]);
        }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(out, 3));
  geo.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
  for (const { name, attr, values } of extra)
    geo.setAttribute(name, new T.Float32BufferAttribute(values, attr.itemSize));
  return geo;
}

// The grocery has lettering on two perpendicular fascias. Re-centre the
// lettering as a unit and only shrink it proportionally if space runs out.
function groceryLettering(
  g: T.BufferGeometry,
  axis: number,
  bands: ReturnType<typeof fitSpans>,
  frontPlane: number,
) {
  const [left, right] = axis ? [0.775, 6.1] : [-2.45, 5.6];
  const start = mapPosition(left, bands);
  const end = mapPosition(right, bands);
  const factor = Math.min(1, (end - start) / (right - left));
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const value = p.getComponent(i, axis);
    const onSign = Math.abs(p.getComponent(i, 2 - axis) - (axis ? frontPlane : 6.133)) < 0.016;
    if (onSign && y > 3.3 && y < 3.8) {
      p.setComponent(i, axis, (start + end) / 2 + factor * (value - (left + right) / 2));
      p.setY(i, 3.57 + factor * (y - 3.57));
    } else p.setComponent(i, axis, mapPosition(value, bands));
  }
}

// Work on a private instance of the retained architecture, never the loader cache.
// Authored floor cuts sit inside a slab. Roof and base translate as complete sections.
export function fitScene(original: T.Object3D, fit: DesignFit, owned: T.BufferGeometry[]) {
  const {
    rule: { key, native, seam, pitch },
    width,
    depth,
    floors,
  } = fit;
  const obj = new T.Group(),
    extra = floors - native;
  const { rule } = fit;
  const spans = [
    width !== 1 && rule.xBands && fitSpans(rule.xBands, rule.width * (width - 1)),
    undefined,
    depth !== 1 && rule.zBands && fitSpans(rule.zBands, rule.depth * (depth - 1)),
  ];
  original.updateMatrixWorld(true);
  const levels = extra
    ? [
        seg(-200, seam),
        ...Array.from({ length: 1 + extra }, (_, i) => seg(seam, seam + pitch, seam + i * pitch)),
        tail(seam + pitch, seam + (1 + extra) * pitch),
      ]
    : null;
  original.traverse((node) => {
    const n = node as T.Mesh;
    if (!n.isMesh) return;
    let g: T.BufferGeometry = n.geometry.clone().applyMatrix4(n.matrixWorld);
    const mat = n.name.replace(/^CLAY_/, '');
    const apply = (axis: number, rules: Rules) => {
      const prev = g;
      g = fitGeometry(g, axis, rules);
      prev.dispose();
    };
    for (const a of [0, 2]) {
      const scale = a ? depth : width;
      if (scale === 1) continue;
      const bands = spans[a];
      if (bands) {
        if (key === 'grocery' && mat === 'TIMBER') {
          groceryLettering(g, a, bands, spans[0] ? mapPosition(5.633, spans[0]) : 5.633);
          continue;
        }
        if (key === 'shed' && a === 0 && (mat === 'WALL' || mat === 'INTERIOR')) {
          // A diagonal from the slab corner to the ridge can cross the door
          // jamb when narrowed. Split it at the lintel before moving the ends.
          apply(1, [seg(-200, 4.8), tail(4.8, 4.8)]);
        }
        // Reuse the indices and all original attributes. Move shared edges
        // together and leave uninterrupted roof slopes free of new cuts.
        const positions = g.getAttribute('position');
        for (let i = 0; i < positions.count; i++) {
          const before = positions.getComponent(i, a);
          const after = mapPosition(before, bands);
          if (key === 'shed' && a === 0 && positions.getY(i) > 5.9 && positions.getY(i) < 8.4) {
            // The roller door and rear exit keep their widths. Above them, move
            // cladding and roof together along the new 2.1 m rise over half the
            // span. A horizontal shift alone leaves a slit below the gable.
            const slope = 2.1 / (rule.width / 2);
            positions.setY(i, positions.getY(i) + slope * (Math.abs(before) - Math.abs(after) / width));
          }
          positions.setComponent(i, a, after);
        }
        positions.needsUpdate = true;
        continue;
      }
      if (mat === 'PLANT_KIT') {
        planting(g, a, scale);
        continue;
      }
      const m = recipe(key, a, scale, mat);
      if (m) apply(a, m);
    }
    if (spans[0] || spans[2]) g.computeVertexNormals();
    if (levels) {
      g.computeBoundingBox();
      if (g.boundingBox!.min.y >= seam + pitch) g.translate(0, pitch * extra, 0);
      else if (g.boundingBox!.max.y > seam) {
        if (mat === 'PLANT_KIT' && key === 'timber') {
          const p = g.getAttribute('position');
          for (let i = 0; i < p.count; i++) if (p.getY(i) > 10) p.setY(i, p.getY(i) + pitch * extra);
        } else apply(1, levels);
      }
    }
    if (!g.getAttribute('position').count) {
      g.dispose();
      return;
    }
    g.computeBoundingBox();
    g.computeBoundingSphere();
    owned.push(g);
    const o = new T.Mesh(g, n.material);
    o.name = n.name;
    o.castShadow = true;
    o.receiveShadow = true;
    obj.add(o);
  });
  obj.userData = { ...original.userData };
  return obj;
}
