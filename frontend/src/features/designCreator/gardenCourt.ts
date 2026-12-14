import * as T from 'three';
import { courtLevel, courtRing, type Point } from './courtPlan';
import type { DetailedBuilding } from './design';
import type { Parts } from './geometry';
import { masonry, pane, shadedPane, soffit } from './finishes';

type Level = ReturnType<typeof courtLevel>;
const stone = '#f0e6d2',
  trim = '#b6a38a',
  frame = '#263e45',
  bronze = '#865437',
  board = '#b57641',
  paving = '#b8b4a7';
const greens = ['#48683b', '#77924c', '#94aa57', '#547742'];

// A single triangulated plate avoids seams where the two wings meet the spine.
function plate(p: Parts, ring: Point[], bottom: number, height: number, finish: string) {
  const shape = new T.Shape(ring.map((v) => new T.Vector2(v.x, -v.z)));
  const g = new T.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
  g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i));
  p.put(g.rotateX(-Math.PI / 2), finish, 0, bottom, 0);
}

function eachRun(
  p: Parts,
  ring: Point[],
  emit: (length: number, index: number, box: Run, locate: (along: number, out: number) => Point) => void,
) {
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    const u = (b.x - a.x) / length,
      v = (b.z - a.z) / length;
    const angle = Math.atan2(-v, u);
    const locate = (along: number, out: number) => ({
      x: a.x + along * u + out * v,
      z: a.z + along * v - out * u,
    });
    const box: Run = (c, t, y, out, w, h, depth) => {
      const { x, z } = locate(t, out);
      p.box(c, x, y, z, w, h, depth, angle);
    };
    emit(length, i, box, locate);
  });
}
type Run = (finish: string, along: number, y: number, out: number, w: number, h: number, t: number) => void;

function planting(p: Parts, x: number, y: number, z: number, size: number, index: number) {
  const g = new T.IcosahedronGeometry(1, 0);
  g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i));
  g.scale(size, size * (0.8 + 0.18 * (index % 3)), size * 0.89);
  p.put(g, greens[index % 4], x, y, z, index * 2.41);
}

function tree(p: Parts, x: number, y: number, z: number, scale: number, index: number) {
  p.drum(bronze, x, y + scale * 1.1, z, 0.084 * scale, 2.2 * scale, 0.045 * scale);
  for (let j = 0; j < 9; j++) {
    const a = j * 2.4 + index;
    const r = scale * (0.67 - (j % 3) * 0.19);
    const h = scale * (1.85 + j * 0.13);
    const dx = r * Math.sin(a),
      dz = r * Math.cos(a);
    if (j % 3 === 0) {
      const axis = new T.Vector3(dx, h - 1.12 * scale, dz);
      const branch = new T.CylinderGeometry(0.02 * scale, 0.045 * scale, axis.length(), 6);
      branch.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), axis.normalize()));
      p.put(branch, bronze, x + dx / 2, y + (1.12 * scale + h) / 2, z + dz / 2);
    }
    planting(p, x + dx, y + h, z + dz, scale * (0.58 + 0.1 * (j % 3)), index + j);
  }
}

// The courtyard wall runs right to left. Keep a complete bay on the axis of the path.
function entrance(d: DetailedBuilding, length: number) {
  const count = Math.max(1, Math.round(length / (d.use === 'residential' ? 1.58 : 2)));
  const bays = d.entry === 'centre' && count % 2 === 0 ? count + 1 : count;
  const doorway = d.entry === 'centre' ? Math.floor(bays / 2) : d.entry === 'left' ? bays - 1 : 0;
  return { bays, doorway, x: length / 2 - (doorway + 0.5) * (length / bays) };
}

