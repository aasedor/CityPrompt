import { wingWalks } from './parkWings';
import clipping from 'polygon-clipping';
import type { ParkPlan } from './design';
import type { Point } from './landscape';
import { clearance, type ParkFrame } from './parkFrame';

type Bed = { sx: number; sz: number; left: number; right: number; near: number; far: number };
const span = (n: number) => Array.from({ length: n }, (_, i) => i);

// Largest rectangle of inscribed cells per quadrant. The centre of each cell
// must be at least a half-diagonal inside, including along re-entrant edges.
function planting(
  ring: Point[],
  sx: number,
  sz: number,
  gap: number,
  reserve: number,
  centre: number,
  startZ: number,
  links: Point[][],
) {
  const w = Math.max(...ring.map(([x]) => x * sx)) - gap;
  const h = Math.max(...ring.map(([, z]) => z * sz)) - startZ;
  if (w < 2 || h < 2) return;
  const step = Math.max(0.45, w / 58, h / 58);
  const heights = span(Math.floor(w / step)).map(() => 0);
  let best = 0,
    bed: Bed | undefined;
  for (let j = 0; j < Math.floor(h / step); j++) {
    const stack: number[] = [];
    for (let i = 0; i <= heights.length; i++) {
      if (i < heights.length) {
        const x = gap + (i + 0.5) * step,
          z = startZ + (j + 0.5) * step;
        const inside =
          clearance([sx * x, sz * z], ring) > reserve + step * Math.SQRT1_2 &&
          Math.hypot(x, z) > centre + step * Math.SQRT1_2 &&
          links.every((link) => clearance([sx * x, sz * z], link) < -0.4 - step * Math.SQRT1_2);
        heights[i] = inside ? heights[i] + 1 : 0;
      }
      while (stack.length && heights[stack[stack.length - 1]] > (heights[i] ?? 0)) {
        const rows = heights[stack.pop()!],
          start = (stack[stack.length - 1] ?? -1) + 1;
        const short = Math.min(i - start, rows) * step;
        const score = (i - start) * rows * Math.min(1, short / 5);
        if (short >= 2.4 && score > best) {
          best = score;
          bed = {
            sx,
            sz,
            left: gap + start * step,
            right: gap + i * step,
            near: startZ + (j + 1 - rows) * step,
            far: startZ + (j + 1) * step,
          };
        }
      }
      stack.push(i);
    }
  }
  return bed;
}

