import type { Parts } from './geometry';
import type { Point } from './landscape';
import type { ParkPlan } from './design';
import type { ParkLod } from './hybridLandmarks';
import { clearance } from './parkFrame';
import { disc } from './landscapeGeometry';

// All inlays are *inside* the walk. Do not put expansion joints or edging across a
// connected entrance. The short segment checks protect clipped and concave ends.
export function paving(p: Parts, d: ParkPlan, walks: Point[][], links: Point[][], lod: ParkLod) {
  if (lod >= 2) return;
  const rail = d.hybrid7 === 'promenade';
  for (const [i, ring] of walks.entries()) {
    const half = d.pathWidth / 2;
    const other = [...walks.filter((w) => w !== ring), ...links];
    const clear = (q: Point) => clearance(q, ring) > 0.001 && !other.some((w) => clearance(q, w) > -0.025);
    const finish = rail ? '#654934' : d.hybrid7 === 'pond' ? '#997c61' : '#9d8d79';
    const y = 0.045 + i * 0.0007;
    for (let j = 0; j < ring.length; j++) {
      const [x, z] = ring[j],
        [u, v] = ring[(j + 1) % ring.length];
      const n = Math.hypot(x - u, z - v);
      if (n < 0.09) continue;
      // Polygon-clipping produces exterior boundaries in positive order.
      const point = (a: number, b: number): Point => [
        x + ((u - x) * a + (z - v) * b) / n,
        z + ((v - z) * a + (u - x) * b) / n,
      ];
      const draw = (a: number, b: number, l: number, r: number, c: string, h: number) => {
        const quad = [point(a, l), point(b, l), point(b, r), point(a, r)];
        if (quad.every(clear) && clear(point((a + b) / 2, (l + r) / 2))) disc(p, quad, h, c);
      };
      if (clearance(point(n / 2, half * 0.4), ring) < 0.05) continue;
      const count = Math.ceil(n / 1.3);
      for (let k = 0; k < count; k++) {
        const a = (k * n) / count,
          b = ((k + 1) * n) / count;
        draw(a + 0.009, b - 0.009, 0.012, 0.16, finish, y);
        if (lod === 0 && d.path !== 'curved') {
          draw(a + 0.014, b - 0.014, 0.17, 0.25, '#ebddc3', y);
          if (rail && i === 0) draw(a + 0.005, b - 0.005, 0.68, 0.75, '#5c4941', y + 0.0002);
          if (n > d.pathWidth && (i === 0 ? u > x : v > z))
            draw(b - 0.045, b - 0.02, 0.26, d.pathWidth - 0.26, rail ? '#917860' : '#b3a28b', y + 0.0005);
        }
      }
    }
  }
}