function facade(p: Parts, d: DetailedBuilding, plan: Level, base: number, top: number, i: number) {
  const height = top - base;
  const ground = i === 0;
  const commercial = ground && d.use !== 'residential';
  eachRun(p, courtRing(plan), (length, index, box, at) => {
    const mid = at(length / 2, 0);
    const portal = ground && Math.abs(mid.z - plan.join) < 0.001 && Math.abs(mid.x) < 0.01;
    const { bays, doorway } = portal
      ? entrance(d, length)
      : { bays: Math.max(1, Math.round(length / (commercial ? 2 : 1.58))), doorway: -1 };
    const pitch = length / bays;
    for (let bay = 0; bay < bays; bay++) {
      const t = (bay + 0.5) * pitch;
      const sequence = index + bay;
      const door = portal && bay === doorway;
      const fin = !door && !commercial && !portal && (sequence % 6 === 1 || sequence % 6 === 2);
      const solid = !portal && length > 4 && sequence % (commercial ? 7 : 5) === 3;
      const knee = door || commercial || !ground ? 0.08 : 0.65;
      const head = ground ? 0.4 : 0.17;
      const visible = height - knee - head;
      if (solid) {
        box(masonry, t, base + height / 2, -0.11, pitch + 0.008, height, 0.22);
        box(trim, t, base + 0.13, 0.018, pitch, 0.26, 0.04);
      } else {
        box(masonry, t, base + knee / 2, -0.085, pitch + 0.005, knee, 0.19);
        box(ground ? frame : masonry, t, top - head / 2, -0.085, pitch + 0.005, head, 0.19);
        box(
          sequence % 4 === 1 ? shadedPane : pane,
          t,
          base + knee + visible / 2,
          -0.105,
          pitch + 0.012,
          visible,
          0.078,
        );
        box(frame, t, top - head - visible * 0.22, -0.038, pitch + 0.02, 0.052, 0.08);
        if (!ground && sequence % 5 === 0)
          box('#b6bebe', t, top - head - visible * 0.105, -0.055, pitch * 0.96, visible * 0.2, 0.03);
        if (door) {
          for (const sign of [-1, 1]) {
            box(stone, t + sign * 0.084, base + 1.14, 0.045, 0.036, 0.65, 0.046);
            for (const h of [0.85, 1.43]) box(bronze, t + sign * 0.084, base + h, -0.012, 0.04, 0.04, 0.125);
          }
          box(frame, t, base + visible / 2, 0.003, 0.065, visible, 0.11);
        }
      }
      const pier = ground && !portal && sequence % 3 === 0 && pitch > 0.56;
      box(
        pier ? masonry : frame,
        t - pitch / 2,
        base + height / 2,
        -0.014,
        pier ? 0.3 : 0.075,
        height,
        pier ? 0.48 : 0.225,
      );
      if (fin) {
        const count = pitch > 1 ? 3 : 1;
        for (let n = 0; n < count; n++)
          box(
            soffit,
            t - pitch / 2 + ((n + 0.5) * pitch) / count,
            base + height / 2,
            0.105,
            0.087,
            height,
            0.325,
          );
      }
    }
    if (portal) {
      const centre = (doorway + 0.5) * pitch;
      const width = Math.min(length - 0.14, Math.max(2.6, pitch + 2.3));
      box(soffit, centre, base + 3.1, 1.28, width, 0.2, 2.7);
      box(frame, centre, base + 3.24, 1.29, width + 0.14, 0.08, 2.78);
      box('#ffdc98', centre, base + 2.99, 2.49, width - 0.24, 0.025, 0.055);
      for (const side of [-1, 1]) {
        for (let n = 1; n <= 3 && pitch + 0.51 * n < width; n++)
          box(bronze, centre + side * (pitch / 2 + 0.25 * n), base + 1.5, 0.14, 0.08, 3, 0.45);
        box(soffit, centre + side * (pitch / 2 + 0.04), base + 1.5, 0.08, 0.16, 3, 0.31);
        box('#ffdc98', centre + side * (pitch / 2 + 0.04), base + 2.12, 0.247, 0.076, 0.56, 0.04);
      }
    }
  });
}

function terrace(p: Parts, plan: Level, edge: number, y: number, level: number, planted: boolean) {
  // Follow the outside chord of each slab, including both returns into the garden.
  eachRun(p, courtRing(plan, edge - 0.14), (length, i, box, at) => {
    box(frame, length / 2, y + 1.06, 0, length + 0.035, 0.065, 0.072);
    box(trim, length / 2, y + 0.114, 0, length + 0.035, 0.094, 0.078);
    const bars = Math.ceil(length / 0.21);
    for (let k = 0; k < bars; k++)
      box(frame, (k * length) / bars, y + 0.53, 0, k % 6 === 0 ? 0.046 : 0.024, 1.06, 0.04);
    if (!planted || length < 0.43) return;
    const count = Math.max(1, Math.floor(length / 2.9));
    for (let n = 0; n < count; n++) {
      if ((i + n + level) % 4 > 1) continue;
      const span = Math.min(2.95, length / count - 0.035);
      const along = (length * (n + 0.5)) / count;
      box(stone, along, y + 0.235, -0.225, span, 0.47, 0.42);
      const tufts = Math.ceil(span / 0.39);
      for (let k = 0; k < tufts; k++) {
        const seed = i + level + k + n;
        const { x, z } = at(along + ((k + 0.5) / tufts - 0.5) * span, -0.23);
        planting(p, x, y + 0.51, z, 0.22 + 0.047 * (seed % 3), seed);
      }
    }
  });
}

