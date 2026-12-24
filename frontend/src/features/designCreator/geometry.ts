import { hybridGarden } from './hybridGarden';
import type { ParkLod } from './hybridLandmarks';
import * as T from 'three';
import type { ParkFrame } from './parkFrame';
import { fittedPark, landscapedPark, waterColour } from './landscapeGeometry';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  type Design,
  type ParkPlan,
  type BuildingPlan,
  isSculpted,
  isTower,
  validDesign,
  buildingEnvelope,
} from './design';
import { elevations, timberEaves } from './elevations';
import { gardenCourt } from './gardenCourt';
import { sculpture } from './sculpture';
import { finishFor, masonry, soffit } from './finishes';
import { observationTower } from './observationTower';
import { artworks, bronze, monument } from './parkArt';

// All dimensions in metres, Y up, front towards +Z. One draw call per finish.
const ink = '#263842',
  glass = '#517781',
  trim = '#e8dac1',
  wood = '#b57644',
  green = '#588253';
export class Parts {
  batches = new Map<string, T.BufferGeometry[]>();
  put(g: T.BufferGeometry, colour: string, x: number, y: number, z: number, angle = 0) {
    const parts = this.batches.get(colour) ?? [];
    parts.push(g.rotateY(angle).translate(x, y, z));
    this.batches.set(colour, parts);
  }
  box(c: string, x: number, y: number, z: number, w: number, h: number, d: number, angle = 0) {
    this.put(new T.BoxGeometry(w, h, d), c, x, y, z, angle);
  }
  drum(c: string, x: number, y: number, z: number, r: number, h: number, top = r) {
    this.put(new T.CylinderGeometry(top, r, h, 24), c, x, y, z);
  }
  bush(c: string, x: number, y: number, z: number, r: number, h: number) {
    this.put(new T.SphereGeometry(1, 9, 6).scale(r, h, r), c, x, y, z);
  }
  planter(x: number, y: number, z: number, w: number) {
    this.box(ink, x, y + 0.21, z, w, 0.42, 0.54);
    for (let i = 0; i < Math.floor(w / 0.36); i++)
      this.bush(i % 2 ? green : '#92a651', x - w / 2 + 0.2 + i * 0.36, y + 0.5, z, 0.2, 0.24);
  }
  finish(design: Design) {
    const root = new T.Group();
    root.name = design.name;
    for (const [color, parts] of this.batches) {
      const geo = mergeGeometries(parts);
      parts.forEach((g) => g.dispose());
      const mesh = new T.Mesh(
        geo,
        color.startsWith('@') && design.version === 2
          ? finishFor(color, geo, design)
          : new T.MeshStandardMaterial({
              color,
              metalness: design.kind === 'park' && color === bronze ? 0.42 : 0,
              roughness:
                design.kind === 'park' && design.landscape && color === waterColour
                  ? 0.16
                  : color === glass
                    ? 0.25
                    : 0.83,
            }),
      );
      mesh.castShadow = mesh.receiveShadow = true;
      root.add(mesh);
    }
    return root;
  }
}

function building(p: Parts, d: BuildingPlan) {
  if (isTower(d)) return observationTower(p, d);
  if (isSculpted(d)) return sculpture(p, d);
  if (d.version === 2 && d.form === 'garden court') return gardenCourt(p, d);
  const w = d.width,
    l = d.depth,
    h = 4.2 + (d.storeys - 1) * 3.2;
  const { inset, depth } = buildingEnvelope(d),
    front = l / 2 - inset;
  const baseZ = (0.24 - inset) / 2;
  p.box('#b8afa0', 0, 0.08, 0, w, 0.16, l);
  // End the wall at the underside of the slab. Two faces at h flicker in oblique views.
  const slab = 0.08;
  const wallTop = h - slab;
  if (d.version === 2) {
    elevations(p, d, wallTop, baseZ);
    if (d.eaves === 'timber') timberEaves(p, d, h, baseZ);
  } else {
    // Keep the original recipe reproducible when a student reopens an earlier design.
    legacyElevations(p, d, baseZ, front, wallTop);
  }
  roof(p, d, h, baseZ, front, depth, slab);
}

