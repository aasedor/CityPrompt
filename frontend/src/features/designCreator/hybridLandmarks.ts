import * as T from 'three';
import type { Parts } from './geometry';
import type { ParkPlan } from './design';
import { basin, waterColour } from './landscapeGeometry';
import { bronze, monument } from './parkArt';

export type ParkLod = 0 | 1 | 2 | 3;
const iron = '#304441',
  wood = '#ae6840',
  ash = '#dca875',
  stone = '#e3d3b4',
  darkStone = '#89847b';
const up = new T.Vector3(0, 1, 0);
type XYZ = [number, number, number];

export function beam(p: Parts, c: string, a: XYZ, b: XYZ, r: number, top = r) {
  const dir = new T.Vector3(...b).sub(new T.Vector3(...a));
  const g = new T.CylinderGeometry(top, r, dir.length(), 7);
  g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up, dir.normalize()));
  p.put(g, c, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
}
export function inlay(p: Parts, c: string, start: number, end: number, y: number, n = 64) {
  p.put(new T.RingGeometry(start, end, n).rotateX(-Math.PI / 2), c, 0, y, 0);
}

function waterCourt(p: Parts, lod: ParkLod) {
  p.drum(darkStone, 0, 0.21, 0, 2.96, 0.24);
  p.drum(stone, 0, 0.38, 0, 2.85, 0.23, 2.95);
  p.drum(waterColour, 0, 0.5, 0, 2.65, 0.03);
  if (lod < 2) inlay(p, '#a68d64', 2.7, 2.76, 0.5, 24);
  for (const [y, r] of [
    [0.52, 1.24],
    [1.62, 0.72],
  ]) {
    p.drum(bronze, 0, y + 0.32, 0, r * 0.38, 0.66, r * 0.22);
    p.drum(stone, 0, y + 0.83, 0, r * 0.22, 0.36, r);
    p.drum('#87c8d0', 0, y + 1.04, 0, r * 0.96, 0.06);
    if (lod < 2)
      for (let n = 0; n < 12; n++) {
        const a = (n * Math.PI) / 6;
        beam(
          p,
          '#accecf',
          [Math.cos(a) * r, y + 1.03, Math.sin(a) * r],
          [Math.cos(a) * r * 1.12, y, Math.sin(a) * r * 1.12],
          0.021,
        );
      }
  }
  p.drum('#bfebea', 0, 3, 0, 0.094, 0.78, 0.03);
  if (lod === 0)
    for (let n = 0; n < 8; n++) {
      const arc = (t: number): XYZ => [
        (2.5 - 1.14 * t) * Math.cos((n * Math.PI) / 4),
        0.51 + 3.6 * t * (1 - t),
        (2.5 - 1.14 * t) * Math.sin((n * Math.PI) / 4),
      ];
      for (let k = 0; k < 8; k++) beam(p, '#acdbdf', arc(k / 8), arc((k + 1) / 8), 0.024);
    }
}

function canopy(p: Parts, lod: ParkLod) {
  // Twin weathering steel portals. The two axial walks pass through the clear span.
  for (const z of [-2.17, 2.17]) {
    for (const x of [-2.32, 2.32]) {
      p.box(darkStone, x, 0.25, z, 0.44, 0.32, 0.44);
      p.box(iron, x, 1.94, z, 0.18, 3.16, 0.19);
      if (lod < 2) beam(p, iron, [x, 2.44, z], [x - Math.sign(x) * 0.92, 3.38, z], 0.072);
    }
    p.box('#874b30', 0, 3.51, z, 6.34, 0.32, 0.21);
    if (lod === 0) for (const h of [3.345, 3.675]) p.box(iron, 0, h, z, 6.4, 0.042, 0.32);
  }
  if (lod === 3) p.box(wood, 0, 3.84, 0, 6.3, 0.24, 5.2);
  else for (let i = -9; i <= 9; i++) p.box(i % 3 === 0 ? wood : ash, i * 0.34, 3.82, 0, 0.15, 0.28, 5.44);
  if (lod < 2) for (const z of [-1.95, 1.95]) p.box('#ffde96', 0, 3.46, z, 5.45, 0.06, 0.08);
}

