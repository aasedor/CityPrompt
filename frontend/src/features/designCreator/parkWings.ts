import clipping from 'polygon-clipping';
import type { Point } from './landscape';
import { clearance } from './parkFrame';

// Find a full-width branch into a return of an L or U that the two axes cannot reach.
// A candidate has to overlap a parent walk and serve ground beyond the end of the
// opposite walk. Clip each branch separately so it cannot bridge an exterior notch.
export function wingWalks(ring: Point[], walks: Point[][], half: number, apron: number) {
  const wings: Point[][] = [];
  if (walks.length !== 2) return wings;
  const turns = ring.map(([x, z], i) => {
    const [a, b] = ring[(i + 1) % ring.length],
      [u, v] = ring[(i + 2) % ring.length];
    return (a - x) * (v - b) - (b - z) * (u - a);
  });
  if (!turns.some((t) => t < -0.001) || !turns.some((t) => t > 0.001)) return wings;
  const bounds = (poly: Point[], axis: number, sign: number) => Math.max(...poly.map((p) => sign * p[axis]));
  for (const axis of [0, 1]) {
    const across = 1 - axis;
    const at = (u: number, v: number): Point => (axis ? [v, u] : [u, v]);
    for (const sign of [-1, 1]) {
      const end = bounds(walks[axis], axis, sign);
      if (bounds(ring, axis, sign) < end + 8) continue;
      for (const side of [-1, 1]) {
        let best: Point[] | undefined,
          score = 0;
        for (let b = apron + half + 1; b < bounds(walks[across], across, side) - half; b += 1.25) {
          const v = side * b;
          // Search along the actual centreline, including a curved parent.
          const start = [0, 1, -1, 2, -2].find((u) => clearance(at(u, v), walks[across]) > 0.4);
          if (start === undefined) continue;
          const box = [
            at(start, v - half),
            at(sign * 230, v - half),
            at(sign * 230, v + half),
            at(start, v + half),
          ];
          const strip = clipping
            .intersection([ring], [box])
            .find(([s]) => clearance(at(start + sign * 0.25, v), s) > 0)?.[0];
          if (!strip) continue;
          const reach = bounds(strip, axis, sign);
          if (reach < end + 7) continue;
          const room = clearance(at((sign * (end + reach)) / 2, v), ring);
          const value = reach + Math.min(room, 9) * 2;
          if (room > half + 1 && value > score) {
            best = strip.slice(0, -1);
            score = value;
          }
        }
        if (best) wings.push(best);
      }
    }
  }
  return wings;
}