function legacyElevations(p: Parts, d: BuildingPlan, baseZ: number, front: number, wallTop: number) {
  const w = d.width;
  const { depth, inset } = buildingEnvelope(d);
  p.box(d.colour, 0, (wallTop + 0.16) / 2, baseZ, w - 0.48, wallTop - 0.16, depth);
  // Continuous storefront, piers and perimeter window surrounds on all four faces.
  for (let face = 0; face < 4; face++) {
    const a = (face * Math.PI) / 2,
      s = Math.sin(a),
      c = Math.cos(a);
    const span = face % 2 ? depth : w - 0.48,
      edge = (face % 2 ? w - 0.48 : depth) / 2;
    const bayCount = Math.max(3, Math.round(span / 3.5)),
      pitch = span / bayCount;
    const door = d.entry === 'left' ? 0 : d.entry === 'right' ? bayCount - 1 : Math.floor(bayCount / 2);
    const part = (col: string, x: number, y: number, z: number, b: number, t: number, v: number) =>
      p.box(col, x * c + (edge + z) * s, y, baseZ - x * s + (edge + z) * c, b, t, v, a);
    for (let floor = 0; floor < d.storeys; floor++) {
      const bottom = floor === 0 ? 0.16 : 4.2 + (floor - 1) * 3.2;
      const shop = floor === 0 && d.use !== 'residential';
      const band = floor === 0 ? 3.95 : 3.15;
      part(floor === 0 ? trim : ink, 0, bottom + band - 0.09, 0.055, span, 0.16, 0.14);
      for (let i = 0; i < bayCount; i++) {
        const x = (i + 0.5) * pitch - span / 2,
          entry = floor === 0 && face === 0 && i === door;
        const balcony = face === 0 && floor > 0 && d.balconies && (i + 1) % 3 !== 0;
        const sill = entry || balcony ? 0 : shop ? 0.22 : 0.68;
        const wh = (floor === 0 ? 3.25 : 2.73) - sill,
          ww = pitch * (shop || entry ? 0.86 : 0.69);
        const y = bottom + sill + wh / 2;
        part(ink, x, y, 0.03, ww + 0.14, wh + 0.08, 0.08);
        part((i + floor + face) % 5 === 0 ? '#73969b' : glass, x, y, 0.078, ww, wh, 0.032);
        part(ink, x, y, 0.103, 0.067, wh, 0.05);
        part(ink, x, y + wh * 0.24, 0.105, ww, 0.055, 0.045);
        part(trim, x, bottom + sill + 0.045, 0.1, ww + 0.16, 0.09, 0.18);
        if (entry) {
          part(wood, x, bottom + 3.33, inset / 2, pitch * 0.95, 0.2, inset);
          for (const sign of [-1, 1])
            part(wood, x + sign * (ww / 2 + 0.06), bottom + 1.64, 0.11, 0.12, 3.28, 0.22);
        } else if (balcony) {
          part(trim, x, bottom - 0.08, 0.69, pitch - 0.13, 0.16, 1.38);
          for (const sign of [-1, 1])
            part(ink, x + sign * (pitch / 2 - 0.12), bottom + 0.52, 0.72, 0.06, 1.05, 1.21);
          part(ink, x, bottom + 1.045, 1.32, pitch - 0.17, 0.07, 0.07);
          for (let j = -5; j <= 5; j++)
            part(ink, x + (j * (pitch - 0.24)) / 10, bottom + 0.52, 1.32, 0.044, 1.04, 0.045);
          if ((i + floor) % 2 === 0) p.planter(x + 0.24, bottom, front + 0.94, 1.32);
        }
      }
    }
  }
}