function moonBridge(p: Parts, lod: ParkLod) {
  const shore = Array.from({ length: 64 }, (_, i) => {
    const a = (i * Math.PI) / 32;
    const r = 2.82 + 0.24 * Math.sin(3 * a) + 0.34 * Math.sin(5 * a);
    return new T.Vector2(Math.cos(a) * r, -Math.sin(a) * r);
  });
  p.put(new T.ShapeGeometry(new T.Shape(shore)).rotateX(-Math.PI / 2), waterColour, 0, 0.104, 0);
  if (lod < 3)
    for (const [i, { x, y }] of shore.entries()) {
      if (Math.abs(y) < 1.25) continue;
      const h = 0.135 + 0.13 * Math.sin(i * 3.22) ** 2;
      const stoneMesh = new T.IcosahedronGeometry(1, 0).scale(0.32, h, 0.29);
      stoneMesh.setIndex(Array.from({ length: stoneMesh.attributes.position.count }, (_, k) => k));
      p.put(stoneMesh, i % 3 ? '#6b7060' : '#828377', x, 0.125, -y, i);
      if (lod === 0 && i % 3 === 0) p.bush('#527843', x * 1.08, 0.19, -y * 1.08, 0.316, 0.3);
    }
  if (lod < 2)
    for (const sign of [1, -1]) {
      const x = sign * 2.12,
        z = sign * 2.67;
      p.drum(darkStone, x, 0.43, z, 0.174, 0.67, 0.135);
      p.drum(stone, x, 0.801, z, 0.34, 0.102, 0.3);
      p.box('#ebcf88', x, 1, z, 0.27, 0.34, 0.27);
      for (const u of [-0.15, 0.15])
        for (const v of [-0.15, 0.15]) p.box(iron, x + u, 1, z + v, 0.05, 0.36, 0.05);
      p.put(new T.ConeGeometry(0.56, 0.29, 4).rotateY(Math.PI / 4), iron, x, 1.298, z);
      p.bush(darkStone, x, 1.48, z, 0.082, 0.117);
    }
  const red = '#983e29',
    posts = '#573d2e';
  const n = lod === 0 ? 32 : 12;
  const arch = (t: number) => 0.12 + 0.54 * (1 - (t / 3.65) ** 2);
  for (let i = 0; i < n; i++) {
    const a = -3.65 + (i * 7.3) / n,
      b = a + 7.3 / n;
    const angle = Math.atan2(arch(b) - arch(a), b - a);
    const length = Math.hypot(b - a, arch(b) - arch(a));
    p.put(
      new T.BoxGeometry(length + 0.004, 0.112, 1.94).rotateZ(angle),
      i % 2 ? ash : wood,
      (a + b) / 2,
      (arch(a) + arch(b)) / 2 - 0.043,
      0,
    );
  }
  if (lod === 3) return;
  for (const z of [-0.91, 0.91]) {
    for (let k = 0; k <= 8; k++) {
      const x = (k - 4) * 0.89;
      p.box(red, x, arch(x) + 0.38, z, 0.102, 0.9, 0.105);
      if (lod === 0) p.drum(posts, x, arch(x) + 0.866, z, 0.084, 0.082, 0.04);
      if (k < 8)
        for (const h of [0.36, 0.74]) {
          beam(p, red, [x, arch(x) + h, z], [x + 0.89, arch(x + 0.89) + h, z], 0.048);
        }
    }
  }
}

function play(p: Parts, lod: ParkLod) {
  const teal = '#357b7b',
    gold = '#e39738';
  p.drum('#bb7960', 0, 0.109, 0, 3.47, 0.04);
  p.drum('#eabe79', -0.65, 0.136, 0, 2.5, 0.023);
  for (const x of [-1.56, -0.04]) for (const z of [-0.8, 0.8]) p.box(wood, x, 1.37, z, 0.13, 2.48, 0.13);
  p.box(teal, -0.8, 1.21, 0, 1.75, 0.17, 1.8);
  p.put(new T.ConeGeometry(1.52, 0.96, 4).rotateY(Math.PI / 4), teal, -0.8, 3.04, 0);
  // Slide, two returned lips and a ladder. Keep these dimensions independent of the site.
  for (const z of [-0.397, 0, 0.397]) {
    p.put(
      new T.BoxGeometry(2.42, z === 0 ? 0.082 : 0.225, z === 0 ? 0.765 : 0.07).rotateZ(-0.476),
      gold,
      1.09,
      z === 0 ? 0.68 : 0.78,
      z,
    );
  }
  for (const z of [-0.4, 0.4]) beam(p, iron, [-2.27, 0.15, z], [-1.6, 1.48, z], 0.055);
  if (lod < 2)
    for (let i = 1; i <= 5; i++) p.box(ash, -2.27 + 0.115 * i, 0.15 + 0.23 * i, 0, 0.14, 0.065, 0.82);
  for (const z of [-0.8, 0.8]) {
    p.box(ash, -0.8, 2.16, z, 1.62, 0.11, 0.1);
    if (lod < 2) for (let i = -4; i <= 4; i++) p.box(wood, -0.8 + i * 0.149, 1.7, z, 0.061, 0.84, 0.074);
  }
  if (lod < 2)
    for (let i = 0; i < 8; i++) {
      const a = 1.15 + i * 0.29;
      p.drum(i % 2 ? teal : ash, 2.61 * Math.cos(a), 0.195, 2.61 * Math.sin(a), 0.24, 0.21 + 0.075 * (i % 3));
    }
}

export function landmark(p: Parts, d: ParkPlan, lod: ParkLod) {
  p.drum(d.centre === 'lawn' ? '#97b86c' : d.colour, 0, 0.055, 0, 4.6, 0.07);
  inlay(p, darkStone, 4.36, 4.47, 0.094);
  if (lod < 2) inlay(p, stone, 4.13, 4.29, 0.095);
  switch (d.centre) {
    case 'pavilion':
      return canopy(p, lod);
    case 'playground':
      return play(p, lod);
    case 'fountain':
      return waterCourt(p, lod);
    case 'pond':
      if (d.hybrid7 === 'pond') moonBridge(p, lod);
      else basin(p, d);
      return;
    case 'pool':
    case 'rill':
      return basin(p, d);
    case 'lawn':
      return;
    default:
      monument(p, d.centre);
      if (d.centre === 'obelisk' && lod < 2) {
        inlay(p, bronze, 2.61, 2.72, 0.097);
        for (let i = 0; i < 16; i++) {
          const a = (i * Math.PI) / 8;
          p.box(
            i % 2 ? stone : darkStone,
            3.38 * Math.sin(a),
            0.096,
            3.38 * Math.cos(a),
            0.085,
            0.009,
            i % 2 ? 0.62 : 1.23,
            a,
          );
        }
        for (const sign of [-1, 1])
          for (const z of [-1.5, 1.5]) {
            p.drum(darkStone, sign * 2.18, 0.37, z, 0.25, 0.56, 0.215);
            p.drum(bronze, sign * 2.18, 0.74, z, 0.25, 0.21, 0.42);
            p.bush('#63843c', sign * 2.18, 0.94, z, 0.4, 0.26);
          }
      }
  }
}
