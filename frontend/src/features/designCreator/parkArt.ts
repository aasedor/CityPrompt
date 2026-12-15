import * as T from 'three';
import type { Parts } from './geometry';
import type { ParkPlan } from './design';

export const artworks = ['goat statue', 'stag statue', 'obelisk', 'abstract sculpture'] as const;
export const bronze = '#49685e';
type Point = [number, number, number];

// A stepped limestone plinth supports a cast figure. All parts use the same indexed
// geometry format as the rest of the park so placement and GLB export agree.
export function monument(p: Parts, centre: ParkPlan['centre']) {
  const stone = '#c9bdab',
    cap = '#8b887f',
    metal = '#34483f';
  p.box(cap, 0, 0.18, 0, 3.6, 0.18, 2.5);
  p.box(stone, 0, 0.38, 0, 3.18, 0.22, 2.08);
  p.box(stone, 0, 0.92, 0, 2.72, 0.86, 1.65);
  p.box(metal, 0, 0.94, 0.83, 0.86, 0.37, 0.035);
  p.box(cap, 0, 1.41, 0, 2.99, 0.12, 1.91);
  if (centre === 'obelisk') {
    p.put(new T.CylinderGeometry(0.45, 0.85, 3.8, 4).rotateY(Math.PI / 4), stone, 0, 3.37, 0);
    p.put(new T.ConeGeometry(0.45, 0.64, 4).rotateY(Math.PI / 4), metal, 0, 5.59, 0);
    return;
  }
  if (centre === 'abstract sculpture') {
    for (const s of [-1, 1])
      p.put(
        new T.TorusGeometry(1.2, 0.16, 12, 52)
          .scale(0.76, 1.38, 1)
          .rotateY(0.64 * s)
          .rotateZ(0.32 * s),
        s === 1 ? bronze : metal,
        0.28 * s,
        3.18,
        0,
      );
    return;
  }
  const stag = centre === 'stag statue';
  function mass(c: string, at: Point, size: Point, tilt = 0) {
    p.put(new T.SphereGeometry(1, 14, 10).scale(...size).rotateZ(tilt), c, ...at);
  }
  function span(a: Point, b: Point, r: number, end: number, c = bronze) {
    const begin = new T.Vector3(...a),
      delta = new T.Vector3(...b).sub(begin);
    const g = new T.CylinderGeometry(end, r, delta.length() + 0.018, 10);
    const mid = begin.addScaledVector(delta, 0.5);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), delta.normalize()));
    p.put(g, c, mid.x, mid.y, mid.z);
  }
  // Weight-bearing hind legs, staggered hooves, a raised chin and a short tail.
  mass(bronze, [-0.13, 2.49, 0], [0.96, 0.41, 0.375]);
  mass(bronze, [0.47, 2.56, 0], [0.41, 0.46, 0.35], 0.4);
  mass(bronze, [0.68, 2.91, 0], [0.56, 0.26, 0.26], 1.04);
  mass(bronze, [1.01, 3.27, 0], [0.33, 0.245, 0.216], -0.34);
  mass(bronze, [1.252, 3.15, 0], [0.245, 0.147, 0.14], -0.38);
  mass(metal, [1.46, 3.09, 0], [0.069, 0.087, 0.12]);
  span([-0.91, 2.56, 0], [-1.19, stag ? 2.45 : 2.89, 0], 0.112, 0.053);
  if (!stag) span([1.21, 3.08, 0], [1.16, 2.74, 0], 0.111, 0.016, metal);
  for (const side of [-1, 1]) {
    const z = side * 0.203;
    for (const hind of [true, false]) {
      const x = hind ? -0.71 : 0.48;
      const knee: Point = [x + (hind ? -0.094 : -0.04) + side * 0.114, 1.93, z];
      const ankle: Point = [x + side * 0.16 + (hind ? 0.018 : 0.09), 1.57, z];
      mass(bronze, [x, 2.38, z], [hind ? 0.272 : 0.208, 0.435, 0.19], hind ? 0.26 : -0.11);
      span([x, 2.38, z], knee, 0.16, 0.071);
      mass(bronze, knee, [0.086, 0.095, 0.079]);
      span(knee, ankle, 0.069, 0.05);
      mass(metal, [ankle[0] + 0.041, 1.539, z], [0.123, 0.069, 0.083]);
    }
    mass(metal, [1.116, 3.345, side * 0.192], [0.034, 0.028, 0.023]);
    span([0.87, 3.32, z * 0.64], [0.696, 3.38, z * 1.91], 0.084, 0.025);
    const horn: Point[] = stag
      ? [
          [0.905, 3.436, z * 0.57],
          [0.75, 3.78, z * 1.61],
          [0.63, 4.045, z * 2.3],
          [0.754, 4.367, z * 2.68],
        ]
      : [
          [0.905, 3.436, z * 0.57],
          [0.782, 3.674, z * 0.833],
          [0.53, 3.819, z],
          [0.264, 3.806, z * 1.144],
          [0.1, 3.695, z * 1.18],
        ];
    for (let i = 1; i < horn.length; i++) {
      const thickness = (j: number) => 0.008 + 0.082 * (1 - j / (horn.length - 1));
      span(horn[i - 1], horn[i], thickness(i - 1), thickness(i), metal);
      if (stag && i < 3)
        span(horn[i], [horn[i][0] + 0.22, horn[i][1] + 0.258, horn[i][2]], 0.043, 0.008, metal);
    }
  }
}