function roof(
  p: Parts,
  d: BuildingPlan,
  h: number,
  baseZ: number,
  front: number,
  depth: number,
  slab: number,
) {
  const w = d.width;
  p.box(ink, 0, h - slab / 2, baseZ, w - 0.05, slab, depth + 0.4);
  if (d.roof === 'gable') {
    const rise = 3,
      half = w / 2 - 0.08,
      slope = Math.atan2(rise, half);
    for (const side of [-1, 1]) {
      const panel = new T.BoxGeometry(Math.hypot(half, rise), 0.1, depth + 0.36).rotateZ(-side * slope);
      p.put(panel, ink, (side * half) / 2, h + 1.45, baseZ);
    }
    const section = new T.Shape();
    section.moveTo(-half, 0);
    section.lineTo(0, 2.94);
    section.lineTo(half, 0);
    section.closePath();
    const g = new T.ExtrudeGeometry(section, { depth, bevelEnabled: false });
    // Match indexed primitives so all parts of one finish can be batched.
    g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i));
    p.put(g, d.version === 2 ? masonry : d.colour, 0, h, baseZ - depth / 2);
  } else {
    for (const sign of [-1, 1]) {
      const timber = d.version === 2 && d.eaves === 'timber';
      const parapet = timber ? soffit : trim;
      const height = timber ? 0.53 : 0.6;
      p.box(parapet, 0, h + height / 2, baseZ + sign * (depth / 2 - 0.06), w - 0.32, height, 0.17);
      p.box(
        parapet,
        sign * (w / 2 - 0.24),
        h + height / 2,
        baseZ,
        0.16,
        height,
        d.version === 1 ? depth : depth - 0.29,
      );
      if (timber) {
        p.box(ink, 0, h + 0.565, baseZ + sign * (depth / 2 - 0.06), w - 0.24, 0.07, 0.24);
        p.box(ink, sign * (w / 2 - 0.24), h + 0.565, baseZ, 0.24, 0.07, depth - 0.36);
      }
    }
    if (d.roof === 'terrace') {
      p.box(wood, 0, h + 0.035, baseZ, w - 1, 0.07, depth - 0.55);
      // Stop the glazing below the cap so its coplanar top cannot flicker through the roof.
      p.box(glass, -w * 0.12, h + 1.23, baseZ - depth * 0.12, w * 0.43, 2.46, depth * 0.45);
      p.box(ink, -w * 0.12, h + 2.53, baseZ - depth * 0.12, w * 0.43 + 0.5, 0.14, depth * 0.45 + 0.55);
      for (let i = 0; i < 5; i++)
        p.box(wood, -w * 0.12 + (i - 2) * w * 0.1, h + 1.23, baseZ + depth * 0.11, 0.11, 2.46, 0.14);
      p.planter(0, h + 0.07, front - 0.78, w - 2);
      for (const sign of [-1, 1]) p.planter(sign * w * 0.26, h + 0.07, baseZ - depth * 0.4, w * 0.34);
      for (const side of [-1, 1]) {
        p.box(ink, 0, h + 1.1, baseZ + side * (depth / 2 - 0.06), w - 0.48, 0.06, 0.06);
        p.box(ink, side * (w / 2 - 0.24), h + 1.1, baseZ, 0.06, 0.06, depth);
        for (let i = -4; i <= 4; i++) {
          p.box(ink, (i * (w - 0.48)) / 8, h + 0.85, baseZ + side * (depth / 2 - 0.06), 0.05, 0.5, 0.05);
          p.box(ink, side * (w / 2 - 0.24), h + 0.85, baseZ + (i * depth) / 8, 0.05, 0.5, 0.05);
        }
      }
    } else for (const side of [-1, 1]) p.box('#727a7a', side * 1.6, h + 0.27, baseZ, 2, 0.54, 2.7);
  }
}

function park(p: Parts, d: ParkPlan) {
  if (d.landscape) return landscapedPark(p, d, d.landscape, (radius) => parkCentre(p, d, radius));
  const w = d.width,
    l = d.depth,
    r = d.pathWidth,
    cx = w * 0.28,
    cz = l * 0.28;
  p.box('#85a766', 0, -0.09, 0, w, 0.22, l);
  p.box(d.colour, 0, 0.035, 0, r, 0.035, l);
  p.box(d.colour, 0, 0.04, 0, w, 0.04, r);
  if (d.path === 'loop')
    for (const side of [-1, 1]) {
      p.box(d.colour, cx * side, 0.045, 0, r, 0.04, cz * 2 + r);
      p.box(d.colour, 0, 0.05, cz * side, cx * 2 + r, 0.04, r);
    }
  parkCentre(p, d);
  legacyPlanting(p, d, cx, cz);
}

function parkCentre(p: Parts, d: ParkPlan, radius = 4.6) {
  p.drum(d.centre === 'lawn' ? '#9abe72' : d.colour, 0, 0.065, 0, radius, 0.05);
  if (artworks.some((a) => d.centre === a)) monument(p, d.centre);
  else if (d.centre === 'fountain') {
    p.drum('#b0aba2', 0, 0.36, 0, 2.8, 0.54);
    p.drum('#429ba7', 0, 0.64, 0, 2.55, 0.045);
    p.drum(trim, 0, 1.13, 0, 0.4, 1.0, 0.24);
    p.drum(trim, 0, 1.7, 0, 0.55, 0.26, 1.32);
    p.drum('#63bfca', 0, 1.85, 0, 1.14, 0.06);
  } else if (d.centre === 'pavilion') {
    for (const x of [-2, 2]) for (const z of [-2, 2]) p.box(wood, x, 1.69, z, 0.28, 3.2, 0.28);
    p.box(ink, 0, 3.31, 0, 5.5, 0.16, 5.5);
    for (let i = -6; i <= 6; i++) p.box(wood, i * 0.42, 3.52, 0, 0.22, 0.26, 5.55);
  } else if (d.centre === 'playground') {
    p.drum('#d89562', 0, 0.103, 0, 3.5, 0.04);
    for (const x of [-1.5, 1.5])
      for (const z of [-0.82, 0.82])
        p.put(new T.BoxGeometry(0.15, 3.05, 0.15).rotateX(-Math.sign(z) * 0.55), ink, x, 1.4, z);
    p.box('#e48d28', 0, 2.7, 0, 3.4, 0.2, 0.2);
    for (const x of [-0.72, 0.72]) {
      for (const offset of [-0.23, 0.23]) p.box(ink, x + offset, 1.65, 0, 0.035, 2.04, 0.035);
      p.box('#1a807e', x, 0.61, 0, 0.56, 0.1, 0.4);
    }
  }
}