function retreatGarden(p: Parts, current: Level, next: Level, y: number, level: number) {
  for (const side of [-1, 1]) {
    const length = side < 0 ? current.left : current.right;
    const above = side < 0 ? next.left : next.right;
    if (length - above < 2.5) continue;
    const x = side * (current.opening + current.wing * 0.5);
    const z = current.join + length - 0.55;
    const width = Math.min(5, current.wing * 0.5);
    p.box(trim, x, y + 0.236, z, width, 0.472, 1.24);
    p.box(greens[0], x, y + 0.475, z, width - 0.15, 0.024, 1.12);
    const scale = length - above < 3.5 ? 0.61 : 0.8 + 0.07 * (level % 3);
    tree(p, x + side * width * 0.18, y + 0.47, z, scale, level);
    for (let j = 0; j < 7; j++)
      planting(p, x + (j - 3) * width * 0.125, y + 0.56, z + 0.27 * Math.sin(j * 2), 0.32, j);
    p.box(board, x, y + 0.455, z - 0.71, width, 0.09, 0.33);
  }
}

function roofTables(p: Parts, start: number, end: number, y: number, z: number, depth: number) {
  const count = Math.max(1, Math.floor((end - start) / 4));
  const bay = (end - start) / count;
  const width = Math.min(2.7, bay - 1.5);
  p.box(soffit, (start + end) / 2, y + 0.02, z, end - start, 0.04, depth + 0.48);
  for (let i = 0; i < count; i++) {
    const x = start + (i + 0.5) * bay;
    for (const row of [-1, 0, 1]) {
      const height = row === 0 ? 0.76 : 0.46;
      p.box(board, x, y + height, z + row * 0.815, width, 0.08, row === 0 ? 0.86 : 0.36);
      for (const side of [-1, 1])
        p.box(
          frame,
          x + side * width * 0.35,
          y + height / 2,
          z + row * 0.815,
          0.085,
          height,
          row === 0 ? 0.66 : 0.32,
        );
    }
  }
}

function crown(p: Parts, d: DetailedBuilding, plan: Level, y: number) {
  const z = plan.join - plan.spine / 2,
    x = -plan.end * 0.34;
  const width = Math.min(8, plan.end * 0.65),
    depth = Math.min(4, plan.spine * 0.53);
  p.box(masonry, x, y + 1.17, z, width, 2.34, depth);
  const count = Math.ceil(width / 1.4);
  for (let n = 0; n < count; n++) {
    const along = x + ((n + 0.5) / count - 0.5) * width;
    p.box(pane, along, y + 1.15, z + depth / 2, width / count - 0.087, 2.23, 0.064);
    p.box(frame, along - width / count / 2, y + 1.17, z + depth / 2, 0.087, 2.34, 0.125);
  }
  p.box(soffit, x, y + 2.42, z + 0.15, width + 0.58, 0.16, depth + 0.98);
  p.box(frame, x, y + 2.55, z + 0.15, width + 0.7, 0.1, depth + 1.05);
  // Timber shade trellis and planted edges on the shared roof, opposite the stair.
  const start = x + width / 2 + 0.38,
    end = plan.end * 0.68;
  roofTables(p, start, end, y, z, depth);
  for (const u of [start + 0.12, end - 0.12])
    for (const s of [-1, 1]) p.box(bronze, u, y + 1.11, z + s * depth * 0.42, 0.14, 2.22, 0.14);
  for (const s of [-1, 1])
    p.box(bronze, (start + end) / 2, y + 2.3, z + s * depth * 0.42, end - start, 0.16, 0.14);
  const num = Math.ceil((end - start) / 0.38);
  for (let n = 0; n < num; n++)
    p.box(
      d.eaves === 'timber' ? soffit : stone,
      start + ((end - start) * (n + 0.5)) / num,
      y + 2.46,
      z,
      0.14,
      0.16,
      depth + 0.5,
    );
  for (const side of [-1, 1]) {
    const u = side * (plan.end - 1.23);
    p.box(stone, u, y + 0.23, z, 1.04, 0.46, depth * 0.8);
    for (let j = -2; j <= 2; j++) planting(p, u, y + 0.59, z + depth * 0.14 * j, 0.38, j + 3);
    tree(p, u, y + 0.45, z, 0.55, side + 2);
    if (plan.spine >= 9) {
      const bedZ = z + side * (plan.spine / 2 - 1);
      for (const sign of [-1, 1]) {
        const bedX = sign * plan.end * 0.49;
        const span = Math.min(6.5, plan.end * 0.56);
        p.box(trim, bedX, y + 0.205, bedZ, span, 0.41, 1.16);
        p.box(greens[0], bedX, y + 0.415, bedZ, span - 0.13, 0.02, 1.03);
        for (let j = 0; j < 13; j++)
          planting(p, bedX + ((j - 6) * span) / 14, y + 0.62, bedZ + Math.sin(j * 2.4) * 0.18, 0.39, j);
        tree(p, bedX + sign * span * 0.27, y + 0.41, bedZ, 0.54, sign + 2);
        p.box(board, bedX, y + 0.42, bedZ - side * 0.72, span, 0.085, 0.36);
      }
    }
  }
}

