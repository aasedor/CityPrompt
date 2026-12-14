import clipping, { type Pair, type Ring, type Polygon } from 'polygon-clipping';
import type { DetailedBuilding } from './design';

const options = {
  plan: ['box', 'oval', 'rounded'],
  base: ['solid', 'colonnade', 'splayed'],
  skin: ['curtain wall', 'projecting windows', 'ribbon', 'punched', 'wrap balconies', 'arched balconies'],
  rhythm: ['regular', 'wave', 'staggered'],
  crown: ['flat', 'lattice', 'lantern', 'vault'],
} as const;
const ranges = {
  x: [0, 100],
  z: [0, 100],
  width: [15, 100],
  depth: [15, 100],
  height: [20, 100],
  midX: [-45, 45],
  midZ: [-45, 45],
  midScale: [35, 145],
  topX: [-45, 45],
  topZ: [-45, 45],
  topScale: [35, 145],
  twist: [-55, 55],
};
export type Volume = { [K in keyof typeof options]: (typeof options)[K][number] } & Record<
  keyof typeof ranges,
  number
> & { colour: string };
export type Sculpted = DetailedBuilding & { form: 'sculpted'; volumes: Volume[] };
export function validVolumes(value: unknown): value is Volume[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= 4 &&
    value.every(
      (v) =>
        v &&
        typeof v === 'object' &&
        Object.keys(v).length === Object.keys(options).length + Object.keys(ranges).length + 1 &&
        typeof v.colour === 'string' &&
        /^#[\da-f]{6}$/i.test(v.colour) &&
        Object.entries(options).every(([k, list]) => (list as readonly string[]).includes(v[k])) &&
        Object.entries(ranges).every(([k, [lo, hi]]) => Number.isInteger(v[k]) && v[k] >= lo && v[k] <= hi),
    )
  );
}

function perimeter(v: Volume, w: number, b: number): Ring {
  const pitch = v.skin === 'curtain wall' || v.skin.endsWith('balconies') ? 1.55 : 3.1;
  const [nx, nz] = [w, b].map((a) => Math.max(2, Math.round(a / pitch)));
  if (v.plan === 'box') {
    const edges = [
      [1, -1, nz],
      [1, 1, nx],
      [-1, 1, nz],
      [-1, -1, nx],
    ];
    return edges.flatMap(([x, z, n], i) => {
      const [u, s] = edges[(i + 1) % 4];
      return Array.from({ length: n }, (_, j): Pair => [x + ((u - x) * j) / n, z + ((s - z) * j) / n]);
    });
  }
  const power = v.plan === 'oval' ? 1 : 0.48;
  const curve = (a: number) => (Math.abs(a) < 1e-10 ? 0 : Math.sign(a) * Math.abs(a) ** power);
  const segments = 4 * Math.max(v.skin.endsWith('balconies') ? 8 : 3, Math.round((nx + nz) * 0.43));
  return Array.from({ length: segments }, (_, i) => {
    const a = (i * 2 * Math.PI) / segments;
    return [curve(Math.cos(a)), curve(Math.sin(a))];
  });
}
export function levelsFor(d: Sculpted, v: Volume) {
  return Math.max(1, Math.round((d.storeys * v.height) / Math.max(...d.volumes.map((a) => a.height))));
}
export const centreOf = (r: Ring): Pair => [
  (r[0][0] + r[r.length / 2][0]) / 2,
  (r[0][1] + r[r.length / 2][1]) / 2,
];
export function scaledRing(r: Ring, factor: number): Ring {
  const [cx, cz] = centreOf(r);
  return r.map(([x, z]) => [cx + (x - cx) * factor, cz + (z - cz) * factor]);
}

// Same sections as studio_design.sculpted_sections, Y up with the street at +Z.
export function volumePlan(d: Sculpted) {
  const parts = d.volumes.map((v) => {
    const count = levelsFor(d, v);
    const w = (d.width * v.width) / 100,
      b = (d.depth * v.depth) / 100;
    const points = perimeter(v, w, b);
    const levels = Array.from({ length: count + 1 }, (_, i) => {
      const t = i / count;
      const blend = (start: number, mid: number, end: number) =>
        mid + ((t < 0.5 ? start : end) - mid) * (2 * t - 1) ** 2;
      const scale = blend(100, v.midScale, v.topScale) / 200;
      const cx = (d.width * v.x) / 100 + (w * blend(0, v.midX, v.topX)) / 100;
      const cz = (d.depth * v.z) / 100 + (b * blend(0, v.midZ, v.topZ)) / 100;
      const phi = (t * v.twist * Math.PI) / 180;
      const c = Math.cos(phi) * scale,
        s = Math.sin(phi) * scale;
      return points.map(([x, z]): Pair => [cx + w * x * c - b * z * s, cz + w * x * s + b * z * c]);
    });
    return { v, count, levels };
  });
  const points = parts.flatMap((p) => p.levels.flat());
  const fit = (axis: number, length: number) => {
    const a = points.map((p) => p[axis]),
      lo = Math.min(...a),
      hi = Math.max(...a);
    return (x: number) => ((x - (lo + hi) / 2) * (length - 3)) / (hi - lo);
  };
  const x = fit(0, d.width),
    z = fit(1, d.depth);
  return parts.map(({ v, count, levels: raw }) => {
    const levels = raw.map((r) => r.map(([a, b]): Pair => [x(a), z(b)]));
    const raised = count > 1 && v.base !== 'solid';
    const ground = raised ? scaledRing(levels[1], 0.64) : levels[0];
    return { v, count, levels, ground, raised };
  });
}
export function volumeArea(d: Sculpted) {
  const parts = volumePlan(d);
  let area = 0;
  for (let i = 0; i < d.storeys; i++) {
    const plates: Polygon[] = parts.filter((p) => i < p.count).map((p) => [i === 0 ? p.ground : p.levels[i]]);
    const [first, ...others] = plates;
    for (const polygon of clipping.union(first, ...others)) {
      polygon.forEach((ring, index) => {
        let a = 0;
        for (let j = 1; j < ring.length; j++) a += ring[j - 1][0] * ring[j][1] - ring[j][0] * ring[j - 1][1];
        area += ((index === 0 ? 1 : -1) * Math.abs(a)) / 2;
      });
    }
  }
  return Math.round(area * 100) / 100;
}