function legacyPlanting(p: Parts, d: ParkPlan, cx: number, cz: number) {
  const w = d.width,
    l = d.depth,
    r = d.pathWidth;
  for (let i = 0; i < d.trees; i++) {
    const k = Math.floor(i / 4),
      side = i % 4,
      half = side % 2 ? l / 2 : w / 2;
    const t = [-0.72, 0.72, -0.47, 0.47, -0.25, 0.25][k];
    const u = t * (half - 0.65),
      v = (side % 2 ? w / 2 : l / 2) - 1.65;
    const x = side % 2 ? (side === 1 ? v : -v) : u,
      z = side % 2 ? u : side === 0 ? v : -v;
    const h = 2.7 + ((i * 7) % 5) * 0.28;
    p.drum('#745040', x, h / 2, z, 0.135, h, 0.1);
    p.bush(['#457859', '#729c50', '#589366', '#7c9842', '#488061'][i % 5], x, h + 0.6, z, 1.44, 1.85);
    p.bush('#97b45e', x + 0.32, h + 1.4, z - 0.25, 0.94, 1.26);
  }
  for (let i = 0; i < d.benches; i++) {
    // Seat people facing a path. The second group runs perpendicular to the first.
    const row = i % 4 < 2 ? 1 : -1,
      side = i % 2 ? 1 : -1,
      turn = i >= 4;
    const lateral = side * ((turn ? cz : cx) * 0.5),
      along = row * ((turn ? cx : cz) - r / 2 - 0.48);
    const seat = (c: string, dx: number, y: number, dz: number, b: number, h: number, t: number) => {
      const x = lateral + dx,
        z = along + dz;
      if (turn) p.box(c, z, y, x, t, h, b);
      else p.box(c, x, y, z, b, h, t);
    };
    for (const dx of [-0.61, 0.61]) seat(ink, dx, 0.27, 0, 0.11, 0.5, 0.45);
    for (const dz of [-0.17, 0, 0.17]) seat(wood, 0, 0.54, dz, 1.56, 0.09, 0.14);
    seat(wood, 0, 0.79, -row * 0.25, 1.56, 0.46, 0.09);
  }
  if (d.beds)
    for (const sign of [-1, 1])
      for (const north of [-1, 1]) {
        const x = sign * (r / 2 + 1.15),
          z = north * (cz + r / 2 + 0.78);
        p.box('#695445', x, 0.14, z, 2, 0.24, 1.18);
        for (let i = 0; i < 8; i++) {
          const bx = x + ((i % 4) - 1.5) * 0.45,
            bz = z + (Math.floor(i / 4) - 0.5) * 0.48;
          p.bush(green, bx, 0.35, bz, 0.27, 0.28);
          p.bush(i % 3 ? '#cf8ca3' : '#eebc52', bx, 0.61, bz, 0.14, 0.12);
        }
      }
}

export function designModel(d: Design, parcel?: ParkFrame, lod: ParkLod = 0) {
  if (!validDesign(d)) throw new Error('Check the design dimensions and options.');
  const parts = new Parts();
  if (d.kind === 'park' && d.hybrid7) {
    if (!parcel) throw new Error('Draw a park boundary before using Hybrid RLASM 7.0.');
    return hybridGarden(parts, d, parcel, lod);
  }
  if (d.kind === 'park' && parcel) fittedPark(parts, d, parcel, (r) => parkCentre(parts, d, r));
  else if (d.kind === 'park') park(parts, d);
  else building(parts, d);
  return parts.finish(d);
}
export function disposeModel(model: T.Group) {
  model.traverse((child) => {
    if (child instanceof T.Mesh) {
      child.geometry.dispose();
      child.material.map?.dispose();
      child.material.dispose();
    }
  });
}