function courtGarden(p: Parts, d: DetailedBuilding, plan: Level) {
  const grade = 0.14;
  p.box(paving, 0, grade / 2, 0, d.width, grade, d.depth);
  const span = d.depth / 2 - plan.join;
  const gardenZ = plan.join + span * 0.56;
  const radius = Math.min(2.26, plan.opening * 0.255);
  for (const side of [-1, 1]) {
    const x = side * Math.max(radius + 1.3, plan.opening * 0.54);
    const z = gardenZ + side * span * 0.105;
    p.drum(trim, x, grade + 0.2, z, radius, 0.4);
    p.drum(board, x, grade + 0.435, z, radius + 0.07, 0.07);
    p.drum(greens[0], x, grade + 0.474, z, radius * 0.82, 0.025);
    for (let i = 0; i < 13; i++) {
      const a = (i * 2 * Math.PI) / 13;
      planting(
        p,
        x + radius * 0.67 * Math.sin(a),
        grade + 0.59,
        z + radius * 0.67 * Math.cos(a),
        Math.min(0.43, radius * 0.28),
        i,
      );
    }
    tree(p, x, grade + 0.47, z, Math.min(1.8, radius * 0.84), side + 3);
  }
  const entry = entrance(d, 2 * (plan.opening - 2.05));
  const courses = Math.ceil(span / 1.2);
  const pitch = span / courses;
  for (let n = 0; n < courses; n++) {
    const end = n < 2 ? entry.x : 0;
    const z = plan.join + (n + 0.5) * pitch;
    p.box('#d7d0bf', end / 2, grade + 0.012, z, 2.28 + Math.abs(end), 0.024, pitch - 0.022);
    for (const side of [-1, 1])
      p.box(trim, end / 2 + side * (1.19 + Math.abs(end) / 2), grade + 0.01, z, 0.09, 0.02, pitch - 0.022);
  }
  for (const side of [-1, 1]) {
    const length = side < 0 ? plan.left : plan.right;
    const x = side * (plan.half - plan.wing * 0.5);
    const z = plan.join + length + 1.39;
    const width = plan.wing * 0.48;
    p.box(stone, x, grade + 0.2, z, width, 0.4, 0.81);
    for (let j = 0; j < Math.ceil(width / 0.45); j++)
      planting(p, x - width / 2 + 0.28 + 0.43 * j, grade + 0.52, z, 0.35, j + 2);
  }
}

export function gardenCourt(p: Parts, d: DetailedBuilding) {
  const levels = Array.from({ length: d.storeys }, (_, i) => courtLevel(d, i));
  courtGarden(p, d, levels[0]);
  levels.forEach((plan, i) => {
    const next = levels[i + 1];
    const base = i === 0 ? 0.14 : 1 + 3.2 * i;
    const y = 4.2 + 3.2 * i - (next ? 0 : 0.037);
    const setback = next && (plan.left !== next.left || plan.right !== next.right || plan.end !== next.end);
    const edge = next && d.balconies ? 1.65 : 0.65;
    facade(p, d, plan, base, y - 0.33, i);
    plate(p, courtRing(plan, edge - 0.055), y - 0.33, 0.09, d.eaves === 'timber' ? soffit : trim);
    plate(p, courtRing(plan, edge), y - 0.24, 0.24, stone);
    if (next) {
      if (d.balconies || setback) terrace(p, plan, edge, y, i, d.balconies);
      retreatGarden(p, plan, next, y, i);
    } else {
      plate(p, courtRing(plan, 0.36), y, 0.037, paving);
      terrace(p, plan, 0.43, y + 0.037, i, false);
      crown(p, d, plan, y + 0.037);
    }
  });
}
