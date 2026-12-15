import { polygonOutlineProblem } from '@/utils/polygonOutline';
import { metersPerDegLon, METERS_PER_DEG_LAT } from '@/components/viewer/mapEngine/geoUtils';
import type { Point } from './landscape';

export type ParkApproach = {
  kind: 'path' | 'sidewalk';
  arrival: Point;
  gate: Point;
  inward: Point;
  width: number;
};
export type ParkSite = { paths: Point[][]; blocks: Point[][]; approaches: ParkApproach[] };

export type ParkFrame = {
  site?: ParkSite;
  center: Point;
  degrees: number;
  width: number;
  depth: number;
  area: number;
  ring: Point[];
  court: Point;
  clearance: number;
};

// Signed distance in the design's X/Z plane. Concave notches count as outside.
export function clearance([x, z]: Point, ring: Point[]) {
  let inside = false,
    best = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[j],
      [u, v] = ring[i],
      dx = u - a,
      dz = v - b;
    if (b > z !== v > z && x < a + (dx * (z - b)) / dz) inside = !inside;
    const t = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, (x - a - t * dx) ** 2 + (z - b - t * dz) ** 2);
  }
  return (inside ? 1 : -1) * Math.sqrt(best);
}

// Use the longest frontage as the local axis. Store only map coordinates on the
// zone so movement, rotation and vertex edits never leave a stale second outline.
export function parkFrame(coords: number[][]): ParkFrame | string {
  const ring = coords.slice();
  if (ring.length > 3 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1])
    ring.pop();
  const problem = polygonOutlineProblem(ring, 'park', 32);
  if (problem) return problem;
  const [lon, lat] = ring[0],
    east = metersPerDegLon(ring.reduce((s, p) => s + p[1], 0) / ring.length);
  const world: Point[] = ring.map(([x, y]) => [(x - lon) * east, (lat - y) * METERS_PER_DEG_LAT]);
  let angle = 0,
    length = 0,
    twiceArea = 0;
  world.forEach(([x, z], i) => {
    const [a, b] = world[(i + 1) % world.length];
    twiceArea += x * b - z * a;
    const n = Math.hypot(a - x, b - z);
    if (n > length + 0.01) {
      length = n;
      angle = Math.atan2(b - z, a - x);
    }
  });
  const area = Math.abs(twiceArea) / 2;
  if (area < 200) return 'Draw at least 200 m² for a fitted park.';
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const xs = world.map(([x, z]) => c * x + s * z),
    zs = world.map(([x, z]) => c * z - s * x);
  const width = Math.max(...xs) - Math.min(...xs),
    depth = Math.max(...zs) - Math.min(...zs);
  if (Math.hypot(width, depth) > 220)
    return 'Draw a smaller park. Keep the diagonal of its bounds within 220 m.';
  const cx = Math.min(...xs) + width / 2,
    cz = Math.min(...zs) + depth / 2;
  const local: Point[] = xs.map((x, i) => [x - cx, zs[i] - cz]);
  // Bounded coarse grid + local refinement, preferring the centre on ties.
  let court: Point = [0, 0],
    radius = clearance(court, local);
  for (const scale of [1, 1 / 10, 1 / 100]) {
    const [x, z] = court,
      n = scale === 1 ? 24 : 6;
    for (let i = -n; i <= n; i++)
      for (let j = -n; j <= n; j++) {
        const p: Point = [x + (i * width * scale) / 48, z + (j * depth * scale) / 48];
        const r = clearance(p, local);
        if (r > radius + 1e-6 || (Math.abs(r - radius) < 1e-6 && Math.hypot(...p) < Math.hypot(...court))) {
          court = p;
          radius = r;
        }
      }
  }
  if (radius < 5.25) return 'Widen the park to leave at least 10.5 m across for the central garden.';
  return {
    center: [lon + (c * cx - s * cz) / east, lat - (s * cx + c * cz) / METERS_PER_DEG_LAT],
    degrees: (-angle * 180) / Math.PI,
    area,
    width,
    depth,
    ring: local,
    court,
    clearance: radius,
  };
}

export function placedParkFrame(coords: number[][], fitted?: boolean) {
  if (!fitted) return;
  const frame = parkFrame(coords);
  return typeof frame === 'string' ? undefined : frame;
}
