import type { ParkStyle } from './hybridPark';
import type { Point } from './landscape';

// Synthetic metre surveys about a Calgary latitude. No project ids or production requests.
export const parkTrials: { style: ParkStyle; shape: string; vertices: Point[] }[] = [
  {
    style: 'memorial',
    shape: 'Chamfered civic block',
    vertices: [
      [0, 0],
      [65, 0],
      [65, 34],
      [47, 51],
      [10, 51],
      [0, 41],
    ],
  },
  {
    style: 'parterre',
    shape: 'Tapered trapezoid',
    vertices: [
      [0, 0],
      [86, 0],
      [71, 50],
      [9, 59],
    ],
  },
  {
    style: 'promenade',
    shape: 'Long dogleg',
    vertices: [
      [0, 0],
      [108, 0],
      [108, 18],
      [77, 18],
      [77, 30],
      [28, 30],
      [28, 24],
      [0, 24],
    ],
  },
  {
    style: 'pond',
    shape: 'Triangular wedge',
    vertices: [
      [0, 0],
      [83, 0],
      [35, 59],
    ],
  },
  {
    style: 'commons',
    shape: 'L-shaped site',
    vertices: [
      [0, 0],
      [82, 0],
      [82, 30],
      [35, 30],
      [35, 68],
      [0, 68],
    ],
  },
];
export function onMap(points: Point[]) {
  return points.map(([x, z]) => [-114.1 + x / (111320 * Math.cos((51 * Math.PI) / 180)), 51 - z / 111320]);
}