export function parkLayout(d: ParkPlan, frame: ParkFrame) {
  const [cx, cz] = frame.court;
  const ring: Point[] = frame.ring.map(([x, z]) => [x - cx, z - cz]);
  const half = d.pathWidth / 2;
  const loop = d.path === 'loop' && frame.clearance >= 5.2 + d.pathWidth;
  const apron = loop ? 5 + d.pathWidth : 4.6;
  const bend = d.path === 'curved' ? Math.min(2.4, frame.clearance * 0.12) : 0;
  const walks: Point[][] = [],
    seats: [number, number, number][] = [],
    trees: Point[] = [],
    beds: Bed[] = [];
  for (const turn of [false, true]) {
    const axis = (u: number, v: number): Point => (turn ? [v, u] : [u, v]);
    const lengths = ring.map((p) => p[turn ? 1 : 0]);
    const lo = Math.min(...lengths),
      hi = Math.max(...lengths);
    const offset = (u: number) => Math.sin((Math.PI * u) / (u < 0 ? -lo : hi)) * bend;
    const side = (sign: number) =>
      span(97).map((i) => {
        const u = lo - 1 + ((hi - lo + 2) * i) / 96;
        if (d.hybrid7 && bend) {
          // Measure the path width normal to its centreline, including through bends.
          const slope = (offset(u + 0.001) - offset(u - 0.001)) / 0.002;
          const delta = (half * sign) / Math.hypot(1, slope);
          return axis(u - delta * slope, offset(u) + delta);
        }
        return axis(u, offset(u) + half * sign);
      });
    const strip = [...side(1), ...side(-1).reverse()];
    // Discard disconnected fragments where the same axis re-enters a concave plot.
    const path = clipping.intersection([ring], [strip]).find(([p]) => clearance([0, 0], p) > 0)?.[0];
    if (!path) continue;
    const open = path.slice(0, -1);
    walks.push(open);
    for (const end of [-1, 1]) {
      const far = Math.max(...open.map((p) => end * p[turn ? 1 : 0]));
      for (const sign of [-1, 1]) {
        if (seats.length >= d.benches) break;
        for (const fraction of [0.54, 0.4, 0.68, 0.8, 0.25]) {
          const u = far * end * fraction;
          const pos = axis(u, offset(u) + sign * (half + 0.59));
          if (
            Math.abs(u) < apron + 1 ||
            clearance(pos, ring) < 1 ||
            clearance(axis(u, offset(u)), open) < 0.4
          )
            continue;
          const slope = Math.atan2(offset(u + 0.1) - offset(u - 0.1), 0.2);
          seats.push([
            ...pos,
            (turn ? Math.PI / 2 + slope : -slope) + ((turn ? -sign : sign) < 0 ? Math.PI : 0),
          ]);
          break;
        }
      }
    }
  }
  const wings = d.hybrid7 ? wingWalks(ring, walks, half, apron) : [];
  walks.push(...wings);
  // Join a pedestrian landing to the first connected walk. Never run a
  // connector through the pool or out the other side of a concave parcel.
  const links: Point[][] = [];
  const entries: Point[] = [];
  for (const {
    arrival,
    gate,
    inward: [nx, nz],
    width,
  } of frame.site?.approaches ?? []) {
    const local = ([x, z]: Point): Point => [x - cx, z - cz];
    const [x, z] = local(gate),
      a = local(arrival),
      r = width / 2;
    const edge = ([u, v]: Point, sign: number): Point => [u - sign * r * nz, v + sign * r * nx];
    for (let t = 0.1; t <= Math.hypot(frame.width, frame.depth); t += 0.35) {
      const pos: Point = [x + nx * t, z + nz * t];
      if (clearance(pos, ring) < 0 || [-1, 1].some((sign) => clearance(edge(pos, sign), ring) < -0.001))
        break;
      if (Math.hypot(...pos) > apron - 0.15 && !walks.some((w) => clearance(pos, w) > 0.05)) continue;
      const link = [edge(a, 1), edge(pos, 1), edge(pos, -1), edge(a, -1)];
      if (Math.hypot(a[0] - pos[0], a[1] - pos[1]) > 0.01) links.push(link);
      entries.push(gate);
      break;
    }
  }
  const reserved = wings.length ? links.concat(wings) : links;
  const free = ([x, z]: Point, r: number) => reserved.every((link) => clearance([x, z], link) < -r);
  for (let i = seats.length - 1; i >= 0; i--) if (!free([seats[i][0], seats[i][1]], 0.95)) seats.splice(i, 1);
  if (d.hybrid7) {
    // Check all walks, not only the parent strip. Tangents can turn into a seat.
    for (let i = seats.length - 1; i >= 0; i--) {
      const [x, z] = seats[i];
      if (
        walks.some((w) => clearance([x, z], w) > -0.49) ||
        seats.slice(0, i).some(([a, b]) => Math.hypot(a - x, b - z) < 1.7)
      )
        seats.splice(i, 1);
    }
  }
  // Keep paired alleys beside the main promenade. On tight sites prefer
  // planting area over an interior row and use the outer edge for specimens.
  const avenue = d.trees >= 4 && frame.clearance > 12 && d.path !== 'curved';
  const rowZ = half + 1.85;
  if (d.beds || (d.landscape && d.landscape.hedge !== 'none')) {
    const gap = half + bend + (d.benches ? 1.35 : 0.5);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const fit = (space: number) =>
          planting(ring, sx, sz, gap, space, apron + 0.35, avenue ? rowZ + 1.6 : gap, reserved);
        const bed = (d.trees && fit(3.15)) || fit(0.48);
        if (!bed) continue;
        // Repeat scrolls along a long terrace instead of stretching one motif.
        const w = bed.right - bed.left,
          h = bed.far - bed.near;
        const n = d.landscape?.hedge === 'scroll' ? Math.min(3, Math.ceil(Math.max(w / h, h / w) / 2.4)) : 1;
        for (let i = 0; i < n; i++) {
          const a = i / n,
            b = (i + 1) / n;
          if (n === 1) beds.push(bed);
          else if (w > h)
            beds.push({ ...bed, left: bed.left + a * w + 0.45, right: bed.left + b * w - 0.45 });
          else beds.push({ ...bed, near: bed.near + a * h + 0.45, far: bed.near + b * h - 0.45 });
        }
      }
  }

  // Evenly sample the whole boundary, then thin towards the requested count.
  const candidates: Point[] = [];
  if (avenue && walks.length) {
    const walk = walks[0];
    const rows: Point[][] = [[], []];
    for (const end of [-1, 1]) {
      const far = Math.max(...walk.map(([x]) => x * end));
      for (let u = apron + 1.8; u < far - 1.5; u += 4.4) {
        const pair: Point[] = [
          [end * u, rowZ],
          [end * u, -rowZ],
        ];
        if (
          clearance([end * u, 0], walk) < 0.5 ||
          pair.some(
            (p) =>
              !free(p, 1.5) ||
              (d.hybrid7 && (walks.some((w) => clearance(p, w) > -1.5) || Math.hypot(...p) < apron + 1.5)) ||
              clearance(p, ring) < 1.55 ||
              seats.some(([x, z]) => Math.hypot(x - p[0], z - p[1]) < 2.35),
          )
        )
          continue;
        rows[end < 0 ? 0 : 1].push(pair[0], pair[1]);
      }
    }
    // Spread pairs over the full approach rather than crowding the pool.
    const target = [0, 0];
    for (let i = 0; i < Math.floor(d.trees / 2); i++) {
      let end = i % 2;
      if (target[end] * 2 >= rows[end].length) end = 1 - end;
      if (target[end] * 2 < rows[end].length) target[end]++;
    }
    rows.forEach((row, end) => {
      for (let i = 0; i < target[end]; i++) {
        const j = 2 * Math.floor(((i + 0.5) * row.length) / (2 * target[end]));
        trees.push(row[j], row[j + 1]);
      }
    });
  }
  for (let i = 0; i < ring.length && d.trees; i++) {
    const [x, z] = ring[i],
      [a, b] = ring[(i + 1) % ring.length],
      length = Math.hypot(a - x, b - z);
    for (const k of span(Math.floor(length / 3.35))) {
      const t = (k + 0.5) / Math.floor(length / 3.35);
      for (const side of [-1, 1]) {
        const px = x + (a - x) * t + (side * 1.65 * (b - z)) / length,
          pz = z + (b - z) * t - (side * 1.65 * (a - x)) / length;
        const pos: Point = [px, pz];
        if (
          !free(pos, 1.5) ||
          clearance(pos, ring) < 1.5 ||
          Math.hypot(px, pz) < apron + 1.5 ||
          walks.some((w) => clearance(pos, w) > -1.45) ||
          seats.some(([u, v]) => Math.hypot(px - u, pz - v) < 2.35) ||
          trees.some(([u, v]) => Math.hypot(px - u, pz - v) < 3) ||
          candidates.some(([u, v]) => Math.hypot(px - u, pz - v) < 3) ||
          beds.some(
            ({ sx, sz, left, right, near, far }) =>
              px * sx > left - 1.45 &&
              px * sx < right + 1.45 &&
              pz * sz > near - 1.45 &&
              pz * sz < far + 1.45,
          )
        )
          continue;
        candidates.push(pos);
      }
    }
  }
  const count = Math.min(candidates.length, d.trees - trees.length);
  for (const i of span(count)) trees.push(candidates[Math.floor((i * candidates.length) / count)]);
  return { ring, walks, seats, beds, trees, loop, links, entries };
}
